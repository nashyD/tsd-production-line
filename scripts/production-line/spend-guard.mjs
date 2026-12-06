#!/usr/bin/env node
// spend-guard: the hook the owner installs in one producing session. Claude Code runs it before a tool call and hands it the call as JSON. It REFUSES OR LETS
// THROUGH. To let a call through it ends with exit 0 and prints nothing, so it never grants a permission; to refuse it ends with exit 2 and says why on the
// error stream, which Claude Code shows the session. A paid provider call is let through only when tsdpl check gave a pass for that step and quote moments ago
// and the application's own rule still passes on the gate file as it stands that second. In watch mode it refuses nothing and records what it would have refused.
// FILE-ONLY. It reads the call, its own lists, the gate file and the record of passes, and writes two files of its own in tsdpl/guard. It opens no connection
// and starts no other program. A session runs as the owner on this Mac and could write those files itself: the guard's record is the session's word, shown as that.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';

const self=fileURLToPath(import.meta.url),here=path.dirname(self),checkout=path.resolve(here,'../..');
export const GUARD_FORMAT='tsdpl-guard.v1',DEADLINE_MS=8000,STATE_EVERY_MS=30000,LEDGER_MOST=5*1024*1024;
export const LIST_KEYS=['provider_servers','paid_tools','free_tools','never_tools','shell_free','shell_paid','tier_check','class_check'];
const isObj=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
// One line of plain text for a file or the error stream: no control, format or direction character.
const plain=(text,max=600)=>String(text).replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu,' ').replace(/ {2,}/g,' ').slice(0,max).trim();
const sha=text=>createHash('sha256').update(text).digest('hex');
const sorted=value=>Array.isArray(value)?value.map(sorted):isObj(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,sorted(value[key])])):value;

