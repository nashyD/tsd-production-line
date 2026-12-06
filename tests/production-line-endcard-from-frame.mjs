import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';
// A PAID END CARD GENERATED FROM A FRAME OF AN APPROVED CLIP. The Shoulder's moving end card is an 80 HF take that started on S11's last
// frame with no 3D guide, so it could not attest a guide, and offering it with no job would have hidden a paid job. Operation endcard_from_frame says what
// happened: no guide, the clip and frame it started on, and the job, which stays on the offer. This suite holds the contract, its binding to the approved
// clip, the clip as an input of the card (a retake sends the card stale), the meter counting the job once, the full cut taking the card as its last picture
// item, and that every other end card offer and every other step reads as it did.
const R=await importTs('lib/production-line/producer-review.ts'),M=await importTs('lib/production-line/model.ts'),S=await importTs('server/production-line/candidate-store.ts'),K=await importTs('lib/production-line/keep-approvals.ts'),N=await importTs('lib/production-line/review-notifications.ts');
const {spendFor}=await importTs('lib/production-line/spend.ts'),{manifestReasons}=await importTs('lib/production-line/final-cut.ts'),{assemblyFromEdl}=await importTs('lib/production-line/edl-assembly.ts');
const sha=s=>createHash('sha256').update(s).digest('hex'),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),now=new Date().toISOString(),bought=new Date(Date.now()-3600000).toISOString();
const output=sha('The-Shoulder-End-card-v1.mp4'),clipHash=sha('S11 take t1'),startFrame=sha('END-start-S11-last-frame.png'),JOB='cee3b024-2c9b-4122-b1ca-f38f01f30d34';
const pass=what=>({status:'pass',finding:'Synthetic finding for '+what+'; this fixture is not production evidence.'});
const card=()=>({format:'tsdpl-producer-review.v1',output_sha256:output,step_id:'endcard',shot_id:'endcard',produced_by:'test-producer',inspected_at:now,operation:'endcard_from_frame',change_scope:'new_shot',
 guide:null,scene:null,guide_visually_compared:false,new_generation_performed:true,guide_used_as_generation_input:false,guide_role_for_this_operation:'none',
 target:null,target_visually_compared:false,job_id:JOB,source_clip:{step_id:'s11:clip',version_id:id(30),sha256:clipHash},
 extraction:{tool:{name:'ffmpeg',version:'8.1',binary_sha256:sha('ffmpeg binary')},method:'ffmpeg 8.1 decoded frame 97 of 97 of the clip with exact frame selection, no scaling, and compared it with the PNG.'},
 frame_evidence:{start_frame_sha256:startFrame,clip_sha256:clipHash,frame_index:96,frame_count:97,last_frame:true,width:1080,height:1920,scaling:'none',output_format:'png',reproduction_script:{receipt:'frame-commands.txt',sha256:sha('commands')},frame_report:{receipt:'frame-report.json',sha256:sha('report')},verification_basis:'producer_report',verified_at:now,pixels_match_clip_frame:true},
 feedback:[],intended_changes:['Hold the overpass view from the end of S11 and fade in the agent card.'],preserved_features:['The framing and stopped cars of the frame the take started on.'],
 checks:Object.fromEntries(R.PRODUCER_CHECKS.map(key=>[key,pass(key)]))});
const expected={sha256:output,step:'endcard',producer:'test-producer',submitted_at:bought,has_provider_job:true,job_id:JOB,now:Date.now(),mime:'video/mp4'};

