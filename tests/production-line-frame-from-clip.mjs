import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';
// A STILL LIFTED FROM A CLIP'S FRAME. The website spot's 9:16 chain starts each clip on the exact last frame of the clip before it, so
// that frame goes up as the next shot's reference still with nothing generated: operation frame_from_clip. This suite holds the contract (the rules a
// producing session's inspection meets), its binding to an approved clip of this commercial, and the clip as an input of the still, so a retake or a
// take-back of that clip leaves the still stale and his approval of it with it.
const R=await importTs('lib/production-line/producer-review.ts'),M=await importTs('lib/production-line/model.ts'),K=await importTs('lib/production-line/keep-approvals.ts'),N=await importTs('lib/production-line/review-notifications.ts');
const sha=s=>createHash('sha256').update(s).digest('hex'),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),now=new Date().toISOString(),output=sha('lifted frame'),clipHash=sha('S1 tall clip v3');
const pass=what=>({status:'pass',finding:'Synthetic finding for '+what+'; this fixture is not production evidence.'});
const review=()=>({format:'tsdpl-producer-review.v1',output_sha256:output,step_id:'s2:reference',shot_id:'s2',produced_by:'test-producer',inspected_at:now,operation:'frame_from_clip',change_scope:'new_shot',
 guide:{source_id:id(1),sha256:sha('guide')},scene:{source_id:id(2),sha256:sha('scene')},new_generation_performed:false,guide_used_as_generation_input:false,guide_role_for_this_operation:'comparison_only',guide_visually_compared:true,
 target:null,target_visually_compared:false,source_clip:{step_id:'s1:clip',version_id:id(30),sha256:clipHash},
 extraction:{tool:{name:'ffmpeg',version:'8.1',binary_sha256:sha('ffmpeg binary')},method:'ffmpeg 8.1 decoded frame 150 of 150 of the clip with exact frame selection, no scaling, and compared it with the PNG.'},
 frame_evidence:{output_sha256:output,clip_sha256:clipHash,frame_index:149,frame_count:150,last_frame:true,width:1080,height:1920,scaling:'none',output_format:'png',reproduction_script:{receipt:'frame-commands.txt',sha256:sha('commands')},frame_report:{receipt:'frame-report.json',sha256:sha('report')},verification_basis:'producer_report',verified_at:now,pixels_match_clip_frame:true},
 feedback:[],intended_changes:['Start S2 tall on the exact last frame of the approved S1 tall clip.'],preserved_features:['Every pixel of that frame, at its own size, with nothing redrawn.'],
 checks:Object.fromEntries(R.PRODUCER_CHECKS.map(key=>[key,pass(key)]))});
const expected={sha256:output,step:'s2:reference',producer:'test-producer',now:Date.now(),mime:'image/png'};

