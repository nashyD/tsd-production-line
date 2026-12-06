// NO 480P DRAFT STEP (2026-10-27), once the provider dropped its draft mode, and 1080p only since 2026-10-23. Every clip is a 1080p take: the gate refuses a draft check and offer, the server's
// candidate rules refuse a draft, the draft cut rule can no longer be turned on, and a commercial with no draft on record draws no Drafts row. A record from
// before, with its drafts, its draft cut and the draft route, reads exactly as it did. Pure and local: no server, no files.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const model=await importTs('lib/production-line/model.ts'),G=await importTs('lib/production-line/gate.ts'),R=await importTs('lib/production-line/rules.ts'),C=await importTs('lib/production-line/candidates.ts'),M=await importTs('lib/production-line/metrics.ts'),S=await importTs('server/production-line/loop-switches.ts');
const {gateFor,readGateFile,mayProduce,mayOffer,NO_DRAFT,CUT_FIRST}=G;
const T0=Date.parse('2026-10-27T15:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),PROJECT='pilot';

// 1. The one sentence, and the switches: a draft cut and an upscaled final can no longer be turned on; a draft cut is still a rule the record may hold.
assert.equal(NO_DRAFT,'The 480p draft step left the line on 2026-10-27: every clip is a 1080p take, checked and offered with --tier final');
assert.match(R.NO_DRAFT_CUT,/^The 480p draft cut left the line on 2026-10-27/);
assert.equal(S.WAVE2.draft_cut,false);assert.equal(S.WAVE2.upscale_finals,false);assert.deepEqual(S.heldBack(['draft_cut','upscale_finals','cards','lessons']),['draft_cut','upscale_finals','cards'],'since 2026-11-04 the card rule is held back too');
assert.equal(R.STANDING_RULES.draft_cut,false);assert.ok(R.RULE_NAMES.includes('draft_cut'),'the rule is still read from a record that holds it');
assert.ok(G.STEP_ID.test('draft_cut'),'the step id still reads, for a commercial that has the step');

// A commercial built through the application's own rules, on one Animatic like every commercial in review.
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';
function world(shots=[{id:'A',title:'Opening'},{id:'B',title:'Close'}],rules=null){
 const line=model.seedLine(PROJECT,'Synthetic owner');line.revision=200;line.plan_version=4;line.shots=shots;line.candidates={};line.one_animatic={set_at:iso(T0-7200000),set_by:'release:layout'};const have={};let n=0,clock=T0-3600000;
 if(rules)line.rules=rules;
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0');
 const put=(id,stored)=>{const role=node(id).role,v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash:sha('bytes '+(++n)),size:100,mime:media(role),duration_ms:media(role).startsWith('image')||role==='script'?null:5000,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=1000),created_by:'synthetic'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]=stored?{via:'relay',tier:null,withdrawn_at:null,produced_by:'synthetic-session',job:null,...stored}:{via:'owner',tier:null,withdrawn_at:null};return v;};
 const decide=(v,decision='approved',ticks=true,scopes=node(v.node_id).scopes)=>{if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:ticks,heard_audio:ticks});
  const d={id:uuid(),version_id:v.id,hash:v.hash,decision,scopes,note:'',actor:'synthetic',created_at:iso(clock+=1000),watched_entire:ticks,heard_audio:ticks,input_versions:{...v.input_versions}};line.decisions.push(d);return d;};
 const state=id=>model.statusFor(line,id,have),snapshot=()=>({mode:'pilot',rollout:{project_id:PROJECT,stage:'review',ceiling:'review',default_stage:'disabled',validation:false,revision:3,updated_at:iso(T0-7200000),storage:'ready'},line,steps:model.nodes(line).map(x=>({...x,...model.statusFor(line,x.id,have)})),assets:Object.keys(have).map(id=>({id,available:true})),server_time:iso(clock+5000)});
 const gate=()=>gateFor(snapshot(),iso(clock+5000));
 const file=(more={})=>({...gate(),checked_at:iso(clock+345000),read_at:iso(clock+305000),answers:[],...more});
 const ask=(more={})=>({quote:2.75,send:[],now:clock+345000,project_id:PROJECT,...more});
 const statuses=()=>Object.fromEntries(snapshot().steps.map(s=>[s.id,{state:s.state,reasons:s.reasons}]));
 const still=shot=>({step:shot+':reference',sha256:line.versions.find(v=>v.id===line.current[shot+':reference']).hash});
 return {line,have,node,put,decide,state,gate,file,ask,statuses,snapshot,still,tick:ms=>{clock+=ms;},get clock(){return clock;}};
}
const job=more=>({provider:'higgsfield',account_ref:'synthetic',job_id:'job-'+sha(JSON.stringify(more)).slice(0,8),model:'Seedance 2.5',submitted_at:iso(T0),charge:{amount_minor:4800,scale:2,unit:'HF'},historic:false,...more});
const candidate=(more={})=>({via:'relay',produced_by:'synthetic-session',tier:'final',inputs:[],job:job(),unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,...more});

