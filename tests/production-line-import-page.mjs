// The import page itself, driven in a real headless Chrome. The page is bundled from the source as it is, the Site is a
// stand-in that lives inside the page, and the hand-off folder is either in memory behind stand-in folder handles or a
// real folder on disk dropped through the browser's own drag and drop. LOCAL ONLY: nothing is served, the browser is
// started with every host name unresolvable, and no Site, local or hosted, is contacted. It writes only inside the
// ignored work directory.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
const chrome=process.env.TSDPL_CHROME||['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'].find(candidate=>fs.existsSync(candidate));
assert.ok(chrome,'Chrome was not found. This suite drives the real import page; set TSDPL_CHROME to the browser\'s path.');
const run=Date.now().toString(36),dir=path.resolve('work','test-import-page-'+run),P='cove',sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
fs.mkdirSync(dir,{recursive:true});

// What runs in the page before the bundle: a stand-in Site behind fetch, an in-memory folder behind stand-in folder handles, and a few hands to press and type with.
const SETUP=String.raw`(()=>{
const P=window.__P='cove',V=window.__V='viewer-1';
const site=window.__site={stage:'intake',viewer:V,line:{project_id:P,revision:0,evidence:{records:[],claims:[],notes:[],provider_observations:[]}},assets:[],log:[],events:new Map(),n:0,delay:0,putRate:0,vanish:new Set(),failStateGetAfterPut:false,putsAnswered:0};
const snapshot=()=>JSON.parse(JSON.stringify({viewer_id:site.viewer,mode:'pilot',line:site.line,source_assets:site.assets,rollout:{stage:site.stage,revision:1}}));
const reply=(status,json)=>new Response(JSON.stringify(json),{status,headers:{'Content-Type':'application/json'}});
const hex=window.__hex=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
window.fetch=async(input,init={})=>{
  const url=String(input),method=(init.method||'GET').toUpperCase(),entry={method,url};site.log.push(entry);
  if(site.delay) await new Promise(r=>setTimeout(r,site.delay));
  if(!url.startsWith('/api/production-line?project_id='+P)) {entry.foreign=true;return reply(404,{error:'unknown address'});}
  if(method==='GET') {
    if(url.includes('&rollout=1')) return reply(200,{project_title:'SYNTHETIC Sample B',rollout:{stage:site.stage,revision:1},line_revision:site.line.revision||null,server_time:new Date().toISOString()});
    if(site.failStateGetAfterPut&&site.putsAnswered) {site.failStateGetAfterPut=false;return reply(500,{error:'SIMULATED read failure'});}
    return reply(200,snapshot());
  }
  if(site.stage==='disabled') return reply(403,{error:'This commercial is closed to imports.'});
  const ev=site.line.evidence;
  if(method==='PUT') {
    if(site.putRate) await new Promise(r=>setTimeout(r,1000*(init.body.byteLength||0)/site.putRate));
    const id=new URL(url,'http://x.test').searchParams.get('source_id'),asset=site.assets.find(a=>a.id===id);if(!asset) return reply(404,{error:'No such source'});
    const bytes=new Uint8Array(await new Response(init.body).arrayBuffer()),rec=ev.records.find(r=>r.id===id);
    if(await hex(bytes)!==rec.hash) return reply(400,{error:'Bytes do not match the registered SHA-256'});
    if(!site.vanish.has(rec.external_id)) asset.available=true;
    site.putsAnswered++;entry.external_id=rec.external_id;return reply(200,{available:true,source_id:id});
  }
  const body=JSON.parse(init.body);entry.action=body.action;entry.external_id=body.external_id;
  if(site.events.has(body.event_id)) return reply(200,{...snapshot(),...site.events.get(body.event_id),duplicate:true});
  if(body.expected_revision!==site.line.revision) return reply(409,{error:'Shot S2a changed since it loaded'});
  const id='id-'+(++site.n),hashOf=sid=>ev.records.find(r=>r.id===sid)?.hash;let key;
  if(body.action==='record_source') {ev.records.push({id,external_id:body.external_id,hash:body.sha256,size:body.size_bytes,kind:body.kind,name:body.name,mime:body.mime,source_time:body.source_time,...(body.source_time_basis?{source_time_basis:body.source_time_basis}:{}),provenance:body.provenance,limitations:body.limitations,supersedes:body.supersedes||null,related_ids:body.related_ids||[]});site.assets.push({id,available:false});key='source_id';}
  else if(body.action==='source_note') {ev.notes.push({id,external_id:body.external_id,text:body.text,hash:body.hash,at_ms:body.at_ms,reported_by:body.reported_by,reported_at:body.reported_at||null,origin_ref:body.origin_ref||null});key='source_note_id';}
  else return reply(400,{error:'Unknown action in this stand-in'});
  site.line.revision++;site.events.set(body.event_id,{[key]:id});return reply(200,{...snapshot(),[key]:id});
};
// A file already saved for the commercial, as an earlier import would have left it.
window.__saved=async(ext,name,text)=>{const bytes=new TextEncoder().encode(text),id='id-'+(++site.n);site.line.evidence.records.push({id,external_id:ext,hash:await hex(bytes),size:bytes.byteLength,kind:'script_document',name,mime:'text/plain',source_time:null,provenance:'SYNTHETIC page test',limitations:'Software test only',supersedes:null,related_ids:[]});site.assets.push({id,available:true});site.line.revision++;return true;};
// An in-memory folder behind stand-in handles. Every file that is opened is written down.
const root=window.__fs={name:'cove-outbox',dirs:{},files:{}};
window.__reads=[];window.__access='granted';
const err=name=>Object.assign(new Error(name),{name});
const dir=node=>({kind:'directory',name:node.name,
  async getFileHandle(name) {const f=node.gone?null:node.files[name];if(!f) throw err('NotFoundError');return {kind:'file',name,async getFile() {window.__reads.push(node.name+'/'+name);const real=new File([f.bytes],name,{lastModified:1});if(!f.failReadOnce) return real;return {name,size:real.size,lastModified:1,stream:()=>real.stream(),text:()=>real.text(),arrayBuffer:async()=>{if(f.failReadOnce) {f.failReadOnce=false;throw err('NotReadableError');}return real.arrayBuffer();}};}};},
  async getDirectoryHandle(name) {const d=node.gone?null:node.dirs[name];if(!d) throw err('NotFoundError');return dir(d);},
  entries() {const list=[...Object.values(node.dirs).map(d=>[d.name,{kind:'directory',name:d.name}]),...Object.keys(node.files).map(n=>[n,{kind:'file',name:n}])];return (async function*(){for(const e of list) yield e;})();},
  async queryPermission() {return window.__access;},
  async requestPermission() {window.__access='granted';return 'granted';}});
window.showDirectoryPicker=async()=>dir(root);
// A hand-off the session removed from the folder: a handle already held for it finds nothing any more, as on a real disk.
window.__remove=name=>{root.dirs[name].gone=true;delete root.dirs[name];return true;};
const enc=new TextEncoder();
// One hand-off written into the in-memory folder with the page's own library, as the tool writes it.
window.__handoff=async(files,extra={},stamp='20261008T120000Z',readyOver={})=>{
  const lib=window.__lib,made=[];
  for(const f of files) {const bytes=enc.encode(f.text);made.push({bytes,plan:{external_id:f.ext,name:f.name,mime:'text/plain',size_bytes:bytes.byteLength,sha256:await hex(bytes),kind:'script_document',source_time:null,provenance:'SYNTHETIC page test',limitations:'Software test only',...(f.over||{})}});}
  const plan={schema_version:2,project_id:P,observed_at:'2026-10-07T22:30:00Z',owner:'SYNTHETIC',files:made.map(m=>m.plan),human_receipts:[],feedback:[],provider_observations:[],...extra};
  const text=lib.canonicalPlanText(plan),planBytes=enc.encode(text),sha=await hex(planBytes),name=stamp+'-'+sha.slice(0,8),node={name,dirs:{},files:{}};
  let copied=0,total=0;for(const m of made) if(!lib.fileProblem(m.plan)) {if(!node.files[m.plan.sha256]) {copied++;total+=m.bytes.byteLength;}node.files[m.plan.sha256]={bytes:m.bytes};}
  node.files['IMPORT-PLAN.json']={bytes:planBytes};
  node.files['READY.json']={bytes:enc.encode(JSON.stringify({schema:1,project_id:P,handoff:name,plan_sha256:sha,plan_bytes:planBytes.byteLength,plan_code:lib.planCode(sha),files:copied,bytes:total,items:{files:plan.files.length,human_receipts:plan.human_receipts.length,feedback:plan.feedback.length,provider_observations:plan.provider_observations.length},built_at:'2026-10-08T12:00:00.000Z',claimed_by:null,...readyOver}))};
  root.dirs[name]=node;return {name,code:lib.planCode(sha),copies:made.map(m=>m.plan.sha256)};
};
window.__button=label=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(label));
window.__click=label=>{const b=window.__button(label);if(!b||b.disabled) return false;b.click();return true;};
window.__type=(id,value)=>{const input=document.getElementById(id);if(!input||input.disabled) return false;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));return true;};
window.__writes=()=>site.log.filter(e=>e.method!=='GET').map(e=>e.method+' '+(e.action||'upload')+' '+(e.external_id||''));
window.__rows=()=>[...document.querySelectorAll('.import-queue li')].map(li=>({state:li.className,code:li.querySelector('.import-code')?.textContent||'',text:li.innerText.replace(/\s+/g,' ').trim(),chips:[...li.querySelectorAll('.import-chip')].map(c=>c.textContent.trim()),buttons:[...li.querySelectorAll('button')].map(b=>b.textContent.trim())}));
window.__open=code=>{const li=[...document.querySelectorAll('.import-queue li')].find(item=>item.querySelector('.import-code')?.textContent===code),b=li&&[...li.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith('Open'));if(!b||b.disabled) return false;b.click();return true;};
window.__kept=()=>new Promise(done=>{let r;try {r=indexedDB.open('tsdpl-folders',1);} catch {return done(['store unavailable']);}r.onupgradeneeded=()=>r.result.createObjectStore('folders');r.onsuccess=()=>{const all=r.result.transaction('folders').objectStore('folders').getAll();all.onsuccess=()=>{r.result.close();done(all.result.map(x=>x.name));};all.onerror=()=>done(['store unreadable']);};r.onerror=()=>done(['store unavailable']);});
window.__errors=[];window.addEventListener('error',e=>window.__errors.push(String(e.message)));window.addEventListener('unhandledrejection',e=>window.__errors.push('unhandled: '+String(e.reason&&e.reason.message||e.reason)));
})();`;
const abs=file=>JSON.stringify(path.resolve(file));
fs.writeFileSync(path.join(dir,'setup.js'),SETUP);
fs.writeFileSync(path.join(dir,'entry.tsx'),`import {createRoot} from 'react-dom/client';\nimport ImportClient from ${abs('app/production-line/import/import-client.tsx')};\nimport * as lib from ${abs('lib/production-line/import-plan.ts')};\nconst w=window as unknown as Record<string,unknown>;w.__lib=lib;\nw.__mount=(projectId:string,viewerId:string)=>{createRoot(document.getElementById('root')!).render(<ImportClient projectId={projectId} viewerId={viewerId}/>);return true;};\n`);
fs.writeFileSync(path.join(dir,'page.html'),'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>import page test</title><style>*,*::before,*::after{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif}button{font:inherit;cursor:pointer}h1,h2,h3,p,ol,ul,dl,dd{margin:0;padding:0}</style><link rel="stylesheet" href="page.css"></head><body><div id="root"></div><script src="setup.js"></script><script src="page.js"></script></body></html>');
// A dependency in the bundle reads process.env as it loads, and a browser has no process, so the bundle opens with an empty one.
{const {build}=await import('esbuild').catch(()=>{throw new Error('esbuild is needed to bundle the page for this suite; it is installed with vite.');});
  await build({entryPoints:[path.join(dir,'entry.tsx')],bundle:true,jsx:'automatic',format:'iife',define:{'process.env.NODE_ENV':'"production"'},banner:{js:'var process={env:{}};'},outfile:path.join(dir,'page.js'),logLevel:'silent'});}