// 1. The contract. The inspection reads whole and meets every rule as written, and the frame is named in his words.
assert.deepEqual(R.readProducerReview(card()).errors,[]);assert.deepEqual(R.producerReviewRefusals(card(),expected),[]);
assert.equal(R.frameWords(card()),'last frame');
// A shape that is not this operation is no inspection at all. Above all it never claims a guide: not one named, not one compared, not one used.
for(const change of [r=>r.guide_used_as_generation_input=true,r=>r.guide_visually_compared=true,r=>r.guide={source_id:id(1),sha256:sha('guide')},r=>r.scene={source_id:id(2),sha256:sha('scene')},r=>r.guide_role_for_this_operation='comparison_only',
 r=>r.new_generation_performed=false,r=>delete r.job_id,r=>r.job_id='not a job id',r=>delete r.source_clip,r=>r.source_clip.sha256='clip',r=>r.change_scope='limited',r=>r.target={source_id:id(1),sha256:sha('guide')},r=>r.frame_evidence.scaling='lanczos',r=>r.frame_evidence.output_format='jpeg',
 r=>delete r.frame_evidence.start_frame_sha256,r=>r.frame_evidence.output_sha256=output,r=>r.frame_evidence.reproduction_script.receipt='/Users/someone/commands.txt',r=>delete r.frame_evidence.frame_report]){
 const r=card();change(r);assert.equal(R.readProducerReview(r).review,null);
}
const refused=(r,more={},pattern)=>{const out=R.producerReviewRefusals(r,{...expected,...more});assert.ok(out.length,'not refused: '+JSON.stringify(more));if(pattern)assert.ok(out.some(e=>pattern.test(e)),out.join(' | '));};
// Only at the end card, only with its job, only that job, only the MP4.
refused({...card(),step_id:'s1:reference'},{step:'s1:reference'},/at the end card only\. Every other step keeps its guide/);
refused({...card(),step_id:'s1:clip'},{step:'s1:clip'},/at the end card only/);
refused(card(),{has_provider_job:false,submitted_at:undefined,job_id:undefined},/carries the provider job that made it, so the meter counts it/);
refused(card(),{job_id:'f0486cd4-0000-4000-8000-000000000000'},/names another provider job/);
refused(card(),{mime:'image/png'},/as the MP4 the take became/);
for(const [change,pattern] of [[r=>r.source_clip.step_id='s11:reference',/frame of a clip step/],[r=>r.frame_evidence.clip_sha256=sha('other clip'),/bind the clip version/],[r=>r.frame_evidence.verified_at='2099-01-01T00:00:00Z',/future/],
 [r=>r.frame_evidence.frame_index=97,/index from 0/],[r=>r.frame_evidence.last_frame=false,/index from 0/],[r=>r.frame_evidence.frame_index=10,/index from 0/],[r=>r.frame_evidence.pixels_match_clip_frame=false,/pixel for pixel/],
 [r=>r.target={version_id:id(40),sha256:sha('old card')},/scope composition_or_occlusion/],[r=>r.change_scope='composition_or_occlusion',/scope new_shot/],
 [r=>r.frame_evidence.frame_report.sha256=r.frame_evidence.reproduction_script.sha256,/distinct files/],[r=>r.extraction.tool.binary_sha256=output,/distinct files/],[r=>r.frame_evidence.start_frame_sha256=output,/distinct files/],[r=>r.frame_evidence.start_frame_sha256=clipHash,/distinct files/]]){
 const r=card();change(r);refused(r,{},pattern);
}
for(const status of ['fail','unverified'])for(const key of R.PRODUCER_CHECKS){const r=card();r.checks[key]={status,finding:'Synthetic '+status+' finding for '+key+'.'};refused(r);}
// A read with no offer in hand, as a notification makes, knows of no job and asks for none.
assert.deepEqual(R.producerReviewRefusals(card(),{sha256:output,step:'endcard'}),[]);
assert.equal(N.reviewNotificationBody(card()),'A paid end card generated from a frame of a clip you approved is ready in your private Production Line.');

