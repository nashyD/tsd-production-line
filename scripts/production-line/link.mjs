#!/usr/bin/env node
// tsdpl link: the relay, run on the producer's own Mac in place of the browser relay hub tab. It takes the same turn the relay window
// takes (app/production-line/relay/relay-core.ts) over the session's tsdpl folder, every five seconds, and talks to the Site with this Mac's producer token.
// The token reaches only the relay's own requests, for the commercials it names; it can approve nothing and change nothing that is the owner's. It ends no
// dependence on the producer's own tools: `tsdpl offer`, `check`, `wait` and `watch` stay file-only and read and write the same folder as before.
//
//   node scripts/production-line/link.mjs --project <id> --dir <tsdpl folder> --site <https://...> [--once] [--token-file <file>]
//   node scripts/production-line/link.mjs save-token --project <id> [--token-file <file>]      (reads the token on stdin; kept owner-only, 0600)
//   node scripts/production-line/link.mjs save-bypass                                        (reads Vercel's automation bypass on stdin; 0600)
//   node scripts/production-line/link.mjs pair --project <id> [--project <id> ...] --site <https://...> [--label <name of this Mac>] [--token-file <file>]
//        (asks the Site for a token; the owner approves it with one tap on the Producer Macs page; this Mac collects it and keeps it owner-only, 0600.
//         Nothing is printed, copied or pasted. Restart `tsdpl link` for a commercial after its token changes.)
//
// The token is read from --token-file, else ~/.tsdpl/link/<project>.token, else the macOS Keychain (service tsdpl-link, account <project>).
// Vercel puts its own login in front of a protected address (a preview). Its automation bypass, from VERCEL_AUTOMATION_BYPASS_SECRET, else
// ~/.tsdpl/link/vercel-bypass, else the Keychain (service tsdpl-link, account vercel-bypass), goes with every request to the Site and never to Blob.
// It gets past Vercel's login only; the token still decides what the link may do.
// One link per commercial on one Mac: a second start for the same commercial stops at once.
// A finished hand-off in the commercial's outbox (../handoff beside --dir, or --handoff <dir>) whose files are all 3D scenes and guides is recorded by the
// link itself, exactly as the Import page records it; anything else waits for the owner's tap (scripts/production-line/link-handoff.mjs). Nothing while
// pl-release.lock is held.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {upload} from '@vercel/blob/client';
import {importTs} from './load-ts.mjs';
import {drillFolder,folderProblem} from './drill-folder.mjs';
import {createHandoffs} from './link-handoff.mjs';
import {saveSecret,readSecret,savedWords} from './secret-file.mjs';
import {renameOver} from './rename-over.mjs';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const {createRelay,RELAY}=await importTs(path.join(repo,'app/production-line/relay/relay-core.ts'));
const {measureLength}=await importTs(path.join(repo,'app/production-line/relay/media-length.ts'));
const {relayBytes}=await importTs(path.join(repo,'lib/production-line/upload-client.ts'));
const EXIT={ok:0,fault:1,usage:2};
const say=line=>process.stdout.write(new Date().toISOString().slice(11,19)+' '+line+'\n');
const stop=(code,line)=>{process.stderr.write('tsdpl link: '+line+'\n');process.exit(code);};
const args=process.argv.slice(2),command=args[0]&&!args[0].startsWith('--')?args.shift():'run',flags={};
for(let i=0;i<args.length;i++){const a=args[i];if(a==='--once'){flags.once=true;continue;}if(!['--project','--dir','--site','--token-file','--label','--handoff'].includes(a)||i+1>=args.length)stop(EXIT.usage,'Unknown or incomplete flag '+String(a).slice(0,40)+'. See the usage at the top of this file.');if(a==='--project')(flags.projects??=[]).push(args[i+1]);flags[a.slice(2)]=args[++i];}
const home=path.join(os.homedir(),'.tsdpl','link'),bypassFile=path.join(home,'vercel-bypass'),BYPASS=/^[A-Za-z0-9_-]{16,128}$/;