// 2. THE GATE. A clip with its still approved is open for one 1080p final and for nothing else: a draft check or offer is refused with the sentence, with and
// without --historic, and a clip asked for with no tier is told to say final. The gate's shape is the one every checkout reads.
{const w=world();w.decide(w.put('script'));w.decide(w.put('animatic'));w.decide(w.put('A:reference'));w.tick(60000);
 assert.ok(readGateFile(w.file()));assert.equal(w.gate().format,'tsdpl-gate.v1');assert.ok(!w.gate().steps.some(s=>s.role==='draft_cut'));assert.equal(w.gate().rules,undefined);
 const final=mayProduce(w.file(),'A:clip',w.ask({tier:'final',send:[w.still('A')]}));assert.equal(final.code,'pass',final.reason);assert.match(final.reason,/\(final\)/);
 const draft=mayProduce(w.file(),'A:clip',w.ask({tier:'draft',send:[w.still('A')]}));assert.equal(draft.code,'locked');assert.equal(draft.reason,NO_DRAFT+'.');
 assert.equal(mayProduce(w.file(),'A:clip',w.ask({send:[w.still('A')]})).reason,'A clip is checked and offered as its 1080p final: say --tier final.');
 assert.equal(mayOffer(w.file(),'A:clip',w.ask({tier:'draft',send:[w.still('A')],sha256:sha('take')})).reason,NO_DRAFT+'.');
 assert.equal(mayOffer(w.file(),'A:clip',w.ask({tier:'draft',send:[w.still('A')],sha256:sha('old take'),historic:true,submitted_at:iso(T0-86400000)})).reason,NO_DRAFT+'.');
 assert.equal(mayOffer(w.file(),'A:clip',w.ask({tier:'final',send:[w.still('A')],sha256:sha('take')})).code,'pass');
 assert.equal(mayProduce(w.file(),'A:reference',w.ask({tier:'draft'})).reason,NO_DRAFT+'.','the sentence comes before any other word about tiers');
 // A final named as its own input, with no draft beneath it, is still refused as it was (1080p first, 2026-10-20).
 assert.equal(mayProduce(w.file(),'A:clip',w.ask({tier:'final',send:[w.still('A'),{step:'A:clip',sha256:sha('no such draft')}]})).code,'input_mismatch');
 // Placed and approved as the final, the clip is settled and the full cut opens on it.
 const take=w.put('A:clip',{tier:'final',inputs:[{node_id:'A:reference',sha256:w.still('A').sha256}],job:job()});assert.equal(w.state('A:clip').state,'review');w.decide(take);
 assert.equal(w.state('A:clip').state,'approved');assert.equal(w.gate().steps.find(s=>s.id==='A:clip').approved_draft_sha256,null);
 assert.equal(mayProduce(w.file(),'A:clip',w.ask({tier:'final',send:[w.still('A')]})).reason,'This clip is already approved. A new version would replace an approved one.');}

