// THE FINAL'S BIND ON ITS OWN PAGE. On 2026-10-24 his one-tap "Confirm assembly and bind" failed every time: its second
// save, the bind, went out on the revision the page had loaded, which its own first save had just moved, so the bind was refused as a conflict.
// This suite runs the page's own code against a small server held in memory that refuses a save made on an old revision exactly as the Site does. One tap of
// his must leave the export bound, from Tools and from the review bar; a save that meets a move goes once more only while the export and its assembly stand
// still; his ticks stay through his own bind; and Bind and approve is his bind and then his approval, with nothing approved when the bind does not go through.
// Pure and local: no server, no browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';
import React from 'react';
import {jsx} from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import {importTs,tsModuleUrl} from '../scripts/production-line/load-ts.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),app=name=>path.join(root,'app/production-line',name),lib=name=>importTs(path.join(root,'lib/production-line',name));
// A .tsx file is compiled into a folder of its own beside its neighbours, as production-line-screen.mjs does, and the folder is removed when the suite ends.
const compiledTsx=new Map(),builtTsx=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-final-bind-'));process.on('exit',()=>{try{fs.rmSync(builtTsx,{recursive:true,force:true});}catch{/* The system clears its own temporary folder. */}});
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
const tsx=name=>import(tsxUrl(app(name)));
const model=await lib('model.ts'),cut=await lib('final-cut.ts'),pending=await lib('pending-save.ts');
const sha=text=>createHash('sha256').update(String(text)).digest('hex'),T0=Date.parse('2026-10-24T22:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),clone=x=>structuredClone(x);
const done=[];

// The browser the page expects: storage, an address, listeners and a visible tab. fetch is the server below.
const store=new Map();
globalThis.localStorage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>{store.set(k,String(v));},removeItem:k=>{store.delete(k);},key:i=>[...store.keys()][i]??null,get length(){return store.size;},clear:()=>store.clear()};
globalThis.window=Object.assign(globalThis.window||{},{addEventListener(){},removeEventListener(){},history:{state:null,replaceState(){}},location:{href:'https://pl.example.com/production-line?project_id=sample-a',search:'?project_id=sample-a'},localStorage:globalThis.localStorage,matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}})});
const element=()=>({style:{},dataset:{},classList:{add(){},remove(){},toggle(){},contains:()=>false},setAttribute(){},removeAttribute(){},addEventListener(){},removeEventListener(){},querySelector:()=>null,querySelectorAll:()=>[]});
globalThis.document=Object.assign(globalThis.document||{},{visibilityState:'visible',documentElement:element(),body:element(),activeElement:null,addEventListener(){},removeEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],getElementById:()=>null});

