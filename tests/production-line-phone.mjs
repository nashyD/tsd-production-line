// The review screen at phone sizes, measured in a real headless Chrome: the bar across the top, the film and the decision bar, drawn from the real
// components and the real stylesheets as pages on disk, with the fit the page itself applies. LOCAL ONLY: nothing is served, the browser is started
// with every host name unresolvable and is spoken to over a pipe, and the suite writes only inside a temporary folder that it removes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {jsx} from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import {importTs,tsModuleUrl} from '../scripts/production-line/load-ts.mjs';
const chrome=process.env.TSDPL_CHROME||['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'].find(candidate=>fs.existsSync(candidate));
assert.ok(chrome,'Chrome was not found. This suite measures the real review screen; set TSDPL_CHROME to the browser\'s path.');
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),app=name=>path.join(root,'app/production-line',name),lib=name=>importTs(path.join(root,'lib/production-line',name));
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-phone-'))),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// Optional evidence is local only. A pinned base renders the before view without a second checkout or dependency install.
const base=process.env.TSDPL_PHONE_BASE||'',evidence=process.env.TSDPL_PHONE_OUT||'';
assert.ok(!base||/^[a-f0-9]{7,40}$/.test(base),'The baseline must be an exact Git commit');
const source=file=>base?execFileSync('git',['show',base+':'+path.relative(root,file)],{cwd:root,encoding:'utf8'}):fs.readFileSync(file,'utf8');
if(evidence)fs.mkdirSync(evidence,{recursive:true});
const compact=source(app('review.css')).includes('.lg-mobile-steps');
// A .tsx file is compiled here; its .ts imports go through the repository's own loader, and packages resolve from node_modules.
const compiled=new Map();
function tsxUrl(file){
 file=path.resolve(file);if(compiled.has(file))return compiled.get(file);
 const out=ts.transpileModule(source(file),{fileName:file,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const linked=out.replace(/^import\s+['"][^'"]+\.css['"];?\s*$/mg,'').replace(/^((?:import|export)\s+(?:[^;'"]*?\sfrom\s+)?)(['"])([^'"]+)\2/mg,(_,keyword,quote,spec)=>{
  if(!spec.startsWith('.'))return keyword+JSON.stringify(import.meta.resolve(spec));
  const from=path.resolve(path.dirname(file),spec),target=[from+'.tsx',from+'.ts',from].find(f=>fs.existsSync(f)&&fs.statSync(f).isFile());assert.ok(target,'Cannot resolve '+spec+' from '+file);
  return keyword+JSON.stringify(target.endsWith('.tsx')?tsxUrl(target):tsModuleUrl(target));});
 const url='data:text/javascript;base64,'+Buffer.from(linked).toString('base64');compiled.set(file,url);return url;
}
const model=await lib('model.ts'),R=await import(tsxUrl(app('stage-rail.tsx'))),B=await import(tsxUrl(app('decision-bar.tsx')));
const sha=text=>createHash('sha256').update(String(text)).digest('hex'),T0=Date.parse('2026-10-08T18:00:00.000Z'),iso=ms=>new Date(ms).toISOString();
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';

// The middle of a real morning, built through the application's own rules: all four early steps marked, eight shots, stills approved, waiting and sent
// back, one draft approved and one waiting, the end card waiting, and jobs with their costs, so the bar holds every row and figure it can.
const EIGHT=[['s1','Storefront · dawn'],['s2','Office · wide'],['s3','Counter · two-shot'],['s4','Coffee · pour'],['s5','Booth · close'],['s6','Door · sign'],['s7','Street · night'],['s8','Logo · end']].map(([id,title])=>({id,title}));
function morning(){
 const line=model.seedLine('sample-a','Sam Rivera');line.revision=12;line.plan_version=2;line.shots=EIGHT;line.candidates={};const have={};let n=0,clock=T0-3600000;
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0');
 const put=(id,stored)=>{const role=node(id).role,number=line.versions.filter(x=>x.node_id===id).length+1,v={id:uuid(),node_id:id,number,asset_id:'asset-'+(++n),name:id.replace(':','_')+'_v'+number+'.bin',hash:sha('bytes '+(++n)),size:100,mime:media(role),duration_ms:media(role).startsWith('image')||role==='script'?null:4000,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=60000),created_by:'owner'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]={via:'relay',produced_by:'the Sample A session',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,bought_before_approval:false,withdrawn_at:null,...stored};return v;};
 const decide=(v,decision='approved',note='')=>{const scopes=node(v.node_id).scopes;if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});line.decisions.push({id:'decision-'+(++n),version_id:v.id,hash:v.hash,decision,scopes,note,actor:'owner',created_at:iso(clock+=60000),watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}});};
 const job=(k,hundredths,by='GPT Image 2.5')=>({provider:'higgsfield',account_ref:'main',job_id:'job-'+k,model:by,submitted_at:iso(T0-1800000),charge:{amount_minor:hundredths,scale:2,unit:'HF'},historic:false}),opensDraft=[{label:'480p draft',quote:{amount_minor:12,scale:0,unit:'HF'}}],opensFinal=[{label:'1080p final',quote:{amount_minor:48,scale:0,unit:'HF'}}];
 for(const id of ['script','scene','voice','animatic'])(line.skips??=[]).push({id:'mark-'+id,node_id:id,reason:'Reviewed before this app',created_by:'owner',created_at:iso(clock+=60000),withdrawn_at:null});
 const r1=put('s1:reference',{job:job(1,275),unlocks:opensDraft});decide(r1);
 decide(put('s2:reference',{job:job(2,275)}),'changes_requested','Too dark');decide(put('s2:reference',{job:job(3,275)}));
 const r3=put('s3:reference',{job:job(4,275)});decide(r3);
 put('s4:reference',{job:job(5,275),unlocks:opensDraft});put('s5:reference',{job:job(6,275),unlocks:opensDraft});
 decide(put('s6:reference',{job:job(7,275)}),'changes_requested','The sign is wrong');
 decide(put('s1:clip',{tier:'draft',inputs:[{node_id:'s1:reference',sha256:r1.hash}],job:job(8,1200,'Seedance 2.5'),unlocks:opensFinal}));
 put('s3:clip',{tier:'draft',inputs:[{node_id:'s3:reference',sha256:r3.hash}],job:job(9,1200,'Seedance 2.5'),unlocks:opensFinal});put('endcard',{});
 return {mode:'pilot',rollout:{project_id:line.project_id,stage:'review',updated_at:iso(T0-7200000)},line,server_time:iso(T0),assets:line.versions.map(v=>({id:v.asset_id,name:v.name,mime:v.mime,available:true,storage_state:'ready',playback_url:null})),steps:model.nodes(line).map(x=>{const skip=model.activeSkip(line,x.id);return {...x,...model.statusFor(line,x.id,have),...(skip?{skip:{id:skip.id,reason:skip.reason,created_by:skip.created_by,created_at:skip.created_at}}:{})};})};
}
const snap=morning(),view=R.railOf(snap),bar=R.barOf(snap),figures=R.figuresOf(snap);assert.ok(view&&bar&&figures,'The fixture has a gate, a rail and a bar');
{const said=R.figureWords(figures);assert.ok(said.spend.length>=3&&said.first.length>=1&&said.opens,'The fixture gives the figures line everything it can hold: credits, how often a stage passed first time and what an approval opens');}

