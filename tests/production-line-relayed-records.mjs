// Release B: a paid file a session records without placing it (supersede), and his own approval of a file restored on his chat words (restore). Take 3s of
// lib/production-line/relayed-records.ts and what they do to spend, run on lines built through the application's own model. Pure and local: no server, no files.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const model=await importTs('lib/production-line/model.ts'),R=await importTs('lib/production-line/relayed-records.ts'),reopen=await importTs('lib/production-line/reopen.ts'),{spendFor}=await importTs('lib/production-line/spend.ts');
const T0=Date.parse('2026-10-22T15:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),PROJECT='f70a89f5-1884-4a58-8ee3-2dbaf44b4e39';
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),WORDS='Keep S09 and S10 as they are now (2 and 4)';
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';

// Episode 2, two shots: everything up to the clips approved, each still approved, and S10's clip approved as v1 by his own tap.
function world(){
 const line=model.seedLine(PROJECT,'Sam Rivera');line.revision=300;line.plan_version=2;line.shots=[{id:'S09',title:'Shot 9'},{id:'S10',title:'Shot 10'}];line.candidates={};const have={};let n=0,clock=T0-7200000;
 const node=id=>model.nodes(line).find(x=>x.id===id);
 const put=(id,{job=null,tier=null,bytes}={})=>{const role=node(id).role,v={id:uuid(++n),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash:sha(bytes??('bytes '+(++n))),size:100,mime:media(role),duration_ms:media(role).startsWith('image')||role==='script'?null:5000,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=1000),created_by:'session'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]={via:'relay',tier,withdrawn_at:null,produced_by:'the-yield',job};return v;};
 const decide=(v,decision='approved')=>{const scopes=node(v.node_id).scopes,timed=/^(video|audio)\//.test(v.mime);if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:timed,heard_audio:timed});
  const d={id:uuid(++n),version_id:v.id,hash:v.hash,decision,scopes,note:decision==='approved'?'':'Not this one',actor:'owner',created_at:iso(clock+=1000),watched_entire:timed,heard_audio:timed,input_versions:{...v.input_versions}};line.decisions.push(d);return d;};
 for(const id of ['script','scene','voice','animatic'])decide(put(id));
 for(const s of line.shots)decide(put(s.id+':reference'));
 const job=(id,cost)=>({provider:'higgsfield',account_ref:'spare',job_id:id,model:'seedance_2_5',submitted_at:iso(clock),charge:{amount_minor:cost*100,scale:2,unit:'HF'},historic:false});
 return {line,have,put,decide,node,job,tick:ms=>{clock+=ms;},get now(){return iso(clock+=1000);},next:()=>uuid(++n+5000)};
}
const state=(w,id)=>model.statusFor(w.line,id,w.have).state;
const supersedeAsk=(w,more={})=>{const rq=more.request_id||uuid(9000+w.line.versions.length+(w.line.superseded?.length||0));return {project_id:PROJECT,event_id:R.supersedeEventId(PROJECT,rq),request_id:rq,step:'S09:clip',job:{provider:'higgsfield',account_ref:'spare',job_id:'job-vc4',model:'voice_change',submitted_at:iso(T0),charge:{amount_minor:100,scale:2,unit:'HF'}},file:{name:'S09-clip-1080p-v2-vc4.mp4',sha256:sha('vc4'),size:4096},reason:'He kept the earlier file, so this take is not offered',...more};};
const restoreAsk=(w,step,versionId,more={})=>{const rq=more.request_id||uuid(8000+w.line.versions.length);return {project_id:PROJECT,event_id:R.restoreEventId(PROJECT,rq),request_id:rq,step,version_id:versionId,his_words:WORDS,said_at:w.now,...more};};