// THE SERVER. One commercial in memory, held to the rules the Site holds a save to: a save made on any revision but the current one is refused as a conflict and
// records nothing, and its receipt says so; the assembly, the bind and the approval are taken on the same terms as server/production-line/final-cut.ts and
// model.checkApproval. Every request the page sends is kept, so the suite reads what went out and on which revision.
const CONFLICT=pending.REVISION_CONFLICTS[0];
function makeServer(w){
 const s={line:clone(w.line),have:{...w.have},receipts:new Map(),posts:[],gets:0};
 const node=id=>model.nodes(s.line).find(x=>x.id===id);
 s.snapshot=()=>{const line=clone(s.line);return {mode:'pilot',viewer_id:'owner',rollout:{project_id:line.project_id,stage:'review',updated_at:iso(T0-7200000)},line,server_time:iso(T0),steps:model.nodes(line).map(x=>({...x,...model.statusFor(line,x.id,s.have)})),assets:line.versions.map(v=>({id:v.asset_id,available:true,playback_url:'/file/'+v.asset_id})),source_assets:[],final_releases:[],commercials:[{id:line.project_id,title:'Synthetic final',stage:'review'}],project_title:'Synthetic final',integration:{},next_action:'x',audit:[]};};
 // Another window, or a producer's link, saving something of its own. It moves the revision and nothing he is binding.
 s.elsewhere=change=>{change(s.line);s.line.revision++;};
 const refuse=(status,error)=>{const e=new Error(error);e.status=status;throw e;};
 function apply(b){
  const line=s.line,cuts=line.final_cuts??={manifests:[],current_manifest:null,candidates:[],releases:[],revocations:[]};
  if(b.action==='record_assembly'){
   if(b.base_manifest_id!==cuts.current_manifest)refuse(409,'The assembly changed while this draft was open. Load the current assembly before saving.');
   const items=b.items.map(i=>({...i,hash:line.versions.find(v=>v.id===i.version_id)?.hash||null,role:node(i.node_id).role}));
   const content={project_id:line.project_id,mode:'pilot',plan_version:line.plan_version,spec:b.spec,items,provenance:b.provenance},m={...content,id:randomUUID(),hash:sha(JSON.stringify(content)),delivery_hash:sha(JSON.stringify(b.spec)),created_at:iso(T0),created_by:'owner'};
   cuts.manifests.push(m);cuts.current_manifest=m.id;return {manifest_id:m.id,manifest_hash:m.hash};
  }
  if(b.action==='bind_final'){
   const v=line.versions.find(x=>x.id===b.version_id),m=cuts.manifests.find(x=>x.id===b.manifest_id);
   if(!v||v.node_id!=='final'||line.current.final!==v.id)refuse(409,'Bind the current final export version');
   if(!m)refuse(404,'Assembly not found in this project and workspace');
   if(cuts.current_manifest!==m.id||m.hash!==b.manifest_hash)refuse(409,'Assembly changed. Reload before binding this export');
   if(cuts.candidates.some(c=>c.version_id===v.id))refuse(409,'This export is already bound. Changed assembly settings require a new export version and full review');
   if(v.duration_ms!==m.spec.duration_ms||v.mime!==m.spec.container)refuse(422,'Export duration or container does not match the assembly');
   const c={id:randomUUID(),version_id:v.id,export_hash:v.hash,manifest_id:m.id,manifest_hash:m.hash,delivery_hash:m.delivery_hash,created_at:iso(T0),created_by:'owner'};cuts.candidates.push(c);return {candidate_id:c.id};
  }
  if(b.action==='review'){
   const v=line.versions.find(x=>x.id===b.version_id);if(!v)refuse(404,'Version not found');
   if(v.node_id==='final'&&!cut.sameFinalBinding(b.final_binding,cut.finalBinding(line,v.id)))refuse(409,'Final assembly changed. Reload its exact candidate before reviewing.');
   try{model.checkApproval(line,v,b.scopes,s.have,{watched_entire:b.watched_entire,heard_audio:b.heard_audio});}catch(e){refuse(e.status||422,e.message);}
   const d={id:randomUUID(),version_id:v.id,hash:v.hash,decision:b.decision,scopes:b.scopes,note:'',actor:'owner',created_at:iso(T0),watched_entire:b.watched_entire,heard_audio:b.heard_audio,input_versions:{...v.input_versions},...(b.final_binding?{final_binding:b.final_binding}:{})};line.decisions.push(d);return {decision_id:d.id};
  }
  refuse(400,'This suite\'s server takes the assembly, the bind and the approval only');
 }
 s.fetch=async(url,init={})=>{
  const reply=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>clone(body)});
  if(!init.method||init.method==='GET'){
   const id=new URL(url,'https://pl.example.com').searchParams.get('request_id');
   if(id)return reply(200,s.receipts.get(id)||{status:'not_recorded',event_id:id});
   s.gets++;return reply(200,s.snapshot());
  }
  const b=JSON.parse(init.body);s.posts.push(b);
  if(b.expected_revision!==s.line.revision){s.receipts.set(b.event_id,{status:'not_recorded',event_id:b.event_id});return reply(409,{error:CONFLICT});}
  const before=clone(s.line);
  try{const result=apply(b);s.line.revision++;s.receipts.set(b.event_id,{status:'committed',event_id:b.event_id,result});return reply(200,{...s.snapshot(),...result});}
  catch(e){s.line=before;s.receipts.set(b.event_id,{status:'not_recorded',event_id:b.event_id});return reply(e.status||500,{error:e.message});}
 };
 return s;
}