// The lists. Eight keys and no others: patterns for the servers that are providers and for shell commands, names for tools, and two words that say whether a
// tier or a tool class that does not fit the pass is only logged or is refused. A list that cannot be read is no list, and the caller decides what that means.
export function readLists(file) {
  const raw=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!isObj(raw)||Object.keys(raw).some(key=>!LIST_KEYS.includes(key))||LIST_KEYS.some(key=>!Object.hasOwn(raw,key))) throw new Error('the lists file holds exactly the keys '+LIST_KEYS.join(', '));
  const names=key=>{const list=raw[key];if(!Array.isArray(list)||list.length>2000||list.some(item=>typeof item!=='string'||!item||item.length>200)) throw new Error(key+' is a list of names');return list;};
  const patterns=key=>names(key).map(text=>{try {return new RegExp(text,'i');} catch {throw new Error(key+' holds a pattern that cannot be read: '+plain(text,80));}});
  const word=key=>{if(raw[key]!=='log'&&raw[key]!=='refuse') throw new Error(key+' is log or refuse');return raw[key];};
  return {provider_servers:patterns('provider_servers'),paid_tools:new Set(names('paid_tools')),free_tools:new Set(names('free_tools')),never_tools:new Set(names('never_tools')),shell_free:patterns('shell_free'),shell_paid:patterns('shell_paid'),tier_check:word('tier_check'),class_check:word('class_check')};
}
// mcp__<server>__<tool>. The server may hold single underscores and hyphens, and a connector's server may be a bare id.
export function toolParts(name) {
  if(typeof name!=='string'||!name.startsWith('mcp__')) return null;
  const rest=name.slice(5),cut=rest.indexOf('__');
  return cut<1||cut===rest.length-2?null:{server:rest.slice(0,cut),tool:rest.slice(cut+2)};
}
const flagged=(input,key)=>isObj(input)&&(input[key]===true||(isObj(input.params)&&input.params[key]===true));
// What one call is, by its name and its input alone. No rule is loaded for this.
//   unlisted  a tool on no provider list: nothing to judge
//   free      a provider tool on the free list
//   quote     a generate call that only asks what the job would cost
//   never     a tool that syncs agents, buys credits or changes a plan: no pass covers it
//   paid      a named paid tool on any server, or any other tool on a provider server
export function classify(lists,name,input) {
  const parts=toolParts(name);if(!parts) return {kind:'unlisted'};
  const {server,tool}=parts,provider=lists.provider_servers.some(pattern=>pattern.test(server));
  if(lists.never_tools.has(tool)) return {kind:'never',tool};
  if(lists.paid_tools.has(tool)) return /generate/i.test(tool)&&flagged(input,'get_cost')?{kind:'quote',tool}:{kind:'paid',tool,known:true};
  if(!provider) return {kind:'unlisted'};
  if(lists.free_tools.has(tool)) return {kind:'free',tool};
  return /generate/i.test(tool)&&flagged(input,'get_cost')?{kind:'quote',tool}:{kind:'paid',tool,known:false};
}
// A shell command, part by part. A part that runs the production line's own tools or uploads to a presigned address is free; a part that reaches a provider is paid.
export function classifyShell(lists,command) {
  if(typeof command!=='string') return {kind:'unlisted'};
  const parts=command.split(/&&|\|\||[;|\n]/).map(part=>part.trim()).filter(Boolean).slice(0,200);
  return parts.some(part=>!lists.shell_free.some(pattern=>pattern.test(part))&&lists.shell_paid.some(pattern=>pattern.test(part)))?{kind:'paid',tool:'Bash',known:true}:{kind:'unlisted'};
}
// How many jobs one call makes: the requests of a batch, or the number of outputs it asks for. One when the input does not say.
export function usesOf(input) {
  const at=isObj(input)?(isObj(input.params)?{...input.params,...input}:input):{};
  for(const key of ['requests','items','jobs','generations','batch']) if(Array.isArray(at[key])&&at[key].length) return Math.min(at[key].length,99);
  for(const key of ['num_images','num_outputs','number_of_images','batch_size','count','n']) if(Number.isInteger(at[key])&&at[key]>=1) return Math.min(at[key],99);
  return 1;
}
const promptOf=input=>{const at=isObj(input)?(isObj(input.params)&&typeof input.params.prompt==='string'?input.params:input):{};return typeof at.prompt==='string'?at.prompt:null;};
// The tier and the class of a call, as far as its name and input show them. Each is a guess from field names nobody has confirmed yet, which is why the lists
// say "log" for both until the watch log has shown the real names.
function shapeOf(tool,input) {
  const text=isObj(input)?JSON.stringify(Object.fromEntries(Object.entries({...(isObj(input.params)?input.params:{}),...input}).filter(([key,value])=>/resolution|quality|size|tier|mode/i.test(key)&&(typeof value==='string'||typeof value==='number')))):'';
  return {tier:/1080|2160|\b4k\b|\buhd\b/i.test(text)?'final':/\b480|\b540|\bdraft\b|\bsd\b/i.test(text)?'draft':null,class:/video|motion|animation|seedance|clip/i.test(tool)?'video':/audio|voice|dubbing|music/i.test(tool)?'audio':/image|still|photo/i.test(tool)?'image':null};
}
const CLASS_OF={reference:'image',endcard:'image',clip:'video',scene:'video',animatic:'video',final:'video',voice:'audio',music:'audio'};
function misfit(lists,tool,input,verdict) {
  const seen=shapeOf(tool,input),role=verdict.step?verdict.step.split(':').at(-1):null,notes=[],stops=[];
  if(verdict.tier==='draft'&&seen.tier==='final') (lists.tier_check==='refuse'?stops:notes).push('the pass is for a 480p draft and the call asks for more');
  if(role&&seen.class&&CLASS_OF[role]&&CLASS_OF[role]!==seen.class) (lists.class_check==='refuse'?stops:notes).push('the pass is for '+verdict.step+' and the call makes '+seen.class);
  return {notes,stops};
}
// A path as the file system holds it, through any link, also when its last parts do not exist yet.
function real(target) {
  let at=path.resolve(target);const rest=[];
  for(let i=0;i<64;i++) {
    try {return path.join(fs.realpathSync(at),...rest);} catch {/* Not there, or a link to something that is not there: followed by hand below. */}
    let link=null;try {if(fs.lstatSync(at).isSymbolicLink()) link=fs.readlinkSync(at);} catch {/* Not there at all. */}
    if(link!==null) {at=path.resolve(path.dirname(at),link);continue;}
    const up=path.dirname(at);if(up===at) break;rest.unshift(path.basename(at));at=up;
  }
  return path.resolve(target);
}
const under=(folder,target)=>{const relative=path.relative(folder,target);return relative===''||(!!relative&&!relative.startsWith('..')&&!path.isAbsolute(relative));};
// What a Write or an Edit may never aim at: the gate file, the record of passes, the guard's own folder, a receipt or a refusal, the session's settings and the
// production line's own code in the checkout. Null when the file is none of those.
export function protectedPath(target,{dir,settings=[]}) {
  if(typeof target!=='string'||!target) return null;
  const file=real(target),root=real(dir);
  if(file===path.join(root,'GATE.json')) return 'the gate file, which only the relay writes';
  if(file===path.join(root,'sources.json')) return 'the stored sources file, which only the relay writes';
  if(under(path.join(root,'passes'),file)) return 'the record of passes, which only tsdpl check writes';
  if(under(path.join(root,'guard'),file)) return 'the spend guard\'s own record';
  if(under(root,file)&&/^(?:RECEIPT|REFUSAL)\.json$/.test(path.basename(file))) return 'a receipt or a refusal, which only the relay writes';
  if(/(?:^|[\\/])\.claude[\\/](?:settings|settings\.local|managed-settings)\.json$/.test(file)||settings.some(one=>real(one)===file)) return 'the settings of a session, which hold the guard itself';
  if(under(real(path.join(checkout,'scripts/production-line')),file)||under(real(path.join(checkout,'lib/production-line')),file)) return 'the production line\'s own code in the owner\'s checkout';
  return null;
}

