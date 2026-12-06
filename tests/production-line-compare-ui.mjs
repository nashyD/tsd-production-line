// Side by side, the actual compare view in headless Chrome on synthetic stills drawn in the page: no server, no stored media, no hosted
// request and no real decision. Desktop and phone. It checks the pairs and the arrows, the pickers and the strip, zoom and pan moving both sides together,
// flicker and wipe offered only for the same shape, the stacked phone layout with a swipe between pairs, and the one request a pinned note sends.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {build,stop} from 'esbuild';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out=process.env.TSDPL_COMPARE_OUT||fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-compare-evidence-'));
fs.mkdirSync(out,{recursive:true});
const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-compare-test-'));
// Four synthetic shots drawn on canvases: three wide stills and one tall one, shot 4 with an earlier version. A mark sits in a different place on each, the way a
// prop drifts between shots.
const entry=String.raw`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import StillCompare from './app/production-line/still-compare';import {compareShots,openingPair} from './lib/production-line/compare';
const fixture=window.fixture={sent:[],refuse:false};
const draw=(w,h,hue,mark)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.fillStyle='hsl('+hue+',35%,22%)';g.fillRect(0,0,w,h);g.strokeStyle='rgba(255,255,255,.25)';for(let x=0;x<w;x+=40){g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke();}for(let y=0;y<h;y+=40){g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke();}g.fillStyle='#e8b04a';g.fillRect(mark[0]*w,mark[1]*h,w*.12,h*.12);g.fillStyle='#fff';g.font='bold '+Math.round(h/10)+'px sans-serif';g.fillText('SYNTHETIC',w*.05,h*.15);return c.toDataURL('image/png');};
const v=(n,shot,number,w,h,hue,mark)=>({id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),node_id:shot+':reference',number,asset_id:'a'+n,hash:String(n).repeat(64).slice(0,64),mime:'image/png',name:'v'+number,url:draw(w,h,hue,mark)});
const vs=[v(1,'S1',1,1600,900,210,[.30,.40]),v(2,'S2',1,1600,900,200,[.34,.40]),v(3,'S3',1,900,1600,30,[.30,.50]),v(4,'S4',1,1600,900,120,[.50,.50]),v(5,'S4',2,1600,900,125,[.55,.45])];
const snapshot={line:{shots:[{id:'S1',title:'Opening'},{id:'S2',title:'Desk'},{id:'S3',title:'Portrait'},{id:'S4',title:'Kitchen'}],versions:vs,current:{'S1:reference':vs[0].id,'S2:reference':vs[1].id,'S3:reference':vs[2].id,'S4:reference':vs[4].id},candidates:{}},
 assets:vs.map(x=>({id:x.asset_id,available:true,playback_url:x.url})),steps:[{id:'S1:reference',state:'approved'},{id:'S2:reference',state:'review'},{id:'S3:reference',state:'approved'},{id:'S4:reference',state:'changes_requested'}]};
const shots=compareShots(snapshot);
function App(){const [open,setOpen]=useState(false);return <div><button id="open" onClick={()=>setOpen(true)}>Open compare</button>{open&&<StillCompare shots={shots} start={openingPair(shots,'S2:reference')} pins={id=>id===vs[1].id?[{x:.5,y:.5,n:1,text:'Earlier pin'}]:[]} send={async p=>{fixture.sent.push(p);return fixture.refuse?null:{ok:true};}} blocked={false} mustFix={true} onClose={()=>setOpen(false)}/>}</div>;}
createRoot(document.getElementById('root')).render(<App/>);`;
const bundle=await build({stdin:{contents:entry,loader:'tsx',resolveDir:root},bundle:true,write:false,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},loader:{'.css':'empty'},logLevel:'silent'});
await stop();
const styles=['app/production-line/still-viewer.css','app/production-line/still-compare.css'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n');
const html='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+styles+'</style><body style="margin:0;background:#111"><div id="root"></div><script>'+bundle.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>';
if(process.env.TSDPL_COMPARE_PAGE)fs.writeFileSync(process.env.TSDPL_COMPARE_PAGE,html);
const child=spawn(chrome,['--headless=new','--remote-debugging-pipe','--user-data-dir='+profile,'--no-first-run','--disable-extensions','--disable-background-networking','--disable-component-update','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND','about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
const tidy=()=>{child.kill('SIGKILL');fs.rmSync(profile,{recursive:true,force:true});};process.on('exit',tidy);
const limit=setTimeout(()=>{console.error('Compare fixture exceeded 120 seconds');process.exit(2);},120000);
let seq=0,buffer='';const pending=new Map(),errors=[];
const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});child.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});
child.stdio[4].on('data',bytes=>{buffer+=bytes;let cut;while((cut=buffer.indexOf('\0'))>=0){const m=JSON.parse(buffer.slice(0,cut));buffer=buffer.slice(cut+1);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}else{if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);if(m.method==='Fetch.requestPaused')void serve(m);}}});
async function serve(m){const u=new URL(m.params.request.url),okay=u.origin==='http://127.0.0.1:5199'&&u.pathname==='/compare';await send('Fetch.fulfillRequest',{requestId:m.params.requestId,responseCode:okay?200:404,responseHeaders:[{name:'Content-Type',value:'text/html'}],body:Buffer.from(okay?html:'Blocked').toString('base64')},m.sessionId);}
const {targetInfos}=await send('Target.getTargets'),{sessionId}=await send('Target.attachToTarget',{targetId:targetInfos.find(t=>t.type==='page').targetId,flatten:true});
const tab=(method,params={})=>send(method,params,sessionId),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const evaluate=async expression=>{const r=await tab('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
async function until(expression,what=expression){for(let i=0;i<120;i++){if(await evaluate(expression))return;await sleep(50);}throw Error('Timed out: '+what);}
async function shot(name){const r=await tab('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));}
const press=async label=>{await until(`!![...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(label)}&&!b.disabled)`,'button '+label);await evaluate(`[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(label)}&&!b.disabled).click()`);await sleep(120);};
const disabled=label=>evaluate(`!![...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(label)})?.disabled`);
const pair=()=>evaluate(`document.querySelector('.tsd-cmp-nav .tsd-sv-name')?.textContent`);
const transforms=()=>evaluate(`[...document.querySelectorAll('.tsd-cmp-pane .tsd-sv-stage')].map(e=>e.style.transform)`);
const centre=sel=>evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height,top:r.top,bottom:r.bottom,left:r.left,right:r.right}})()`);
const loadedBoth=`[...document.querySelectorAll('.tsd-cmp-pane img')].length>=2&&[...document.querySelectorAll('.tsd-cmp-pane img')].every(i=>i.complete&&i.naturalWidth>0)&&[...document.querySelectorAll('.tsd-cmp-pane .tsd-sv-stage')].every(e=>parseFloat(e.style.width)>0)`;
const passed=[];
try{
 await tab('Page.enable');await tab('Runtime.enable');await tab('Fetch.enable',{patterns:[{urlPattern:'*'}]});
 await tab('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await tab('Page.navigate',{url:'http://127.0.0.1:5199/compare'});await until(`!!document.getElementById('open')`);
 // Opens on this shot beside the shot before it, with arrows through the pairs, and Close focused.
 await evaluate(`document.getElementById('open').click()`);await until(`!!document.querySelector('.tsd-cmp')`);await until(loadedBoth,'both stills drawn');
 assert.equal(await pair(),'Shot 1 → Shot 2');assert.equal(await evaluate('document.activeElement?.getAttribute("aria-label")'),'Close compare');assert.equal(await disabled('Previous pair'),true);
 assert.equal(await evaluate(`document.documentElement.style.overflow`),'hidden');assert.equal(await evaluate(`document.querySelectorAll('.tsd-cmp-pane .tsd-sv-pin').length`),1,'His pin on the right still is drawn');
 await shot('compare-desktop');passed.push('opens on shot 1 → shot 2 with his pin and Close focused');
 // Zoom and pan move both sides together.
 await press('Zoom in');let t=await transforms();assert.ok(t.length===2&&t.every(x=>x.includes('scale(1.5)')),JSON.stringify(t));
 const a=await centre('.tsd-cmp-pane .tsd-cmp-area');await tab('Input.dispatchMouseEvent',{type:'mousePressed',x:a.x,y:a.y,button:'left',buttons:1,clickCount:1});for(let i=1;i<=6;i++)await tab('Input.dispatchMouseEvent',{type:'mouseMoved',x:a.x+i*25,y:a.y+i*10,button:'left',buttons:1});await tab('Input.dispatchMouseEvent',{type:'mouseReleased',x:a.x+150,y:a.y+60,button:'left',buttons:0,clickCount:1});await sleep(80);
 t=await transforms();const moved=t.map(x=>x.match(/translate\(([-\d.]+)px, ([-\d.]+)px\) scale/));assert.ok(moved.every(m=>m&&Math.abs(Number(m[1]))>1),'Both sides moved: '+JSON.stringify(t));
 await evaluate(`document.querySelector('.tsd-sv-pct').click()`);await sleep(80);t=await transforms();assert.ok(t.every(x=>x.includes('translate(0px, 0px) scale(1)')),JSON.stringify(t));passed.push('zoom and pan move both sides together; Fit puts both back');
 // Same shape: flicker swaps them in place, wipe slides one over the other.
 assert.equal(await disabled('Flicker'),false);await press('Flicker');await until(`document.querySelectorAll('.tsd-cmp-one img').length===2`);
 const seen=new Set();for(let i=0;i<14;i++){seen.add(await evaluate(`document.querySelector('.tsd-cmp-top').style.opacity`));await sleep(90);}assert.deepEqual([...seen].sort(),['0','1'],'Flicker swaps the two');
 await press('Wipe');await until(`!!document.querySelector('.tsd-cmp-wipe input')`);assert.match(await evaluate(`document.querySelector('.tsd-cmp-top').style.clipPath`),/inset\(0(px)? 0(px)? 0(px)? 50%\)/);
 await evaluate(`(()=>{const r=document.querySelector('.tsd-cmp-wipe input');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(r,'20');r.dispatchEvent(new Event('input',{bubbles:true}));})()`);await sleep(60);assert.match(await evaluate(`document.querySelector('.tsd-cmp-top').style.clipPath`),/20%/);
 await shot('compare-wipe');await press('Side by side');passed.push('flicker swaps the two in place and wipe slides at the slider, for stills of the same shape');
 // On to 2 → 3: a wide beside a tall one, each fit whole, and flicker and wipe are not offered.
 await press('Next pair');await until(`document.querySelector('.tsd-cmp-nav .tsd-sv-name')?.textContent==='Shot 2 → Shot 3'`);await until(loadedBoth,'the tall still drawn');
 assert.equal(await disabled('Flicker'),true);assert.equal(await disabled('Wipe'),true);
 const tall=await evaluate(`(()=>{const p=document.querySelectorAll('.tsd-cmp-pane')[1],a=p.querySelector('.tsd-cmp-area').getBoundingClientRect(),s=p.querySelector('.tsd-sv-stage');return {areaH:a.height,stageH:parseFloat(s.style.height),stageW:parseFloat(s.style.width)}})()`);
 assert.ok(Math.abs(tall.stageH-tall.areaH)<1&&tall.stageW<tall.stageH,'The tall still is fit to height, uncropped: '+JSON.stringify(tall));
 await shot('compare-mixed');await press('Next pair');assert.equal(await pair(),'Shot 3 → Shot 4');assert.equal(await disabled('Next pair'),true);passed.push('arrows step 1→2, 2→3, 3→4 and stop at the end; a wide beside a tall one is fit whole with flicker and wipe withheld');
 // A side set to an earlier version, and a shot put on a side from the strip.
 await evaluate(`(()=>{const s=document.querySelector('[aria-label="Left still"]');const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set;set.call(s,[...s.options].find(o=>o.textContent==='Shot 4 v1 · earlier').value);s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await until(`document.querySelector('.tsd-cmp-nav .tsd-sv-name')?.textContent==='Your own pair'`);assert.equal(await evaluate(`document.querySelectorAll('.tsd-cmp-pane')[0].querySelector('.tsd-cmp-ask')`),null,'An earlier version takes no request');
 assert.match(await evaluate(`document.querySelectorAll('.tsd-cmp-pane')[0].getAttribute('aria-label')`),/Shot 4 · Kitchen v1 \(earlier\)/);
 await evaluate(`[...document.querySelectorAll('.tsd-cmp-thumb')].find(b=>b.getAttribute('aria-label').startsWith('Shot 1 '))?.click()`);await sleep(120);
 assert.match(await evaluate(`document.querySelectorAll('.tsd-cmp-pane')[0].getAttribute('aria-label')`),/Shot 1 · Opening v1/,'The strip puts a shot on the side he picked last');passed.push('a picker sets a side to an earlier version, and the strip puts any shot on the side he picked');
 // A note pinned on the right still: one review request on the version at that step, saying what it was seen beside.
 await evaluate(`document.querySelectorAll('.tsd-cmp-pane')[1].querySelector('.tsd-cmp-ask').click()`);await until(`!!document.querySelector('.tsd-cmp-note')`);const r=await evaluate(`(()=>{const a=document.querySelectorAll('.tsd-cmp-pane')[1].querySelector('.tsd-cmp-area').getBoundingClientRect();return {x:a.x+a.width/2,y:a.y+a.height/2}})()`);
 await tab('Input.dispatchMouseEvent',{type:'mousePressed',x:r.x,y:r.y,button:'left',buttons:1,clickCount:1});await tab('Input.dispatchMouseEvent',{type:'mouseReleased',x:r.x,y:r.y,button:'left',buttons:0,clickCount:1});await until(`!!document.querySelector('.tsd-cmp-pane .tsd-sv-pin.is-new')`,'the new pin');
 await evaluate(`(()=>{const i=document.querySelector('.tsd-cmp-note input');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(i,'The mug moved left');i.dispatchEvent(new Event('input',{bubbles:true}));})()`);await press('Send');await until(`fixture.sent.length===1`);
 const sent=await evaluate('fixture.sent[0]');assert.equal(sent.action,'review');assert.equal(sent.decision,'changes_requested');assert.equal(sent.version_id,'00000000-0000-4000-8000-000000000005');assert.equal(sent.note,'The mug moved left Seen beside Shot 1 · Opening v1.');
 assert.ok(Math.abs(sent.marks[0].x-.5)<.02&&Math.abs(sent.marks[0].y-.5)<.02&&sent.marks[0].blocking===true,JSON.stringify(sent.marks));await until(`document.body.innerText.includes('Sent: changes requested on Shot 4')`);passed.push('a pinned note sends one review request on the version at that step, with what it was seen beside');
 // Esc closes it, with nothing left behind.
 await tab('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await tab('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await until(`!document.querySelector('.tsd-cmp')`);
 assert.equal(await evaluate(`document.documentElement.style.overflow`),'');passed.push('Esc closes it and the page scrolls again');
 // Phone: the two stack, nothing runs off the side, and a swipe at fit steps to the next pair.
 await tab('Emulation.setDeviceMetricsOverride',{width:390,height:780,deviceScaleFactor:2,mobile:true});await tab('Emulation.setTouchEmulationEnabled',{enabled:true});
 await evaluate(`document.getElementById('open').click()`);await until(`!!document.querySelector('.tsd-cmp')`);await until(loadedBoth,'both stills drawn on the phone');
 const top=await centre('.tsd-cmp-pane:nth-child(1)'),bottom=await centre('.tsd-cmp-pane:nth-child(2)');assert.ok(bottom.top>=top.bottom-2&&Math.abs(top.left-bottom.left)<2,'Stacked: '+JSON.stringify([top,bottom]));
 assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth+1'),false);await shot('compare-phone');
 const sw=await centre('.tsd-cmp-pane:nth-child(2) .tsd-cmp-area');await tab('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:sw.x+80,y:sw.y}]});for(let i=1;i<=5;i++){await tab('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:sw.x+80-i*30,y:sw.y+2}]});await sleep(16);}await tab('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await until(`document.querySelector('.tsd-cmp-nav .tsd-sv-name')?.textContent==='Shot 2 → Shot 3'`,'the swipe to the next pair');passed.push('on a phone the two stack with nothing off the side, and a swipe steps to the next pair');
 assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({passed,scope:'Synthetic stills drawn in the page and the actual compare view. No server, stored media, hosted request or real decision.'},null,2));
 console.log('PASS: compare in the browser. '+passed.join('; ')+'. Evidence in '+out);
}catch(error){await shot('failure').catch(()=>{});fs.writeFileSync(path.join(out,'failure.json'),JSON.stringify({error:String(error),errors},null,2));throw error;}finally{clearTimeout(limit);tidy();}
