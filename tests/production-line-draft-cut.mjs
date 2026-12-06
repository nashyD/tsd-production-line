// The 480p draft cut, as a record from before 2026-10-27 holds it: a step that exists while his rule for it is on, opens once every
// clip's 480p draft is approved, takes one assembled MP4 named by every file it is made from, is approved only watched and heard whole, and holds every 1080p
// final check and offer bound by the rule until he approves it. It goes stale when a draft, the voice, the music or the end card under it changes.
// Since 2026-10-27 the 480p draft step has left the line: the rule can no longer be turned on, and every world here holds its rule and
// its drafts in the record directly, as the delivered commercials do. production-line-no-draft holds the new rule. Pure and local: no server, no files.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const model=await importTs('lib/production-line/model.ts'),G=await importTs('lib/production-line/gate.ts'),R=await importTs('lib/production-line/rules.ts'),C=await importTs('lib/production-line/candidates.ts');
const {gateFor,readGate,readGateFile,mayProduce,mayOffer,CUT_FIRST,DRAFT_CUT_INPUTS,JOB_INPUTS}=G;
const T0=Date.parse('2026-10-13T12:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),PROJECT='pilot';
assert.equal(CUT_FIRST,'Approve the 480p draft cut before 1080p finals.');assert.equal(JOB_INPUTS,12);assert.ok(DRAFT_CUT_INPUTS>=40);
assert.ok(G.STEP_ID.test('draft_cut')&&!G.STEP_ID.test('draft-cut'));

// A commercial built through the application's own rules.
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';
function world(shots=[{id:'A',title:'Opening'},{id:'B',title:'Close'}],rule=true){
 const line=model.seedLine(PROJECT,'Synthetic owner');line.revision=200;line.plan_version=4;line.shots=shots;line.candidates={};const have={};let n=0,clock=T0-3600000;
 if(rule)line.rules={draft_cut:{set_at:iso(T0-3000000),set_by:'synthetic-owner'}};
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0');
 const put=(id,stored)=>{const role=node(id).role,v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash:sha('bytes '+(++n)),size:100,mime:media(role),duration_ms:media(role).startsWith('image')||role==='script'?null:5000,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=1000),created_by:'synthetic'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]=stored?{via:'relay',tier:null,withdrawn_at:null,produced_by:'synthetic-session',job:null,...stored}:{via:'owner',tier:null,withdrawn_at:null};return v;};
 const decide=(v,decision='approved',ticks=true,scopes=node(v.node_id).scopes)=>{if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:ticks,heard_audio:ticks});
  const d={id:uuid(),version_id:v.id,hash:v.hash,decision,scopes,note:'',actor:'synthetic',created_at:iso(clock+=1000),watched_entire:ticks,heard_audio:ticks,input_versions:{...v.input_versions}};line.decisions.push(d);return d;};
 const state=id=>model.statusFor(line,id,have),snapshot=()=>({mode:'pilot',rollout:{project_id:PROJECT,stage:'review',ceiling:'review',default_stage:'disabled',validation:false,revision:3,updated_at:iso(T0-7200000),storage:'ready'},line,steps:model.nodes(line).map(x=>({...x,...model.statusFor(line,x.id,have)})),server_time:iso(clock+5000)});
 const gate=()=>gateFor(snapshot(),iso(clock+5000));
 const file=(more={})=>({...gate(),checked_at:iso(clock+345000),read_at:iso(clock+305000),answers:[],...more});
 const ask=(more={})=>({quote:2.75,send:[],now:clock+345000,project_id:PROJECT,...more});
 const statuses=()=>Object.fromEntries(snapshot().steps.map(s=>[s.id,{state:s.state,reasons:s.reasons}]));
 return {line,have,node,put,decide,state,gate,file,ask,statuses,tick:ms=>{clock+=ms;},get clock(){return clock;}};
}
// Everything up to approved 480p drafts of every clip, with the music and the end card approved.
function drafted(w){
 for(const id of ['script','scene','voice','animatic'])w.decide(w.put(id));
 const drafts={};for(const shot of w.line.shots){w.decide(w.put(shot.id+':reference'));drafts[shot.id]=w.put(shot.id+':clip',{tier:'draft'});w.decide(drafts[shot.id]);}
 const music=w.put('music'),endcard=w.put('endcard');w.decide(music);w.decide(endcard);
 return {drafts,music,endcard,voice:w.line.versions.find(v=>v.id===w.line.current.voice)};
}
const editList=(w,made)=>[...w.line.shots.map(s=>({step:s.id+':clip',sha256:made.drafts[s.id].hash})),{step:'voice',sha256:made.voice.hash},{step:'music',sha256:made.music.hash},{step:'endcard',sha256:made.endcard.hash}];
const finalOf=(w,shot,made)=>({tier:'final',send:[{step:shot+':reference',sha256:w.line.versions.find(v=>v.id===w.line.current[shot+':reference']).hash},{step:shot+':clip',sha256:made.drafts[shot].hash}],quote:2.75});