// One page: the real bar across the top, a stand-in film of a given shape, the title beside it and the real decision bar. said: the shell says the
// decision bar carries the same delivery words as the bar across the top, as the page sets it.
const links=['app/globals.css','app/production-line/review.css','app/production-line/glass.css','app/production-line/rail.css','app/production-line/account-meter.css'].map((f,i)=>{const file=path.join(dir,'style-'+i+'.css');fs.writeFileSync(file,source(path.join(root,f)));return '<link rel="stylesheet" href="file://'+file+'">';}).join('');
const side='<span class="lg-relay is-down" role="status"><span class="lg-relay-t">No relay<span class="lg-word"> · nothing is moving</span></span></span><button type="button" class="lg-meterchip"><svg class="lg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/></svg><span class="lg-word">Accounts</span></button><button type="button" class="lg-ibtn lg-rail-tools" aria-label="Tools"></button>';
const noop=()=>{},railBase={view,bar,figures,fileUrl:()=>null,commercial:'Sample A',mapOpen:false,onMap:noop,onSelect:noop,onTools:noop,home:'/production-line/inbox',id:jsx('span',{className:'lg-switch lg-rv-switch',children:[jsx('span',{className:'lg-rv-name',children:'Sample A'},'n')]}),side:jsx('span',{className:'slot'})};
const clip=(more={})=>({mode:'pilot',step:{id:'s3:clip',title:'Counter · two-shot · native clip',role:'clip',scopes:['motion','continuity','audio','performance'],state:'review'},version:{id:'v',number:1,mime:'video/mp4'},current:true,currentNumber:1,withdrawn:false,loaded:true,busy:false,offline:false,held:false,needsWatched:true,needsHeard:true,watched:false,heard:false,onWatched:noop,onHeard:noop,reasons:[],closes:0,approved:null,sentBack:false,waitingWords:'4 waiting on you',thing:'This draft',cost:'12 HF',opens:{label:'1080p final',quote:'48 HF'},cap:null,locked:null,composer:B.EMPTY_COMPOSER,onComposer:noop,part:null,onPart:noop,takeBacks:[],now:T0,next:{label:'Shot 4 · Reference',left:3},waiting:4,onApprove:noop,onRequest:noop,onTakeBack:noop,onNext:noop,onOpenCurrent:noop,onMap:noop,onAdd:noop,home:'/production-line/inbox',delivery:null,...more});
const still=(more={})=>clip({step:{id:'s4:reference',title:'Coffee · pour · photographic reference',role:'reference',scopes:['realism','likeness','composition'],state:'review'},version:{id:'v',number:1,mime:'image/png'},needsWatched:false,needsHeard:false,thing:'This still',cost:'2.75 HF',opens:{label:'480p draft',quote:'12 HF'},...more});
function page(name,{rail={},decision,shape='1.7778',said=false}){
 const top=renderToStaticMarkup(jsx(R.default,{...railBase,...rail})).replace('<span class="slot"></span>',side),below=renderToStaticMarkup(jsx(B.default,decision));
 const art='<svg class="lg-media" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><rect width="1600" height="900" fill="#bcdaf6"/><rect x="160" y="170" width="1040" height="560" fill="#f7f1e4"/></svg>';
 const body=top+'<main class="lg-review"><section class="lg-stage"><div class="lg-fit"><div class="lg-fitbox"><figure class="lg-frame">'+art+'</figure></div></div></section><aside class="lg-context"><div><div class="lg-titleline"><h1 class="lg-title">Shot 3 · Clip</h1><span class="lg-tag">v1</span></div><p class="lg-sub">Counter · two-shot</p></div></aside><div class="lg-bottom"><div class="lg-rv-stack">'+below+'</div></div></main>';
 const file=path.join(dir,name+'.html');
 fs.writeFileSync(file,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'+links+'<body style="margin:0;background:#07080a"><div class="line-app line-simple line-refined lg lg--review"'+(said?' data-lg-said=""':'')+' style="--lg-ar:'+shape+'"><div class="lg-ambient" aria-hidden="true"></div>'+body+'</div>');
 return file;
}
const CLOSED='Not delivered yet: the relay window is closed',elsewhere=CLOSED+' (Shot 6 · Reference)',caution=text=>({state:'closed',text,href:'/production-line/relay?project_id=sample-a',target:'tsdpl-relay-sample-a'});
const pages={
 clip:page('clip',{rail:{selectedId:'s3:clip',delivery:null},decision:clip()}),
 // A decision on another step was not delivered: the bar across the top and the decision bar are handed the same words, and the shell says so.
 clipClosed:page('clip-closed',{rail:{selectedId:'s3:clip',delivery:elsewhere},decision:clip({delivery:caution(elsewhere)}),said:true}),
 // The step on screen has a line of its own in the decision bar, so another step's caution has only the bar across the top to be said in.
 clipOwnLine:page('clip-own-line',{rail:{selectedId:'s3:clip',delivery:elsewhere},decision:clip({sentBack:true,delivery:{state:'seen',text:'Read by the session · 12 s ago'}})}),
 // News of another step that is no caution, with nothing said of it below: it has a line of its own under the credits.
 clipNews:page('clip-news',{rail:{selectedId:'s3:clip',delivery:'In the session’s folder · 4 s ago (Shot 6 · Reference)'},decision:clip()}),
 still:page('still',{rail:{selectedId:'s4:reference',delivery:null},decision:still()}),
 stillClosed:page('still-closed',{rail:{selectedId:'s4:reference',delivery:elsewhere},decision:still({delivery:caution(elsewhere)}),said:true}),
 upright:page('upright',{rail:{selectedId:'s3:clip',delivery:null},decision:clip(),shape:'0.5625'}),
 compose:page('compose',{rail:{selectedId:'s3:clip',delivery:null},decision:clip({lessonsOn:true,composer:{...B.EMPTY_COMPOSER,open:true,text:'Keep the full hand and microphone in the portrait frame.',spot:{start_ms:1500,end_ms:1500}}})}),
};

// The fit, as the page applies it once it has measured its own bar. The page's source is held to these same lines, so the two cannot drift apart.
{const source=fs.readFileSync(app('production-line.tsx'),'utf8');assert.ok(source.includes("strips=()=>[...el.querySelectorAll<HTMLElement>('.lg-rv-sweep,.lg-rv-above')]"),'The fit accounts for sweep and card/options strips');for(const words of ["el.style.setProperty('--lg-rv-top',(top.offsetHeight+strips().reduce((sum,strip)=>sum+strip.offsetHeight,0)+8)+'px')","el.style.setProperty('--lg-rv-bar',bar+'px')","el.setAttribute('data-lg-fit','')","el.style.setProperty('--lg-kb',kb+'px')"])assert.ok(source.includes(words),'The page no longer fits the frame by: '+words);}
const FIT="(()=>{const el=document.querySelector('.line-app'),top=el.querySelector('.lg-top'),bar=el.querySelector('.lg-bottom').offsetHeight;el.style.setProperty('--lg-kb','0px');el.style.setProperty('--lg-rv-top',(top.offsetHeight+[...el.querySelectorAll('.lg-rv-sweep,.lg-rv-above')].reduce((sum,strip)=>sum+strip.offsetHeight,0)+8)+'px');el.style.setProperty('--lg-rv-bar',bar+'px');el.setAttribute('data-lg-fit','');return true;})()";
const MEASURE="(()=>{const q=s=>document.querySelector(s),box=el=>{if(!el)return null;const b=el.getBoundingClientRect();return {top:b.top,bottom:b.bottom,width:b.width,height:b.height};},shown=el=>!!el&&getComputedStyle(el).display!=='none'&&el.getClientRects().length>0;const figs=q('.lg-figs'),sent=q('.lg-figs-d');"
 +"return {width:window.innerWidth,height:window.innerHeight,coarse:matchMedia('(hover:none) and (pointer:coarse)').matches,styled:getComputedStyle(q('.lg-bottom')).position,top:q('.lg-top').offsetHeight,frame:box(q('.lg-frame')),bottom:box(q('.lg-bottom')),figs:box(figs),figsLine:figs?parseFloat(getComputedStyle(figs).lineHeight):0,tiles:shown(q('.lg-tiles')),above:shown(sent),aboveCut:shown(sent)&&(sent.scrollWidth>sent.clientWidth+1||sent.getBoundingClientRect().right>window.innerWidth+1),below:shown(q('.lg-rv-delivery')),minFont:Math.min(...[...document.querySelectorAll('.lg-top *')].filter(el=>shown(el)&&[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(el=>parseFloat(getComputedStyle(el).fontSize))),wide:document.documentElement.scrollWidth>window.innerWidth+1};})()";

// A private headless Chrome, spoken to over a pipe. Every host name is unresolvable, so the only thing it can load is a file on this disk.
const profile=path.join(dir,'profile');fs.mkdirSync(profile);
const child=spawn(chrome,['--headless=new','--remote-debugging-pipe','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--disable-component-update','--disable-sync','--disable-default-apps','--host-resolver-rules=MAP * ~NOTFOUND','--window-size=1360,1000','about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
const tidy=()=>{try{child.kill('SIGKILL');}catch{/* Gone already. */}try{fs.rmSync(dir,{recursive:true,force:true});}catch{/* Left for the system to clear. */}};process.on('exit',tidy);
const toChrome=child.stdio[3],fromChrome=child.stdio[4],waiting=new Map(),events=[];let serial=0,buffer='';
fromChrome.on('data',chunk=>{buffer+=chunk.toString('utf8');let cut;while((cut=buffer.indexOf('\0'))>=0){const message=JSON.parse(buffer.slice(0,cut));buffer=buffer.slice(cut+1);const asked=message.id?waiting.get(message.id):null;if(asked){waiting.delete(message.id);if(message.error)asked.reject(new Error(message.error.message));else asked.resolve(message.result);}else events.push(message);}});
const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++serial;waiting.set(id,{resolve,reject});toChrome.write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});
const limit=setTimeout(()=>{console.error('The browser gave no answer in two minutes');process.exit(2);},120000);
const {targetInfos}=await send('Target.getTargets'),{sessionId}=await send('Target.attachToTarget',{targetId:targetInfos.find(target=>target.type==='page').targetId,flatten:true}),tab=(method,params)=>send(method,params,sessionId);
await tab('Page.enable');await tab('Runtime.enable');
const evaluate=async expression=>{const out=await tab('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(out.exceptionDetails)throw new Error(out.exceptionDetails.exception?.description||out.exceptionDetails.text);return out.result.value;};
async function measure(file,width,height){
 await tab('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:2,mobile:true});await tab('Emulation.setTouchEmulationEnabled',{enabled:true});
 events.length=0;await tab('Page.navigate',{url:'file://'+file});for(let i=0;i<100&&!events.some(event=>event.method==='Page.loadEventFired');i++)await sleep(50);
 await sleep(300);await evaluate(FIT);await sleep(120);return evaluate(MEASURE);
}
// Phones he may hold: a current iPhone, a small one, and the narrowest still in use.
const SIZES=[[430,739],[390,664],[375,553],[320,568]],at={};
for(const [name,file] of Object.entries(pages))for(const [width,height] of SIZES){
 at[name+'@'+width+'x'+height]=await measure(file,width,height);
 if(evidence&&width===390&&['clip','upright','compose'].includes(name)){
  const shot=await tab('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(evidence,name+'.png'),Buffer.from(shot.data,'base64'));
 }
 if(name==='compose'&&compact){const field=await evaluate("(()=>{const r=document.querySelector('.lg-field').getBoundingClientRect();return {width:r.width,left:r.left,right:r.right};})()");assert.ok(field.width>=width-72,`Note field uses the phone width at ${width}: ${field.width}`);}
}
if(evidence)fs.writeFileSync(path.join(evidence,'measurements.json'),JSON.stringify({base:base||'working-tree',at},null,2)+'\n');
clearTimeout(limit);

const done=[],each=(names,sizes,test)=>{for(const name of names)for(const [width,height] of sizes){const key=name+'@'+width+'x'+height,m=at[key];assert.ok(m&&m.frame&&m.bottom,'Nothing was measured for '+key);test(m,key,width);}};
// The pages are the real screen: the phone layout is on, the touch rules apply and nothing reaches past the side of the screen.
each(Object.keys(pages),SIZES,(m,key,width)=>{assert.equal(m.width,width,key);assert.equal(m.styled,'sticky',key+': the stylesheets did not load');assert.equal(m.coarse,true,key);assert.equal(m.wide,false,key+': the page is wider than the screen');assert.ok(m.minFont>=12,key+': type under 12px in the bar across the top ('+m.minFont+')');});
// 1. The decision bar never lies over the film: at every size, with the caution up or not, for a clip, a still and an upright film.
each(Object.keys(pages),SIZES,(m,key)=>assert.ok(m.frame.bottom<=m.bottom.top+.5,key+': the decision bar covers '+Math.round(m.frame.bottom-m.bottom.top)+'px of the film (film ends at '+Math.round(m.frame.bottom)+', the bar starts at '+Math.round(m.bottom.top)+')'));
done.push('the decision bar never covers the film');
// 2. A 16:9 file keeps at least three fifths of the screen's width on a current phone and on a small one, with the undelivered caution up or not.
each(['clip','clipClosed','clipOwnLine','clipNews','still','stillClosed'],SIZES.filter(([width])=>width>=375),(m,key,width)=>assert.ok(m.frame.width>=.6*width,key+': the film is '+Math.round(m.frame.width)+'px wide, '+Math.round(100*m.frame.width/width)+'% of the screen'));
done.push('a 16:9 film keeps three fifths of the width at 375 and up');
// 3. On a phone the figures are one line.
each(['clip','still','clipClosed','stillClosed'],SIZES,(m,key)=>assert.ok(m.figs.height<=m.figsLine+2,key+': the figures take '+Math.round(m.figs.height)+'px, more than one line of '+m.figsLine+'px'));
done.push('the figures are one line');
// 4. A decision that was not delivered is said once on a phone: in the decision bar where that bar carries the words, and in the bar across the top,
// whole, where the decision bar is saying the step's own line. It is never said twice and never left out.
each(['clipClosed','stillClosed'],SIZES,(m,key)=>{assert.equal(m.below,true,key+': the decision bar does not say it');assert.equal(m.above,false,key+': it is said a second time in the bar across the top');});
each(['clipOwnLine','clipNews'],SIZES,(m,key,width)=>{assert.equal(m.above,true,key+': what was decided at another step is said nowhere');assert.equal(m.aboveCut,false,key+': the words are cut short');if(width>=375)assert.ok(m.figs.height<=2*m.figsLine+2,key+': the figures and the delivery words take '+Math.round(m.figs.height)+'px, more than two lines');});
done.push('an undelivered decision is said once, whole, and at 375 and up the lines under the stages are never more than two');
// 5. A short phone gives the row of tiles back to the film. A taller one keeps it.
each(['clip','still'],[[375,553],[320,568]],(m,key)=>assert.equal(m.tiles,false,key+': the tile row is drawn on a short phone'));each(['clip','still'],[[430,739],[390,664]],(m,key)=>assert.equal(m.tiles,!compact,key+': the phone navigation mode is wrong'));
if(compact)each(['upright'],SIZES.filter(([width])=>width>=375),(m,key)=>assert.ok(m.frame.height>=230,key+': portrait review is too small'));
done.push(compact?'labelled All steps replaces the phone strips and preserves portrait height':'the tile row gives way on a short phone');
console.log('PASS: the review screen on a phone, measured in headless Chrome at '+SIZES.map(size=>size.join('x')).join(', ')+'. '+done.join('; ')+'.');
tidy();process.exit(0);
