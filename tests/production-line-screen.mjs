// The review screen's own parts, rendered to strings from fixtures: the stage rail, the decision bar, what stands beside a version,
// the shot list rows and the typed balance. Pure and local: no server, no browser. Set TSDPL_SCREEN_OUT to a folder and the suite also
// writes what it rendered as plain HTML pages, with the real stylesheets linked, so the states can be looked at.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';
import React from 'react';
import {jsx} from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import {importTs,tsModuleUrl} from '../scripts/production-line/load-ts.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),app=name=>path.join(root,'app/production-line',name),lib=name=>importTs(path.join(root,'lib/production-line',name));
// A .tsx file is compiled here; its .ts imports go through the repository's own loader, and packages resolve from node_modules.
// Each compiled file is written beside the others in a folder of its own, which is removed when the suite ends, so a file imports its neighbours by
// address. Carried inside one another as data, the files of the page grew past what loads in reasonable time.
const compiledTsx=new Map(),builtTsx=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-screen-'));process.on('exit',()=>{try{fs.rmSync(builtTsx,{recursive:true,force:true});}catch{/* The system clears its own temporary folder. */}});
function tsxUrl(file){
 file=path.resolve(file);if(compiledTsx.has(file))return compiledTsx.get(file);
 const built=path.join(builtTsx,compiledTsx.size+'-'+path.basename(file).replace(/\.tsx?$/,'')+'.mjs'),url=pathToFileURL(built).href;compiledTsx.set(file,url);
 const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const linked=out.replace(/^import\s+['"][^'"]+\.css['"];?\s*$/mg,'').replace(/^((?:import|export)\s+(?:[^;'"]*?\sfrom\s+)?)(['"])([^'"]+)\2/mg,(_,keyword,quote,spec)=>{
  if(!spec.startsWith('.')&&!spec.startsWith('@/'))return keyword+JSON.stringify(import.meta.resolve(spec));
  // "@/" is the repository root, as tsconfig.json maps it.
  const from=spec.startsWith('@/')?path.join(root,spec.slice(2)):path.resolve(path.dirname(file),spec),target=[from+'.tsx',from+'.ts',from].find(f=>fs.existsSync(f)&&fs.statSync(f).isFile());assert.ok(target,'Cannot resolve '+spec+' from '+file);
  return keyword+JSON.stringify(target.endsWith('.tsx')||spec.startsWith('@/')?tsxUrl(target):tsModuleUrl(target));});
 fs.writeFileSync(built,linked);return url;
}
const tsx=name=>import(tsxUrl(app(name)));
const model=await lib('model.ts'),gate=await lib('gate.ts'),accounts=await lib('accounts.ts'),pending=await lib('pending-save.ts');
const R=await tsx('stage-rail.tsx'),B=await tsx('decision-bar.tsx'),C=await tsx('candidate-context.tsx'),S=await tsx('shot-list-editor.tsx'),F=await tsx('account-reading-form.tsx'),{default:AccountMeter}=await tsx('account-meter.tsx');
const render=(component,props)=>renderToStaticMarkup(jsx(component,props));
// The renders that count seconds are given a fixed clock, so the suite reads the same at any hour of any day.
const atClock=(ms,fn)=>{const real=Date.now;Date.now=()=>ms;try{return fn();}finally{Date.now=real;}};
// A very small hook runtime: one function component through several renders with its own state and effects, on timers the suite moves by hand.
// It runs the component's real code; child components are left as elements.
const hooks=React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;assert.ok(hooks&&'H' in hooks,'This suite drives one component through React\'s own hook dispatcher');
function mount(Component){
 const slots=[],timers=[],real={setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval};let at=0,queued=[];
 const same=(a,b)=>!!a&&!!b&&a.length===b.length&&a.every((x,i)=>Object.is(x,b[i]));
 const H={useState(init){const i=at++;if(!(i in slots))slots[i]={value:typeof init==='function'?init():init};const slot=slots[i];return [slot.value,next=>{slot.value=typeof next==='function'?next(slot.value):next;}];},
  useEffect(fn,deps){const i=at++,slot=slots[i]||(slots[i]={});if(!same(slot.deps,deps))queued.push(()=>{slot.cleanup?.();slot.cleanup=fn()||undefined;});slot.deps=deps;},
  useRef(init){const i=at++;return slots[i]||(slots[i]={current:init});},useMemo(fn,deps){const i=at++,slot=slots[i]||(slots[i]={});if(!same(slot.deps,deps)){slot.value=fn();slot.deps=deps;}return slot.value;},useCallback(fn){at++;return fn;}};
 const fake=()=>{globalThis.setTimeout=(fn,ms)=>{const t={fn,ms,on:true};timers.push(t);return t;};globalThis.clearTimeout=t=>{if(t)t.on=false;};globalThis.setInterval=(fn,ms)=>{const t={fn,ms,on:true,every:ms};timers.push(t);return t;};globalThis.clearInterval=globalThis.clearTimeout;};
 const restore=()=>Object.assign(globalThis,real);
 return {render(props){const was=hooks.H;hooks.H=H;at=0;queued=[];fake();let tree;try{tree=Component(props);for(const run of queued)run();}finally{hooks.H=was;restore();}return tree;},
  // Time passes: every timer that is due runs once, in the order it was set.
  elapse(ms){fake();try{for(const t of timers.splice(0)){if(!t.on)continue;if(t.ms<=ms){t.fn();if(t.every){t.ms=t.every;timers.push(t);}}else{t.ms-=ms;timers.push(t);}}}finally{restore();}},
  unmount(){fake();try{for(const slot of slots)slot?.cleanup?.();}finally{restore();}}};
}
function*walk(node){if(Array.isArray(node)){for(const child of node)yield*walk(child);return;}if(!node||typeof node!=='object'||!node.props)return;yield node;yield*walk(node.props.children);}
const findIn=(tree,test)=>[...walk(tree)].find(test),textOf=node=>Array.isArray(node)?node.map(textOf).join(''):node===null||node===undefined||typeof node==='boolean'?'':typeof node==='object'?textOf(node.props?.children):String(node);
const words=html=>html.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
const sha=text=>createHash('sha256').update(String(text)).digest('hex'),T0=Date.parse('2026-10-08T18:00:00.000Z'),iso=ms=>new Date(ms).toISOString();
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';

// A commercial built through the application's own rules, so every state on screen is one the application can really be in.
function world(shots=[{id:'s1',title:'Storefront, day'},{id:'s2',title:'Counter, two-shot'},{id:'s3',title:'Door close'}],records=true){
 const line=model.seedLine('sample-a','Sam Rivera');line.revision=12;line.plan_version=2;line.shots=shots;if(records)line.candidates={};const have={};let n=0,clock=T0-3600000;
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0');
 const put=(id,stored)=>{const role=node(id).role,v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','_')+'_v'+(line.versions.filter(x=>x.node_id===id).length+1)+'.bin',hash:sha('bytes '+(++n)),size:100,mime:media(role),duration_ms:media(role).startsWith('image')||role==='script'?null:4000,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=60000),created_by:'owner'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;if(records)line.candidates[v.id]=stored?{via:'relay',produced_by:'the Sample A session',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,bought_before_approval:false,withdrawn_at:null,...stored}:{via:'owner',tier:null,withdrawn_at:null};return v;};
 const decide=(v,decision='approved',scopes=node(v.node_id).scopes,note='')=>{if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});line.decisions.push({id:'decision-'+(++n),version_id:v.id,hash:v.hash,decision,scopes,note,actor:'owner',created_at:iso(clock+=60000),watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}});};
 const note=(v,patch={})=>{const x={id:uuid(),node_id:v.node_id,version_id:v.id,text:'Make the awning red like the real one',blocking:true,start_ms:null,end_ms:null,x:.5,y:.3,created_by:'owner',created_at:iso(clock+=60000),resolved_at:null,resolved_by:null,resolution:null,...patch};line.notes.push(x);return x;};
 const mark=id=>{(line.skips??=[]).push({id:'mark-'+id,node_id:id,reason:'Reviewed before this app',created_by:'owner',created_at:iso(clock+=60000),withdrawn_at:null});};
 const snapshot=(more={})=>({mode:'pilot',rollout:{project_id:line.project_id,stage:'review',updated_at:iso(T0-7200000)},line,server_time:iso(T0),steps:model.nodes(line).map(x=>{const skip=model.activeSkip(line,x.id);return {...x,...model.statusFor(line,x.id,have),...(skip?{skip:{id:skip.id,reason:skip.reason,created_by:skip.created_by,created_at:skip.created_at}}:{})};}),...more});
 return {line,have,node,put,decide,note,mark,snapshot,state:id=>model.statusFor(line,id,have)};
}
// Script, voice and animatic approved here; scene marked as not reviewed here; shot 1 has an approved reference and an approved 480p draft;
// shot 2 has a second reference version waiting on him with an open pin from the first; shot 3's reference was sent back; the end card waits on him.
function sampleA(){
 const w=world();w.mark('scene');
 for(const id of ['script','voice','animatic'])w.decide(w.put(id));
 const ref1=w.put('s1:reference');w.decide(ref1);
 const draft=w.put('s1:clip',{tier:'draft',inputs:[{node_id:'s1:reference',sha256:ref1.hash}],job:{provider:'higgsfield',account_ref:'main',job_id:'job-1',model:'Seedance 2.5',submitted_at:iso(T0-1800000),charge:{amount_minor:12,scale:0,unit:'HF'},historic:false},unlocks:[{label:'1080p final',quote:{amount_minor:48,scale:0,unit:'HF'}}]});w.decide(draft);
 const first=w.put('s2:reference',{});const pin=w.note(first);w.decide(first,'changes_requested',undefined,'Make the awning red like the real one');
 const second=w.put('s2:reference',{addresses_note_ids:[pin.id],job:{provider:'higgsfield',account_ref:'main',job_id:'job-2',model:'GPT Image 2.5',submitted_at:iso(T0-600000),charge:{amount_minor:275,scale:2,unit:'HF'},historic:false},unlocks:[{label:'480p draft',quote:{amount_minor:12,scale:0,unit:'HF'}}],checks:[{name:'Sign',result:'reads SAMPLE_A’S',could_perceive:'The letters on the sign in the still',could_not_perceive:'Whether the awning matches the real shop',advisory:true}],open_questions:['Should the booth show through the door glass?']});
 const third=w.put('s3:reference',{});w.decide(third,'changes_requested',undefined,'Door should be closed');
 const card=w.put('endcard',{});
 return {...w,ref1,draft,first,second,third,card,pin};
}
const t=sampleA(),snap=t.snapshot(),view=R.railOf(snap);
assert.ok(view,'A line whose versions each carry a record has a readable gate and a rail');
const {rail}=view;
assert.deepEqual(rail.lead.map(c=>[c.id,c.look]),[['script','approved'],['scene','not_reviewed_here'],['voice','approved'],['animatic','approved']]);
// Shot 2's new reference is held only by his own must-fix pin on the version before it. The gate calls that blocked with the move his;
// the bar draws and counts it as waiting on him, because his approval is what settles it.
assert.deepEqual(rail.shots.map(s=>[s.reference.look,s.clip.look]),[['approved','draft_approved'],['blocked','locked'],['changes_requested','locked']]);assert.equal(rail.shots[1].reference.whose_move,'owner');
assert.equal(R.shownLook(rail.shots[1].reference),'waiting_on_you');assert.equal(R.shownLook({look:'blocked',whose_move:'producer'}),'blocked');assert.equal(R.cellWords({look:'blocked',whose_move:'producer',historic:false}),'Blocked · the producer’s move');assert.equal(R.cellWords({look:'approved',whose_move:'nobody',historic:true}),'Approved · made before the loop');
assert.deepEqual(rail.tail.map(c=>[c.id,c.look]),[['music','with_producer'],['endcard','waiting_on_you'],['final','locked']]);
assert.equal(rail.counts.waiting_on_you,2);