// 1. The contract. The inspection reads whole and meets every rule as written; the frame is named in his words.
assert.deepEqual(R.readProducerReview(review()).errors,[]);assert.deepEqual(R.producerReviewRefusals(review(),expected),[]);
assert.equal(R.frameWords(review()),'last frame');assert.equal(R.frameWords({...review(),frame_evidence:{...review().frame_evidence,frame_index:56,last_frame:false}}),'frame 57 of 150');
// A shape that is not this operation is no inspection at all: a generation claimed, the guide used as input, a scaled or JPEG frame, a path for a receipt.
for(const change of [r=>r.new_generation_performed=true,r=>r.guide_used_as_generation_input=true,r=>r.guide_role_for_this_operation='pose_and_placement',r=>r.frame_evidence.scaling='lanczos',r=>r.frame_evidence.output_format='jpeg',
 r=>r.frame_evidence.reproduction_script.receipt='/Users/someone/commands.txt',r=>delete r.source_clip,r=>r.source_clip.sha256='clip',r=>r.change_scope='limited',r=>r.target={source_id:id(1),sha256:sha('guide')},r=>r.extraction.method='short',r=>delete r.frame_evidence.frame_report]){
 const r=review();change(r);assert.equal(R.readProducerReview(r).review,null);
}
// Each rule refuses on its own: another step kind, a job of its own, a JPEG, a step that is no clip, the clip of its own shot, a proof of other bytes, a
// frame past the count or a last frame that is not the last, an unchecked frame, a target without its scope, and receipts that are the output or each other.
const refused=(r,more={},pattern)=>{const out=R.producerReviewRefusals(r,{...expected,...more});assert.ok(out.length,'not refused: '+JSON.stringify(more));if(pattern)assert.ok(out.some(e=>pattern.test(e)),out.join(' | '));};
refused({...review(),step_id:'endcard'},{step:'endcard'},/offered at a reference still/);
refused(review(),{has_provider_job:true},/carries no provider job of its own/);refused(review(),{submitted_at:now},/no provider job/);
refused(review(),{mime:'image/jpeg'},/as the PNG it was decoded to/);
for(const [change,pattern] of [[r=>r.source_clip.step_id='s1:reference',/frame of a clip step/],[r=>r.source_clip.step_id='s2:clip',/clip of another shot/],[r=>r.frame_evidence.output_sha256=sha('other'),/bind this exact output/],
 [r=>r.frame_evidence.clip_sha256=sha('other clip'),/bind this exact output and the clip version/],[r=>r.frame_evidence.verified_at='2099-01-01T00:00:00Z',/future/],[r=>r.frame_evidence.frame_index=150,/index from 0/],
 [r=>r.frame_evidence.last_frame=false,/index from 0/],[r=>{r.frame_evidence.frame_index=10;},/index from 0/],[r=>r.frame_evidence.pixels_match_clip_frame=false,/pixel for pixel/],
 [r=>r.target={version_id:id(40),sha256:sha('old still')},/scope composition_or_occlusion/],[r=>r.change_scope='composition_or_occlusion',/scope new_shot/],
 [r=>r.frame_evidence.frame_report.sha256=r.frame_evidence.reproduction_script.sha256,/distinct files/],[r=>r.extraction.tool.binary_sha256=output,/distinct files/],[r=>r.frame_evidence.frame_report.sha256=clipHash,/distinct files/]]){
 const r=review();change(r);refused(r,{},pattern);
}
for(const status of ['fail','unverified'])for(const key of R.PRODUCER_CHECKS){const r=review();r.checks[key]={status,finding:'Synthetic '+status+' finding for '+key+'.'};refused(r);}
// A frame that replaces the still standing at the step keeps it as its target, compared, with the composition scope.
{const r=review();r.target={version_id:id(40),sha256:sha('old still')};r.target_visually_compared=true;r.change_scope='composition_or_occlusion';assert.deepEqual(R.producerReviewRefusals(r,expected),[]);
 refused({...r,target_visually_compared:false},{},/Compare the actual original target/);}
assert.equal(N.reviewNotificationBody(review()),'A still lifted unchanged from a frame of a clip you approved, with no new generation, is ready in your private Production Line.');

