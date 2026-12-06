// GUIDES-ONLY HAND-OFFS, recorded by the link (2026-10-20), so the owner does not have to tap Import for every hand-off.
// A finished hand-off in this commercial's outbox whose every file is a 3D scene or a 3D guide, with no person's words, receipt or provider
// figures in it, is recorded by the producer's own paired link exactly as the Import page records it: the same reader checks READY.json, the plan and
// every copy's SHA-256, the same planner runs a dry run, and only a dry run with nothing blocked, conflicting or failed goes on to a commit. The server
// holds each record to the same rule again (lib/production-line/link-access.ts) and marks it as recorded by this token under the guides-only rule.
// Everything else waits for his Import tap, and so does every hand-off after one that waits: they are never recorded out of order. A staged one his word
// in a session's chat opened (tsdpl act commit_import, release G2) is recorded here like a guides-only one, once the Site says his word opened it.
// Nothing runs while pl-release.lock is held. Nothing here approves a file or changes a step.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {importTs} from './load-ts.mjs';
import {renameOver} from './rename-over.mjs';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const {listHandoffs,readPlan,openCopies,verifyCopies,leftToRecord,standing,copyKey}=await importTs(path.join(repo,'app/production-line/import/handoff.ts'));
const {runImport,capacityProblem}=await importTs(path.join(repo,'lib/production-line/import-plan.ts'));
const {sendBytes}=await importTs(path.join(repo,'lib/production-line/upload-client.ts'));
const {readSources}=await importTs(path.join(repo,'lib/production-line/sources.ts'));
const {safeName}=await importTs(path.join(repo,'app/production-line/folder-access.ts'));
const {LINK_SOURCE_KINDS}=await importTs(path.join(repo,'lib/production-line/link-access.ts'));

// A folder on this Mac in the shape the hand-off reader expects. A name is one plain segment, and a link is never followed.
export function nodeFolder(dir,name=path.basename(dir)){
 const at=n=>{if(!safeName(n))return null;return path.join(dir,n);};
 return {name,via:'files',
  async list(most=2000){return fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile()||e.isDirectory()).slice(0,most).map(e=>({name:e.name,kind:e.isDirectory()?'directory':'file'}));},
  async folder(n){const p=at(n);if(!p)return null;try{return fs.lstatSync(p).isDirectory()?nodeFolder(p,n):null;}catch(error){if(error?.code==='ENOENT')return null;throw error;}},
  async file(n){const p=at(n);if(!p)return null;let st;try{st=fs.lstatSync(p);}catch(error){if(error?.code==='ENOENT')return null;throw error;}
   if(!st.isFile())return null;
   return {name:n,size:st.size,lastModified:st.mtimeMs,async text(){return fs.readFileSync(p,'utf8');},async arrayBuffer(){const b=fs.readFileSync(p);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);},stream(){throw new Error('Read the file whole');}};},
 };
}

// What the guides-only rule asks of a plan, in plain words, before anything is sent. stored: the records the commercial already holds.
export function guidesOnlyProblem(plan,stored){
 if(plan.human_receipts.length||plan.feedback.length||plan.provider_observations.length)return 'it carries a person\'s words, a receipt or provider figures';
 if(!plan.files.length)return 'it holds no files';
 const kinds=new Map(plan.files.map(f=>[f.external_id,f.kind]));
 for(const s of stored)if(s.external_id&&!kinds.has(s.external_id))kinds.set(s.external_id,s.kind);
 for(const f of plan.files){
  if(!LINK_SOURCE_KINDS.includes(f.kind))return f.name+' is a '+String(f.kind).replace(/_/g,' ')+', and the link records only 3D scenes and guides';
  const related=f.related_external_ids||[];
  if(f.kind==='scene_project'&&related.length)return 'the 3D scene '+f.name+' names other files itself';
  if(f.kind==='structural_guide'&&(!related.length||!related.every(id=>kinds.get(id)==='scene_project')))return 'the guide '+f.name+' is not linked to a 3D scene';
 }
 return null;
}