// THE GUARD'S TWO FILES. STATE.json is one small report the relay reads: no prompt, no tool input and no path. LEDGER.jsonl is one line for each provider call
// the guard judged, with the names of the input's fields and never their values. Both are written whole, into the guard folder of the one tsdpl folder.
function readState(dir,project,mode) {
  try {const state=JSON.parse(fs.readFileSync(path.join(dir,'guard','STATE.json'),'utf8'));return isObj(state)&&state.format===GUARD_FORMAT&&state.project_id===project&&state.mode===mode&&isObj(state.counts)?state:null;} catch {return null;}
}
function guardFolder(dir) {
  const folder=path.join(dir,'guard');let stat=null;
  try {stat=fs.lstatSync(folder);} catch(error) {if(error.code!=='ENOENT') throw error;}
  if(stat&&(stat.isSymbolicLink()||!stat.isDirectory())) throw new Error('the guard folder inside the tsdpl folder is not a real folder');
  if(!stat) fs.mkdirSync(folder);
  return folder;
}
function writeState(dir,state) {
  const folder=guardFolder(dir),temporary=path.join(folder,'.STATE.'+process.pid+'.tmp');
  fs.writeFileSync(temporary,JSON.stringify(state,null,2)+'\n');fs.renameSync(temporary,path.join(folder,'STATE.json'));
}
function appendLedger(dir,line) {
  const file=path.join(guardFolder(dir),'LEDGER.jsonl');
  try {if(fs.statSync(file).size>LEDGER_MOST) fs.renameSync(file,path.join(dir,'guard','LEDGER.1.jsonl'));} catch {/* No ledger yet. */}
  fs.appendFileSync(file,JSON.stringify(line)+'\n');
}

function parseArgs(argv) {
  const out={dry:false};
  for(let i=0;i<argv.length;i++) {
    const name=argv[i];
    if(name==='--dry') {out.dry=true;continue;}
    if(!['--dir','--project','--mode','--lists','--settings'].includes(name)||i+1>=argv.length) throw new Error('the guard takes --dir <tsdpl folder> --project <commercial id> --mode watch|enforce [--lists <file>]');
    out[name.slice(2)]=argv[++i];
  }
  if(typeof out.dir!=='string'||path.basename(path.resolve(out.dir))!=='tsdpl') throw new Error('--dir is the folder named tsdpl inside the production folder');
  if(typeof out.project!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(out.project)) throw new Error('--project is the commercial id');
  if(out.mode!=='watch'&&out.mode!=='enforce') throw new Error('--mode is watch or enforce');
  return {...out,dir:path.resolve(out.dir),lists:out.lists?path.resolve(out.lists):path.join(here,'guard-tools.json')};
}
async function readInput() {
  const chunks=[];let size=0;
  for await (const chunk of process.stdin) {size+=chunk.length;if(size>16*1024*1024) throw new Error('the call handed to the guard is too large to read');chunks.push(chunk);}
  const raw=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!isObj(raw)) throw new Error('the guard was handed something that is no hook call');
  return raw;
}