// 2. A line: S11's clip v1 approved, everything else the card and the cut need approved, nothing at the end card yet.
const available={},put=(l,nid,vid,hash,mime,inputs,duration=null)=>{const v={id:vid,node_id:nid,number:l.versions.filter(x=>x.node_id===nid).length+1,asset_id:vid+'-asset',name:nid+'.bin',hash,size:1,mime,duration_ms:duration??(/^video|^audio/.test(mime)?5000:null),input_versions:inputs,created_at:now,created_by:'test'};l.versions.push(v);l.current[nid]=vid;available[v.asset_id]=true;return v;};
const approve=(l,v,at=now)=>{const n=M.nodeFor(l,v.node_id);l.decisions.push({id:'d-'+l.decisions.length,version_id:v.id,hash:v.hash,decision:'approved',scopes:[...n.scopes],note:'',actor:'owner',created_at:at,watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}});};
const placeUp=(l,nid,vid,hash,mime,duration)=>{const v=put(l,nid,vid,hash,mime,M.dependencies(l,M.nodeFor(l,nid)),duration);approve(l,v);return v;};
const line=M.seedLine('test-only');line.speech_required=false;line.shots=[{id:'s11',title:'S11 back at it'}];line.candidates={};
placeUp(line,'script',id(10),sha('script'),'text/plain');placeUp(line,'scene',id(11),sha('scene file'),'model/gltf-binary');placeUp(line,'animatic',id(12),sha('animatic'),'video/mp4');
placeUp(line,'s11:reference',id(20),sha('S11 still'),'image/png');const clip=placeUp(line,'s11:clip',id(30),clipHash,'video/mp4',4042);const music=placeUp(line,'music',id(31),sha('music'),'audio/wav',10000);
const assets=l=>l.versions.map(v=>({id:v.asset_id,available:true})),node=M.nodeFor(line,'endcard'),sources=[];
assert.equal(M.clipStanding(line,'s11:clip'),clip.id);assert.deepEqual(R.producerBindingRefusals(line,node,card(),sources,assets(line)),[]);
const bound=(l,r,pattern)=>{const out=R.producerBindingRefusals(l,M.nodeFor(l,r.step_id),r,sources,assets(l));assert.ok(out.some(e=>pattern.test(e)),out.join(' | ')||'nothing refused');};
bound(line,{...card(),source_clip:{...card().source_clip,version_id:id(29)}},/exact stored version and hash of a clip step/);
bound(line,{...card(),source_clip:{...card().source_clip,sha256:sha('another clip')}},/exact stored version and hash/);
bound(line,{...card(),source_clip:{step_id:'s11:reference',version_id:id(20),sha256:sha('S11 still')}},/exact stored version and hash of a clip step/);
assert.ok(R.producerBindingRefusals(line,node,card(),sources,assets(line).map(a=>a.id===id(30)+'-asset'?{...a,available:false}:a)).length,'A clip with no stored bytes passed');
// A clip that waits on him, and one whose approval he took back, are none he stands behind now.
{const l=structuredClone(line);put(l,'s11:clip',id(32),sha('S11 take t2'),'video/mp4',M.dependencies(l,M.nodeFor(l,'s11:clip')));bound(l,card(),/stands approved at S11 back at it · native clip now/);}
{const l=structuredClone(line);l.decisions.push({id:'take-back',version_id:id(30),hash:clipHash,decision:'withdrawn',scopes:[...M.nodeFor(l,'s11:clip').scopes],note:'',actor:'owner',created_at:now,watched_entire:false,heard_audio:false,input_versions:{}});bound(l,card(),/stands approved/);}
// At a shot's step the binding refuses it too, whatever the offer said. And a card over a standing version keeps that version as its target.
{const r={...card(),step_id:'s11:reference',shot_id:'s11'};assert.ok(R.producerBindingRefusals(line,M.nodeFor(line,'s11:reference'),r,sources,assets(line)).some(e=>/at the end card only/.test(e)));}
{const l=structuredClone(line),old=put(l,'endcard',id(40),sha('old card'),'video/mp4',M.dependencies(l,M.nodeFor(l,'endcard')));
 bound(l,card(),/must keep the version standing here as its target/);
 const r={...card(),target:{version_id:old.id,sha256:old.hash},target_visually_compared:true,change_scope:'composition_or_occlusion'};assert.deepEqual(R.producerBindingRefusals(l,M.nodeFor(l,'endcard'),r,sources,assets(l)),[]);assert.deepEqual(R.producerReviewRefusals(r,expected),[]);
 bound(l,{...r,target:{version_id:id(39),sha256:old.hash}},/replace the version standing|exact stored original version/);}