// io: {fetch, base, headers, upload}. say: one line out. lock: pl-release.lock's path. memory: a JSON file this link keeps of what it decided.
export function createHandoffs({project,outbox,io,say,lock,memory,now=Date.now}){
 const API=io.base+'/api/production-line?project_id='+encodeURIComponent(project);
 let kept={};try{kept=JSON.parse(fs.readFileSync(memory,'utf8'))||{};}catch{/* A first start. */}
 const remember=(name,entry)=>{kept[name]={...entry,at:new Date(now()).toISOString()};try{fs.writeFileSync(memory+'.swap',JSON.stringify(kept),{mode:0o600});renameOver(memory+'.swap',memory);}catch{/* Kept next time. */}};
 const call=async(url,init={})=>{
  try{const r=await io.fetch(url,{cache:'no-store',redirect:'manual',...init,headers:{...(init.headers||{}),...io.headers}});let json={};try{const v=await r.json();json=v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{/* The status says it. */}return {status:r.status,json};}
  catch{return {status:0,json:{error:'The Site could not be reached'}};}
 };
 // What is stored, read through the relay's own sources request, in the shape the planner reads.
 const load=async()=>{
  const out=await call(API+'&sources=1');const file=out.status===200?readSources(out.json,project):null;
  if(!file)throw new Error('The stored sources could not be read ('+out.status+')');
  const records=file.sources.map(s=>({id:s.id,external_id:s.external_id||undefined,kind:s.kind,mime:s.mime,hash:s.sha256,size:s.size,related_ids:s.related_ids,supersedes:s.supersedes||undefined}));
  return {line:{project_id:project,revision:file.line_revision,evidence:{records,claims:[]}},source_assets:file.sources.map(s=>({id:s.id,available:s.available}))};
 };
 const ioFor=copies=>({
  load,
  post:body=>call(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),
  putSource:async(id,bytes,mime)=>{const out=await sendBytes({projectId:project,kind:'source',id},bytes,mime,{fetch:io.fetch,base:io.base,headers:io.headers,upload:io.upload});return {status:out.status,json:out.json||{}};},
  bytesFor:async file=>{const copy=copies.files.get(copyKey(file.sha256,file.size_bytes));return copy?new Uint8Array(await copy.arrayBuffer()):null;},
 });
 const done=report=>report.results.every(r=>['recorded','uploaded','recorded_and_uploaded','unchanged'].includes(r.outcome));
 // A hand-off that waits for the owner is put on the Site, so the Import page opens it with nothing to connect or find (lib/production-line/staged-handoff.ts).
 // READY.json and the plan go as written; each copy goes up under its SHA-256, to the app or straight to private storage, and is checked there.
 const STAGED=io.base+'/api/production-line/staged?project_id='+encodeURIComponent(project);
 async function sendStaged(name,file,bytes){
  const q=new URLSearchParams({project_id:project,staged:name,sha256:file.sha256}).toString();
  const put=(more,body)=>call(io.base+'/api/production-line/staged?'+new URLSearchParams({project_id:project,name,sha256:file.sha256,...more}).toString(),{method:'PUT',headers:{'Content-Type':file.mime},body});
  const where=await call(io.base+'/api/production-line/upload?'+q);if(where.status!==200)return where;
  if(where.json.via==='stored')return put({finalize:'1'},null);
  if(where.json.via!=='blob')return put({},bytes);
  try{await io.upload(where.json.pathname,bytes,{access:'private',handleUploadUrl:io.base+'/api/production-line/upload?'+q,contentType:file.mime,multipart:bytes.byteLength>32*1024*1024,headers:io.headers});}
  catch(error){return {status:0,json:{error:'The upload did not finish: '+String(error?.message||error).slice(0,200)}};}
  return put({finalize:'1'},null);
 }
 async function stage(one,read,copies){
  const readyFile=await one.folder.file('READY.json');if(!readyFile)return 'READY.json is gone';
  const out=await call(STAGED,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'stage_handoff',name:one.name,ready_text:await readyFile.text(),plan_text:read.text})});
  if(out.status!==200||!Array.isArray(out.json.files))return 'the Site did not take it ('+out.status+'): '+String(out.json.error||'no answer').slice(0,200);
  for(const file of out.json.files){
   if(file.stored)continue;const copy=copies.files.get(copyKey(file.sha256,file.size));if(!copy)return 'a copy it lists is not in the folder';
   const sent=await sendStaged(one.name,file,new Uint8Array(await copy.arrayBuffer()));if(sent.status!==200)return 'a copy did not go up ('+sent.status+'): '+String(sent.json.error||'no answer').slice(0,200);
  }
  return null;
 }
 // One look at the outbox, oldest first. A guides-only hand-off is recorded here while nothing older waits for the owner. Every other one, and every one after a
 // hand-off that waits, is staged for his one tap on the Import page. Says one line for each hand-off it records or stages, once; returns what it did, for a test.
 async function turn(){
  if(lock&&fs.existsSync(lock))return 'release';
  if(!fs.existsSync(outbox))return 'no_outbox';
  const listed=await listHandoffs(nodeFolder(outbox),project);if(!listed.length)return 'none';
  let state=null,behind='';
  const note=(one,status,why,extra={})=>{if(kept[one.name]?.status!==status||kept[one.name]?.why!==why){say('hand-off '+one.name+' '+(status==='staged'?'staged on the Site · waits for the owner\'s one tap on the Import page · ':'waits for the owner · ')+why);remember(one.name,{status,why,...extra});}};
  for(const one of listed){
   if(kept[one.name]?.status==='recorded')continue;
   if(one.unread){behind||='an earlier hand-off could not be read';continue;}
   const read=await readPlan(one,project);if(Array.isArray(read)){note(one,'waits','it is refused: '+read[0]);behind||='an earlier hand-off is refused';continue;}
   // One staged for the owner that carries a person's words, a receipt or provider figures: only the Site can see whether his Import saved it, or whether his
   // word in a session's chat opened it to this link. Any other staged one is looked at as before, unless his word opened it.
   const words=read.plan.human_receipts.length+read.plan.feedback.length+read.plan.provider_observations.length>0;
   let onWord=false;
   if(kept[one.name]?.status==='staged'&&kept[one.name]?.plan===read.hash){
    const asked=await call(STAGED+'&name='+encodeURIComponent(one.name)+'&saved=1');
    if(asked.status===200&&asked.json.saved===true){remember(one.name,{status:'recorded',by:'The owner\'s import',plan:read.code});state=null;continue;}
    if(asked.status===200&&asked.json.on_word===true&&!behind)onWord=true;
    else if(words){behind||='an earlier hand-off waits for the owner';continue;}
   }
   state??=await load();
   const left=standing(await leftToRecord(read.plan,state));
   // Settled: nothing left to record, so it holds nothing back. A conflict, or nothing of it saved, is for him to look at, and what comes after it waits.
   if(left.state==='settled'){if(left.saved)remember(one.name,{status:'recorded',by:'already saved'});continue;}
   const copies=await openCopies(one,read.plan);if(Array.isArray(copies)){note(one,'waits',copies[0]);behind||='an earlier hand-off waits';continue;}
   const bad=await verifyCopies(copies,read.plan);if(bad.length){note(one,'waits',bad[0]);behind||='an earlier hand-off waits';continue;}
   let why=left.state==='look'?left.words.toLowerCase():behind||(onWord?'':guidesOnlyProblem(read.plan,state.line.evidence.records));
   if(!why){
    const dry=await runImport(read.plan,ioFor(copies),{commit:false});
    const over=capacityProblem(dry.capacity),stuck=dry.results.find(r=>!['planned','unchanged'].includes(r.outcome));
    why=over||(stuck?'its dry run says '+(stuck.reason||stuck.detail||stuck.outcome)+' for '+stuck.label:'');
   }
   if(!why){
    const report=await runImport(read.plan,ioFor(copies),{commit:true,refuseOverCapacity:true});
    if(done(report)){
     const files=report.results.filter(r=>r.outcome!=='unchanged').length;
     say('hand-off '+one.name+' recorded by this link · '+files+' file'+(files===1?'':'s')+' · plan '+read.code+' · '+(onWord?'on the owner\'s word in chat':'guides-only rule')+' · no Import tap needed');
     remember(one.name,{status:'recorded',by:onWord?'link on his word':'link',files,plan:read.code});state=null;continue;
    }
    const failed=report.results.find(r=>!['recorded','uploaded','recorded_and_uploaded','unchanged'].includes(r.outcome));state=null;
    why='recording stopped at '+(failed?failed.label+': '+(failed.detail||failed.outcome):'an unknown step')+'; nothing more was sent';
   }
   // It waits for the owner: staged for his one tap, once for this plan.
   behind||='an earlier hand-off waits for the owner';
   if(kept[one.name]?.status==='staged'&&kept[one.name]?.plan===read.hash)continue;
   const trouble=await stage(one,read,copies);
   if(trouble)note(one,'waits','it could not be staged: '+trouble+'. It stays in the folder for the Import page');
   else note(one,'staged',why,{plan:read.hash});
  }
  return behind?'waits':'done';
 }
 return {turn};
}
