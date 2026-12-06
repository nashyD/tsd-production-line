// Release 20 on the review screen, rendered to strings from fixtures: the shot card and its bar, lessons, what stands beside a file, options, a take held
// back under his likeness gate, the spend guard's words and a question from a session. Pure and local: no server, no browser. Set TSDPL_SCREEN_OUT to a
// folder and the suite also writes what it rendered as plain HTML pages, with the real stylesheets linked, so each state can be looked at on a desk and a phone.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';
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
  const from=spec.startsWith('@/')?path.join(root,spec.slice(2)):path.resolve(path.dirname(file),spec),target=[from+'.tsx',from+'.ts',from].find(f=>fs.existsSync(f)&&fs.statSync(f).isFile());assert.ok(target,'Cannot resolve '+spec+' from '+file);
  return keyword+JSON.stringify(target.endsWith('.tsx')||spec.startsWith('@/')?tsxUrl(target):tsModuleUrl(target));});
 fs.writeFileSync(built,linked);return url;
}
const tsx=name=>import(tsxUrl(app(name))),source=name=>fs.readFileSync(app(name),'utf8');
const model=await lib('model.ts'),PS=await lib('pending-save.ts'),Rules=await lib('rules.ts');
const R=await tsx('stage-rail.tsx'),B=await tsx('decision-bar.tsx'),C=await tsx('candidate-context.tsx'),S=await tsx('sweep.tsx'),Chrome=await tsx('review-chrome.tsx');
const K=await tsx('shot-card.tsx'),X=await tsx('context-strip.tsx'),O=await tsx('options-strip.tsx'),H=await tsx('held-back.tsx'),A=await tsx('ask-card.tsx'),P=await tsx('production-line.tsx');
const render=(component,props)=>renderToStaticMarkup(jsx(component,props));
const words=html=>html.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
const sha=text=>createHash('sha256').update(String(text)).digest('hex'),T0=Date.parse('2026-10-08T18:00:00.000Z'),iso=ms=>new Date(ms).toISOString();
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';
const client=source('production-line.tsx'),css=fs.readFileSync(app('review.css'),'utf8');
const done=[],nothing=()=>{},send=async()=>true;
// Each part may add its own pages to look at.
let PAGES=()=>{};
const PID='sample-a',VIEWER='owner';

// A commercial built through the application's own rules, so every state on screen is one the application can really be in.
function world(shots=[{id:'s1',title:'Storefront, day'},{id:'s2',title:'Counter, two-shot'},{id:'s3',title:'Door close'}]){
 const line=model.seedLine(PID,'Sam Rivera');line.revision=12;line.plan_version=2;line.shots=shots;line.candidates={};const have={};let n=0,clock=T0-3600000;
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0');
 // beside: a version the Site placed beside the step. It has its row and its record and is never written to line.current.
 const put=(id,stored,beside=false)=>{const role=node(id).role,was=line.current[id],v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','_')+'_v'+(line.versions.filter(x=>x.node_id===id).length+1)+'.png',hash:sha('bytes '+(++n)),size:100,mime:media(role),duration_ms:media(role).startsWith('image')||role==='script'?null:4000,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=60000),created_by:VIEWER};
  line.versions.push(v);if(!beside)line.current[id]=v.id;else if(was)line.current[id]=was;have[v.asset_id]=true;line.candidates[v.id]=stored?{via:'relay',produced_by:'the Sample A session',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,bought_before_approval:false,withdrawn_at:null,...stored}:{via:'owner',tier:null,withdrawn_at:null};return v;};
 const decide=(v,decision='approved',scopes=node(v.node_id).scopes,note='')=>{if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});const d={id:'decision-'+(++n),version_id:v.id,hash:v.hash,decision,scopes,note,actor:VIEWER,created_at:iso(clock+=60000),watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}};line.decisions.push(d);return d;};
 const mark=id=>{(line.skips??=[]).push({id:'mark-'+id,node_id:id,reason:'Reviewed before this app',created_by:VIEWER,created_at:iso(clock+=60000),withdrawn_at:null});};
 const snapshot=(more={})=>({mode:'pilot',rollout:{project_id:line.project_id,stage:'review',updated_at:iso(T0-7200000)},line,server_time:iso(T0),steps:model.nodes(line).map(x=>{const skip=model.activeSkip(line,x.id);return {...x,...model.statusFor(line,x.id,have),...(skip?{skip:{id:skip.id,reason:skip.reason,created_by:skip.created_by,created_at:skip.created_at}}:{})};}),...more});
 return {line,have,node,put,decide,mark,snapshot,state:id=>model.statusFor(line,id,have),tick:()=>iso(clock+=60000)};
}
// The early steps are settled, so every shot's reference is open.
function opened(){const w=world();w.mark('scene');for(const id of ['script','voice','animatic'])w.decide(w.put(id));return w;}
const HF=(minor,scale=2)=>({amount_minor:minor,scale,unit:'HF'});
// One card as a session writes it, and the same card as the commercial's record names it.
const body=(more={})=>({produced_by:'the Sample A session',says:'You’re late.',does:'Sample A slides a plate across the counter without looking up.',framing:'Medium two-shot at the counter',camera:{side:'subject_left',words:'eye level, Sample A nearer the lens'},lens:'35 mm',hidden:[{what:'Dr. Reed’s left hand',why:'it holds the cup below the counter edge'}],then:'Dr. Reed sits and the cup is already poured.',people:['Dr. Reed','Sample A'],risks:['Two faces at once: likeness may drift on the farther one'],prompt:{model:'GPT Image 2.5',text:'Photograph, diner counter, morning light.\nTwo men, one behind the counter.\nRed awning through the window.'},stills:2,quote:HF(550),lessons:{followed:[{n:1,how:'camera is on the subject’s left as the lesson says'}],not_followed:[],na:[2]},revises:null,questions:[],gate_seen:null,...more});
const stored=b=>K.canonicalCard(b);
async function cardVersion(b,number,more={}){return {id:'10000000-0000-4000-8000-00000000000'+number,number,sha256:await K.cardHash(b),placed_at:iso(T0-600000+number*60000),by:'the Sample A session',stills:b.stills,quote:b.quote,people:b.people,...more};}
const LESSONS=[{id:'lesson-1',n:1,words:'Keep the camera on the subject’s left whenever Dr. Reed faces the counter. The pen-and-paper still had it on the wrong side.',rule:'Camera on the subject’s left when Dr. Reed faces the counter',scope:'all',family:'picture',from:{note_id:'note-1'},created_at:iso(T0-86400000),revised_at:null,retired_at:null},
 {id:'lesson-2',n:2,words:'No music under dialogue.',rule:null,scope:'all',family:'sound',from:{decision_id:'decision-x'},created_at:iso(T0-80000000),revised_at:null,retired_at:null},
 {id:'lesson-3',n:3,words:'The awning is red.',rule:null,scope:PID,family:'picture',from:null,created_at:iso(T0-70000000),revised_at:null,retired_at:null},
 {id:'lesson-4',n:4,words:'Retired long ago.',rule:null,scope:'all',family:'any',from:null,created_at:iso(T0-90000000),revised_at:null,retired_at:iso(T0-50000000)}];
