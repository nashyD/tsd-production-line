// One focused invocation. Pure rules, actual store SQL over in-memory SQLite, mocked relay and temporary file protocol.
// No network, provider, Wrangler, build, subprocess or persistent production data.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {createHash,webcrypto} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {importTs} from '../scripts/production-line/load-ts.mjs';
import {voicePayload,claimVoicePermit} from '../scripts/production-line/voice-batch.mjs';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),load=name=>importTs(path.join(repo,name));
const m=await load('lib/production-line/model.ts'),v=await load('lib/production-line/voice-batch.ts'),f=await load('lib/production-line/voice-batch-fences.ts'),protocol=await load('lib/production-line/voice-batch-protocol.ts'),g=await load('lib/production-line/gate.ts'),c=await load('lib/production-line/candidates.ts'),relay=await load('app/production-line/relay/relay-core.ts');
const now='2026-10-11T15:00:00.000Z',before='2026-10-11T14:00:00.000Z',H=n=>String(n).repeat(64),clone=structuredClone;
let checks=0;const check=(ok,message)=>{assert.ok(ok,message);checks++;};
const refuse=(fn,pattern)=>{assert.throws(fn,pattern);checks++;};
function fixture(project='project-a'){
 const line=m.seedLine(project,'Test owner');line.shots=[{id:'s1',title:'Shot 1'}];
 const available={};
 for(const node of [m.nodeFor(line,'script'),m.nodeFor(line,'voice')]){
  const version={id:node.id+'-old',node_id:node.id,number:1,asset_id:node.id+'-asset',name:node.id,hash:H(node.id==='script'?'1':'2'),size:10,mime:node.id==='script'?'text/plain':'audio/mpeg',duration_ms:node.id==='voice'?1000:null,input_versions:m.dependencies(line,node),created_at:before,created_by:'owner'};
  line.versions.push(version);line.current[node.id]=version.id;available[version.asset_id]=true;
  line.decisions.push({id:node.id+'-decision',version_id:version.id,hash:version.hash,decision:'approved',scopes:node.scopes,note:'Original approval',actor:'owner',created_at:before,watched_entire:true,heard_audio:true,input_versions:version.input_versions});
 }
 return {line,available};
}
function plan(line,cap=10){return {batch_id:'batch-1',project_id:line.project_id,purpose:'Two exact new lines',plan_version:line.plan_version,input_versions:m.dependencies(line,m.nodeFor(line,'voice')),base_voice_version:line.current.voice,budget:{amount_minor:cap,scale:0,unit:'EL'},jobs:[1,2].map(n=>({job_id:'job-'+n,speaker:'Speaker '+n,text:'Exact line '+n,provider:'elevenlabs',account_ref:'test-account',voice_id:'voice-'+n,model:'speech-model',request_sha256:H(String(n+2)),quote_minor:4,quote_reference:'Quote '+n}))};}
function authorization(batches){return {reference:'one-human-instruction',his_words:'Generate these exact lines within the stated total budget.',said_at:before,firsthand:true,cap:{amount_minor:batches.reduce((n,b)=>n+b.plan.budget.amount_minor,0),scale:0,unit:'EL'},allocations:batches.map(b=>({project_id:b.plan.project_id,batch_id:b.plan.batch_id,plan_sha256:b.plan_sha256,cap_minor:b.plan.budget.amount_minor}))};}
function ready(project='project-a',cap=10){const x=fixture(project),b=v.proposeVoice(x.line,plan(x.line,cap),H('a'),'session',now,x.available);v.authorizeVoice(x.line,b,authorization([b]),H('b'),'owner',now,x.available);return {...x,b};}
const begin=(x,job=1,id='attempt-'+job)=>v.beginVoice(x.line,x.b,{attempt_id:id,job_id:'job-'+job,request_sha256:H(String(job+2))},now,x.available);
const receipt=(id,outcome='succeeded',cost=4,jobId='provider-'+id)=>({attempt_id:id,outcome,provider_job_id:outcome==='not_submitted'?null:jobId,receipt_sha256:H('c'),charge_minor:cost,output_sha256:outcome==='succeeded'?H(id.includes('2')?'6':'5'):null,completed_at:now,explanation:'Saved actual provider response'});
const x=fixture(),original=clone(x.line.decisions),p=plan(x.line),batch=v.proposeVoice(x.line,p,H('a'),'session',now,x.available);x.b=batch;
check(m.statusFor(x.line,'voice',x.available).state==='approved','proposal preserves the prior Voice approval');
refuse(()=>begin(x),/authorization/);
refuse(()=>v.proposeVoice(x.line,{...p,jobs:[...p.jobs,p.jobs[0]]},H('d'),'session',now,x.available),/different immutable/);
refuse(()=>v.authorizeVoice(x.line,batch,{...authorization([batch]),firsthand:false},H('b'),'owner',now,x.available),/firsthand/);
v.authorizeVoice(x.line,batch,authorization([batch]),H('b'),'owner',now,x.available);
check(JSON.stringify(original)===JSON.stringify(x.line.decisions),'spend authority writes no creative decision');
for(const mutate of [l=>l.plan_version++,l=>l.current.voice='other',l=>l.current.script='other',l=>l.holds=[{id:'hold',steps:['voice'],reason:'Wait',lifted_at:null,set_at:now,set_by:'owner'}]]){
 const y=clone(x);mutate(y.line);y.b=y.line.voice_batches[0];refuse(()=>begin(y),/changed|hold/);
}
const fresh=clone(x);fresh.b=fresh.line.voice_batches[0];fresh.line.decisions[0].created_at=now;refuse(()=>begin(fresh),/take-back/);
const first=begin(x);check(!first.replayed&&x.line.voice_batch_active.attempt_id==='attempt-1','first attempt retained before dispatch');
check(begin(x).replayed,'same attempt is idempotent, not another dispatch');
refuse(()=>begin(x,2),/outstanding/);
refuse(()=>v.retryVoice(x.line,batch,{job_id:'job-1',after_attempt_id:'attempt-1',his_words:'Retry once',said_at:now,firsthand:true},'owner',now,x.available),/conclusively/);
v.receiptVoice(x.line,batch,receipt('attempt-1','failed',1));
refuse(()=>begin(x,1,'retry-1'),/explicit owner retry/);
v.retryVoice(x.line,batch,{job_id:'job-1',after_attempt_id:'attempt-1',his_words:'Retry this line once within the same cap.',said_at:now,firsthand:true},'owner',now,x.available);
begin(x,1,'retry-1');v.receiptVoice(x.line,batch,receipt('retry-1'));
refuse(()=>v.bindVoice(x.line,batch,{sha256:H('f'),manifest:[]},x.available),/at least|Array|every|Every/);
begin(x,2);
refuse(()=>v.receiptVoice(x.line,batch,receipt('attempt-2','succeeded',4,'provider-retry-1')),/already belongs/);
v.receiptVoice(x.line,batch,receipt('attempt-2'));v.receiptVoice(x.line,batch,receipt('attempt-2'));
refuse(()=>v.receiptVoice(x.line,batch,{...receipt('attempt-2'),charge_minor:3}),/different receipt/);
check(v.voiceComplete(batch)&&v.voiceCommitted(batch)===9,'retry charge included and all planned jobs complete');
const manifest=[{job_id:'job-1',attempt_id:'retry-1',output_sha256:H('5')},{job_id:'job-2',attempt_id:'attempt-2',output_sha256:H('6')}];
v.bindVoice(x.line,batch,{sha256:H('f'),manifest},x.available);
check(v.voiceOfferProblem(x.line,'batch-1',H('a'),H('e'))!==null,'wrong combined file refused');
const candidate={via:'relay',produced_by:'test',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,voice_batch:{batch_id:'batch-1',plan_sha256:H('a')}};
check(c.validateCandidate(candidate).candidate,'batch candidate strict schema accepts only its binding');
const states=Object.fromEntries(m.nodes(x.line).map(n=>[n.id,m.statusFor(x.line,n.id,x.available)]));
check(c.candidateRefusals(x.line,'voice',candidate,states,{sha256:H('f'),review_since:before}).length===0,'complete authorized batch may offer over pinned prior Voice approval');
const untagged={...candidate};delete untagged.voice_batch;
check(c.candidateRefusals(x.line,'voice',untagged,states,{sha256:H('f'),review_since:before}).length>0,'an ordinary offer cannot bypass the active batch');
check(JSON.stringify(original)===JSON.stringify(x.line.decisions),'completion and binding still write no approval');
const over=ready('overrun',8);begin(over);v.receiptVoice(over.line,over.b,receipt('attempt-1','succeeded',9));
check(v.voiceCommitted(over.b)===9,'unexpected actual charge recorded truthfully');refuse(()=>begin(over,2),/exceed/);

