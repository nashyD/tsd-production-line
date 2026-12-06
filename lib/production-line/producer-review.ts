import {z} from 'zod';
import {unsafeText} from './evidence';
import {framesOn,nodes,clipStanding,liftedFrom,type Line,type Node} from './model';
import {renderOf} from './frames';

// A producing session's bound inspection, never an owner's creative decision.
export const PRODUCER_CHECKS=['requested_fixes','composition','likeness','anatomy','objects','lighting_color','continuity'] as const;
const words=z.string().trim().min(10).max(500).refine(s=>!/[\p{C}\u2028\u2029<>]/u.test(s)&&!unsafeText(s,500),'Use concrete plain observations without paths, links or credentials');
const plain=(max:number)=>z.string().trim().min(1).max(max).refine(s=>!unsafeText(s,max)&&!/[\p{C}\u2028\u2029<>]/u.test(s),'Use a plain label without a path, link or credential');
const sha=z.string().regex(/^[a-f0-9]{64}$/),id=z.string().uuid();
const source=z.object({source_id:id,sha256:sha}).strict();
const target=z.union([source,z.object({version_id:z.string().min(1).max(120),sha256:sha}).strict()]);
// Local receipts pin evidence the producing session keeps: a plain file name and its hash. Nothing is implied to be uploaded or checked pixel by pixel here.
const receipt=z.object({receipt:z.string().trim().min(1).max(160).refine(s=>!unsafeText(s,160)&&!/[\p{C}\u2028\u2029<>/\\]/u.test(s),'Use a plain receipt name without a path or link'),sha256:sha}).strict();
const finding=z.object({status:z.enum(['pass','fail','unverified']),finding:words}).strict();
const messageId=z.string().min(1).max(120).regex(/^[A-Za-z0-9_-]+$/);
const reply=z.string().trim().min(1).max(500).refine(s=>!/[\p{C}\u2028\u2029<>]/u.test(s)&&!unsafeText(s,500),'Use the plain exact owner reply');
// A producing session reports a human request to REVIEW these exact bytes. This is not an owner decision or independently authenticated chat evidence.
const ownerRequest=z.object({source:z.literal('reported_chat'),permission:z.literal('review_only'),output_sha256:sha,
 question_message_id:messageId,reply_message_id:messageId,question:words,reply,
 evidence_sha256:sha,evidence_recorded_at:z.string().datetime({offset:true})
}).strict();
// Two disclosed kinds. Tighter framing keeps everything else in the composition matching the guide. A placement difference is itself the failure (a person or an
// object sits elsewhere than the guide puts it), so it claims nothing more about composition unless the session states another passing finding.
const framingException=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('tighter_framing'),mismatch:words,other_composition:z.object({status:z.literal('pass'),finding:words}).strict(),owner_request:ownerRequest}).strict(),
 z.object({kind:z.literal('placement_difference'),mismatch:words,other_composition:z.object({status:z.literal('pass'),finding:words}).strict().optional(),owner_request:ownerRequest}).strict(),
]);
const reviewBase=z.object({
 format:z.literal('tsdpl-producer-review.v1'),output_sha256:sha,step_id:z.string().min(1).max(120),shot_id:z.string().min(1).max(100),
 produced_by:z.string().trim().min(1).max(60).refine(s=>!unsafeText(s,60)&&!/[\p{C}\u2028\u2029<>]/u.test(s),'Use a plain producing-session label'),inspected_at:z.string().datetime({offset:true}),
 guide:source,scene:source,guide_visually_compared:z.literal(true),
 feedback:z.array(z.object({note_id:id,...finding.shape}).strict()).max(20),
 intended_changes:z.array(words).min(1).max(8),preserved_features:z.array(words).min(1).max(8),
 framing_exception:framingException.optional(),
 checks:z.object({requested_fixes:finding,composition:finding,likeness:finding,anatomy:finding,objects:finding,lighting_color:finding,continuity:finding}).strict()
}).strict();
// A generated still keeps its exact v1 meaning: the guide went into the generation.
const generatedReview=reviewBase.extend({
 operation:z.enum(['generation','targeted_edit','regeneration']),change_scope:z.enum(['new_shot','limited','composition_or_occlusion']),
 guide_used_as_generation_input:z.literal(true),target:target.nullable(),target_visually_compared:z.boolean()
}).strict();
// A local composite or fixed-mask repair: no new generation, the guide compared only, the original target and every donor named, and a pixel proof the
// producing session ran and keeps. A plate generated for it is lineage only: its job stays with the plate, so no credits are counted twice.
const count=z.number().int().nonnegative().max(32768*32768);
const plate=z.object({provider:plain(40),job_id:z.string().min(4).max(120).regex(/^[A-Za-z0-9_.:-]+$/),model:plain(80),quoted_credits:z.number().nonnegative().max(100000)}).strict();
const donor=z.object({role:words,ref:z.union([target,receipt]),origin:z.enum(['existing_image','generated_plate','font','logo_artwork','deterministic_graphic']).optional(),plate:plate.optional()}).strict();
const deterministicReview=reviewBase.extend({
 operation:z.literal('deterministic_edit'),change_scope:z.enum(['limited','composition_or_occlusion']),
 new_generation_performed:z.literal(false),guide_used_as_generation_input:z.literal(false),guide_role_for_this_operation:z.literal('comparison_only'),
 target,target_visually_compared:z.literal(true),edit_method:words,comparison_limits:words,
 donors:z.array(donor).min(1).max(8),
 deterministic_evidence:z.object({
  output_sha256:sha,target_sha256:sha,
  mask:receipt.optional(),masks:z.array(receipt).min(1).max(8).optional(),
  patch_rgba:receipt,pixel_report:receipt,reproduction_script:receipt,protected_masks:z.array(receipt).max(8),
  verification_basis:z.literal('producer_report'),verified_at:z.string().datetime({offset:true}),
  width:z.number().int().min(1).max(32768),height:z.number().int().min(1).max(32768),
  fixed_mask_pixels:count,outside_mask_pixels:count,changed_total_pixels:count,
  outside_mask_changed_pixels_reported:count,outside_mask_max_abs_channel_delta_reported:count,protected_changed_pixels_reported:count,
  reloaded_output_verified:z.boolean(),exact_reconstruction_reported:z.boolean()
 }).strict()
}).strict();
// A whole-frame light or colour adjustment of the exact version standing at the step: no new generation, no mask, nothing moved, added or removed.
// Only global per-pixel adjustments qualify, and the proof is a colour map: decoded side by side, every distinct colour of the target becomes exactly one
// colour of the output, at the same size, bit depth and channels. Anything local or spatial (a mask, a feather, local tone mapping, sharpening) breaks the
// map and stays a deterministic_edit with its fixed mask. As for a composite, the producing session reports the figures and keeps its files; the Site
// checks their shape and hash bindings and does not decode the pixels.
export const COLOUR_ADJUSTMENTS=['curves','levels','exposure','brightness_contrast','color_balance','photo_filter','selective_color','hue_saturation','match_color','lut'] as const;
const dimension=z.number().int().min(1).max(32768);
const pixelFormat=z.object({width:dimension,height:dimension,bit_depth:z.union([z.literal(8),z.literal(16)]),channels:z.enum(['rgb','rgba','gray','gray_alpha'])}).strict();
const adjustmentReview=reviewBase.extend({
 operation:z.literal('deterministic_adjustment'),change_scope:z.literal('whole_frame'),
 new_generation_performed:z.literal(false),guide_used_as_generation_input:z.literal(false),guide_role_for_this_operation:z.literal('comparison_only'),
 target:z.object({version_id:z.string().min(1).max(120),sha256:sha}).strict(),target_visually_compared:z.literal(true),
 tool:z.object({name:plain(60),version:z.string().regex(/^[0-9][0-9A-Za-z.+-]{0,30}$/),binary_sha256:sha}).strict(),
 adjustments:z.array(z.object({kind:z.enum(COLOUR_ADJUSTMENTS),setting:plain(120)}).strict()).min(1).max(12),
 colour_map_evidence:z.object({
  output_sha256:sha,target_sha256:sha,target_format:pixelFormat,output_format:pixelFormat,
  reproduction_script:receipt,map_report:receipt,checker:z.object({name:plain(60),sha256:sha}).strict(),
  verification_basis:z.literal('producer_report'),verified_at:z.string().datetime({offset:true}),
  pixels:count,distinct_input_colours:count,input_colours_with_several_outputs:count,pixels_breaking_the_map:count,
  reloaded_output_verified:z.boolean()
 }).strict()
}).strict();
// A still built locally from generated parts: the locked method for a real person (the owner, 2026-10-27). The plate (the empty location from the 3D guide)
// and one or more person images (each made separately at full length on gray, lit like the plate) are each their own paid job; the figure is keyed and
// placed at the 3D stand-in's box with a cast shadow, and nothing is redrawn. No new generation happens at the composite step: the guide went into the
// parts (pose and camera) and set the placement. Each part names the job that made it, so the charges stay with the parts and the composite carries no
// job of its own. A first still at a shot names no target; a composite at a shot that holds a version keeps that version as its target. As for a
// deterministic edit, the producing session reports the figures of its own pixel check and keeps its files; the Site checks hashes and shape only.
// The stand-in's box may run past the frame: a framing cut at the knees has its soles below the bottom edge (y1 above 1), a figure at the
// edge may start left of it. The figure is cut off at the frame when placed, so the placed rectangle only has to overlap the frame.
const fraction=z.number().min(-1).max(2);
const pixel=z.number().int().min(-32768).max(32768);
const method=z.string().trim().min(10).max(1500).refine(s=>!/[\p{C}\u2028\u2029<>]/u.test(s)&&!unsafeText(s,1500),'Use concrete plain observations without paths, links or credentials');
const part=z.object({role:z.enum(['plate','person']),what:words,ref:z.union([target,receipt]),job:plate}).strict();
const compositeReview=reviewBase.extend({
 operation:z.literal('composite'),change_scope:z.enum(['new_shot','limited','composition_or_occlusion']),
 new_generation_performed:z.literal(false),guide_used_as_generation_input:z.literal(true),guide_role_for_this_operation:z.literal('pose_and_placement'),
 target:target.nullable(),target_visually_compared:z.boolean(),composite_method:method,
 parts:z.array(part).min(2).max(8),
 placement:z.object({from:z.enum(['scene','guide']),box:z.object({x0:fraction,y0:fraction,x1:fraction,y1:fraction}).strict(),placed:z.object({x:pixel,y:pixel,w:count,h:count}).strict()}).strict(),
 composite_evidence:z.object({
  output_sha256:sha,plate_sha256:sha,mask:receipt,pixel_report:receipt,reproduction_script:receipt,
  verification_basis:z.literal('producer_report'),verified_at:z.string().datetime({offset:true}),
  width:dimension,height:dimension,changed_total_pixels:count,outside_mask_changed_pixels_reported:count,reloaded_output_verified:z.boolean()
 }).strict()
}).strict();
// A still lifted unchanged from one frame of a clip he approved: a run of clips cut as one continuous take, each starting on the exact
// last frame of the clip before it. Nothing is generated or redrawn: the frame is decoded from the stored clip at its own size, with no scaling, and saved
// as a PNG. The source is an approved clip version of this commercial, of another shot, named by version and hash; the guide is compared only, and no
// credits are counted. The clip version goes into the still's inputs (FROM_CLIP in model.ts), so a retake or a take-back of that clip leaves the still
// stale. As for a composite, the producing session reports the extraction and keeps its files; the Site checks the clip, the hashes and their shape and
// does not decode the frame. A first still at the shot names no target; one that replaces a version keeps that version as its target.
const versionRef=z.object({version_id:z.string().min(1).max(120),sha256:sha}).strict();
const sourceClip=z.object({step_id:z.string().min(1).max(120),version_id:z.string().min(1).max(120),sha256:sha}).strict();
const extraction=z.object({tool:z.object({name:plain(60),version:z.string().regex(/^[0-9][0-9A-Za-z.+-]{0,30}$/),binary_sha256:sha}).strict(),method:words}).strict();
const frameProof={
 clip_sha256:sha,frame_index:count,frame_count:z.number().int().min(1).max(10000000),last_frame:z.boolean(),
 width:dimension,height:dimension,scaling:z.literal('none'),output_format:z.literal('png'),
 reproduction_script:receipt,frame_report:receipt,
 verification_basis:z.literal('producer_report'),verified_at:z.string().datetime({offset:true}),pixels_match_clip_frame:z.boolean()
};
const frameReview=reviewBase.extend({
 operation:z.literal('frame_from_clip'),change_scope:z.enum(['new_shot','composition_or_occlusion']),
 new_generation_performed:z.literal(false),guide_used_as_generation_input:z.literal(false),guide_role_for_this_operation:z.literal('comparison_only'),
 target:versionRef.nullable(),target_visually_compared:z.boolean(),
 source_clip:sourceClip,extraction,
 frame_evidence:z.object({output_sha256:sha,...frameProof}).strict()
}).strict();
// A paid end card generated from a frame of a clip he approved. The take started on that frame and no 3D
// guide went into it, so the inspection names no guide and no scene and claims no comparison with one. This is the one review that does, and it is taken at
// the end card only: every other step keeps its guide attestation. Unlike a frame_from_clip still, a new generation happened: the provider job stays on the
// offer so the meter counts it, and job_id says which one started on the frame. The frame is a separate file from the output, so the proof pins it by
// start_frame_sha256, from the report of measure.mjs frame. The clip version goes into the card's inputs under FROM_CLIP (model.ts), so a retake or a
// take-back of that clip leaves the card stale. As for a lifted still, the producing session reports the figures and keeps its files; the Site checks the
// clip, the hashes and their shape and does not decode the frame.
const endcardFrameReview=reviewBase.extend({
 operation:z.literal('endcard_from_frame'),change_scope:z.enum(['new_shot','composition_or_occlusion']),
 guide:z.null(),scene:z.null(),guide_visually_compared:z.literal(false),
 new_generation_performed:z.literal(true),guide_used_as_generation_input:z.literal(false),guide_role_for_this_operation:z.literal('none'),
 target:versionRef.nullable(),target_visually_compared:z.boolean(),
 job_id:z.string().regex(/^[A-Za-z0-9._:-]{1,160}$/),
 source_clip:sourceClip,extraction,
 frame_evidence:z.object({start_frame_sha256:sha,...frameProof}).strict()
}).strict();
export const producerReviewSchema=z.discriminatedUnion('operation',[generatedReview,deterministicReview,adjustmentReview,compositeReview,frameReview,endcardFrameReview]);
export type ProducerReview=z.infer<typeof producerReviewSchema>;
export type DeterministicReview=Extract<ProducerReview,{operation:'deterministic_edit'}>;
export type AdjustmentReview=Extract<ProducerReview,{operation:'deterministic_adjustment'}>;
export type CompositeReview=Extract<ProducerReview,{operation:'composite'}>;
export type FrameReview=Extract<ProducerReview,{operation:'frame_from_clip'}>;
export type EndcardFrameReview=Extract<ProducerReview,{operation:'endcard_from_frame'}>;
// Which frame of the clip, in the owner's words: "last frame" or "frame 57 of 121".
export const frameWords=(review:FrameReview|EndcardFrameReview)=>review.frame_evidence.last_frame?'last frame':'frame '+(review.frame_evidence.frame_index+1)+' of '+review.frame_evidence.frame_count;
// The parts in the owner's words: "plate job a1b2c3 (9 HF), person job d4e5f6 (9 HF)".
export const compositeWords=(review:CompositeReview)=>review.parts.map(p=>p.role+' job '+p.job.job_id+' ('+p.job.quoted_credits+' HF)').join(', ');
const ADJUSTMENT_LABEL:Record<(typeof COLOUR_ADJUSTMENTS)[number],string>={curves:'Curves',levels:'Levels',exposure:'Exposure',brightness_contrast:'Brightness/Contrast',color_balance:'Color Balance',photo_filter:'Photo Filter',selective_color:'Selective Color',hue_saturation:'Hue/Saturation',match_color:'Match Color',lut:'LUT'};
// The adjustments in the owner's words, in the order they were made: "Curves 4-point lift, Exposure +0.15".
export const adjustmentWords=(review:AdjustmentReview)=>review.adjustments.map(a=>ADJUSTMENT_LABEL[a.kind]+' '+a.setting).join(', ');
export function readProducerReview(raw:unknown){
 const parsed=producerReviewSchema.safeParse(raw);
 return parsed.success?{review:parsed.data,errors:[] as string[]}:{review:null,errors:parsed.error.issues.map(i=>i.path.join('.')+': invalid producer inspection field ('+i.code+')')};
}
// has_provider_job: the candidate carries a provider job of its own. A local composite never does. job_id: the id of that job, where the caller has one.
export function producerReviewRefusals(review:ProducerReview|undefined,expected:{sha256:string;step:string;producer?:string;submitted_at?:string;has_provider_job?:boolean;job_id?:string;now?:number;mime?:string}):string[]{
 if(!review)return ['Complete the producer visual self-check before offering this still. Advisory warnings do not satisfy it'];
 const out:string[]=[];
 if(review.output_sha256!==expected.sha256||review.step_id!==expected.step)out.push('The producer check must name this exact output hash and step');
 if(expected.producer&&review.produced_by!==expected.producer)out.push('The producing session must record its own visual check');
 if(Date.parse(review.inspected_at)>(expected.now??Date.now())+300000||(expected.submitted_at&&Date.parse(review.inspected_at)<Date.parse(expected.submitted_at)))out.push('The visual inspection time must follow generation and cannot be in the future');
 const exception=review.framing_exception;
 if(PRODUCER_CHECKS.some(key=>review.checks[key].status!=='pass'&&!(key==='composition'&&exception&&review.checks[key].status==='fail')))out.push('Failed or unverified visual checks remain with the producer; only a disclosed framing exception (tighter framing or a placement difference) may enter requested exception review with its composition check failed');
 if(exception){
  if(!expected.step.endsWith(':reference')||review.checks.composition.status!=='fail')out.push('Framing exception review applies only to a reference with an explicitly failed composition check');
  if(exception.owner_request.output_sha256!==expected.sha256)out.push('The reported human request must bind these exact output bytes');
  if(exception.owner_request.question_message_id===exception.owner_request.reply_message_id)out.push('Keep the review question and actual owner reply as distinct evidence messages');
  if(Date.parse(exception.owner_request.evidence_recorded_at)>(expected.now??Date.now())+300000)out.push('The human-request evidence cannot be recorded in the future');
 }
 if(review.operation==='targeted_edit'&&(review.change_scope!=='limited'||!review.target))out.push('A targeted edit needs its original target and limited change scope; composition or occlusion repairs need regeneration or an evidenced deterministic edit');
 if(review.operation==='generation'&&(review.target||review.change_scope!=='new_shot'))out.push('A replacement must name its original target and be classified as an edit or regeneration');
 if(review.operation==='regeneration'&&(!review.target||review.change_scope==='new_shot'))out.push('A regeneration must preserve the original target in its lineage');
 if(review.operation==='deterministic_edit')out.push(...deterministicRefusals(review,expected));
 if(review.operation==='deterministic_adjustment')out.push(...adjustmentRefusals(review,expected));
 if(review.operation==='composite')out.push(...compositeRefusals(review,expected));
 if(review.operation==='frame_from_clip')out.push(...frameRefusals(review,expected));
 if(review.operation==='endcard_from_frame')out.push(...endcardFrameRefusals(review,expected));
 if(review.target&&!review.target_visually_compared)out.push('Compare the actual original target pixels with the output before offering');
 if(new Set(review.feedback.map(f=>f.note_id)).size!==review.feedback.length||review.feedback.some(f=>f.status!=='pass'))out.push('Every named owner correction needs one passing concrete inspection finding');
 if(review.target?.sha256===expected.sha256)out.push('The offered bytes are unchanged from the original target');
 if(review.guide?.sha256===expected.sha256||review.scene?.sha256===expected.sha256)out.push('The bound guide or scene cannot also be the output');
 return out;
}
function adjustmentRefusals(review:AdjustmentReview,expected:{sha256:string;step:string;submitted_at?:string;has_provider_job?:boolean;now?:number;mime?:string}):string[]{
 const out:string[]=[],proof=review.colour_map_evidence,a=proof.target_format,b=proof.output_format;
 if(!expected.step.endsWith(':reference')&&expected.step!=='endcard')out.push('A whole-frame adjustment is offered at a reference still or the end card');
 if(expected.has_provider_job||expected.submitted_at)out.push('A whole-frame adjustment is made locally and carries no provider job of its own');
 if(expected.mime!==undefined&&expected.mime!=='image/png')out.push('Offer a whole-frame adjustment as a PNG: a JPEG or WebP is re-encoded and no longer maps colour for colour');
 if(proof.output_sha256!==expected.sha256||proof.target_sha256!==review.target.sha256)out.push('The colour-map proof must bind this exact output and the target version');
 if(Date.parse(proof.verified_at)>(expected.now??Date.now())+300000)out.push('The colour-map proof cannot be dated in the future');
 if(a.width!==b.width||a.height!==b.height||a.bit_depth!==b.bit_depth||a.channels!==b.channels)out.push('A whole-frame adjustment keeps the width, height, bit depth and channels of its target. A change of frame or format is a new version, not an adjustment');
 if(proof.pixels!==a.width*a.height||proof.distinct_input_colours<1||proof.distinct_input_colours>proof.pixels)out.push('The colour-map figures must cover every pixel of the target exactly once');
 if(!proof.reloaded_output_verified||proof.input_colours_with_several_outputs!==0||proof.pixels_breaking_the_map!==0)out.push('Some target colours become more than one output colour, so this is not a whole-frame adjustment. Anything local or spatial (a mask, a feather, local tone mapping, LightCraft Shadows or Highlights, sharpening) goes up as a deterministic_edit with its fixed mask');
 const pinned=[proof.reproduction_script.sha256,proof.map_report.sha256,proof.checker.sha256,review.tool.binary_sha256];
 if(new Set(pinned).size!==pinned.length||pinned.some(h=>h===expected.sha256||h===review.target.sha256))out.push('Name the tool, the checker, the command list and the map report as distinct files, not the output or target under another label');
 return out;
}
function compositeRefusals(review:CompositeReview,expected:{sha256:string;step:string;submitted_at?:string;has_provider_job?:boolean;now?:number}):string[]{
 const out:string[]=[],proof=review.composite_evidence,plates=review.parts.filter(p=>p.role==='plate'),people=review.parts.filter(p=>p.role==='person');
 if(!expected.step.endsWith(':reference'))out.push('A composite is offered at a reference still');
 if(expected.has_provider_job||expected.submitted_at)out.push('A composite carries no provider job of its own; each part names the job that made it');
 if(plates.length!==1||people.length<1)out.push('A composite names exactly one plate and at least one person image, each with its job');
 if(review.parts.some(p=>p.job.quoted_credits<=0))out.push('Each part names the job that made it and what that job cost');
 if(review.target?review.change_scope==='new_shot':review.change_scope!=='new_shot')out.push('A composite at a new shot has no target and the scope new_shot; one that replaces a version names that version as its target with a limited or composition scope');
 if(proof.output_sha256!==expected.sha256)out.push('The composite proof must bind this exact output');
 if(plates.length===1&&proof.plate_sha256!==plates[0].ref.sha256)out.push('The composite proof must name the plate it was built on');
 if(Date.parse(proof.verified_at)>(expected.now??Date.now())+300000)out.push('The composite proof cannot be dated in the future');
 if(!proof.reloaded_output_verified||proof.outside_mask_changed_pixels_reported!==0)out.push('A failed or unverified composite pixel check cannot enter owner review');
 if(proof.changed_total_pixels<=0||proof.changed_total_pixels>=proof.width*proof.height)out.push('The mask must bound the placed figure and its shadow and leave the rest of the plate as it was');
 const b=review.placement.box,at=review.placement.placed;
 if(b.x0>=b.x1||b.y0>=b.y1)out.push('The stand-in box names its left and top before its right and bottom, as fractions of the frame');
 if(at.w<=0||at.h<=0||at.x>=proof.width||at.y>=proof.height||at.x+at.w<=0||at.y+at.h<=0)out.push('The placed figure must overlap the frame; it may run past an edge, where it is cut off');
 const hashes=review.parts.map(p=>p.ref.sha256);
 if(new Set(hashes).size!==hashes.length||hashes.includes(expected.sha256)||(review.target&&hashes.includes(review.target.sha256)))out.push('Name each part once; the output or the target cannot be a part');
 const artifacts=[proof.mask,proof.pixel_report,proof.reproduction_script];
 if(new Set(artifacts.map(a=>a.sha256)).size!==artifacts.length||artifacts.some(a=>a.sha256===expected.sha256||hashes.includes(a.sha256)))out.push('Name distinct proof artifacts, not the output or a part under another label');
 return out;
}
// The shot a step belongs to, by its id: "S1-tall" of "S1-tall:clip".
const shotOfStep=(id:string)=>id.includes(':')?id.slice(0,id.lastIndexOf(':')):id;
function frameRefusals(review:FrameReview,expected:{sha256:string;step:string;submitted_at?:string;has_provider_job?:boolean;now?:number;mime?:string}):string[]{
 const out:string[]=[],proof=review.frame_evidence,clip=review.source_clip;
 if(!expected.step.endsWith(':reference'))out.push('A frame lifted from a clip is offered at a reference still');
 if(expected.has_provider_job||expected.submitted_at)out.push('A frame lifted from a clip is no new generation and carries no provider job of its own, so nothing is added to the meter');
 if(expected.mime!==undefined&&expected.mime!=='image/png')out.push('Offer a frame lifted from a clip as the PNG it was decoded to: a JPEG or WebP is re-encoded and is no longer the clip\'s own frame');
 if(!clip.step_id.endsWith(':clip'))out.push('A still is lifted from the frame of a clip step');
 else if(shotOfStep(clip.step_id)===shotOfStep(expected.step))out.push('A still is lifted from the clip of another shot: the clip of its own shot is made from this still');
 if(proof.output_sha256!==expected.sha256||proof.clip_sha256!==clip.sha256)out.push('The frame proof must bind this exact output and the clip version it was lifted from');
 if(Date.parse(proof.verified_at)>(expected.now??Date.now())+300000)out.push('The frame proof cannot be dated in the future');
 if(proof.frame_index>=proof.frame_count||proof.last_frame!==(proof.frame_index===proof.frame_count-1))out.push('Name the frame by its index from 0 within the clip\'s frame count; the last frame is the count less one');
 if(!proof.pixels_match_clip_frame)out.push('A frame not checked pixel for pixel against the clip\'s own frame cannot enter owner review. Decode that frame from the clip again and compare (tsdpl review init --from-clip does it with ffmpeg)');
 if(review.target?review.change_scope==='new_shot':review.change_scope!=='new_shot')out.push('A frame at a new shot has no target and the scope new_shot; one that replaces a version names that version as its target with the scope composition_or_occlusion');
 const pinned=[proof.reproduction_script.sha256,proof.frame_report.sha256,review.extraction.tool.binary_sha256];
 if(new Set(pinned).size!==pinned.length||pinned.some(h=>h===expected.sha256||h===clip.sha256||h===review.target?.sha256))out.push('Name the extractor, the command list and the frame report as distinct files, not the output, the clip or the target under another label');
 return out;
}
// Take 3s of an end card generated from a clip's frame. has_provider_job is false only where the caller knows the offer has no job: a check that reads a
// stored inspection with no offer in hand, as a notification does, says nothing about one.
function endcardFrameRefusals(review:EndcardFrameReview,expected:{sha256:string;step:string;has_provider_job?:boolean;job_id?:string;now?:number;mime?:string}):string[]{
 const out:string[]=[],proof=review.frame_evidence,clip=review.source_clip;
 if(expected.step!=='endcard')out.push('A take generated from a clip\'s frame with no guide is offered at the end card only. Every other step keeps its guide');
 if(expected.has_provider_job===false)out.push('An end card generated from a clip\'s frame carries the provider job that made it, so the meter counts it. Give the job flags');
 if(expected.job_id!==undefined&&expected.job_id!==review.job_id)out.push('The inspection names another provider job than this offer');
 if(expected.mime!==undefined&&expected.mime!=='video/mp4')out.push('Offer an end card generated from a clip\'s frame as the MP4 the take became');
 if(!clip.step_id.endsWith(':clip'))out.push('An end card starts on the frame of a clip step');
 if(proof.clip_sha256!==clip.sha256)out.push('The frame proof must bind the clip version the take started on');
 if(Date.parse(proof.verified_at)>(expected.now??Date.now())+300000)out.push('The frame proof cannot be dated in the future');
 if(proof.frame_index>=proof.frame_count||proof.last_frame!==(proof.frame_index===proof.frame_count-1))out.push('Name the frame by its index from 0 within the clip\'s frame count; the last frame is the count less one');
 if(!proof.pixels_match_clip_frame)out.push('A start frame not checked pixel for pixel against the clip\'s own frame cannot enter owner review. Run measure.mjs frame on the PNG the job started on');
 if(review.target?review.change_scope==='new_shot':review.change_scope!=='new_shot')out.push('A first end card has no target and the scope new_shot; one that replaces a version names that version as its target with the scope composition_or_occlusion');
 const pinned=[proof.start_frame_sha256,proof.reproduction_script.sha256,proof.frame_report.sha256,review.extraction.tool.binary_sha256];
 if(new Set(pinned).size!==pinned.length||pinned.some(h=>h===expected.sha256||h===clip.sha256||h===review.target?.sha256))out.push('Name the start frame, the extractor, the command list and the frame report as distinct files, not the output, the clip or the target under another label');
 return out;
}
function deterministicRefusals(review:DeterministicReview,expected:{sha256:string;submitted_at?:string;has_provider_job?:boolean;now?:number}):string[]{
 const out:string[]=[],proof=review.deterministic_evidence,masks=[...(proof.mask?[proof.mask]:[]),...(proof.masks||[])];
 if(expected.has_provider_job||expected.submitted_at)out.push('A deterministic local edit cannot carry a new provider job; a generated plate keeps its job in the donor lineage');
 if(proof.output_sha256!==expected.sha256||proof.target_sha256!==review.target.sha256)out.push('The pixel proof must bind this exact output and original target');
 if(Date.parse(proof.verified_at)>(expected.now??Date.now())+300000)out.push('The pixel proof cannot be dated in the future');
 if(!proof.reloaded_output_verified||!proof.exact_reconstruction_reported||proof.outside_mask_changed_pixels_reported!==0||proof.outside_mask_max_abs_channel_delta_reported!==0||proof.protected_changed_pixels_reported!==0)out.push('A failed or unverified deterministic pixel proof cannot enter owner review');
 if(!masks.length)out.push('Name the binary mask, or the masks whose union bounds the change');
 if(proof.fixed_mask_pixels<=0||proof.outside_mask_pixels<=0||proof.changed_total_pixels<=0||proof.changed_total_pixels>proof.fixed_mask_pixels||proof.fixed_mask_pixels+proof.outside_mask_pixels!==proof.width*proof.height)out.push('The fixed mask must bound a real change and preserve pixels outside it');
 const artifacts=[...masks,proof.patch_rgba,proof.pixel_report,proof.reproduction_script,...proof.protected_masks];
 if(new Set(artifacts.map(a=>a.sha256)).size!==artifacts.length||artifacts.some(a=>a.sha256===expected.sha256||a.sha256===review.target.sha256))out.push('Name distinct proof artifacts, not the output or target under another label');
 if(new Set(review.donors.map(d=>d.ref.sha256)).size!==review.donors.length||review.donors.some(d=>d.ref.sha256===expected.sha256))out.push('Name each actual donor once; the output cannot be its own donor');
 if(review.donors.some(d=>(d.origin==='generated_plate')!==!!d.plate))out.push('A generated plate names its provider, job, model and quote, and only a generated plate does');
 return out;
}
// The clip a frame came from: the exact stored version of a clip step in this commercial, standing with his approval now.
function clipRefusals(line:Line,clip:{step_id:string;version_id:string;sha256:string},assets:{id:string;available:boolean}[]):string[]{
 const step=nodes(line).find(n=>n.id===clip.step_id&&n.role==='clip'),from=line.versions.find(v=>v.id===clip.version_id&&v.hash===clip.sha256&&v.node_id===clip.step_id);
 if(!step||!from||!/^video\//.test(from.mime)||!assets.some(a=>a.id===from.asset_id&&a.available))return ['Name the clip by the exact stored version and hash of a clip step in this commercial'];
 return clipStanding(line,step.id)===from.id?[]:['Lift the frame from the clip version that stands approved at '+step.title+' now. A clip waiting on him, sent back, retaken or with his approval taken back is not one'];
}
// Resolve real, privately stored bytes in this commercial, not text saying "3D".
export function producerBindingRefusals(line:Line,node:Node,review:ProducerReview,sourceAssets:{id:string;available:boolean}[],assets:{id:string;available:boolean}[]):string[]{
 const out:string[]=[],records=line.evidence?.records||[];
 const bound=(ref:{source_id:string;sha256:string})=>records.find(r=>r.id===ref.source_id&&r.hash===ref.sha256&&sourceAssets.some(a=>a.id===r.id&&a.available));
 const guide=review.guide?bound(review.guide):undefined,scene=review.scene?bound(review.scene):undefined;
 if(review.framing_exception&&node.role!=='reference')out.push('A disclosed framing exception belongs only to its actual reference step');
 if(review.shot_id!==(node.shot_id||node.id))out.push('The producer check names a different shot');
 // Only an end card generated from a clip's frame names no guide. Its clip is bound below in the guide's place.
 if(review.operation!=='endcard_from_frame'){
  if(!guide||guide.kind!=='structural_guide'||!/^image\/(png|jpeg|webp)$/.test(guide.mime))out.push('Bind the exact stored per-shot 3D guide image by source ID and hash');
  if(!scene||scene.kind!=='scene_project')out.push('Bind the exact stored 3D scene by source ID and hash');
 }
 if(guide&&scene&&!guide.related_ids.includes(scene.id))out.push('The stored guide must retain its relationship to that 3D scene');
 // A display-only render, labelled <shot>-frame, may show licensed scanned people and is never a generation guide.
 if(guide&&renderOf(line.project_id,guide)?.kind==='frame')out.push('A display-only 3D frame (labelled -frame) is never a generation guide. Bind the shot\'s people-free -guide render');
 // With Frames, a still is checked against the 3D frame he approved for its shot: when that frame is a stored people-free guide, the self-check binds those bytes.
 if(guide&&node.role==='reference'&&node.shot_id&&framesOn(line)){
  const frame=line.versions.find(v=>v.id===line.current[node.shot_id+':frame']&&v.node_id===node.shot_id+':frame');
  const asGuide=frame?records.find(r=>r.hash===frame.hash&&renderOf(line.project_id,r)?.kind==='guide'):undefined;
  if(asGuide&&guide.hash!==asGuide.hash)out.push('Check this still against the 3D frame the owner approved for this shot ('+(asGuide.external_id||asGuide.id)+'). If the guide changed, offer it as a new 3D frame first');
 }
 const target=review.target;
 if(line.current[node.id]&&review.operation==='generation')out.push('A replacement at this shot must retain its original target; it is not a new shot');
 const open=line.notes.filter(n=>n.node_id===node.id&&!n.resolved_at);
 if(open.some(n=>!review.feedback.some(f=>f.note_id===n.id&&f.status==='pass')))out.push('Compare and record every unresolved owner note for this shot before offering; the check does not resolve those notes');
 if(review.feedback.some(f=>!line.notes.some(n=>n.id===f.note_id&&n.node_id===node.id)))out.push('The inspection names feedback from another shot or an unknown note');
 if(target&&'version_id' in target){
  const original=line.versions.find(v=>v.id===target.version_id&&v.hash===target.sha256&&v.node_id===node.id);
  if(!original||!assets.some(a=>a.id===original.asset_id&&a.available))out.push('The edit target must be the exact stored original version of this shot');
  const prior=original?line.candidates?.[original.id]?.producer_review:undefined;
  if(prior&&review.operation==='targeted_edit'&&(prior.guide?.sha256!==review.guide.sha256||prior.scene?.sha256!==review.scene.sha256))out.push('A targeted edit must preserve its original shot guide and scene; changed composition requires regeneration');
 }else if(target){
  const original=bound(target);
  if(!original||!original.mime.startsWith('image/')||!review.guide||!original.related_ids.includes(review.guide.source_id))out.push('A source edit target must be the stored original image linked to this shot guide');
 }
 if(review.operation==='deterministic_edit'){
  // The composite is made over what stands at the step now. An approved file is changed only after the session reopens it on the owner's own words.
  const current=line.versions.find(v=>v.id===line.current[node.id]);
  if(current&&current.hash!==review.target.sha256)out.push('The deterministic repair must compare the current original target; refresh the shot before offering');
  for(const donor of review.donors){
   const ref=donor.ref;
   if('receipt' in ref)continue; // A locally retained donor is disclosed, not claimed to be uploaded.
   const found='source_id' in ref?bound(ref):line.versions.find(v=>v.id===ref.version_id&&v.hash===ref.sha256&&assets.some(a=>a.id===v.asset_id&&a.available));
   if(!found||!/^image\/(png|jpeg|webp)$/.test(found.mime))out.push('Each named stored donor must match its available image source or version in this commercial');
  }
  // Hash-bound producer evidence, not server-side image arithmetic or creative approval.
 }
 if(review.operation==='composite'){
  // A composite at a shot that holds a version replaces it and keeps it as its target. A part named as stored must resolve to an available image here.
  const current=line.versions.find(v=>v.id===line.current[node.id]);
  if(current&&!review.target)out.push('A composite at this shot must keep the version standing here as its target; it is not a new shot');
  if(current&&review.target&&current.hash!==review.target.sha256)out.push('The composite must compare the version standing at this step now; refresh the shot before offering');
  for(const part of review.parts){
   const ref=part.ref;
   if('receipt' in ref)continue; // A locally retained part is disclosed, not claimed to be uploaded.
   const found='source_id' in ref?bound(ref):line.versions.find(v=>v.id===ref.version_id&&v.hash===ref.sha256&&assets.some(a=>a.id===v.asset_id&&a.available));
   if(!found||!/^image\/(png|jpeg|webp)$/.test(found.mime))out.push('Each named stored part must match its available image source or version in this commercial');
  }
 }
 if(review.operation==='frame_from_clip'){
  // The frame is lifted from what he approved: the clip version standing at its step with his approval now, stored here, of another shot.
  const step=nodes(line).find(n=>n.id===review.source_clip.step_id&&n.role==='clip');
  out.push(...clipRefusals(line,review.source_clip,assets));
  // A chain of lifted stills that comes back to this shot would have each still wait on the other.
  let shot=step?.shot_id,hops=0;
  while(shot&&hops++<=line.shots.length){
   if(shot===(node.shot_id||node.id)){out.push('This chain of stills lifted from clips comes back to '+(node.shot_id||node.id)+', so each would wait on the other. Lift the frame from a clip earlier in the chain');break;}
   const still=line.versions.find(v=>v.id===line.current[shot+':reference']),earlier=still?liftedFrom(still.input_versions):null;
   shot=earlier?nodes(line).find(n=>n.id===earlier)?.shot_id:undefined;
  }
  const current=line.versions.find(v=>v.id===line.current[node.id]);
  if(current&&!review.target)out.push('A frame at this shot must keep the version standing here as its target; it is not a new shot');
  if(current&&review.target&&(current.id!==review.target.version_id||current.hash!==review.target.sha256))out.push('The frame must replace the version standing at this step now; refresh the shot before offering');
 }
 if(review.operation==='endcard_from_frame'){
  // The take started on what he approved, as a lifted still does. The end card is no shot, so no chain of clips comes back to it.
  if(node.role!=='endcard')out.push('A take generated from a clip\'s frame with no guide is offered at the end card only. Every other step keeps its guide');
  out.push(...clipRefusals(line,review.source_clip,assets));
  const current=line.versions.find(v=>v.id===line.current[node.id]);
  if(current&&!review.target)out.push('An end card at this step must keep the version standing here as its target');
  if(current&&review.target&&(current.id!==review.target.version_id||current.hash!==review.target.sha256))out.push('The end card must replace the version standing at this step now; refresh the step before offering');
 }
 if(review.operation==='deterministic_adjustment'){
  // The adjustment is made over the exact version standing at the step, approved or not. An approved file is changed only after the session reopens it on
  // the owner's own words, as for a composite.
  const current=line.versions.find(v=>v.id===line.current[node.id]);
  if(!current||current.id!==review.target.version_id||current.hash!==review.target.sha256)out.push('A whole-frame adjustment starts from the exact version standing at this step; refresh the shot and adjust that version before offering');
 }
 return out;
}

// What a disclosed exception says, in the owner's words. A stored exception from before the placement kind has no kind and is tighter framing.
export const framingWords=(review:ProducerReview|undefined)=>{const kind=review?.framing_exception?.kind;return !review?.framing_exception?null:kind==='placement_difference'?'placement differs from the guide':'tighter than the guide';};
export const framingCaution=(review:ProducerReview|undefined)=>review?.framing_exception?(review.framing_exception.kind==='placement_difference'?'Framing exception: the placement differs from the guide. Your decision is still required.':'Framing exception: tighter than the guide. Your decision is still required.'):null;