// 2. A line with two shots: S1's clip v3 approved, S2's still to come. The binding takes only the approved clip standing at its step, stored here.
const line=M.seedLine('test-only');line.speech_required=false;line.shots=[{id:'s1',title:'S1 tall'},{id:'s2',title:'S2 tall'}];
line.evidence={records:[{id:id(1),kind:'structural_guide',mime:'image/png',hash:sha('guide'),related_ids:[id(2)]},{id:id(2),kind:'scene_project',mime:'application/octet-stream',hash:sha('scene'),related_ids:[]}],claims:[],notes:[],observations:[]};
const step=nid=>M.nodeFor(line,nid),put=(l,nid,vid,hash,mime,inputs)=>{const v={id:vid,node_id:nid,number:l.versions.filter(x=>x.node_id===nid).length+1,asset_id:vid+'-asset',name:nid+'.bin',hash,size:1,mime,duration_ms:mime.startsWith('video/')?5000:null,input_versions:inputs,created_at:now,created_by:'test'};l.versions.push(v);l.current[nid]=vid;return v;};
const approve=(l,v,at=now)=>{const n=M.nodeFor(l,v.node_id);l.decisions.push({id:'d-'+l.decisions.length,version_id:v.id,hash:v.hash,decision:'approved',scopes:[...n.scopes],note:'',actor:'owner',created_at:at,watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}});};
const s1still=put(line,'s1:reference',id(20),sha('S1 still'),'image/png',M.dependencies(line,step('s1:reference')));approve(line,s1still);
put(line,'s1:clip',id(28),sha('S1 tall clip v1'),'video/mp4',M.dependencies(line,step('s1:clip')));put(line,'s1:clip',id(29),sha('S1 tall clip v2'),'video/mp4',M.dependencies(line,step('s1:clip')));
const clip=put(line,'s1:clip',id(30),clipHash,'video/mp4',M.dependencies(line,step('s1:clip')));approve(line,clip,'2026-10-28T13:12:00.000Z');
const sources=[{id:id(1),available:true},{id:id(2),available:true}],assets=l=>l.versions.map(v=>({id:v.asset_id,available:true})),node=step('s2:reference');
assert.equal(M.clipStanding(line,'s1:clip'),id(30));assert.deepEqual(R.producerBindingRefusals(line,node,review(),sources,assets(line)),[]);
const bound=(l,r,pattern)=>{const out=R.producerBindingRefusals(l,M.nodeFor(l,r.step_id),r,sources,assets(l));assert.ok(out.some(e=>pattern.test(e)),out.join(' | ')||'nothing refused');};
bound(line,{...review(),source_clip:{...review().source_clip,version_id:id(29)}},/exact stored version and hash of a clip step/);
bound(line,{...review(),source_clip:{...review().source_clip,sha256:sha('another clip')}},/exact stored version and hash/);
bound(line,{...review(),source_clip:{step_id:'s1:reference',version_id:id(20),sha256:sha('S1 still')}},/exact stored version and hash of a clip step/);
{const unstored=R.producerBindingRefusals(line,node,review(),sources,assets(line).map(a=>a.id===id(30)+'-asset'?{...a,available:false}:a));assert.ok(unstored.length);}
// An older version of the clip, a clip that waits on him, and one whose approval he took back are none he stands behind now.
{const l=structuredClone(line);put(l,'s1:clip',id(31),sha('S1 tall clip v4'),'video/mp4',M.dependencies(l,M.nodeFor(l,'s1:clip')));bound(l,review(),/stands approved at S1 tall · native clip now/);}
{const l=structuredClone(line);l.decisions.push({id:'take-back',version_id:id(30),hash:clipHash,decision:'withdrawn',scopes:[...M.nodeFor(l,'s1:clip').scopes],note:'',actor:'owner',created_at:now,watched_entire:false,heard_audio:false,input_versions:{}});bound(l,review(),/stands approved/);}
// A still standing at S2 is kept as the target: a frame offered there as a new shot is refused, and one naming another version too.
{const l=structuredClone(line),old=put(l,'s2:reference',id(40),sha('old still'),'image/png',M.dependencies(l,M.nodeFor(l,'s2:reference')));
 bound(l,review(),/must keep the version standing here as its target/);
 const r={...review(),target:{version_id:old.id,sha256:old.hash},target_visually_compared:true,change_scope:'composition_or_occlusion'};assert.deepEqual(R.producerBindingRefusals(l,M.nodeFor(l,'s2:reference'),r,sources,assets(l)),[]);
 bound(l,{...r,target:{version_id:old.id,sha256:sha('wrong')}},/exact stored original version of this shot|replace the version standing/);}

