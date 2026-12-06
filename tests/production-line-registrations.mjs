// Registering a commercial without a release: a session drafts one on the owner's words as an act its link carries, the Site keeps the draft
// and opens nothing, and only his own signed-in tap approves it. Pure rules first, then the real route over a disposable SQLite file with the real migrations.
// No server, hosted data, credentials or network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import ts from 'typescript';
import {importTs} from '../scripts/production-line/load-ts.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),done=[];
const GOOD={title:'Dr. Reed · Around Town · The Parade',owner:'Sam Rivera',speech_required:true,shots:[{id:'S1',title:'The float'},{id:'S2a',title:'The wave'},{id:'S2b',title:'Candy'}]};

// 1. THE RULE, pure: what a draft may hold, and what an approved one gives.
{const R=await importTs(path.join(root,'lib/production-line/registrations.ts')),O=await importTs(path.join(root,'lib/production-line/rollout.ts'));
 assert.deepEqual(R.validateDraft(GOOD),{draft:GOOD,errors:[]});
 const bad=[[null,/one object/],[{...GOOD,extra:1},/extra is not part/],[{title:'x'},/missing owner, speech_required, shots/],[{...GOOD,title:'See <b>this</b>'},/plain words/],[{...GOOD,title:' padded'},/no space at either end/],
  [{...GOOD,title:'two\nlines'},/one line/],[{...GOOD,title:'see https://example.com'},/plain words/],[{...GOOD,owner:'Owner assignment pending'},/name the person/],[{...GOOD,speech_required:'yes'},/true or false/],
  [{...GOOD,shots:[]},/1 to 40 shots/],[{...GOOD,shots:Array.from({length:41},(_,i)=>({id:'S'+i,title:'T'}))},/1 to 40 shots/],[{...GOOD,shots:[{id:'S1',title:'A'},{id:'s1',title:'B'}]},/named twice/],
  [{...GOOD,shots:[{id:'-S1',title:'A'}]},/letters, digits and hyphens/],[{...GOOD,shots:[{id:'S1',title:'A',extra:1}]},/and nothing else/],[{...GOOD,title:'x'.repeat(121)},/1 to 120/]];
 for(const [raw,pattern] of bad){const out=R.validateDraft(raw);assert.equal(out.draft,null,JSON.stringify(raw));assert.ok(out.errors.some(e=>pattern.test(e)),JSON.stringify(out.errors));}
 assert.deepEqual(R.draftBodyFaults({registration:GOOD}),[]);assert.deepEqual(R.draftBodyFaults({registration:GOOD,revises:null}),[]);
 assert.match(R.draftBodyFaults({registration:GOOD,revises:'nope'})[0],/the id of the draft he sent back/);assert.match(R.draftBodyFaults({registration:GOOD,project_id:'x'})[0],/not part of a draft/);
 assert.equal(R.linesFault(['Rename S2b to The candy']),null);assert.match(R.linesFault([]),/1 to 6 lines/);assert.match(R.linesFault(Array(7).fill('x')),/1 to 6 lines/);assert.match(R.linesFault(['<b>x</b>']),/plain words/);
 // The policy an approved draft gives, and the list it joins. A row never stands in for a commercial the release names.
 const policy=O.registeredPolicy(GOOD,'Please get these clips on the PL','2026-11-04T13:24:30Z');
 assert.deepEqual(policy,{ceiling:'review',default_stage:'review',validation:false,title:GOOD.title,one_animatic:O.ONE_ANIMATIC_WORDS,setup:{owner:'Sam Rivera',speech_required:true,his_words:'Please get these clips on the PL',said_at:'2026-11-04T13:24:30Z',shots:GOOD.shots}});
 const NEW='11111111-2222-4333-8444-555555555555',CODE='715b3745-ffdf-4635-a5cd-a906dcda20dd',before=O.listedIds();
 assert.equal(O.policyFor(NEW),null);O.useRegistered({[NEW]:policy,[CODE]:{...policy,title:'An impostor'}});
 assert.deepEqual(O.policyFor(NEW),policy);assert.notEqual(O.policyFor(CODE).title,'An impostor','a registered row never stands in for a commercial the release names');
 assert.deepEqual(O.listedIds(),[...before,NEW]);assert.equal(O.registeredOnSite(NEW),true);assert.equal(O.registeredOnSite(CODE),false);
 assert.equal(O.eventIdAllowed(NEW,NEW+':x'),true);assert.equal(O.eventIdAllowed(NEW,CODE+':x'),false);
 O.useRegistered({});assert.equal(O.policyFor(NEW),null);assert.deepEqual(O.listedIds(),before);
 // Builder requests #44 and #45: a Site registration's review starts at his approval, a listed one's when its release went live, and his Delivered tap on a
 // Site registration reads as delivered. Only a registration that is listed reads as delivered, and never one the release names.
 assert.equal(O.registeredPolicy(GOOD,'w','2026-11-04T13:24:30Z','2026-11-05T14:00:00.000Z').review_since,'2026-11-05T14:00:00.000Z');
 for(const [code,at] of [['745abb9a-6845-4a8b-8dd0-c68cd081cc7f','2026-11-03T14:00:00-05:00'],['715b3745-ffdf-4635-a5cd-a906dcda20dd','2026-10-25T18:17:00-04:00'],['c9750533-652a-43e2-9205-08a213938195','2026-11-04T10:24:00-05:00']])assert.equal(O.policyFor(code).review_since,at,code);
 const STRAY='22222222-2222-4333-8444-555555555555';
 O.useRegistered({[NEW]:policy},{[NEW]:{on:'2026-11-05T15:00:00Z',his_words:O.DELIVERED_TAP_WORDS},[CODE]:{on:'x',his_words:'x'},[STRAY]:{on:'x',his_words:'x'}});
 assert.equal(O.deliveredOf(NEW).on,'2026-11-05T15:00:00Z');assert.equal(O.deliveredOf(CODE),null,'a commercial the release names is never delivered by a row');assert.equal(O.deliveredOf(STRAY),null,'only a listed registration reads as delivered');
 O.useRegistered({});assert.equal(O.deliveredOf(NEW),null);
 const Reg=await importTs(path.join(root,'lib/production-line/registrations.ts'));assert.deepEqual([...Reg.CLOSE_AS],['taken_back','delivered']);
 const A=await importTs(path.join(root,'lib/production-line/acts.ts'));
 assert.equal(A.isAct('draft_registration'),true);assert.equal(A.isAct('withdraw_registration'),true);assert.equal(A.isAct('decide_registration'),false,'approving a commercial is his alone, never an act');
 assert.deepEqual(A.ACTS.draft_registration.undo({},{registration_id:NEW,state:'draft'},{}),{act:'withdraw_registration',body:{registration_id:NEW}});assert.equal(A.ACTS.draft_registration.undo({},{registration_id:NEW,state:'approved'},{}),null);
 assert.equal(A.actSummary('draft_registration',{registration:GOOD}),'A new commercial drafted "'+GOOD.title+'"');
 done.push('a draft is read whole or refused with its reasons; an approved one gives a commercial in review on one Animatic with its shot list and his words, joins the list after the release\'s own, and never stands in for one the release names; drafting is an act and approving is not');}

