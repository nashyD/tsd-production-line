// ACTS ON HIS WORD. The producer should not have to open the production line to change settings or menus.
// The shared rule (lib/production-line/acts.ts) and then the real migrations and production-line route over a
// disposable SQLite file, with a producer token's headers and the owner's as the proxy sets them. An act of his page is done by the session's link on his
// words: refused without them, refused when it would decide a file, refused on another commercial; recorded as on his word with his words beside it,
// listed for his page, undone with one tap of his where it can be put back and only within 72 hours, and capped per hour. Approving, taking an approval
// back and pairing are never acts. Synthetic only. No server, hosted data, credentials or network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import ts from 'typescript';
import {importTs} from '../scripts/production-line/load-ts.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const done=[];

// 1. THE SHARED RULE, pure.
const A=await importTs('lib/production-line/acts.ts');
{const id='00000000-0000-4000-8000-000000000001',now=Date.parse('2026-10-25T12:00:00Z'),P='p-1';
 const file=(more={})=>({format:'tsdpl-request.v1',kind:'act',id,at:'2026-10-25T11:59:00Z',project_id:P,act:'set_hold',body:{steps:['S1:clip'],reason:'Waiting on the client'},his_words:'Hold S1 until the client calls back',said_at:'2026-10-25T11:58:00Z',...more});
 const good=A.readActFile(file(),P,now);assert.ok('request' in good,JSON.stringify(good));assert.deepEqual(good.request,{id,act:'set_hold',body:{steps:['S1:clip'],reason:'Waiting on the client'},his_words:'Hold S1 until the client calls back',said_at:'2026-10-25T11:58:00Z'});
 for(const [more,why] of [[{extra:1},/carries format, kind, id/],[{project_id:'p-2'},/another commercial/],[{act:'approve'},/no act a session may do on his word\. Approving, taking back an approval and pairing a computer are his alone/],[{act:'review'},/his alone/],
  [{body:{steps:['S1:clip'],reason:'x',decision:'approved'}},/leave out decision/],[{body:{scopes:['all']}},/leave out scopes/],[{body:{watched_entire:true}},/leave out watched_entire/],[{body:{expected_revision:4}},/leave out expected_revision/],[{body:[]},/one object/],
  [{his_words:'four'},/5 to 500/],[{his_words:'Hold it\nnow please'},/one line/],[{his_words:'Hold it <b>now</b> please'},/no markup/],[{said_at:'yesterday'},/ISO time/],[{said_at:'2026-10-25T12:30:00Z'},/not come yet/],[{id:'x'},/its own id/],[{at:'soon'},/the time the tool wrote/],[{format:'v0'},/not an act request/]])
  {const read=A.readActFile(file(more),P,now);assert.ok('refuse' in read,JSON.stringify(more));assert.match(read.refuse.join('. '),why,JSON.stringify(more));}
 assert.ok('refuse' in A.readActFile(file({body:{reason:'x'.repeat(A.ACT_LIMITS.body_bytes)}}),P,now),'a body over the limit');
 // The envelope the relay sends, under the relay's t and the request's own id, and the act it unwraps to.
 const env={project_id:P,mode:'pilot',action:'relay_act',event_id:A.actEventId(P,id),expected_revision:7,request_id:id,act:'set_hold',body:{steps:['S1:clip'],reason:'Waiting'},his_words:'Hold S1 until the client calls back',said_at:'2026-10-25T11:58:00Z'};
 assert.equal(A.actEventId(P,id),P+':r:t'+id);assert.ok('request' in A.readEnvelope(env,now));
 assert.match(A.readEnvelope({...env,event_id:P+':r:o'+id},now).problem,/request ID issued for this act/);assert.match(A.readEnvelope({...env,extra:1},now).problem,/and nothing else/);
 assert.deepEqual(A.innerOf(env,A.readEnvelope(env,now).request),{steps:['S1:clip'],reason:'Waiting',project_id:P,mode:'pilot',event_id:env.event_id,action:'set_hold',expected_revision:7});
 const lead=A.readEnvelope({...env,act:'set_lead',body:{person_id:null}},now).request;assert.deepEqual(A.innerOf(env,lead),{person_id:null,project_id:P,mode:'pilot',event_id:env.event_id,action:'set_lead'},'a lead keeps no line revision');
 // Every act has a label and a home, and none is a decision on a file.
 assert.deepEqual(Object.keys(A.ACTS),['set_hold','lift_hold','set_allocation','end_allocation','skip_step','withdraw_skip','set_rules','keep_approvals','place_existing','move_to_frames','resolve_note','reopen_note','private_release','revoke_release','set_rollout','set_lead','answer_ask','dismiss_ask','add_lesson','revise_lesson','retire_lesson','commit_import','draft_registration','withdraw_registration']);
 for(const [name,rule] of Object.entries(A.ACTS))assert.ok(rule.label&&['line','rollout','lead','ask','lesson','import','registration'].includes(rule.home),name);
 for(const never of ['review','decide','approve','withdraw_approval','undo_reopen','decide_card','bind_final','pair','configure','record_assembly','decide_registration'])assert.equal(A.isAct(never),false,never);
 // What puts each back, worked out from the act, what it answered and what stood before it.
 const U=(act,b,r,before={})=>A.ACTS[act].undo?.(b,r,before)??null;
 assert.deepEqual(U('set_hold',{},{hold_id:'h1'}),{act:'lift_hold',body:{hold_id:'h1',reason:'Undone on the owner\'s word'}});
 assert.deepEqual(U('lift_hold',{},{},{hold:{steps:['S1:clip'],reason:'Waiting'}}),{act:'set_hold',body:{steps:['S1:clip'],reason:'Waiting'}});
 assert.deepEqual(U('set_allocation',{},{allocation_id:'c1'}),{act:'end_allocation',body:{allocation_id:'c1',reason:'Undone on the owner\'s word'}});
 assert.deepEqual(U('skip_step',{reason:'Made outside'},{skip_id:'k1'}),{act:'withdraw_skip',body:{skip_id:'k1',reason:'Made outside'}});
 assert.deepEqual(U('set_rollout',{},{},{stage:'review'}),{act:'set_rollout',body:{stage:'review',reason:'Undone on the owner\'s word'}});
 assert.deepEqual(U('set_lead',{},{},{lead:null}),{act:'set_lead',body:{person_id:null}});
 assert.deepEqual(U('add_lesson',{},{lesson_id:'L4'}),{act:'retire_lesson',body:{lesson_id:'L4'}});
 for(const none of ['end_allocation','set_rules','keep_approvals','place_existing','move_to_frames','revoke_release','answer_ask','dismiss_ask','revise_lesson','retire_lesson','commit_import'])assert.equal(U(none,{},{}),null,none+' has no Undo');
 assert.equal(A.actSummary('set_hold',{steps:'all'}),'A hold on every step');assert.equal(A.actSummary('set_lead',{person_id:'tsdpl-person:casey@example.com'}),'The commercial\'s lead given to casey@example.com');assert.equal(A.actSummary('commit_import',{name:'h-1'}),'A hand-off imported h-1');
 // The relay's answer, read back by the session's tool.
 assert.deepEqual(A.readActAnswer({format:'tsdpl-relayed-answer.v1',kind:'act',request_id:id,answered_at:'2026-10-25T12:00:01Z',outcome:'done',reason:'Done',result:{hold_id:'h1'}},id),{kind:'act',request_id:id,answered_at:'2026-10-25T12:00:01Z',outcome:'done',reason:'Done',result:{hold_id:'h1'}});
 for(const bad of [{kind:'restore'},{outcome:'recorded'},{request_id:'other'},{answered_at:'now'}])assert.equal(A.readActAnswer({format:'tsdpl-relayed-answer.v1',kind:'act',request_id:id,answered_at:'2026-10-25T12:00:01Z',outcome:'done',reason:'Done',...bad},id),null,JSON.stringify(bad));
 // A person the owner made a lead neither carries an act on his word nor undoes one: the Undo of a stage or a lead is the owner's alone.
 {const {leadMay}=await importTs('lib/production-line/people.ts');assert.equal(leadMay('undo_act'),false);assert.equal(leadMay('relay_act'),false);}
 done.push('the shared rule reads an act whole, refuses one without his words, one that decides a file and every decision, unwraps it into the act itself, and knows what puts each back');}