const HOSTILE='<img src=x onerror=alert(1)> <script>alert(2)</script> &lt;b&gt; [x](javascript:alert(3))';


// 1. THE SHOT CARD. The commercial's record names each card by its number and hash; the text is read by its id and held to that hash before a word of it is drawn.
{const b1=body(),b2=body({camera:{side:'subject_right',words:'eye level'},hidden:[],risks:[],revises:{sha256:await K.cardHash(b1),changed:'Camera moved to the subject’s right, and the hand is in frame now.',addresses_note_ids:[]},lessons:{followed:[],not_followed:[{n:1,how:'the booth wall blocks the left side'}],na:[2]}});
 const v1=await cardVersion(b1,1),v2=await cardVersion(b2,2);
 // The canonical form is the JSON with every key in order, so the hash is the same whatever order a card's keys were written in, and a body handed over as text is hashed as it stands.
 assert.equal(K.canonicalCard({b:1,a:{d:[{z:1,y:2}],c:'x'}}),'{"a":{"c":"x","d":[{"y":2,"z":1}]},"b":1}');assert.equal(await K.cardHash(Object.fromEntries(Object.entries(b1).reverse())),v1.sha256);assert.equal(await K.cardHash(stored(b1)),v1.sha256);assert.equal(v1.sha256,sha(stored(b1)),'The hash is the SHA-256 of the canonical bytes');
 assert.equal(await K.cardHash({says:'café — “late” 🙂'}),sha('{"says":"café — “late” 🙂"}'),'Text of more than one byte a character is hashed as UTF-8');
 // HIS RULES, read from the record. A member that is present is on; a commercial that never had a rule reads as none, and so does a rules key that is no object.
 assert.deepEqual(K.readRules({}),K.NO_RULES);assert.deepEqual(K.readRules({rules:'on'}),K.NO_RULES);assert.deepEqual(K.readRules(null),K.NO_RULES);
 const stamp={set_at:iso(T0),set_by:VIEWER},savedRules={cards:{exempt:['s1'],...stamp},likeness:{min_hundredths:800,tries:2,...stamp},stills:{max:2,...stamp},guard:{...stamp}},rules=K.readRules({rules:savedRules});
 // A card rule on record reads as none since 2026-11-04, when the shot card step left the line.
 assert.deepEqual(rules,{cards:null,lessons:null,likeness:{min:800,tries:2,since:iso(T0)},stills:{max:2},guard:{since:iso(T0)}});
 assert.equal(K.readRules({rules:{likeness:{min_hundredths:770,tries:2,...stamp}}}).likeness.min,770);
 // A malformed saved rule is rejected whole by the canonical reader. The screen invents neither defaults nor a partial exemption list.
 for(const bad of [{cards:{exempt:['s1',7],...stamp}},{cards:{exempt:['s1','s1'],...stamp}},{cards:{exempt:['s1'.repeat(60)],...stamp}},{likeness:{min_hundredths:770}},{likeness:{min_hundredths:'8.0',tries:2,...stamp}},{stills:{max:2,set_at:iso(T0)}},{guard:{set_at:iso(T0)}}]){
  const line={rules:{...savedRules,...bad}};assert.equal(Rules.readRules(line).unread,true);assert.deepEqual(K.readRules(line),K.NO_RULES);
 }
 for(const id of ['s1','s2',null])assert.equal(K.cardCovers(rules,id),false,'The card rule covers no shot');assert.equal(K.cardCovers(K.NO_RULES,'s2'),false);
 // THE RECORD OF A SHOT'S CARDS, and how the current card stands: waiting, sent back, approved, and waiting again once he takes an approval back.
 const entry=(decisions=[])=>({s2:{versions:[v1,v2],decisions}}),D=(card,decision,more={})=>({id:'d-'+decision+'-'+card.number+(more.n||''),card_id:card.id,sha256:card.sha256,decision,actor:VIEWER,created_at:iso(T0-120000),...more});
 const state=decisions=>K.cardStateOf(K.readCards({cards:entry(decisions)}).s2);
 // One entry as the record holds it, read the way the page reads it.
 const stateOf=raw=>K.cardStateOf(K.readCards({cards:{s2:raw}}).s2);
 assert.equal(K.cardStateOf(undefined).state,'none');assert.deepEqual(K.readCards({}),{});assert.deepEqual(K.readCards({cards:{s2:{versions:[{id:'x',number:1,sha256:'nope'}],decisions:[]}}}),{},'A card with no readable hash is no card');
 assert.equal(state([]).state,'waiting');assert.equal(state([]).current.number,2,'The newest card is the current one');assert.equal(state([]).stills,2);assert.equal(state([]).current.quote,'5.50 HF');
 assert.equal(state([D(v1,'approved')]).state,'waiting','An approval of the card before says nothing of this one');
 const sent=state([D(v1,'changes_requested',{lines:[{row:'camera',text:'Wrong side. He faces the counter from his left.'},{text:'Tighter.'}]}),D(v2,'changes_requested',{lines:[{row:'hidden',text:HOSTILE}]})]);
 assert.equal(sent.state,'changes_requested');assert.deepEqual(sent.lines,[{row:'hidden',text:HOSTILE,at:0}]);assert.deepEqual(sent.before.lines,[{row:'camera',text:'Wrong side. He faces the counter from his left.',at:0},{row:'',text:'Tighter.',at:1}]);assert.equal(sent.before.decision_id,'d-changes_requested-1');
 const ok=state([D(v2,'approved',{stills:1})]);assert.equal(ok.state,'approved');assert.equal(ok.stills,1,'What his approval opened');assert.equal(ok.approved_at,iso(T0-120000));assert.equal(ok.by,VIEWER);
 assert.equal(state([D(v2,'approved'),D(v2,'withdrawn',{n:'w'})]).state,'waiting','A take-back leaves the card waiting on him again');assert.equal(state([D(v2,'approved'),{...D(v2,'approved',{n:'x'}),sha256:sha('another')}]).state,'approved','A decision that names another hash is not this card’s');
 // What each Reference step says of its card, and the card the page draws: since 2026-11-04 nothing and none. A card waiting, one he sent back, one he approved
 // and a shot the old rule covered all read as their step does, and no card is drawn for him.
 {const line={shots:[{id:'s1'},{id:'s2'},{id:'s3'}],current:{'s1:reference':'v'},rules:{cards:{exempt:['s1'],...stamp}},cards:{s2:{versions:[v1],decisions:[]}}};
  for(const one of [line,{...line,rules:undefined},{...line,cards:{s2:{versions:[v1],decisions:[D(v1,'changes_requested',{lines:[{text:'x'}]})]}}},{...line,cards:{s2:{versions:[v1],decisions:[D(v1,'approved')]}}}]){
   assert.deepEqual(K.cardWordsFor(one,one.shots),{});for(const shot of one.shots)assert.equal(K.shownCard(K.readCards(one)[shot.id]),null);}}
 // READ BY ITS ID, CHECKED BEFORE IT IS DRAWN. The page asks for one card and draws it only when what comes back is that card: its id, the hash on record, and bytes that hash to it.
 const reply=(more={},okay=true)=>async url=>{asked.push(url);return {ok:okay,json:async()=>({card_id:v1.id,shot_id:'s2',number:1,sha256:v1.sha256,body:b1,...more})};},asked=[];
 {const read=await K.fetchCard('/api/production-line?project_id='+PID,{id:v1.id,sha256:v1.sha256},reply());assert.equal(read.status,'ready');assert.equal(read.body.does,b1.does);assert.deepEqual(asked,['/api/production-line?project_id='+PID+'&card_id='+v1.id]);
  // A card never changes once stored, so one that was read and checked is not asked for again.
  await K.fetchCard('/api/production-line?project_id='+PID,{id:v1.id,sha256:v1.sha256},reply());assert.equal(asked.length,1);}
 for(const [what,more,want] of [['a body that was changed',{body:{...b2,does:'Something else entirely.'}},'unchecked'],['a hash that is another card’s',{sha256:sha('x')},'unchecked'],['another card’s id',{card_id:'other'},'missing'],['no body',{body:null},'missing']]){
  const c={id:v2.id,sha256:v2.sha256},read=await K.fetchCard('/x?a=1',c,reply({card_id:v2.id,sha256:v2.sha256,body:b2,...more}));assert.equal(read.status,want,what);assert.equal(read.body,null,what+': nothing of it is handed on');}
 assert.equal((await K.fetchCard('/x?a=1',{id:v2.id,sha256:v2.sha256},reply({},false))).status,'missing');assert.equal((await K.fetchCard('/x?a=1',{id:v2.id,sha256:v2.sha256},async()=>{throw new Error('offline');})).status,'missing');
 // The same card handed over as its canonical text is taken as well.
 assert.equal((await K.fetchCard('/x?a=1',{id:v2.id,sha256:v2.sha256},reply({card_id:v2.id,sha256:v2.sha256,body:stored(b2)}))).status,'ready');
 assert.match(source('shot-card.tsx'),/if\(out\.sha256!==card\.sha256\|\|await cardHash\(out\.body\)!==card\.sha256\)return \{status:'unchecked',body:null\};/);
 // THE BODY, field by field. Every text is one line of plain words; the prompt alone keeps its line breaks; a camera side outside the fixed list is said as not stated.
 const read1=K.readCardBody(b1);assert.equal(read1.camera.side,'subject_left');assert.equal(read1.prompt.text,b1.prompt.text);assert.equal(read1.quote,'5.50 HF');assert.equal(read1.stills,2);
 assert.equal(K.readCardBody({...b1,camera:{side:'<b>front</b>',words:''}}).camera.side,'');assert.equal(K.readCardBody({...b1,does:''}),null);assert.equal(K.readCardBody('card'),null);assert.equal(K.readCardBody({...b1,quote:{amount_minor:-1,scale:2,unit:'HF'}}).quote,null,'A quote that cannot be read is no figure');
 assert.equal(K.readCardBody({...b1,says:'one‮two\u0000three\nfour'}).says,'one two three four');assert.equal(K.readCardBody({...b1,prompt:{model:'m',text:'a\r\nb‮\rc'}}).prompt.text,'a\nb \nc');
 // EVERY ROW IS PLAIN TEXT. A session's words are characters, whatever they hold.
 const hostile=K.readCardBody(body({says:HOSTILE,does:HOSTILE,framing:HOSTILE,camera:{side:'front',words:HOSTILE},lens:HOSTILE,hidden:[{what:HOSTILE,why:HOSTILE}],then:HOSTILE,people:[HOSTILE.slice(0,60)],risks:[HOSTILE],prompt:{model:HOSTILE,text:HOSTILE+'\n'+HOSTILE},questions:[HOSTILE],revises:{sha256:v1.sha256,changed:HOSTILE},produced_by:HOSTILE.slice(0,60)}));
 const waiting=state([D(v1,'changes_requested',{lines:[{row:'camera',text:HOSTILE}]})]),sheet=(props={})=>render(K.ShotCard,{shot:'Shot 2 · Reference',state:waiting,read:{status:'ready',body:K.readCardBody(b2)},before:K.readCardBody(b1),...props});
 {const html=sheet({read:{status:'ready',body:hostile}});assert.doesNotMatch(html,/<img src=x|<script|<b>\[|onerror=alert\(1\)>/);assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt; &lt;script&gt;alert(2)&lt;/script&gt; &amp;lt;b&amp;gt; [x](javascript:alert(3))'),'Markup in a card is drawn as its characters');
  assert.equal((html.match(/&lt;script&gt;/g)||[]).length>=12,true,'Every row, the prompt, the questions and both lines at the top');assert.doesNotMatch(html,/<a /);}
 // The rows, in their fixed order, and the prompt folded under them.
 {const html=sheet(),said=words(html);
  assert.deepEqual([...html.slice(html.indexOf('class="lg-rv-cardrows"')).matchAll(/class="lg-rv-cardk">([A-Z]+)/g)].map(m=>m[1]),['SAYS','DOES','CAMERA','HIDDEN','THEN','WHO','RISKS','LESSONS']);
  assert.match(said,/^Shot card v2 free · as the Sample A session wrote it You sent card v1 back with CAMERA · /);assert.match(said,/What changed, as the session says Camera moved to the subject’s right, and the hand is in frame now\./);
  assert.match(said,/CAMERA changed From the subject’s right · eye level · Medium two-shot at the counter · 35 mm/,'The side is a fixed word, then the framing and the lens');assert.match(said,/HIDDEN changed Nothing is hidden, the session says\./);assert.match(said,/RISKS changed None named\./);
  // A row that did not change carries no mark.
  assert.deepEqual(K.changedRows(K.readCardBody(b2),K.readCardBody(b1)),['camera','hidden','risks','lessons']);assert.deepEqual(K.changedRows(K.readCardBody(b2),null),[]);assert.equal((html.match(/<span class="lg-tag is-care">changed<\/span>/g)||[]).length,4);assert.doesNotMatch(html,/SAYS<span class="lg-tag/);
  assert.equal(b1.prompt.text.length,105);assert.ok(html.includes('<details class="lg-rv-prompt"><summary>The prompt that will be sent · 105 characters · GPT Image 2.5</summary><p class="lg-rv-prompttext">Photograph, diner counter, morning light.\nTwo men, one behind the counter.\nRed awning through the window.</p></details>'),'The prompt is folded, and its line breaks are kept');assert.equal(K.promptWords({model:'',text:'x'}),'The prompt that will be sent · 1 character');
  assert.match(css,/\.lg-rv-prompttext\{[^}]*white-space:pre-wrap/);assert.doesNotMatch(html,/<details class="lg-rv-prompt" open/);
  // The one tinted row is what is hidden, and only when something is.
  assert.doesNotMatch(html,/is-tint/);assert.match(sheet({read:{status:'ready',body:K.readCardBody(b1)},before:null}),/<div class="lg-rv-cardrow is-tint" role="group" aria-label="HIDDEN">.*?<b>Dr\. Reed’s left hand<\/b> · it holds the cup below the counter edge/);
  // WHO: the names, with the commercial's real photos small beside them. A card with nobody real in frame says so and shows no photo.
  const who=sheet({photos:[{id:'p1',url:'/api/production-line?project_id=x&source_id=p1',name:'portrait.jpg'}]});assert.match(who,/Sample A<\/span><span class="lg-rv-cardfaces"><span class="lg-thumb"><img src="\/api\/production-line\?project_id=x&amp;source_id=p1" alt="Real photo: portrait\.jpg" loading="lazy"\/>/);
  assert.match(words(sheet({read:{status:'ready',body:K.readCardBody({...b2,people:[],says:''})},photos:[{id:'p1',url:'/x',name:'n'}]})),/SAYS changed Nothing is said in this shot\..*WHO changed Nobody real is in frame, the session says\./);assert.doesNotMatch(sheet({read:{status:'ready',body:K.readCardBody({...b2,people:[]})},photos:[{id:'p1',url:'/x',name:'n'}]}),/<img/);}
 // While he writes a request for changes each row is a button that names itself; at rest no row is one.
 {const at=sheet({picking:true,picked:'camera',onRow(){}});assert.equal((at.match(/<button type="button" class="lg-rv-cardrow[^"]* is-pick/g)||[]).length,8);assert.match(at,/class="lg-rv-cardrow is-changed is-pick is-picked" aria-pressed="true" aria-label="CAMERA\. Name this row in your request"/);assert.doesNotMatch(sheet(),/<button/);}
 // A card that is on its way, that could not be read, or that is another card than the record names: none of it is drawn, and it says which.
 assert.equal(words(sheet({read:{status:'loading',body:null}})),'Reading card v2…');assert.equal(words(sheet({read:{status:'missing',body:null},onAgain(){}})),'Card v2 could not be read. Nothing was decided. Read it again');
 assert.equal(words(sheet({read:{status:'unchecked',body:null}})),'This card does not match the hash on record, so none of it is shown. Nothing was decided.');assert.doesNotMatch(sheet({read:{status:'unchecked',body:K.readCardBody(b2)}}),/lg-rv-cardrows/);
 // THE BAR OF A CARD.
 const barBase={shot:'Shot 2 · Reference',state:state([]),ready:true,ceiling:2,stills:2,onStills:nothing,composer:K.EMPTY_CARD_COMPOSER,onComposer:nothing,lessonsOn:true,busy:false,held:false,offline:false,viewer:VIEWER,takeBack:null,next:{title:'Next card',label:'Shot 3 · Reference'},onApprove:nothing,onRequest:nothing,onNext:nothing},bar=(more={})=>render(K.CardBar,{...barBase,...more});
 const primary=html=>{const m=/<button type="button" class="lg-btn lg-btn--primary"([^>]*)>(.*?)<\/button>/.exec(html);assert.ok(m,'No primary button');return {disabled:/aria-disabled="true"/.test(m[1]),armed:/data-armed="([a-z]+)"/.exec(m[1])?.[1],text:words(m[2])};};
 {const html=bar();assert.equal(words(html),'Free. Approving opens 2 stills · 5.50 HF 2 Request changes tap the row that is wrong Approve card');
  // APPROVE IS DEAD FOR 800 MS after the card is drawn: the first paint carries the unarmed mark, which takes no tap, and the timer starts again whenever the bar becomes the one he decides on.
  assert.deepEqual(primary(html),{disabled:false,armed:'false',text:'Approve card'});assert.match(fs.readFileSync(app('glass.css'),'utf8'),/\.lg-btn--primary\[data-armed="false"\]\{pointer-events:none\}/);
  assert.match(source('shot-card.tsx'),/useEffect\(\(\)=>\{if\(!deciding\)return;const timer=setTimeout\(\(\)=>setArmedFor\(cardId\),800\);return\(\)=>\{clearTimeout\(timer\);setArmedFor\(''\);\};\},\[cardId,deciding\]\);/);
  assert.match(source('shot-card.tsx'),/deciding=!!cardId&&p\.ready&&!c\.open&&p\.state\.state!=='approved'&&!p\.busy/,'The wait starts only once the card has been read and checked');assert.match(source('shot-card.tsx'),/onClick=\{\(\)=>\{if\(live\)p\.onApprove\(\);\}\}/);
  // The stepper lowers the number and never raises it past what the card asks for or his own rule allows.
  assert.match(html,/<div class="lg-rv-stepper" role="group" aria-label="How many stills to open"><button type="button" class="lg-ibtn lg-ibtn--ring" aria-label="One still fewer">.*?<span role="status" aria-label="2 stills">2<\/span><button type="button" class="lg-ibtn lg-ibtn--ring" disabled="" aria-label="One still more">/);}
 assert.doesNotMatch(bar({state:stateOf({versions:[{...v2,stills:1}],decisions:[]}),ceiling:1,stills:1}),/lg-rv-stepper/,'A card that asks for one still has no stepper');
 // The quote is the session's own, for every still together, so it is never divided: with a lower number the bar says what the card quotes and for how many.
 assert.equal(K.opensWords({stills:2,quote:'5.50 HF'},2),'2 stills · 5.50 HF');assert.equal(K.opensWords({stills:2,quote:'5.50 HF'},1),'1 still · the card quotes 5.50 HF for 2');assert.equal(K.opensWords({stills:3,quote:null},3),'3 stills · no quote from the session','Nothing unknown is shown as a figure');
 assert.equal(K.stillsCeiling({stills:3},rules),2,'Never more than his own rule allows at once');assert.equal(K.stillsCeiling({stills:3},K.NO_RULES),1);assert.equal(K.stillsCeiling({stills:1},rules),1);
 assert.match(words(bar({state:stateOf({versions:[{...v2,stills:3}],decisions:[]}),ceiling:2,stills:2})),/^Free\. Approving opens 2 stills · the card quotes 5\.50 HF for 3 the card asks for 3, your rule allows 2 at once/);
 // What holds Approve, in the few words under it.
 assert.equal(primary(bar({ready:false})).text,'Approve card reading the card');assert.equal(primary(bar({ready:false})).disabled,true);assert.equal(primary(bar({offline:true})).text,'Approve card offline');assert.equal(primary(bar({held:true})).text,'Approve card check your last save first');
 // The requests. A lower number is sent only when he chose one, and a line names its row only when he tapped one.
 assert.deepEqual(K.decideCardRequest('s2',v2,'approved'),{action:'decide_card',shot_id:'s2',card_id:v2.id,sha256:v2.sha256,decision:'approved'});assert.deepEqual(K.decideCardRequest('s2',v2,'approved',{stills:1}).stills,1);
 assert.deepEqual(K.decideCardRequest('s2',v2,'changes_requested',{lines:[{row:'camera',text:'Wrong side',lesson:true},{row:'',text:'Tighter',lesson:false}]}),{action:'decide_card',shot_id:'s2',card_id:v2.id,sha256:v2.sha256,decision:'changes_requested',lines:[{row:'camera',text:'Wrong side'},{text:'Tighter'}]});
 assert.deepEqual(K.decideCardRequest('s2',v2,'withdrawn',{stills:2,lines:[{row:'x',text:'y'}]}),{action:'decide_card',shot_id:'s2',card_id:v2.id,sha256:v2.sha256,decision:'withdrawn'});
 // AFTER HIS APPROVAL: who and when, what the session may then buy, the take-back for half a minute, and the next card.
 {const approved=state([D(v2,'approved')]),real=Date.now;Date.now=()=>T0;try{
   const html=bar({state:approved,takeBack:{from:T0-4000,until:T0+26000,onTakeBack:nothing}});assert.match(words(html),/^Card approved · you · \d{1,2}:\d\d [AP]M After 30 s the session may buy 2 stills · 5\.50 HF Take back 26 s left Next card Shot 3 · Reference$/);
   assert.match(html,/aria-label="Take back your approval of this card\. 26 seconds left"/);assert.doesNotMatch(html,/Approve card/);
   assert.match(words(bar({state:approved})),/^Card approved · you · [^ ]+ [AP]M The session may buy 2 stills · 5\.50 HF Request changes Next card/,'Once the half minute is over the bar offers a request for changes, as a file’s does');
   assert.match(words(bar({state:state([D(v2,'approved',{stills:1})])})),/The session may buy 1 still · the card quotes 5\.50 HF for 2/);assert.match(words(bar({state:stateOf({versions:[v2],decisions:[{...D(v2,'approved'),actor:'someone-else'}]})})),/^Card approved · on record/);}finally{Date.now=real;}}
 // SENT BACK: the bar says what he did, and the card can still be decided.
 assert.match(words(bar({state:sent})),/^You sent card v2 back Free\. Approving opens 2 stills · 5\.50 HF/);
 // THE REQUEST FOR CHANGES. Tap the row that is wrong, type one line, Send. Six lines at most, and each may be kept as a lesson.
 {let c=K.pickRow({...K.EMPTY_CARD_COMPOSER,open:true},'camera');assert.equal(c.row,'camera');c={...c,text:' Wrong side. '};assert.deepEqual(K.cardLines(c),[{row:'camera',text:'Wrong side.',lesson:false}]);
  c=K.pickRow({...c,lesson:true},'hidden');assert.deepEqual(c.lines,[{row:'camera',text:'Wrong side.',lesson:true}],'A line already typed for another row is kept as its own first');assert.equal(c.row,'hidden');assert.equal(c.text,'');assert.equal(c.lesson,false);
  c=K.keepLine({...c,text:'His hand should show'});assert.equal(c.lines.length,2);assert.equal(K.cardLines(K.EMPTY_CARD_COMPOSER),null);assert.equal(K.cardLines({...K.EMPTY_CARD_COMPOSER,text:'   '}),null);assert.equal(K.dropLine(c,0).lines.length,1);
  let full={...K.EMPTY_CARD_COMPOSER,open:true};for(let i=0;i<8;i++)full=K.keepLine({...full,text:'line '+i});assert.equal(full.lines.length,6);assert.equal(K.cardLines({...full,text:'a seventh'}).length,6);assert.equal(K.cardLines({...K.EMPTY_CARD_COMPOSER,text:'x'.repeat(500)})[0].text.length,400);
  const html=bar({composer:{...c,row:'risks',text:'Name the second face',lesson:true}}),said=words(html);
  // words() includes both responsive labels; CSS displays only one for each viewport.
  assert.match(html,/<span class="lg-only-desk">and keep <\/span><span class="lg-only-phone">\+ <\/span>2 lessons/);
  assert.equal(said,'1 CAMERA · Wrong side. Lesson 2 HIDDEN · His hand should show Lesson Kept as a lesson for every commercial This commercial only Lesson Cancel RISKS One line about what should change on this card Send 3 changes and keep + 2 lessons');
  assert.match(html,/<button type="button" class="lg-chip lg-rv-lessontoggle is-on" aria-pressed="true" title="Keep this line as a standing lesson">Lesson<\/button>/);assert.equal((html.match(/lg-rv-lessontoggle is-on/g)||[]).length,2);
  assert.match(words(bar({composer:{...c,scope:'this'}})),/Kept as a lesson for this commercial only Every commercial/);assert.match(words(bar({composer:{...K.EMPTY_CARD_COMPOSER,open:true}})),/^Tap the row that is wrong, then type one line\. Lesson Cancel One line about what should change on this card Send$/);
  // A Site from before lessons offers no toggle.
  assert.doesNotMatch(bar({composer:c,lessonsOn:false}),/lg-rv-lessontoggle|keep \d lesson/);}
 // The card beside a still and beside a clip: what was agreed in four rows, and the way to the whole card.
 {const beside=render(K.CardBeside,{state:state([D(v2,'approved')]),read:{status:'ready',body:K.readCardBody(b1)},viewer:VIEWER,onOpen(){}});
  assert.equal(words(beside),'Shot card v2 · you approved it SAYS You’re late. DOES Sample A slides a plate across the counter without looking up. CAMERA From the subject’s left · Medium two-shot at the counter · 35 mm HIDDEN Dr. Reed’s left hand · it holds the cup below the counter edge Open card');
  assert.equal(K.cardStandsWords(state([]),VIEWER),'Shot card v2 · waiting on you');assert.equal(K.cardStandsWords(sent,VIEWER),'Shot card v2 · you sent it back');assert.equal(K.cardStandsWords(K.cardStateOf(undefined)),'');
  assert.match(words(render(K.CardBeside,{state:state([]),read:{status:'unchecked',body:null}})),/The card does not match the hash on record, so it is not shown\./);}
 // The switch above the frame, where a Reference step holds both a card and a still.
 assert.match(render(K.FaceSwitch,{card:'Card v3 · waiting',file:'Still v1',face:'card',onFace(){}}),/^<div class="lg-rv-faces" role="tablist" aria-label="Card or still"><button type="button" role="tab" class="lg-rv-face is-current" aria-selected="true">Card v3 · waiting<\/button><button type="button" role="tab" class="lg-rv-face" aria-selected="false">Still v1<\/button><\/div>$/);
 // THE PAGE. The card stands on the Reference step: it opens on the card while that waits on him or while the step holds no still, and approving it approves no step.
 assert.match(client,/face:'card'\|'file'=!cardHere\?'file':faceState\.key===faceKey\?faceState\.face:cardHere\.state==='waiting'\|\|!version\?'card':'file'/);assert.match(client,/cardHere=step\?\.role==='reference'&&shotCard\?\.current\?shotCard:null/);
 assert.match(client,/const cardRead=useCard\(endpoint,shotCard\?\.current\),cardBefore=useCard\(endpoint,onCard\?cardHere\?\.before\?\.version:null\);/);
 assert.match(client,/await send\(decideCardRequest\(shot,card,'approved',\{stills:n!==card\.stills\?n:null\}\),'Card approved\. No step was approved\./);assert.match(client,/if\(!card\|\|!step\?\.shot_id\|\|cardRead\.status!=='ready'\)return;/,'A card that was not read and checked is never approved');
 assert.match(client,/out=await send\(taken\.card\?decideCardRequest\(taken\.card\.shot_id,\{id:taken\.version_id,sha256:taken\.card\.sha256\},'withdrawn'\):\{action:'withdraw_approval',version_id:taken\.version_id\},said\);/);
 assert.match(client,/\{cardHere\?\.current&&version&&<div className="lg-rv-above"><FaceSwitch /);
 // SEVERAL CARDS ARE GONE THROUGH LIKE STILLS: the existing sweep, with its own noun.
 assert.deepEqual(S.startCardSweep(['s1:reference','s2:reference','s3:reference'],'s2:reference'),{kind:'card',ids:['s1:reference','s2:reference','s3:reference']});assert.equal(S.startCardSweep(['s2:reference'],'s2:reference'),null,'One waiting card is no sweep');assert.equal(S.startCardSweep(['a','b'],'c'),null);
 assert.equal(S.sweepOffer('card',6),'Go through all 6 cards');assert.equal(S.sweepOffer('card',2),'Go through both cards');assert.equal(S.sweepNoun('card'),'card');
 {const w=opened(),view=R.railOf(w.snapshot()),strip=render(S.SweepStrip,{sweep:{kind:'card',ids:['s1:reference','s2:reference']},at:'s1:reference',cells:view.rail.cells,waiting:['s2:reference'],name:id=>id,onGo(){},onLeave(){}});
  assert.match(words(strip),/^Card 1 of 2 1 left to decide Done$/);assert.match(strip,/aria-label="Cards, one after another"/);assert.match(strip,/aria-label="Card 2, s2:reference: Card waiting on you"/);assert.match(strip,/aria-label="Card 1, s1:reference: Card decided"/);assert.match(strip,/aria-label="Leave the cards"/);
  // A step that is his move for its card alone holds no still to go through.
  assert.deepEqual(S.sweepRuns(view.rail,['s1:reference']),{still:[],clip:[]});}
 // THE BAR ACROSS THE TOP. A card that waits on him is what its cell says, also while the step beneath is locked, and it is counted with what waits.
 {const w=world(),view=R.railOf(w.snapshot()),props={view,selectedId:'script',commercial:'Sample A',mapOpen:false,onMap(){},onSelect(){}};
  assert.equal(view.rail.cells.find(c=>c.id==='s2:reference').look,'locked');const plain=render(R.default,props),carded=render(R.default,{...props,cards:{'s2:reference':'waiting','s3:reference':'to_come','s1:reference':'sent_back'}});
  assert.match(plain,/aria-label="Shot 2 reference: Locked"/);assert.match(carded,/aria-label="Shot 2 reference: Card waiting on you"/);assert.match(carded,/aria-label="Shot 3 reference: With the session · card to come"/);assert.match(carded,/aria-label="Shot 1 reference: Card sent back"/);
  assert.match(carded,/<button type="button" class="lg-waitpill"[^>]*>1 waiting<\/button>/);assert.match(plain,/<button type="button" class="lg-waitpill is-zero" disabled=""/);
  // Take 3s may name the card on the cell themselves; the page's own reading stands in where they left the cell bare, and the two agree.
  assert.equal(R.cardOn({id:'x',card:'waiting'},{}),'waiting');assert.equal(R.cardOn({id:'x'},{x:'to_come'}),'to_come');assert.equal(R.cardOn({id:'x',card:'nonsense'},{}),null);assert.equal(R.cardOn(null,{}),null);
  // Open questions from sessions are counted with what waits.
  assert.match(render(R.default,{...props,cards:{'s2:reference':'waiting'},asks:2}),/<button type="button" class="lg-waitpill"[^>]*>3 waiting<\/button>/);}
 done.push('a shot card is read by its id and drawn only when it is the card the record names, by its id and its hash; every row is plain text with hostile session text, in a fixed order with the prompt folded and its line breaks kept; a revised card marks the rows that changed and puts his own send-back words and the session’s one line at the top; Approve card is dead for 800 ms after the card is drawn; the bar says what approving opens in the session’s own quote, undivided, with a stepper that only lowers; after his approval who, when, what the session may buy, the take-back and the next card; a request for changes names the row he tapped, carries at most six lines and may keep each as a lesson; several cards are gone through with the existing sweep; a waiting card is his move on the bar, also on a locked step');
 PAGES=(next=>(out,x)=>{next(out,x);const w=opened(),snap=w.snapshot(),view=R.railOf(snap),names={'s1:reference':'Shot 1 · Reference','s2:reference':'Shot 2 · Reference','s3:reference':'Shot 3 · Reference'},name=id=>names[id]||id,cards={'s1:reference':'waiting','s2:reference':'waiting','s3:reference':'to_come'};
  const rail=render(R.default,{view,selectedId:'s2:reference',commercial:'Sample A',mapOpen:false,onMap(){},onSelect(){},cards,asks:0,bar:R.barOf(snap),figures:R.figuresOf(snap),fileUrl:()=>''});
  const answers=K.readAnswers(b1.lessons),lessons=X.readLessons(LESSONS),checks=X.lessonChecks(lessons,PID,'card',answers,null,v1.placed_at),ctx=more=>render(C.default,{title:'Shot 2 · Reference',sub:'Counter, two-shot',version:null,current:true,record:null,now:T0,tag:'Card v1',placedLine:'Sent by the Sample A session · 9 min ago · free',...more});
  const lessonRow=jsx(X.LessonsSaid,{checks,bare:true}),strip=render(S.SweepStrip,{sweep:{kind:'card',ids:['s1:reference','s2:reference']},at:'s2:reference',cells:view.rail.cells,waiting:['s1:reference','s2:reference'],name,onGo(){},onLeave(){}});
  const first=stateOf({versions:[v1],decisions:[]}),sheet1=render(K.ShotCard,{shot:'Shot 2 · Reference',state:first,read:{status:'ready',body:K.readCardBody(b1)},photos:x.photos,lessons:lessonRow});
  x.page('card-waiting',{read:true,rail,stage:strip+'<div class="lg-fit"><div class="lg-rv-readbox">'+sheet1+'</div></div>',context:ctx({lead:jsx('button',{type:'button',className:'lg-btn lg-btn--sm lg-rv-offer',children:'Go through both cards'})}),bar:bar({state:first,next:{title:'Next card',label:'Shot 1 · Reference'}})});
  const composing={...K.EMPTY_CARD_COMPOSER,open:true,lines:[{row:'camera',text:'Wrong side. He faces the counter from his left.',lesson:true}],row:'hidden',text:'His hand should be in frame',lesson:false};
  x.page('card-compose',{read:true,rail,stage:'<div class="lg-fit"><div class="lg-rv-readbox">'+render(K.ShotCard,{shot:'Shot 2 · Reference',state:first,read:{status:'ready',body:K.readCardBody(b1)},photos:x.photos,lessons:lessonRow,picking:true,picked:'hidden',onRow(){}})+'</div></div>',context:ctx(),bar:bar({state:first,composer:composing})});
  const revised=state([D(v1,'changes_requested',{lines:[{row:'camera',text:'Wrong side. He faces the counter from his left.'},{row:'hidden',text:'His hand should be in frame'}]})]),checks2=X.lessonChecks(lessons,PID,'card',K.readAnswers(b2.lessons),null,v2.placed_at);
  x.page('card-revised',{read:true,rail,stage:'<div class="lg-fit"><div class="lg-rv-readbox">'+render(K.ShotCard,{shot:'Shot 2 · Reference',state:revised,read:{status:'ready',body:K.readCardBody(b2)},before:K.readCardBody(b1),photos:x.photos,lessons:jsx(X.LessonsSaid,{checks:checks2,bare:true}),lineExtra:(id,i)=>jsx(X.LessonControl,{from:{card_decision_id:id,line:i},lessons:i?lessons:[...lessons,{id:'lesson-9',n:5,words:'Wrong side. He faces the counter from his left.',rule:'',scope:'all',family:'picture',from:{card_decision_id:id,line:0},created_at:iso(T0),retired:false}],blocked:false,send})})+'</div></div>',context:ctx({tag:'Card v2'}),bar:bar({state:revised})});
  const real=Date.now;Date.now=()=>T0;try{x.page('card-approved',{read:true,rail,stage:'<div class="lg-rv-above">'+render(K.FaceSwitch,{card:'Card v2',file:'Still v1',face:'card',onFace(){}})+'</div><div class="lg-fit"><div class="lg-rv-readbox">'+render(K.ShotCard,{shot:'Shot 2 · Reference',state:state([D(v2,'approved')]),read:{status:'ready',body:K.readCardBody(b2)},before:K.readCardBody(b1),photos:x.photos,lessons:jsx(X.LessonsSaid,{checks:checks2,bare:true})})+'</div></div>',context:ctx({tag:'Card v2'}),bar:bar({state:state([D(v2,'approved')]),takeBack:{from:T0-4000,until:T0+26000,onTakeBack:nothing}})});}finally{Date.now=real;}
  x.page('card-unchecked',{read:true,rail,stage:'<div class="lg-fit"><div class="lg-rv-readbox">'+render(K.ShotCard,{shot:'Shot 2 · Reference',state:first,read:{status:'unchecked',body:null},onAgain(){}})+'</div></div>',context:ctx(),bar:bar({state:first,ready:false})});
 })(PAGES);}

// Pages to look at, written only when asked for.
if(process.env.TSDPL_SCREEN_OUT){
 const out=path.resolve(process.env.TSDPL_SCREEN_OUT);fs.mkdirSync(out,{recursive:true});
 const links=['app/globals.css','app/production-line/review.css','app/production-line/glass.css','app/production-line/rail.css','app/production-line/account-meter.css'].map(f=>'<link rel="stylesheet" href="file://'+path.join(root,f)+'">').join('');
 const picture=(sky,wall,sign)=>'<svg xmlns="http://www.w3.org/2000/svg" class="lg-media" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><rect width="1600" height="900" fill="'+sky+'"/><rect x="160" y="170" width="1040" height="560" fill="'+wall+'"/><rect x="380" y="250" width="600" height="110" rx="8" fill="'+sign+'"/><rect x="560" y="430" width="240" height="300" fill="#3b2a20"/></svg>',art=picture('#bcdaf6','#f7f1e4','#b3261e');
 const face=(skin,shirt)=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#2a3138"/><circle cx="100" cy="82" r="44" fill="'+skin+'"/><rect x="40" y="136" width="120" height="80" rx="30" fill="'+shirt+'"/></svg>');
 const photos=[{id:'p1',name:'dr-reed-portrait.jpg',url:face('#d9a47a','#ffffff'),kind:'original_photo'},{id:'p2',name:'dr-reed-side.jpg',url:face('#c98f66','#dfe6ee'),kind:'original_photo'},{id:'p3',name:'sampleA-counter.jpg',url:face('#b9825c','#7a1f1a'),kind:'appearance_reference'}];
 const shell=(body,cls='lg lg--review')=>'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'+links+'<body style="margin:0;background:#07080a"><div class="line-app line-simple line-refined '+cls+'" style="--lg-ar:1.7778"><div class="lg-ambient" aria-hidden="true"></div>'+body+'</div>';
 const page=(name,{rail,stage,context,bar,read=false,after=''})=>fs.writeFileSync(path.join(out,name+'.html'),shell(rail+'<main class="lg-review"><section class="lg-stage'+(read?' lg-rv-readstage':'')+'">'+stage+'</section><aside class="lg-context">'+context+'</aside><div class="lg-bottom"><div class="lg-rv-stack">'+bar+'</div></div></main>'+after));
 const frameOf=(inner,cls='')=>'<div class="lg-fit"><div class="lg-fitbox'+cls+'">'+inner+'<p class="lg-caption"><span class="lg-mono">diner_s02_reference_v2.png</span><span>1920 × 1080 · 2.1 MB</span><span>Paid generation off</span></p></div></div>',frame=frameOf('<figure class="lg-frame">'+art+'</figure>');
 PAGES(out,{shell,page,frame,frameOf,art,picture,photos});
}
console.log('PASS: review screen, release 20. '+done.join('; ')+'.');
