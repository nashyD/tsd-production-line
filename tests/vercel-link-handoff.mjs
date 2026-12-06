// Guides-only hand-offs recorded by the producer's own link (2026-10-20): the real migrations, production-line route, upload route, hand-off tool, hand-off
// reader and import planner over a disposable SQLite file and folder media, with a producer token's headers as the proxy sets them. A hand-off of 3D
// scenes and guides is recorded with no Import tap, marked as the link's under the guides-only rule; anything else waits for the owner, and so does every
// hand-off after it; nothing runs during a release; the tool stops on the release lock. Synthetic files only. No server, hosted data, credentials or network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import ts from 'typescript';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-link-handoff-'));
const keep=new Set(['TSDPL_FIXTURE_COMMERCIALS','NEXT_PUBLIC_TSDPL_ACCOUNTS','TSDPL_OWNER_EMAIL','TSDPL_OWNER_SUBJECT','TZ','PATH','HOME','TMPDIR','TMP','TEMP','LANG','LC_ALL','SystemRoot']);
// Windows needs more of its own environment than that, its random number source among it, so there only what could reach a real service is taken out.
for(const name of Object.keys(process.env))if(process.platform==='win32'?/^(TSDPL_|TURSO_|BLOB_|CLERK_|NEXT_PUBLIC_CLERK|VERCEL|GITHUB_TOKEN)/i.test(name)&&!keep.has(name):!keep.has(name))delete process.env[name];
process.env.TSDPL_MEDIA='folder';process.env.TSDPL_DATABASE_URL='file:'+path.join(tmp,'A.db');process.env.TSDPL_MEDIA_DIR=path.join(tmp,'A-media');
const realFetch=globalThis.fetch;globalThis.fetch=async()=>{throw new Error('Network is forbidden in this fixture');};
let checks=0;const equal=(a,b,m)=>{assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
void realFetch;
// The routes, loaded from source the way the other Vercel suites load them.
const modules=new Map(),nativeRequire=createRequire(import.meta.url);
function load(relative){
 const target=path.resolve(root,relative),file=[target,target+'.ts',target+'.tsx',target+'.json',path.join(target,'index.ts')].find(name=>fs.existsSync(name)&&fs.statSync(name).isFile());
 assert.ok(file?.startsWith(root+path.sep),'Only repository source is loaded');
 if(modules.has(file))return modules.get(file).exports;
 const mod={exports:{}};modules.set(file,mod);
 if(file.endsWith('.json')){mod.exports=JSON.parse(fs.readFileSync(file,'utf8'));return mod.exports;}
 const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const require=name=>{if(name==='next/server')return {after:()=>{}};if(name.startsWith('.'))return load(path.relative(root,path.resolve(path.dirname(file),name)));
  assert.ok(name.startsWith('node:')||['@libsql/client','zod'].includes(name),'Unexpected dependency: '+name);return nativeRequire(name);};
 new Function('require','module','exports',source+'\n//# sourceURL='+file)(require,mod,mod.exports);
 return mod.exports;
}
const migrate=spawnSync(process.execPath,[path.join(root,'scripts/vercel/migrate.mjs')],{cwd:root,env:{...process.env},encoding:'utf8',timeout:30000});
assert.equal(migrate.status,0,migrate.stderr+migrate.stdout);
const sql=load('lib/storage/sql.ts'),api=load('app/api/production-line/route.ts'),uploads=load('app/api/production-line/upload/route.ts'),staging=load('app/api/production-line/staged/route.ts');
const {linkMay,linkSourceRefusal,LINK_SOURCE_KINDS}=load('lib/production-line/link-access.ts');
const {createHandoffs,guidesOnlyProblem}=await import(pathToFileURL(path.join(root,'scripts/production-line/link-handoff.mjs')).href);
// The website spot: open for review since release J (Episode 3 was delivered in release N).
const Y='715b3745-ffdf-4635-a5cd-a906dcda20dd',host='127.0.0.1:43993',origin='http://'+host,LINK='tsdpl-link:SYNTHETIC-mac';
// What the proxy hands the routes for a producer token, and for the owner on a developer's Mac.
const linkHeaders={host,'x-tsdpl-caller':'link','x-tsdpl-user-id':LINK,'x-tsdpl-link-projects':Y};
const ownerHeaders={host,origin,'x-tsdpl-caller':'local','x-tsdpl-user-id':'SYNTHETIC-owner'};
// The link's fetch, delivered to the two routes in this process exactly as the proxy would deliver it.
const routed=who=>async(url,init={})=>{
 const u=new URL(url),handlers=u.pathname==='/api/production-line'?api:u.pathname==='/api/production-line/upload'?uploads:u.pathname==='/api/production-line/staged'?staging:null;
 if(!handlers)return Response.json({error:'A producer token reaches the relay requests only.'},{status:403});
 const headers=new Headers(init.headers||{});for(const [k,v] of Object.entries(who))headers.set(k,v);
 const method=(init.method||'GET').toUpperCase(),body=init.body instanceof Uint8Array?Buffer.from(init.body):init.body;
 return handlers[method](new Request(url,{method,headers,...(body!==undefined&&method!=='GET'?{body,duplex:'half'}:{})}));
};
const asLink=routed(linkHeaders),asOwner=routed(ownerHeaders);
const db=sql.sqlDatabase(),rows=async(q,...a)=>(await db.prepare(q).bind(...a).all()).results;
const sources=async()=>(await (await asOwner(origin+'/api/production-line?project_id='+Y+'&sources=1')).json()).sources;

// A hand-off made by the repository's own tool from a synthetic production folder.
const production=path.join(tmp,'production'),outbox=path.join(tmp,'outbox'),memory=path.join(tmp,'link.handoffs.json'),lock=path.join(tmp,'pl-release.lock');
fs.mkdirSync(production,{recursive:true});
let built=0;
function handoff(files,extra={}){
 const intent={project_id:Y,owner:'SYNTHETIC producer',observed_at:'2026-10-20T20:00:00Z',current_claude_session:'SYNTHETIC session '+(++built),files:files.map(f=>{fs.writeFileSync(path.join(production,f.name),f.bytes);return {path:f.name,kind:f.kind,label:f.label,source_time:'2026-10-20T19:00:00Z',provenance:'SYNTHETIC 3D work for the link hand-off test',limitations:'Software test only',...(f.related?{related:f.related}:{})};}),human_receipts:[],feedback:[],provider_observations:[],...extra};
 const intentPath=path.join(production,'intent-'+built+'.json');fs.writeFileSync(intentPath,JSON.stringify(intent));
 const before=new Set(fs.existsSync(outbox)?fs.readdirSync(outbox):[]);
 const made=spawnSync(process.execPath,[path.join(root,'scripts/production-line/handoff.mjs'),'--manifest',intentPath,'--outbox',outbox],{cwd:root,encoding:'utf8'});
 assert.equal(made.status,0,made.stderr+made.stdout);
 return fs.readdirSync(outbox).find(n=>!before.has(n));
}
const said=[],say=line=>said.push(line);
const linkIo={fetch:asLink,base:origin,headers:{},upload:async()=>{throw new Error('Folder media never goes to Blob');}};
const handoffs=()=>createHandoffs({project:Y,outbox,io:linkIo,say,lock,memory});
const image=n=>Buffer.concat([fs.readFileSync(path.join(root,'tests/fixtures/still.png')),Buffer.from('SYNTHETIC guide '+n)]);

try{
 // 1. What a producer token may ask: a scene or guide record and that record's bytes, on its own commercial; nothing else of the import.
 const ask=(method,query,action=null,pathname='/api/production-line')=>linkMay({method,url:new URL(origin+pathname+'?'+new URLSearchParams(query)),action},[Y]);
 equal([ask('POST',{project_id:Y},'record_source'),ask('PUT',{project_id:Y,source_id:'x'}),ask('PUT',{project_id:Y,source_id:'x',finalize:'1'})],[null,null,null],'a scene or guide record and its bytes are a link\'s requests');
 // A claim, a note and provider figures pass the shape check since release G2, for a staged hand-off his word opened; the route holds each to that plan (part 7).
 for(const action of ['record_source_claim','source_note','record_provider_observation'])equal(ask('POST',{project_id:Y},action),null,action+' is a shape a link sends');
 for(const action of ['decide','set_rollout','set_hold','review','commit_import'])ok(ask('POST',{project_id:Y},action),action+' stays the owner\'s, or rides only in relay_act');
 ok(ask('POST',{project_id:'cove'},'record_source'),'only on the token\'s own commercial');ok(ask('POST',{project_id:Y,validation:'1'},'record_source'),'never in another workspace');ok(ask('DELETE',{project_id:Y,source_id:'x'}),'no other method');
 equal(LINK_SOURCE_KINDS,['scene_project','structural_guide'],'two kinds only');
 const stored=[{id:'s1',kind:'scene_project'},{id:'g1',kind:'structural_guide'}];
 equal([linkSourceRefusal({kind:'scene_project',related_ids:[]},stored),linkSourceRefusal({kind:'structural_guide',related_ids:['s1']},stored)],[null,null],'a lone scene, a guide on a stored scene');
 for(const [body,why] of [[{kind:'original_photo',related_ids:[]},'a photo'],[{kind:'approval_receipt',related_ids:[]},'a receipt'],[{kind:'structural_guide',related_ids:[]},'an unlinked guide'],[{kind:'structural_guide',related_ids:['g1']},'a guide on a guide'],[{kind:'structural_guide',related_ids:['s1','nope']},'a guide on an unknown file'],[{kind:'scene_project',related_ids:['g1']},'a scene naming files']])ok(linkSourceRefusal(body,stored),why+' is refused');
 // Take 3 in the link, before anything is sent.
 const planOf=(files,extra={})=>({files,human_receipts:[],feedback:[],provider_observations:[],...extra});
 equal(guidesOnlyProblem(planOf([{external_id:'a',kind:'scene_project',name:'a.glb'},{external_id:'b',kind:'structural_guide',name:'b.png',related_external_ids:['a']}]),[]),null,'scene and guide pass');
 ok(guidesOnlyProblem(planOf([{external_id:'b',kind:'structural_guide',name:'b.png',related_external_ids:['a']}],{feedback:[{}]}),[{external_id:'a',kind:'scene_project'}]),'feedback waits for the owner');
 equal(guidesOnlyProblem(planOf([{external_id:'b',kind:'structural_guide',name:'b.png',related_external_ids:['a']}]),[{external_id:'a',kind:'scene_project'}]),null,'a guide on a scene already stored passes');
 ok(guidesOnlyProblem(planOf([{external_id:'c',kind:'original_photo',name:'c.png'}]),[]),'a photo waits for the owner');

 // 2. A guides-only hand-off is recorded by the link: one scene and two guides, each linked to it, with no Import tap.
 const scene={name:'SYNTHETIC-sets.glb',kind:'scene_project',label:'scene',bytes:Buffer.from('glTF SYNTHETIC scene one')};
 const first=handoff([scene,{name:'SYNTHETIC-s01-guide.png',kind:'structural_guide',label:'s01',bytes:image(1),related:['scene']},{name:'SYNTHETIC-s02-guide.png',kind:'structural_guide',label:'s02',bytes:image(2),related:['scene']}]);
 fs.mkdirSync(lock);equal(await handoffs().turn(),'release','nothing while a release goes out');equal((await sources()).length,0,'nothing recorded during a release');fs.rmdirSync(lock);
 equal(await handoffs().turn(),'done','the hand-off is recorded');
 const after=await sources();equal([after.length,after.every(s=>s.available)],[3,true],'three sources, all stored and verified');
 const sceneId=after.find(s=>s.kind==='scene_project').id;ok(after.filter(s=>s.kind==='structural_guide').every(g=>g.related_ids.includes(sceneId)),'each guide is linked to the scene');
 const events=await rows("SELECT actor,data FROM production_line_events WHERE project_id=? AND kind='record_source'",Y);
 equal(events.map(e=>[e.actor,JSON.parse(e.data).details.recorded_via,JSON.parse(e.data).details.rule]),[[LINK,'link','guides_only'],[LINK,'link','guides_only'],[LINK,'link','guides_only']],'each record names the token and the guides-only rule');
 ok(said.some(l=>l.includes(first)&&l.includes('recorded by this link')&&l.includes('3 files')),'the link says so once: '+said.join(' | '));
 const count=said.length;equal(await handoffs().turn(),'done','a second look');equal([said.length,(await sources()).length],[count,3],'nothing again');

 // 3. A hand-off with a person's words waits for the owner and is staged on the Site for his one tap; a guides-only one after it is staged too, never recorded out of order.
 // The second guide is larger than one part a staged file is read back in, so the page puts it back together from parts.
 const big=Buffer.concat([image(30),Buffer.alloc(5*1024*1024,7)]);
 const words=handoff([{name:'SYNTHETIC-s03-guide.png',kind:'structural_guide',label:'s03',bytes:image(3),related:['scene3']},{name:'SYNTHETIC-s03b-guide.png',kind:'structural_guide',label:'s03b',bytes:big,related:['scene3']},{name:'SYNTHETIC-sets-3.glb',kind:'scene_project',label:'scene3',bytes:Buffer.from('glTF SYNTHETIC scene three')}],{feedback:[{label:'note',subject:'s03',reported_by:'SYNTHETIC owner',reported_at:'2026-10-20T19:30:00Z',verbatim:'the branch is too thin',at_ms:null,origin_ref:'chat message'}]});
 const later=handoff([{name:'SYNTHETIC-sets-4.glb',kind:'scene_project',label:'scene4',bytes:Buffer.from('glTF SYNTHETIC scene four')},{name:'SYNTHETIC-s04-guide.png',kind:'structural_guide',label:'s04',bytes:image(4),related:['scene4']}]);
 equal(await handoffs().turn(),'waits','it waits for the owner');equal((await sources()).length,3,'nothing of either is recorded');
 ok(said.some(l=>l.includes(words)&&/staged on the Site · waits for the owner's one tap on the Import page · it carries a person's words/.test(l)),'staged, and says why, once: '+said.slice(-3).join(' | '));
 ok(said.some(l=>l.includes(later)&&/staged on the Site · waits for the owner's one tap on the Import page · an earlier hand-off waits for the owner/.test(l)),'the later guides-only one is staged behind it, never recorded ahead of it');
 const waited=said.length;await handoffs().turn();equal(said.length,waited,'said once; nothing staged twice');

 // 4. The server holds a token to the rule whatever it sends: no photo, no unlinked guide, no person's words, and only its own bytes.
 const revision=async()=>(await (await asOwner(origin+'/api/production-line?project_id='+Y+'&sources=1')).json()).line_revision;
 const post=async(who,body)=>{const r=await who(origin+'/api/production-line?project_id='+Y,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({project_id:Y,mode:'pilot',event_id:Y+':SYNTHETIC-'+Math.random().toString(36).slice(2),expected_revision:await revision(),...body})});return {status:r.status,json:await r.json()};};
 const photo={action:'record_source',kind:'original_photo',name:'SYNTHETIC-photo.png',mime:'image/png',size_bytes:10,sha256:'a'.repeat(64),source_time:null,provenance:'SYNTHETIC',limitations:'SYNTHETIC',related_ids:[]};
 equal((await post(asLink,photo)).status,403,'a photo is refused');
 equal((await post(asLink,{...photo,kind:'structural_guide',name:'SYNTHETIC-x.png'})).status,403,'an unlinked guide is refused');
 equal((await post(asLink,{action:'source_note',source_id:sceneId,hash:'b'.repeat(64),text:'SYNTHETIC words',at_ms:null})).status,403,'a note is the owner\'s');
 const own=await post(asLink,{...photo,kind:'structural_guide',name:'SYNTHETIC-y.png',sha256:'c'.repeat(64),related_ids:[sceneId]});
 equal(own.status,200,'a linked guide is taken: '+JSON.stringify(own.json).slice(0,200));ok(!('line' in own.json)&&own.json.receipt?.status==='committed'&&typeof own.json.source_id==='string','the reply is brief: the source and its receipt, never the commercial');
 const theirs=await post(asOwner,{...photo,kind:'scene_project',name:'SYNTHETIC-owner.glb',mime:'model/gltf-binary',sha256:'d'.repeat(64)});equal(theirs.status,200,'the owner records a scene');
 const bytes=await asLink(origin+'/api/production-line?project_id='+Y+'&source_id='+theirs.json.source_id,{method:'PUT',headers:{'Content-Type':'model/gltf-binary','X-TSDPL-Mode':'pilot'},body:new Uint8Array(10)});
 equal(bytes.status,403,'a token sends no bytes of a source it did not record');
 equal((await asLink(origin+'/api/production-line/upload?project_id='+Y+'&source_id='+theirs.json.source_id)).status,403,'nor asks where they go');

 // 6. The owner's side: the Import page reads the staged hand-offs from the Site as a folder, checks every copy against its name, and his one Import records it.
 const {importTs}=await import(pathToFileURL(path.join(root,'scripts/production-line/load-ts.mjs')).href);
 const {stagedFolder,STAGED_FOLDER_NAME}=await importTs(path.join(root,'app/production-line/import/staged-folder.ts'));
 const {listHandoffs,readPlan,openCopies,verifyCopies,copyKey}=await importTs(path.join(root,'app/production-line/import/handoff.ts'));
 const {runImport}=await importTs(path.join(root,'lib/production-line/import-plan.ts'));
 const {sendBytes}=await importTs(path.join(root,'lib/production-line/upload-client.ts'));
 equal((await asLink(origin+'/api/production-line/staged?project_id='+Y)).status,403,'a token never reads staged hand-offs back');
 equal((await asOwner(origin+'/api/production-line/staged?project_id='+Y,{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,403,'the owner does not stage');
 const site=stagedFolder(Y,asOwner,origin);equal(site.name,STAGED_FOLDER_NAME,'named for what it is');
 const shown=await listHandoffs(site,Y);equal(shown.map(one=>one.name),[words,later],'both staged hand-offs, oldest first');
 const read=await readPlan(shown[0],Y);ok(!Array.isArray(read),'its plan passes every check the page makes: '+JSON.stringify(read).slice(0,200));
 const copies=await openCopies(shown[0],read.plan);ok(!Array.isArray(copies),'every copy is there: '+JSON.stringify(copies).slice(0,200));
 equal(await verifyCopies(copies,read.plan),[],'every copy matches its SHA-256, the large one put back together from its parts');
 const state=async()=>{const r=await asOwner(origin+'/api/production-line?project_id='+Y);return await r.json();};
 const ownerIo={load:state,post:async body=>{const r=await asOwner(origin+'/api/production-line?project_id='+Y,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return {status:r.status,json:await r.json()};},
  putSource:async(id,bytes,mime)=>{const out=await sendBytes({projectId:Y,kind:'source',id},bytes,mime,{fetch:asOwner,base:origin});return {status:out.status,json:out.json||{}};},
  bytesFor:async file=>{const copy=copies.files.get(copyKey(file.sha256,file.size_bytes));return copy?new Uint8Array(await copy.arrayBuffer()):null;}};
 const dry=await runImport(read.plan,ownerIo,{commit:false});ok(dry.results.every(r=>r.outcome==='planned'),'the dry run plans every item');
 const report=await runImport(read.plan,ownerIo,{commit:true,refuseOverCapacity:true});ok(report.results.every(r=>['recorded','recorded_and_uploaded'].includes(r.outcome)),'his one Import records it all: '+JSON.stringify(report.results.map(r=>r.outcome)));
 const noted=(await state()).line.evidence.notes||[];ok(noted.some(n=>n.text==='the branch is too thin'),'the person\'s words are on record, recorded by his tap');
 const owned=(await rows("SELECT actor FROM production_line_events WHERE project_id=? AND kind='source_note'",Y)).map(e=>e.actor);equal(owned,['SYNTHETIC-owner'],'under his name, never the link\'s');
 // With nothing older waiting for him now, the link records the later guides-only hand-off itself, in order.
 equal(await handoffs().turn(),'done','the link sees his import saved, then records the later guides-only one');
 ok(said.some(l=>l.includes(later)&&l.includes('recorded by this link')),'recorded by the link once nothing older waits');
 equal((await sources()).filter(s=>s.available).length,8,'three, then three of his, then two of the link\'s, all stored');
 // A changed plan under a staged name, a file it does not list, and bytes that differ are all refused.
 const stage=body=>asLink(origin+'/api/production-line/staged?project_id='+Y,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'stage_handoff',...body})});
 const readyText=fs.readFileSync(path.join(outbox,words,'READY.json'),'utf8'),planText=fs.readFileSync(path.join(outbox,words,'IMPORT-PLAN.json'),'utf8');
 equal((await stage({name:words,ready_text:readyText,plan_text:planText.replace('too thin','too thick')})).status,422,'a plan that is not the one READY.json describes');
 equal((await asLink(origin+'/api/production-line/staged?project_id='+Y+'&name='+words+'&sha256='+'e'.repeat(64),{method:'PUT',body:new Uint8Array(3)})).status,404,'a file the hand-off does not list');
 const real=read.plan.files[0];equal((await asLink(origin+'/api/production-line/staged?project_id='+Y+'&name='+words+'&sha256='+real.sha256,{method:'PUT',body:new Uint8Array(real.size_bytes)})).status,422,'bytes that do not match');

 // 7. IMPORTED ON HIS WORD (release G2). A hand-off with a person's words is staged for his tap. He says in the session's chat to import it: the session's
 // act on his word opens that one staged plan to the link that staged it, and the link records it itself, each record marked as on his word and naming
 // the import. Nothing outside the plan is taken, nothing is opened without his words, and a name that is not staged opens nothing.
 {const third=handoff([{name:'SYNTHETIC-sets-5.glb',kind:'scene_project',label:'scene5',bytes:Buffer.from('glTF SYNTHETIC scene five')},{name:'SYNTHETIC-s05-guide.png',kind:'structural_guide',label:'s05',bytes:image(5),related:['scene5']}],{feedback:[{label:'note5',subject:'s05',reported_by:'SYNTHETIC owner',reported_at:'2026-10-20T19:40:00Z',verbatim:'keep the fence low',at_ms:null,origin_ref:null}]});
  equal(await handoffs().turn(),'waits','staged for his tap');const before=new Set((await sources()).map(s=>s.id)),have=before.size;
  const rq=()=>crypto.randomUUID(),act=async(body,words='Yes, import the fence hand-off now')=>{const id=rq(),r=await asLink(origin+'/api/production-line?project_id='+Y,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({project_id:Y,mode:'pilot',action:'relay_act',event_id:Y+':r:t'+id,expected_revision:await revision(),request_id:id,act:'commit_import',body,his_words:words,said_at:new Date().toISOString()})});return {id,status:r.status,json:await r.json()};};
  equal((await act({name:'SYNTHETIC-not-staged'})).status,404,'a name that is not staged opens nothing');
  equal((await act({name:third},'four')).status,400,'nothing without his words');
  equal((await act({name:third,decision:'approved'})).status,400,'nothing that decides a file');
  const opened=await act({name:third});equal(opened.status,200,'his word opens it: '+JSON.stringify(opened.json).slice(0,200));
  equal([opened.json.name,opened.json.files,opened.json.records,typeof opened.json.plan_sha256],[third,2,1,'string'],'the staged plan, by its hash');
  equal((await (await asLink(origin+'/api/production-line?project_id='+Y+'&request_id='+encodeURIComponent(Y+':r:t'+opened.id))).json()).status,'committed','a lost reply is found by its request ID');
  // A note the plan does not list is refused even while the import is open.
  equal((await post(asLink,{action:'source_note',source_id:sceneId,hash:'b'.repeat(64),text:'SYNTHETIC words not in the plan',at_ms:null,reported_by:'SYNTHETIC owner',external_id:'SYNTHETIC-x'})).status,403,'only what the plan lists');
  equal(await handoffs().turn(),'done','the link imports it on his word');
  ok(said.some(l=>l.includes(third)&&l.includes('recorded by this link')&&l.includes('on the owner\'s word in chat')),'and says so: '+said.slice(-2).join(' | '));
  equal((await sources()).length,have+2,'its two files are recorded');{const two=(await sources()).filter(s=>!before.has(s.id));equal([two.length,two.every(s=>s.available)],[2,true],'and stored');}
  const notes=(await rows("SELECT actor,data FROM production_line_events WHERE project_id=? AND kind='source_note'",Y)).map(e=>[e.actor,JSON.parse(e.data).details]).filter(([actor])=>actor===LINK);
  equal(notes.map(([,d])=>[d.recorded_via,d.rule,d.import.name,d.import.request_id]),[['link','on_his_word',third,opened.id]],'the note is the link\'s, on his word, naming the import');
  const kept=await rows("SELECT act,his_words,done_by FROM production_line_acts WHERE project_id=? AND act='commit_import'",Y);equal(kept,[{act:'commit_import',his_words:'Yes, import the fence hand-off now',done_by:LINK}],'his words are kept with the act');
  const count=said.length;equal(await handoffs().turn(),'done','a second look');equal(said.length,count,'nothing again');
  console.log('PASS: a staged hand-off with a person\'s words is imported by the link once his word in a session\'s chat opens it, each record marked as on his word and naming the import; nothing outside the plan, nothing without his words, and no name that is not staged');}

 // 5. The producer's tool stops on the release lock for anything that writes or spends, and reads as before.
 fs.mkdirSync(lock);
 const tool=(...a)=>spawnSync(process.execPath,[path.join(root,'scripts/production-line/tsdpl.mjs'),...a],{cwd:root,env:{...process.env,TSDPL_RELEASE_LOCK:lock},encoding:'utf8'});
 // Release B adds three: a shot-list change, a superseded file and a restored approval stop the same way.
 for(const command of [['check','S01:reference'],['offer','S01:reference','x.png'],['reopen','S01:reference'],['plan','insert','S01c'],['supersede','S01:clip'],['restore','S01:clip'],['act','set_hold']]){const r=tool(...command,'--dir',path.join(tmp,'tsdpl'));equal(r.status,3,command[0]+' stops during a release');ok(/not started · a release is going out/.test(r.stderr),'and says so');}
 ok(!/release is going out/.test(tool('status','--dir',path.join(tmp,'tsdpl')).stderr),'a read is not stopped');
 fs.rmdirSync(lock);
 console.log('PASS: '+checks+' link hand-off checks; a hand-off of 3D scenes and guides is recorded by the producer\'s own link with no Import tap, each record marked as the token\'s under the guides-only rule; one with a person\'s words, and every hand-off after it, is staged on the Site and the Import page reads it from there as a folder, every copy checked, for his one tap, recorded under his name; a token never reads staged hand-offs back, and a changed plan, an unlisted file or wrong bytes are refused; nothing runs during a release; the server refuses a photo, an unlinked guide, an owner\'s note and bytes the token did not record; the reply is brief; the tool stops on the release lock.');
}finally{sql.resetSqlDatabase?.();try{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:200});}catch(error){if(process.platform!=='win32')throw error;/* Windows keeps the closed database file locked a while; the runner's temp folder is cleared after. */}}