// 1. SUPERSEDE. One record with the job, its charge and the file's hash at the step it was bought for. No version, no decision, nothing waits on him.
{const w=world(),versions=w.line.versions.length,decisions=w.line.decisions.length,ask=supersedeAsk(w),now=w.now,record=R.supersedeRecord(w.line,ask,now);
 assert.deepEqual(record,{id:ask.event_id,request_id:ask.request_id,step:'S09:clip',job:ask.job,file:ask.file,reason:ask.reason,by:'session:'+PROJECT,at:now});
 assert.equal(w.line.versions.length,versions);assert.equal(w.line.decisions.length,decisions);
 (w.line.superseded??=[]).push(record);
 // Spend: the charge counts at its step from the moment it was recorded, not kept, one attempt; a cap set before then counts it, one set after does not.
 w.line.allocations=[{id:'cap-1',steps:['S09:clip'],cap:{amount_minor:5000,scale:2,unit:'HF'},attempts:null,words:'Up to 50 HF on S09',set_at:iso(Date.parse(now)-60000),set_by:'owner',ended_at:null},{id:'cap-2',steps:'all',cap:{amount_minor:5000,scale:2,unit:'HF'},attempts:null,words:'Later cap',set_at:iso(Date.parse(now)+60000),set_by:'owner',ended_at:null}];
 const spend=spendFor({line:w.line});assert.deepEqual([spend.by_step['S09:clip'].spent,spend.by_step['S09:clip'].not_kept,spend.by_step['S09:clip'].attempts],[{amount_minor:100,scale:2},{amount_minor:100,scale:2},1]);
 assert.deepEqual(spend.allocations.map(a=>[a.id,a.spent,a.attempts_used]),[['cap-1',{amount_minor:100,scale:2},1],['cap-2',{amount_minor:0,scale:2},0]]);
 // A file of that job placed later is the same job: counted once, and kept if he approves it.
 const v=w.put('S09:clip',{job:{...ask.job,historic:false},tier:'final',bytes:'vc4'});const again=spendFor({line:w.line});assert.equal(again.by_step['S09:clip'].attempts,1);assert.deepEqual(again.totals.spent,{amount_minor:100,scale:2});
 // Refused, nothing recorded: the same job twice; a job whose file is on his page; a step the commercial does not have; a cut; any part that does not read.
 assert.throws(()=>R.supersedeRecord(w.line,supersedeAsk(w),w.now),/already recorded as superseded/);
 w.line.candidates[v.id].job={...w.line.candidates[v.id].job,job_id:'job-placed'};assert.throws(()=>R.supersedeRecord(w.line,supersedeAsk(w,{job:{...ask.job,job_id:'job-placed'}}),w.now),/is on his page already \(S09:clip v1\)/);
 assert.throws(()=>R.supersedeRecord(w.line,supersedeAsk(w,{step:'S11:clip',job:{...ask.job,job_id:'j2'}}),w.now),/has no step S11:clip/);
 assert.throws(()=>R.supersedeRecord(w.line,supersedeAsk(w,{step:'final',job:{...ask.job,job_id:'j3'}}),w.now),/A cut is put together locally/);
 for(const [more,why] of [[{reason:'<b>x</b>'},/reason/],[{reason:''},/reason/],[{job:{...ask.job,historic:false}},/job: give provider/],[{job:{...ask.job,provider:'Higgsfield'}},/job.provider/],[{job:{...ask.job,charge:{amount_minor:-1,scale:2,unit:'HF'}}},/job.charge/],
  [{file:{...ask.file,sha256:'x'}},/file.sha256/],[{file:{...ask.file,name:'../S09.mp4'}},/file.name/],[{file:{...ask.file,name:'S09.exe'}},/file.name/],[{file:{...ask.file,size:0}},/file.size/],[{step:'S09'},/step/]])
  assert.throws(()=>R.supersedeRecord(w.line,supersedeAsk(w,{...more,request_id:uuid(7777)}),w.now),why,JSON.stringify(more));
 assert.throws(()=>R.supersedeRecord(w.line,{...supersedeAsk(w,{job:{...ask.job,job_id:'j9'}}),event_id:PROJECT+':r:e'+ask.request_id},w.now),/request ID issued/);
 console.log('PASS: a superseded file is one record with its job, charge and hash and no version or decision; it counts in spend and under the caps that stood when it was recorded, once per job; and a repeat, a placed job, an unknown step, a cut and any part that does not read are refused with nothing recorded');}

