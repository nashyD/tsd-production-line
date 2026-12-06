// Leads. A person the owner lists works on a commercial only where the owner made
// him its lead, with every act under his own id, and never on what stays the owner's alone; on every other commercial he reads and changes nothing. The real
// migrations, production-line route, upload route and staged route over a disposable SQLite file, with the headers the proxy sets for the owner and for a person.
// Synthetic only. No server, hosted data, credentials or network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import ts from 'typescript';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-leads-'));
const keep=new Set(['TSDPL_FIXTURE_COMMERCIALS','NEXT_PUBLIC_TSDPL_ACCOUNTS','TSDPL_OWNER_EMAIL','TSDPL_OWNER_SUBJECT','TZ','PATH','HOME','TMPDIR','TMP','TEMP','LANG','LC_ALL','SystemRoot']);
for(const name of Object.keys(process.env))if(!keep.has(name))delete process.env[name];
process.env.TSDPL_MEDIA='folder';process.env.TSDPL_DATABASE_URL='file:'+path.join(tmp,'L.db');process.env.TSDPL_MEDIA_DIR=path.join(tmp,'L-media');
process.env.TSDPL_REVIEWERS='Lead@Example.test=Synthetic Lead,other@example.test=Other Person';
globalThis.fetch=async()=>{throw new Error('Network is forbidden in this fixture');};
let checks=0;const equal=(a,b,m)=>{assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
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
const people=load('lib/production-line/people.ts'),sql=load('lib/storage/sql.ts'),api=load('app/api/production-line/route.ts'),uploads=load('app/api/production-line/upload/route.ts'),staging=load('app/api/production-line/staged/route.ts'),leads=load('server/production-line/leads.ts');
// The website spot is open for review (Episode 3 was delivered in release N), so it is the one a lead works on here; Episode 2, delivered, is the other.
const Y='715b3745-ffdf-4635-a5cd-a906dcda20dd',M='f70a89f5-1884-4a58-8ee3-2dbaf44b4e39',host='127.0.0.1:43994',origin='http://'+host;
const LEAD='tsdpl-person:lead@example.test',OTHER='tsdpl-person:other@example.test';
const owner={host,origin,'x-tsdpl-caller':'local','x-tsdpl-user-id':'SYNTHETIC-owner'};
const as=(id,email)=>({host,origin,'x-tsdpl-caller':'person','x-tsdpl-user-id':id,'x-tsdpl-user-email':email});
const lead=as(LEAD,'lead@example.test'),other=as(OTHER,'other@example.test');
const call=async(handlers,who,url,init={})=>{const method=(init.method||'GET').toUpperCase(),headers=new Headers(who);if(init.json!==undefined)headers.set('content-type','application/json');
 const r=await handlers[method](new Request(origin+url,{method,headers,...(init.json!==undefined?{body:JSON.stringify(init.json)}:{})}));let json=null;try{json=await r.json();}catch{/* no body */}return {status:r.status,json};};
const snap=async(who,project=Y)=>call(api,who,'/api/production-line?project_id='+project);
const post=async(who,body,project=Y)=>call(api,who,'/api/production-line?project_id='+project,{method:'POST',json:{project_id:project,mode:'pilot',event_id:project+':'+randomUUID(),...body}});
const revision=async(project=Y)=>(await snap(owner,project)).json.line.revision;

// 1. Who may do what, as the pure rules say.
{
 equal([...people.readPeople(' A@B.co=Ann, nope, c@d.io ').values()],[{id:'tsdpl-person:a@b.co',email:'a@b.co',name:'Ann'},{id:'tsdpl-person:c@d.io',email:'c@d.io',name:'c@d.io'}],'the list reads email=Name entries');
 const may=(m,u)=>people.personMay(m,new URL(u,origin));
 for(const [m,u] of [['GET','/production-line?project_id='+Y],['GET','/production-line/inbox'],['GET','/production-line/import?project_id='+Y],['GET','/api/production-line?project_id='+Y],['POST','/api/production-line'],['PUT','/api/production-line?project_id='+Y+'&asset_id=a'],['GET','/api/production-line/upload?project_id='+Y],['POST','/api/production-line/upload?project_id='+Y],['GET','/api/production-line/push'],['POST','/api/production-line/push'],['GET','/api/production-line/staged?project_id='+Y],['GET','/sign-in/factor-one']])ok(may(m,u),'a person reaches '+m+' '+u);
 for(const [m,u] of [['GET','/production-line/links'],['GET','/production-line/export'],['GET','/production-line/relay?project_id='+Y],['GET','/?project=x'],['GET','/api/production-line?project_id='+Y+'&gate=1'],['GET','/api/production-line?project_id='+Y+'&sources=1'],['GET','/api/production-line?project_id='+Y+'&export=1'],['GET','/api/production-line?project_id='+Y+'&probe=1&relay=1'],['GET','/api/production-line/export?part=index'],['POST','/api/production-line/links'],['POST','/api/production-line/staged'],['POST','/api/production-line/pair'],['DELETE','/api/production-line'],['POST','/mcp'],['GET','/api/state']])ok(!may(m,u),'a person never reaches '+m+' '+u);
 const r=(caller,id,lead)=>people.roleOf(new Request(origin,{headers:{...(caller?{'x-tsdpl-caller':caller}:{}),...(id?{'x-tsdpl-user-id':id}:{})}}),lead);
 equal([r('owner','x',null),r('local','x',LEAD),r('link','tsdpl-link:a',null),r('person',LEAD,LEAD),r('person',OTHER,LEAD),r('person',LEAD,null),r(null,'x',null),r('person',null,LEAD)],['owner','owner','link','lead','viewer','viewer','none','none'],'roles');
 for(const a of ['set_rollout','set_lead','configure','set_allocation','end_allocation','relay_reopen','relay_plan','relay_restore'])ok(!people.leadMay(a),'a lead never '+a);
 for(const a of ['review','note','set_rules','set_hold','skip_step','place_existing','register','keep_approvals','accept_upscaled_finals','tap_plan','move_to_frames','record_source','withdraw_approval','upload'])ok(people.leadMay(a),'a lead may '+a);
}

// 2. Before the owner makes anyone a lead: a person reads every commercial and changes none.
{
 const seen=await snap(owner);equal(seen.status,200,'owner reads');equal(seen.json.lead,null,'The owner leads it');equal(seen.json.people,[{id:LEAD,name:'Synthetic Lead'},{id:OTHER,name:'Other Person'}],'the people the owner may choose from');
 equal((await snap(lead)).status,200,'a person reads a commercial');
 const rules=await post(lead,{action:'set_rules',expected_revision:await revision(),changes:{lessons:{on:true}},confirm_old_relay:true});equal([rules.status,rules.json.error],[403,people.VIEW_ONLY],'a person who leads nothing changes nothing');
 equal((await post(lead,{action:'set_lead',person_id:LEAD})).status,403,'a person never makes himself the lead');
 for(const q of ['gate=1','sources=1','export=1','probe=1&relay=1'])equal((await call(api,lead,'/api/production-line?project_id='+Y+'&'+q)).status,403,'a person never reads '+q);
}

// 3. The owner's tap makes the lead, once per request, and refuses someone not on his list.
{
 const id=Y+':'+randomUUID(),body={project_id:Y,mode:'pilot',event_id:id,action:'set_lead',person_id:LEAD};
 const first=await call(api,owner,'/api/production-line?project_id='+Y,{method:'POST',json:body});equal([first.status,first.json.lead,first.json.saved],[200,{person_id:LEAD,name:'Synthetic Lead'},true],'The owner makes the lead');
 equal(first.json.people.length,2,'the reply carries the people');
 const again=await call(api,owner,'/api/production-line?project_id='+Y,{method:'POST',json:body});equal([again.status,again.json.saved],[200,false],'the same tap sent again saves once');
 equal((await post(owner,{action:'set_lead',person_id:LEAD})).status,409,'a lead already in place is not set again');
 equal((await post(owner,{action:'set_lead',person_id:'tsdpl-person:stranger@example.test'})).status,400,'someone not on the list is refused');
 equal((await post(owner,{action:'set_lead',person_id:LEAD,extra:1})).status,400,'the request is read exactly');
 const noOrigin=await call(api,{...owner,origin:'https://other.example'},'/api/production-line?project_id='+Y,{method:'POST',json:{project_id:Y,mode:'pilot',event_id:Y+':'+randomUUID(),action:'set_lead',person_id:null}});equal(noOrigin.status,403,'only from his own page');
 equal((await snap(lead)).json.lead,{person_id:LEAD,name:'Synthetic Lead'},'every snapshot names the lead');
 equal(await leads.leads(),{[Y]:LEAD},'the home page reads every lead at once');
 const card=(await call(api,owner,'/api/production-line?overview=1')).json.commercials.find(c=>c.project_id===Y);equal(card?.lead,{person_id:LEAD,name:'Synthetic Lead'},'the home page card names the lead');
}

// 4. The lead works on his commercial, under his own id. What stays the owner's stays the owner's, and another person still changes nothing.
{
 const saved=await post(lead,{action:'set_rules',expected_revision:await revision(),changes:{lessons:{on:true}},confirm_old_relay:true});equal(saved.status,200,'the lead saves the rules of his commercial: '+JSON.stringify(saved.json?.error||''));
 const events=(await sql.sqlDatabase().prepare("SELECT actor,kind FROM production_line_events WHERE project_id=? AND kind='set_rules'").bind(Y).all()).results;
 ok(events.length===1&&events[0].actor===LEAD,'his act is recorded under his own id, never the owner\'s: '+JSON.stringify(events));
 for(const action of ['set_rollout','set_allocation','end_allocation','configure','relay_reopen','set_lead']){const out=await post(lead,{action,expected_revision:await revision()});equal([out.status,out.json.error],[403,people.OWNER_ONLY],'a lead never '+action);}
 const elsewhere=await post(lead,{action:'set_rules',expected_revision:await revision(M),changes:{lessons:{on:true}},confirm_old_relay:true},M);equal([elsewhere.status,elsewhere.json.error],[403,people.VIEW_ONLY],'a lead changes nothing on a commercial he does not lead');
 const notHim=await post(other,{action:'set_rules',expected_revision:await revision(),changes:{lessons:{on:false}},confirm_old_relay:true});equal([notHim.status,notHim.json.error],[403,people.VIEW_ONLY],'another person changes nothing on it');
 const byte=await call(api,other,'/api/production-line?project_id='+Y+'&asset_id=nothing',{method:'PUT'});equal(byte.status,403,'another person sends no bytes to it');
 const sign=await call(uploads,other,'/api/production-line/upload?project_id='+Y+'&asset_id=nothing');equal([sign.status,sign.json.error],[403,people.VIEW_ONLY],'another person gets no upload address for it');
 const mine=await call(uploads,lead,'/api/production-line/upload?project_id='+Y+'&asset_id=nothing');ok(mine.status!==403,'the lead is let through to his own commercial\'s upload address (then the file is checked as for the owner): '+mine.status);
 equal((await call(staging,lead,'/api/production-line/staged?project_id='+Y)).status,200,'the lead reads his commercial\'s staged hand-offs');
 equal((await call(staging,other,'/api/production-line/staged?project_id='+Y)).status,403,'another person does not');
 equal((await call(staging,lead,'/api/production-line/staged?project_id='+M)).status,403,'nor does the lead on a commercial he does not lead');
}

// 5. The owner takes it back, or takes the person off his list: the person leads nothing again.
{
 equal((await post(owner,{action:'set_lead',person_id:null})).status,200,'The owner leads it again');
 equal((await post(lead,{action:'set_rules',expected_revision:await revision(),changes:{lessons:{on:false}},confirm_old_relay:true})).status,403,'the former lead changes nothing');
 equal((await post(owner,{action:'set_lead',person_id:LEAD})).status,200,'The owner makes him the lead once more');
 process.env.TSDPL_REVIEWERS='other@example.test=Other Person';
 equal(await leads.leadOf(Y),null,'a person off the list leads nothing, whatever the history says');
 equal((await snap(owner)).json.lead,null,'and the page says the owner leads it');
 const rows=(await sql.sqlDatabase().prepare('SELECT person_id,set_by FROM production_line_leads WHERE project_id=? ORDER BY set_at,id').bind(Y).all()).results;
 equal(rows.map(r=>[r.person_id,r.set_by]),[[LEAD,'SYNTHETIC-owner'],['','SYNTHETIC-owner'],[LEAD,'SYNTHETIC-owner']],'every change stays in the history, with who set it');
}
fs.rmSync(tmp,{recursive:true,force:true});
console.log('PASS: '+checks+' lead checks; a person the owner lists works on a commercial only where the owner made him its lead, under his own id, and never on what stays the owner\'s alone; elsewhere he reads and changes nothing; the owner\'s tap sets and takes back a lead once per request, from his own page; the history keeps every change');