// 3. On the Site. The record keeps the job, and every refusal above holds at placing.
const paid={provider:'higgsfield',account_ref:'main',job_id:JOB,model:'seedance_2_5',submitted_at:bought,charge:{amount_minor:8000,scale:2,unit:'HF'},historic:false};
const candidate=(more={})=>({via:'relay',produced_by:'test-producer',tier:null,inputs:[],job:paid,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,producer_review:card(),...more});
const snapshot=l=>({line:l,steps:M.nodes(l).map(n=>({id:n.id,...M.statusFor(l,n.id,available)})),source_assets:sources,assets:assets(l)});
const offered=(c,hash=output,mime='video/mp4',l=line)=>S.prepareCandidate(c,snapshot(l),M.nodeFor(l,'endcard'),hash,{stage:'review',updated_at:bought},now,available,mime,5000);
const record=offered(candidate());assert.deepEqual(record.job,paid);assert.equal(record.producer_review.operation,'endcard_from_frame');
assert.throws(()=>offered(candidate({job:null})),/carries the provider job that made it/);
assert.throws(()=>offered(candidate({job:{...paid,job_id:'f0486cd4-0000-4000-8000-000000000000'}})),/names another provider job/);
assert.throws(()=>offered(candidate(),output,'image/png'),/as the MP4 the take became/);
assert.throws(()=>offered(candidate({producer_review:{...card(),source_clip:{...card().source_clip,version_id:id(29)}}})),/exact stored version and hash of a clip step/);

// 4. Everything else reads as it did. A paid end card with no inspection is refused; a generated one still attests its guide, and its guide and scene bind;
// a lifted still is still no end card; a free end card needs nothing; and the guide attestation is not loosened at any shot.
const guided=()=>({...card(),operation:'generation',guide:{source_id:id(1),sha256:sha('guide')},scene:{source_id:id(2),sha256:sha('scene')},guide_visually_compared:true,guide_used_as_generation_input:true,new_generation_performed:undefined,guide_role_for_this_operation:undefined,job_id:undefined,source_clip:undefined,extraction:undefined,frame_evidence:undefined});
const generation=()=>JSON.parse(JSON.stringify(guided()));
assert.deepEqual(R.readProducerReview(generation()).errors,[]);assert.deepEqual(R.producerReviewRefusals(R.readProducerReview(generation()).review,expected),[]);
assert.equal(R.readProducerReview({...generation(),guide_used_as_generation_input:false}).review,null);
assert.equal(R.readProducerReview({...generation(),guide:null,scene:null}).review,null);
{const stored=structuredClone(line);stored.evidence={records:[{id:id(1),kind:'structural_guide',mime:'image/png',hash:sha('guide'),related_ids:[id(2)]},{id:id(2),kind:'scene_project',mime:'application/octet-stream',hash:sha('scene'),related_ids:[]}],claims:[],notes:[],observations:[]};
 const both=[{id:id(1),available:true},{id:id(2),available:true}];assert.deepEqual(R.producerBindingRefusals(stored,M.nodeFor(stored,'endcard'),R.readProducerReview(generation()).review,both,assets(stored)),[]);
 assert.ok(R.producerBindingRefusals(stored,M.nodeFor(stored,'endcard'),R.readProducerReview(generation()).review,[],assets(stored)).some(e=>/Bind the exact stored per-shot 3D guide/.test(e)),'An unbound guide passed');}
const noInspection=(more={})=>{const c=candidate(more);delete c.producer_review;return c;};
assert.throws(()=>offered(noInspection()),/Complete the producer visual self-check/);
assert.equal(offered(noInspection({job:null}),sha('a free still card'),'image/png').job,null);
{const r=card();const lifted={...r,operation:'frame_from_clip',new_generation_performed:false,guide:{source_id:id(1),sha256:sha('guide')},scene:{source_id:id(2),sha256:sha('scene')},guide_visually_compared:true,guide_role_for_this_operation:'comparison_only',frame_evidence:{...Object.fromEntries(Object.entries(r.frame_evidence).filter(([k])=>k!=='start_frame_sha256')),output_sha256:output}};delete lifted.job_id;
 assert.deepEqual(R.readProducerReview(lifted).errors,[]);assert.ok(R.producerReviewRefusals(R.readProducerReview(lifted).review,{...expected,mime:'image/png',has_provider_job:false,submitted_at:undefined}).some(e=>/offered at a reference still/.test(e)));}