// 2. RESTORE, Episode 2's S10. He approved v1 himself; a session sent it back on his chat words to re-voice it; a new file of the session's waits on him; he
//    says in chat to keep the first one. The same bytes go on top as v3 and his own approval of v1 is written on them again, with his ticks and his words.
{const w=world(),v1=w.put('S10:clip',{tier:'final',job:w.job('job-s10-v1',64)}),mine=w.decide(v1);assert.equal(state(w,'S10:clip'),'approved');
 {const rq=uuid(4242);w.line.decisions.push(...reopen.reopenRequest(w.line,w.have,{project_id:PROJECT,event_id:reopen.reopenEventId(PROJECT,rq),request_id:rq,steps:['S10:clip'],his_words:'Re-voice S09 and S10 with the same voice as S06',said_at:w.now},w.now,true).decisions);}
 assert.equal(state(w,'S10:clip'),'changes_requested');const v2=w.put('S10:clip',{tier:'final',job:w.job('job-s10-vc3',1)});assert.equal(state(w,'S10:clip'),'review');
 // The ownership test reads past what was relayed: v1 is still the file he approved himself.
 assert.deepEqual(R.ownApprovalOf(w.line,w.node('S10:clip'),v1).map(d=>d.id),[mine.id]);assert.equal(R.ownApprovalOf(w.line,w.node('S10:clip'),v2),null);
 const ask=restoreAsk(w,'S10:clip',v1.id),now=w.now,{version,from,decision}=R.restoreApproval(w.line,w.have,ask,now,w.next);
 assert.deepEqual([from.id,version.number,version.hash,version.created_by,w.line.current['S10:clip']],[v1.id,3,v1.hash,'session:'+PROJECT,version.id]);
 assert.equal(w.line.candidates[version.id].tier,'final');assert.deepEqual(w.line.candidates[version.id].placed_from,{version_id:v1.id,sha256:v1.hash});
 assert.deepEqual(decision,{id:ask.event_id,version_id:version.id,hash:v1.hash,decision:'approved',scopes:['motion','continuity','audio','performance'],note:'',actor:'session:'+PROJECT,created_at:now,watched_entire:true,heard_audio:true,input_versions:version.input_versions,restored:{version_id:v1.id,decision_ids:[mine.id],his_words:WORDS,said_at:ask.said_at,by:'session:'+PROJECT,request_id:ask.request_id}});
 assert.equal(state(w,'S10:clip'),'approved');assert.ok(!model.setAside(decision),'A restored approval is passed over by every reader');
 // Every reader of the gate reads it as his approval of those bytes.
 const {gateFor}=await importTs('lib/production-line/gate.ts'),snapshot={mode:'pilot',rollout:{project_id:PROJECT,stage:'review',revision:3,updated_at:iso(T0)},line:w.line,steps:model.nodes(w.line).map(x=>({...x,...model.statusFor(w.line,x.id,w.have)})),assets:Object.keys(w.have).map(id=>({id,available:true})),server_time:iso(T0)};
 const step=gateFor(snapshot,iso(T0)).steps.find(s=>s.id==='S10:clip');assert.deepEqual([step.state,step.approved_sha256,step.current.number],['approved',v1.hash,3]);
 // He takes it back like any approval of his: a later word of his own stands over it.
 assert.throws(()=>R.restoreApproval(w.line,w.have,restoreAsk(w,'S10:clip',v1.id),w.now,w.next),/stands approved already|has not approved/);
 // Restored approvals are never restored from.
 assert.equal(R.ownApprovalOf(w.line,w.node('S10:clip'),version),null);
 console.log('PASS: a file he approved himself, sent back on his relayed words and replaced by a session file, is placed again as the same bytes with his own approval written on it again, his ticks and his words named; every reader, the gate included, reads it approved');}