// SAVING VERCEL'S BYPASS: one per Mac, since one Vercel project serves every commercial. Read on stdin and kept owner-only, like the token.
if(command==='save-bypass'){
 const secret=fs.readFileSync(0,'utf8').trim();if(!BYPASS.test(secret))stop(EXIT.usage,'That is not a Vercel automation bypass. Paste the one the builder gave you for this Mac.');
 saveSecret(bypassFile,secret);
 say('saved · '+bypassFile+' · '+savedWords);process.exit(EXIT.ok);
}
// PAIRING: ask the Site for a token for the commercials named, wait for the owner's one tap on the Producer Macs page, and keep the token owner-only for each
// of them. The device code that collects it stays in this process; the token is written to its files and never printed.
if(command==='pair'){
 const projects=[...new Set(flags.projects||[])];if(!projects.length||projects.some(p=>!/^[A-Za-z0-9_-]{1,120}$/.test(p)))stop(EXIT.usage,'Name each commercial with --project <id>.');
 if(flags['token-file']&&projects.length>1)stop(EXIT.usage,'--token-file holds one commercial. Leave it out to keep one file per commercial.');
 const label=String(flags.label||os.hostname().split('.')[0]||'Producer Mac').trim().slice(0,60);
 let site='';try{const u=new URL(String(flags.site||''));const local=u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname);if((u.protocol!=='https:'&&!local)||u.username||u.password||(u.pathname!=='/'&&u.pathname!=='')||u.search||u.hash)throw new Error();site=u.origin;}catch{stop(EXIT.usage,'Name the Site with --site https://<address>.');}
 const pass=site.startsWith('https:')?readBypass():'';if(pass&&!BYPASS.test(pass))stop(EXIT.usage,'The Vercel automation bypass on this Mac is not one Vercel makes. Save it again with save-bypass.');
 const head={'Content-Type':'application/json',...(pass?{'x-vercel-protection-bypass':pass}:{})};
 let asked;try{asked=await fetch(site+'/api/production-line/pair',{method:'POST',headers:head,body:JSON.stringify({label,projects}),redirect:'manual',cache:'no-store'});}catch(error){stop(EXIT.fault,'The Site could not be reached: '+String(error?.message||error).slice(0,160));}
 const ask=await asked.json().catch(()=>({}));if(asked.status!==201||typeof ask.device!=='string')stop(EXIT.fault,'The Site did not take the request ('+asked.status+'): '+String(ask.error||'no answer').slice(0,200));
 const by=new Date(ask.expires_at).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'});
 say('asked · '+label+' · '+projects.join(', ')+' · code '+ask.code+' · the owner approves it on '+site+'/production-line/links by '+by+' ET');
 const until=Date.parse(ask.expires_at)+11*60000,wait=Math.min(10,Math.max(2,Number(ask.interval)||3))*1000;
 while(Date.now()<until){
  await new Promise(r=>setTimeout(r,wait));
  let r;try{r=await fetch(site+'/api/production-line/pair',{headers:{...head,'X-TSDPL-Pair':ask.device},redirect:'manual',cache:'no-store'});}catch{continue;}
  if(r.status===202||r.status>=500)continue;
  const out=await r.json().catch(()=>({}));
  if(r.status===200&&/^tsdpl_[A-Za-z0-9_-]{43}$/.test(String(out.token||''))){
   const files=projects.map(p=>flags['token-file']||path.join(home,p+'.token'));
   for(const f of files)saveSecret(f,out.token);
   say('approved · '+savedWords+' · '+files.join(', ')+' · ends '+String(out.expires_at).slice(0,10)+' · restart tsdpl link for '+(projects.length>1?'these commercials':'this commercial')+' to use it');process.exit(EXIT.ok);
  }
  if(r.status===403)stop(EXIT.fault,'The owner denied this request.');
  if(r.status===410)stop(EXIT.fault,out.status==='delivered'?'This request was already collected.':'The request ran out before the owner approved it. Run pair again.');
  stop(EXIT.fault,'Unexpected answer '+r.status+' while waiting for the owner.');
 }
 stop(EXIT.fault,'The request ran out before the owner approved it. Run pair again.');
}
const project=flags.project;if(typeof project!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(project))stop(EXIT.usage,'Name the commercial with --project <id>.');
const tokenFile=flags['token-file']||path.join(home,project+'.token');

// SAVING THE TOKEN: read on stdin, never on the command line, and kept where only this Mac's user can read it.
if(command==='save-token'){
 const token=fs.readFileSync(0,'utf8').trim();if(!/^tsdpl_[A-Za-z0-9_-]{43}$/.test(token))stop(EXIT.usage,'That is not a producer token. Paste the token the owner made for this Mac.');
 saveSecret(tokenFile,token);
 say('saved · '+tokenFile+' · '+savedWords);process.exit(EXIT.ok);
}
if(command!=='run')stop(EXIT.usage,'Commands: run (the default), pair, save-token and save-bypass.');