// 3. The clip goes into the still's inputs. A still placed from this inspection records it, stands on it, and goes stale with it.
const placed=structuredClone(line),inputs=M.inputsFor(placed,M.nodeFor(placed,'s2:reference'),review());
assert.deepEqual(inputs,{...M.dependencies(placed,M.nodeFor(placed,'s2:reference')),[M.FROM_CLIP+'s1:clip']:id(30)});
assert.deepEqual(M.inputsFor(placed,M.nodeFor(placed,'s2:reference'),{...review(),operation:'generation'}),M.dependencies(placed,M.nodeFor(placed,'s2:reference')));
assert.deepEqual(M.inputsFor(placed,M.nodeFor(placed,'s1:clip'),review()),M.dependencies(placed,M.nodeFor(placed,'s1:clip')));
const still=put(placed,'s2:reference',id(50),output,'image/png',inputs);(placed.candidates??={})[still.id]={via:'relay',producer_review:review()};
const available=l=>Object.fromEntries(l.versions.map(v=>[v.asset_id,true]));
const reasons=l=>M.statusFor(l,'s2:reference',available(l)).reasons;
assert.ok(M.inputsHold(placed,still.input_versions,M.nodeFor(placed,'s2:reference')));assert.ok(!reasons(placed).some(r=>/Upstream inputs changed/.test(r)),reasons(placed).join(' | '));
approve(placed,still);
// His approval of the still stands while the clip does.
const approved=l=>{const latest=new Map();for(const d of l.decisions.filter(d=>d.version_id===still.id))for(const s of d.scopes)latest.set(s,d);return M.nodeFor(l,'s2:reference').scopes.every(s=>latest.get(s)?.decision==='approved')&&M.inputsHold(l,still.input_versions,M.nodeFor(l,'s2:reference'));};
assert.ok(approved(placed));
// A retake of the clip: the still is stale, his approval does not carry, and the step says which clip moved.
{const l=structuredClone(placed),retake=put(l,'s1:clip',id(32),sha('S1 tall clip v4'),'video/mp4',M.dependencies(l,M.nodeFor(l,'s1:clip')));
 assert.ok(!approved(l));assert.ok(reasons(l).some(r=>/^Upstream inputs changed: S1 tall · native clip v3, which this still was lifted from, no longer stands approved/.test(r)),reasons(l).join(' | '));
 // Approving the retake does not bring the still back: it holds the old clip's frame.
 approve(l,retake);assert.ok(!approved(l));assert.equal(M.clipStanding(l,'s1:clip'),id(32));}
// His approval of the clip taken back: stale too. Approving those same bytes again later stands the still on them again.
{const l=structuredClone(placed);l.decisions.push({id:'take-back',version_id:id(30),hash:clipHash,decision:'withdrawn',scopes:[...M.nodeFor(l,'s1:clip').scopes],note:'',actor:'owner',created_at:now,watched_entire:false,heard_audio:false,input_versions:{}});
 assert.ok(!approved(l));assert.equal(M.clipStanding(l,'s1:clip'),null);assert.ok(reasons(l).some(r=>/which this still was lifted from/.test(r)));
 approve(l,clip);assert.ok(approved(l));}
// Changes asked on the clip: the still waits as well.
{const l=structuredClone(placed);l.decisions.push({id:'changes',version_id:id(30),hash:clipHash,decision:'changes_requested',scopes:['motion'],note:'Slower turn.',actor:'owner',created_at:now,watched_entire:true,heard_audio:true,input_versions:{}});assert.ok(!approved(l));}
// The clip going stale beneath its own still (S1's still retaken) leaves S2's still stale as well, and so does his approval of S1's still taken back.
{const l=structuredClone(placed);put(l,'s1:reference',id(21),sha('S1 still v2'),'image/png',M.dependencies(l,M.nodeFor(l,'s1:reference')));assert.ok(!approved(l));}
{const l=structuredClone(placed);l.decisions.push({id:'still-back',version_id:s1still.id,hash:s1still.hash,decision:'withdrawn',scopes:[...M.nodeFor(l,'s1:reference').scopes],note:'',actor:'owner',created_at:now,watched_entire:false,heard_audio:false,input_versions:{}});assert.ok(!approved(l));assert.equal(M.clipStanding(l,'s1:clip'),null);}
// A must-fix note on the clip sends it back without a decision: the still waits too, and stands again once the note is resolved.
{const l=structuredClone(placed);l.notes.push({id:'n-1',node_id:'s1:clip',version_id:id(30),text:'The hand blurs at 3 s.',blocking:true,resolved_at:null});assert.ok(!approved(l));
 l.notes[l.notes.length-1].resolved_at=now;assert.ok(approved(l));}

