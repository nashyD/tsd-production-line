// Reading a hand-off folder for the import page. A hand-off is written by a producing session on this computer, so
// nothing in it is believed until it is checked: READY.json only describes, the plan is hashed and held to the exact
// form the hand-off tool writes, and every file is hashed against the name it carries. A hand-off that fails any
// check is refused whole, with the reason in plain words, and nothing is read from it again. Nothing here writes.
//
// Two things are kept apart. A hand-off whose bytes or counts are wrong is refused: the answer is a list of reasons.
// A file or a listing that could not be read at all says nothing about the hand-off, so that is thrown as Unreadable
// and the caller tries again later.
import {HANDOFF,buildSteps,canonicalPlanText,planCode,planErrors,planLeaks,readyProblems,sha256Hex,type HandoffReady,type ImportPlan,type ImportState,type PlanFile} from '../../../lib/production-line/import-plan';
import {MAX_ENTRIES,foldersHolding,type Folder,type FolderFile} from '../folder-access';

// One hand-off as READY.json describes it. ready is null when READY.json could not be used; problems says why.
// foreign: it names another commercial. unread: READY.json could not be read this time, which is not a refusal.
export type Listed={name:string;folder:Folder;ready:HandoffReady|null;problems:string[];foreign:boolean;unread:boolean};
export type ReadPlan={plan:ImportPlan;text:string;hash:string;code:string};
// The copies in the folder, keyed by SHA-256 and size as the importer asks for them.
export type Copies={files:Map<string,FolderFile>;bytes:number};
export const copyKey=(sha256:string,size:number)=>sha256+':'+size;
export class Unreadable extends Error {}
// How many finished hand-offs the page looks at in one folder: the newest ones.
export const LOOKED_AT=100;
const SHA=/^[a-f0-9]{64}$/,said=(error:unknown)=>error instanceof Error&&error.message?error.message:'it could not be read';

// The finished hand-offs in the folder, oldest first: the newest hundred when there are more, with the number passed over left in tally.
// A folder still being written has no READY.json and is not listed.
export async function listHandoffs(root:Folder,projectId:string,tally?:{older:number}):Promise<Listed[]> {
  const out:Listed[]=[];
  const describe=async(folder:Folder,named?:(value:unknown)=>string)=>{
    let ready:HandoffReady|null=null,problems:string[]=[],name=folder.name,foreign=false,unread=false,raw='';
    let file:FolderFile|null=null;try {file=await folder.file(HANDOFF.ready);} catch {unread=true;}
    if(!file&&!unread) return;
    if(file&&file.size>HANDOFF.maxReadyBytes) problems=['READY.json is far larger than a hand-off writes it'];
    else if(file) try {raw=await file.text();} catch {unread=true;}
    if(unread) problems=['READY.json could not be read just now'];
    else if(!problems.length) try {
      const value:unknown=JSON.parse(raw);if(named) name=named(value);
      const stated=value&&typeof value==='object'?(value as {project_id?:unknown}).project_id:null;foreign=typeof stated==='string'&&stated!==projectId;
      problems=readyProblems(value,name,projectId);if(!problems.length) ready=value as HandoffReady;
    } catch {problems=['READY.json could not be read as JSON'];}
    out.push({name,folder,ready,problems,foreign,unread});
  };
  for(const folder of await foldersHolding(root,HANDOFF.ready,HANDOFF.name,LOOKED_AT,tally)) await describe(folder);
  // One hand-off's files chosen or dropped loose arrive without their folder's name. The name READY.json gives then stands in for it;
  // the plan beside it is still hashed against that same READY.json, so the name proves nothing by itself.
  if(!out.length) await describe(root,value=>{const said=value&&typeof value==='object'?(value as {handoff?:unknown}).handoff:null;return typeof said==='string'&&HANDOFF.name.test(said)?said:root.name;});
  // The name starts with the second it was built; two built in the same second fall back to the finer time READY.json gives.
  return out.sort((a,b)=>a.name.slice(0,16).localeCompare(b.name.slice(0,16))||(a.ready?.built_at||'').localeCompare(b.ready?.built_at||'')||a.name.localeCompare(b.name));
}