// The page's card reads the acts list field by field: his words, what it did, and whether Undo is offered (yes, none, too late, or done already).
{const C=await importTs('app/production-line/acts-shown.ts'),now=Date.parse('2026-10-25T12:00:00Z'),row=(more={})=>({request_id:'r1',act:'set_hold',body:{steps:['S1:clip'],reason:'x'},result:{hold_id:'h1'},before:{},summary:'A hold on S1:clip',his_words:'Hold S1 for now please',said_at:'2026-10-25T11:00:00Z',done_at:'2026-10-25T11:00:05Z',undone_at:null,...more});
 const shown=C.actsShown([row(),row({request_id:'r2',act:'end_allocation',summary:'A spending cap ended'}),row({request_id:'r3',done_at:'2026-10-22T08:00:00Z'}),row({request_id:'r4',undone_at:'2026-10-25T11:30:00Z'}),row({request_id:'r5',act:'mystery'}),{request_id:'r6'},'junk',null],now);
 assert.deepEqual(shown.map(a=>[a.request_id,a.undo]),[['r1','yes'],['r2','none'],['r3','late'],['r4','done'],['r5','none']],'unreadable rows are left out');
 assert.deepEqual([shown[0].summary,shown[0].words,shown[4].summary],['A hold on S1:clip','Hold S1 for now please','A hold on S1:clip']);
 assert.deepEqual(C.undoActRequest('r1'),{action:'undo_act',request_id:'r1'});assert.equal(C.actsTitle('Episode 2'),'Done on your word in chat · relayed by the Episode 2 session');
 assert.match(C.noUndoWords({undo:'late'}),/Older than 72 hours/);assert.match(C.noUndoWords({undo:'none'}),/has no Undo here/);assert.deepEqual(C.actsShown('nope',now),[]);
 done.push('the page lists each act with his words and offers Undo only where it can be put back, within 72 hours, once');}