// One run. It returns what the run decided; main turns that into an exit code and, for a refusal, one line on the error stream.
export async function judge({args,call,now=Date.now()}) {
  const {dir,project,mode,dry}=args,enforce=mode==='enforce',event=call.hook_event_name,tool=typeof call.tool_name==='string'?call.tool_name:'',input=call.tool_input;
  const stat=fs.lstatSync(dir);if(stat.isSymbolicLink()||!stat.isDirectory()) throw new Error('the tsdpl folder is not a real folder');
  let hash='';try {hash=sha(fs.readFileSync(self,'utf8')+fs.readFileSync(args.lists,'utf8')).slice(0,12);} catch {/* The lists are read again below, where it matters. */}
  const before=readState(dir,project,mode),at=new Date(now).toISOString();
  const state={format:GUARD_FORMAT,project_id:project,mode,guard_version:hash,installed_at:before?.installed_at||at,session_started_at:event==='SessionStart'?at:before?.session_started_at||null,last_run_at:at,last:before?.last||null,counts:{allowed:before?.counts.allowed|0,refused:before?.counts.refused|0,would_refuse:before?.counts.would_refuse|0}};
  // The state file is written at most every thirty seconds, and on a session start, on every verdict about a paid call or a protected file, and when the call
  // is the session's own tsdpl check, which reads this file within the same half minute.
  const touch=force=>{if(dry) return;if(force||!before||now-Date.parse(String(before.last_run_at))>=STATE_EVERY_MS||!(now>=Date.parse(String(before.last_run_at)))) writeState(dir,state);};
  const record=(verdict,step=null)=>{if(verdict==='free') return;state.last={at,verdict,step};state.counts[verdict==='allowed'?'allowed':verdict==='refused'?'refused':'would_refuse']++;};
  const ledger=(kind,verdict,reason,more={})=>{if(!dry) appendLedger(dir,{at,tool:plain(more.tool||tool,160),kind,verdict,reason:plain(reason,400),step:more.step??null,quote:more.quote??null,unit:more.unit??null,input_keys:isObj(input)?Object.keys(input).slice(0,40).map(key=>plain(key,60)):[],input_sha256:sha(JSON.stringify(sorted(input??null))),gate_revision:more.gate_revision??null});};
  const stopped=(kind,reason,more={})=>{const verdict=enforce?'refused':'would_refuse';record(verdict,more.step??null);ledger(kind,verdict,reason,more);touch(true);return {kind,verdict,reason,exit:enforce?2:0};};
  if(event==='SessionStart') {touch(true);return {kind:'start',verdict:'free',reason:'',exit:0};}
  if(event!==undefined&&event!=='PreToolUse') {touch(false);return {kind:'unlisted',verdict:'free',reason:'',exit:0};}
  // A Write or an Edit aimed at one of the files a session never writes.
  if(['Write','Edit','MultiEdit','NotebookEdit'].includes(tool)) {
    const target=isObj(input)?(input.file_path??input.notebook_path??input.path):null,base=typeof call.cwd==='string'&&call.cwd?call.cwd:process.cwd(),what=protectedPath(typeof target==='string'?path.resolve(base,target):null,{dir,settings:args.settings?[args.settings]:[]});
    if(!what) {touch(false);return {kind:'unlisted',verdict:'free',reason:'',exit:0};}
    return stopped('protected_write','This call writes '+what+'. A session never writes it. If the file is wrong, stop and tell the owner.');
  }
  const lists=readLists(args.lists),found=tool==='Bash'?classifyShell(lists,isObj(input)?input.command:null):classify(lists,tool,input);
  if(found.kind==='unlisted') {touch(tool==='Bash'&&isObj(input)&&typeof input.command==='string'&&/tsdpl(?:\.mjs)?\b[^\n;|&]*\bcheck\b/.test(input.command));return {kind:'unlisted',verdict:'free',reason:'',exit:0};}
  if(found.kind==='free'||found.kind==='quote') {ledger(found.kind,'free',found.kind==='quote'?'asks only what the job would cost':'on the free list');touch(false);return {kind:found.kind,verdict:'free',reason:'',exit:0};}
  if(found.kind==='never') return stopped('never','This tool syncs agents, buys credits or changes a plan, and no pass covers it. Only the owner does that, himself.');
  // A paid call. This is the one place the rules are loaded: the session tool, which holds the application's own rule and the record of passes.
  if(dry) return {kind:'paid',verdict:enforce?'refused':'would_refuse',reason:'A dry run reads no pass, so a paid call is judged as having none.',exit:enforce?2:0};
  const rules=await import(pathToFileURL(path.join(here,'tsdpl.mjs')).href),root=rules.safeDir(dir),asked={tool,uses:tool==='Bash'?1:usesOf(input),input_sha256:sha(JSON.stringify(sorted(input??null))),prompt:promptOf(input),now};
  // While the lists only log a tier or a class that does not fit, the pass is judged and stamped in one step. Once either is set to refuse, the call is judged
  // first and the pass is stamped only when the call is let through, so a call refused for its tier or its class uses none of the pass.
  const strict=lists.tier_check==='refuse'||lists.class_check==='refuse',verdict=await rules.spendVerdict({root,project,call:{...asked,stamp:!strict}}),more={step:verdict.step,quote:verdict.quote,unit:verdict.unit,gate_revision:verdict.gate_revision};
  const kind=found.known?'paid':'unknown_paid',fits=verdict.ok?misfit(lists,tool,input,verdict):{notes:[],stops:[]};
  if(!verdict.ok||fits.stops.length) return stopped(kind,verdict.ok?'This call does not fit the pass: '+fits.stops.join(', and ')+'. Check again for the job you are about to run.':verdict.reason,more);
  const stamped=strict?await rules.spendVerdict({root,project,call:{...asked,stamp:true}}):verdict;
  if(!stamped.ok) return stopped(kind,stamped.reason,more);
  record('allowed',verdict.step);ledger(kind,'allowed',stamped.reason+(fits.notes.length?' Noted, and not refused while the lists say log: '+fits.notes.join(', and ')+'.':''),more);touch(true);
  return {kind,verdict:'allowed',reason:stamped.reason,exit:0};
}