// 4. Keep approvals never carries a lifted still across a clip that moved, and a still placed again from it still names its clip.
{const l=structuredClone(placed);put(l,'s1:clip',id(33),sha('S1 tall clip v5'),'video/mp4',M.dependencies(l,M.nodeFor(l,'s1:clip')));
 assert.ok(!K.keepableApprovals(l,available(l)).some(k=>k.step==='s2:reference'));}
{const l=structuredClone(placed),again=K.placeAgain(l,available(l),M.nodeFor(l,'s2:reference'),still,'test',now,(()=>{let n=0;return ()=>id(90+(++n));})());
 assert.equal(again.input_versions[M.FROM_CLIP+'s1:clip'],id(30));assert.ok(M.inputsHold(l,again.input_versions,M.nodeFor(l,'s2:reference')));}
// The clip placed again with the very same bytes (a kept clip) and approved: the card reads the still without tripping on the clip input, and a copy of the
// still placed again then names the clip version that stands, so it stands on it.
// The clip placed again with the very same bytes (a kept clip): the still waits while the copy waits on him, stands again once he approves it, and the
// keep card reads it without tripping on the clip input. A copy of the still placed again names the clip as the still did, and carries its inspection.
{const l=structuredClone(placed),seq=(()=>{let n=0;return ()=>id(95+(++n));})(),copy=K.placeAgain(l,available(l),M.nodeFor(l,'s1:clip'),clip,'test',now,seq);
 assert.ok(!approved(l));assert.doesNotThrow(()=>K.keepableApprovals(l,available(l)));approve(l,copy);assert.ok(approved(l));assert.ok(!reasons(l).some(r=>/lifted from/.test(r)));
 const again=K.placeAgain(l,available(l),M.nodeFor(l,'s2:reference'),still,'test',now,seq);assert.equal(again.input_versions[M.FROM_CLIP+'s1:clip'],id(30));assert.ok(M.inputsHold(l,again.input_versions,M.nodeFor(l,'s2:reference')));
 assert.equal(l.candidates[again.id].producer_review.operation,'frame_from_clip');assert.equal(M.liftedFrom(again.input_versions),'s1:clip');}

// 5. A chain may run S1 to S2 to S3; one that comes back to the shot it starts from is refused, since each still would wait on the other.
{const l=structuredClone(placed);l.shots.push({id:'s3',title:'S3 tall'});
 const s2clip=put(l,'s2:clip',id(60),sha('S2 tall clip'),'video/mp4',M.dependencies(l,M.nodeFor(l,'s2:clip')));approve(l,s2clip);
 const third={...review(),step_id:'s3:reference',shot_id:'s3',source_clip:{step_id:'s2:clip',version_id:id(60),sha256:sha('S2 tall clip')},frame_evidence:{...review().frame_evidence,clip_sha256:sha('S2 tall clip')}};
 assert.deepEqual(R.producerReviewRefusals(third,{...expected,step:'s3:reference'}),[]);assert.deepEqual(R.producerBindingRefusals(l,M.nodeFor(l,'s3:reference'),third,sources,assets(l)),[]);
 const s3still=put(l,'s3:reference',id(61),sha('S3 still'),'image/png',M.inputsFor(l,M.nodeFor(l,'s3:reference'),third));l.candidates[s3still.id]={via:'relay',producer_review:third};approve(l,s3still);
 const s3clip=put(l,'s3:clip',id(62),sha('S3 tall clip'),'video/mp4',M.dependencies(l,M.nodeFor(l,'s3:clip')));approve(l,s3clip);
 const back={...review(),step_id:'s1:reference',shot_id:'s1',target:{version_id:id(20),sha256:sha('S1 still')},target_visually_compared:true,change_scope:'composition_or_occlusion',source_clip:{step_id:'s3:clip',version_id:id(62),sha256:sha('S3 tall clip')},frame_evidence:{...review().frame_evidence,clip_sha256:sha('S3 tall clip')}};
 bound(l,back,/chain of stills lifted from clips comes back to s1/);}
console.log('PASS: a still lifted from an approved clip\'s frame is offered with no job as a PNG, bound to the clip version standing approved at its step in this commercial, of another shot and outside any loop; the clip goes into the still\'s inputs, so a retake, a take-back or changes asked on it leave the still stale and its approval with it; keep approvals carries none across it');