// 3. THE SERVER'S CANDIDATE RULES. A candidate tagged draft is refused in the same sentence, an untagged new clip is told to tag itself final, and a final
// with the still as its one input is taken; the candidate shape still reads a draft, so a record from before validates.
{const w=world();w.decide(w.put('script'));w.decide(w.put('animatic'));w.decide(w.put('A:reference'));w.tick(60000);
 const offered={sha256:sha('take'),review_since:iso(T0-7200000)},start={node_id:'A:reference',sha256:w.still('A').sha256};
 assert.ok(C.validateCandidate(candidate({tier:'draft',inputs:[start]})).candidate,'the shape still reads a draft');
 assert.ok(C.candidateRefusals(w.line,'A:clip',candidate({tier:'draft',inputs:[start]}),w.statuses(),offered).includes(NO_DRAFT));
 assert.ok(C.candidateRefusals(w.line,'A:clip',candidate({tier:'draft',inputs:[start],job:job({historic:true,submitted_at:iso(T0-86400000)})}),w.statuses(),offered).includes(NO_DRAFT),'made before the loop is no exception');
 assert.ok(C.candidateRefusals(w.line,'A:clip',candidate({tier:null,inputs:[start]}),w.statuses(),offered).includes('Tag a new clip as the 1080p final'));
 assert.deepEqual(C.candidateRefusals(w.line,'A:clip',candidate({inputs:[start]}),w.statuses(),offered),[]);
 assert.ok(!C.candidateRefusals(w.line,'A:reference',candidate({tier:'draft',inputs:[]}),w.statuses(),offered).includes(NO_DRAFT),'a still is refused for its tier in its own words');}

// 4. THE STANDING RULES. Turning the draft cut on is refused; one on record from before reads, binds as it did and can be turned off; the form's preview for
// turning it on is empty, so no row promises a draft cut.
{const line={shots:[{id:'A',title:'Opening'}],versions:[]},on={draft_cut:{set_at:iso(T0-86400000),set_by:'owner'}};
 const asked=R.rulesAfter(line,{draft_cut:{on:true}},iso(T0),'owner');assert.deepEqual(asked.changed,[]);assert.deepEqual(asked.errors,['draft_cut: '+R.NO_DRAFT_CUT]);
 assert.deepEqual(R.rulesPreview(line,{draft_cut:{on:true}}),[]);
 assert.deepEqual(R.readRules({rules:on}),{rules:on,unread:false});
 assert.deepEqual(R.rulesAfter({...line,rules:on},{draft_cut:{on:true}},iso(T0),'owner').changed,[],'on again is no change');
 const off=R.rulesAfter({...line,rules:on},{draft_cut:{on:false}},iso(T0),'owner');assert.deepEqual([off.changed,off.rules,off.errors],[['draft_cut'],null,[]]);
 assert.match(R.rulesPreview({...line,rules:on},{draft_cut:{on:false}})[0].sentence,/no longer wait on a 480p draft cut/);
 // With other rows in the same save, the refusal stops the whole save, as any error does.
 assert.ok(R.rulesAfter(line,{lessons:{on:true},draft_cut:{on:true}},iso(T0),'owner').errors.length===1);assert.deepEqual(R.rulesAfter(line,{lessons:{on:true}},iso(T0),'owner').changed,['lessons']);}