// A one-shot commercial built through the application's own rules, everything before the final approved, and a final offered with its assembly.
function world({savedUnbound=false}={}){
 const line=model.seedLine('sample-a','Sam Rivera');line.revision=40;line.plan_version=2;line.speech_required=false;line.shots=[{id:'s1',title:'Storefront, day'}];line.candidates={};const have={};let n=0,clock=T0-3600000;
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0');
 const media=role=>role==='script'?'text/plain':role==='music'?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';
 const put=(id,more={})=>{const role=node(id).role,number=line.versions.filter(x=>x.node_id===id).length+1,mime=media(role),v={id:uuid(),node_id:id,number,asset_id:'asset-'+(++n),name:id.replace(':','_')+'_v'+number+'.bin',hash:sha('bytes '+(++n)),size:100,mime,duration_ms:mime.startsWith('image')||role==='script'?null:role==='final'?5000:4000,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=60000),created_by:'owner'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]={via:'relay',produced_by:'the synthetic session',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,bought_before_approval:false,withdrawn_at:null,...more};return v;};
 const decide=v=>{const scopes=node(v.node_id).scopes;model.checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});line.decisions.push({id:'decision-'+(++n),version_id:v.id,hash:v.hash,decision:'approved',scopes,note:'',actor:'owner',created_at:iso(clock+=60000),watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}});};
 for(const id of ['script','scene','animatic','s1:reference','s1:clip','music','endcard'])decide(put(id));
 const clip=line.versions.find(v=>v.node_id==='s1:clip'),music=line.versions.find(v=>v.node_id==='music'),endcard=line.versions.find(v=>v.node_id==='endcard');
 const assembly={spec:{label:'Broadcast v1',width:1920,height:1080,fps:24,container:'video/mp4',video_codec:'h264',audio_codec:'aac',sample_rate_hz:48000,channels:2,loudness_milli_lufs:-16000,peak_milli_dbfs:-1000,duration_ms:5000},
  items:[{node_id:'s1:clip',version_id:clip.id,start_ms:0,trim_in_ms:0,duration_ms:4000,transition_ms:0,gain_milli_db:0},{node_id:'endcard',version_id:endcard.id,start_ms:4000,trim_in_ms:0,duration_ms:1000,transition_ms:0,gain_milli_db:0},{node_id:'music',version_id:music.id,start_ms:0,trim_in_ms:0,duration_ms:4000,transition_ms:0,gain_milli_db:-6000}],provenance:'Cut in the cut tool from edit list v3'};
 const final=put('final',{assembly});
 // Episode 10's state on 2026-10-24: his Confirm saved the assembly, and its bind was refused. The saved assembly is the one sent, and nothing is bound.
 if(savedUnbound){const items=assembly.items.map(i=>({...i,placeholder:false,hash:line.versions.find(v=>v.id===i.version_id).hash,role:node(i.node_id).role})),content={project_id:line.project_id,mode:'pilot',plan_version:line.plan_version,spec:assembly.spec,items,provenance:assembly.provenance},m={...content,id:uuid(),hash:sha(JSON.stringify(content)),delivery_hash:sha(JSON.stringify(assembly.spec)),created_at:iso(clock+=60000),created_by:'owner'};line.final_cuts={manifests:[m],current_manifest:m.id,candidates:[],releases:[],revocations:[]};line.revision++;}
 return {line,have,final,assembly,put:(id,more)=>put(id,more)};
}