// Actual store SQL and persisted result behavior, with its dependencies mocked and an in-memory D1 adapter.
const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE production_lines(project_id TEXT PRIMARY KEY,data TEXT,revision INTEGER,last_event_id TEXT,updated_at TEXT); CREATE TABLE production_line_events(id TEXT PRIMARY KEY,project_id TEXT,request_hash TEXT,actor TEXT,kind TEXT,data TEXT,created_at TEXT);');
const database={
 prepare(sql){return {
  bind(...binds){return {
   async first(){return db.prepare(sql).get(...binds)||null;},
   async all(){return {results:db.prepare(sql).all(...binds)};},
   run(){return {meta:{changes:Number(db.prepare(sql).run(...binds).changes)}};}
  };}
 };},
 async batch(statements){db.exec('BEGIN');try{const result=statements.map(s=>s.run());db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
};
const exports={},stubs={
 '../../lib/production-line/model':m,'../../lib/production-line/voice-batch-protocol':protocol,'../../lib/db':{database:()=>database},
 './rollout-store':{requireRollout:async()=>({}),rolloutFence:()=>null},
 './account-store':{accountReceipt:async()=>null},'./delivery-store':{deliveryReceipt:async()=>null},'./lesson-store':{lessonReceipt:async()=>null},'./ask-store':{askReceipt:async()=>null}
};
const storeSource=ts.transpileModule(fs.readFileSync(path.join(repo,'server/production-line/store.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(storeSource,{exports,require:key=>stubs[key]||{},TextEncoder,crypto:webcrypto,Date,JSON,Uint8Array,Map,Set,console},{filename:'store-under-test.js'});
const store=exports;
const A=ready('alpha',10),B=ready('beta',10),shared=authorization([A.b,B.b]);
for(const item of [A,B]){item.b.authorization=undefined;v.authorizeVoice(item.line,item.b,shared,H('b'),'owner',now,item.available);item.line.revision=1;db.prepare('INSERT INTO production_lines VALUES(?,?,1,NULL,?)').run(item.line.project_id,JSON.stringify(item.line),now);}
const freshPermit=begin(A),initial={permit:{...freshPermit,dispatch_once:true},batch:A.b};
const saved=await store.commit(A.line,1,'alpha:begin','request-hash','owner','relay_voice_batch',{},initial,undefined,'pilot',undefined,f.voiceAttemptFence(A.b,4));
check(saved.permit.dispatch_once===true,'only original committed response permits dispatch');
check((await store.receipt('alpha','alpha:begin','owner')).result.permit.dispatch_once===false,'receipt never repeats dispatch');
check((await store.duplicate('alpha:begin','alpha','request-hash','owner')).permit.dispatch_once===false,'same event replay never repeats dispatch');
const history=JSON.parse(db.prepare('SELECT data FROM production_line_events WHERE id=?').get('alpha:begin').data);
check(history.result.permit.dispatch_once===false,'audit history is not fresh authority');
begin(B);
await assert.rejects(()=>store.commit(B.line,1,'beta:begin','b-hash','owner','relay_voice_batch',{}, {},undefined,'pilot',undefined,f.voiceAttemptFence(B.b,4)),/project changed/);checks++;
check(db.prepare('SELECT COUNT(*) AS n FROM production_line_events WHERE id=?').get('beta:begin').n===0,'failed cross-project reservation leaves no event');
// A real overrun is allowed into the ledger and prevents a later permit under the shared cap.
v.receiptVoice(A.line,A.b,receipt('attempt-1','succeeded',18));await store.commit(A.line,2,'alpha:receipt','receipt-hash','owner','relay_voice_batch',{}, {},undefined,'pilot',undefined,f.voiceReceiptFence(A.b,'attempt-1','alpha'));
await assert.rejects(()=>store.commit(B.line,1,'beta:begin2','b2-hash','owner','relay_voice_batch',{}, {},undefined,'pilot',undefined,f.voiceAttemptFence(B.b,4)),/project changed/);checks++;
// Reusing this provider/account job in another project cannot settle its distinct attempt.
v.receiptVoice(B.line,B.b,receipt('attempt-1','succeeded',4));
await assert.rejects(()=>store.commit(B.line,1,'beta:receipt','br-hash','owner','relay_voice_batch',{}, {},undefined,'pilot',undefined,f.voiceReceiptFence(B.b,'attempt-1','beta')),/project changed/);checks++;
const tampered=clone(B.b);tampered.authorization.sha256=H('d');check(db.prepare('SELECT '+f.voiceAuthorizationFence(tampered,'beta').sql+' AS ok').get(...f.voiceAuthorizationFence(tampered,'beta').binds).ok===0,'changed shared authorization rejected atomically');
const duplicateAllocation=clone(A.b);duplicateAllocation.plan.batch_id='another-batch';check(db.prepare('SELECT '+f.voiceAuthorizationFence(duplicateAllocation,'alpha').sql+' AS ok').get(...f.voiceAuthorizationFence(duplicateAllocation,'alpha').binds).ok===0,'same project allocation cannot authorize a second batch');

// Closed relay shapes: ordinary producer messages cannot authorize; firsthand owner route requires provenance.
const rid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',project='alpha',site=(kind,payload)=>({kind,method:'POST',path:'/api/production-line?project_id='+project,headers:{'Content-Type':'application/json'},body:JSON.stringify({project_id:project,mode:'pilot',action:kind,event_id:project+':r:'+(kind==='relay_voice_batch'?'v':'a')+rid,expected_revision:0,payload})});
check(relay.permitted(site('relay_voice_batch',{op:'status',batch_id:'batch-1'}),project),'ordinary read operation allowed');
check(!relay.permitted(site('relay_voice_batch',{op:'authorize',authorization:shared}),project),'producer operation cannot self-authorize');
check(!relay.permitted(site('relay_voice_authorization',{kind:'batch',batch_id:'batch-1',authorization:shared}),project),'unattested owner request refused');
const ownerPayload=voicePayload('voice-authorize',{kind:'batch',batch_id:'batch-1',authorization:shared},{firsthand:true,'said-at':before,session:'parent'},shared.his_words);
check(relay.permitted(site('relay_voice_authorization',ownerPayload),project),'explicit firsthand route uses the authenticated relay shape');
refuse(()=>voicePayload('voice-authorize',{}, {},'words'),/Only the session/);

// CLI exclusive consumption and expiry: even replaying a saved successful answer cannot print another permit.
const temp=fs.mkdtempSync('/tmp/tsdpl-voice-test-');
try{
 const answer={request_id:rid,result:{permit:{attempt:{id:'one',state:'uncertain',expires_at:'2026-10-11T15:01:00Z'},dispatch_once:true,replayed:false}}},claim=path.join(temp,'claim.json');
 check(claimVoicePermit(answer,claim,Date.parse(now)).result.permit.dispatch_once,'fresh permit claimed once');
 check(!claimVoicePermit(answer,claim,Date.parse(now)).result.permit.dispatch_once,'second CLI reader cannot claim it');
 check(!claimVoicePermit(answer,path.join(temp,'expired.json'),Date.parse(now)+120000).result.permit.dispatch_once,'expired permit never becomes usable');
}finally{fs.rmSync(temp,{recursive:true,force:true});db.close();}
// The shared relay really carries a folder request; a lost answer is reconciled without repeating its write.
const requestName='voicebatch-'+rid+'.json',requestBody={format:'tsdpl-voice-batch-request.v1',request_id:rid,project_id:project,created_at:now,payload:{op:'begin',batch_id:'batch-1',attempt_id:'relay-attempt',job_id:'job-1',request_sha256:H('3')}};
let pending=true,writes=0,writeAnswers=0,lastAnswer=null;
const bytes=new TextEncoder().encode(JSON.stringify(requestBody));
const folder={listOutbox:async()=>[],listPacket:async()=>[],openPacketFile:async()=>null,writeGate:async()=>{},writeReply:async()=>{},listRequests:async()=>pending?[{name:requestName,kind:'file'}]:[],openRequest:async()=>({size:bytes.length,bytes}),removeRequest:async()=>{pending=false;},writeAnswer:async(_name,text)=>{if(++writeAnswers===1)throw new Error('lost answer write');lastAnswer=JSON.parse(text);},listReadings:async()=>[],openReading:async()=>null,listSeen:async()=>[],openSeen:async()=>null,openGuardState:async()=>null,listAsks:async()=>[],openAsk:async()=>null};
const relayResult={revision:1,permit:{attempt:{id:'relay-attempt',state:'uncertain',expires_at:'2026-10-11T15:01:00Z'},dispatch_once:true,replayed:false}};
const engine=relay.createRelay({project_id:project,folder,now:()=>Date.parse(now),site:{async send(request){
 if(request.kind==='receipt')return {status:200,json:writes?{status:'committed',result:protocol.replayVoiceResult(relayResult)}:{status:'not_recorded'}};
 if(request.kind==='probe')return {status:200,json:{project_id:project,line_revision:writes,rollout_revision:0,assets_stored:0,sources_stored:0}};
 if(request.kind==='relay_voice_batch'){writes++;return {status:200,json:relayResult};}
 return {status:503,json:{error:'No other read is needed for this focused request test'}};
}}});
await engine.cycle();await engine.cycle();engine.abandon();
check(writes===1&&writeAnswers===2&&!pending,'relay reconciles the exact stored event after a lost local answer');
check(lastAnswer.result.permit.dispatch_once===false,'reconciled relay answer cannot authorize a second provider call');
// CLI argument protocol is imported in-process; no subprocess or provider starts.
const cli=await import('../scripts/production-line/tsdpl.mjs');
check(cli.parseArgs(['voice-batch','request.json','--dir','/tmp/tsdpl','--project','alpha']).command==='voice-batch','new producer command parses');
check(cli.parseArgs(['voice-authorize','authorization.json','--firsthand','--his-words-file','words.txt','--said-at',before,'--session','parent','--dir','/tmp/tsdpl','--project','alpha']).flags.firsthand===true,'explicit owner-session command parses');
console.log('Voice batch focused checks passed: '+checks+'; no provider, network, build or Wrangler used.');