// 5. THE MODEL. A new commercial has no draft cut step; one that holds the rule or a draft cut version from before keeps it, so its history reads.
{const w=world();assert.equal(w.node('draft_cut'),undefined);assert.deepEqual(model.nodes(w.line).map(n=>n.role).filter((r,i,a)=>a.indexOf(r)===i),['script','animatic','reference','clip','music','endcard','final']);
 const old=world(undefined,{draft_cut:{set_at:iso(T0-86400000),set_by:'owner'}});assert.equal(old.node('draft_cut').title,'Draft cut · 480p');
 const held=world();for(const id of ['script','animatic','A:reference','B:reference','music','endcard'])held.decide(held.put(id));for(const s of ['A','B'])held.decide(held.put(s+':clip',{tier:'draft'}));
 held.line.rules={draft_cut:{set_at:iso(T0-86400000),set_by:'owner'}};held.decide(held.put('draft_cut',{inputs:[]}));delete held.line.rules;
 assert.ok(held.node('draft_cut'),'a draft cut on record keeps its step with the rule turned off');assert.ok(readGateFile(held.file()));
 // Its drafted clips still go the draft route: a final over the approved draft, naming it.
 const draft=held.line.versions.find(v=>v.id===held.line.current['A:clip']);
 assert.equal(mayProduce(held.file(),'A:clip',held.ask({tier:'final',send:[held.still('A'),{step:'A:clip',sha256:draft.hash}]})).code,'pass');
 assert.equal(mayProduce(held.file(),'A:clip',held.ask({tier:'draft',send:[held.still('A')]})).reason,NO_DRAFT+'.','no new draft, on the draft route either');}

// 6. THE BAR. With no draft on record there is no Drafts row and no draft cut segment: the stages run Stills, 1080p finals, Music, End card, Final cut, and
// the Finals row carries each clip's own state. A record with a draft, or a draft cut, keeps its Drafts row.
{const w=world();w.decide(w.put('script'));w.decide(w.put('animatic'));w.decide(w.put('A:reference'));w.put('B:reference');
 let bar=M.barFor(w.snapshot());assert.ok(bar,'the bar reads');
 assert.deepEqual(bar.segments.map(s=>s.key),['script','animatic','stills','finals','music','endcard','final']);assert.deepEqual(bar.tiles.drafts,[]);
 const finals=()=>bar.tiles.finals.map(t=>[t.shot_id,t.state,t.state_words,t.look]);
 assert.deepEqual(finals(),[['A','not_made','Not made','with_producer'],['B','locked','Locked','locked']],'an open clip is not made, one under an undecided still is locked');
 assert.deepEqual([bar.segments.find(s=>s.key==='finals').words,bar.segments.find(s=>s.key==='finals').not_made],['Not made',1]);
 // What approving the still opens is the 1080p final for its shot.
 assert.deepEqual(M.lineFigures(w.snapshot()).next_opens,{label:'the 1080p final for Close',cost:null,step_id:'B:reference'});
 w.decide(w.line.versions.find(v=>v.id===w.line.current['B:reference']));
 const take=w.put('A:clip',{tier:'final',inputs:[{node_id:'A:reference',sha256:w.still('A').sha256}],job:job()});bar=M.barFor(w.snapshot());
 assert.deepEqual(finals(),[['A','waiting','Your move','waiting_on_you'],['B','not_made','Not made','with_producer']]);assert.equal(M.openingStepFor(w.snapshot()),'A:clip');
 w.decide(take);bar=M.barFor(w.snapshot());assert.deepEqual(finals()[0],['A','approved','Approved v1','approved']);assert.equal(bar.segments.find(s=>s.key==='finals').words,'1 of 2 approved');
 assert.ok(!M.lineFigures(w.snapshot()).first_pass.some(p=>p.key==='drafts'));assert.deepEqual(M.lineFigures(w.snapshot()).first_pass.find(p=>p.key==='finals'),{key:'finals',decided:1,approved_first:1});
 // A clip is in its finals stage and in no other segment.
 assert.deepEqual(bar.segments.filter(s=>s.step_ids.includes('A:clip')).map(s=>s.key),['finals']);
 // A record from before: one clip drafted, the other a 1080p first take. The Drafts row stays, with its draft approved and the first take's shot skipped there.
 const old=world();old.decide(old.put('script'));old.decide(old.put('animatic'));for(const s of ['A','B'])old.decide(old.put(s+':reference'));
 old.decide(old.put('A:clip',{tier:'draft'}));old.decide(old.put('B:clip',{tier:'final'}));const was=M.barFor(old.snapshot());
 assert.deepEqual(was.segments.map(s=>s.key),['script','animatic','stills','drafts','finals','music','endcard','final']);
 assert.deepEqual(was.tiles.drafts.map(t=>[t.shot_id,t.look]),[['A','draft_approved'],['B','not_reviewed_here']]);assert.deepEqual(was.tiles.finals.map(t=>[t.shot_id,t.look]),[['A','with_producer'],['B','approved']]);
 // A draft cut step alone keeps the row too.
 const cut=world(undefined,{draft_cut:{set_at:iso(T0-86400000),set_by:'owner'}});cut.decide(cut.put('script'));assert.deepEqual(M.barFor(cut.snapshot()).segments.map(s=>s.key),['script','animatic','stills','drafts','draft_cut','finals','music','endcard','final']);}