// THE RAIL. One column per shot with its reference over its clip, every look in words, and whose move it is.
const railProps={view,selectedId:'s2:reference',commercial:'Sample A',mapOpen:false,onMap(){},onSelect(){},id:jsx('span',{children:'Sample A'})};
const railHtml=render(R.default,railProps),label=name=>{const m=new RegExp('<button[^>]*aria-label="'+name+': ([^"]*)"[^>]*>').exec(railHtml);assert.ok(m,'No cell labelled '+name);return m;};
assert.match(railHtml,/^<header class="lg-top"><nav class="lg-rail lg-glass lg-over-media" aria-label="Production stages">/);
assert.equal((railHtml.match(/<div class="lg-shot[ "]/g)||[]).length,3,'One column per shot');
assert.equal(label('Script')[1],'Approved');assert.equal(label('Shot 2 reference')[1],'Waiting on you');assert.equal(label('Shot 2 clip')[1],'Locked');assert.equal(label('Shot 3 reference')[1],'Changes requested · the producer’s move');assert.equal(label('Music')[1],'With the producer');assert.equal(label('End card')[1],'Waiting on you');assert.equal(label('Final')[1],'Locked');
// The step on screen carries the lens and is the current step for a screen reader.
assert.match(label('Shot 2 reference')[0],/class="lg-mark is-waiting is-viewed"/);assert.match(label('Shot 2 reference')[0],/aria-current="step"/);assert.equal((railHtml.match(/aria-current="step"/g)||[]).length,2,'Once in the bar and once in the line map');
// A draft he approved never reads approved: its own words, its own outlined mark, the producer's move, and its shot is not counted as done.
{const cell=label('Shot 1 clip');assert.equal(cell[1],'Draft approved · the producer’s move');assert.match(cell[0],/class="lg-mark is-draft"/);assert.doesNotMatch(cell[0],/is-complete/);assert.doesNotMatch(cell[1],/^Approved/);
 assert.match(words(railHtml),/Shots · 0 of 3 done/);assert.match(railHtml,/aria-label="Shots: 0 of 3 done, 1 waiting on you\. Open the line map"/);assert.match(words(railHtml),/Storefront, day Draft approved\. Final to come\./);
 assert.equal(R.shotDone(rail.shots[0]),false);assert.equal(rail.counts.approved,4,'Script, voice, animatic and one reference. The draft is not among them');}
// A step he marked as not reviewed here never reads approved: a dashed mark, its own words, and it is not counted.
{const cell=label('Scene');assert.equal(cell[1],'Not reviewed here');assert.match(cell[0],/class="lg-cell is-skipped"/);assert.doesNotMatch(cell[0],/is-complete|Approved/);assert.match(railHtml,/<span class="lg-mark is-skipped" aria-hidden="true">/);assert.equal(rail.counts.not_reviewed_here,1);
 const row=/<button[^>]*class="lg-map-row"[^>]*>(?:(?!<\/button>).)*Scene(?:(?!<\/button>).)*<\/button>/.exec(railHtml);assert.ok(row);assert.equal(words(row[0]),'Scene Not reviewed here');}
// The waiting count is in the bar, on the phone's one button and in the browser tab.
assert.match(railHtml,/<button type="button" class="lg-waitpill" aria-label="2 waiting on you in this commercial\. Open the next one">2 waiting<\/button>/);
assert.match(railHtml,/<button type="button" class="lg-rail-open" aria-label="Open the line map\. 2 waiting on you\. Shots: 0 of 3 done"><\/button>/);
assert.equal(R.tabTitle(2,'Sample A'),'(2) Sample A · TSD Production Line');assert.equal(R.tabTitle(0,'Sample B'),'Sample B · TSD Production Line');assert.equal(R.waitingWords(0),'Nothing waiting');
// A locked step names what opens it, and the next waiting step is found in the order of the bar, going round once.
assert.equal(view.opens['s2:clip'],'Opens after its reference');assert.equal(view.opens.final,'Opens after the shot 1 clip');assert.match(words(railHtml),/Final Opens after the shot 1 clip/);
assert.equal(R.nextWaiting(rail,'s2:reference').id,'endcard');assert.equal(R.nextWaiting(rail,'endcard').id,'s2:reference');assert.equal(R.nextWaiting(rail,'script').id,'s2:reference');assert.equal(R.nextWaiting(null,'script'),null);
// In a shot lane a locked step is a small dot; a named stage keeps its padlock. Neither can be read as a tick.
assert.match(railHtml.slice(label('Shot 2 clip').index,label('Shot 2 clip').index+500),/<circle cx="12" cy="12" r="3\.4" fill="var\(--lg-quiet\)"/);assert.match(railHtml.slice(label('Final').index,label('Final').index+600),/<rect x="6\.6" y="10\.8"/);
// Shot S2a map ends with the way into Tools, which the rail itself hides on a phone.
{const withTools=render(R.default,{...railProps,onTools(){}});assert.match(words(withTools),/Final Opens after the shot 1 clip Tools Versions, notes, plan Close$/);assert.doesNotMatch(words(railHtml),/Versions, notes, plan/);}
// The test workspace says what it is where the waiting count would be.
{const test=render(R.default,{...railProps,test:true});assert.equal(words(/<span class="lg-tag is-care">.*?<\/span><\/span>/.exec(test)[0]),'Test workspace · no commercial approvals');assert.doesNotMatch(test,/<button type="button" class="lg-waitpill/);}
// At evidence intake, and where the gate cannot be read, the same glass bar holds what the page gives it in place of the stages.
{const plain=render(R.RailFrame,{id:jsx('span',{children:'Sample B'}),children:jsx('span',{className:'lg-tag is-care',children:'Evidence intake · no production approvals'})});assert.match(plain,/^<header class="lg-top"><nav class="lg-rail lg-glass lg-over-media lg-rv-plain" aria-label="Production stages">/);assert.equal(words(plain),'Sample B Evidence intake · no production approvals');assert.doesNotMatch(plain,/lg-cell|lg-shot|<dialog/);}
// A long line keeps every shot in the strip and adds a count that opens the line map.
{const many=world(Array.from({length:40},(_,i)=>({id:'m'+(i+1),title:'Shot title '+(i+1)}))),long=R.railOf(many.snapshot()),html=render(R.default,{...railProps,view:long,selectedId:'script'});
 assert.equal(long.rail.shots.length,40);assert.equal((html.match(/<div class="lg-shot[ "]/g)||[]).length,40);assert.match(html,/class="lg-rail lg-glass lg-over-media is-long"/);assert.match(html,/aria-label="40 shots\. Open the line map"/);}
// A silent film has no Voice cell, and a line with no shots still draws.
{const silent=world();silent.line.speech_required=false;const v=R.railOf(silent.snapshot());assert.deepEqual(v.rail.lead.map(c=>c.id),['script','scene','animatic']);assert.ok(R.railOf(world([]).snapshot()));}
// A line that holds a clip version with no record beside it has no readable gate, so the page keeps the earlier progress bar. Nothing throws.
{const old=world(undefined,false);for(const id of ['script','scene','voice','animatic'])old.decide(old.put(id));old.decide(old.put('s1:reference'));assert.ok(R.railOf(old.snapshot()),'No clip yet: the gate still reads');old.put('s1:clip');assert.equal(R.railOf(old.snapshot()),null);
 for(const junk of [null,undefined,7,'x',{},{line:null},{line:{shots:'no'},steps:'no'}])assert.equal(R.railOf(junk),null);}
// Text from the line is drawn as text.
{const odd=world([{id:'x1',title:'<img src=x onerror=alert(1)>'}]),html=render(R.default,{...railProps,view:R.railOf(odd.snapshot()),selectedId:'script',commercial:'<script>alert(1)</script>'});assert.doesNotMatch(html,/<img|<script/);assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);}

// THE DECISION BAR.
const nothing=()=>{},barBase={mode:'pilot',current:true,currentNumber:1,withdrawn:false,loaded:true,busy:false,offline:false,held:false,needsWatched:false,needsHeard:false,watched:false,heard:false,onWatched:nothing,onHeard:nothing,reasons:[],closes:0,approved:null,sentBack:false,waitingWords:'2 waiting on you',thing:'This still',cost:null,opens:null,composer:B.EMPTY_COMPOSER,onComposer:nothing,part:null,onPart:nothing,takeBacks:[],now:T0,next:null,waiting:2,onApprove:nothing,onRequest:nothing,onTakeBack:nothing,onNext:nothing,onOpenCurrent:nothing,onMap:nothing};
const clipStep={id:'s1:clip',title:'Storefront, day · native clip',role:'clip',scopes:['motion','continuity','audio','performance'],state:'review'},clip={id:t.draft.id,number:1,mime:'video/mp4'};
const stillStep={id:'s2:reference',title:'Counter, two-shot · photographic reference',role:'reference',scopes:['realism','likeness','composition'],state:'review'},still={id:t.second.id,number:2,mime:'image/png'};
// Approve keeps its place and says why while it is not ready: it is marked aria-disabled, so it can still be reached and read, and a tap on it does nothing.
const approveButton=html=>{const m=/<button type="button" class="lg-btn lg-btn--primary"([^>]*)>(.*?)<\/button>/.exec(html);assert.ok(m,'No primary button');assert.doesNotMatch(m[1],/\sdisabled=""/);return {disabled:/aria-disabled="true"/.test(m[1]),armed:/data-armed="([a-z]+)"/.exec(m[1])?.[1],text:words(m[2])};};
assert.equal(B.approveLive(null,true),true);for(const [hold,armed] of [[null,false],['2 ticks to go',true],['2 ticks to go',false],['',true]])assert.equal(B.approveLive(hold,armed),false,'A tap does nothing while Approve is held or the file has only just appeared');
// No tick is ever pre-set, and Approve stays off for audio and video until he has made both ticks himself.
{const bar=render(B.default,{...barBase,step:clipStep,version:clip,needsWatched:true,needsHeard:true,thing:'This draft',cost:'12 HF',opens:{label:'1080p final',quote:'48 HF'}});
 assert.equal((bar.match(/<input type="checkbox"/g)||[]).length,2);assert.doesNotMatch(bar,/<input[^>]*checked/);assert.match(bar,/aria-label="Two ticks only you can make"/);assert.match(words(bar),/Watched the whole thing Heard the sound/);
 assert.deepEqual(approveButton(bar),{disabled:true,armed:undefined,text:'Approve 2 ticks to go'});assert.match(words(bar),/This draft Cost 12 HF approving opens 1080p final · 48 HF/);
 const one=render(B.default,{...barBase,step:clipStep,version:clip,needsWatched:true,needsHeard:true,watched:true});assert.deepEqual(approveButton(one),{disabled:true,armed:undefined,text:'Approve 1 tick to go'});assert.equal((one.match(/<input[^>]*checked=""/g)||[]).length,1);
 const other=render(B.default,{...barBase,step:clipStep,version:clip,needsWatched:true,needsHeard:true,heard:true});assert.equal(approveButton(other).disabled,true);
 // With both ticks made it is ready, and for its first moment on screen a tap that was already on its way does nothing.
 const both=render(B.default,{...barBase,step:clipStep,version:clip,needsWatched:true,needsHeard:true,watched:true,heard:true});assert.deepEqual(approveButton(both),{disabled:false,armed:'false',text:'Approve'});
 // The original file has to have loaded, whatever is ticked.
 const loading=render(B.default,{...barBase,step:clipStep,version:clip,needsWatched:true,needsHeard:true,watched:true,heard:true,loaded:false});assert.deepEqual(approveButton(loading),{disabled:true,armed:undefined,text:'Approve loading the file'});assert.equal((loading.match(/<input type="checkbox"[^>]*disabled=""/g)||[]).length,2);}