// THE PAGE. One component run through React's own hook dispatcher, as production-line-screen.mjs runs the decision bar: its real code, its own state and effects.
// Each render's handlers hold that render's values, as a tap in the browser does. Child components are left as elements to read and to tap.
const hooks=React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;assert.ok(hooks&&'H' in hooks,'This suite drives the page through React\'s own hook dispatcher');
function mount(Component){
 const slots=[];let at=0,queued=[];
 const same=(a,b)=>!!a&&!!b&&a.length===b.length&&a.every((x,i)=>Object.is(x,b[i]));
 const H={useState(init){const i=at++;if(!(i in slots))slots[i]={value:typeof init==='function'?init():init};const slot=slots[i];return [slot.value,next=>{slot.value=typeof next==='function'?next(slot.value):next;}];},
  useEffect(fn,deps){const i=at++,slot=slots[i]||(slots[i]={});if(!same(slot.deps,deps))queued.push(()=>{slot.cleanup?.();slot.cleanup=fn()||undefined;});slot.deps=deps;},
  useLayoutEffect(fn,deps){H.useEffect(fn,deps);},
  useRef(init){const i=at++;return slots[i]||(slots[i]={current:init});},useMemo(fn,deps){const i=at++,slot=slots[i]||(slots[i]={});if(!same(slot.deps,deps)){slot.value=fn();slot.deps=deps;}return slot.value;},useCallback(fn){at++;return fn;},
  useId(){return 'id-'+(at++);},useContext(context){return context._currentValue;},useSyncExternalStore(subscribe,get){return get();}};
 // The page's own timers (its polls and its 800 ms arming) are held and never run: the suite moves the page only by its taps and its renders.
 const real={setTimeout:globalThis.setTimeout,setInterval:globalThis.setInterval,clearTimeout:globalThis.clearTimeout,clearInterval:globalThis.clearInterval};
 const held=()=>{globalThis.setTimeout=()=>0;globalThis.setInterval=()=>0;globalThis.clearTimeout=()=>{};globalThis.clearInterval=()=>{};};
 return {render(props){const was=hooks.H;hooks.H=H;at=0;queued=[];held();let tree;try{tree=Component(props);for(const run of queued)run();}finally{hooks.H=was;Object.assign(globalThis,real);}return tree;}};
}
function*walk(node){if(Array.isArray(node)){for(const child of node)yield*walk(child);return;}if(!node||typeof node!=='object'||!node.props)return;yield node;yield*walk(node.props.children);}
const findIn=(tree,test)=>[...walk(tree)].find(test),textOf=node=>Array.isArray(node)?node.map(textOf).join(''):node===null||node===undefined||typeof node==='boolean'?'':typeof node==='object'?textOf(node.props?.children):String(node);
const words=html=>html.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/&nbsp;|\u00a0/g,' ').replace(/\s+/g,' ').trim();
const settle=async(server,count=0)=>{for(let i=0;i<200;i++){await new Promise(r=>setImmediate(r));if(server.posts.length>=count&&i>20)return;}};

const P=await tsx('production-line.tsx'),B=await tsx('decision-bar.tsx'),F=await tsx('final-cut-panel.tsx');
const NEW=!!P.default.toString().match(/ownSave/);
// The page as he opens it: a first render whose effects read the save markers and the line, then the render he taps on.
async function open(w,server){
 store.clear();globalThis.fetch=server.fetch;const page=mount(P.default),props={initial:server.snapshot(),viewerId:'owner',projectId:'sample-a',projectTitle:'Synthetic final',pilot:false,mode:'pilot',initialStep:'final'};
 page.render(props);await settle(server);const view={page,props,tree:page.render(props)};
 view.again=()=>{view.tree=page.render(props);return view.tree;};
 view.bar=()=>findIn(view.tree,el=>typeof el.props.onApprove==='function'&&typeof el.props.onWatched==='function');
 view.said=()=>textOf(view.tree);
 return view;
}
const bound=s=>s.line.final_cuts?.candidates.find(c=>c.version_id===s.line.current.final)||null;

// 1. Take 3 that picks a save's revision, and what was sent with the export. The page before request #20 had no such rule: there part 2 alone is run.
if(NEW){
 const F2=await lib('final-bind.ts'),w=world(),line=w.line;
 const screen={project_id:'sample-a',mode:'pilot',revision:40};
 assert.equal(F2.revisionFor(screen,null),40,'With no save of its own, a save goes out on the line on screen');
 assert.equal(F2.revisionFor(screen,{project_id:'sample-a',mode:'pilot',from:40,to:41}),41,'A save made in the same tap as the one before goes out on the revision that one left');
 assert.equal(F2.revisionFor({...screen,revision:41},{project_id:'sample-a',mode:'pilot',from:40,to:41}),41,'Once the page holds the newer line, it is the one on screen');
 assert.equal(F2.revisionFor({...screen,revision:44},{project_id:'sample-a',mode:'pilot',from:40,to:41}),44,'A newer read is never taken back to an older own save');
 for(const own of [{project_id:'morgan',mode:'pilot',from:40,to:41},{project_id:'sample-a',mode:'validation',from:40,to:41},{project_id:'sample-a',mode:'pilot',from:40,to:40}])assert.equal(F2.revisionFor(screen,own),40,JSON.stringify(own));
 assert.deepEqual(F2.proposedAssembly(line,w.final.id),w.assembly);assert.equal(F2.assemblyWords(w.assembly),'1920\u00a0×\u00a01080 · 24\u00a0fps · 5\u00a0s · MP4 · 3\u00a0items');
 assert.equal(F2.proposedAssembly(line,line.versions.find(v=>v.node_id==='s1:clip').id),null,'Only the current final carries a Confirm');
 const saved=world({savedUnbound:true}).line,m=saved.final_cuts.manifests[0];
 assert.equal(F2.sameAssembly(m,w.assembly),true,'The assembly his first Confirm saved is the one sent');
 for(const moved of [{provenance:'Another edit'},{spec:{...w.assembly.spec,fps:30}},{items:w.assembly.items.slice(1)},{items:w.assembly.items.map((i,n)=>n?i:{...i,duration_ms:3900})}])assert.equal(F2.sameAssembly(m,{...w.assembly,...moved}),false,JSON.stringify(moved).slice(0,60));
 assert.equal(F2.sameAssembly({...m,items:m.items.map((i,n)=>n?i:{...i,placeholder:true})},w.assembly),false,'A placeholder is never the item sent');
 assert.equal(F2.bindMoved(saved,w.final.id,{id:m.id,hash:m.hash}),'','Nothing moved: the same request may go once more');
 done.push('the revision rule and what was sent');
}

