import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createHash} from 'node:crypto';import {spawnSync} from 'node:child_process';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const R=await importTs('lib/production-line/producer-review.ts'),M=await importTs('lib/production-line/model.ts'),C=await importTs('lib/production-line/candidates.ts'),S=await importTs('server/production-line/candidate-store.ts');
const sha=s=>createHash('sha256').update(s).digest('hex'),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=new Date().toISOString(),output=sha('output');
const review=()=>({format:'tsdpl-producer-review.v1',output_sha256:output,step_id:'s1:reference',shot_id:'s1',produced_by:'test-producer',inspected_at:now,operation:'generation',change_scope:'new_shot',guide:{source_id:id(1),sha256:sha('guide')},scene:{source_id:id(2),sha256:sha('scene')},guide_used_as_generation_input:true,guide_visually_compared:true,target:null,target_visually_compared:false,feedback:[],intended_changes:['Keep the requested wide framing with the subject fully visible.'],preserved_features:['Keep the camera side and the visible chair positions.'],checks:Object.fromEntries(R.PRODUCER_CHECKS.map(key=>[key,{status:'pass',finding:'Synthetic test observation for '+key+' only; not production evidence.'}]))});
const expected={sha256:output,step:'s1:reference',producer:'test-producer',now:Date.now()};
assert.deepEqual(R.readProducerReview(review()).errors,[]);assert.deepEqual(R.producerReviewRefusals(review(),expected),[]);
for(const status of ['fail','unverified'])for(const key of R.PRODUCER_CHECKS){const r=review();r.checks[key].status=status;assert.ok(R.producerReviewRefusals(r,expected).length);}
for(const change of [r=>r.output_sha256=sha('wrong'),r=>r.step_id='s2:reference',r=>r.produced_by='another-producer',r=>r.inspected_at='2099-01-01T00:00:00Z',r=>{r.operation='targeted_edit';r.change_scope='composition_or_occlusion';},r=>{r.operation='regeneration';},r=>{r.target={version_id:id(5),sha256:output};}]){const r=review();change(r);assert.ok(R.producerReviewRefusals(r,expected).length);}
assert.ok(R.producerReviewRefusals(undefined,expected).length);
// A requested tighter view retains its failed composition finding and still binds these exact bytes.
const framing=()=>{const r=review();r.checks.composition={status:'fail',finding:'Synthetic tighter waist crop differs from the wide guide framing.'};r.framing_exception={kind:'tighter_framing',mismatch:r.checks.composition.finding,other_composition:{status:'pass',finding:'Synthetic subject placement and camera side otherwise match the guide.'},owner_request:{source:'reported_chat',permission:'review_only',output_sha256:output,question_message_id:'synthetic-question',reply_message_id:'synthetic-reply',question:'Would you like to review this tighter framing before another attempt?',reply:'Yes.',evidence_sha256:sha('synthetic chat record'),evidence_recorded_at:now}};return r;};
assert.deepEqual(R.readProducerReview(framing()).errors,[]);assert.deepEqual(R.producerReviewRefusals(framing(),expected),[]);
for(const key of R.PRODUCER_CHECKS.filter(key=>key!=='composition'))for(const status of ['fail','unverified']){const r=framing();r.checks[key].status=status;assert.ok(R.producerReviewRefusals(r,expected).length,key+' '+status);}
for(const change of [r=>r.checks.composition.status='pass',r=>r.checks.composition.status='unverified',r=>r.framing_exception.owner_request.output_sha256=sha('another output'),r=>r.framing_exception.owner_request.reply_message_id='synthetic-question',r=>r.framing_exception.owner_request.evidence_recorded_at='2099-01-01T00:00:00Z']){const r=framing();change(r);assert.ok(R.producerReviewRefusals(r,expected).length);}
assert.ok(R.producerReviewRefusals({...framing(),step_id:'endcard'},{...expected,step:'endcard'}).length);
for(const change of [r=>delete r.framing_exception.owner_request,r=>r.framing_exception.other_composition.status='fail',r=>r.framing_exception.kind='any_failure',r=>r.framing_exception.owner_request.permission='approved']){const r=framing();change(r);assert.equal(R.readProducerReview(r).review,null);}
assert.match(R.framingCaution(framing()),/decision is still required/);assert.equal(R.framingCaution(review()),null);
for(const change of [r=>r.guide_used_as_generation_input=false,r=>r.guide_visually_compared=false,r=>r.checks.objects.finding='pass',r=>r.produced_by='https://example.com',r=>r.checks.objects.finding='key sk-abcdefghijklmnop1234']){const r=review();change(r);assert.equal(R.readProducerReview(r).review,null);}
const base=M.seedLine('test-only');base.shots=[{id:'s1',title:'Synthetic shot'}];base.evidence={records:[{id:id(1),kind:'structural_guide',mime:'image/png',hash:sha('guide'),related_ids:[id(2)]},{id:id(2),kind:'scene_project',mime:'application/octet-stream',hash:sha('scene'),related_ids:[]}],claims:[],notes:[],observations:[]};
const node=M.nodeFor(base,'s1:reference'),sources=[{id:id(1),available:true},{id:id(2),available:true}];
assert.deepEqual(R.producerBindingRefusals(base,node,review(),sources,[]),[]);
assert.deepEqual(R.producerBindingRefusals(base,node,framing(),sources,[]),[]);
assert.ok(R.producerBindingRefusals(base,node,{...framing(),guide:{source_id:id(99),sha256:sha('guide')}},sources,[]).length);
assert.ok(R.producerBindingRefusals(base,node,framing(),[],[]).length);
assert.ok(R.producerBindingRefusals(base,{...node,role:'endcard'},framing(),sources,[]).length);
for(const change of [l=>l.evidence.records[0].related_ids=[],l=>l.evidence.records[0].hash=sha('changed'),l=>l.evidence.records[1].kind='appearance_reference']){const line=structuredClone(base);change(line);assert.ok(R.producerBindingRefusals(line,node,review(),sources,[]).length);}
assert.ok(R.producerBindingRefusals(base,node,review(),sources.map(a=>({...a,available:false})),[]).length);
const revised=structuredClone(base);revised.current[node.id]=id(5);revised.versions=[{id:id(5),node_id:node.id,asset_id:id(6),hash:sha('original')}];revised.notes=[{id:id(7),node_id:node.id,version_id:id(5),text:'Fix the keyboard geometry.',resolved_at:null}];
const edit=review();edit.operation='targeted_edit';edit.change_scope='limited';edit.target={version_id:id(5),sha256:sha('original')};edit.target_visually_compared=true;edit.feedback=[{note_id:id(7),status:'pass',finding:'Synthetic comparison records separated key geometry in the marked region.'}];
assert.deepEqual(R.producerBindingRefusals(revised,node,edit,sources,[{id:id(6),available:true}]),[]);
assert.ok(R.producerBindingRefusals(revised,node,{...edit,feedback:[]},sources,[{id:id(6),available:true}]).length);
assert.ok(R.producerBindingRefusals(revised,node,{...edit,target:{...edit.target,sha256:sha('wrong')}},sources,[{id:id(6),available:true}]).length);
assert.ok(R.producerReviewRefusals({...edit,target_visually_compared:false},expected).length);
const framedEdit={...edit,framing_exception:framing().framing_exception,checks:framing().checks};
assert.deepEqual(R.producerBindingRefusals(revised,node,framedEdit,sources,[{id:id(6),available:true}]),[]);
assert.ok(R.producerBindingRefusals(revised,node,{...framedEdit,feedback:[]},sources,[{id:id(6),available:true}]).length);
assert.ok(R.producerBindingRefusals(revised,node,{...framedEdit,target:{...edit.target,sha256:sha('wrong')}},sources,[{id:id(6),available:true}]).length);
// A requested placement difference: the placement itself is the failure, so no other composition pass is claimed unless one is stated.
const placement=()=>{const r=framing();r.framing_exception={kind:'placement_difference',mismatch:'Synthetic front tire sits left of and behind the actor where the guide puts it right of and behind him.',owner_request:r.framing_exception.owner_request};r.checks.composition={status:'fail',finding:r.framing_exception.mismatch};return r;};
assert.deepEqual(R.readProducerReview(placement()).errors,[]);assert.deepEqual(R.producerReviewRefusals(placement(),expected),[]);assert.deepEqual(R.producerBindingRefusals(base,node,placement(),sources,[]),[]);
{const r=placement();r.framing_exception.other_composition={status:'pass',finding:'Synthetic framing and camera side otherwise match the guide.'};assert.deepEqual(R.readProducerReview(r).errors,[]);}
{const r=placement();r.framing_exception.other_composition={status:'fail',finding:'Synthetic framing is also wrong for this test only.'};assert.equal(R.readProducerReview(r).review,null);}
for(const key of R.PRODUCER_CHECKS.filter(key=>key!=='composition'))for(const status of ['fail','unverified']){const r=placement();r.checks[key].status=status;assert.ok(R.producerReviewRefusals(r,expected).length,'placement '+key+' '+status);}
for(const change of [r=>r.checks.composition.status='pass',r=>r.framing_exception.owner_request.output_sha256=sha('another output')]){const r=placement();change(r);assert.ok(R.producerReviewRefusals(r,expected).length);}
assert.ok(R.producerReviewRefusals({...placement(),step_id:'endcard'},{...expected,step:'endcard'}).length);
assert.match(R.framingCaution(placement()),/placement differs from the guide\. Your decision is still required/);assert.equal(R.framingCaution(framing()),'Framing exception: tighter than the guide. Your decision is still required.');
assert.equal(R.framingWords(placement()),'placement differs from the guide');assert.equal(R.framingWords(framing()),'tighter than the guide');assert.equal(R.framingWords(review()),null);
// Deterministic local edits: no new generation, the guide compared only, the original target and donors named, and the producing session's own pixel proof pinned by hash.
const deterministic=()=>({...structuredClone(edit),operation:'deterministic_edit',change_scope:'composition_or_occlusion',new_generation_performed:false,guide_used_as_generation_input:false,guide_role_for_this_operation:'comparison_only',edit_method:'Synthetic fixed-mask compositing from the named donor images.',comparison_limits:'The historical guide differs from the target; keep the target framing and compare only the stated structure.',donors:[{role:'Synthetic local donor image',ref:{receipt:'donor-original.png',sha256:sha('donor')}}],deterministic_evidence:{output_sha256:output,target_sha256:sha('original'),mask:{receipt:'fixed-mask.png',sha256:sha('mask')},patch_rgba:{receipt:'patch-rgba.png',sha256:sha('patch')},pixel_report:{receipt:'pixel-report.json',sha256:sha('report')},reproduction_script:{receipt:'compose.py',sha256:sha('script')},protected_masks:[{receipt:'protected-people.png',sha256:sha('protected')}],verification_basis:'producer_report',verified_at:now,width:10,height:10,fixed_mask_pixels:20,outside_mask_pixels:80,changed_total_pixels:18,outside_mask_changed_pixels_reported:0,outside_mask_max_abs_channel_delta_reported:0,protected_changed_pixels_reported:0,reloaded_output_verified:true,exact_reconstruction_reported:true}});
const local=deterministic(),originalAssets=[{id:id(6),available:true}];
assert.deepEqual(R.readProducerReview(local).errors,[]);assert.deepEqual(R.producerReviewRefusals(local,expected),[]);assert.deepEqual(R.producerBindingRefusals(revised,node,local,sources,originalAssets),[]);
assert.ok(R.producerReviewRefusals(local,{...expected,has_provider_job:true}).some(e=>/cannot carry a new provider job/.test(e)));assert.ok(R.producerReviewRefusals(local,{...expected,submitted_at:now}).length);
for(const change of [r=>r.guide_used_as_generation_input=true,r=>r.new_generation_performed=true,r=>r.target=null,r=>r.target_visually_compared=false,r=>r.deterministic_evidence.mask.receipt='/private/path/mask.png',r=>delete r.deterministic_evidence.reproduction_script,r=>r.change_scope='new_shot',r=>r.donors=[]]){const r=deterministic();change(r);assert.equal(R.readProducerReview(r).review,null);}
for(const status of ['fail','unverified'])for(const key of R.PRODUCER_CHECKS){const r=deterministic();r.checks[key].status=status;assert.ok(R.producerReviewRefusals(r,expected).length);}
for(const change of [p=>p.output_sha256=sha('wrong'),p=>p.target_sha256=sha('wrong'),p=>p.outside_mask_changed_pixels_reported=1,p=>p.outside_mask_max_abs_channel_delta_reported=1,p=>p.protected_changed_pixels_reported=1,p=>p.reloaded_output_verified=false,p=>p.exact_reconstruction_reported=false,p=>p.outside_mask_pixels=0,p=>p.changed_total_pixels=21,p=>p.mask.sha256=output,p=>p.patch_rgba=p.mask,p=>p.reproduction_script=p.pixel_report,p=>p.verified_at='2099-01-01T00:00:00Z',p=>delete p.mask]){const r=deterministic();change(r.deterministic_evidence);assert.ok(R.producerReviewRefusals(r,expected).length);}
// Several masks may bound the change together; their union is the fixed mask the counts describe.
{const r=deterministic();delete r.deterministic_evidence.mask;r.deterministic_evidence.masks=[{receipt:'board-mask.png',sha256:sha('mask a')},{receipt:'window-mask.png',sha256:sha('mask b')}];assert.deepEqual(R.readProducerReview(r).errors,[]);assert.deepEqual(R.producerReviewRefusals(r,expected),[]);}
// A plate generated for the composite is lineage only: it names its job, model and quote, and the composite itself carries no job.
{const r=deterministic();r.donors.push({role:'Synthetic generated board plate',ref:{receipt:'board-plate.png',sha256:sha('plate')},origin:'generated_plate',plate:{provider:'Higgsfield',job_id:'synthetic-job-0001',model:'Synthetic image model',quoted_credits:2.75}},{role:'Synthetic logo artwork',ref:{receipt:'logo.svg',sha256:sha('logo')},origin:'logo_artwork'});assert.deepEqual(R.readProducerReview(r).errors,[]);assert.deepEqual(R.producerReviewRefusals(r,expected),[]);}
for(const donor of [{role:'Synthetic plate without its job named',ref:{receipt:'plate.png',sha256:sha('plate')},origin:'generated_plate'},{role:'Synthetic font file named with a job',ref:{receipt:'font.otf',sha256:sha('font')},origin:'font',plate:{provider:'Higgsfield',job_id:'synthetic-job-0002',model:'Synthetic',quoted_credits:1}}]){const r=deterministic();r.donors.push(donor);assert.ok(R.producerReviewRefusals(r,expected).length);}
{const r=deterministic();r.donors.push({...r.donors[0]});assert.ok(R.producerReviewRefusals(r,expected).length);}
// A composite over a base that keeps a disclosed tighter framing or placement difference keeps that exception, bound to the composite's own bytes.
for(const exception of [framing,placement]){const r=deterministic();r.checks.composition=exception().checks.composition;r.framing_exception=exception().framing_exception;assert.deepEqual(R.readProducerReview(r).errors,[]);assert.deepEqual(R.producerReviewRefusals(r,expected),[]);assert.deepEqual(R.producerBindingRefusals(revised,node,r,sources,originalAssets),[]);
 const passed=structuredClone(r);passed.checks.composition.status='pass';assert.ok(R.producerReviewRefusals(passed,expected).length);
 const other=structuredClone(r);other.framing_exception.owner_request.output_sha256=sha('target bytes');assert.ok(R.producerReviewRefusals(other,expected).length);}