// Real folders on disk for the cases that need the browser's own folder handles: two hand-off folders written by the hand-off tool,
// a production folder with a hand-off folder inside it, a hand-off folder with a stray file beside the hand-off, and a staged bundle.
const real=path.join(dir,'real'),node=(...args)=>{const out=spawnSync(process.execPath,args,{encoding:'utf8'});assert.equal(out.status,0,args.join(' ')+'\n'+out.stderr);return out.stdout;};
const produce=(name,tag)=>{const at=path.join(real,name);fs.mkdirSync(at,{recursive:true});const files=['a','b'].map(n=>{fs.writeFileSync(path.join(at,'SYNTHETIC-'+tag+'-'+n+'.txt'),'SYNTHETIC '+tag+' '+n+' '+run);return {path:'SYNTHETIC-'+tag+'-'+n+'.txt',kind:'script_document',label:tag+'-'+n,source_time:'2026-10-07T21:02:42Z',provenance:'SYNTHETIC page test',limitations:'Software test only'};});fs.writeFileSync(path.join(at,'intent.json'),JSON.stringify({project_id:P,observed_at:'2026-10-07T22:30:00Z',owner:'SYNTHETIC producer',current_claude_session:'SYNTHETIC page test session',files}));return at;};
const prodA=produce('prod-a','one'),prodB=produce('prod-b','two'),outbox=path.join(real,'outbox'),outbox2=path.join(real,'outbox2'),production=path.join(real,'production'),mixed=path.join(real,'mixed'),staged=path.join(real,'staged');
const codeA=/plan ([a-f0-9]{4}-[a-f0-9]{4})$/m.exec(node('scripts/production-line/handoff.mjs','--manifest',path.join(prodA,'intent.json'),'--outbox',outbox))[1],codeB=/plan ([a-f0-9]{4}-[a-f0-9]{4})$/m.exec(node('scripts/production-line/handoff.mjs','--manifest',path.join(prodB,'intent.json'),'--outbox',outbox2))[1];
fs.mkdirSync(production);fs.cpSync(outbox,path.join(production,'outbox'),{recursive:true});fs.writeFileSync(path.join(production,'SYNTHETIC-notes.txt'),'SYNTHETIC notes that are no hand-off');fs.mkdirSync(path.join(production,'takes'));
fs.cpSync(outbox,mixed,{recursive:true});fs.writeFileSync(path.join(mixed,'SYNTHETIC-stray.txt'),'SYNTHETIC stray file beside the hand-off');
node('scripts/production-line/build-plan.mjs','--manifest',path.join(prodA,'intent.json'),'--out',path.join(real,'PLAN.json'));node('scripts/production-line/stage-bundle.mjs','--plan',path.join(real,'PLAN.json'),'--out',staged);
// A plan and its two files for the by-hand route, as plain files on disk.
const byHand=path.join(real,'by-hand');fs.mkdirSync(byHand);
const handFiles=['x','y'].map(n=>{const bytes=Buffer.from('SYNTHETIC by hand '+n+' '+run),name='SYNTHETIC-hand-'+n+'.txt';fs.writeFileSync(path.join(byHand,name),bytes);return {external_id:P+':hand-'+n+':'+run,name,mime:'text/plain',size_bytes:bytes.length,sha256:sha(bytes),kind:'script_document',source_time:null,provenance:'SYNTHETIC page test',limitations:'Software test only'};});
fs.writeFileSync(path.join(byHand,'PLAN.json'),JSON.stringify({schema_version:2,project_id:P,observed_at:'2026-10-07T22:30:00Z',owner:'SYNTHETIC',files:handFiles,human_receipts:[],feedback:[],provider_observations:[]}));