// 5. The clip is an input of the card, and only of this card. The plan's own inputs are unchanged, and no other step or operation picks the clip up.
const FROM='from_clip:s11:clip',script=line.current.script;
assert.deepEqual(M.inputsFor(line,node,card()),{script,[FROM]:clip.id});
assert.deepEqual(M.inputsFor(line,node,undefined),{script});assert.deepEqual(M.inputsFor(line,node,{operation:'generation'}),{script});assert.deepEqual(M.inputsFor(line,node,{operation:'frame_from_clip',source_clip:card().source_clip}),{script});
assert.equal(Object.keys(M.inputsFor(line,M.nodeFor(line,'s11:reference'),card())).some(k=>k.startsWith('from_clip:')),false);assert.equal(Object.keys(M.inputsFor(line,M.nodeFor(line,'music'),card())).some(k=>k.startsWith('from_clip:')),false);
// The card goes up as the Site writes it, and he approves it. The final is then open.
const placed=l=>{const v=put(l,'endcard',id(41),output,'video/mp4',M.inputsFor(l,M.nodeFor(l,'endcard'),record.producer_review),5000);l.candidates[v.id]=record;return v;};
const withCard=()=>{const l=structuredClone(line),v=placed(l);approve(l,v);return {l,v};};
const state=(l,nid)=>M.statusFor(l,nid,available);
{const {l}=withCard();assert.equal(state(l,'endcard').state,'approved');assert.notEqual(state(l,'final').state,'blocked');}
// A retake of the clip sends the card stale and says why, and the final waits on it.
{const {l}=withCard();const v=put(l,'s11:clip',id(33),sha('S11 take t2'),'video/mp4',M.dependencies(l,M.nodeFor(l,'s11:clip')),4042);approve(l,v);
 const s=state(l,'endcard');assert.notEqual(s.state,'approved');assert.ok(s.reasons.some(r=>/S11 back at it · native clip v1, which this end card started from, no longer stands approved.*Make the card again/.test(r)),s.reasons.join(' | '));
 assert.ok(state(l,'final').reasons.some(r=>/End card/.test(r)),state(l,'final').reasons.join(' | '));}
// So does his approval taken back, and changes asked on the clip. The very bytes placed again stand as they stood.
{const {l}=withCard();l.decisions.push({id:'take-back',version_id:clip.id,hash:clip.hash,decision:'withdrawn',scopes:[...M.nodeFor(l,'s11:clip').scopes],note:'',actor:'owner',created_at:now,watched_entire:false,heard_audio:false,input_versions:{}});assert.notEqual(state(l,'endcard').state,'approved');}
{const {l}=withCard();const v=put(l,'s11:clip',id(34),clipHash,'video/mp4',M.dependencies(l,M.nodeFor(l,'s11:clip')),4042);approve(l,v);assert.equal(state(l,'endcard').state,'approved');}
// The script above it still counts the usual way.
{const {l}=withCard();const v=put(l,'script',id(35),sha('new script'),'text/plain',{});approve(l,v);const s=state(l,'endcard');assert.notEqual(s.state,'approved');assert.ok(s.reasons.some(r=>/Upstream inputs changed; create a version/.test(r)),s.reasons.join(' | '));}

// 6. The meter counts the job once: on the card alone, with its receipt beside it, and with a copy of the card placed again. The clip's own job stays its own.
{const {l,v}=withCard();l.candidates[clip.id]={...record,job:{...paid,job_id:'S11-take-job',charge:{amount_minor:6400,scale:2,unit:'HF'}},producer_review:undefined};
 const once=()=>{const s=spendFor({line:l});assert.deepEqual(s.by_step.endcard.spent,{amount_minor:8000,scale:2});assert.equal(s.by_step.endcard.attempts,1);assert.deepEqual(s.by_step.endcard.kept,{amount_minor:8000,scale:2});assert.deepEqual(s.totals.spent,{amount_minor:14400,scale:2});};
 once();
 l.evidence={records:[],claims:[],notes:[],provider_observations:[{id:id(50),external_id:'hf:'+JOB,provider:'higgsfield',account_ref:'main',job_id:JOB,what:'End shot take 1',state:'completed',charge:{amount_minor:8000,scale:2,unit:'HF',confirmed:false},held:null,uncertainty:'not confirmed',observed_at:now,created_at:now,output_hash:null}]};once();
 const copy=K.placeAgain(l,available,M.nodeFor(l,'endcard'),v,'owner',now,(()=>{let n=60;return ()=>id(n++);})());
 assert.equal(l.candidates[copy.id].producer_review.operation,'endcard_from_frame');assert.equal(l.candidates[copy.id].job,undefined);assert.equal(copy.input_versions[FROM],clip.id);once();}