async function main(argv) {
  // The guard stops itself. A run that has not ended in eight seconds ends as a failure of the hook, which the owner's wrapper turns into a refusal for a
  // provider call in enforce mode and which every other call passes through.
  let mcp=false,enforce=argv.includes('enforce');
  const end=(code,line)=>{if(line) try {fs.writeSync(2,line+'\n');} catch {/* Nothing reads the error stream. */}process.exit(code);};
  const failed=why=>end(mcp&&enforce?2:1,'tsdpl spend guard: the guard itself failed'+(mcp&&enforce?', so this call is refused':'')+'. '+plain(why,300)+' Tell the owner once.');
  const timer=setTimeout(()=>failed('It did not finish within '+DEADLINE_MS/1000+' seconds.'),DEADLINE_MS);
  try {
    const args=parseArgs(argv);enforce=args.mode==='enforce';
    const call=await readInput();mcp=typeof call.tool_name==='string'&&call.tool_name.startsWith('mcp__');
    const out=await judge({args,call});clearTimeout(timer);
    if(args.dry) {process.stdout.write(JSON.stringify(out)+'\n');return end(out.exit);}
    return end(out.exit,out.exit===2?'tsdpl spend guard: refused. '+plain(out.reason,900):'');
  } catch(error) {clearTimeout(timer);return failed(error?.message||error);}
}
const direct=(()=>{try {return !!process.argv[1]&&fs.realpathSync(process.argv[1])===fs.realpathSync(self);} catch {return false;}})();
if(direct) await main(process.argv.slice(2));