// 7. THE DRAFT ROUTE still reads for a record that holds it: the sentence for a 1080p final over a draft that is not approved, and the draft cut's hold.
{const w=world(undefined,{draft_cut:{set_at:iso(T0-86400000),set_by:'owner'}});for(const id of ['script','animatic','A:reference','B:reference','music','endcard'])w.decide(w.put(id));
 const a=w.put('A:clip',{tier:'draft'});w.decide(a);w.put('B:clip',{tier:'draft'});
 assert.equal(mayProduce(w.file(),'A:clip',w.ask({tier:'final',send:[w.still('A'),{step:'A:clip',sha256:a.hash}]})).reason,CUT_FIRST);
 assert.equal(w.state('draft_cut').state,'locked');assert.deepEqual(w.state('draft_cut').reasons,['Approve the 480p draft of Close · native clip']);}

// 8. BOUGHT BEFORE APPROVAL. A 1080p final with no draft on record rests on the approvals above it and on nothing else: a job submitted after its still was
// approved carries no stamp, and one submitted before it does. A record from before, with its approved draft, still counts the draft's approval. (The loop
// drill found the stamp on every final after release R: the rule read an absent draft as an approval at no known time.)
{const w=world();w.decide(w.put('script'));w.decide(w.put('animatic'));const ok=w.decide(w.put('A:reference'));w.tick(60000);
 const bought=(at,shot,submitted_at)=>C.boughtBeforeApproval(at.snapshot(),at.node(shot+':clip'),{tier:'final',job:job({submitted_at})},iso(at.clock+5000)),after=d=>iso(Date.parse(d.created_at)+500),before=d=>iso(Date.parse(d.created_at)-500);
 assert.equal(bought(w,'A',after(ok)),false,'a final with no draft, bought after its still was approved, is stamped as bought before approval');assert.equal(bought(w,'A',before(ok)),true);
 const old=world();old.decide(old.put('script'));old.decide(old.put('animatic'));old.decide(old.put('A:reference'));old.tick(60000);const draft=old.decide(old.put('A:clip',{tier:'draft'}));old.tick(60000);
 assert.equal(bought(old,'A',before(draft)),true,'a final over an approved draft rests on that draft\'s approval');assert.equal(bought(old,'A',after(draft)),false);}

console.log('PASS: no 480p draft step. The gate and the server refuse a draft check, offer or candidate with "'+NO_DRAFT+'", made before the loop included; a clip with no tier is told to say final; the draft cut rule cannot be turned on and one on record can be turned off; a new commercial has no draft cut step; its bar has no Drafts row and its Finals row carries each clip\'s state, and what a still\'s approval opens is the 1080p final; a record with a draft or a draft cut keeps its Drafts row and its draft route; a 1080p final with no draft is stamped as bought before approval by the approvals above it and by no absent draft');
