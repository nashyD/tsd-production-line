// Bounded local browser contract: the actual review client, synthetic records and intercepted media/API.
// No server, database, hosted request or real owner's decision. API persistence is deliberately not tested here.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {build,stop} from 'esbuild';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const media=process.env.TSDPL_TEST_MP4;
assert.ok(media&&fs.existsSync(media),'Set TSDPL_TEST_MP4 to a tiny synthetic four-second clip');
const out=process.env.TSDPL_MOBILE_OUT||fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-mobile-evidence-'));
fs.mkdirSync(out,{recursive:true});
const chrome=process.env.TSDPL_CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-mobile-chrome-'));
const M=await importTs(path.join(root,'lib/production-line/model.ts'));
const line=M.seedLine('sample-a','Synthetic phone fixture');line.revision=1;line.plan_version=2;
line.shots=[{id:'one',title:'Opening conversation · portrait'},{id:'two',title:'Closing portrait'}];line.candidates={};
const now=new Date().toISOString(),available={};
line.skips=['script','scene','voice','animatic'].map(node_id=>({id:'skip-'+node_id,node_id,reason:'Synthetic prerequisite',created_by:'fixture',created_at:now,withdrawn_at:null}));
const put=(node_id,mime)=>{const v={id:'00000000-0000-4000-8000-'+String(line.versions.length+1).padStart(12,'0'),node_id,number:1,asset_id:'asset-'+node_id,name:'SYNTHETIC '+node_id,hash:'a'.repeat(64),size:100,mime,duration_ms:mime.startsWith('video')?4000:null,input_versions:M.dependencies(line,M.nodeFor(line,node_id)),created_at:now,created_by:'fixture'};line.versions.push(v);line.current[node_id]=v.id;available[v.asset_id]=true;line.candidates[v.id]={via:'owner',tier:null,withdrawn_at:null};return v;};
for(const shot of line.shots){const v=put(shot.id+':reference','image/svg+xml');line.decisions.push({id:'synthetic-prerequisite-'+shot.id,version_id:v.id,hash:v.hash,decision:'approved',scopes:M.nodeFor(line,v.node_id).scopes,note:'Synthetic prerequisite only',actor:'fixture',created_at:now,watched_entire:false,heard_audio:false,input_versions:v.input_versions});put(shot.id+':clip','video/mp4');}
const snap={mode:'pilot',rollout:{project_id:line.project_id,stage:'review',revision:1,storage:'ready',updated_at:now},line,viewer_id:'fixture',project_title:'SYNTHETIC · Phone review',server_time:now,source_assets:[],final_releases:[],audit:[],commercials:[{id:'sample-a',title:'SYNTHETIC · Phone review',stage:'review'},{id:'cove',title:'SYNTHETIC · Other project',stage:'review'}],assets:line.versions.map(v=>({id:v.asset_id,name:v.name,mime:v.mime,available:true,storage_state:'ready',playback_url:'/fixture-media?kind='+v.mime+'&asset='+v.asset_id})),steps:M.nodes(line).map(n=>{const skip=M.activeSkip(line,n.id);return {...n,...M.statusFor(line,n.id,available),...(skip?{skip}:{} )};}),integration:{owner_feed:'not_connected',paid_generation:'disabled',client_delivery:'separate_approval_required'}};
const metrics=await importTs(path.join(root,'lib/production-line/metrics.ts'));
assert.ok(metrics.barFor(snap),'The synthetic snapshot must pass the real strict gate projection');
const sceneSnap=structuredClone(snap),sceneVersion={id:'00000000-0000-4000-8000-000000000005',node_id:'scene',number:1,asset_id:'asset-scene',name:'SYNTHETIC scene motion review.mp4',hash:'b'.repeat(64),size:fs.statSync(media).size,mime:'video/mp4',duration_ms:4000,input_versions:{script:'skip-synthetic',shot_plan:'plan-2'},created_at:now,created_by:'fixture'};
sceneVersion.input_versions=M.dependencies(sceneSnap.line,M.nodeFor(sceneSnap.line,'scene'));
sceneSnap.line.skips=sceneSnap.line.skips.filter(s=>s.node_id!=='scene');sceneSnap.line.versions.push(sceneVersion);sceneSnap.line.current.scene=sceneVersion.id;sceneSnap.line.candidates[sceneVersion.id]={via:'owner',tier:null,withdrawn_at:null};
sceneSnap.assets.push({id:sceneVersion.asset_id,name:sceneVersion.name,mime:'video/mp4',available:true,storage_state:'ready',playback_url:'/fixture-media?kind=video/mp4'});
sceneSnap.steps=sceneSnap.steps.map(step=>{if(step.id!=='scene')return step;const {skip,...rest}=step;return {...rest,state:'review',reasons:[]};});
assert.ok(metrics.barFor(sceneSnap),'Scene fixture passes the same strict gate');
const entry=`import React from 'react';import {createRoot} from 'react-dom/client';import ProductionLine from './app/production-line/production-line';
const scene=new URL(location.href).searchParams.has('scene');const snapshot=scene?${JSON.stringify(sceneSnap)}:${JSON.stringify(snap)};
const project=new URL(location.href).searchParams.get('project_id')||'sample-a';snapshot.line.project_id=project;snapshot.rollout.project_id=project;
snapshot.project_title=project==='cove'?'SYNTHETIC · Other project':'SYNTHETIC · Phone review';
window.fixture={posts:[],receipt:'not_recorded',snapshot};
window.fetch=async(url,options={})=>{const u=new URL(String(url),location.href);if(u.origin!==location.origin||u.pathname!=='/api/production-line')throw Error('Blocked nonfixture fetch');
 if(options.method==='POST'){const body=JSON.parse(options.body);window.fixture.posts.push(body);throw Error('Synthetic interrupted reply');}
 const body=u.searchParams.has('request_id')?{status:window.fixture.receipt,event_id:u.searchParams.get('request_id')}:snapshot;return new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}});};
createRoot(document.getElementById('root')).render(<ProductionLine initial={snapshot} viewerId="fixture" projectId={project} projectTitle={snapshot.project_title} pilot={false} initialStep={scene?'scene':'one:clip'}/>);`;
// A dependency in the bundle reads process.env as it loads, and a browser has no process, so the bundle opens with an empty one.
const bundle=await build({stdin:{contents:entry,loader:'tsx',resolveDir:root},bundle:true,write:false,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},banner:{js:'var process={env:{}};'},loader:{'.css':'empty'},logLevel:'silent'});
await stop(); // Release the bundler before the one browser starts.
const styles=['app/globals.css','app/production-line/review.css','app/production-line/glass.css','app/production-line/rail.css','app/production-line/account-meter.css'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n');
const html='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>'+styles+'</style><body style="margin:0"><div id="root"></div><script>'+bundle.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>';
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><rect width="360" height="640" fill="#b7ccca"/><rect x="90" y="90" width="180" height="440" fill="#4b7770"/><text x="35" y="40" font-size="24">SYNTHETIC PORTRAIT</text></svg>';
// Tiny caller-supplied synthetic fixture, never production footage.
const child=spawn(chrome,['--headless=new','--remote-debugging-pipe','--user-data-dir='+profile,'--no-first-run','--disable-extensions','--disable-background-networking','--disable-component-update','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND','about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
const tidy=()=>{child.kill('SIGKILL');fs.rmSync(profile,{recursive:true,force:true});};process.on('exit',tidy);
const limit=setTimeout(()=>{console.error('Mobile fixture exceeded 120 seconds');process.exit(2);},120000);
let seq=0,buffer='';const pending=new Map(),events=[],errors=[];
const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});child.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});
child.stdio[4].on('data',bytes=>{buffer+=bytes;let cut;while((cut=buffer.indexOf('\0'))>=0){const m=JSON.parse(buffer.slice(0,cut));buffer=buffer.slice(cut+1);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}else{events.push(m);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);if(m.method==='Fetch.requestPaused')void serve(m);}}});
async function serve(m){const u=new URL(m.params.request.url);let body='',mime='text/plain',status=200;
 if(u.origin==='http://127.0.0.1:5199'&&u.pathname==='/production-line'){body=html;mime='text/html';}
 else if(u.origin==='http://127.0.0.1:5199'&&u.pathname==='/fixture-media'){if(u.searchParams.get('kind')==='video/mp4'){body=fs.readFileSync(media);mime='video/mp4';}else{body=svg;mime='image/svg+xml';}}
 else {status=404;body='Blocked outside synthetic fixture';}
 await send('Fetch.fulfillRequest',{requestId:m.params.requestId,responseCode:status,responseHeaders:[{name:'Content-Type',value:mime}],body:Buffer.from(body).toString('base64')},m.sessionId);}