// 2. One Confirm tap from Tools, Final cut, on a fresh page: the assembly is saved, then the export is bound, the second save on the revision the first left.
{
 const w=world(),server=makeServer(w),view=await open(w,server);
 const tools=findIn(view.tree,el=>typeof el.props.onTab==='function');tools.props.onTab('assembly');view.again();
 const panel=findIn(view.tree,el=>el.type===F.default);assert.ok(panel,'Tools opens on Final cut');
 const drawn=mount(F.default).render(panel.props),button=findIn(drawn,el=>textOf(el.props.children)==='Confirm assembly and bind'&&typeof el.props.onClick==='function');assert.ok(button);
 button.props.onClick();await settle(server,2);
 const actions=server.posts.map(b=>b.action+'@'+b.expected_revision);
 view.again();assert.ok(bound(server),'One Confirm tap from Tools leaves the export bound. Sent: '+actions.join(', ')+'. On screen: '+(view.said().match(/Not saved[^.]*\./)?.[0]||'nothing refused'));
 assert.deepEqual(actions,['record_assembly@40','bind_final@41'],'The bind goes out on the revision the assembly save left, the first time');
 assert.equal(server.line.final_cuts.manifests.length,1);
 done.push('one Confirm tap from Tools binds the export');
}
if(!NEW){console.log('PASS (page before request #20): '+done.join('; '));process.exit(0);}

// 3. The review bar: what was sent, See items, Confirm, and an Approve that binds first.
{
 const w=world(),server=makeServer(w),view=await open(w,server),bar=view.bar();
 assert.ok(bar.props.assembly,'The final on screen offers its assembly in the bar');
 assert.equal(bar.props.assembly.words,'1920\u00a0×\u00a01080 · 24\u00a0fps · 5\u00a0s · MP4 · 3\u00a0items');
 assert.deepEqual(bar.props.assembly.items,['Shot 1 · Clip v1 · 0 s for 4 s','End card v1 · 4 s for 1 s','Music v1 · 0 s for 4 s · gain -6 dB']);
 assert.ok(!bar.props.reasons.includes(cut.BIND_REASON),'The bind is offered in the bar, so it is not a reason to settle elsewhere');
 assert.ok(server.snapshot().steps.find(s=>s.id==='final').reasons.includes(cut.BIND_REASON),'The step itself still names it');
 assert.match(view.said(),/Before this can be approvedConfirm the assembly sent with this file, in the bar below\./,'The column says where the bind is');assert.doesNotMatch(view.said(),/Bind this export to its exact assembly/);
 const html=renderToStaticMarkup(jsx(B.default,{...bar.props,loaded:true,watched:true,heard:true})),said=words(html);
 assert.match(said,/Assembly sent with this file 1920 × 1080 · 24 fps · 5 s · MP4 · 3 items See items Shot 1 · Clip v1 · 0 s for 4 s End card v1 · 4 s for 1 s Music v1 · 0 s for 4 s · gain -6 dB Confirm assembly/);
 assert.match(said,/Bind and approve/);assert.match(html,/aria-label="Bind and approve"/);assert.doesNotMatch(said,/thing to settle first/);
 assert.match(words(renderToStaticMarkup(jsx(B.default,{...bar.props,loaded:true,watched:false,heard:false}))),/Bind and approve 2 ticks to go/,'Before his ticks the button says what is left');
 // A bound final reads as it always did.
 const w2=world({savedUnbound:true}),s2=makeServer(w2);s2.elsewhere(line=>{const m=line.final_cuts.manifests[0];line.final_cuts.candidates.push({id:randomUUID(),version_id:line.current.final,export_hash:'x',manifest_id:m.id,manifest_hash:m.hash,delivery_hash:m.delivery_hash,created_at:iso(T0),created_by:'owner'});});
 const v2=await open(w2,s2),b2=v2.bar();assert.equal(b2.props.assembly,null);assert.match(words(renderToStaticMarkup(jsx(B.default,{...b2.props,loaded:true,watched:true,heard:true}))),/Approve/);assert.doesNotMatch(words(renderToStaticMarkup(jsx(B.default,{...b2.props,loaded:true}))),/Bind and|Confirm assembly/);
 done.push('the bar shows what was sent and offers Confirm and Bind and approve');
}