const profile=fs.mkdtempSync(path.join(dir,'profile-')),browser=spawn(chrome,['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--disable-component-update','--disable-sync','--disable-default-apps','--host-resolver-rules=MAP * ~NOTFOUND','--window-size=1360,1000','about:blank'],{stdio:'ignore'});
const tidy=()=>{try {browser.kill('SIGKILL');} catch {}try {fs.rmSync(dir,{recursive:true,force:true});} catch {}};
process.on('exit',tidy);
let port='';for(let i=0;i<150&&!port;i++) {await sleep(100);try {port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];} catch {}}
assert.ok(port,'Chrome did not start');
const target=(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(entry=>entry.type==='page'),socket=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
let serial=0;const waiting=new Map(),problems=[],outside=[];
socket.onmessage=event=>{const m=JSON.parse(event.data);
  if(m.id&&waiting.has(m.id)) {const {resolve,reject}=waiting.get(m.id);waiting.delete(m.id);if(m.error) reject(new Error(m.error.message)); else resolve(m.result);}
  // The page's own files are answered from disk inside the debugging connection, under a loopback name. No server runs. Anything else is refused and written down.
  if(m.method==='Fetch.requestPaused') {const url=new URL(m.params.request.url),file=path.join(dir,decodeURIComponent(url.pathname));let body=null;try {if(url.hostname==='harness.localhost'&&path.dirname(file)===dir) body=fs.readFileSync(file);} catch {}
    if(!body&&url.pathname!=='/favicon.ico') outside.push(m.params.request.method+' '+m.params.request.url.slice(0,160));
    const type=file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'application/octet-stream';
    socket.send(JSON.stringify(body?{id:++serial,method:'Fetch.fulfillRequest',params:{requestId:m.params.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:type}],body:body.toString('base64')}}:{id:++serial,method:'Fetch.failRequest',params:{requestId:m.params.requestId,errorReason:'BlockedByClient'}}));}
  if(m.method==='Runtime.exceptionThrown') problems.push('exception: '+(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text).slice(0,300));};
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;waiting.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
const ev=async expression=>{const out=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});if(out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description||out.exceptionDetails.text);return out.result.value;};
const until=async(what,expression,limit=30)=>{for(let i=0;i<limit*10;i++) {const value=await ev(expression);if(value) return value;await sleep(100);}throw new Error('Timed out waiting for '+what+'. The page says: '+(await ev('document.body.innerText.slice(0,2200)')));};
await send('Page.enable');await send('Runtime.enable');await send('DOM.enable');await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
let pages=0;
// A fresh page for each case. What the browser keeps between visits is cleared unless the case is about exactly that.
const load=async({width=1360,height=1000,mobile=false,keep=false,mount=true}={})=>{
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:mobile?2:1,mobile});
  await send('Page.navigate',{url:'http://harness.localhost/page.html?case='+(++pages)});
  await until('the bundle',`typeof window.__mount==='function'&&location.search==='?case=${pages}'`,30);
  if(!keep) await ev(`new Promise(done=>{const r=indexedDB.deleteDatabase('tsdpl-folders');r.onsuccess=r.onerror=r.onblocked=()=>done(true);})`);
  if(mount) {await ev(`__mount(__P,__V)`);await until('the page',`!!document.querySelector('.import-drop')||!!document.querySelector('.import-folder')`);}
};
const text=()=>ev(`document.body.innerText.replace(/\\s+/g,' ')`),card=()=>ev(`document.querySelector('.import-handoff').innerText.replace(/\\s+/g,' ')`),rows=()=>ev(`__rows()`);
const dryDone=`/Dry run at [^\\n]*nothing was written/.test(document.body.innerText)&&![...document.querySelectorAll('button')].some(b=>/Stop the run|Running the dry run/.test(b.textContent))`;
const committed=`/: \\d+ recorded, \\d+ left as/.test(document.body.innerText)&&!__button('Stop the run')`;
// A real drop of real files or folders, as from Finder.
const drop=async(...files)=>{const data={items:[],files,dragOperationsMask:1};for(const type of ['dragEnter','dragOver','drop']) await send('Input.dispatchDragEvent',{type,x:680,y:300,data});};
// The same, let go exactly over one element: the middle of the headline in the drop target, whose words change while something is dragged over them.
const dropOn=async(selector,...files)=>{const at=await ev(`(()=>{const box=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:Math.round(box.left+box.width/2),y:Math.round(box.top+box.height/2)};})()`),data={items:[],files,dragOperationsMask:1};for(const type of ['dragEnter','dragOver','drop']) await send('Input.dispatchDragEvent',{type,x:at.x,y:at.y,data});};
const choose=()=>ev(`__click('Choose the hand-off folder')`);
const sound=async what=>{const errors=[...await ev('__errors'),...problems];assert.deepEqual(errors,[],what+': the page reported errors');problems.length=0;};
const file=(tag,n)=>`{ext:'ext-${tag}-${n}',name:'SYNTHETIC-${tag}-${n}.txt',text:'SYNTHETIC ${tag} ${n} ${run}'}`;
// Each case stands alone on a fresh page. A failing case ends the suite, unless TSDPL_PAGE_ALL is set: then every case is run and the failing ones are listed.
// TSDPL_PAGE_ONLY names the cases to run, separated by commas, when one is being worked on.
const only=process.env.TSDPL_PAGE_ONLY?process.env.TSDPL_PAGE_ONLY.split(','):null,failed=[],check=async(name,work)=>{if(only&&!only.includes(name)) return;try {await work();} catch(error) {if(!process.env.TSDPL_PAGE_ALL) throw error;failed.push(name+': '+String(error&&error.message||error).split('\n')[0].slice(0,260));problems.length=0;}};