// 3. RESTORE refuses, and changes nothing, where his approval does not carry over.
{const w=world(),v1=w.put('S10:clip',{tier:'final'});
 // Never approved by him; sent back by himself; taken back by himself.
 assert.throws(()=>R.restoreApproval(w.line,w.have,restoreAsk(w,'S10:clip',v1.id),w.now,w.next),/has not approved Shot 10 · native clip v1 himself on every criterion/);
 w.decide(v1);w.decide(v1,'changes_requested');assert.throws(()=>R.restoreApproval(w.line,w.have,restoreAsk(w,'S10:clip',v1.id),w.now,w.next),/has not approved/);
 const v2=w.put('S10:clip',{tier:'final'});w.decide(v2);
 // Something beneath it changed: a new voice he approved since. His approval of v2 was given on the old voice.
 const voice=w.put('voice');w.decide(voice);const v3=w.put('S10:clip',{tier:'final'});
 assert.throws(()=>R.restoreApproval(w.line,w.have,restoreAsk(w,'S10:clip',v2.id),w.now,w.next),/Something beneath .* changed since he approved it \(voice\)/);
 // Not a clip, the music or the end card; the full cut approved; a version of another step; one beside its step; a stored file that is not verified.
 const still=w.line.versions.find(v=>v.node_id==='S09:reference');assert.throws(()=>R.restoreApproval(w.line,w.have,restoreAsk(w,'S09:reference',still.id),w.now,w.next),/at a clip, the music or the end card only/);
 assert.throws(()=>R.restoreApproval(w.line,w.have,restoreAsk(w,'music',v3.id),w.now,w.next),/not one of Music/);
 const m1=w.put('music');w.decide(m1);const m2=w.put('music');w.line.candidates[m1.id].beside='alternate';
 assert.throws(()=>R.restoreApproval(w.line,w.have,restoreAsk(w,'music',m1.id),w.now,w.next),/stood beside its step/);delete w.line.candidates[m1.id].beside;
 w.have[m1.asset_id]=false;assert.throws(()=>R.restoreApproval(w.line,w.have,restoreAsk(w,'music',m1.id),w.now,w.next),/not verified/);w.have[m1.asset_id]=true;
 // An open must-fix note of his on the step stands in the way too.
 w.line.notes.push({id:uuid(999),node_id:'music',version_id:m2.id,text:'Too loud under the voice',blocking:true,start_ms:null,end_ms:null,x:null,y:null,created_by:'owner',created_at:w.now,resolved_at:null,resolved_by:null,resolution:null});
 assert.throws(()=>R.restoreApproval(structuredClone(w.line),{...w.have},restoreAsk(w,'music',m1.id),w.now,w.next),/unresolved blocking note/);
 w.line.notes.pop();const done=R.restoreApproval(w.line,w.have,restoreAsk(w,'music',m1.id),w.now,w.next);assert.equal(state(w,'music'),'approved');assert.equal(done.version.number,3);
 // Bad requests: words that are not one plain line, a time that is none, a request ID of another kind.
 for(const [more,why] of [[{his_words:'four'},/his_words/],[{said_at:'yesterday'},/said_at/],[{version_id:''},/Name the step and the version/]])assert.throws(()=>R.restoreApproval(w.line,w.have,restoreAsk(w,'music',m1.id,more),w.now,w.next),why);
 const ask=restoreAsk(w,'music',m1.id);assert.throws(()=>R.restoreApproval(w.line,w.have,{...ask,event_id:R.supersedeEventId(PROJECT,ask.request_id)},w.now,w.next),/request ID issued/);
 console.log('PASS: restore refuses a file he never approved himself, one he sent back or took back, one with a changed input beneath it, a step that is not a clip, the music or the end card, another step\'s version, a version beside its step, unverified bytes and an open must-fix note, and a request that does not read');}

// 5. The request files and the answer, read strictly by the one rule the tool, the relay and the Site share.
{const id=uuid(31),sup={format:'tsdpl-request.v1',kind:'supersede',request_id:id,project_id:PROJECT,step:'S09:clip',job:supersedeAsk(world()).job,file:{name:'a.mp4',sha256:sha('a'),size:9},reason:'Not offered',created_at:iso(T0),session:'the-yield'};
 assert.equal(R.readRelayedRequest(sup,'supersede',id,PROJECT).request.step,'S09:clip');
 for(const [bad,why] of [[{...sup,extra:1},/not part of it: extra/],[{...sup,kind:'restore'},/of the kind supersede/],[{...sup,request_id:uuid(32)},/named for its own id/],[{...sup,project_id:'cove'},/another commercial/],[{...sup,session:'<b>x</b>'},/session/],[{...sup,created_at:'now'},/created_at/]])
  assert.match(R.readRelayedRequest(bad,'supersede',id,PROJECT).refuse,why,JSON.stringify(Object.keys(bad)));
 const res={format:'tsdpl-request.v1',kind:'restore',request_id:id,project_id:PROJECT,step:'S10:clip',version_id:uuid(5),his_words:WORDS,said_at:iso(T0),created_at:iso(T0),session:'the-yield'};
 assert.equal(R.readRelayedRequest(res,'restore',id,PROJECT).request.version_id,uuid(5));
 for(const [bad,why] of [[{...res,his_words:'four'},/his_words/],[{...res,version_id:'../v'},/version_id/],[{...res,step:'S10'},/step/],[{...res,said_at:'x'},/said_at/]])assert.match(R.readRelayedRequest(bad,'restore',id,PROJECT).refuse,why);
 const answer={format:'tsdpl-relayed-answer.v1',kind:'restore',request_id:id,answered_at:iso(T0),outcome:'recorded',reason:'ok',result:{number:3}};
 assert.deepEqual(R.readRelayedAnswer(answer,'restore',id),answer);for(const bad of [{...answer,outcome:'approved'},{...answer,kind:'supersede'},{...answer,request_id:uuid(1)},{...answer,result:[1]},{...answer,reason:'x'.repeat(801)}])assert.equal(R.readRelayedAnswer(bad,'restore',id),null);
 console.log('PASS: the request files and their answer are read strictly by the one shared rule');}