assert.ok(R.producerBindingRefusals(revised,node,{...local,feedback:[]},sources,originalAssets).length);
const moved=structuredClone(revised);moved.versions.push({...moved.versions[0],id:id(20),hash:sha('new target')});moved.current[node.id]=id(20);assert.ok(R.producerBindingRefusals(moved,node,local,sources,originalAssets).length);
const donorLine=structuredClone(revised);donorLine.versions.push({id:id(21),node_id:'other-shot:reference',mime:'image/png',hash:sha('stored donor'),asset_id:id(22)});const storedDonor={...local,donors:[{role:'Existing stored donor image',ref:{version_id:id(21),sha256:sha('stored donor')}}]};
assert.deepEqual(R.producerBindingRefusals(donorLine,node,storedDonor,sources,[...originalAssets,{id:id(22),available:true}]),[]);assert.ok(R.producerBindingRefusals(revised,node,storedDonor,sources,originalAssets).length);
// A whole-frame light and colour adjustment of the version standing at the step: no generation, a comparison-only guide, every check, and a colour map
// that sends each target colour to exactly one output colour at the same size and format. The figures are the ones pcmapcheck.py measured on the
// PhotoCraft self-test copies on 2026-10-13 (only the numbers are kept here, never the pictures).
const MEASURED={
 curves_exposure:{format:{width:2688,height:1520,bit_depth:8,channels:'rgb'},pixels:4085760,distinct_input_colours:289174,input_colours_with_several_outputs:0,pixels_breaking_the_map:0},
 match_color:{format:{width:1669,height:942,bit_depth:8,channels:'rgb'},pixels:1572198,distinct_input_colours:328620,input_colours_with_several_outputs:0,pixels_breaking_the_map:0},
 lightcraft_grade:{format:{width:1669,height:942,bit_depth:8,channels:'rgb'},output_channels:'rgba',pixels:1572198,distinct_input_colours:328620,input_colours_with_several_outputs:164703,pixels_breaking_the_map:1061140},
 feathered_local:{format:{width:1669,height:942,bit_depth:8,channels:'rgb'},pixels:1572198,distinct_input_colours:328620,input_colours_with_several_outputs:36604,pixels_breaking_the_map:474946},
};
const PHOTOCRAFT={name:'PhotoCraft',version:'0.8.2',binary_sha256:'3052e937160ba374ea2a9ed9519a9a28b6b585cf826a495208bc2a1a708cca0a'},PCMAPCHECK={name:'pcmapcheck.py',sha256:'873767d69206502d2c5fd24890d68bdca3845359fe097bc9a2ec856dccc93d0d'};
const adjustment=(m=MEASURED.curves_exposure,adjustments=[{kind:'curves',setting:'4-point lift'},{kind:'exposure',setting:'+0.15'}])=>{
 const r=structuredClone(edit);
 Object.assign(r,{operation:'deterministic_adjustment',change_scope:'whole_frame',new_generation_performed:false,guide_used_as_generation_input:false,guide_role_for_this_operation:'comparison_only',target:{version_id:id(5),sha256:sha('original')},target_visually_compared:true,tool:{...PHOTOCRAFT},adjustments:structuredClone(adjustments),
  colour_map_evidence:{output_sha256:output,target_sha256:sha('original'),target_format:{...m.format},output_format:{...m.format,...(m.output_channels?{channels:m.output_channels}:{})},reproduction_script:{receipt:'commands.json',sha256:sha('commands')},map_report:{receipt:'pcmapcheck.json',sha256:sha('map report')},checker:{...PCMAPCHECK},verification_basis:'producer_report',verified_at:now,
   pixels:m.pixels,distinct_input_colours:m.distinct_input_colours,input_colours_with_several_outputs:m.input_colours_with_several_outputs,pixels_breaking_the_map:m.pixels_breaking_the_map,reloaded_output_verified:true}});
 r.checks.lighting_color={status:'pass',finding:'Synthetic: the whole frame was lifted a little; skin tones still read as in the real photos.'};
 return r;
};
const png={...expected,mime:'image/png'};
// Accepted: Curves and Exposure, and Match Color, each a pure colour map of the version standing at the step.
for(const r of [adjustment(),adjustment(MEASURED.match_color,[{kind:'match_color',setting:'to DD LR-02, intensity 100'}])]){
 assert.deepEqual(R.readProducerReview(r).errors,[]);assert.deepEqual(R.producerReviewRefusals(r,png),[]);assert.deepEqual(R.producerBindingRefusals(revised,node,r,sources,originalAssets),[]);
}
assert.equal(R.adjustmentWords(adjustment()),'Curves 4-point lift, Exposure +0.15');
// The colour-map refusal: a LightCraft grade (local Shadows and Highlights, and an added alpha channel) and a feathered local edit break the map.
{const said=R.producerReviewRefusals(adjustment(MEASURED.lightcraft_grade),png).join(' ');assert.match(said,/more than one output colour/);assert.match(said,/width, height, bit depth and channels/);}
assert.match(R.producerReviewRefusals(adjustment(MEASURED.feathered_local),png).join(' '),/more than one output colour.*deterministic_edit with its fixed mask/);
for(const change of [r=>r.colour_map_evidence.pixels_breaking_the_map=1,r=>r.colour_map_evidence.input_colours_with_several_outputs=1,r=>r.colour_map_evidence.reloaded_output_verified=false])
 {const r=adjustment();change(r);assert.match(R.producerReviewRefusals(r,png).join(' '),/more than one output colour/);}