// 1. With the rule off nothing changes: no step, no rules key, finals are bought as before.
{const w=world(undefined,false),made=drafted(w);
 assert.equal(w.node('draft_cut'),undefined);assert.ok(!w.gate().steps.some(s=>s.id==='draft_cut'));assert.equal(w.gate().rules,undefined);
 assert.equal(mayProduce(w.file(),'A:clip',w.ask(finalOf(w,'A',made))).code,'pass');}

// 2. With the rule on the step is there, after the end card and before the full cut, and waits on each clip's 480p draft.
{const w=world();
 const ids=model.nodes(w.line).map(n=>n.id);assert.ok(ids.indexOf('draft_cut')>ids.indexOf('endcard')&&ids.indexOf('draft_cut')<ids.indexOf('final'));
 assert.deepEqual(w.node('draft_cut').depends_on,['A:clip','B:clip','voice','music','endcard']);assert.equal(w.node('draft_cut').title,'Draft cut · 480p');
 for(const id of ['script','scene','voice','animatic'])w.decide(w.put(id));for(const s of ['A','B'])w.decide(w.put(s+':reference'));
 const a=w.put('A:clip',{tier:'draft'});w.decide(a);w.put('B:clip',{tier:'draft'});w.decide(w.put('music'));w.decide(w.put('endcard'));
 const waiting=w.state('draft_cut');assert.equal(waiting.state,'locked');assert.deepEqual(waiting.reasons,['Approve the 480p draft of Close · native clip']);
 assert.ok(readGateFile(w.file()),'The gate reads with the step locked');assert.deepEqual(w.gate().rules.draft_cut,{since:iso(T0-3000000)});
 assert.match(mayOffer(w.file(),'draft_cut',w.ask({sha256:sha('cut')})).reason,/approve the 480p draft of Close · native clip first/);}

