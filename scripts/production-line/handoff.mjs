#!/usr/bin/env node
// Hand evidence to the Production Line as one finished folder. A producing session runs this once per hand-off:
//
//   node scripts/production-line/handoff.mjs --manifest <intent.json> --outbox <its hand-off folder>
//
// It builds the plan with the same builder as build-plan.mjs, makes an exact copy of every importable file named by
// its full SHA-256, hashes every copy again and holds it to the builder's own rules, writes the plan with every local
// path removed, and writes READY.json last. Each run builds in a folder of its own under a .partial name and renames it
// into place only when all of that is done, so the import page never sees half a hand-off and two runs at once cannot
// touch each other's files. Each run adds one folder; earlier ones stay and are read oldest first.
// It reads files and writes inside the outbox. It never contacts the Site, a server or a provider.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {buildPlan,offlineSteps,planErrors,canonicalPlanText,planCode,planLeaks,readyProblems,hashFile,bytesProblem,HANDOFF} from './plan-builder.mjs';
const args=process.argv.slice(2),known={manifest:true,plan:true,outbox:true},given={};
const usage=message=>{console.error((message?message+'\n':'')+'Usage: node scripts/production-line/handoff.mjs --manifest <intent.json> --outbox <hand-off folder>\n   or: node scripts/production-line/handoff.mjs --plan <IMPORT-PLAN.json> --outbox <hand-off folder>\nSee scripts/production-line/plan-builder.mjs for the manifest fields.');process.exit(2);};
for(let i=0;i<args.length;i++) {const name=args[i].startsWith('--')?args[i].slice(2):null;if(name===null||!(name in known)) usage('Unrecognised argument: '+args[i]);if(i+1>=args.length||args[i+1].startsWith('--')) usage('--'+name+' needs a value');given[name]=args[++i];}
if(!given.outbox||!given.manifest===!given.plan) usage('Give --outbox and exactly one of --manifest or --plan');
const fail=message=>{console.error(message);process.exit(1);};
const count=(n,one)=>n+' '+one+(n===1?'':'s'),STALE_MS=3600000;
let plan;
try {
  if(given.manifest) {const intent=JSON.parse(fs.readFileSync(given.manifest,'utf8'));plan=buildPlan(intent,intent.root?path.resolve(intent.root):path.dirname(path.resolve(given.manifest)));}
  else {plan=JSON.parse(fs.readFileSync(given.plan,'utf8'));const errors=planErrors(plan,plan?.project_id);if(errors.length) throw new Error('Plan rejected:\n- '+errors.join('\n- '));}
} catch(error) {fail(error.message);}
if(typeof plan.project_id!=='string'||!/^[a-z0-9][a-z0-9-]{0,118}$/.test(plan.project_id)) fail('The plan does not name a commercial');
// A hand-off carries no way back to this computer. Each file's path, the manifest paths and the session's working folder are taken out of the plan;
// anything else that holds a local path, an address or a credential-like string is named here and nothing is written, blocked items included,
// because their text stays in the plan too.
const leaks=planLeaks(plan);
if(leaks.length) fail('Hand-off not written. A hand-off carries no local path, address or credential, and the plan has one in: '+leaks.slice(0,12).join(', ')+(leaks.length>12?' and '+(leaks.length-12)+' more':'')+'. Reword '+(leaks.length===1?'that field':'those fields')+' and run again.');
// Only what the importer itself would record into an empty commercial is copied. Everything else stays in the plan with its reason, for the owner to read.
const steps=await offlineSteps(plan),verdict=new Map(steps.filter(step=>step.type==='source').map(step=>[step.external_id,step])),wanted=new Map(),left=[];
for(const file of plan.files) {
  const step=verdict.get(file.external_id);
  if(step?.status!=='new') {left.push(file.external_id+' · '+(step?.reason||'blocked'));continue;}
  if(typeof file.path!=='string'||!file.path) fail('The plan lists '+file.external_id+' as importable and does not say where its bytes are. A hand-off carries every importable file.');
  if(!wanted.has(file.sha256)) wanted.set(file.sha256,file);
}
const text=canonicalPlanText(plan),hash=createHash('sha256').update(text).digest('hex'),built=new Date(),name=built.toISOString().replace(/\.\d{3}Z$/,'Z').replace(/[-:]/g,'')+'-'+hash.slice(0,8);
if(Buffer.byteLength(text)>HANDOFF.maxPlanBytes) fail('The plan is larger than a hand-off can carry');
const outbox=path.resolve(given.outbox),target=path.join(outbox,name);
fs.mkdirSync(outbox,{recursive:true});
// A run that was killed outright cannot tidy up after itself. The unfinished folder it left is removed by a later run, once it is old enough that no run can still be writing it.
for(const entry of fs.readdirSync(outbox)) if(HANDOFF.partial.test(entry)) try {const full=path.join(outbox,entry),stat=fs.lstatSync(full);if(stat.isDirectory()&&Date.now()-stat.mtimeMs>STALE_MS) fs.rmSync(full,{recursive:true,force:true});} catch { /* Someone else removed it first. */ }
// The folder name is the second it was built and the start of the plan's SHA-256. A finished folder already there under that name is this same plan, handed over a moment ago.
const taken=()=>{let theirs=null;try {theirs=JSON.parse(fs.readFileSync(path.join(target,HANDOFF.ready),'utf8')).plan_sha256;} catch { /* Not a finished hand-off. */ }return theirs===hash?'This exact plan was handed over a moment ago: '+target:'Another folder took the name '+name+' in this same second. Run the hand-off again.';};
if(fs.existsSync(target)) fail('Hand-off not written. '+taken());
// Each run builds in a folder of its own and only ever removes that one.
let partial='',bytes=0;
const discard=()=>{if(partial) try {fs.rmSync(partial,{recursive:true,force:true});} catch { /* Left for a later run to remove. */ }partial='';};
// Interrupted from outside: the unfinished folder goes, and nothing with a hand-off's name is left behind.
for(const [signal,code] of [['SIGINT',130],['SIGTERM',143],['SIGHUP',129]]) process.on(signal,()=>{discard();console.error('Hand-off not written. The run was interrupted and its unfinished folder was removed.');process.exit(code);});
// Between files the run lets a waiting interruption through.
const breathe=()=>new Promise(resolve=>setImmediate(resolve));
try {
  partial=fs.mkdtempSync(target+'.partial-');
  for(const [sha256,file] of wanted) {
    // The original must be an ordinary file. A link could point anywhere, so it is refused and never followed.
    const stat=fs.lstatSync(file.path,{throwIfNoEntry:false});
    if(!stat||!stat.isFile()) throw new Error(file.name+' is '+(stat?.isSymbolicLink()?'a link to another file':'no longer an ordinary file on disk')+'. Hand over the file itself.');
    // A plan is built from the files themselves, so the name it lists is the file's own. One that differs was typed or edited by hand.
    const real=path.basename(file.path);
    if(real!==file.name) throw new Error('The plan lists '+file.external_id+' as '+file.name+', and the file on disk is called '+real+'. Build the plan from the files themselves.');
    const copy=path.join(partial,sha256);
    // Cloned where the disk allows, so a copy on the same volume costs no space. The original is never moved or changed.
    fs.copyFileSync(file.path,copy,fs.constants.COPYFILE_FICLONE);
    if(fs.statSync(copy).size!==file.size_bytes||hashFile(copy)!==sha256) throw new Error(file.name+' changed on disk after the plan was built. Run the hand-off again.');
    // The builder's own rules for a file's name and bytes, applied to the copy whichever way the plan came in.
    const own=bytesProblem(real,()=>fs.readFileSync(copy));
    if(own) throw new Error(file.name+' cannot be handed over. '+own+'.');
    fs.chmodSync(copy,0o444);bytes+=file.size_bytes;
    await breathe();
  }
  fs.writeFileSync(path.join(partial,HANDOFF.plan),text);
  if(hashFile(path.join(partial,HANDOFF.plan))!==hash) throw new Error('The plan could not be written exactly. Run the hand-off again.');
  // Exactly the plan and the copies it calls for, counted on disk, before the folder is called finished.
  const present=fs.readdirSync(partial).sort(),expected=[...wanted.keys(),HANDOFF.plan].sort();
  if(present.length!==expected.length||present.some((entry,index)=>entry!==expected[index])) throw new Error('The folder being built does not hold exactly the plan and its copies. Run the hand-off again.');
  const session=JSON.parse(text).current_claude_session,ready={schema:HANDOFF.schema,project_id:plan.project_id,handoff:name,plan_sha256:hash,plan_bytes:Buffer.byteLength(text),plan_code:planCode(hash),files:wanted.size,bytes,items:{files:plan.files.length,human_receipts:plan.human_receipts.length,feedback:plan.feedback.length,provider_observations:plan.provider_observations.length},built_at:built.toISOString(),claimed_by:typeof session==='string'&&session?session:null};
  const problems=readyProblems(ready,name,plan.project_id);if(problems.length) throw new Error('The hand-off could not describe itself: '+problems.join('; '));
  // READY.json goes in last, and the finished folder takes its real name in one step. If another run took that name first, this one steps back.
  fs.writeFileSync(path.join(partial,HANDOFF.ready),JSON.stringify(ready,null,1)+'\n');
  try {fs.renameSync(partial,target);partial='';} catch(error) {if(error.code==='ENOTEMPTY'||error.code==='EEXIST') throw new Error(taken());throw error;}
} catch(error) {discard();fail('Hand-off not written. '+error.message);}
// The one line for the owner counts what can be imported. What the plan lists and holds back is counted beside it and listed below with its reason.
const records=steps.filter(step=>step.type!=='source'),held=records.filter(step=>step.status!=='new'),kind={claim:'reported decision',note:'feedback',observation:'provider observation'};
console.log(plan.project_id+' hand-off ready: '+count(wanted.size,'file')+(left.length?' ('+left.length+' left out)':'')+', '+(bytes/1048576).toFixed(1)+' MB, '+count(records.length-held.length,'record')+(held.length?' ('+held.length+' blocked)':'')+', plan '+planCode(hash));
console.log('Folder: '+target);
if(left.length) console.log('Listed in the plan and left out of the copies ('+left.length+'):\n- '+left.join('\n- '));
if(held.length) console.log('Records the plan lists that cannot be imported ('+held.length+'):\n- '+held.map(step=>kind[step.type]+' '+step.external_id+' · '+(step.reason||'blocked')).join('\n- '));
console.log('Nothing was sent anywhere. The owner opens the import page for '+plan.project_id+', checks that it shows plan '+planCode(hash)+', and decides there.');