// The target-version refusal: the adjustment starts from the exact version standing at the step, by id and hash, and from nothing else.
assert.match(R.producerBindingRefusals(moved,node,adjustment(),sources,originalAssets).join(' '),/starts from the exact version standing at this step/);
{const r=adjustment();r.target.sha256=sha('another file');r.colour_map_evidence.target_sha256=sha('another file');assert.match(R.producerBindingRefusals(revised,node,r,sources,originalAssets).join(' '),/starts from the exact version standing at this step/);}
{const r=adjustment();r.colour_map_evidence.target_sha256=sha('another file');assert.match(R.producerReviewRefusals(r,png).join(' '),/bind this exact output and the target version/);}
assert.equal(R.readProducerReview({...adjustment(),target:{source_id:id(1),sha256:sha('guide')}}).review,null,'A stored source is never the target of an adjustment');
assert.equal(R.readProducerReview({...adjustment(),target:null}).review,null);
// Everything else it is held to: no job, a PNG, a reference still or the end card, the same frame, every pixel counted, distinct pinned files, only global
// adjustments, the guide never an input.
assert.match(R.producerReviewRefusals(adjustment(),{...png,has_provider_job:true}).join(' '),/no provider job of its own/);
assert.match(R.producerReviewRefusals(adjustment(),{...expected,mime:'image/jpeg'}).join(' '),/as a PNG/);
assert.match(R.producerReviewRefusals({...adjustment(),step_id:'s1:clip'},{...png,step:'s1:clip'}).join(' '),/reference still or the end card/);
assert.deepEqual(R.producerReviewRefusals({...adjustment(),step_id:'endcard',shot_id:'endcard'},{...png,step:'endcard'}),[]);
for(const [change,said] of [[r=>r.colour_map_evidence.output_format.width=2687,/width, height, bit depth and channels/],[r=>r.colour_map_evidence.output_format.bit_depth=16,/width, height, bit depth and channels/],[r=>r.colour_map_evidence.pixels=4085759,/cover every pixel/],[r=>r.colour_map_evidence.distinct_input_colours=0,/cover every pixel/],[r=>r.colour_map_evidence.output_sha256=sha('another output'),/bind this exact output/],[r=>r.colour_map_evidence.map_report.sha256=output,/distinct files/],[r=>r.colour_map_evidence.checker.sha256=r.tool.binary_sha256,/distinct files/],[r=>r.colour_map_evidence.verified_at='2099-01-01T00:00:00Z',/future/]])
 {const r=adjustment();change(r);assert.match(R.producerReviewRefusals(r,png).join(' '),said);}