// 4. Confirm from the bar binds with one tap, and his ticks stay through his own bind.
{
 const w=world(),server=makeServer(w),view=await open(w,server);
 let bar=view.bar();bar.props.onWatched(true);bar.props.onHeard(true);bar=(view.again(),view.bar());assert.deepEqual([bar.props.watched,bar.props.heard],[true,true]);
 bar.props.assembly.onConfirm();await settle(server,2);
 assert.ok(bound(server),'One Confirm tap from the bar leaves the export bound');assert.deepEqual(server.posts.map(b=>b.action+'@'+b.expected_revision),['record_assembly@40','bind_final@41']);
 view.again();await settle(server);bar=(view.again(),view.bar());
 assert.equal(bar.props.assembly,null,'Bound: the Confirm line is gone');assert.ok(!bar.props.reasons.includes(cut.BIND_REASON));
 assert.deepEqual([bar.props.watched,bar.props.heard],[true,true],'His ticks stay when his own tap binds the file he is watching');
 done.push('Confirm from the bar binds, and his ticks stay');
}

// 5. EP10's state: the assembly sent is already the saved one. Confirm only binds, and saves no second assembly.
{
 const w=world({savedUnbound:true}),server=makeServer(w),view=await open(w,server);
 view.bar().props.assembly.onConfirm();await settle(server,1);
 assert.deepEqual(server.posts.map(b=>b.action+'@'+b.expected_revision),['bind_final@41']);assert.ok(bound(server));assert.equal(server.line.final_cuts.manifests.length,1,'No second copy of the assembly');
 done.push('a saved but unbound assembly binds with no second copy');
}

// 6. Another window saved something of its own between his load and his tap. The assembly goes once more, then the bind. Nothing he binds had moved.
{
 const w=world(),server=makeServer(w),view=await open(w,server);
 server.elsewhere(line=>{line.notes.push({id:randomUUID(),node_id:'music',version_id:line.current.music,text:'A note from another window',blocking:false,start_ms:null,end_ms:null,x:null,y:null,created_by:'owner',created_at:iso(T0),resolved_at:null,resolved_by:null,resolution:null});});
 view.bar().props.assembly.onConfirm();await settle(server,3);
 assert.deepEqual(server.posts.map(b=>b.action+'@'+b.expected_revision),['record_assembly@40','record_assembly@41','bind_final@42'],'Refused once as a conflict, sent once more on the fresh revision, then bound');
 assert.ok(bound(server));assert.equal(server.line.final_cuts.manifests.length,1);
 assert.notEqual(server.posts[0].event_id,server.posts[1].event_id,'The second try is a request of its own');
 done.push('a move elsewhere is re-sent in place');
}

// 7. A new export arrived between his load and his tap. Nothing goes again, nothing is bound, and the page says what moved.
{
 const w=world(),server=makeServer(w),view=await open(w,server);
 server.elsewhere(line=>{const v={...line.versions.find(x=>x.id===line.current.final),id:randomUUID(),number:2,asset_id:'asset-new',hash:sha('new export')};line.versions.push(v);line.current.final=v.id;server.have['asset-new']=true;});
 view.bar().props.assembly.onConfirm();await settle(server,1);
 assert.deepEqual(server.posts.map(b=>b.action),['record_assembly']);assert.equal(server.line.final_cuts,undefined,'Nothing was saved');
 view.again();assert.match(view.said(),/Not saved\. A new export, v2, arrived\. Watch it before approving\./);
 done.push('a new export stops the Confirm and says so');
}