// 2. THE ROUTE, over SQLite, as the proxy hands it a producer token, a listed person and the owner.
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-registrations-'));
const keep=new Set(['TSDPL_FIXTURE_COMMERCIALS','NEXT_PUBLIC_TSDPL_ACCOUNTS','TSDPL_OWNER_EMAIL','TSDPL_OWNER_SUBJECT','TZ','PATH','HOME','TMPDIR','TMP','TEMP','LANG','LC_ALL','SystemRoot']);
for(const name of Object.keys(process.env))if(process.platform==='win32'?/^(TSDPL_|TURSO_|BLOB_|CLERK_|NEXT_PUBLIC_CLERK|VERCEL|GITHUB_TOKEN)/i.test(name)&&!keep.has(name):!keep.has(name))delete process.env[name];
process.env.TSDPL_MEDIA='folder';process.env.TSDPL_DATABASE_URL='file:'+path.join(tmp,'A.db');process.env.TSDPL_MEDIA_DIR=path.join(tmp,'A-media');process.env.TSDPL_REVIEWERS='casey@example.com=Casey Synthetic';
globalThis.fetch=async()=>{throw new Error('Network is forbidden in this fixture');};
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
const sql=load('lib/storage/sql.ts'),api=load('app/api/production-line/route.ts'),tokens=load('lib/production-line/link-tokens.ts'),store=load('server/production-line/registration-store.ts'),rollout=load('lib/production-line/rollout.ts');
const Y='715b3745-ffdf-4635-a5cd-a906dcda20dd',host='127.0.0.1:43995',origin='http://'+host,OWNER='SYNTHETIC-owner';
const {token}=await tokens.issueLinkToken('SYNTHETIC Mac',[Y],OWNER);
const LINK='tsdpl-link:'+token.id,linkHeaders=projects=>({host,'x-tsdpl-caller':'link','x-tsdpl-user-id':LINK,'x-tsdpl-user-full-name':encodeURIComponent('SYNTHETIC Mac'),'x-tsdpl-link-projects':projects.join(',')});
const ownerHeaders={host,origin,'x-tsdpl-caller':'local','x-tsdpl-user-id':OWNER},noOrigin={host,'x-tsdpl-caller':'local','x-tsdpl-user-id':OWNER};
const personHeaders={host,origin,'x-tsdpl-caller':'person','x-tsdpl-user-id':'tsdpl-person:casey@example.com','x-tsdpl-user-email':'casey@example.com'};
const routed=who=>async(url,init={})=>{const headers=new Headers(init.headers||{});for(const [k,v] of Object.entries(typeof who==='function'?who():who))headers.set(k,v);const method=(init.method||'GET').toUpperCase();return api[method](new Request(url,{method,headers,...(init.body!==undefined&&method!=='GET'?{body:init.body,duplex:'half'}:{})}));};
const asLink=routed(()=>linkHeaders([Y])),asOwner=routed(ownerHeaders),db=sql.sqlDatabase(),rows=async(q,...a)=>(await db.prepare(q).bind(...a).all()).results;
const read=async(who,query)=>{const r=await who(origin+'/api/production-line?'+new URLSearchParams(query));return {status:r.status,json:await r.json()};};
const snap=async(p=Y)=>(await read(asOwner,{project_id:p})).json;
const send=async(who,body,p=Y)=>{const r=await who(origin+'/api/production-line?project_id='+p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return {status:r.status,json:await r.json()};};
const WORDS='Yes to the shot list as listed.';
const act=async(name,body,{who=asLink,id=crypto.randomUUID()}={})=>({id,...await send(who,{project_id:Y,mode:'pilot',action:'relay_act',event_id:Y+':r:t'+id,expected_revision:(await snap()).line.revision,request_id:id,act:name,body,his_words:WORDS,said_at:'2026-11-04T13:24:30Z'})});
const decide=async(who,body)=>send(who,{project_id:Y,mode:'pilot',action:'decide_registration',event_id:Y+':'+crypto.randomUUID(),...body});
try{
 assert.ok((await snap()).line.shots.length>0,'The website spot is set up at review');
 // A draft on his words: kept with its words and the Mac that carried it, and given an id by the Site.
 const first=await act('draft_registration',{registration:GOOD});assert.equal(first.status,200,JSON.stringify(first.json));
 const id=first.json.registration_id;assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);assert.deepEqual([first.json.version,first.json.state],[1,'draft']);
 const kept=await rows('SELECT * FROM production_line_registrations WHERE project_id=?',id);
 assert.deepEqual(kept.map(r=>[r.version,r.state,r.via,r.token_id,r.drafted_by,r.drafted_label,r.his_words,r.said_at,JSON.parse(r.draft).title]),[[1,'draft',Y,token.id,LINK,'SYNTHETIC Mac',WORDS,'2026-11-04T13:24:30Z',GOOD.title]]);
 assert.equal((await rows("SELECT COUNT(*) AS n FROM production_line_acts WHERE act='draft_registration' AND his_words=?",WORDS)).at(0).n,1,'the act is recorded with his words');
 // The same act sent again is the same draft; a draft gates nothing: the new id is refused everywhere and is not on any list.
 const again=await send(asLink,{project_id:Y,mode:'pilot',action:'relay_act',event_id:Y+':r:t'+first.id,expected_revision:(await snap()).line.revision,request_id:first.id,act:'draft_registration',body:{registration:GOOD},his_words:WORDS,said_at:'2026-11-04T13:24:30Z'});
 assert.ok(again.status===200||again.status===409,JSON.stringify(again.json));assert.equal((await rows('SELECT COUNT(*) AS n FROM production_line_registrations')).at(0).n,1,'sent again, never a second draft');
 assert.equal((await read(asOwner,{project_id:id})).status,403,'an undecided draft opens nothing');
 assert.equal((await read(routed(linkHeaders([Y,id])),{project_id:id,gate:'1'})).status,403);
 const home=(await read(asOwner,{overview:'1'})).json;assert.ok(!home.commercials.some(c=>c.project_id===id));
 assert.deepEqual(home.registrations.map(r=>[r.project_id,r.version,r.state,r.via,r.via_title,r.drafted_by,r.draft.title]),[[id,1,'draft',Y,'Sample · Website spot · The Walk','SYNTHETIC Mac',GOOD.title]],'the home page lists it as waiting on him');
 // The Mac reads its own drafts through the commercial it drafted them through.
 const listed=await read(asLink,{project_id:Y,registrations:'1'});assert.equal(listed.status,200);assert.deepEqual(listed.json.registrations.map(r=>[r.project_id,r.state]),[[id,'draft']]);
 const other=await tokens.issueLinkToken('SYNTHETIC other Mac',[Y],OWNER),asOther=routed({host,'x-tsdpl-caller':'link','x-tsdpl-user-id':'tsdpl-link:'+other.token.id,'x-tsdpl-link-projects':Y});
 assert.deepEqual((await read(asOther,{project_id:Y,registrations:'1'})).json.registrations,[],'another Mac reads none of this Mac\'s drafts');
 // Nobody but the owner decides: not a Mac, not an act, not a listed person, and not his page without its own Origin.
 assert.equal((await decide(asLink,{registration_id:id,version:1,decision:'approved'})).status,403);
 const asAct=await act('decide_registration',{registration_id:id,version:1,decision:'approved'});assert.equal(asAct.status,400);assert.match(asAct.json.error,/no act a session may do on his word/);
 assert.equal((await decide(routed(personHeaders),{registration_id:id,version:1,decision:'approved'})).status,403);
 assert.equal((await decide(routed(noOrigin),{registration_id:id,version:1,decision:'approved'})).status,403);
 assert.equal((await rows('SELECT state FROM production_line_registrations WHERE project_id=?',id)).at(0).state,'draft','nothing decided it');
 // He sends it back with a line; the Mac reads his line; a revised draft names the one he sent back, as version 2.
 assert.equal((await decide(asOwner,{registration_id:id,version:1,decision:'changes_requested'})).status,400,'a request for changes says what');
 const back=await decide(asOwner,{registration_id:id,version:1,decision:'changes_requested',lines:['Rename S2b to The candy toss']});assert.equal(back.status,200,JSON.stringify(back.json));assert.deepEqual(back.json.registrations,[]);
 assert.deepEqual((await read(asLink,{project_id:Y,registrations:'1'})).json.registrations.map(r=>[r.state,r.lines]),[['changes_requested',['Rename S2b to The candy toss']]]);
 const fixed={...GOOD,shots:[GOOD.shots[0],GOOD.shots[1],{id:'S2b',title:'The candy toss'}]};
 assert.equal((await act('draft_registration',{registration:fixed,revises:crypto.randomUUID()})).status,404,'a revision names a draft of this commercial');
 const second=await act('draft_registration',{registration:fixed,revises:id});assert.equal(second.status,200,JSON.stringify(second.json));assert.deepEqual([second.json.registration_id,second.json.version],[id,2]);
 assert.equal((await act('draft_registration',{registration:fixed,revises:id})).status,409,'one revision at a time');
 assert.equal((await decide(asOwner,{registration_id:id,version:1,decision:'approved'})).status,409,'an approval names the version he read');
 // He approves it: listed at once, open in review on one Animatic with its shot list saved once by the release with his words, and the Mac may link to it.
 const yes=await decide(asOwner,{registration_id:id,version:2,decision:'approved'});assert.equal(yes.status,200,JSON.stringify(yes.json));assert.deepEqual([yes.json.state,yes.json.linked_mac],['approved','SYNTHETIC Mac']);
 const stamped=(await rows('SELECT state,decided_by,decided_at FROM production_line_registrations WHERE project_id=? AND version=2',id)).at(0);assert.deepEqual([stamped.state,stamped.decided_by],['approved',OWNER]);assert.ok(stamped.decided_at);
 assert.deepEqual(JSON.parse((await rows('SELECT projects FROM production_line_link_tokens WHERE id=?',token.id)).at(0).projects),[Y,id],'the drafting Mac\'s token names the new commercial');
 assert.deepEqual(JSON.parse((await rows('SELECT projects FROM production_line_link_tokens WHERE id=?',other.token.id)).at(0).projects),[Y],'no other token changes');
 const opened=await read(asOwner,{project_id:id});assert.equal(opened.status,200,JSON.stringify(opened.json).slice(0,300));
 assert.deepEqual([opened.json.rollout.stage,opened.json.line.owner,opened.json.line.speech_required,opened.json.line.shots.map(s=>[s.id,s.title]),opened.json.line.one_animatic?.moved_by],['review','Sam Rivera',true,fixed.shots.map(s=>[s.id,s.title]),'release:layout']);
 const configured=await rows("SELECT id,actor,data FROM production_line_events WHERE project_id=? AND kind='configure'",id);
 assert.deepEqual(configured.map(e=>[e.id,e.actor]),[[id+':registration-setup','release:registration']]);assert.deepEqual([JSON.parse(configured[0].data).details.his_words,JSON.parse(configured[0].data).details.said_at],[WORDS,'2026-11-04T13:24:30Z']);
 assert.equal((await rows('SELECT data FROM projects WHERE id=?',id)).map(r=>JSON.parse(r.data).title).at(0),GOOD.title,'its project record is made with its title');
 assert.equal((await read(routed(linkHeaders([Y,id])),{project_id:id,gate:'1'})).status,200,'the Mac that drafted it reads its gate');
 const after=(await read(asOwner,{overview:'1'})).json;assert.ok(after.commercials.some(c=>c.project_id===id),'the home page lists it');assert.ok(!('registrations' in after),'nothing waits on him');
 assert.equal((await decide(asOwner,{registration_id:id,version:2,decision:'approved'})).status,409,'approved once');
 assert.equal(rollout.registeredOnSite(id),true);assert.deepEqual(store.KEEP_MS,15000);
 // A draft he has not decided is withdrawn by the session on his word, or by his Undo of the act; three undecided drafts through one commercial is the most.
 const third=await act('draft_registration',{registration:{...GOOD,title:'Draft three'}});assert.equal(third.status,200);
 const gone=await act('withdraw_registration',{registration_id:third.json.registration_id});assert.equal(gone.status,200,JSON.stringify(gone.json));assert.equal(gone.json.state,'withdrawn');
 const fourth=await act('draft_registration',{registration:{...GOOD,title:'Draft four'}}),fifth=await act('draft_registration',{registration:{...GOOD,title:'Draft five'}}),sixth=await act('draft_registration',{registration:{...GOOD,title:'Draft six'}});
 assert.deepEqual([fourth.status,fifth.status,sixth.status],[200,200,200]);const seventh=await act('draft_registration',{registration:{...GOOD,title:'Draft seven'}});assert.equal(seventh.status,422);assert.match(seventh.json.error,/3 drafts that wait on him/);
 const undone=await send(asOwner,{project_id:Y,mode:'pilot',action:'undo_act',event_id:Y+':'+crypto.randomUUID(),expected_revision:(await snap()).line.revision,request_id:fourth.id});assert.equal(undone.status,200,JSON.stringify(undone.json).slice(0,300));
 assert.equal((await rows('SELECT state FROM production_line_registrations WHERE project_id=?',fourth.json.registration_id)).at(0).state,'withdrawn','his Undo withdraws the draft');
 // A draft is refused whole, with its reasons, and nothing is kept.
 const refused=await act('draft_registration',{registration:{...GOOD,shots:[]}});assert.equal(refused.status,400);assert.match(refused.json.error,/1 to 40 shots/);
 // 3. TAKE BACK AND DELIVERED, and when a registered commercial's review starts.
 const close=async(who,p,body)=>send(who,{project_id:p,mode:'pilot',action:'close_registration',event_id:p+':'+crypto.randomUUID(),...body},p);
 assert.equal((await read(routed(linkHeaders([Y,id])),{project_id:id,gate:'1'})).json.review_since,new Date(stamped.decided_at).toISOString(),'a Site registration enters review at his approval');
 assert.equal((await read(asLink,{project_id:Y,gate:'1'})).json.review_since,new Date('2026-10-25T18:17:00-04:00').toISOString(),'a listed one enters review when its release went live');
 assert.deepEqual((await read(asOwner,{project_id:id,rollout:'1'})).json.registration,{version:2,state:'approved',approved_at:stamped.decided_at,offered:false});
 assert.ok(!('registration' in (await read(asOwner,{project_id:Y,rollout:'1'})).json),'a commercial the release names has no Site registration');
 // Only his own tap takes one back or delivers it: not a Mac, an act, a listed person or a request without his page's Origin.
 assert.equal((await close(routed(linkHeaders([Y,id])),id,{version:2,as:'taken_back'})).status,403);
 const closeAct=await act('close_registration',{version:2,as:'taken_back'});assert.equal(closeAct.status,400);assert.match(closeAct.json.error,/no act a session may do on his word/);
 assert.equal((await close(routed(personHeaders),id,{version:2,as:'taken_back'})).status,403);
 assert.equal((await close(routed(noOrigin),id,{version:2,as:'taken_back'})).status,403);
 assert.equal((await close(asOwner,id,{version:1,as:'taken_back'})).status,409,'it names the version he approved');
 assert.equal((await close(asOwner,Y,{version:1,as:'taken_back'})).status,404,'a commercial the release names is not taken back here');
 // Taken back only while nothing is offered on it, checked in the statement that takes it back.
 await db.prepare("UPDATE production_lines SET data=json_set(data,'$.versions',json('[{\"id\":\"SYNTHETIC-version\"}]')) WHERE project_id=?").bind(id).run();
 const busy=await close(asOwner,id,{version:2,as:'taken_back'});assert.equal(busy.status,409);assert.match(busy.json.error,/Something is already offered/);
 assert.equal((await read(asOwner,{project_id:id,rollout:'1'})).json.registration.offered,true);
 await db.prepare("UPDATE production_lines SET data=json_set(data,'$.versions',json('[]')) WHERE project_id=?").bind(id).run();
 const taken=await close(asOwner,id,{version:2,as:'taken_back'});assert.equal(taken.status,200,JSON.stringify(taken.json));assert.deepEqual([taken.json.state,taken.json.unlinked_macs],['taken_back',1]);
 const closedRow=(await rows('SELECT state,closed_by,closed_at FROM production_line_registrations WHERE project_id=? AND version=2',id)).at(0);assert.deepEqual([closedRow.state,closedRow.closed_by],['taken_back',OWNER]);assert.ok(closedRow.closed_at);
 assert.deepEqual(JSON.parse((await rows('SELECT projects FROM production_line_link_tokens WHERE id=?',token.id)).at(0).projects),[Y],'the drafting Mac\'s token no longer names it');
 assert.equal((await read(asOwner,{project_id:id})).status,403,'taken back, it is not listed');assert.equal((await read(routed(linkHeaders([Y,id])),{project_id:id,gate:'1'})).status,403);
 assert.ok(!(await read(asOwner,{overview:'1'})).json.commercials.some(c=>c.project_id===id));assert.equal(rollout.registeredOnSite(id),false);
 assert.equal((await rows('SELECT COUNT(*) AS n FROM production_lines WHERE project_id=?',id)).at(0).n,1,'its record stays');assert.equal((await rows('SELECT COUNT(*) AS n FROM projects WHERE id=?',id)).at(0).n,1,'its project stays');
 assert.deepEqual((await read(asLink,{project_id:Y,registrations:'1'})).json.registrations.filter(r=>r.project_id===id).map(r=>r.state),['taken_back'],'the Mac reads that he took it back');
 // Delivered: still listed, and read exactly as a delivered commercial is.
 const five=fifth.json.registration_id;assert.equal((await decide(asOwner,{registration_id:five,version:1,decision:'approved'})).status,200);
 const delivered=await close(asOwner,five,{version:1,as:'delivered'});assert.equal(delivered.status,200,JSON.stringify(delivered.json));assert.equal(delivered.json.state,'delivered');
 assert.equal(rollout.deliveredOf(five)?.his_words,rollout.DELIVERED_TAP_WORDS);
 const shown=await read(asOwner,{project_id:five});assert.equal(shown.status,200,JSON.stringify(shown.json).slice(0,300));assert.deepEqual([shown.json.rollout.stage,!!shown.json.rollout.delivered],['intake',true]);
 assert.equal((await read(asOwner,{overview:'1'})).json.commercials.find(c=>c.project_id===five)?.delivered,true,'his home page lists it as Delivered');
 assert.equal((await close(asOwner,five,{version:1,as:'taken_back'})).status,423,'a delivered commercial takes no write, a take-back included');
 // A stage row, once written, is the review start that counts.
 const move=async stage=>send(asOwner,{project_id:Y,mode:'pilot',action:'set_rollout',event_id:rollout.rolloutEventPrefix(Y)+crypto.randomUUID(),expected_rollout_revision:(await read(asOwner,{project_id:Y,rollout:'1'})).json.rollout.revision,stage,reason:'Synthetic stage move'});
 assert.equal((await move('intake')).status,200);assert.equal((await move('review')).status,200);
 const moved=(await rows('SELECT updated_at FROM production_line_rollout WHERE project_id=?',Y)).at(0).updated_at;
 assert.equal((await read(asLink,{project_id:Y,gate:'1'})).json.review_since,new Date(moved).toISOString(),'a stage row wins');
 done.push('a Site registration enters review at his approval and a listed one when its release went live, until a stage row says otherwise; only his own signed-in tap takes one back or marks it Delivered; a take-back is refused once anything is offered on it, takes it off the list, and the drafting Mac\'s token loses it while its record and project stay; Delivered keeps it listed and reads as delivered, closed to every write');
 done.push('a draft on his words is kept with the Mac that carried it, opens nothing and is listed on his home page; the Mac reads its own drafts; no Mac, act, listed person or Origin-less request decides one; his request for changes reaches the Mac, a revision is version 2, and his approval lists it at once, opens it in review on one Animatic with its shot list saved once with his words, makes its record and lets that Mac alone reach it; a draft is withdrawn by the session or his Undo, three undecided at once is the most, and a bad one is refused whole');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
console.log('PASS: registering a commercial without a release. '+done.join('; ')+'.');