// 3. Every draft approved: the step is ready, every 1080p final waits on it, and the draft cut is offered with its whole edit list and nothing else.
{const w=world(),made=drafted(w);
 assert.equal(w.state('draft_cut').state,'ready');assert.ok(readGateFile(w.file()));
 for(const shot of ['A','B']){const check=mayProduce(w.file(),shot+':clip',w.ask(finalOf(w,shot,made)));assert.equal(check.code,'locked');assert.equal(check.reason,CUT_FIRST);}
 const list=editList(w,made);
 assert.equal(mayOffer(w.file(),'draft_cut',w.ask({sha256:sha('cut'),send:list})).code,'pass');
 assert.match(mayOffer(w.file(),'draft_cut',w.ask({sha256:sha('cut'),send:list.slice(1)})).reason,/Name every file the draft cut is made from\. Missing: Opening · native clip\./);
 assert.match(mayOffer(w.file(),'draft_cut',w.ask({sha256:sha('cut'),send:[{...list[0],sha256:sha('another take')},...list.slice(1)]})).reason,/differs from the 480p draft the owner approved/);
 assert.equal(mayOffer(w.file(),'draft_cut',w.ask({sha256:sha('cut'),send:list,tier:'draft'})).code,'locked');
 // The Site takes the same edit list, and no provider job.
 const candidate=extra=>({via:'relay',produced_by:'synthetic-session',tier:null,inputs:list.map(i=>({node_id:i.step,sha256:i.sha256})),job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,...extra});
 assert.ok(C.validateCandidate(candidate()).candidate);
 assert.deepEqual(C.candidateRefusals(w.line,'draft_cut',candidate(),w.statuses(),{sha256:sha('cut'),review_since:iso(T0-7200000)}),[]);
 assert.ok(C.candidateRefusals(w.line,'draft_cut',candidate({inputs:candidate().inputs.slice(1)}),w.statuses(),{sha256:sha('cut')}).some(r=>/Opening · native clip is missing/.test(r)));
 assert.ok(C.candidateRefusals(w.line,'draft_cut',candidate({job:{provider:'higgsfield',account_ref:'main',job_id:'job-1',model:'m',submitted_at:iso(T0),charge:{amount_minor:100,scale:2,unit:'HF'},historic:false}}),w.statuses(),{sha256:sha('cut')}).some(r=>/carries no provider job/.test(r)));
 assert.ok(C.candidateRefusals(w.line,'draft_cut',candidate({inputs:[{node_id:'A:clip',sha256:sha('another')},...candidate().inputs.slice(1)]}),w.statuses(),{sha256:sha('cut')}).some(r=>/480p draft the owner approved/.test(r)));}

// 4. Approved only watched and heard whole; once approved, finals are bought and placed, and the draft cut stays approved through them.
{const w=world(),made=drafted(w),cut=w.put('draft_cut',{inputs:[]});
 assert.equal(w.state('draft_cut').state,'review');
 assert.throws(()=>w.decide(cut,'approved',false),/Confirm that you reviewed the entire exact version/);
 // A record of an approval with no ticks, however it got there, counts for nothing.
 w.line.decisions.push({id:'unticked',version_id:cut.id,hash:cut.hash,decision:'approved',scopes:['full_picture','full_sound'],note:'',actor:'synthetic',created_at:iso(w.clock+1),watched_entire:false,heard_audio:false,input_versions:{...cut.input_versions}});
 assert.equal(w.state('draft_cut').state,'review');
 w.decide(cut);assert.equal(w.state('draft_cut').state,'approved');assert.ok(readGateFile(w.file()));
 assert.equal(mayProduce(w.file(),'A:clip',w.ask(finalOf(w,'A',made))).code,'pass');
 // A final made and offered: the clip waits on him above its approved draft, the draft cut still reads approved, and the gate still reads.
 const final=w.put('A:clip',{tier:'final'});assert.equal(w.state('A:clip').state,'review');assert.equal(w.state('draft_cut').state,'approved');assert.ok(readGateFile(w.file()),'An approved draft cut over a clip whose final waits on him reads');
 w.decide(final);assert.equal(w.state('A:clip').state,'approved');assert.equal(w.state('draft_cut').state,'approved','Approving a final leaves the draft cut where it was');
 assert.equal(model.cutDraftOf(w.line,w.node('A:clip')).id,made.drafts.A.id);
 // A new music version under it reopens the step: it reads stale, and every final the rule binds waits again.
 w.decide(w.put('music'));const stale=w.state('draft_cut');assert.equal(stale.state,'blocked');assert.ok(stale.reasons.includes('Upstream inputs changed; create a version against the current inputs'));
 assert.equal(mayProduce(w.file(),'B:clip',w.ask(finalOf(w,'B',made))).reason,CUT_FIRST);}

// 5. A draft sent back, or replaced, reopens the draft cut too.
{const w=world(),made=drafted(w),cut=w.put('draft_cut',{inputs:[]});w.decide(cut);assert.equal(w.state('draft_cut').state,'approved');
 w.decide(made.drafts.B,'changes_requested');assert.equal(w.state('draft_cut').state,'blocked');assert.equal(model.dependencies(w.line,w.node('draft_cut'))['B:clip'],null);
 const again=w.put('B:clip',{tier:'draft'});w.decide(again);assert.equal(w.state('draft_cut').state,'blocked','A replaced draft is a new input');
 assert.equal(model.dependencies(w.line,w.node('draft_cut'))['B:clip'],again.id);}