// A still takes one tap: no ticks are asked for, and the button is ready once the file has loaded.
{const bar=render(B.default,{...barBase,step:stillStep,version:still});assert.doesNotMatch(bar,/type="checkbox"/);assert.deepEqual(approveButton(bar),{disabled:false,armed:'false',text:'Approve'});assert.match(words(bar),/Request changes tap the picture to pin/);}
// On a clip, Request changes says it pins the moment he is on, and the cost line is short on a phone.
{const bar=render(B.default,{...barBase,step:clipStep,version:clip,needsWatched:true,needsHeard:true,thing:'This draft',cost:'12 HF',opens:{label:'1080p final',quote:'48 HF'}});assert.match(words(bar),/Request changes pins this moment/);assert.match(bar,/<span class="lg-only-desk">This draft <\/span><span class="lg-only-phone">Cost <\/span><b>12 HF<\/b>/);}
// Every reason Approve can be held for, in the order it is said.
{const ready={current:true,withdrawn:false,held:false,offline:false,busy:false,reasons:[],loaded:true,needsWatched:true,watched:true,needsHeard:true,heard:true,criteria:3};
 assert.equal(B.approveHold(ready),null);
 for(const [change,said] of [[{current:false},'this version was replaced'],[{withdrawn:true},'withdrawn by the producer'],[{held:true},'check your last save first'],[{offline:true},'offline'],[{busy:true},'saving…'],[{reasons:['Approve Script']},'1 thing to settle first'],[{reasons:['a','b']},'2 things to settle first'],[{loaded:false},'loading the file'],[{watched:false,heard:false},'2 ticks to go'],[{heard:false},'1 tick to go'],[{needsWatched:false,needsHeard:false,watched:false,heard:false},null],[{criteria:0},'tick at least one']])assert.equal(B.approveHold({...ready,...change}),said,JSON.stringify(change));}
// The button names the notes it will close, and only the open notes of this step on earlier versions are ever named.
{assert.equal(B.approveWords('pilot',0),'Approve');assert.equal(B.approveWords('pilot',1),'Approve and close 1 note');assert.equal(B.approveWords('pilot',2),'Approve and close 2 notes');assert.equal(B.approveWords('validation',0),'Record test approval');assert.equal(B.approveWords('pilot',2,{count:1,of:3}),'Approve 1 of 3 and close 2 notes');
 const bar=render(B.default,{...barBase,step:stillStep,version:still,closes:2});assert.equal(approveButton(bar).text,'Approve and close 2 notes');assert.match(bar,/aria-label="Approve and close 2 notes"/);
 // While it is held, the button still names what it will close, to a screen reader, and says why it waits.
 assert.match(render(B.default,{...barBase,step:stillStep,version:still,closes:1,loaded:false}),/aria-label="Approve and close 1 note\. Not ready: loading the file"/);
 const w=sampleA(),elsewhere=w.note(w.third),onNew=w.note(w.second,{text:'A note on the version being approved'}),done=w.note(w.first,{text:'Already settled',resolved_at:iso(T0),resolved_by:'owner',resolution:'Fixed'});
 assert.deepEqual(B.notesToClose(w.line,'s2:reference',w.second.id),[w.pin.id]);assert.ok(![elsewhere.id,onNew.id,done.id].some(id=>B.notesToClose(w.line,'s2:reference',w.second.id).includes(id)));
 // Closing them is worked out with the application's own rule: the must-fix note stops holding the step, and anything else that holds it still does.
 const v=sampleA();assert.deepEqual(v.state('s2:reference').reasons,['1 unresolved blocking note']);assert.deepEqual(B.reasonsAfterClosing(v.line,'s2:reference',v.have,[v.pin.id],v.state('s2:reference').reasons),[]);assert.deepEqual(B.reasonsAfterClosing(v.line,'s2:reference',v.have,[],['kept as read']),['kept as read']);
 v.note(v.second,{text:'Still open on this version'});assert.deepEqual(B.reasonsAfterClosing(v.line,'s2:reference',v.have,[v.pin.id],[]),['1 unresolved blocking note']);assert.equal(v.line.notes.find(n=>n.id===v.pin.id).resolved_at,null,'Working it out changes nothing');}