// THE SITE: https, or http on this Mac's loopback for a local copy. Nothing else.
let base='';try{const u=new URL(String(flags.site||''));const local=u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname);if((u.protocol!=='https:'&&!local)||u.username||u.password||(u.pathname!=='/'&&u.pathname!=='')||u.search||u.hash)throw new Error();base=u.origin;}catch{stop(EXIT.usage,'Name the Site with --site https://<address>.');}
const problem=folderProblem(flags.dir);if(problem)stop(EXIT.usage,problem);
function readToken(){
 const t=readSecret(tokenFile,line=>stop(EXIT.usage,line));if(t)return t;
 if(process.platform==='darwin'){try{return execFileSync('security',['find-generic-password','-s','tsdpl-link','-a',project,'-w'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{/* Not in the Keychain either. */}}
 return '';
}
const token=readToken();if(!/^tsdpl_[A-Za-z0-9_-]{43}$/.test(token))stop(EXIT.usage,'No producer token for '+project+' on this Mac. Ask the owner for one, then: node scripts/production-line/link.mjs save-token --project '+project);
function readBypass(){
 const given=String(process.env.VERCEL_AUTOMATION_BYPASS_SECRET||'').trim();if(given)return given;
 const t=readSecret(bypassFile,line=>stop(EXIT.usage,line));if(t)return t;
 if(process.platform==='darwin'){try{return execFileSync('security',['find-generic-password','-s','tsdpl-link','-a','vercel-bypass','-w'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{/* No bypass: an address without Vercel's login needs none. */}}
 return '';
}
// Only an https Site gets the bypass. A local copy on loopback has no Vercel login in front of it.
const bypass=base.startsWith('https:')?readBypass():'';if(bypass&&!BYPASS.test(bypass))stop(EXIT.usage,'The Vercel automation bypass on this Mac is not one Vercel makes. Save it again with save-bypass.');
const authorization={Authorization:'Bearer '+token,...(bypass?{'x-vercel-protection-bypass':bypass}:{})};

// ONE LINK PER COMMERCIAL: a pid file, taken over only from a link that has stopped.
fs.mkdirSync(home,{recursive:true,mode:0o700});
const pidFile=path.join(home,project+'.pid'),stateFile=path.join(home,project+'.state.json');
try{const other=Number(fs.readFileSync(pidFile,'utf8'));if(other&&other!==process.pid){try{process.kill(other,0);stop(EXIT.usage,'A link for '+project+' already runs on this Mac (pid '+other+').');}catch(error){if(error?.code==='EPERM')stop(EXIT.usage,'A link for '+project+' already runs on this Mac (pid '+other+').');}}}catch(error){if(error?.code!=='ENOENT'&&!(error instanceof RangeError))throw error;}
fs.writeFileSync(pidFile,String(process.pid),{mode:0o600});
const release=()=>{try{if(fs.readFileSync(pidFile,'utf8')===String(process.pid))fs.rmSync(pidFile,{force:true});}catch{/* Gone already. */}};

// THE TRANSPORT: the relay's request as it asked for it, with this Mac's token. A file's bytes go where the Site says, to it or straight to Blob.
const site={async send(request,signal){
 try{
  if(request.kind==='bytes')return await relayBytes(request,{fetch:globalThis.fetch.bind(globalThis),base,headers:authorization,signal,upload});
  const response=await fetch(base+request.path,{method:request.method,headers:{...request.headers,...authorization},body:request.body,redirect:'manual',cache:'no-store',signal});
  let json=null;try{const v=await response.json();json=v&&typeof v==='object'&&!Array.isArray(v)?v:null;}catch{/* The status says it. */}
  return {status:response.status,json};
 }catch{return {status:0,json:null};}
}};
// Lengths are read from the file's own bytes. A file whose length only a player could tell is left for the next turn, as a window behind another tab leaves it.
const duration=(bytes,mime)=>measureLength(bytes,mime,{visible:()=>false,element:async()=>null});
let remembered={readings:{}};try{remembered=JSON.parse(fs.readFileSync(stateFile,'utf8'));}catch{/* A first start. */}
const relay=createRelay({project_id:project,folder:drillFolder(flags.dir),site,origin:base,duration,remembered,sha256:async bytes=>createHash('sha256').update(bytes).digest('hex')});
const keep=()=>{try{fs.writeFileSync(stateFile+'.swap',JSON.stringify(relay.remembered()),{mode:0o600});renameOver(stateFile+'.swap',stateFile);}catch{/* Kept next turn. */}};
// The release lock the producer's tool stops on, where it lives on this Mac.
const releaseLock=process.env.TSDPL_RELEASE_LOCK||path.join(os.homedir(),'.tsdpl','pl-release.lock');
const handoffs=createHandoffs({project,outbox:path.resolve(flags.handoff||path.join(path.dirname(path.resolve(flags.dir)),'handoff')),io:{fetch:globalThis.fetch.bind(globalThis),base,headers:authorization,upload},say,lock:releaseLock,memory:path.join(home,project+'.handoffs.json')});
const HANDOFF_EVERY=6;let turns=0;
let last='',running=true;
const quit=async signal=>{if(!running)return;running=false;say('stopping · '+signal);try{await relay.hold('let_go');}catch{/* Stopping anyway. */}keep();release();process.exit(EXIT.ok);};
process.on('SIGINT',()=>void quit('SIGINT'));process.on('SIGTERM',()=>void quit('SIGTERM'));
say('link · '+project+' · '+base+' · '+path.resolve(flags.dir));
for(;;){
 let report=null;try{report=await relay.cycle();}catch(error){report={problem:{text:'The turn failed: '+(error instanceof Error?error.message:'unknown')}};}
 const now=report?.problem?'problem · '+String(report.problem.text||report.problem.code||'').slice(0,300):'ok';
 if(now!==last){say(now);last=now;}
 keep();
 // Every sixth turn, about every half minute, the outbox: a guides-only hand-off is recorded here, and its trouble never stops the relay.
 if(flags.once||turns++%HANDOFF_EVERY===0){try{await handoffs.turn();}catch(error){say('hand-off check failed · '+String(error instanceof Error?error.message:error).slice(0,200));}}
 if(flags.once||!running){release();process.exit(report?.problem?EXIT.fault:EXIT.ok);}
 await new Promise(resolve=>setTimeout(resolve,RELAY.probe_ms));
}
