// Actual shared-connection React UI with synthetic directory handles and intercepted requests.
// No real filesystem grant, local server, hosted request or owner decision.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {build,stop} from 'esbuild';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out=process.env.TSDPL_SHARED_OUT||fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-shared-evidence-'));
fs.mkdirSync(out,{recursive:true});
const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-shared-test-'));
const entry=String.raw`import React from 'react';import {createRoot} from 'react-dom/client';import RelayHub from './app/production-line/relay/relay-hub';
const fixture=window.fixture={permission:'granted',wrong:false,readsFail:false,fetches:[],picks:0,allows:0,writes:[],dbs:new Map()};
const missing=()=>Object.assign(new Error('missing'),{name:'NotFoundError'});
function dir(name,parent=null){const dirs=new Map(),files=new Map();const h={kind:'directory',name,parent,dirs,files,
 async getDirectoryHandle(n,o={}){if(!dirs.has(n)){if(!o.create)throw missing();dirs.set(n,dir(n,h));}return dirs.get(n);},
 async getFileHandle(n,o={}){if(!files.has(n)){if(!o.create)throw missing();files.set(n,'');}return {kind:'file',name:n,getFile:async()=>{const bytes=new TextEncoder().encode(files.get(n));return {size:bytes.length,arrayBuffer:async()=>bytes.buffer};},createWritable:async()=>{let text='';return {write:async t=>{text=t;},close:async()=>{files.set(n,text);fixture.writes.push({name:n,text});},abort:async()=>{}};}};},
 async *entries(){for(const [n,h]of dirs)yield[n,h];for(const n of files.keys())yield[n,{kind:'file'}];},async removeEntry(n){files.delete(n);},
 async resolve(child){let at=child,parts=[];while(at&&at!==h){parts.unshift(at.name);at=at.parent;}return at===h?parts:null;},async queryPermission(){return fixture.permission;},async requestPermission(){fixture.allows++;return fixture.permission='granted';},async isSameEntry(other){return h===other;}};return h;}
fixture.root=dir('TSDPL Relay');window.showDirectoryPicker=async()=>{fixture.picks++;return fixture.wrong?dir('Documents'):fixture.root;};
Object.defineProperty(window,'indexedDB',{configurable:true,value:{open(name){if(fixture.readsFail)throw Error('Synthetic storage blocked');const req={};queueMicrotask(()=>{let rows=fixture.dbs.get(name),fresh=!rows;if(fresh){rows=new Map();fixture.dbs.set(name,rows);}req.result={createObjectStore(){},close(){},transaction(){const tx={};const store={get(key){const q={};queueMicrotask(()=>{q.result=rows.get(key);q.onsuccess?.();setTimeout(()=>tx.oncomplete?.(),0);});return q;},put(value,key){rows.set(key,value);setTimeout(()=>tx.oncomplete?.(),0);return {};},delete(key){rows.delete(key);setTimeout(()=>tx.oncomplete?.(),0);return {};}};tx.objectStore=()=>store;return tx;}};if(fresh)req.onupgradeneeded?.();req.onsuccess?.();});return req;}}});
window.fetch=async(url,options={})=>{const u=new URL(String(url),location.href);if(u.origin!==location.origin||u.pathname!=='/api/production-line'||!['alpha','beta'].includes(u.searchParams.get('project_id')))throw Error('Outside synthetic fixture');fixture.fetches.push({url:u.href,method:options.method||'GET'});return new Response('{}',{status:401,headers:{'Content-Type':'application/json'}});};
createRoot(document.getElementById('root')).render(<RelayHub viewerId="fixture" projects={[{id:'alpha',title:'Synthetic Alpha'},{id:'beta',title:'Synthetic Beta'}]}/>);`;
const bundle=await build({stdin:{contents:entry,loader:'tsx',resolveDir:root},bundle:true,write:false,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},loader:{'.css':'empty'},logLevel:'silent'});
await stop();
const styles=['app/globals.css','app/production-line/review.css','app/production-line/glass.css','app/production-line/relay/relay.css'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n');
const html='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+styles+'</style><body style="margin:0"><div id="root"></div><script>'+bundle.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>';
const child=spawn(chrome,['--headless=new','--remote-debugging-pipe','--user-data-dir='+profile,'--no-first-run','--disable-extensions','--disable-background-networking','--disable-component-update','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND','about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
const tidy=()=>{child.kill('SIGKILL');fs.rmSync(profile,{recursive:true,force:true});};process.on('exit',tidy);
const limit=setTimeout(()=>{console.error('Mobile fixture exceeded 120 seconds');process.exit(2);},120000);
let seq=0,buffer='';const pending=new Map(),events=[],errors=[];
const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});child.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});
child.stdio[4].on('data',bytes=>{buffer+=bytes;let cut;while((cut=buffer.indexOf('\0'))>=0){const m=JSON.parse(buffer.slice(0,cut));buffer=buffer.slice(cut+1);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}else{events.push(m);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);if(m.method==='Fetch.requestPaused')void serve(m);}}});
async function serve(m){const u=new URL(m.params.request.url),okay=u.origin==='http://127.0.0.1:5199'&&u.pathname==='/shared';await send('Fetch.fulfillRequest',{requestId:m.params.requestId,responseCode:okay?200:404,responseHeaders:[{name:'Content-Type',value:'text/html'}],body:Buffer.from(okay?html:'Blocked').toString('base64')},m.sessionId);}
const {targetInfos}=await send('Target.getTargets'),{sessionId}=await send('Target.attachToTarget',{targetId:targetInfos.find(t=>t.type==='page').targetId,flatten:true});
const tab=(method,params={})=>send(method,params,sessionId),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const evaluate=async expression=>{const r=await tab('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
await tab('Page.enable');await tab('Runtime.enable');await tab('Fetch.enable',{patterns:[{urlPattern:'*'}]});
await tab('Emulation.setDeviceMetricsOverride',{width:390,height:664,deviceScaleFactor:1,mobile:true});await tab('Emulation.setTouchEmulationEnabled',{enabled:true});
async function until(expression){for(let i=0;i<100;i++){if(await evaluate(expression))return;await sleep(50);}throw Error('Timed out: '+expression);}
async function click(selector){await until(`!!document.querySelector(${JSON.stringify(selector)})`);const p=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);await tab('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await tab('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await sleep(120);}
const named=text=>`[aria-label=${JSON.stringify(text)}]`;
async function shot(name){const r=await tab('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));}

const passed=[],text=()=>evaluate('document.body.innerText');
async function button(label){await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(e=>e.textContent===${JSON.stringify(label)});if(!b)throw Error('Missing button');b.click();})()`);await sleep(100);}
const wake=()=>evaluate("window.dispatchEvent(new Event('online'))");
const storage=async(key,value)=>evaluate(`(()=>{const key=${JSON.stringify(key)},value=${JSON.stringify(value)};if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);window.dispatchEvent(new StorageEvent('storage',{key,newValue:value}));})()`);
try{
 await tab('Page.navigate',{url:'http://127.0.0.1:5199/shared'});await until('document.body.innerText.includes("Choose the dedicated relay folder once")');
 assert.equal(await evaluate('fixture.fetches.length'),0);await evaluate('fixture.wrong=true');await button('Connect TSDPL Relay');assert.match(await text(),/Documents, Home/);assert.equal(await evaluate('fixture.fetches.length'),0);passed.push('Wrong root refused before network or folder write');
 await evaluate('fixture.wrong=false');await button('Connect TSDPL Relay');await until('fixture.fetches.length>=2&&fixture.writes.length>=2');
 assert.deepEqual(await evaluate('[...fixture.root.dirs.keys()]'),['alpha','beta']);assert.ok(await evaluate('fixture.writes.every(x=>JSON.parse(x.text).held==="signed_out")'));await shot('shared-phone');
 assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth+1'),false);passed.push('One synthetic root grant yields isolated real child paths and held gates');
 await button('Pause connection');await until('document.body.innerText.includes("Connection paused")');const stopped=await evaluate('fixture.fetches.length');await wake();await sleep(150);assert.equal(await evaluate('fixture.fetches.length'),stopped);passed.push('Pause stops further requests');
 await storage('tsdpl-shared-paused:fixture',null);await until('!document.body.innerText.includes("Connection paused")');await wake();await until(`fixture.fetches.length>${stopped}`);passed.push('Storage Resume event reaches an already paused tab');
 await storage('tsdpl-relay-paused:fixture|alpha','1');await until('document.body.innerText.includes("Resume this commercial")');await button('Resume this commercial');await until('!document.body.innerText.includes("Resume this commercial")');assert.equal(await evaluate('localStorage.getItem("tsdpl-relay-paused:fixture|alpha")'),null);passed.push('Separately paused project has an explicit Resume');
 const picks=await evaluate('fixture.picks');await evaluate('fixture.permission="prompt"');await wake();await until('document.body.innerText.includes("Reconnect saved folder")');await button('Reconnect saved folder');await until('document.body.innerText.includes("Shared connection on this Mac")');assert.equal(await evaluate('fixture.picks'),picks);assert.equal(await evaluate('fixture.allows'),1);passed.push('Reconnect reuses saved handle, no second picker');
 await evaluate('fixture.readsFail=true');await wake();await until('document.body.innerText.includes("Connection storage is unavailable")');assert.equal(await evaluate('[...document.querySelectorAll("button")].some(b=>b.textContent==="Connect TSDPL Relay")'),false);await shot('shared-storage-error');await evaluate('fixture.readsFail=false');await button('Retry saved connection');await until('document.body.innerText.includes("Shared connection on this Mac")');assert.doesNotMatch(await text(),/The saved connection cannot be used/);passed.push('Unreadable storage stays distinct from never-connected and recovers explicitly');
 await tab('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await shot('shared-desktop');assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth+1'),false);
 await button('Forget connection');await until('document.body.innerText.includes("Choose the dedicated relay folder once")');const before=await evaluate('fixture.fetches.length');await wake();await sleep(150);assert.equal(await evaluate('fixture.fetches.length'),before);assert.deepEqual(await evaluate('[...fixture.root.dirs.keys()]'),['alpha','beta']);passed.push('Forget preserves files and stops requests; desktop and phone have no overflow');
 assert.ok(await evaluate('fixture.fetches.every(x=>x.method==="GET")'));assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({passed,scope:'Synthetic handles/IndexedDB plus actual browser client. No real browser grant or hosted request.'},null,2));console.log('PASS '+passed.join('; '));
}catch(error){await shot('failure').catch(()=>{});fs.writeFileSync(path.join(out,'failure.json'),JSON.stringify({error:String(error),text:await text().catch(()=>null),errors},null,2));throw error;}finally{clearTimeout(limit);tidy();}