for(const change of [r=>r.adjustments=[],r=>r.adjustments[0].kind='shadows_highlights',r=>r.adjustments[0].kind='sharpen',r=>r.guide_used_as_generation_input=true,r=>r.new_generation_performed=true,r=>r.change_scope='limited',r=>r.colour_map_evidence.output_format.channels='cmyk',r=>{delete r.colour_map_evidence.pixels_breaking_the_map;},r=>r.tool.version='latest',r=>r.adjustments[0].setting='see https://example.com/lut'])
 {const r=adjustment();change(r);assert.equal(R.readProducerReview(r).review,null);}
// It combines with a disclosed framing exception, since a grade changes no composition: the composition check still reports truthfully.
for(const exception of [framing,placement]){const r=adjustment();r.checks.composition=exception().checks.composition;r.framing_exception=exception().framing_exception;assert.deepEqual(R.readProducerReview(r).errors,[]);assert.deepEqual(R.producerReviewRefusals(r,png),[]);assert.deepEqual(R.producerBindingRefusals(revised,node,r,sources,originalAssets),[]);}
// Old generation receipts keep their original strict meaning. No schema branch turns a failed check into approval.
assert.equal(R.readProducerReview({...review(),guide_used_as_generation_input:false}).review,null);
assert.equal(R.readProducerReview({...review(),operation:'deterministic_edit'}).review,null);
const candidate={via:'relay',produced_by:'test-producer',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,producer_review:review()};
const statuses=M.nodes(base).map(n=>({id:n.id,state:n.id===node.id?'ready':'skipped',reasons:[]}));
const snapshot={line:base,steps:statuses,source_assets:sources,assets:[]};
// On the Site: a free end card that brings an adjustment is held to its proof too, and a reference adjustment that breaks the map is refused before anything is made.
{const endcard=M.nodeFor(base,'endcard'),endStatuses=M.nodes(base).map(n=>({id:n.id,state:n.id==='endcard'?'ready':'skipped',reasons:[]}));
 const offered=r=>S.prepareCandidate({...candidate,producer_review:r},{line:base,steps:endStatuses,source_assets:sources,assets:[]},endcard,output,{stage:'review',updated_at:now},now,{},'image/png');
 assert.throws(()=>offered({...adjustment(MEASURED.feathered_local),step_id:'endcard',shot_id:'endcard'}),/more than one output colour/);}