const {targetInfos}=await send('Target.getTargets'),{sessionId}=await send('Target.attachToTarget',{targetId:targetInfos.find(t=>t.type==='page').targetId,flatten:true});
const tab=(method,params={})=>send(method,params,sessionId),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const evaluate=async expression=>{const r=await tab('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
await tab('Page.enable');await tab('Runtime.enable');await tab('Fetch.enable',{patterns:[{urlPattern:'*'}]});
await tab('Emulation.setDeviceMetricsOverride',{width:390,height:664,deviceScaleFactor:1,mobile:true});await tab('Emulation.setTouchEmulationEnabled',{enabled:true});
async function until(expression){for(let i=0;i<100;i++){if(await evaluate(expression))return;await sleep(50);}throw Error('Timed out: '+expression);}
async function click(selector){await until(`!!document.querySelector(${JSON.stringify(selector)})`);const p=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);await tab('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await tab('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await sleep(120);}
const named=text=>`[aria-label=${JSON.stringify(text)}]`;
async function shot(name){const r=await tab('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));}
const posts=()=>evaluate('window.fixture.posts');
async function fresh(){await tab('Page.navigate',{url:'http://127.0.0.1:5199/production-line?project_id=sample-a'});await until('!!window.fixture&&!!document.querySelector(".lg-bar")');await evaluate('localStorage.clear()');await tab('Page.reload');await until('!!document.querySelector("video")&&document.querySelector("video").readyState>=2');await sleep(950);}
const passed=[];
try{
 await fresh();assert.equal((await posts()).length,0);await shot('client-clip');
 const targets=await evaluate('[...document.querySelectorAll(".lg-mobile-steps,.lg-rv-switch,.lg-bar-row button,.lg-tick")].filter(e=>e.getClientRects().length&&getComputedStyle(e).display!=="none").map(e=>({label:e.textContent,rect:e.getBoundingClientRect().toJSON()}))');
 assert.ok(targets.every(t=>t.rect.width>=44&&t.rect.height>=44),'Primary phone controls have 44px targets');
 await click('.lg-mobile-steps');await until('document.querySelector("dialog[open]")?.getAttribute("aria-label")==="Line map"');await shot('client-map');
 await evaluate('[...document.querySelectorAll("dialog[open] button")].find(e=>e.textContent==="Close").click()');await until('!document.querySelector("dialog[open]")');assert.equal((await posts()).length,0);passed.push('All steps opens and closes without recording a decision');
 await click('.lg-tick:nth-child(1)');await click('.lg-tick:nth-child(2)');await click('.lg-mobile-steps');await click('[aria-label^="Shot 2 clip:"]');await until('document.querySelector(".lg-title")?.textContent.includes("Shot 2")');assert.equal(await evaluate('[...document.querySelectorAll(".lg-tick input")].some(e=>e.checked)'),false);assert.equal((await posts()).length,0);passed.push('Changing the reviewed file clears both ticks without posting');
 await fresh();await click('.lg-bar-row .lg-btn--primary');assert.equal((await posts()).length,0);
 await click('.lg-tick:nth-child(1)');await click('.lg-bar-row .lg-btn--primary');assert.equal((await posts()).length,0);
 await click('.lg-tick:nth-child(2)');await click('.lg-bar-row .lg-btn--primary');await until('window.fixture.posts.length===1');
 let request=(await posts())[0];assert.equal(request.decision,'approved');assert.equal(request.version_id,'00000000-0000-4000-8000-000000000002');assert.equal(request.hash,'a'.repeat(64));assert.equal(request.watched_entire,true);assert.equal(request.heard_audio,true);
 await click('.lg-bar-row .lg-btn--primary');assert.equal((await posts()).length,1);await shot('client-interrupted-approval');passed.push('Both human ticks and exact version/hash required; repeated approval held after interrupted reply');
 await fresh();await click('.lg-btn--stack');await until('!!document.querySelector("textarea.lg-input")');assert.equal(await evaluate('document.querySelector(".is-composing .lg-btn--primary").disabled'),true);
 await click('textarea.lg-input');await tab('Input.insertText',{text:'Keep the entire microphone visible in the portrait frame.'});await shot('client-note');
 await tab('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await tab('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});assert.equal((await posts()).length,0);passed.push('Blank Send disabled; Return keeps the note without sending');
 await click(named('Cancel'));await until('!document.querySelector(".is-composing")');await click('.lg-btn--stack');assert.equal(await evaluate('document.querySelector("textarea.lg-input").value'),'');assert.equal((await posts()).length,0);passed.push('Cancel and reopen clear unsent notes');
 await click('textarea.lg-input');await tab('Input.insertText',{text:'Show the microphone.'});
 // Simulate the reduced visual viewport; desktop Chrome cannot show the native phone keyboard.
 await evaluate('Object.defineProperty(visualViewport,"height",{configurable:true,value:384});visualViewport.dispatchEvent(new Event("resize"))');await sleep(150);await shot('client-keyboard');
 const field=await evaluate('(()=>{const f=document.querySelector("textarea.lg-input").getBoundingClientRect(),s=document.querySelector(".is-composing .lg-btn--primary").getBoundingClientRect();return {field:f.toJSON(),send:s.toJSON(),wide:document.documentElement.scrollWidth>innerWidth+1}})()');assert.equal(field.wide,false);assert.ok(field.field.width>=220);assert.ok(field.send.bottom<=384+1,'Send must clear the simulated keyboard');
 await click('.is-composing .lg-btn--primary');await until('window.fixture.posts.length===1');request=(await posts())[0];assert.equal(request.decision,'changes_requested');assert.equal(request.version_id,'00000000-0000-4000-8000-000000000002');assert.ok(request.note.includes('Show the microphone.'));assert.equal(request.hash,'a'.repeat(64));await click('.is-composing .lg-btn--primary');assert.equal((await posts()).length,1);passed.push('Full-width note and Send above simulated keyboard; repeated send blocked on interrupted reply');
 await tab('Page.reload');await until('!!document.querySelector("#save-recovery")');assert.equal((await posts()).length,0);await shot('client-recovery');passed.push('Reload retains the unresolved-save marker without resubmission');
 await fresh();await evaluate('const s=document.querySelector("select[aria-label=Commercial]");s.value="cove";s.dispatchEvent(new Event("change",{bubbles:true}))');await until('location.search.includes("project_id=cove")&&!!document.querySelector(".lg-bar")');assert.equal((await posts()).length,0);
 const history=await tab('Page.getNavigationHistory');await tab('Page.navigateToHistoryEntry',{entryId:history.entries[history.currentIndex-1].id});await until('location.search.includes("project_id=sample-a")&&!!document.querySelector(".lg-bar")');assert.equal((await posts()).length,0);passed.push('Project switch and browser Back make no review request');
 await tab('Page.navigate',{url:'http://127.0.0.1:5199/production-line?project_id=sample-a&scene=1'});await until('!!document.querySelector("video")&&document.querySelector("video").readyState>=2');await sleep(250);await shot('client-scene');
 await evaluate(`document.querySelector(${JSON.stringify(named('Scene review scope'))}).scrollIntoView({block:'start'})`);await sleep(120);await shot('client-scene-context');
 assert.equal(await evaluate('getComputedStyle(document.querySelector(".lg-stage")).position'),'static','Scene context must scroll into view');
 assert.ok(await evaluate(`document.querySelector(${JSON.stringify(named('Scene review scope'))}).textContent.includes('Static views show layout only')`));assert.equal((await posts()).length,0);
 await click('.lg-btn--stack');await click('textarea.lg-input');await tab('Input.insertText',{text:'Show the continuous camera move.'});await click('.is-composing .lg-btn--primary');await until('window.fixture.posts.length===1');request=(await posts())[0];assert.equal(request.version_id,'00000000-0000-4000-8000-000000000005');assert.equal(request.hash,'b'.repeat(64));assert.equal(request.decision,'changes_requested');passed.push('Scene video and exact-version scope are readable in PL; send-back names that scene version');
 await fresh();await tab('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await click('.lg-btn--stack');await shot('client-desktop-note');assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth+1'),false,'Desktop note has no horizontal overflow');passed.push('Desktop composer retains readable layout');
 assert.deepEqual(errors,[],'Client runtime exceptions');fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({passed,scope:'Actual browser client with synthetic intercepted API; no D1 persistence or native keyboard claim'},null,2)+'\n');console.log('PASS '+passed.join('; '));
}catch(error){await shot('failure').catch(()=>{});const state=await evaluate('({url:location.href,text:document.body.innerText.slice(0,8000),posts:window.fixture?.posts})').catch(()=>null);fs.writeFileSync(path.join(out,'failure.json'),JSON.stringify({error:String(error),state,errors},null,2));throw error;}finally{clearTimeout(limit);tidy();}