// 6. Take 3 binds only finals submitted after he turned it on: one already bought is placed, on the session's gate and on the Site, and one made
// before the loop too. A check is a new job, so every check is bound.
{const w=world(),made=drafted(w),since=Date.parse(w.line.rules.draft_cut.set_at);
 const offerFinal=(submitted,historic=false)=>mayOffer(w.file(),'A:clip',w.ask({...finalOf(w,'A',made),sha256:sha('final A'),submitted_at:iso(submitted),historic}));
 assert.equal(offerFinal(since+60000).reason,CUT_FIRST);assert.notEqual(offerFinal(since-60000).reason,CUT_FIRST);
 const job=(submitted,historic=false)=>({provider:'higgsfield',account_ref:'main credits workspace',job_id:'job-'+submitted,model:'Seedance 2.5 1080p',submitted_at:iso(submitted),charge:{amount_minor:2400,scale:2,unit:'HF'},historic});
 const final=j=>({via:'relay',produced_by:'synthetic-session',tier:'final',inputs:[{node_id:'A:reference',sha256:w.line.versions.find(v=>v.id===w.line.current['A:reference']).hash},{node_id:'A:clip',sha256:made.drafts.A.hash}],job:j,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null});
 const site=j=>C.candidateRefusals(w.line,'A:clip',final(j),w.statuses(),{sha256:sha('final A'),review_since:iso(T0-7200000)});
 assert.ok(site(job(since+60000)).includes(CUT_FIRST));assert.ok(!site(job(since-60000)).includes(CUT_FIRST),'A final bought before the rule is placed');
 // With the draft cut approved nothing is held.
 const cut=w.put('draft_cut',{inputs:[]});w.decide(cut);assert.ok(!site(job(since+60000)).includes(CUT_FIRST));assert.notEqual(offerFinal(since+60000).reason,CUT_FIRST);}

// 7. Take 3: read strictly from a record that holds it, no longer turned on (2026-10-27), turned off in one sentence, and its step kept for history once it
// holds a version, with nothing held any more.
{assert.equal(R.STANDING_RULES.draft_cut,false);assert.ok(R.RULE_NAMES.includes('draft_cut'));
 const line={shots:[{id:'A',title:'Opening'}],versions:[]},on={rules:{draft_cut:{set_at:iso(T0),set_by:'owner'}}};
 const asked=R.rulesAfter(line,{draft_cut:{on:true}},iso(T0),'owner');assert.deepEqual(asked.changed,[]);assert.deepEqual(asked.errors,['draft_cut: '+R.NO_DRAFT_CUT]);
 assert.deepEqual(R.rulesAfter({...line,rules:on.rules},{draft_cut:{on:true}},iso(T0+1000),'owner').changed,[],'Saving it on again on a record that holds it is no change');
 assert.deepEqual(R.rulesAfter({...line,rules:on.rules},{draft_cut:{on:false}},iso(T0+1000),'owner').rules,null);
 assert.deepEqual(R.rulesPreview(line,{draft_cut:{on:true}}),[]);assert.match(R.rulesPreview({...line,rules:on.rules},{draft_cut:{on:false}})[0].sentence,/1080p finals no longer wait on a 480p draft cut\. A draft cut already on record stays in the history\./);
 for(const bad of [{draft_cut:{set_at:'yesterday',set_by:'owner'}},{draft_cut:{set_at:iso(T0),set_by:'owner',extra:1}},{draft_cut:true}])assert.equal(R.readRules({rules:bad}).unread,true);
 const w=world(),made=drafted(w);w.decide(w.put('draft_cut',{inputs:[]}));delete w.line.rules;
 assert.ok(w.node('draft_cut'),'A draft cut on record keeps its step');assert.ok(readGateFile(w.file()));assert.equal(mayProduce(w.file(),'A:clip',w.ask(finalOf(w,'A',made))).code,'pass');
 // A gate that says the rule is on and carries no draft cut step is no gate.
 const x=world(),file=x.file(),noStep={...file,steps:file.steps.filter(s=>s.id!=='draft_cut')};assert.ok(readGateFile(file));assert.equal(readGateFile(noStep),null);}