// Whether a folder is the kind a browser should keep between visits: an empty folder, or a folder with nothing directly inside it but
// hand-offs, finished or still being written. A production folder, a home folder or a staged bundle is none of these, and a page that kept
// one would hold standing read access to everything under it. One dated hand-off is not kept either: the next visit would find nothing new in it.
// Notes a file manager leaves are ignored.
export async function isHandoffFolder(root:Folder):Promise<boolean> {
  if(HANDOFF.name.test(root.name)) return false;
  const bound=MAX_ENTRIES*10,entries=await root.list(bound);
  return entries.length<bound&&entries.every(entry=>entry.kind==='directory'?HANDOFF.name.test(entry.name)||HANDOFF.partial.test(entry.name):/^\.|^(?:Thumbs\.db|desktop\.ini)$/i.test(entry.name));
}

// The plan of one listed hand-off, checked against READY.json and against this commercial. Returns the plan, or the reasons it is refused.
export async function readPlan(listed:Listed,projectId:string):Promise<ReadPlan|string[]> {
  const ready=listed.ready;if(!ready) return listed.problems.length?listed.problems:['READY.json could not be used'];
  let file:FolderFile|null;try {file=await listed.folder.file(HANDOFF.plan);} catch(error) {throw new Unreadable('The plan could not be opened just now: '+said(error));}
  if(!file) return ['The hand-off holds no plan'];
  // Its size is known before a byte is read. A plan that is not the size READY.json gives is never opened.
  if(file.size!==ready.plan_bytes||file.size>HANDOFF.maxPlanBytes) return ['The plan is not the size READY.json says it is'];
  let bytes:Uint8Array;try {bytes=new Uint8Array(await file.arrayBuffer());} catch {throw new Unreadable('The plan could not be read just now');}
  if(bytes.byteLength!==ready.plan_bytes||await sha256Hex(bytes)!==ready.plan_sha256) return ['The plan is not the one READY.json describes: its SHA-256 differs'];
  let text='',parsed:unknown;
  try {text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);parsed=JSON.parse(text);} catch {return ['The plan could not be read as JSON'];}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)) return ['The plan is not an import plan'];
  const plan=parsed as ImportPlan;let errors:string[];
  try {errors=planErrors(plan,projectId);} catch {errors=['The plan could not be checked'];}
  if(errors.length) return errors;
  // The hand-off tool writes one exact form with no local path in it. Anything else was edited or made some other way.
  let exact=false;try {exact=canonicalPlanText(plan)===text;} catch { /* Left false. */ }
  if(!exact) return ['The plan is not in the form the hand-off tool writes, or it carries local paths. Run the hand-off again.'];
  // That form takes out the fields made to hold paths. Every other field is read here, so a path, an address or a credential anywhere else is found too.
  let leaks:string[];try {leaks=planLeaks(plan);} catch {leaks=['a field that could not be checked'];}
  if(leaks.length) return ['The plan carries a local path, an address or a credential in '+leaks.slice(0,3).join(', ')+(leaks.length>3?' and '+(leaks.length-3)+' more':'')+'. Run the hand-off again.'];
  const items=ready.items;
  if(items.files!==plan.files.length||items.human_receipts!==plan.human_receipts.length||items.feedback!==plan.feedback.length||items.provider_observations!==plan.provider_observations.length) return ['READY.json miscounts what the plan holds'];
  return {plan,text,hash:ready.plan_sha256,code:planCode(ready.plan_sha256)};
}