assert.throws(()=>S.prepareCandidate({...candidate,producer_review:adjustment(MEASURED.lightcraft_grade)},snapshot,node,output,{stage:'review',updated_at:now},now,{},'image/png'),/more than one output colour/);
const before=JSON.stringify(base);assert.equal(S.prepareCandidate(candidate,snapshot,node,output,{stage:'review',updated_at:now},now).producer_review.output_sha256,output);assert.equal(JSON.stringify(base),before,'Gate writes no decisions, notes or versions');
const accepted=S.prepareCandidate({...candidate,producer_review:framing()},snapshot,node,output,{stage:'review',updated_at:now},now);
assert.deepEqual(accepted.producer_review,framing());assert.equal(accepted.producer_review.checks.composition.status,'fail');assert.equal(JSON.stringify(base),before,'Exception intake writes no decisions or notes');
const N=await importTs('lib/production-line/review-notifications.ts');
assert.match(N.reviewNotificationBody(accepted.producer_review),/disclosed framing exception/);assert.doesNotMatch(N.reviewNotificationBody(review()),/exception/);
assert.match(N.reviewNotificationBody(local),/local edit, with no new generation/);assert.match(N.reviewNotificationBody(adjustment()),/whole-frame light and colour adjustment, with no new generation/);assert.doesNotMatch(N.reviewNotificationBody(local),/exception/);assert.match(N.reviewNotificationBody(placement()),/disclosed framing exception/);
const notificationLine=structuredClone(base),v={id:id(50),node_id:node.id,asset_id:id(51),hash:output,input_versions:{},number:1,created_at:now};
notificationLine.versions.push(v);notificationLine.current[node.id]=v.id;notificationLine.candidates={[v.id]:accepted};notificationLine.skips=M.nodes(notificationLine).filter(n=>n.id!==node.id).map(n=>({id:id(60+M.nodes(notificationLine).indexOf(n)),node_id:n.id,reason:'Synthetic prerequisite fixture only',created_by:'test',created_at:now,withdrawn_at:null}));
v.input_versions=M.dependencies(notificationLine,node);
assert.ok(N.reviewNotificationTarget(notificationLine,v.id,{[v.asset_id]:true}));
notificationLine.candidates[v.id].producer_review.checks.objects.status='fail';assert.equal(N.reviewNotificationTarget(notificationLine,v.id,{[v.asset_id]:true}),null);
const invalid=structuredClone(candidate);invalid.producer_review.checks.objects.status='fail';assert.throws(()=>S.prepareCandidate(invalid,snapshot,node,output,{stage:'review',updated_at:now},now),/Failed or unverified/);
const legacy={...candidate};delete legacy.producer_review;assert.ok(C.validateCandidate(legacy).candidate,'Old stored receipt remains readable');assert.throws(()=>S.prepareCandidate(legacy,snapshot,node,output,{stage:'review',updated_at:now},now),/self-check/);
// Real CLI refusal with tiny synthetic bytes: preserves inspection and any existing pass, writes no candidate.
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-producer-check-'));
try{const relay=path.join(dir,'tsdpl');fs.mkdirSync(relay);const file=path.join(dir,'synthetic.png');fs.writeFileSync(file,'synthetic fixture, never media evidence');const report=review();report.output_sha256=sha(fs.readFileSync(file));report.checks.objects.status='fail';const inspection=path.join(dir,'inspection.json');fs.writeFileSync(inspection,JSON.stringify(report));fs.mkdirSync(path.join(relay,'passes'));const sentinel=path.join(relay,'passes','s1_reference.json'),passText=JSON.stringify({format:'tsdpl-pass.v1',project_id:'pilot',step:'s1:reference',line_revision:1,passes:[{quote:'2.5',used:[]}]});fs.writeFileSync(sentinel,passText);
 const result=spawnSync(process.execPath,['scripts/production-line/tsdpl.mjs','offer','s1:reference',file,'--dir',relay,'--project','pilot','--session','test-producer','--producer-review',inspection],{encoding:'utf8',timeout:15000});assert.equal(result.status,3,result.stdout+result.stderr);assert.match(result.stdout+result.stderr,/Failed or unverified/);assert.equal(fs.existsSync(path.join(relay,'outbox')),false);assert.equal(fs.readFileSync(sentinel,'utf8'),passText);assert.equal(fs.readdirSync(path.join(relay,'producer-review',report.output_sha256)).length,1);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
// The real CLI reads a deterministic inspection, keeps it, and leaves the offer to the normal gate: with no gate in the folder nothing is queued.
{const dir2=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-local-edit-'));
 try{const relay=path.join(dir2,'tsdpl');fs.mkdirSync(relay);const file=path.join(dir2,'synthetic.png');fs.writeFileSync(file,'synthetic local edit fixture, never media evidence');const digest=sha(fs.readFileSync(file));const report=deterministic();report.output_sha256=digest;report.deterministic_evidence.output_sha256=digest;const inspection=path.join(dir2,'inspection.json');fs.writeFileSync(inspection,JSON.stringify(report));
  assert.deepEqual(R.producerReviewRefusals(report,{...expected,sha256:digest}),[]);
  const result=spawnSync(process.execPath,['scripts/production-line/tsdpl.mjs','offer','s1:reference',file,'--dir',relay,'--project','pilot','--session','test-producer','--producer-review',inspection],{encoding:'utf8',timeout:15000});
  const said=result.stdout+result.stderr;assert.notEqual(result.status,0,said);assert.doesNotMatch(said,/Failed or unverified|provider job|pixel proof|invalid producer inspection/,said);assert.equal(fs.existsSync(path.join(relay,'outbox')),false);assert.equal(fs.readdirSync(path.join(relay,'producer-review',digest)).length,1);
 }finally{fs.rmSync(dir2,{recursive:true,force:true});}}
// A composite of generated parts: the locked still method for a real person (2026-10-27). No job of its own, exactly one plate and at least one person
// image each with its job and cost, the placement, and the producing session's own pixel figures. A first still names no target; a composite at a shot
// that holds a version keeps that version as its target.
const compositeReview=(withTarget=false)=>{const r=review();Object.assign(r,{operation:'composite',change_scope:withTarget?'composition_or_occlusion':'new_shot',new_generation_performed:false,guide_used_as_generation_input:true,guide_role_for_this_operation:'pose_and_placement',target:withTarget?{version_id:id(5),sha256:sha('original')}:null,target_visually_compared:withTarget,
 composite_method:'Synthetic: the person image keyed and placed at the stand-in box read from the 3D scene, a cast shadow added along the sun, nothing redrawn.',
 parts:[{role:'plate',what:'Synthetic empty field plate made from the 3D guide.',ref:{receipt:'plate.png',sha256:sha('plate')},job:{provider:'higgsfield',job_id:'synthetic-plate-job',model:'GPT Image 2.5',quoted_credits:9}},{role:'person',what:'Synthetic person image made at full length on gray from the real photo at this angle.',ref:{receipt:'person.png',sha256:sha('person')},job:{provider:'higgsfield',job_id:'synthetic-person-job',model:'GPT Image 2.5',quoted_credits:9}}],
 placement:{from:'scene',box:{x0:0.52,y0:0.06,x1:0.71,y1:0.75},placed:{x:1227,y:89,w:850,h:1056}},
 composite_evidence:{output_sha256:output,plate_sha256:sha('plate'),mask:{receipt:'mask.png',sha256:sha('mask')},pixel_report:{receipt:'report.json',sha256:sha('report')},reproduction_script:{receipt:'compose.txt',sha256:sha('script')},verification_basis:'producer_report',verified_at:now,width:2688,height:1520,changed_total_pixels:595688,outside_mask_changed_pixels_reported:0,reloaded_output_verified:true}});
 if(withTarget)r.feedback=[{note_id:id(7),status:'pass',finding:'Synthetic comparison: the figure now stands where the note asked.'}];
 return r;};
{const first=compositeReview(),retake=compositeReview(true);
 assert.deepEqual(R.readProducerReview(first).errors,[]);assert.deepEqual(R.producerReviewRefusals(first,expected),[]);assert.deepEqual(R.producerBindingRefusals(base,node,first,sources,[]),[]);
 assert.deepEqual(R.readProducerReview(retake).errors,[]);assert.deepEqual(R.producerReviewRefusals(retake,expected),[]);assert.deepEqual(R.producerBindingRefusals(revised,node,retake,sources,originalAssets),[]);
 assert.equal(R.compositeWords(first),'plate job synthetic-plate-job (9 HF), person job synthetic-person-job (9 HF)');
 // No job of its own, a reference still only, and the target rules: a first still at a shot that holds a version, or a stale target, is refused on the Site.
 assert.match(R.producerReviewRefusals(first,{...expected,has_provider_job:true}).join(' '),/no provider job of its own/);assert.ok(R.producerReviewRefusals(first,{...expected,submitted_at:now}).length);
 assert.match(R.producerReviewRefusals({...first,step_id:'s1:clip'},{...expected,step:'s1:clip'}).join(' '),/offered at a reference still/);
 assert.match(R.producerBindingRefusals(revised,node,first,sources,originalAssets).join(' '),/must keep the version standing here as its target/);
 assert.match(R.producerBindingRefusals(moved,node,retake,sources,originalAssets).join(' '),/version standing at this step now/);
 assert.ok(R.producerBindingRefusals(base,node,retake,sources,[]).length,'a target that is no stored version of this shot');
 const stored={...first,parts:[first.parts[0],{...first.parts[1],ref:{version_id:id(21),sha256:sha('stored donor')}}]};
 assert.deepEqual(R.producerBindingRefusals(donorLine,node,stored,sources,[...originalAssets,{id:id(22),available:true}]).filter(e=>/stored part/.test(e)),[]);assert.ok(R.producerBindingRefusals(base,node,stored,sources,[]).some(e=>/stored part/.test(e)));
 // The schema: the parts, the placement and the pixel figures are held to their shape, and a composite never claims comparison-only guide use or new generation.
 for(const change of [r=>r.guide_used_as_generation_input=false,r=>r.new_generation_performed=true,r=>r.guide_role_for_this_operation='comparison_only',r=>r.parts=[],r=>r.parts=[r.parts[0]],r=>r.placement.box.x0=2.5,r=>r.change_scope='whole_frame',r=>delete r.composite_evidence.plate_sha256,r=>r.parts[0].job={provider:'higgsfield',job_id:'a',model:'x',quoted_credits:9},r=>r.parts[0].ref.receipt='/private/plate.png']){const r=compositeReview();change(r);assert.equal(R.readProducerReview(r).review,null);}
 // The refusals: the parts, the scope against the target, the proof's bindings and figures, the placement, and distinct files.
 for(const [change,said] of [
  [r=>r.parts[1].role='plate',/exactly one plate and at least one person/],[r=>r.parts=[r.parts[0],{...r.parts[0],ref:{receipt:'plate2.png',sha256:sha('plate 2')}}],/exactly one plate and at least one person/],
  [r=>r.parts[1].job.quoted_credits=0,/what that job cost/],[r=>r.change_scope='limited',/has no target and the scope new_shot/],
  [r=>r.composite_evidence.output_sha256=sha('wrong'),/bind this exact output/],[r=>r.composite_evidence.plate_sha256=sha('person'),/name the plate it was built on/],
  [r=>r.composite_evidence.verified_at='2099-01-01T00:00:00Z',/dated in the future/],[r=>r.composite_evidence.reloaded_output_verified=false,/failed or unverified composite pixel check/],[r=>r.composite_evidence.outside_mask_changed_pixels_reported=1,/failed or unverified composite pixel check/],
  [r=>r.composite_evidence.changed_total_pixels=0,/bound the placed figure and its shadow/],[r=>r.composite_evidence.changed_total_pixels=2688*1520,/bound the placed figure and its shadow/],
  [r=>r.placement.box.x0=0.8,/left and top before its right and bottom/],[r=>r.placement.placed.x=3000,/overlap the frame/],
  [r=>r.parts[1].ref.sha256=sha('plate'),/Name each part once/],[r=>r.parts[1].ref.sha256=output,/Name each part once/],
  [r=>r.composite_evidence.mask.sha256=sha('report'),/distinct proof artifacts/],[r=>r.composite_evidence.reproduction_script.sha256=output,/distinct proof artifacts/],[r=>r.composite_evidence.pixel_report.sha256=sha('plate'),/distinct proof artifacts/],
 ]){const r=compositeReview();change(r);assert.match(R.producerReviewRefusals(r,expected).join(' '),said);}
 {const r=compositeReview(true);r.change_scope='new_shot';assert.match(R.producerReviewRefusals(r,expected).join(' '),/names that version as its target/);}
 {const r=compositeReview(true);r.parts[1].ref.sha256=sha('original');assert.match(R.producerReviewRefusals(r,expected).join(' '),/Name each part once/);}
 for(const status of ['fail','unverified'])for(const key of R.PRODUCER_CHECKS){const r=compositeReview();r.checks[key].status=status;assert.ok(R.producerReviewRefusals(r,expected).length);}
 // It keeps a disclosed framing exception of its own, like any still; and on the Site the first still goes through with no job and tells him what it is.
 for(const exception of [framing,placement]){const r=compositeReview();r.checks.composition=exception().checks.composition;r.framing_exception=exception().framing_exception;assert.deepEqual(R.readProducerReview(r).errors,[]);assert.deepEqual(R.producerReviewRefusals(r,expected),[]);}
 const placedFirst=S.prepareCandidate({...candidate,producer_review:first},snapshot,node,output,{stage:'review',updated_at:now},now,{},'image/png');assert.equal(placedFirst.producer_review.operation,'composite');assert.equal(JSON.stringify(base),before,'A composite writes no decisions, notes or versions');
 assert.match(N.reviewNotificationBody(first),/composite of generated parts, with nothing new generated at this step/);assert.doesNotMatch(N.reviewNotificationBody(first),/exception/);
 // The first office stills (2026-10-27): a stand-in whose soles sit below the frame, a figure that starts left of it, and a method longer than 500
 // characters are all taken; a figure wholly outside the frame and a method over 1500 characters are not.
 {const low=compositeReview();low.placement.box={x0:0.3,y0:0.2,x1:0.5,y1:1.25};low.placement.placed={x:-40,y:300,w:900,h:1500};assert.deepEqual(R.readProducerReview(low).errors,[]);assert.deepEqual(R.producerReviewRefusals(low,expected),[]);
  const long=compositeReview();long.composite_method='Synthetic method words. '.repeat(50).trim();assert.ok(long.composite_method.length>500&&long.composite_method.length<1500);assert.deepEqual(R.readProducerReview(long).errors,[]);assert.deepEqual(R.producerReviewRefusals(long,expected),[]);
  const tooLong=compositeReview();tooLong.composite_method='Synthetic method words. '.repeat(70).trim();assert.equal(R.readProducerReview(tooLong).review,null);
  const away=compositeReview();away.placement.placed={x:3000,y:0,w:100,h:100};assert.match(R.producerReviewRefusals(away,expected).join(' '),/overlap the frame/);
  const far=compositeReview();far.placement.box.y1=2.5;assert.equal(R.readProducerReview(far).review,null);}}
console.log('PASS: bound producer check, exact original/guide/scene hashes, shot and owner feedback, fail/unverified gate, old receipt parsing and actual CLI no-outbox refusal; placement-difference exceptions; deterministic local edits with comparison-only guide use, donors, masks, plates as lineage, no provider job, the producer\'s pixel proof and the current target; a composite keeping its base\'s disclosed exception; a composite of generated parts with no job of its own, one plate and its people each with their job and cost, the placement, the pixel figures, a first still with no target and a retake that keeps the standing version');