// Sent back, the job is still on the meter, as not kept: the money was spent.
{const l=structuredClone(line),v=placed(l);l.decisions.push({id:'sent-back',version_id:v.id,hash:v.hash,decision:'changes_requested',scopes:[...node.scopes],note:'Warps',actor:'owner',created_at:now,input_versions:{...v.input_versions}});const s=spendFor({line:l});assert.deepEqual(s.by_step.endcard.not_kept,{amount_minor:8000,scale:2});assert.deepEqual(s.totals.spent,{amount_minor:8000,scale:2});}

// 7. The full cut. The moving card is the last picture item, by its approved version, at no trim, and the tool's EDL reader names it from a shot or an overlay.
{const {l,v}=withCard(),ms=4042+5000,spec={label:'9:16',width:1080,height:1920,fps:24,container:'video/mp4',video_codec:'h264',audio_codec:'aac',sample_rate_hz:48000,channels:2,loudness_milli_lufs:-16000,peak_milli_dbfs:-1000,duration_ms:ms};
 const item=(step,version,start_ms,duration_ms,role)=>({node_id:step,version_id:version.id,hash:version.hash,role,start_ms,trim_in_ms:0,duration_ms,transition_ms:0,gain_milli_db:0,placeholder:false});
 const manifest={id:'m',hash:'h',delivery_hash:'dh',project_id:l.project_id,mode:'pilot',plan_version:l.plan_version,spec,items:[item('s11:clip',clip,0,4042,'clip'),item('endcard',v,4042,5000,'endcard'),item('music',music,0,ms,'music')],provenance:'test',created_at:now,created_by:'owner'};
 const everything=Object.fromEntries(l.versions.map(x=>[x.asset_id,true]));assert.deepEqual(manifestReasons(l,manifest,everything),[]);
 assert.ok(manifestReasons(l,{...manifest,items:[item('endcard',v,0,5000,'endcard'),item('s11:clip',clip,5000,4042,'clip'),item('music',music,0,ms,'music')]},everything).includes('The last picture item must be the approved end card'));
 const steps=[{id:'s11:clip',role:'clip',state:'approved',tier:'final',current:{version_id:clip.id,sha256:clip.hash}},{id:'music',role:'music',state:'approved',tier:null,current:{version_id:music.id,sha256:music.hash}},{id:'endcard',role:'endcard',state:'approved',tier:null,current:{version_id:v.id,sha256:v.hash}}];
 const hashes=new Map([['S11.mp4',clip.hash],['bed.wav',music.hash],['card.mp4',v.hash]]),said={label:'9:16',loudness_milli_lufs:-16000,peak_milli_dbfs:-1000,edl_name:'cut.json',edl_sha256:sha('edl')},head={width:1080,height:1920,fps:24,container:'video/mp4',video_codec:'h264',audio_codec:'aac',sample_rate_hz:48000,channels:2};
 const asShot=assemblyFromEdl({shots:[{src:'S11.mp4',in:0,dur:4.042},{src:'card.mp4',in:0,dur:5}],music:{src:'bed.wav',at:0}},hashes,steps,new Map(),head,ms,said);
 assert.ok('list' in asShot,JSON.stringify(asShot));assert.deepEqual(asShot.list.items.filter(i=>i.step!=='music').at(-1),{step:'endcard',start_ms:4042,duration_ms:5000,trim_in_ms:0,transition_ms:0,gain_milli_db:0});
 // Once the clip is retaken, the assembly built on it is refused: the card it names no longer stands, and neither does the clip.
 const v2=put(l,'s11:clip',id(36),sha('S11 take t3'),'video/mp4',M.dependencies(l,M.nodeFor(l,'s11:clip')),4042);approve(l,v2);assert.ok(manifestReasons(l,manifest,{...everything,[v2.asset_id]:true}).some(r=>/superseded input/.test(r)));assert.notEqual(state(l,'endcard').state,'approved');}
console.log('PASS: an end card generated from an approved clip\'s frame names no guide, keeps its job on the offer, binds the clip standing approved, goes stale when that clip moves, is counted once on the meter and closes the full cut; every other end card offer and step reads as it did');