// What a plan comes to against what the Site has saved: items still to record (new, or recorded and waiting for bytes), items its own
// plan blocks, items that conflict with what is saved, and items saved as the plan has them. Reads nothing from the folder.
export type Left={record:number;blocked:number;conflict:number;present:number};
export async function leftToRecord(plan:ImportPlan,state:ImportState):Promise<Left> {
  const left:Left={record:0,blocked:0,conflict:0,present:0};
  for(const step of await buildSteps(plan,state)) left[step.status==='new'||step.status==='upload_needed'?'record':step.status]++;
  return left;
}
// Where that leaves the hand-off, and the words for it.
// waiting: it has something to record. look: nothing to record, and the owner should see why: something conflicts with what is
// saved, or nothing of it is saved at all. settled: nothing to record and nothing to look into. It is called saved only when
// every item is saved; with blocked items it says how many were never recorded.
export function standing(left:Left):{state:'waiting'|'look'|'settled';saved:boolean;words:string} {
  const many=(n:number,one:string,more=one+'s')=>n+' '+(n===1?one:more),extra=[left.conflict?many(left.conflict,'conflict'):'',left.blocked?left.blocked+' blocked':''].filter(Boolean);
  if(left.record) return {state:'waiting',saved:false,words:[left.record+' to record',...extra].join(' · ')};
  if(left.conflict||!left.present) return {state:'look',saved:false,words:['Nothing to record',...extra].join(' · ')};
  return left.blocked?{state:'settled',saved:false,words:'Nothing left to record · '+left.blocked+' blocked'}:{state:'settled',saved:true,words:'Saved'};
}

// The copies a hand-off must hold are exactly the files the importer would record into an empty commercial, each named by its
// SHA-256 and each the size the plan gives. One missing, one extra or one of another size and the hand-off is refused.
// Sizes come from the folder's own listing of each file; no contents are read here.
export async function openCopies(listed:Listed,plan:ImportPlan):Promise<Copies|string[]> {
  const ready=listed.ready;if(!ready) return ['READY.json could not be used'];
  const wanted=new Map<string,PlanFile>();
  for(const step of await buildSteps(plan,{line:{project_id:plan.project_id,revision:0},source_assets:[]})) {if(step.type!=='source'||step.status!=='new') continue;const file=plan.files.find(item=>item.external_id===step.external_id);if(file&&SHA.test(file.sha256)&&!wanted.has(file.sha256)) wanted.set(file.sha256,file);}
  // Only a file named like a SHA-256 is a copy. Anything else in the folder, such as a note the file manager leaves, is never opened.
  let names:string[];try {names=(await listed.folder.list()).filter(entry=>entry.kind==='file'&&SHA.test(entry.name)).map(entry=>entry.name);} catch(error) {throw new Unreadable('The hand-off folder could not be listed just now: '+said(error));}
  const stray=names.filter(name=>!wanted.has(name));
  if(stray.length) return ['The hand-off holds '+(stray.length===1?'a file':stray.length+' files')+' its plan does not list as importable'];
  const files=new Map<string,FolderFile>();let bytes=0;
  for(const [sha256,file] of wanted) {
    let copy:FolderFile|null;try {copy=await listed.folder.file(sha256);} catch(error) {throw new Unreadable(file.name+' could not be opened just now: '+said(error));}
    if(!copy) return ['The hand-off is missing '+file.name+', which its plan lists'];
    if(copy.size!==file.size_bytes) return [file.name+' is not the size the plan lists'];
    files.set(copyKey(sha256,file.size_bytes),copy);bytes+=copy.size;
  }
  if(files.size!==ready.files||bytes!==ready.bytes) return ['READY.json miscounts the files in the hand-off'];
  return {files,bytes};
}

// Hash every copy against its name, one at a time so only one file is in memory. The first that differs refuses the hand-off.
// A copy that cannot be read at all is not a damaged copy: that is thrown as Unreadable.
export async function verifyCopies(copies:Copies,plan:ImportPlan,onProgress?:(doneBytes:number,name:string)=>void):Promise<string[]> {
  let done=0;
  for(const [key,copy] of copies.files) {
    const sha256=key.slice(0,64),name=plan.files.find(file=>file.sha256===sha256)?.name||'A file';
    onProgress?.(done,name);
    let bytes:ArrayBuffer;try {bytes=await copy.arrayBuffer();} catch {throw new Unreadable(name+' could not be read from the hand-off folder just now');}
    if(bytes.byteLength!==copy.size||await sha256Hex(bytes)!==sha256) return [name+' does not match its SHA-256. The copy in the hand-off folder is damaged or was changed.'];
    done+=copy.size;
  }
  onProgress?.(done,'');
  return [];
}