// 8. Fourteen shots: the draft cut names seventeen files, past the twelve any other job may name.
{const shots=Array.from({length:14},(_,i)=>({id:'S'+(i+1),title:'Shot '+(i+1)})),w=world(shots),made=drafted(w),list=editList(w,made);
 assert.equal(list.length,17);assert.equal(mayOffer(w.file(),'draft_cut',w.ask({sha256:sha('cut'),send:list})).code,'pass');
 const candidate={via:'relay',produced_by:'synthetic-session',tier:null,inputs:list.map(i=>({node_id:i.step,sha256:i.sha256})),job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null};
 assert.ok(C.validateCandidate(candidate).candidate);assert.deepEqual(C.candidateRefusals(w.line,'draft_cut',candidate,w.statuses(),{sha256:sha('cut')}),[]);
 assert.ok(C.candidateRefusals(w.line,'S1:clip',{...candidate,tier:'draft'},w.statuses(),{sha256:sha('clip')}).includes('A job names at most 12 input files'));}

// 1080p first (2026-10-20). With the rule on, a clip on the draft route still waits for the draft cut;
// a clip with no draft on record takes its 1080p final first, from the same inputs and naming no draft, and the rule about the 480p drafts does not bind it.
// The draft cut then stands on each clip's approved draft, or on its approved 1080p take when it never had a draft.
{const w=world();
 for(const id of ['script','scene','voice','animatic'])w.decide(w.put(id));
 for(const shot of ['A','B'])w.decide(w.put(shot+':reference'));
 const a=w.put('A:clip',{tier:'draft'});w.decide(a);
 const still=shot=>({step:shot+':reference',sha256:w.line.versions.find(v=>v.id===w.line.current[shot+':reference']).hash});
 assert.equal(mayProduce(w.file(),'A:clip',w.ask({tier:'final',send:[still('A'),{step:'A:clip',sha256:a.hash}]})).reason,CUT_FIRST,'the drafted clip still waits for the draft cut');
 const first=mayProduce(w.file(),'B:clip',w.ask({tier:'final',send:[still('B')]}));assert.equal(first.code,'pass','a clip with no draft takes a 1080p first take: '+first.reason);
 assert.equal(mayProduce(w.file(),'B:clip',w.ask({tier:'final',send:[still('B'),{step:'B:clip',sha256:sha('no draft')}]})).code,'input_mismatch','and names no draft of its own');
 const offer={tier:'final',inputs:[{node_id:'B:reference',sha256:still('B').sha256}],job:{provider:'higgsfield',account_ref:'synthetic',job_id:'job-b',model:'seedance_2_5',submitted_at:iso(T0),charge:{amount_minor:15,scale:0,unit:'HF'},historic:false}};
 assert.ok(!C.candidateRefusals(w.line,'B:clip',offer,w.statuses(),{sha256:sha('b final'),review_since:iso(T0-7200000)}).some(r=>/480p|draft cut/.test(r)),'the server takes it on the same terms');
 const b=w.put('B:clip',{via:'relay',tier:'final'});w.decide(b);
 assert.deepEqual(['A','B'].map(shot=>model.cutDraftOf(w.line,w.node(shot+':clip'))?.id),[a.id,b.id],'the draft cut stands on A\'s approved draft and on B\'s approved 1080p take');}

console.log('PASS: draft cut, as a record from before 2026-10-27 holds it. A clip with no 480p draft takes a 1080p first take, unbound by the rule, and the draft cut stands on it. Off: nothing changes. On: the step waits on each clip\'s approved 480p draft and reads in the gate; every 1080p final check and bound offer reads "'+CUT_FIRST+'" until it is approved; it is offered with its whole edit list and no job, and approved only watched and heard whole; finals made and approved above it leave it approved; a new music version, a draft sent back or replaced reopen it; a final bought before the rule, or made before the loop, is never held; the rule is read strictly with its set_at, can no longer be turned on, and its step stays for history');