// 8. The assembly changed in another window. The bind is not sent again.
{
 const w=world({savedUnbound:true}),server=makeServer(w),view=await open(w,server);
 server.elsewhere(line=>{const m={...line.final_cuts.manifests[0],id:randomUUID(),hash:sha('another assembly'),provenance:'Changed elsewhere'};line.final_cuts.manifests.push(m);line.final_cuts.current_manifest=m.id;});
 view.bar().props.assembly.onConfirm();await settle(server,1);
 assert.deepEqual(server.posts.map(b=>b.action),['bind_final']);assert.equal(bound(server),null);
 view.again();assert.match(view.said(),/Not saved\. The assembly changed while you were saving\. Look at the new one before confirming\./);
 done.push('a changed assembly is not bound');
}

// 9. Bind and approve: his bind, then his approval on what the bind left. Two saves, both his, and the final reads approved.
{
 const w=world(),server=makeServer(w),view=await open(w,server);
 let bar=view.bar();bar.props.onWatched(true);bar.props.onHeard(true);bar=(view.again(),view.bar());
 bar.props.onApprove(bar.props.step.scopes);await settle(server,3);
 assert.deepEqual(server.posts.map(b=>b.action+'@'+b.expected_revision),['record_assembly@40','bind_final@41','review@42']);
 const review=server.posts[2];assert.deepEqual([review.decision,review.watched_entire,review.heard_audio],['approved',true,true]);
 assert.ok(cut.sameFinalBinding(review.final_binding,cut.finalBinding(server.line,server.line.current.final)),'The approval names the binding his own tap just made');
 assert.equal(model.statusFor(server.line,'final',server.have).state,'approved');
 done.push('Bind and approve binds, then approves');
}

// 10. When the bind does not go through, nothing is approved.
{
 const w=world(),server=makeServer(w),view=await open(w,server);
 let bar=view.bar();bar.props.onWatched(true);bar.props.onHeard(true);bar=(view.again(),view.bar());
 server.elsewhere(line=>{const v={...line.versions.find(x=>x.id===line.current.final),id:randomUUID(),number:2,asset_id:'asset-new',hash:sha('new export')};line.versions.push(v);line.current.final=v.id;server.have['asset-new']=true;});
 bar.props.onApprove(bar.props.step.scopes);await settle(server,1);
 assert.deepEqual(server.posts.map(b=>b.action),['record_assembly']);assert.equal(server.line.decisions.filter(d=>server.line.versions.find(v=>v.id===d.version_id)?.node_id==='final').length,0,'Nothing approved');
 done.push('a failed bind approves nothing');
}

// 11. The source says the same: every save goes out through the one rule, the page records what its own saves leave, and both Confirm buttons are the one Confirm.
{
 const client=fs.readFileSync(app('production-line.tsx'),'utf8'),panel=fs.readFileSync(app('final-cut-panel.tsx'),'utf8');
 assert.match(client,/expected_revision:revisionFor\(\{project_id:projectId,mode,revision:line\.revision\},ownSave\.current\)/);
 assert.match(client,/if\(typeof left==='number'\)ownSave\.current=\{project_id:projectId,mode,from:line\.revision,to:left\};/);
 // The one other request that names the line's revision is the cancel of an unresolved save, which is his tap alone and never follows another save.
 assert.deepEqual([...client.matchAll(/[a-z_']+,expected_revision:line\.revision/g)].map(m=>m[0]),["'cancel_request',expected_revision:line.revision"]);
 assert.match(panel,/onClick=\{\(\)=>\{void onConfirm\(\);\}\}>Confirm assembly and bind</);assert.doesNotMatch(panel,/action:'record_assembly',spec:proposed/,'Tools does not keep a Confirm of its own');
 assert.match(client,/onConfirm=\{confirm\}/);
 done.push('the source holds every save to the one rule');
}
console.log('PASS: '+done.join('; '));