// 2. THE ROUTE, over SQLite, as the proxy hands it a producer token and the owner.
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-acts-'));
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
const sql=load('lib/storage/sql.ts'),api=load('app/api/production-line/route.ts');
// The website spot, open for review since release J (Episode 3 was delivered in release N), and Episode 2, delivered. The token is for the website spot only.
const Y='715b3745-ffdf-4635-a5cd-a906dcda20dd',M='f70a89f5-1884-4a58-8ee3-2dbaf44b4e39',host='127.0.0.1:43994',origin='http://'+host,LINK='tsdpl-link:SYNTHETIC-mac',OWNER='SYNTHETIC-owner';
const linkHeaders={host,'x-tsdpl-caller':'link','x-tsdpl-user-id':LINK,'x-tsdpl-link-projects':Y},ownerHeaders={host,origin,'x-tsdpl-caller':'local','x-tsdpl-user-id':OWNER};
const routed=who=>async(url,init={})=>{const headers=new Headers(init.headers||{});for(const [k,v] of Object.entries(who))headers.set(k,v);const method=(init.method||'GET').toUpperCase();return api[method](new Request(url,{method,headers,...(init.body!==undefined&&method!=='GET'?{body:init.body,duplex:'half'}:{})}));};
const asLink=routed(linkHeaders),asOwner=routed(ownerHeaders),db=sql.sqlDatabase(),rows=async(q,...a)=>(await db.prepare(q).bind(...a).all()).results;
const snap=async(p=Y)=>(await (await asOwner(origin+'/api/production-line?project_id='+p)).json());
const send=async(who,body,p=Y)=>{const r=await who(origin+'/api/production-line?project_id='+p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return {status:r.status,json:await r.json()};};
const WORDS='Put a hold on the first clip until I call the client';
const act=async(name,body,{words=WORDS,p=Y,who=asLink,id=crypto.randomUUID(),revision}={})=>({id,...await send(who,{project_id:p,mode:'pilot',action:'relay_act',event_id:p+':r:t'+id,expected_revision:revision??(await snap(p)).line.revision,request_id:id,act:name,body,his_words:words,said_at:new Date(Date.now()-30000).toISOString()},p)});
const undo=async(requestId,who=asOwner)=>send(who,{project_id:Y,mode:'pilot',action:'undo_act',event_id:Y+':'+crypto.randomUUID(),expected_revision:(await snap()).line.revision,request_id:requestId});
try{
 const first=(await snap()).line;assert.ok(first.shots.length>0,'The website spot is set up at review');const clip=first.shots[0].id+':clip';
 // A hold on his word: saved as the hold itself, recorded with his words, and listed for his page.
 {const held=await act('set_hold',{steps:[clip],reason:'Waiting on the client'});assert.equal(held.status,200,JSON.stringify(held.json));
  assert.ok(!('line' in held.json)&&held.json.receipt?.status==='committed'&&typeof held.json.hold_id==='string','the reply is brief');
  const s=await snap();const hold=s.line.holds.find(h=>h.id===held.json.hold_id);assert.deepEqual([hold.steps,hold.reason],[[clip],'Waiting on the client']);
  const [row]=s.acts;assert.deepEqual([row.request_id,row.act,row.summary,row.his_words,row.done_by,row.undone_at],[held.id,'set_hold','A hold on '+clip,WORDS,LINK,null]);
  const [ev]=await rows("SELECT actor,data FROM production_line_events WHERE id=?",Y+':r:t'+held.id);assert.equal(ev.actor,LINK);assert.deepEqual(JSON.parse(ev.data).details.on_his_word,{request_id:held.id,his_words:WORDS,said_at:row.said_at});
  // The same request again is the same answer, and is recorded once.
  const again=await send(asLink,{project_id:Y,mode:'pilot',action:'relay_act',event_id:Y+':r:t'+held.id,expected_revision:first.revision,request_id:held.id,act:'set_hold',body:{steps:[clip],reason:'Waiting on the client'},his_words:WORDS,said_at:row.said_at});
  assert.equal(again.status,200);assert.equal(again.json.hold_id,held.json.hold_id);assert.equal((await snap()).acts.length,1);
  // His one tap puts it back: the hold is lifted, the act reads undone, and a second tap is refused.
  assert.equal((await undo(held.id,asLink)).status,403,'Undo is never the token\'s');
  const back=await undo(held.id);assert.equal(back.status,200,JSON.stringify(back.json).slice(0,300));
  const after=await snap();assert.ok(after.line.holds.find(h=>h.id===held.json.hold_id).lifted_at,'the hold is lifted');assert.ok(after.acts[0].undone_at&&after.acts[0].undone_by===OWNER,'and the act reads undone, by him');
  assert.equal((await undo(held.id)).status,409,'once');
  done.push('a hold on his word is saved as the hold itself, recorded with his words and listed for his page, sent again is the same answer, and his one tap lifts it');}
 // Refused: no words, a decision, approving, another commercial, a name for another request, and Undo from the token.
 {const before=(await snap()).acts.length;
  for(const [name,body,more,status] of [['set_hold',{steps:[clip],reason:'x'},{words:'four'},400],['set_hold',{steps:[clip],reason:'x',decision:'approved'},{},400],['approve',{},{},400],['review',{version_id:'v'},{},400],['set_hold',{steps:[clip],reason:'x'},{p:M},403]]){
   const r=await act(name,body,more);assert.equal(r.status,status,name+' '+JSON.stringify(r.json).slice(0,200));}
  const wrongId=crypto.randomUUID(),r=await send(asLink,{project_id:Y,mode:'pilot',action:'relay_act',event_id:Y+':r:t'+crypto.randomUUID(),expected_revision:(await snap()).line.revision,request_id:wrongId,act:'set_hold',body:{steps:[clip],reason:'x'},his_words:WORDS,said_at:new Date().toISOString()});
  assert.equal(r.status,400,'an event ID that is not the act\'s own');
  for(const action of ['review','set_hold','undo_act','commit_import'])assert.equal((await send(asLink,{project_id:Y,mode:'pilot',action,event_id:Y+':'+crypto.randomUUID(),expected_revision:(await snap()).line.revision})).status,403,action+' on its own is no request of a token');
  assert.equal((await snap()).acts.length,before,'nothing was recorded');
  done.push('without his words, with a decision, to approve, on another commercial or under another ID nothing is done, and no act or Undo is a request of a token on its own');}
 // A mark and its Undo; a lead and its Undo; a stage and its Undo, each saved where it always is.
 {const marked=await act('skip_step',{node_id:'animatic',reason:'He watched the animatic outside the line'},{words:'Mark the animatic as done outside the line'});assert.equal(marked.status,200,JSON.stringify(marked.json));
  assert.ok((await snap()).line.skips.some(k=>k.node_id==='animatic'&&!k.withdrawn_at));assert.equal((await undo(marked.id)).status,200);assert.ok((await snap()).line.skips.every(k=>k.node_id!=='animatic'||k.withdrawn_at),'withdrawn by his tap');
  const led=await act('set_lead',{person_id:'tsdpl-person:casey@example.com'},{words:'Make Casey the lead on the website spot'});assert.equal(led.status,200,JSON.stringify(led.json));assert.equal((await snap()).lead.person_id,'tsdpl-person:casey@example.com');
  assert.equal((await (await asLink(origin+'/api/production-line?project_id='+Y+'&request_id='+encodeURIComponent(Y+':r:t'+led.id))).json()).status,'committed','a lost reply to an act with no line revision is found by its request ID');
  {const r=await undo(led.id);assert.equal(r.status,200);assert.ok(r.json.line&&r.json.viewer_id===OWNER&&r.json.acts.find(a=>a.request_id===led.id).undone_at,'his Undo is answered with the whole commercial, the act shown put back');}assert.equal((await snap()).lead,null,'his tap gives it back to him');
  const staged=await act('set_rollout',{stage:'intake',reason:'Evidence first'},{words:'Put the website spot back to intake for now'});assert.equal(staged.status,200,JSON.stringify(staged.json).slice(0,300));assert.equal((await snap()).rollout.stage,'intake');
  {const r=await undo(staged.id);assert.equal(r.status,200);assert.ok(r.json.line&&r.json.acts,'answered with the whole commercial');}assert.equal((await snap()).rollout.stage,'review','his tap opens it for review again');
  done.push('a mark, a lead and a stage on his word are each saved where they always are, and his one tap puts each back');}
 // A lesson kept on his word is retired by his one tap.
 {const kept=await act('add_lesson',{words:'Keep the logo off the truck door',family:'picture'},{words:'Remember to keep the logo off the truck door'});assert.equal(kept.status,200,JSON.stringify(kept.json));
  assert.ok(typeof kept.json.lesson_id==='string'&&!('lessons' in kept.json),'the reply is the lesson alone');
  const row=(await snap()).acts.find(a=>a.request_id===kept.id);assert.equal(row.result.lesson_id,kept.json.lesson_id,'the act keeps the lesson it made');
  {const r=await undo(kept.id);assert.equal(r.status,200,'his tap retires it');assert.ok(r.json.line&&r.json.acts.find(a=>a.request_id===kept.id).undone_at,'answered with the whole commercial');}
  done.push('a lesson kept on his word is retired by his one tap');}
 // No Undo where nothing puts it back, none after 72 hours, and no more than thirty acts an hour.
 {const cap=await act('set_allocation',{steps:'all',cap:{amount_minor:2500,scale:2,unit:'HF'},words:'25 credits for the whole spot'},{words:'Cap the website spot at 25 credits'});assert.equal(cap.status,200,JSON.stringify(cap.json));
  const ended=await act('end_allocation',{allocation_id:cap.json.allocation_id,reason:'Done'},{words:'End the cap on the website spot'});assert.equal(ended.status,200);
  const r=await undo(ended.id);assert.equal(r.status,422);assert.match(r.json.error,/cannot be put back here/);
  await db.prepare('UPDATE production_line_acts SET done_at=? WHERE request_id=?').bind(new Date(Date.now()-73*3600000).toISOString(),cap.id).run();
  const late=await undo(cap.id);assert.equal(late.status,422);assert.match(late.json.error,/older than 72 hours/);
  const now=new Date().toISOString(),n=(await rows('SELECT COUNT(*) AS n FROM production_line_acts WHERE project_id=? AND done_at>?',Y,new Date(Date.now()-3600000).toISOString()))[0].n;
  for(let i=Number(n);i<30;i++)await db.prepare("INSERT INTO production_line_acts (event_id,project_id,request_id,act,body,result,before,summary,his_words,said_at,done_by,done_at) VALUES (?,?,?,'set_rules','{}','{}','{}','x','SYNTHETIC words',?,?,?)").bind('fill-'+i,Y,'fill-'+i,now,LINK,now).run();
  const over=await act('set_hold',{steps:[clip],reason:'One more'});assert.equal(over.status,429);assert.match(over.json.error,/30 acts on his word in the last hour/);
  done.push('an act nothing puts back offers no Undo, none is offered after 72 hours, and a commercial takes at most thirty acts an hour');}
 // The token reaches no pairing and no decision at all.
 {const {linkMay}=load('lib/production-line/link-access.ts');
  assert.match(linkMay({method:'POST',url:new URL(origin+'/api/production-line/links?project_id='+Y),action:'pair'},[Y]),/Not a request/);
  assert.match(linkMay({method:'POST',url:new URL(origin+'/api/production-line?project_id='+Y),action:'review'},[Y]),/Not a request/);
  done.push('a stolen token can neither pair a computer nor approve');}
}finally{sql.resetSqlDatabase?.();try{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:200});}catch(error){if(process.platform!=='win32')throw error;}}
console.log('PASS: acts on his word. '+done.join('; '));