try {
  // A hand-off with nothing to record is called saved only when every item of it is saved. One whose file conflicts with what is saved, or that its own plan
  // blocks, is listed for what it is, can be opened, and its dry run says why.
  await check('nothing to record',async()=>{await load({mount:false});
    await ev(`__saved('ext-c-1','SYNTHETIC-script.txt','the bytes saved last week')`);await ev(`__saved('ext-s-1','SYNTHETIC-same.txt','saved and unchanged')`);
    const conflict=await ev(`__handoff([{ext:'ext-c-1',name:'SYNTHETIC-script.txt',text:'the bytes the session changed today'}],{},'20261008T120000Z')`);
    const blocked=await ev(`__handoff([{ext:'ext-blk-1',name:'SYNTHETIC-held.txt',text:'held',over:{blocked_reason:'The session held this file back'}}],{},'20261008T130000Z')`);
    const saved=await ev(`__handoff([{ext:'ext-s-1',name:'SYNTHETIC-same.txt',text:'saved and unchanged'}],{},'20261008T140000Z')`);
    const partly=await ev(`__handoff([{ext:'ext-s-1',name:'SYNTHETIC-same.txt',text:'saved and unchanged'},{ext:'ext-blk-2',name:'SYNTHETIC-held-2.txt',text:'held too',over:{blocked_reason:'The session held this file back'}}],{},'20261008T150000Z')`);
    await ev(`__mount(__P,__V)`);await until('the drop target',`!!document.querySelector('.import-drop')`);await choose();
    await until('all four hand-offs to be compared with what is saved',`document.querySelectorAll('.import-queue li.is-look').length===2&&document.querySelectorAll('.import-queue li.is-done').length===2`);
    const by=Object.fromEntries((await rows()).map(row=>[row.code,row]));
    assert.match(by[conflict.code].text,/Nothing to record · 1 conflict/);assert.match(by[blocked.code].text,/Nothing to record · 1 blocked/);
    for(const item of [conflict,blocked]) {assert.match(by[item.code].state,/is-look/);assert.deepEqual(by[item.code].chips,[],'a hand-off that was never recorded is not called saved: '+by[item.code].text);assert.deepEqual(by[item.code].buttons,['Open'],'it can be opened');}
    assert.deepEqual(by[saved.code].chips,['Saved']);assert.deepEqual(by[partly.code].chips,['Nothing left to record · 1 blocked'],'a hand-off with a blocked item is not called saved');
    for(const item of [saved,partly]) assert.deepEqual(by[item.code].buttons,['Open'],'a folded hand-off can be opened too');
    assert.match(await card(),/Earlier hand-offs with nothing left to record \(2\)/);
    assert.equal(await ev(`document.querySelectorAll('.import-queue li.is-open').length`),0,'nothing with nothing to record opens by itself');assert.ok(!/^\(/.test(await ev('document.title')),'and none is counted as ready');
    // Opened by the owner, its dry run shows the conflict and its reason.
    assert.ok(await ev(`__open(${JSON.stringify(conflict.code)})`));await until('its dry run',dryDone);
    assert.match(await ev(`document.querySelector('.import-delta').innerText.replace(/\\s+/g,' ')`),/1 conflict/);assert.match(await text(),/Already recorded with different bytes/);
    assert.equal((await ev('__writes()')).length,0);await sound('nothing to record');});

  // A look at the folder that is under way ends with the folder: after Disconnect nothing is listed, nothing is opened and no file is read.
  await check('disconnect during a look',async()=>{await load({mount:false});
    await ev(`__handoff([${file('p2',1)},${file('p2',2)}])`);await ev(`__mount(__P,__V)`);await until('the drop target',`!!document.querySelector('.import-drop')`);
    await ev(`(__site.delay=1500,true)`);await choose();await until('the folder to connect',`!!__button('Disconnect')`);await sleep(350);
    assert.ok(await ev(`__click('Disconnect')`));const readSoFar=await ev('__reads.length');
    await sleep(4500);
    assert.equal(await ev('__reads.length'),readSoFar,'no file of the folder was opened after it was disconnected');
    assert.equal(await ev(`document.querySelectorAll('.import-queue li').length`),0);assert.ok(await ev(`!!document.querySelector('.import-drop')`));assert.ok(!/Dry run at|checked byte for byte/.test(await text()));
    assert.equal(await ev(`__button('Import')?.textContent.trim()||'Import'`),'Import','nothing is offered for import');assert.ok(!await ev(`!!document.getElementById('import-confirm')`),'no ID is typed to import');await sound('disconnect during a look');});

  // One read that fails once does not refuse a whole hand-off. It stays, says it could not be read just now, and opens on the next look the owner asks for.
  await check('a read that failed once',async()=>{await load({mount:false});
    const made=await ev(`__handoff([${file('p4',1)},${file('p4',2)}])`);await ev(`(__fs.dirs[${JSON.stringify(made.name)}].files[${JSON.stringify(made.copies[0])}].failReadOnce=true)`);
    await ev(`__mount(__P,__V)`);await until('the drop target',`!!document.querySelector('.import-drop')`);await choose();
    await until('the hand-off to be put down',`document.querySelectorAll('.import-queue li.is-unread').length===1`);
    const row=(await rows())[0];assert.match(row.text,/could not be read from the hand-off folder just now/);assert.ok(!/hand over again/i.test(row.text)&&!row.chips.includes('Refused'),row.text);assert.deepEqual(row.buttons,['Try again']);
    await sleep(600);assert.equal(await ev(`document.querySelectorAll('.import-queue li.is-refused').length`),0);assert.equal(await ev(`document.querySelectorAll('.import-queue li.is-unread').length`),1,'it is not retried in a loop by itself');
    assert.ok(await ev(`__click('Look again now')`));await until('the dry run after looking again',dryDone);
    assert.equal(await ev(`document.querySelector('.import-queue li.is-open .import-code').textContent`),made.code);assert.equal((await ev('__writes()')).length,0);await sound('a read that failed once');});

  // While the first, large file is still on its way nothing has been measured, so no time is promised.
  await check('the estimate',async()=>{await load({mount:false});
    // One large file, which goes up first and alone, five small ones behind it, and three notes that wait for those. The records are saved in a moment; the bytes take seconds.
    await ev(`__handoff([{ext:'ext-p5-big',name:'SYNTHETIC-cut.txt',text:'B'.repeat(9*1024*1024)},...Array.from({length:5},(_,i)=>({ext:'ext-p5-'+i,name:'SYNTHETIC-doc-'+i+'.txt',text:'SYNTHETIC doc '+i}))],{feedback:Array.from({length:3},(_,i)=>({external_id:'fb-p5-'+i,subject_external_id:'ext-p5-'+i,reported_by:'SYNTHETIC owner',reported_at:null,verbatim:'SYNTHETIC note '+i,at_ms:null}))})`);
    await ev(`__mount(__P,__V)`);await until('the drop target',`!!document.querySelector('.import-drop')`);await choose();await until('the dry run',dryDone,60);
    await ev(`(__site.delay=40,__site.putRate=1500*1024,true)`);await sleep(150);assert.ok(await ev(`__click('Import')`));
    await sleep(4300);
    const cells=await ev(`[...document.querySelectorAll('.import-meter>div')].map(cell=>cell.innerText.replace(/\\s+/g,' '))`);
    assert.match(cells[0],/^0 B of/,'the large file is still uploading: '+cells.join(' | '));assert.match(cells[2],/^Measuring… an estimate, once a file is stored$/,'no time is given before a file is stored: '+cells[2]);
    await until('the commit to finish',committed,60);assert.match(await card(),/9 recorded, 0 left as they are, 0 failed/);await sound('the estimate');});

  // Another window holds the import lock: nothing is sent, and the page does what its note says. The dry run is used up and the typed ID is gone.
  await check('the lock',async()=>{await load({mount:false});
    await ev(`__handoff([${file('p7',1)},${file('p7',2)}])`);await ev(`__mount(__P,__V)`);await until('the drop target',`!!document.querySelector('.import-drop')`);await choose();await until('the dry run',dryDone);
    await ev(`(()=>{window.__held=new Promise(release=>{window.__release=release;});navigator.locks.request('tsdpl-import:cove',()=>window.__held);return true;})()`);await sleep(200);
    await sleep(150);assert.ok(await ev(`__click('Import')`));
    await until('the note about the other window',`/Another window is importing this commercial right now/.test(document.body.innerText)`);
    const state=()=>ev(`(()=>{const b=__button('Import');return {disabled:b.disabled,why:document.getElementById('import-commit-why')?.textContent||'',writes:__writes().length};})()`);
    assert.deepEqual(await state(),{disabled:true,why:'An import has run since this dry run. Run the dry run again to see what is saved now.',writes:0});
    // A dry run that has been used up no longer shows its figures as if they still held: the card says why and offers to run it again.
    assert.ok(!await ev(`!!document.querySelector('.import-delta')||/Dry run at/.test(document.body.innerText)`),'a used-up dry run still shows its figures');assert.match(await text(),/An import has run since this dry run, so it no longer says what is saved\. Run it again\./);assert.ok(await ev(`!!__button('Run the dry run again')&&!__button('Run the dry run again').disabled`));
    // Typing the ID again is not enough: this dry run was made before the other window's run.
    await sleep(150);assert.equal((await state()).disabled,true);
    await ev(`(__release(),true)`);await sleep(200);assert.ok(await ev(`__click('Run the dry run again')`));await until('the new dry run',`${dryDone}&&!/An import has run since/.test(document.body.innerText)`);
    assert.ok(!/Another window is importing/.test(await text()),'the note goes when the next run starts');await sleep(150);assert.equal((await state()).disabled,false);await sound('the lock');});

  // More finished hand-offs than the page looks at: it says how many it passed over.
  await check('many hand-offs',async()=>{await load({mount:false});
    await ev(`(async()=>{for(let i=0;i<104;i++) await __handoff([{ext:'ext-p8-'+i,name:'SYNTHETIC-many-'+i+'.txt',text:'SYNTHETIC many '+i}],{},'20261001T'+String(1000000+i).slice(1)+'Z');return true;})()`);
    await ev(`__mount(__P,__V)`);await until('the drop target',`!!document.querySelector('.import-drop')`);await choose();
    await until('the page to say what it passed over',`/Looking at the newest 100 hand-offs\\. 4 older folders were passed over\\. Remove the saved ones from the folder\\./.test(document.body.innerText)`,60);
    await until('the oldest of those to open',dryDone,60);await sound('many hand-offs');});

  // The open hand-off is tied to its folder. Removed from the folder, or with the folder no longer readable, it is set aside with its dry run and the typed ID.
  await check('a hand-off that left its folder',async()=>{await load({mount:false});
    const made=await ev(`__handoff([${file('p10',1)},${file('p10',2)}])`);await ev(`__mount(__P,__V)`);await until('the drop target',`!!document.querySelector('.import-drop')`);await choose();await until('the dry run',dryDone);
    await sleep(150);assert.equal(await ev(`__button('Import').textContent.trim()`),'Import 2 items');
    // Import pressed straight after the session removed the hand-off: nothing is sent.
    await ev(`__remove(${JSON.stringify(made.name)})`);assert.ok(await ev(`__click('Import')`));
    await until('the hand-off to be set aside',`/no longer in the folder, so it was set aside and nothing was sent/.test(document.body.innerText)`);
    assert.equal((await ev('__writes()')).length,0);assert.equal(await ev(`__button('Import')?.textContent.trim()||'Import'`),'Import');assert.ok(!await ev(`!!document.querySelector('.import-delta')||!!document.querySelector('.import-queue li.is-open')`));
    // The same on a plain look, with no button pressed for the hand-off.
    const again=await ev(`__handoff([${file('p10',3)}],{},'20261008T130000Z')`);assert.ok(await ev(`__click('Look again now')`));await until('the next hand-off to open',dryDone);
    await ev(`__remove(${JSON.stringify(again.name)})`);assert.ok(await ev(`__click('Look again now')`));
    await until('the open hand-off to be set aside',`/The open hand-off is no longer in the folder, so it was set aside/.test(document.body.innerText)`);assert.ok(!await ev(`!!document.querySelector('.import-delta')`));
    // And when the browser stops letting the page read the folder.
    await ev(`__handoff([${file('p10',4)}],{},'20261008T140000Z')`);assert.ok(await ev(`__click('Look again now')`));await until('a hand-off to open',dryDone);
    await ev(`(window.__access='prompt',true)`);assert.ok(await ev(`__click('Look again now')`));
    await until('the open hand-off to be set aside',`/no longer lets this page read the folder, so the open hand-off was set aside/.test(document.body.innerText)`);
    assert.ok(!await ev(`!!document.querySelector('.import-delta')||!!document.querySelector('.import-queue li.is-open')`));assert.ok(await ev(`!!__button('Reconnect the folder')`));assert.equal((await ev('__writes()')).length,0);await sound('a hand-off that left its folder');});

  // Words. Another commercial's hand-off is said to be that, a session is named as a session, and the page does not explain pacing or repeat SHA-256.
  await check('words',async()=>{await load({mount:false});
    await ev(`__handoff([${file('p11',1)}],{},'20261008T120000Z',{project_id:'sample-a'})`);await ev(`__handoff([${file('p11',2)}],{open_human_gates:['SYNTHETIC gate: the end card still waits for a person']},'20261008T130000Z',{claimed_by:'SYNTHETIC rehearsal session'})`);
    await ev(`__mount(__P,__V)`);await until('the drop target',`!!document.querySelector('.import-drop')`);
    assert.ok(!/paid generation|file slots/i.test(await ev(`document.querySelector('.import-status').innerText`)),'before anything is read the line under the heading shows only what is known');
    await choose();await until('the dry run',dryDone);
    const listed=await rows(),other=listed.find(row=>row.state.includes('is-elsewhere')),mine=listed.find(row=>row.state.includes('is-open'));
    assert.match(other.text,/This hand-off belongs to another commercial\. Open that commercial's import page/);assert.ok(!/Could not be read|Refused|hand over again/i.test(other.text),other.text);
    assert.match(mine.text,/from session “?SYNTHETIC rehearsal session/);assert.ok(!/claimed by/i.test(mine.text));
    const all=await text(),handoffCard=await card();assert.ok(!/four at a time|a large one alone/.test(all),'pacing is not explained on the page');assert.ok(!/SHA-256/.test(handoffCard),'the hand-off card does not repeat SHA-256: '+handoffCard);
    assert.match(handoffCard,/1 file checked byte for byte\. Plan code/);assert.match(await ev(`document.querySelector('.import-status').innerText.replace(/\\s+/g,' ')`),/\d+ of \d+ file slots used/,'the file slots show once they are known');
    assert.ok(!/Paid generation Off/i.test(all));assert.match(all,/paid generation stays off/);
    // Shot S2a under the heading gives the time it was checked, to the minute, and no date. The dry run's own line is as short.
    const status=await ev(`document.querySelector('.import-status').innerText.replace(/\\s+/g,' ')`);assert.match(status,/^cove .*, checked \d{1,2}:\d{2} [AP]M /);assert.ok(!/\d{4}|EDT|EST/.test(status),status);
    assert.match(await ev(`document.querySelector('.lg-dry-note').innerText`),/^Dry run at \d{1,2}:\d{2} [AP]M · nothing was written$/);assert.ok(!/A commit would/.test(all),'the page says import where the owner presses Import');
    // What the plan holds is folded away unless something in it still waits for a person. This plan lists an open human gate, so it is shown, and says so in its heading.
    const holds=await ev(`(()=>{const fold=document.querySelector('.import-holds');return {open:fold.open,heading:fold.querySelector('summary').innerText.replace(/\\s+/g,' ').trim(),body:fold.innerText.replace(/\\s+/g,' ')};})()`);
    assert.equal(holds.open,true);assert.equal(holds.heading,'What this plan holds · 1 open human gate');assert.match(holds.body,/SYNTHETIC gate: the end card still waits for a person/);await sound('words');});

  // A file the Site takes back at the closing read is shown once, as failed, in the place of its earlier line.
  await check('a file taken back',async()=>{await load({mount:false});
    await ev(`__handoff([${file('l4',1)},${file('l4',2)},${file('l4',3)}])`);await ev(`(__site.vanish.add('ext-l4-2'),true)`);
    await ev(`__mount(__P,__V)`);await until('the drop target',`!!document.querySelector('.import-drop')`);await choose();await until('the dry run',dryDone);
    await sleep(150);assert.ok(await ev(`__click('Import')`));await until('the commit to finish',committed);
    const steps=await ev(`[...document.querySelectorAll('#import-commit .import-steps li')].map(li=>li.className+' | '+li.innerText.replace(/\\s+/g,' '))`);
    assert.equal(steps.length,3,'each item is listed once: '+steps.join(' // '));assert.equal(steps.filter(step=>/ext-l4-2/.test(step)).length,1);assert.match(steps.find(step=>/ext-l4-2/.test(step)),/tone-bad.*Failed\. Stored bytes were not verified after upload/);
    assert.match(await card(),/2 recorded, 0 left as they are, 1 failed/);await sound('a file taken back');});

  // The one closing read fails: the run is not thrown away. Every item is shown as the Site answered it, and one line says the read could not be made.
  await check('a failed closing read',async()=>{await load({mount:false});
    await ev(`__handoff([${file('l1',1)},${file('l1',2)},${file('l1',3)}])`);
    await ev(`__mount(__P,__V)`);await until('the drop target',`!!document.querySelector('.import-drop')`);await choose();await until('the dry run',dryDone);
    await ev(`(__site.failStateGetAfterPut=true,true)`);await sleep(150);assert.ok(await ev(`__click('Import')`));await until('the commit to finish',committed);
    const all=await text();assert.match(all,/the one read that confirms what was stored could not be made: SIMULATED read failure\./);assert.ok(!/The run stopped before it finished|Everything was sent/.test(all),'the run is reported and kept');
    assert.match(await card(),/3 recorded, 0 left as they are, 0 failed/);assert.match(await ev(`document.querySelector('.import-report').innerText.replace(/\\s+/g,' ')`),/Writes 3 .*Recorded 3 .*Failed 0/);await sound('a failed closing read');});

  // On a phone: nothing ends up under the bar at the foot, the hand-off card starts on the first screen, and the page says "choose" where there is nothing to drag from.
  await check('the phone',async()=>{await load({width:390,height:844,mobile:true,mount:false});
    await ev(`__handoff(Array.from({length:8},(_,i)=>({ext:'ext-p9-'+i,name:'SYNTHETIC-phone-'+i+'.txt',text:'SYNTHETIC phone '+i})))`);await ev(`__mount(__P,__V)`);await until('the drop target',`!!document.querySelector('.import-drop')`);
    assert.equal(await ev(`[...document.querySelectorAll('.import-drop .import-wide')].every(node=>getComputedStyle(node).display==='none')&&getComputedStyle(document.querySelector('.import-drop .import-narrow')).display!=='none'`),true,'the drop target says choose on a narrow screen');
    assert.ok(!/Drag it from Finder/.test(await ev(`document.querySelector('.import-drop').innerText`)));
    const cardTop=await ev(`Math.round(document.querySelector('.import-handoff').getBoundingClientRect().top)`);assert.ok(cardTop<560,'the hand-off card starts on the first screen: '+cardTop);
    assert.equal(await ev(`document.documentElement.scrollWidth<=document.documentElement.clientWidth`),true,'nothing overflows sideways');
    await choose();await until('the dry run',dryDone);
    // With a plan to import, the bar that asks for the typed ID is the last thing in the page's own flow and sticks to the foot of the screen,
    // so it takes its own room at the end and nothing can end up beneath it.
    await ev(`(window.scrollTo(0,document.documentElement.scrollHeight),true)`);await sleep(400);
    const at=await ev(`(()=>{const bar=document.querySelector('.import-dock'),dock=bar.getBoundingClientRect(),foot=bar.closest('.lg-bottom'),main=document.querySelector('.import-main'),note=document.querySelector('.import-foot').getBoundingClientRect(),list=[...document.querySelectorAll('.import-steps li')],last=list[list.length-1].getBoundingClientRect();return {dockTop:Math.round(dock.top),dockBottom:Math.round(dock.bottom),screen:window.innerHeight,lastBottom:Math.round(last.bottom),noteBottom:Math.round(note.bottom),held:getComputedStyle(foot).position,lastInMain:main.lastElementChild===foot,field:!!bar.querySelector('.lg-btn--primary'),atEnd:Math.abs(window.innerHeight+window.scrollY-document.documentElement.scrollHeight)<2,rows:list.length};})()`);
    // With nothing in the plan that waits for a person, what the plan holds is one folded row, and it opens with one press.
    assert.deepEqual(await ev(`(()=>{const fold=document.querySelector('.import-holds');return [fold.open,fold.querySelector('summary').innerText.trim(),/Production observed/.test(document.body.innerText)];})()`),[false,'What this plan holds',false]);
    assert.ok(await ev(`(document.querySelector('.import-holds summary').click(),true)`));await until('what the plan holds',`document.querySelector('.import-holds').open&&/Production observed/.test(document.body.innerText)`);
    // The way back in the top bar takes a thumb: 44px high where it can be pressed, whatever height it is drawn at.
    const back=await ev(`(()=>{const link=document.querySelector('.lg-rail .lg-switch'),press=getComputedStyle(link,'::after');return {drawn:Math.round(link.getBoundingClientRect().height),press:Math.round(parseFloat(press.height)||0),held:getComputedStyle(link).position};})()`);assert.ok(Math.max(back.drawn,back.press)>=44,'the way back is '+JSON.stringify(back));
    assert.equal(at.rows,8);assert.ok(at.atEnd);assert.ok(at.field,'Import is in the bar');assert.equal(at.held,'sticky');assert.ok(at.lastInMain);assert.ok(at.dockBottom<=at.screen,'the bar is on screen: '+JSON.stringify(at));assert.ok(at.lastBottom<=at.dockTop,'the last item can be scrolled clear of the bar: '+JSON.stringify(at));assert.ok(at.noteBottom<=at.dockTop,'the last line of the page can be scrolled clear of the bar: '+JSON.stringify(at));
    await sleep(150);assert.ok(await ev(`__click('Import')`));await until('the commit to finish',committed);
    // A run that finished whole, with no other hand-off waiting, leaves no bar over the page: every item it recorded can be read to the last line.
    await ev(`(window.scrollTo(0,document.documentElement.scrollHeight),true)`);await sleep(400);
    assert.equal(await ev(`document.querySelectorAll('#import-commit .import-steps li').length`),8);assert.ok(!await ev(`!!document.querySelector('.import-dock')`),'nothing is left to do, so the bar is gone');
    // The dry run this import used is not left on the page as if it still held: each item is listed once, with what happened to it.
    assert.equal(await ev(`document.querySelectorAll('.import-steps li').length`),8,'the used-up dry run repeats the list');assert.ok(!await ev(`!!document.querySelector('.import-delta')`));
    assert.ok(await ev(`document.querySelector('.import-foot').getBoundingClientRect().bottom<=window.innerHeight`),'the last line of the page is on screen');
    assert.equal(await ev(`document.documentElement.scrollWidth<=document.documentElement.clientWidth`),true);await sound('the phone');});

  // A commercial that is closed to imports: the one white button is the way to open it. Choosing a folder is still there, as an outline, and nothing asks for the ID.
  await check('closed',async()=>{await load({mount:false});await ev(`(__site.stage='disabled',true)`);await ev(`__mount(__P,__V)`);await until('the closed page',`/Closed to imports/.test(document.querySelector('h1')?.textContent||'')`);
    const primary=await ev(`[...document.querySelectorAll('.lg-btn--primary')].map(b=>b.tagName+' '+b.textContent.trim()+' '+(b.getAttribute('href')||''))`);assert.deepEqual(primary,['A Open the production line /production-line?project_id=cove']);
    // It is drawn as the ink button it is, white words on ink, also where it sits inside a notice.
    const drawn=await ev(`(()=>{const s=getComputedStyle(document.querySelector('.lg-btn--primary'));return {fill:s.backgroundImage+' '+s.backgroundColor,ink:s.color};})()`);assert.match(drawn.fill,/rgb\(13, 16, 20\)/,JSON.stringify(drawn));assert.match(drawn.ink,/^rgb\(255, 255, 255\)$/,JSON.stringify(drawn));
    assert.equal(await ev(`(()=>{const b=__button('Choose the hand-off folder');return !!b&&!b.disabled&&!b.classList.contains('lg-btn--primary');})()`),true);assert.ok(!await ev(`!!document.querySelector('.import-dock')||!!document.getElementById('import-confirm')`));
    // Opened in another tab and seen on coming back: the folder is the next thing to do, and it is the white button again.
    await ev(`(__site.stage='intake',window.dispatchEvent(new Event('focus')),true)`);await until('the open page',`/Bring files in/.test(document.querySelector('h1')?.textContent||'')`);
    assert.deepEqual(await ev(`[...document.querySelectorAll('.lg-btn--primary')].map(b=>b.textContent.trim())`),['Choose the hand-off folder']);assert.equal((await ev('__writes()')).length,0);await sound('closed');});

  // Real folders, through the browser's own drag and drop. Only a hand-off folder is kept between visits.
  const kept=()=>ev('__kept()'),folderLine=()=>ev(`document.querySelector('.import-folder-what')?.innerText.replace(/\\s+/g,' ')||''`);
  await check('real drops',async()=>{await load();
    // The whole production folder, with the hand-off folder one level down: not connected and not kept.
    await dropOn('.import-drop strong',production);await until('the page to turn the production folder away',`/holds other things and no finished hand-off directly inside it, so it was not connected/.test(document.body.innerText)`);
    assert.deepEqual(await kept(),[],'a folder that is no hand-off folder is never kept');assert.equal(await folderLine(),'');assert.equal(await ev(`document.querySelectorAll('.import-queue li').length`),0);
    // The hand-off folder itself: kept, and its hand-off opens by itself with the code the tool printed.
    await dropOn('.import-drop strong',outbox);await until('the hand-off folder to be remembered',`/Remembered in this browser for this commercial only/.test(document.body.innerText)`);await until('its dry run',dryDone);
    assert.deepEqual(await kept(),['outbox']);assert.equal(await ev(`document.querySelector('.import-queue li.is-open .import-code').textContent`),codeA);assert.match(await rows().then(list=>list[0].text),/from session “?SYNTHETIC page test session/);
    await sleep(150);
    // A loose file dropped anywhere changes nothing: the folder, the open hand-off, its dry run and the typed ID all stay.
    await drop(path.join(prodA,'intent.json'));await until('the page to say so',`/Loose files were dropped, so nothing changed/.test(document.body.innerText)`);
    assert.match(await folderLine(),/^outbox Remembered/);assert.equal(await ev(`document.querySelector('.import-queue li.is-open .import-code').textContent`),codeA);assert.ok(await ev(dryDone));assert.deepEqual(await kept(),['outbox']);
    // Another folder takes its place only after the owner says so.
    await drop(outbox2);await until('the question',`!!document.querySelector('.import-ask')`);
    assert.match(await ev(`document.querySelector('.import-ask').innerText.replace(/\\s+/g,' ')`),/Use outbox2 in place of outbox\? The open hand-off and its dry run are set aside\./);assert.deepEqual(await kept(),['outbox']);assert.match(await folderLine(),/^outbox /);
    assert.ok(await ev(`__click('Keep outbox')`));await sleep(200);assert.ok(!await ev(`!!document.querySelector('.import-ask')`));assert.match(await folderLine(),/^outbox /);assert.equal(await ev(`document.querySelector('.import-queue li.is-open .import-code').textContent`),codeA);
    await drop(outbox2);await until('the question again',`!!document.querySelector('.import-ask')`);assert.ok(await ev(`__click('Use outbox2')`));
    await until('the other folder to be connected',`/^outbox2 Remembered/.test(document.querySelector('.import-folder-what')?.innerText.replace(/\\s+/g,' ')||'')`);await until('its dry run',`${dryDone}&&document.querySelector('.import-queue li.is-open .import-code')?.textContent===${JSON.stringify(codeB)}`);
    assert.deepEqual(await kept(),['outbox2']);
    // The same folder dropped again is simply looked at again; nothing is asked.
    await drop(outbox2);await sleep(800);assert.ok(!await ev(`!!document.querySelector('.import-ask')`));assert.equal(await ev(`document.querySelector('.import-queue li.is-open .import-code').textContent`),codeB);
    assert.equal((await ev('__writes()')).length,0);await sound('real drops');
    // A later visit: the page gets the kept folder back, by name, and nothing else.
    await load({keep:true});await until('the kept folder',`/^outbox2\\s/.test(document.querySelector('.import-folder-what')?.innerText||'')`);await sound('a later visit');});
  // A hand-off folder with a stray file beside the hand-off is read for this visit and not kept.
  await check('a mixed folder',async()=>{await load();await drop(mixed);await until('the folder to connect',`/Read for this visit only/.test(document.body.innerText)`);await until('its dry run',dryDone);
    assert.match(await card(),/holds other things besides hand-offs, so it is read for this visit only and this browser does not keep it/);assert.deepEqual(await kept(),[]);
    // Letting go of it does not touch what the browser keeps for this commercial.
    assert.ok(await ev(`__click('Disconnect')`));await sleep(200);assert.ok(await ev(`!!document.querySelector('.import-drop')`));await sound('a mixed folder');});
  // A staged bundle dropped on the page goes the by-hand way and is never kept as the hand-off folder.
  await check('a staged bundle',async()=>{await load();await drop(staged);await until('the staged plan to load by hand',`!!document.querySelector('.import-holds')&&/2\\s*of 2 plan files matched by exact bytes/.test(document.querySelector('.import-tally')?.innerText.replace(/\\s+/g,' ')||'')`);
    assert.match(await card(),/holds a staged bundle, so its plan and files were taken the by-hand way below\. It is not kept as the hand-off folder\./);assert.deepEqual(await kept(),[]);assert.equal(await folderLine(),'');assert.ok(await ev(`!!document.querySelector('.import-drop')`));await sound('a staged bundle');});
  // A plan chosen by hand, then its files dropped loose: they go to that plan.
  await check('files dropped for a plan chosen by hand',async()=>{await load();
    const root=(await send('DOM.getDocument',{depth:0})).root.nodeId,input=(await send('DOM.querySelector',{nodeId:root,selector:'input[type=file][accept]'})).nodeId;assert.ok(input);
    await send('DOM.setFileInputFiles',{nodeId:input,files:[path.join(byHand,'PLAN.json')]});await until('the plan chosen by hand',`/0\\s*of 2 plan files matched by exact bytes/.test(document.querySelector('.import-tally')?.innerText.replace(/\\s+/g,' ')||'')`);
    await drop(...handFiles.map(item=>path.join(byHand,item.name)));
    await until('the dropped files to be matched to the plan',`/2\\s*of 2 plan files matched by exact bytes/.test(document.querySelector('.import-tally')?.innerText.replace(/\\s+/g,' ')||'')`);
    assert.equal(await folderLine(),'','loose files are not taken for a folder');assert.match(await card(),/2 dropped files went to the plan you chose by hand/);assert.deepEqual(await kept(),[]);await sound('files dropped for a plan chosen by hand');});
  assert.deepEqual(outside,[],'the page asked for something outside its own files');
} finally {try {socket.close();} catch {}tidy();}
if(failed.length) {console.error('FAILED cases ('+failed.length+'):\n- '+failed.join('\n- '));process.exit(1);}
console.log('PASS: the real import page in headless Chrome with a stand-in Site: a hand-off with nothing to record is called saved only when all of it is, and a conflicting or blocked one is listed for what it is and can be opened; a look ends with its folder; one failed read refuses nothing and is tried again; no time is promised before a file is stored; a held lock uses up the dry run and clears the ID; hand-offs passed over are counted; a hand-off removed from its folder is set aside before anything is sent; another commercial\'s hand-off, the session\'s name, pacing and SHA-256 are worded plainly; a file taken back by the closing read is listed once; a failed closing read keeps the report; nothing sits under the bar at 390 px; only a hand-off folder is kept by the browser, a new folder replaces it only on the owner\'s word, loose files change nothing or go to a plan chosen by hand, and a staged bundle is never kept');