// After an approval: thirty seconds to take it back, what the session may buy afterwards, and the next thing waiting.
{const takeBack={version_id:clip.id,step_id:'s1:clip',label:'Shot 1 · Clip',from:T0,until:T0+30000},approved={words:'Draft approved · you · 2:14 PM',draft:true};
 const own={...barBase,step:{...clipStep,state:'approved'},version:clip,approved,takeBacks:[takeBack],opens:{label:'1080p final',quote:'48 HF'},next:{label:'Shot 2 · Reference',left:2}},bar=atClock(T0,()=>render(B.default,own));
 assert.equal(B.TAKE_BACK_SECONDS,30);assert.equal(B.TAKE_BACK_SECONDS*1000,gate.TAKE_BACK_MS);
 assert.match(bar,/<button type="button" class="lg-btn" aria-label="Take back this approval\. 30 seconds left">/);assert.match(words(bar),/Take back 30 s left/);assert.match(words(bar),/After 30 s the session may buy 1080p final · 48 HF/);assert.match(words(bar),/Next waiting Shot 2 · Reference · 2 left/);
 // A draft he approved says so in the bar too, under the outlined mark.
 assert.match(bar,/<p class="lg-bar-status" role="status"><span class="lg-mark is-draft" aria-hidden="true">/);assert.match(words(bar),/^Draft approved · you · 2:14 PM/);assert.doesNotMatch(bar,/is-complete/);
 assert.equal(B.secondsLeft(T0+30000,T0),30);assert.equal(B.secondsLeft(T0+30000,T0+29001),1);assert.equal(B.secondsLeft(T0+30000,T0+30000),0);assert.equal(B.secondsLeft(T0+30000,T0+99000),0);
 // On another step the same take-back follows him as a small pill; once the time is up it is gone.
 const elsewhere={...barBase,step:stillStep,version:still,takeBacks:[takeBack]},away=atClock(T0,()=>render(B.default,elsewhere));assert.match(away,/^<button type="button" class="lg-follow lg-over-media" aria-label="Take back your approval of Shot 1 · Clip\. 30 seconds left">/,'The pill sits above the next bar');assert.match(words(away),/Take back Shot 1 · Clip · 30 s/);
 assert.match(words(atClock(T0+12400,()=>render(B.default,own))),/Take back 18 s left/,'A bar drawn part of the way through counts from the clock, whenever it was drawn');assert.match(words(atClock(T0+29001,()=>render(B.default,elsewhere))),/Take back Shot 1 · Clip · 1 s/);
 // The bar is drawn afresh for every step and version he opens. Drawn at any moment after the time is up, it offers no take-back: not the button on the approved step,
 // not the pill on another step, not for a single frame. Shot S7b on, the approved step offers Request changes as it normally does.
 for(const later of [30000,30001,60000,600000,86400000]){const mine=atClock(T0+later,()=>render(B.default,own)),other=atClock(T0+later,()=>render(B.default,elsewhere));assert.doesNotMatch(mine,/Take back|seconds left|lg-ring|After 30 s/,String(later));assert.match(words(mine),/Request changes/);assert.doesNotMatch(other,/Take back|lg-follow/,String(later));}
 {const real=Date.now(),old={...takeBack,from:real-600000,until:real-570000};assert.doesNotMatch(render(B.default,{...own,takeBacks:[old]}),/Take back/,'On the real clock too');assert.doesNotMatch(render(B.default,{...elsewhere,takeBacks:[old]}),/Take back/);}
 // A clock that has gone backwards never lengthens the offer past its thirty seconds.
 assert.match(words(atClock(T0-3600000,()=>render(B.default,own))),/Take back 30 s left/);
 // The page ends the offer itself: the state is dropped when the time is up, a tap that lands late sends nothing, and the thirty seconds are counted from before the approval left.
 const client=fs.readFileSync(app('production-line.tsx'),'utf8');
 assert.match(client,/async function takeBackApproval\(taken:TakeBack\)\{\n  if\(new Date\(\)\.getTime\(\)>=taken\.until\)\{setTakeBacks\(list=>list\.filter\(t=>t\.version_id!==taken\.version_id\)\);return;\}/);
 assert.match(client,/useEffect\(\(\)=>\{if\(!takeBacks\.length\)return;const timer=setTimeout\(\(\)=>setTakeBacks\(list=>list\.filter\(t=>t\.until>Date\.now\(\)\)\),Math\.max\(0,Math\.min\(\.\.\.takeBacks\.map\(t=>t\.until\)\)-Date\.now\(\)\)\);return\(\)=>clearTimeout\(timer\);\},\[takeBacks\]\);/);
 assert.match(client,/const from=new Date\(\)\.getTime\(\),out=await send\(payload,/,'The thirty seconds start before the request leaves, so the page never offers longer than the server counts');assert.match(client,/if\(out&&!final\)setTakeBacks\(list=>\[\.\.\.list\.filter\(t=>t\.version_id!==id\),\{version_id:id,step_id:stepId,label,from,until:from\+TAKE_BACK_MS\}\]\);/,'Each approval keeps its own half minute');
 assert.match(fs.readFileSync(app('decision-bar.tsx'),'utf8'),/\[live,setLive\]=useState\(\(\)=>Date\.now\(\)\)/);}
// After Send, and after a take-back, Approve does not come alive under a tap that was already on its way. It arms 800 ms after the bar last became the bar he decides on.
{const calls=[];let composer=B.EMPTY_COMPOSER;
 const props=more=>({...barBase,step:stillStep,version:still,composer,onComposer:next=>{composer=next;},onApprove:()=>calls.push('approve'),onRequest:()=>calls.push('request'),...more});
 const primary=tree=>findIn(tree,el=>typeof el.props.className==='string'&&el.props.className.includes('lg-btn--primary')),bar=mount(B.default);
 // A loaded still: not armed on its first frame, armed 800 ms later, and then one tap approves.
 let b=primary(bar.render(props()));assert.equal(b.props['data-armed'],'false');b.props.onClick();assert.deepEqual(calls,[]);
 bar.elapse(799);b=primary(bar.render(props()));assert.equal(b.props['data-armed'],'false');bar.elapse(1);b=primary(bar.render(props()));assert.equal(b.props['data-armed'],undefined);
 // He requests changes with one typed line and no pin. While it is being written and sent the primary is Send.
 composer={...composer,open:true,text:'Wrong storefront, redo it'};b=primary(bar.render(props()));assert.match(textOf(b),/^Send/);bar.elapse(5000);
 b=primary(bar.render(props({busy:true})));assert.match(textOf(b),/^Sending/);assert.equal(b.props.disabled,true);
 // The reply lands: the step is sent back with no reasons, the composer closes, and Approve stands where Send stood. A second tap in that spot does nothing.
 composer=B.EMPTY_COMPOSER;const sentBack={sentBack:true,step:{...stillStep,state:'changes_requested'}};
 b=primary(bar.render(props(sentBack)));assert.match(textOf(b),/^Approve/);assert.equal(b.props['data-armed'],'false','Not armed on the first frame after the reply');b.props.onClick();b.props.onClick();assert.deepEqual(calls,[],'A tap already on its way approves nothing');
 bar.elapse(799);b=primary(bar.render(props(sentBack)));assert.equal(b.props['data-armed'],'false');b.props.onClick();assert.deepEqual(calls,[]);
 bar.elapse(1);b=primary(bar.render(props(sentBack)));assert.equal(b.props['data-armed'],undefined);b.props.onClick();assert.deepEqual(calls,['approve'],'A deliberate tap 800 ms later approves');
 // Approved, then taken back: the bar is the one he decides on again, and it arms afresh.
 calls.length=0;const approved={approved:{words:'Approved · you · 2:14 PM',draft:false},step:{...stillStep,state:'approved'}};bar.render(props({busy:true}));bar.render(props(approved));bar.elapse(5000);bar.render(props(approved));
 bar.render(props({...approved,busy:true}));b=primary(bar.render(props()));assert.match(textOf(b),/^Approve/);assert.equal(b.props['data-armed'],'false','Not armed on the first frame after a take-back');b.props.onClick();assert.deepEqual(calls,[]);
 bar.elapse(800);b=primary(bar.render(props()));assert.equal(b.props['data-armed'],undefined);b.props.onClick();assert.deepEqual(calls,['approve']);
 // A save that was only in flight for a moment (a note from Tools, say) disarms it for the same 800 ms.
 calls.length=0;bar.render(props({busy:true}));b=primary(bar.render(props()));assert.equal(b.props['data-armed'],'false');bar.elapse(800);assert.equal(primary(bar.render(props())).props['data-armed'],undefined);
 // A file that has not loaded never arms, however long it is on screen.
 const cold=mount(B.default);cold.render(props({loaded:false}));cold.elapse(5000);b=primary(cold.render(props({loaded:false})));assert.equal(b.props['aria-disabled'],true);b.props.onClick();assert.deepEqual(calls,[]);cold.unmount();bar.unmount();}
// A version that was replaced cannot be approved from the bar at all, and one the producer withdrew cannot be decided.
{const old=render(B.default,{...barBase,step:stillStep,version:{...still,number:1},current:false,currentNumber:2});assert.doesNotMatch(old,/Approve|Request changes|type="checkbox"/);assert.equal(words(old),'Version 2 replaced this one 2 Open v2, the current version');
 const gone=render(B.default,{...barBase,step:stillStep,version:still,withdrawn:true});assert.deepEqual(approveButton(gone),{disabled:true,armed:undefined,text:'Approve withdrawn by the producer'});assert.match(gone,/<button type="button" class="lg-btn lg-btn--stack" disabled="">/);}
// Fewer criteria than the step has: nothing is ticked for him, and the button says how many it will approve.
{const none=render(B.default,{...barBase,step:stillStep,version:still,part:[]});assert.equal((none.match(/<input type="checkbox"/g)||[]).length,3);assert.doesNotMatch(none,/<input[^>]*checked/);assert.deepEqual(approveButton(none),{disabled:true,armed:undefined,text:'Approve 0 of 3 · tick at least one'});
 const two=render(B.default,{...barBase,step:stillStep,version:still,part:['realism','likeness']});assert.equal(approveButton(two).text,'Approve 2 of 3');assert.match(two,/aria-label="Approve 2 of 3"/);assert.equal((two.match(/<input[^>]*checked=""/g)||[]).length,2);}
// Request changes: his pins as full lines, one line of text, one Send. The decision and its marks leave as one request.
{let c=B.placeSpot(B.EMPTY_COMPOSER,{x:.5,y:.26});assert.deepEqual(c,{open:true,marks:[],spot:{x:.5,y:.26},text:''});assert.equal(B.composed(c),null,'A pin with no words is not sent');
 c={...c,text:' Sign letters are too thin '};c=B.placeSpot(c,{x:.68,y:.62});assert.deepEqual(c.marks,[{text:'Sign letters are too thin',spot:{x:.5,y:.26}}]);assert.deepEqual([c.spot,c.text],[{x:.68,y:.62},'']);
 c={...c,text:'Door glass should show the booth'};const ready=B.composed(c);assert.equal(ready.count,2);assert.equal(ready.note,'Sign letters are too thin\nDoor glass should show the booth');
 assert.deepEqual(B.marksPayload(ready.marks),[{text:'Sign letters are too thin',blocking:B.PINS_MUST_FIX,x:.5,y:.26},{text:'Door glass should show the booth',blocking:B.PINS_MUST_FIX,x:.68,y:.62}]);
 // The two assumptions made for tonight are each one switch.
 assert.equal(B.PINS_MUST_FIX,true);assert.equal(B.APPROVAL_CLOSES_NOTES,true);
 const html=render(B.default,{...barBase,step:stillStep,version:still,composer:c,opens:{label:'480p draft',quote:'12 HF'}});
 assert.match(html,/<div class="lg-bar lg-glass lg-over-media is-composing" role="group" aria-label="Request changes">/);assert.match(html,/<ol class="lg-pinlist" aria-label="Pins in this request"><li class="lg-pinrow"><span class="lg-pinno">1<\/span><span>Sign letters are too thin<\/span>/);
 assert.match(words(html),/Sending it back holds the 480p draft · 12 HF/);assert.match(html,/placeholder="What should change here\?"/);assert.match(words(html),/Send 2 changes$/);assert.doesNotMatch(html,/Approve/);
 // A line with no pin is the note itself, a moment in a clip is a mark with its time, and nothing empty can be sent.
 assert.deepEqual(B.composed({open:true,marks:[],spot:null,text:'Too dark overall'}),{note:'Too dark overall',marks:[],count:1});
 const timed=B.composed(B.commitLine({...B.placeSpot(B.EMPTY_COMPOSER,{start_ms:2000,end_ms:2000}),text:'He blinks twice'}));assert.deepEqual(B.marksPayload(timed.marks),[{text:'He blinks twice',blocking:true,start_ms:2000,end_ms:2000}]);assert.equal(B.clock(2000),'0:02');assert.equal(B.clock(83000),'1:23');
 const empty=render(B.default,{...barBase,step:stillStep,version:still,composer:{...B.EMPTY_COMPOSER,open:true}});assert.match(empty,/<button type="button" class="lg-btn lg-btn--primary" disabled="">/);
 let full={...B.EMPTY_COMPOSER,open:true,marks:Array.from({length:B.MAX_MARKS},(_,i)=>({text:'n'+i,spot:{x:.1,y:.1}}))};assert.equal(B.placeSpot(full,{x:.2,y:.2}).marks.length,20);assert.equal(B.placeSpot(full,{x:.2,y:.2}).spot,null,'At most twenty marks go in one request');
 assert.deepEqual(B.removeMark(c,0).marks,[]);}
// The moment a pin names is never past the stored length of the file. The page takes a file that plays up to a quarter of a second longer than the record says
// (another browser reads the same bytes a few milliseconds longer), and the server refuses a mark past the stored length, so the page sends the stored length at most.
{assert.equal(B.clampMoment(5.2,5000),5000);assert.equal(B.clampMoment(4.021,4000),4000);assert.equal(B.clampMoment(4,4000),4000);assert.equal(B.clampMoment(2.0004,5000),2000);assert.equal(B.clampMoment(0,5000),0);
 assert.equal(B.clampMoment(3.4,null),3400);assert.equal(B.clampMoment(3.4,undefined),3400);assert.equal(B.clampMoment(-1,5000),0);assert.equal(B.clampMoment(NaN,5000),0);assert.equal(B.clampMoment(Infinity,5000),5000);
 const v={...t.draft,duration_ms:4000},end=B.clampMoment(4.2,v.duration_ms);assert.deepEqual(model.validateNote(v,{start_ms:end,end_ms:end}),{start_ms:4000,end_ms:4000,x:null,y:null},'The server takes the mark the page now sends');assert.throws(()=>model.validateNote(v,{start_ms:4200,end_ms:4200}),/within the saved media duration/);
 // Both the Request changes button and "mark this moment" read the one clamped clock.
 const client=fs.readFileSync(app('production-line.tsx'),'utf8');assert.match(client,/mediaTime=\{\(\)=>mediaRef\.current&&loaded\?clampMoment\(mediaRef\.current\.currentTime,version\?\.duration_ms\):null\}/);assert.doesNotMatch(client,/mediaTime=\{[^}]*Math\.round/);
 assert.equal((fs.readFileSync(app('decision-bar.tsx'),'utf8').match(/p\.mediaTime\?\.\(\)/g)||[]).length,2);}
// What his text is can never be markup.
{const html=render(B.default,{...barBase,step:stillStep,version:still,composer:{open:true,marks:[{text:'<b>bold</b>',spot:{x:.1,y:.1}}],spot:null,text:'"><script>x</script>'}});assert.doesNotMatch(html,/<b>bold|<script/);assert.match(html,/&lt;b&gt;bold&lt;\/b&gt;/);}

// WHAT STANDS BESIDE A VERSION.
const record=C.recordFor(t.line,t.second.id),ctxBase={title:'Shot 2 · Reference',sub:'Counter, two-shot',version:{number:2,created_at:iso(T0-240000)},current:true,record,now:T0};
{const html=render(C.default,{...ctxBase,previous:{number:1,note:'Make the awning red like the real one',thumb:null,hold:true},onCompare:nothing,earlier:[{id:t.pin.id,number:1,text:'Make the awning red like the real one',where:'pinned',version:1,addressed:record.addresses.includes(t.pin.id),must_fix:true}]}),said=words(html);
 assert.match(said,/^Shot 2 · Reference v2 Counter, two-shot Placed by the relay for the Sample A session · 4 min ago/);
 assert.match(said,/Approving opens 480p draft · 12 HF Reported cost 2\.75 HF · GPT Image 2\.5/);
 // An agent check is a quiet chip labelled advisory, with what it could and could not perceive, and it can tick nothing.
 assert.match(said,/Agent check · advisory Sign · reads SAMPLE_A’S Could perceive: The letters on the sign in the still Could not perceive: Whether the awning matches the real shop/);assert.doesNotMatch(html,/<input|checked/);
 assert.match(said,/Questions from the session Should the booth show through the door glass\?/);
 assert.match(said,/Previous v1 Your note: “Make the awning red like the real one” Hold to compare/);assert.match(html,/aria-label="Hold to see version 1 with your pins"/);assert.match(said,/Your earlier notes · 1 open 1 Make the awning red like the real one v1 · pinned · must fix Producer says addressed/);
 assert.doesNotMatch(said,/Bought before approval|Withdrawn|Replaced version/);}
// A step he marked as not reviewed here says so in its own dashed card, with his reason, and never as an approval.
{const html=render(C.default,{...ctxBase,title:'3D scene & camera paths',sub:undefined,version:null,record:null,skip:{reason:'Reviewed before this app',when:'You started review past this step on 6 Oct'}});assert.match(html,/<div class="lg-skip"><span class="lg-mark is-skipped" aria-hidden="true">/);assert.equal(words(html),'3D scene & camera paths Not reviewed here Reviewed before this app You started review past this step on 6 Oct. It was never approved in the app.');assert.doesNotMatch(html,/is-complete|is-draft/);
 // A marked step he then sent back: no session can send a new version there while the mark stands, and the card says what he can do about it.
 const sent=words(render(C.default,{...ctxBase,title:'3D scene & camera paths',sub:undefined,record:null,skip:{reason:'Reviewed before this app',when:'You started review past this step on 6 Oct',sent:true}}));
 assert.match(sent,/It was never approved in the app\. You sent this version back while the mark is in place\. A session cannot send a new version here until you withdraw the mark, or you can upload one yourself\.$/);assert.doesNotMatch(words(html),/A session cannot send/);
 assert.match(fs.readFileSync(app('production-line.tsx'),'utf8'),/skip=\{step\?\.skip\?\{reason:step\.skip\.reason,when:'You started review past this step on '\+dayWords\(step\.skip\.created_at\),sent:sentBackHere\(line,step,currentId\)\}:null\}/,'Said only where he sent the version back, never for a step held by something above it');}
// Tonight his earlier pins are drawn on the new version, and that is one switch.
assert.equal(C.EARLIER_PINS_AT_REST,true);
// The draft tier is said beside the version, and the owner's own upload is said to be his.
{assert.match(words(render(C.default,{...ctxBase,title:'Shot 1 · Clip',record:C.recordFor(t.line,t.draft.id)})),/^Shot 1 · Clip v2 480p draft/);assert.equal(C.tierWords('draft'),'480p draft');assert.equal(C.tierWords('final'),'1080p final');assert.equal(C.tierWords(null),'');
 assert.match(words(render(C.default,{...ctxBase,record:C.readRecord({via:'owner',tier:null,withdrawn_at:null})})),/Added by you · 4 min ago/);
 assert.deepEqual([C.thingWords('clip','draft'),C.thingWords('clip','final'),C.thingWords('reference',null),C.thingWords('music',null)],['This draft','This final','This still','This audio']);}
// Stamped once by the server, said plainly; a replaced version and a withdrawn one say so.
{const flagged=words(render(C.default,{...ctxBase,current:false,record:{...record,bought_before_approval:true,withdrawn_at:iso(T0)}}));assert.match(flagged,/Replaced version Withdrawn/);assert.match(flagged,/Bought before approval\. The session reported this job as submitted before the newest approval among the steps above it\./);assert.match(flagged,/The producer withdrew this version\./);}
// Until every version carries a record, nothing is said that is not known. A missing or unreadable amount shows no figure, never a zero.
{for(const raw of [undefined,null,7,'relay',[],{},{via:'someone'}])assert.equal(C.readRecord(raw),null);assert.equal(C.recordFor(t.line,'no-such-version'),null);assert.equal(C.recordFor({},t.second.id),null);assert.equal(C.recordFor(null,undefined),null);
 const bare=render(C.default,{...ctxBase,record:null});assert.equal(words(bare),'Shot 2 · Reference v2 Counter, two-shot 4 min ago');
 for(const amount of [null,undefined,{},{amount_minor:'12',scale:0,unit:'HF'},{amount_minor:12.5,scale:0,unit:'HF'},{amount_minor:-1,scale:0,unit:'HF'},{amount_minor:12,scale:9,unit:'HF'},{amount_minor:12,scale:0,unit:'hf'},{amount_minor:12,scale:0}])assert.equal(C.amountWords(amount),null,JSON.stringify(amount));
 assert.equal(C.amountWords({amount_minor:275,scale:2,unit:'HF'}),'2.75 HF');assert.equal(C.amountWords({amount_minor:0,scale:0,unit:'HF'}),'0 HF','A zero the session reported is a figure');
 const noCost=C.readRecord({via:'relay',produced_by:'the session',tier:null,job:{charge:{amount_minor:'x'}},unlocks:[{label:'480p draft',quote:null}]});assert.equal(noCost.cost,null);const shown=words(render(C.default,{...ctxBase,record:noCost}));assert.doesNotMatch(shown,/Reported cost/);assert.match(shown,/Approving opens 480p draft$|Approving opens 480p draft A reported/);assert.doesNotMatch(shown,/\bHF\b|(^|[^\d.,])0+([.,]0+)?(?![\d.,p])/);}
// Everything a session wrote is drawn as text, whatever it contains: markup, a script, or marks that reorder the words around them.
{const hostile=C.readRecord({via:'relay',produced_by:'<b>Sample A</b><script>alert(1)</script>',tier:'draft',job:{model:'<img src=x onerror=alert(1)>',charge:{amount_minor:12,scale:0,unit:'HF'},historic:true},unlocks:[{label:'<a href="javascript:alert(1)">final</a>',quote:{amount_minor:48,scale:0,unit:'HF'}}],checks:[{name:'<i>check</i>',result:'ok‮detrevni',could_perceive:'<svg onload=alert(1)>',could_not_perceive:'x',advisory:true}],open_questions:['<iframe src=//example.test></iframe>'],addresses_note_ids:[],inputs:[],bought_before_approval:false,withdrawn_at:null});
 const html=render(C.default,{...ctxBase,record:hostile});assert.doesNotMatch(html,/<script|<img|<a |<i>|<svg onload|<iframe|<b>Sample A/);
 for(const escaped of ['&lt;b&gt;Sample A&lt;/b&gt;&lt;script&gt;alert(1)&lt;/script&gt;','&lt;img src=x onerror=alert(1)&gt;','&lt;a href=&quot;javascript:alert(1)&quot;&gt;final&lt;/a&gt;','&lt;i&gt;check&lt;/i&gt;','&lt;svg onload=alert(1)&gt;','&lt;iframe src=//example.test&gt;&lt;/iframe&gt;'])assert.ok(html.includes(escaped),escaped);
 assert.doesNotMatch(html,/‮/);assert.match(words(html),/Made before the loop/);
 for(const file of ['candidate-context.tsx','decision-bar.tsx','stage-rail.tsx','shot-list-editor.tsx','account-reading-form.tsx','production-line.tsx'])assert.doesNotMatch(fs.readFileSync(app(file),'utf8'),/dangerouslySetInnerHTML|innerHTML|console\.|, not /,file);}

// THE ADDRESS. A step and a version by their IDs, and nothing else.
{const version='3f2b8c1e-5d4a-4b6f-9a7e-0c1d2e3f4a5b',read=address=>{const u=new URL(address,'http://127.0.0.1');return {path:u.pathname,project_id:u.searchParams.get('project_id'),validation:u.searchParams.get('validation'),...pending.readAddress({step:u.searchParams.get('step')??undefined,v:u.searchParams.get('v')??undefined})};};
 for(const step of ['script','scene','voice','animatic','music','endcard','final','s2:reference','I-w:clip','shot-12:clip'])assert.deepEqual(read(pending.addressFor({project_id:'sample-a',step,version})),{path:'/production-line',project_id:'sample-a',validation:null,step,version},step);
 assert.equal(pending.addressFor({project_id:'sample-a',step:'s2:reference',version}),'/production-line?project_id=sample-a&step=s2%3Areference&v='+version);
 assert.equal(pending.addressFor({project_id:'cove',step:'final',validation:true}),'/production-line?project_id=cove&step=final&validation=1');
 // The addresses that existed before are unchanged, so '/production-line' and saved links open what they always did.
 assert.equal(pending.addressFor({}),'/production-line');assert.equal(pending.addressFor({validation:true}),'/production-line?validation=1');assert.equal(pending.addressFor({project_id:'cove'}),'/production-line?project_id=cove');assert.equal(pending.addressFor({project_id:'cove',validation:true}),'/production-line?project_id=cove&validation=1');assert.equal(pending.addressFor({project_id:''}),'/production-line?project_id=');
 // Anything that is not an ID names nothing: a file name, a hash, a path, markup, a repeated value.
 for(const bad of ['',' ','final ','Final','s2:draft','s2:reference:clip','../etc','a/b:clip','<script>',sha('x'),'__proto__',['final','script'],7,null,undefined,'x'.repeat(101)+':clip'])assert.equal(pending.readAddress({step:bad,v:version}).step,'',String(bad));
 for(const bad of ['','v2','3f2b8c1e',version.toUpperCase(),version+'0',sha('x'),'tonys_s02_reference_v3.png',[version,version],7,null,undefined])assert.equal(pending.readAddress({step:'final',v:bad}).version,'',String(bad));
 assert.deepEqual(pending.readAddress({}),{step:'',version:''});assert.equal(pending.addressFor({project_id:'cove',step:'<script>',version:'nope'}),'/production-line?project_id=cove');
 // One pattern for a step ID in the address and in the gate.
 const source=fs.readFileSync(path.join(root,'lib/production-line/pending-save.ts'),'utf8');assert.ok(source.includes('const ADDRESS_STEP='+gate.STEP_ID.toString()),'The address and the gate name a step by the same pattern');
 // The page checks both before it reads anything and keeps both through sign-in.
 const page=fs.readFileSync(app('page.tsx'),'utf8');assert.match(page,/const at=readAddress\(query\)/);assert.match(page,/requireUser\(addressFor\(\{\.\.\.here,validation:wantsValidation\}\)\)/);assert.match(page,/initialStep=\{at\.step\} initialVersion=\{at\.version\}/);}

// THE SHOT LIST. Every shot keeps its ID; nothing is ever matched by its place in the list.
{const saved=[{id:'s1',title:'Storefront, day'},{id:'s2',title:'Counter, two-shot'},{id:'s3',title:'Door close'}];
 assert.equal(S.shotListText(saved),'s1 | Storefront, day\ns2 | Counter, two-shot\ns3 | Door close');assert.deepEqual(S.parseShotList(S.shotListText(saved),saved),{shots:saved,errors:[]});
 // Removing the first shot leaves the others their own IDs. By position, shot 2 would have taken shot 1's reference and clip.
 assert.deepEqual(S.parseShotList('s2 | Counter, two-shot\ns3 | Door close',saved).shots,[{id:'s2',title:'Counter, two-shot'},{id:'s3',title:'Door close'}]);
 // Reordered, retitled and with a new line: IDs follow their own rows, and the new shot gets an ID nothing has used.
 assert.deepEqual(S.parseShotList('s3 | Door close\n\nA new opening\ns1 | Storefront at dusk\n',saved).shots,[{id:'s3',title:'Door close'},{id:'shot-1',title:'A new opening'},{id:'s1',title:'Storefront at dusk'}]);
 // Titles alone keep the ID of the saved shot with exactly that title, wherever it sits.
 assert.deepEqual(S.parseShotList('Door close\nStorefront, day',saved).shots,[{id:'s3',title:'Door close'},{id:'s1',title:'Storefront, day'}]);
 assert.equal(S.nextShotId(['shot-1','shot-2','s1']),'shot-3');assert.equal(S.nextShotId([]),'shot-1');assert.deepEqual(S.removedShots(saved,[saved[1]]),[saved[0],saved[2]]);
 assert.deepEqual(S.shotListErrors(saved),[]);assert.deepEqual(S.shotListErrors([]),['Use 1 to 40 shots']);assert.match(S.parseShotList('s1 | One\ns1 | Two',saved).errors.join(' '),/Row 2 repeats the ID s1/);assert.match(S.parseShotList('bad id | One',saved).errors.join(' '),/Row 1: an ID uses letters, digits and hyphens only/);assert.match(S.parseShotList('s1 |',saved).errors.join(' '),/Row 1 needs a title/);
 const html=render(S.default,{saved});assert.match(html,/<input type="hidden" name="shots_json" value="\[\{&quot;id&quot;:&quot;s1&quot;,&quot;title&quot;:&quot;Storefront, day&quot;\}/);
 // A saved shot shows its ID as fixed text; only a row that was never saved has an ID that can be typed.
 assert.equal((html.match(/<code class="lg-rv-shotid"/g)||[]).length,3);assert.doesNotMatch(html,/<input class="lg-rv-shotid"/);assert.match(words(html),/Add a shot Paste a list/);assert.match(html,/aria-label="Remove shot 2, Counter, two-shot"/);
 // Return in a row never saves the plan. The rows sit in the form whose button is Save plan, so the key is kept from submitting it, and no other key is touched.
 {const pressed=key=>{let stopped=0;S.keepReturn({key,preventDefault(){stopped++;}});return stopped;};assert.equal(pressed('Enter'),1);for(const key of ['a',' ','Tab','Escape','ArrowDown','Backspace','Shift'])assert.equal(pressed(key),0,key);
  const editor=mount(S.default),inputs=tree=>[...walk(tree)].filter(el=>el.type==='input'&&/lg-rv-shot(id|title)/.test(el.props.className||''));
  let tree=editor.render({saved});assert.equal(inputs(tree).length,3,'Three saved shots: three titles, and no ID that can be typed');for(const input of inputs(tree))assert.equal(input.props.onKeyDown,S.keepReturn);
  findIn(tree,el=>el.type==='button'&&textOf(el)==='Add a shot').props.onClick();tree=editor.render({saved});assert.equal(inputs(tree).length,5,'A new row has an ID and a title to type');for(const input of inputs(tree))assert.equal(input.props.onKeyDown,S.keepReturn,input.props['aria-label']);
  assert.equal(findIn(tree,el=>el.type==='fieldset').props.className,'lg-rv-shots');editor.unmount();}
 const client=fs.readFileSync(app('production-line.tsx'),'utf8');assert.doesNotMatch(client,/line\?\.shots\[i\]\?\.id/,'The page never takes a shot ID from a position');assert.match(client,/shots:shots\.map\(shot=>\(\{id:shot\.id,title:shot\.title\}\)\)/);}

// THE ACCOUNT METER AND THE TYPED BALANCE. A missing reading is words; it is never a number and never zero.
{const now=Date.parse('2026-10-08T14:30:00.000Z'),none=accounts.meterFor(accounts.DEFAULT_ACCOUNTS,[],now),zero=/(^|[^\d.,])0+([.,]0+)?(?![\d.,])/;
 for(const html of [render(AccountMeter,{rows:none}),render(AccountMeter,{rows:none,compact:true})]){assert.equal((html.match(/<li>/g)||[]).length,accounts.DEFAULT_ACCOUNTS.length);for(const item of html.split('<li>').slice(1)){assert.doesNotMatch(words(item),zero);assert.doesNotMatch(words(item),/\bHF\b/);assert.match(words(item),/[Nn]o reading/);}}
 const ok=F.readingRequest({account_id:'main',credits:'2,199.75',plan:' Ultra '},now);assert.deepEqual(ok,{ok:true,payload:{action:'record_account_reading',account_id:'main',credits:{amount_minor:219975,scale:2},plan:'Ultra'}});
 assert.deepEqual(F.readingRequest({account_id:'producer',credits:'0',plan:''},now),{ok:true,payload:{action:'record_account_reading',account_id:'producer',credits:{amount_minor:0,scale:0}}});
 // The page sends no time and no reporter: the server stamps both.
 assert.deepEqual(Object.keys(ok.payload),['action','account_id','credits','plan']);
 for(const bad of [{account_id:'main',credits:''},{account_id:'main',credits:'about 2000'},{account_id:'main',credits:'-5'},{account_id:'someone-else',credits:'10'},{account_id:'',credits:'10'},{account_id:'main',credits:'10',plan:'<b>Ultra</b>'}]){const out=F.readingRequest(bad,now);assert.equal(out.ok,false,JSON.stringify(bad));assert.ok(out.errors.length>0);}
 const form=render(F.default,{blocked:false,send:async()=>null});assert.match(words(form),/^Type a balance/);assert.equal((form.match(/<option value="[a-z0-9_]+">/g)||[]).length,accounts.DEFAULT_ACCOUNTS.length);assert.doesNotMatch(form,/value="0"|checked/);assert.match(form,/<button type="submit" class="lg-btn lg-btn--sm" disabled="">/,'Nothing can be saved before an account and a number are given');
 const client=fs.readFileSync(app('production-line.tsx'),'utf8');assert.match(client,/const meterNow=meterClock\(now,data\?\.server_time\)/);assert.match(client,/meterFor\(DEFAULT_ACCOUNTS,Array\.isArray\(readings\)\?readings:\[\],meterNow\)/);assert.match(client,/<AccountMeter rows=\{meterRows\} compact\/>/);assert.match(fs.readFileSync(app('inbox/accounts-sheet.tsx'),'utf8'),/<AccountReadingForm blocked=\{!!why\|\|busy\} send=\{save\}\/>/);}

// THE PAGE. What it is held to, read from its source.
{const client=fs.readFileSync(app('production-line.tsx'),'utf8');
 // The ticks are cleared for every version, and nothing but his own tap sets one.
 assert.match(client,/setLoaded\(false\);setMediaProblem\(false\);setWatched\(false\);setHeard\(false\);/);assert.deepEqual([...client.matchAll(/setWatched\(([^)]*)\)/g)].map(m=>m[1]),['false','false','false','false']);assert.deepEqual([...client.matchAll(/setHeard\(([^)]*)\)/g)].map(m=>m[1]),['false','false','false','false']);assert.match(client,/onWatched=\{setWatched\} onHeard=\{setHeard\}/);
 // An approval and a request for changes are each one review request.
 assert.equal((client.match(/action:'review'/g)||[]).length,2);assert.match(client,/decision:'approved',scopes,note:'',watched_entire:watched,heard_audio:heard,[^\n]*closes_note_ids:closes/);assert.match(client,/decision:'changes_requested',scopes:\[\],note:ready\.note,[^\n]*marks:marksPayload\(ready\.marks\)/);
 // A newer version never replaces the one on screen by itself: the version shown is held by its ID and the banner offers the switch.
 assert.match(client,/Version \{currentVersion\.number\} arrived\.<\/b> Your ticks stay as they are until you switch\./);assert.match(client,/if\(data&&step&&currentId&&versionId!==currentId&&!versions\.some\(v=>v\.id===versionId\)\)\{setVersionId\(currentId\);setWatching\(currentId\);\}/);
 // The address follows him, and the browser tab carries the waiting count.
 assert.match(client,/window\.history\.replaceState\(window\.history\.state,'',addressFor\(\{project_id:projectId,step:stepId,version,validation:mode==='validation'\}\)\)/);assert.match(client,/document\.title=tabTitle\(waitingCount,commercialTitle\)/);
 // A revision conflict is confirmed as not saved before its marker is cleared, and only a review is ever sent again, once.
 assert.match(client,/const unsaved=await unsavedReply\(r\.status,out,request\.event_id,/);assert.match(client,/if\(unsaved\)\{\n\s*clearPending\(request\.event_id\);durable=false;/);assert.doesNotMatch(client,/revisionConflict\(/,'The page reads a conflict through the one rule in pending-save.ts');assert.equal((client.match(/resendAllowed\(sent,restsOn\(fresh,stepId\)\)/g)||[]).length,2);assert.match(client,/return resend\?send\(\{\},success,resend\):null;/);
 // The rail falls back to the earlier progress bar when the gate cannot be read.
 assert.match(client,/const top=intake\|\|!railView\|\|!data\?<RailFrame /);assert.equal((client.match(/Test workspace<span className="lg-only-desk"> · no commercial approvals<\/span>/g)||[]).length,1,'The plain bar says it is the test workspace too');assert.match(client,/<ProductionProgress steps=\{data\.steps\}/);assert.match(client,/<span className="lg-tag is-care">Evidence intake · /);
 // Every notice sits directly above the bar, and the frame is the exact file in a box of its own shape.
 assert.match(client,/<div className="lg-bottom" hidden=\{mapOpen\}><div className="lg-rv-stack">\{drawerOpen\?null:notices\}\n(?:\s*\{\/\*[^\n]*\n)?\s*\{delivered\?null:onCard&&cardHere\?\.current\?<CardBar [^\n]*\n[^\n]*\n[^\n]*\n\s*:heldOn\?<><TakeBackPill [^\n]*<HeldBar [^\n]*\n\s*:<DecisionBar /,'The notices sit directly above whichever bar is drawn: the card’s, a held-back take’s, or the decision bar');assert.match(client,/notices=\{drawerOpen\?notices:null\}/,'While Tools is open the notices are inside it, so they are on screen once and never behind the sheet');assert.equal((client.match(/<div className="lg-fitbox"><figure className=/g)||[]).length,1);assert.equal((client.match(/<div className=\{'lg-fitbox'\+\(split\?' is-split':''\)\}><figure className=/g)||[]).length,1,'A still and a clip may share the frame with a real photo or another option; the audio frame never does');assert.match(client,/style=\{reviewing\?frameStyle:undefined\}/);}

// THE PAGE'S OWN SMALL RULES, as functions.
{const P=await tsx('production-line.tsx'),client=fs.readFileSync(app('production-line.tsx'),'utf8');
 // His ticks and the loaded file belong to what is on screen. In the production view that is the version and the marks a final is reviewed under: a source file
 // recorded meanwhile (from Tools, or from the import page in another tab) changes none of them, so it clears nothing. In the source view it is the source file alone.
 // His own bind of the final on screen changes neither: an export is bound once only and its bytes never change, so the key holds no binding.
 assert.equal(P.resetKey('production','v1',':m1','source-a'),P.resetKey('production','v1',':m1','source-b'));assert.equal(P.resetKey('production','v1',':m1',undefined),P.resetKey('production','v1',':m1','source-b'));
 for(const moved of [['production','v2',':m1','source-a'],['production','v1',':m2','source-a'],['source','v1',':m1','source-a']])assert.notEqual(P.resetKey(...moved),P.resetKey('production','v1',':m1','source-a'),moved.join(' '));
 assert.notEqual(P.resetKey('source','v1',':m1','source-a'),P.resetKey('source','v1',':m1','source-b'));assert.equal(P.resetKey('source','v1',':m1','source-a'),P.resetKey('source','v2',':m2','source-a'),'A new version arriving behind the source view leaves the source on screen as it is');
 assert.notEqual(P.resetKey('production','a|b','',''),P.resetKey('production','a','|b',''));
 assert.match(client,/const onScreen=resetKey\(shownView,version\?\.id,boundMarks,sourceRecord\?\.id\);/);assert.match(client,/key=\{source\+':'\+boundMarks\}/,'His own bind does not reload the file he is playing');assert.doesNotMatch(client,/candidate_id\|\|''\)\+boundMarks/);
 // The marks come from the line, so they read the same before and after his bind.
 assert.match(client,/finalMarks=version\?\.node_id==='final'&&line\?finalSkips\(line\)\.map\(s=>s\.id\)\.sort\(\):\[\],boundMarks=/);assert.match(client,/setLoaded\(false\);setMediaProblem\(false\);setWatched\(false\);setHeard\(false\);[^\n]*\n \},\[onScreen\]\);/);assert.match(client,/\},\[onScreen,mediaNonce\]\);/,'The file already loaded is read again for exactly the same changes');
 // A snapshot that was read before the one on screen never replaces it. The same stage and a lower line revision means an older read; anything else is taken.
 {const snap=(revision,stage=3,more={})=>({line:{revision},rollout:{revision:stage},...more}),eight=snap(8);
  assert.equal(P.newerSnapshot(eight,snap(7)),eight,'A slow poll that left before his save does not put the earlier state back');assert.equal(P.newerSnapshot(eight,snap(7,3,{server_time:'later'})),eight);
  const nine=snap(9),same=snap(8,3,{server_time:'later'}),moved=snap(2,4);assert.equal(P.newerSnapshot(eight,nine),nine);assert.equal(P.newerSnapshot(eight,same),same,'The same revision read again is the newer read of files and accounts');assert.equal(P.newerSnapshot(eight,moved),moved,'A stage change is always taken');
  assert.equal(P.newerSnapshot(null,eight),eight);assert.equal(P.newerSnapshot(undefined,eight),eight);
  assert.equal(P.newerSnapshot({line:{revision:9},rollout:null},{line:{revision:8},rollout:null}).line.revision,9);assert.equal(P.newerSnapshot({line:{revision:9},rollout:{revision:1}},{line:{revision:8}}).line.revision,8);
  assert.equal((client.match(/setData\(was=>newerSnapshot\(was,out\)\)/g)||[]).length,2,'The poll and the reply to a save both go through it');assert.doesNotMatch(client,/setData\(out\)/);}
 // A request for changes that was saved while its reply was lost is not offered for sending again: once the saved result is recovered, or the original save is retried,
 // the request he was writing on that version is closed. One being written on another version is his and stays.
 {const key=v=>'sample-a|pilot|version:'+v+':cand:m';
  assert.equal(P.composerOf(key('v1'),'v1'),true);assert.equal(P.composerOf(key('v2'),'v1'),false);assert.equal(P.composerOf(key('v11'),'v1'),false);assert.equal(P.composerOf('sample-a|pilot|source:v1','v1'),false);assert.equal(P.composerOf('','v1'),false);
  assert.equal(P.composerOf(key('v2'),undefined),true,'When the version cannot be told, whatever was being written is closed, so nothing saved is sent twice');assert.equal(P.composerOf('',undefined),true);
  assert.match(client,/const closeComposer=\(versionId\?:string\)=>setComposeState\(state=>composerOf\(state\.key,versionId\)\?\{key:'',value:EMPTY_COMPOSER\}:state\);/);
  assert.match(client,/if\(saved\.status==='committed'\)\{if\(pending\.action==='review'\)closeComposer\(fresh\?\.line\.decisions\.find\(d=>d\.id===pending\.event_id\)\?\.version_id\);/,'Recovered: the decision is found by its request ID');
  assert.match(client,/if\(request\.action==='review'&&typeof request\.version_id==='string'\)closeComposer\(request\.version_id\);setNotice\(success\);return out;/,'Saved, whether at the first try or on Retry original save');}}
// OUTSIDE THE RAIL AND THE BAR a step is said in the rail's words too. A clip approved only as a 480p draft never reads approved, and the full cut above it never reads ready.
{const P=await tsx('production-line.tsx'),client=fs.readFileSync(app('production-line.tsx'),'utf8');
 // Every step approved, and the one clip's approved version is a draft: the application's own states say clip approved and full cut ready.
 const w=world([{id:'s1',title:'Storefront, day'}]);for(const id of ['script','scene','voice','animatic'])w.decide(w.put(id));const ref=w.put('s1:reference');w.decide(ref);
 const draft=w.put('s1:clip',{tier:'draft',inputs:[{node_id:'s1:reference',sha256:ref.hash}]});w.decide(draft);for(const id of ['music','endcard'])w.decide(w.put(id));
 const snap=w.snapshot(),view=R.railOf(snap),step=id=>snap.steps.find(x=>x.id===id);
 assert.equal(step('s1:clip').state,'approved');assert.equal(step('final').state,'ready');assert.deepEqual([view.rail.cells.find(c=>c.id==='s1:clip').look,view.rail.cells.find(c=>c.id==='final').look],['draft_approved','locked']);
 assert.equal(P.stepSaid(view,step('s1:clip')),'Draft approved · the producer’s move');assert.doesNotMatch(P.stepSaid(view,step('s1:clip')),/^Approved/);
 assert.equal(P.stepSaid(view,step('final')),'Opens after the shot 1 clip');assert.doesNotMatch(P.stepSaid(view,step('final')),/Ready/);
 assert.equal(P.stepSaid(view,step('script')),'Approved');assert.equal(P.stepSaid(view,step('s1:reference')),'Approved');
 // Where the gate cannot be read (the pilot's older record) the plain words for the state stand, as before.
 assert.equal(P.stepSaid(null,step('s1:clip')),'Approved');assert.equal(P.stepSaid(null,step('final')),'Ready for an asset');assert.equal(P.stepSaid(null,{id:'x',state:'changes_requested'}),'Changes requested');assert.equal(P.stepSaid(view,{id:'not-a-step',state:'review'}),'Ready for review');
 // The next action in Tools is the server's sentence unless it names a step the rail calls locked. Then the page names what that step waits on.
 assert.equal(P.nextSaid(view,snap.steps,'Full cut · final review · ready',id=>id==='s1:clip'?'Shot 1 · Clip':id),'Shot 1 · Clip · draft approved · the 1080p final is to come');
 assert.equal(P.nextSaid(view,snap.steps,'Private internal release recorded',id=>id),'Private internal release recorded');assert.equal(P.nextSaid(null,snap.steps,'Full cut · final review · ready',id=>id),'Full cut · final review · ready');
 assert.equal(P.nextSaid(view,snap.steps,step('script').title+' · approved',id=>id),step('script').title+' · approved','A step the rail does not call locked is said as the server said it');
 {const early=world([{id:'s1',title:'One'}]);early.decide(early.put('script'));const es=early.snapshot(),ev=R.railOf(es),ready=es.steps.find(x=>x.state==='ready');assert.equal(P.nextSaid(ev,es.steps,ready.title+' · ready',id=>id),ready.title+' · ready');}
 assert.match(client,/<small>\{stepSaid\(railView,s\)\}<\/small>/,'The Browse list');assert.match(client,/<p className="lg-card-k">\{step\?stepSaid\(railView,step\):friendly\.locked\}<\/p>/,'The card of a step with no file');assert.match(client,/\{line\?\.owner\|\|'Owner assignment pending'\} · \{nextSaid\(railView,data\.steps,data\.next_action,nameOf\)\}/,'Tools');
 assert.doesNotMatch(client,/friendly\[s\.state\]/);
 // The bar of a step with no file says Locked, and what opens it, whenever the rail does.
 const finalStep={id:'final',title:'Full cut · final review',role:'final',scopes:['story','continuity'],state:'ready'},bare={...barBase,step:finalStep,version:undefined,waiting:0,waitingWords:'Nothing waiting',onAdd:nothing};
 assert.equal(words(render(B.default,{...bare,locked:'Opens after the shot 1 clip'})),'Locked Opens after the shot 1 clip Add a file');assert.equal(words(render(B.default,bare)),'No file here yet Add a file');
 assert.equal(words(render(B.default,{...bare,step:{...finalStep,state:'locked'},reasons:['Approve Script','Approve Voice']})),'Locked Approve Script and 1 more Add a file','Without a rail the first reason is said, as before');
 assert.equal(words(render(B.default,{...bare,step:{...finalStep,state:'locked'},reasons:['Approve Script'],locked:'Opens after the script'})),'Locked Opens after the script Add a file');assert.equal(words(render(B.default,{...bare,step:{...finalStep,state:'skipped'},locked:'Opens after the script'})),'Not reviewed here Add a file');
 assert.match(client,/locked=\{lockedWords\}/);assert.match(client,/const lockedWords=step&&rail\?\.cells\.find\(c=>c\.id===step\.id\)\?\.look==='locked'\?placeOpens\[step\.id\]\|\|'Locked':null/);

 // THE DRAFT UNDER A FINAL. Once a 1080p final stands over the draft he approved, that approval can still be taken back, from the draft itself, for as long as the final is not approved.
 const f=world([{id:'s1',title:'Storefront, day'}]);for(const id of ['script','scene','voice','animatic'])f.decide(f.put(id));const fref=f.put('s1:reference');f.decide(fref);
 const d1=f.put('s1:clip',{tier:'draft',inputs:[{node_id:'s1:reference',sha256:fref.hash}]}),clipOf=()=>f.snapshot().steps.find(x=>x.id==='s1:clip'),refOf=()=>f.snapshot().steps.find(x=>x.id==='s1:reference');
 assert.equal(P.draftUnderFinal(f.line,clipOf(),d1.id),false,'A draft that waits on him is decided in the ordinary bar');f.decide(d1);assert.equal(P.draftUnderFinal(f.line,clipOf(),d1.id),false,'An approved draft that is still current has the ordinary take-back');
 const fin=f.put('s1:clip',{tier:'final',inputs:[{node_id:'s1:reference',sha256:fref.hash},{node_id:'s1:clip',sha256:d1.hash}]});
 assert.equal(P.draftUnderFinal(f.line,clipOf(),d1.id),true);assert.equal(P.draftUnderFinal(f.line,clipOf(),fin.id),false,'Never on the final itself');assert.equal(P.draftUnderFinal(f.line,refOf(),fref.id),false);assert.equal(P.draftUnderFinal(f.line,clipOf(),'nope'),false);assert.equal(P.draftUnderFinal(undefined,clipOf(),d1.id),false);assert.equal(P.draftUnderFinal(f.line,undefined,d1.id),false);
 // Sent back, the final still rests on that draft, so the control stays. Approved, the clip is finished and the control is gone.
 f.decide(fin,'changes_requested',undefined,'Too soft');assert.equal(P.draftUnderFinal(f.line,clipOf(),d1.id),true);
 {const g=structuredClone(f.line);g.decisions.push({id:'taken-back',version_id:d1.id,hash:d1.hash,decision:'withdrawn',scopes:clipOf().scopes,note:'',actor:'owner',created_at:iso(T0),watched_entire:false,heard_audio:false,input_versions:{...d1.input_versions}});assert.equal(P.draftUnderFinal(g,clipOf(),d1.id),false,'Once taken back there is nothing left to take back');}
 {const g=structuredClone(f.line);g.decisions=g.decisions.filter(x=>!(x.version_id===fin.id));g.decisions.push({id:'ok',version_id:fin.id,hash:fin.hash,decision:'approved',scopes:clipOf().scopes,note:'',actor:'owner',created_at:iso(T0),watched_entire:true,heard_audio:true,input_versions:{...fin.input_versions}});const st=model.statusFor(g,'s1:clip',f.have);assert.equal(st.state,'approved');assert.equal(P.draftUnderFinal(g,{...clipOf(),...st},d1.id),false);}
 // A still that was replaced, and a draft replaced by another draft, never offer it.
 {const r2=world([{id:'s1',title:'One'}]);for(const id of ['script','scene','voice','animatic'])r2.decide(r2.put(id));const a=r2.put('s1:reference');r2.decide(a);r2.put('s1:reference');assert.equal(P.draftUnderFinal(r2.line,r2.snapshot().steps.find(x=>x.id==='s1:reference'),a.id),false);}
 // The bar of a replaced version: the control is there only when the page hands it in, beside the way to the current version, and it is held like every other save.
 const old={...barBase,step:clipStep,version:{...clip,number:1},current:false,currentNumber:2},plain=render(B.default,old),withIt=render(B.default,{...old,onTakeBackDraft:nothing});
 assert.equal(words(plain),'Version 2 replaced this one 2 Open v2, the current version');assert.doesNotMatch(plain,/Take back/);
 assert.equal(words(withIt),'Version 2 replaced this one You approved this draft, and the final made from it is not approved yet. Take back this draft’s approval 2 Open v2, the current version');assert.equal((withIt.match(/lg-btn--primary/g)||[]).length,1,'Open the current version stays the one primary');
 for(const hold of [{busy:true},{held:true},{offline:true}])assert.match(render(B.default,{...old,...hold,onTakeBackDraft:nothing}),/<div class="lg-bar-row"><button type="button" class="lg-btn lg-btn--wide" disabled=""><span class="lg-btn-t"><span>Take back this draft’s approval/,JSON.stringify(hold));
 {let taps=0;const bar=mount(B.default),tree=bar.render({...old,onTakeBackDraft:()=>{taps++;}});findIn(tree,el=>el.type==='button'&&/Take back this draft/.test(textOf(el))).props.onClick();assert.equal(taps,1);bar.unmount();}
 assert.match(client,/onTakeBackDraft=\{draftUnderFinal\(line,step,version\?\.id\)\?takeBackDraft:undefined\}/);
 assert.match(client,/async function takeBackDraft\(\)\{if\(!version\|\|!draftUnderFinal\(line,step,version\.id\)\)return;const said='[^']*',out=await send\(\{action:'withdraw_approval',version_id:version\.id\},said\),/,'One request, the same action as every take-back, naming the draft');}
// On the rail a step under a hold says so in its own words, whether the hold is read from the gate or handed in by the page, and says it once.
{assert.equal(R.cellWords({look:'waiting_on_you',whose_move:'owner',historic:false,held:true}),'Waiting on you · on hold');assert.equal(R.cellWords({look:'locked',whose_move:'nobody',historic:false,held:true}),'Locked · on hold');assert.equal(R.cellWords({look:'approved',whose_move:'nobody',historic:true,held:true}),'Approved · made before the loop · on hold');assert.equal(R.cellWords({look:'waiting_on_you',whose_move:'owner',historic:false}),'Waiting on you');
 const w=sampleA();w.line.holds=[{id:'hold-1',steps:['endcard','s2:clip'],reason:'Waiting on the logo',set_at:iso(T0-60000),set_by:'owner',lifted_at:null}];const held=R.railOf(w.snapshot());
 assert.equal(held.rail.cells.find(c=>c.id==='endcard').held,true);assert.equal(held.rail.cells.find(c=>c.id==='script').held,undefined);
 for(const more of [{},{held:{endcard:'Waiting on the logo','s2:clip':'Waiting on the logo'}}]){const html=render(R.default,{...railProps,view:held,...more});
  assert.match(html,/<button type="button" class="lg-cell is-waiting is-held" aria-label="End card: Waiting on you · on hold"/);assert.match(html,/aria-label="Shot 2 clip: Locked · on hold"/);assert.doesNotMatch(html,/on hold · on hold/);assert.match(html,/<span class="lg-map-n">End card<\/span><span class="lg-map-s is-yours">Waiting on you · on hold<\/span>/);
  assert.match(words(html),/Counter, two-shot Reference waiting on you · on hold/,'The shot row of the line map names the hold on its clip');assert.match(html,/, 1 on hold\. Open the line map"/);assert.doesNotMatch(html,/aria-label="Script: Approved · on hold"/);}}
// A version he sent back with a pin reads as sent back. His pins are must-fix, so the application's own state for that step is "blocked"; on the rail, in the line map and
// in the bar it is said as what he did: changes requested, the producer's move. A step blocked for any other cause keeps the caution mark.
{const P=await tsx('production-line.tsx'),client=fs.readFileSync(app('production-line.tsx'),'utf8'),w=world();w.mark('scene');for(const id of ['script','voice','animatic'])w.decide(w.put(id));
 const sent=w.put('s1:reference',{});w.note(sent,{text:'Door should be closed'});w.decide(sent,'changes_requested',undefined,'Door should be closed');
 const plain=w.put('s2:reference',{});w.decide(plain,'changes_requested',undefined,'Too dark');const waits=w.put('s3:reference',{});w.note(waits,{text:'A note of his own on a version he has not decided'});
 const snap=w.snapshot(),view=R.railOf(snap),cell=id=>view.rail.cells.find(c=>c.id===id),state=id=>snap.steps.find(x=>x.id===id).state;
 assert.deepEqual([state('s1:reference'),state('s2:reference'),state('s3:reference')],['blocked','changes_requested','blocked']);
 assert.deepEqual([cell('s1:reference').look,cell('s1:reference').whose_move],['changes_requested','producer'],'Sent back with a pin: said as sent back');assert.equal(R.cellWords(cell('s1:reference')),'Changes requested · the producer’s move');
 assert.deepEqual([cell('s2:reference').look,cell('s2:reference').whose_move],['changes_requested','producer']);
 assert.deepEqual([cell('s3:reference').look,cell('s3:reference').whose_move,R.shownLook(cell('s3:reference'))],['blocked','owner','waiting_on_you'],'Held only by his own note and not yet decided: it still waits on him');
 assert.equal(view.rail.counts.waiting_on_you,1);assert.equal(view.rail.shots[0].reference,cell('s1:reference'),'The bar, the line map and the list of cells read the one cell');
 const html=render(R.default,{...railProps,view,selectedId:'script'});assert.match(html,/aria-label="Shot 1 reference: Changes requested · the producer’s move"/);assert.match(words(html),/Storefront, day You sent the reference back/);assert.doesNotMatch(html,/Shot 1 reference: Blocked/);
 // Approving it later sets the earlier request aside: the latest word on each criterion is the one that counts.
 {const again=world();again.mark('scene');for(const id of ['script','voice','animatic'])again.decide(again.put(id));const v=again.put('s1:reference',{});again.decide(v,'changes_requested',undefined,'Too dark');again.decide(v);assert.equal(R.railOf(again.snapshot()).rail.cells.find(c=>c.id==='s1:reference').look,'approved');}
 // A step blocked because what it was made from changed is not his sending it back.
 {const up=world();up.mark('scene');for(const id of ['script','voice','animatic'])up.decide(up.put(id));const r1=up.put('s1:reference',{});up.decide(r1);up.put('s1:clip',{tier:'draft',inputs:[{node_id:'s1:reference',sha256:r1.hash}]});up.put('s1:reference',{});const c=R.railOf(up.snapshot()).rail.cells.find(x=>x.id==='s1:clip');assert.equal(c.look,'blocked');}
 // The bar says it too, whichever of the two states the step is in.
 assert.equal(P.sentBackHere(snap.line,snap.steps.find(x=>x.id==='s1:reference'),sent.id),true);assert.equal(P.sentBackHere(snap.line,snap.steps.find(x=>x.id==='s2:reference'),plain.id),true);assert.equal(P.sentBackHere(snap.line,snap.steps.find(x=>x.id==='s3:reference'),waits.id),false);
 assert.equal(P.sentBackHere(snap.line,snap.steps.find(x=>x.id==='script'),snap.line.current.script),false);assert.equal(P.sentBackHere(undefined,undefined,undefined),false);assert.equal(P.sentBackHere(snap.line,snap.steps.find(x=>x.id==='s1:reference'),'not-the-current-version'),false);
 assert.match(client,/const sentBack=sentBackHere\(line,step,current\?version\?\.id:undefined\),/);assert.match(client,/ sentBack=\{sentBack\} /);
 const bar=render(B.default,{...barBase,step:{...stillStep,id:'s1:reference',state:'blocked'},version:{id:sent.id,number:1,mime:'image/png'},sentBack:true,reasons:['1 unresolved blocking note']});assert.match(words(bar),/^You sent v1 back 2 Request changes tap the picture to pin Approve 1 thing to settle first$/);}
// A control that cannot be used looks it. Every disabled glass button but the primary (which has its own not-ready look), the take-back pill and a tick that waits on the file are drawn dimmed.
{const glass=fs.readFileSync(app('glass.css'),'utf8'),rule=/\n([^\n{}]*:disabled[^\n{}]*)\{opacity:(\.\d+)\}/.exec(glass.slice(glass.indexOf('button[class*="lg-"]:disabled{opacity:1')));
 assert.ok(rule,'glass.css dims its disabled controls after the rule that keeps them opaque');assert.ok(Number(rule[2])<1&&Number(rule[2])>=.4);
 for(const part of ['.lg-btn:not(.lg-btn--primary)','.lg-ibtn','.lg-follow','.lg-chip'])assert.ok(rule[1].includes(part),part);assert.match(rule[1],/:is\([^)]*\)[^,]*\):disabled|:is\(.*\):disabled/);assert.match(rule[1],/\.lg-tick:has\(input:disabled\)/);
 assert.doesNotMatch(rule[1].replace('.lg-btn:not(.lg-btn--primary)',''),/lg-btn--primary|lg-waitpill/,'The primary keeps its own look, and the waiting count is words that happen to be a button');}

// Pages to look at, written only when asked for.
if(process.env.TSDPL_SCREEN_OUT){
 const out=path.resolve(process.env.TSDPL_SCREEN_OUT);fs.mkdirSync(out,{recursive:true});
 const css=['app/globals.css','app/production-line/review.css','app/production-line/glass.css','app/production-line/account-meter.css'].map(f=>'<link rel="stylesheet" href="file://'+path.join(root,f)+'">').join('');
 const art='<svg class="lg-media" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bcdaf6"/><stop offset="1" stop-color="#f5faff"/></linearGradient></defs><rect width="1600" height="900" fill="url(#sky)"/><rect x="160" y="170" width="1040" height="560" fill="#f7f1e4"/><rect x="380" y="250" width="600" height="110" rx="12" fill="#17332e"/><text x="680" y="330" text-anchor="middle" font-family="Georgia,serif" font-size="78" fill="#fdf6e3">SAMPLE_A&#39;S</text><rect x="0" y="730" width="1600" height="170" fill="#d8d0c1"/></svg>';
 const page=(name,{railProps:rp,context,bar,pins='',banner=''})=>fs.writeFileSync(path.join(out,name+'.html'),'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+css+'<body style="margin:0;background:#07080a"><div class="line-app line-simple line-refined lg lg--review" style="--lg-ar:1.7778"><div class="lg-ambient" aria-hidden="true"></div>'+render(R.default,rp)+'<main class="lg-review"><section class="lg-stage"><div class="lg-fit"><div class="lg-fitbox"><figure class="lg-frame">'+art+pins+'</figure><p class="lg-caption"><span class="lg-mono">tonys_s02_reference_v2.png</span><span>1920 × 1080 · 2.1 MB</span></p></div></div></section><aside class="lg-context">'+context+'</aside><div class="lg-bottom"><div class="lg-rv-stack">'+banner+bar+'</div></div></main></div>');
 const context=render(C.default,{...ctxBase,previous:{number:1,note:'Make the awning red like the real one',thumb:null,hold:true},onCompare:nothing,earlier:[{id:t.pin.id,number:1,text:'Make the awning red like the real one',where:'pinned',version:1,addressed:true,must_fix:true}]});
 page('still',{railProps,context,bar:render(B.default,{...barBase,step:stillStep,version:still,closes:1,thing:'This still',cost:'2.75 HF',opens:{label:'480p draft',quote:'12 HF'}}),pins:'<button type="button" class="lg-pin is-old" style="left:50%;top:30%"><span>1</span></button>'});
 page('clip',{railProps:{...railProps,selectedId:'s1:clip'},context:render(C.default,{...ctxBase,title:'Shot 1 · Clip',sub:'Storefront, day',record:C.recordFor(t.line,t.draft.id)}),bar:render(B.default,{...barBase,step:clipStep,version:clip,needsWatched:true,needsHeard:true,thing:'This draft',cost:'12 HF',opens:{label:'1080p final',quote:'48 HF'}})});
 page('approved',{railProps:{...railProps,selectedId:'s1:clip'},context:render(C.default,{...ctxBase,title:'Shot 1 · Clip',sub:'Storefront, day',record:C.recordFor(t.line,t.draft.id)}),bar:atClock(T0,()=>render(B.default,{...barBase,step:{...clipStep,state:'approved'},version:clip,approved:{words:'Draft approved · you · 2:14 PM',draft:true},takeBacks:[{version_id:clip.id,step_id:'s1:clip',label:'Shot 1 · Clip',from:T0,until:T0+30000}],opens:{label:'1080p final',quote:'48 HF'},next:{label:'Shot 2 · Reference',left:2}}))});
 page('compose',{railProps,context,bar:render(B.default,{...barBase,step:stillStep,version:still,composer:{open:true,marks:[{text:'Sign letters are too thin to read from the street',spot:{x:.5,y:.26}}],spot:{x:.68,y:.62},text:'Door glass should show the booth inside'},opens:{label:'480p draft',quote:'12 HF'}}),pins:'<button type="button" class="lg-pin is-set" style="left:50%;top:26%"><span>1</span></button><button type="button" class="lg-pin" style="left:68%;top:62%"><span>2</span></button>'});
 page('part',{railProps,context,bar:render(B.default,{...barBase,step:stillStep,version:still,part:['realism']})});
 page('replaced',{railProps:{...railProps,onTools(){}},context:render(C.default,{...ctxBase,current:false}),bar:atClock(T0,()=>render(B.default,{...barBase,step:stillStep,version:{...still,number:1},current:false,currentNumber:2,takeBacks:[{version_id:clip.id,step_id:'s1:clip',label:'Shot 1 · Clip',from:T0,until:T0+30000}]})),banner:'<div class="lg-banner is-info" role="status"><span><b>Version 2 arrived.</b> Your ticks stay as they are until you switch.</span><button type="button" class="lg-btn lg-btn--sm"><span class="lg-btn-t"><span>Switch to v2</span></span></button></div>'});
 fs.writeFileSync(path.join(out,'map.html'),fs.readFileSync(path.join(out,'still.html'),'utf8').replace('<dialog class="lg-sheet','<dialog open class="lg-sheet'));
 const many=world(Array.from({length:40},(_,i)=>({id:'m'+(i+1),title:'Shot title '+(i+1)})));page('long',{railProps:{...railProps,view:R.railOf(many.snapshot()),selectedId:'script'},context,bar:render(B.default,{...barBase,step:stillStep,version:still})});
 fs.writeFileSync(path.join(out,'drawer.html'),'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+css+'<body style="margin:0;background:#07080a"><div class="line-app line-simple line-refined lg"><section class="line-drawer" style="margin-left:auto"><h2>Owner &amp; plan</h2><form>'+render(S.default,{saved:t.line.shots})+'</form><h2>Budget</h2>'+render(AccountMeter,{rows:accounts.meterFor(accounts.DEFAULT_ACCOUNTS,[{account_id:'main',credits:{amount_minor:219975,scale:2},plan:'Ultra',observed_at:iso(T0-600000),reported_by:'owner',source:'typed'}],T0)})+render(F.default,{blocked:false,send:async()=>null})+'</section></div>');
}
console.log('PASS: review screen. Rail from the gate with one column per shot, every look in words and whose move it is; a draft he approved and a step not reviewed here never read approved; the waiting count in the bar and the tab; a plain bar with a tag at intake and the earlier progress bar when the gate cannot be read; no pre-set tick and Approve off until both ticks for video and until the file loads; one tap for a still; approve-and-close wording and the notes it may name; take back for 30 seconds and next waiting; a replaced or withdrawn version cannot be approved; request changes as one request with its pins; session text drawn as text; no figure for an unreadable amount; the address round-trips step and version and refuses anything else; shot IDs kept and never matched by position; a missing reading never shown as zero; a pin at the end of a clip clamped to the stored length; an expired take-back never drawn again; Approve armed afresh after Send, a take-back and any save; Return in a shot row saves nothing; his ticks kept when a source file is recorded; an older snapshot never replacing a newer one; a recovered request for changes closing its composer; disabled controls dimmed; a draft-approved clip and the full cut above it said as the rail says them; the draft under an unapproved final offering its take-back; a held step and a version sent back with a pin said in plain words.');