// 6. Release B, the notes a still's self-check must answer: the Site asks for every unresolved note on the step, from any version, so the gate lists them
//    all, the ones on earlier versions with the number of the version they were left on. Resolved notes of earlier versions, and a note that names no
//    version of the step, are not listed. An older reader that knows no version key reads none of this, and a reader of this release reads it strictly.
{const {gateFor,readGate}=await importTs('lib/production-line/gate.ts'),w=world(),still=w.line.versions.find(v=>v.node_id==='S09:reference');
 const note=(v,text,more={})=>{const n={id:uuid(6000+w.line.notes.length),node_id:v.node_id,version_id:v.id,text,blocking:false,start_ms:null,end_ms:null,x:.5,y:.5,created_by:'owner',created_at:w.now,resolved_at:null,resolved_by:null,resolution:null,...more};w.line.notes.push(n);return n;};
 const a=note(still,'Jordan is too big in frame'),b=note(still,'The lamp is gone',{resolved_at:w.now,resolved_by:'owner',resolution:'Back in v2'});w.decide(still,'changes_requested');
 const v2=w.put('S09:reference'),c=note(v2,'Warmer light');w.line.notes.push({...a,id:uuid(6999),version_id:'not-a-version-of-this-step',text:'Stray'});
 const snap=()=>({mode:'pilot',rollout:{project_id:PROJECT,stage:'review',revision:3,updated_at:iso(T0)},line:w.line,steps:model.nodes(w.line).map(x=>({...x,...model.statusFor(w.line,x.id,w.have)})),assets:Object.keys(w.have).map(id=>({id,available:true})),server_time:iso(T0)});
 const gate=gateFor(snap(),iso(T0)),step=gate.steps.find(s=>s.id==='S09:reference');
 assert.deepEqual(step.notes.map(n=>[n.id,n.text,n.resolved,n.version]),[[a.id,'Jordan is too big in frame',false,1],[c.id,'Warmer light',false,undefined]]);
 assert.ok(readGate(gate),'This release reads its own gate');
 // Held strictly: a version on a resolved note, or one that is not a whole number, makes the gate unreadable.
 const bent=patch=>({...gate,steps:gate.steps.map(s=>s.id==='S09:reference'?{...s,notes:s.notes.map((n,i)=>i===0?{...n,...patch}:n)}:s)});
 assert.equal(readGate(bent({resolved:true})),null);assert.equal(readGate(bent({version:-1})),null);assert.equal(readGate(bent({version:'1'})),null);assert.ok(readGate(bent({version:4})));
 // The Site's own rule asks for the same notes: what the gate lists is exactly what the self-check has to answer.
 const open=w.line.notes.filter(n=>n.node_id==='S09:reference'&&!n.resolved_at).map(n=>n.id).filter(id=>id!==uuid(6999));assert.deepEqual(step.notes.filter(n=>!n.resolved).map(n=>n.id).sort(),open.sort());
 console.log('PASS: the gate lists every unresolved note on a step, from any version, with the number of the earlier version it was left on, so a self-check answers what the Site asks for; resolved earlier notes and stray notes are left out, and the key is read strictly');}
