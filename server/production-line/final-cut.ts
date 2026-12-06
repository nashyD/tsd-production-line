import {z} from 'zod';
import {RuleError,nodeFor,nodes,versionFor,statusFor,type Line,type Availability} from '../../lib/production-line/model';
import {finalBinding,sameFinalBinding,finalCutReasons,finalDecisionIds,heldFinalReviews,releaseReasons,finalSkips,notReviewedWords,type AssemblyManifest,type PrivateRelease,type NotReviewed} from '../../lib/production-line/final-cut';
import {requestHash} from './store';
import {tierOf} from './candidate-store';
import {unsafeText} from '../../lib/production-line/evidence';
import {sameAssembly} from '../../lib/production-line/final-bind';
import type {ProposedAssembly} from '../../lib/production-line/candidates';

type Mode='pilot'|'validation';
const id=z.string().uuid(),integer=(min:number,max:number)=>z.number().int().min(min).max(max),time=integer(0,14400000),description=z.string().trim().min(1).max(2000).refine(s=>!unsafeText(s,2000),'Use a plain description without URLs, local paths or access credentials');
const common={project_id:z.string(),mode:z.enum(['pilot','validation']),event_id:z.string(),expected_revision:z.number().int().nonnegative()};
// skip_ids is present only when a step that feeds the final is marked as not reviewed here. It must match the saved marks exactly.
const binding=z.object({candidate_id:id,manifest_hash:z.string().regex(/^[a-f0-9]{64}$/),delivery_hash:z.string().regex(/^[a-f0-9]{64}$/),skip_ids:z.array(id).min(1).max(4).optional()}).strict();
const spec=z.object({label:description,width:integer(16,7680),height:integer(16,7680),fps:z.union([z.literal(24),z.literal(25),z.literal(30),z.literal(60)]),container:z.enum(['video/mp4','video/webm']),video_codec:z.enum(['h264','vp9']),audio_codec:z.enum(['aac','opus']),sample_rate_hz:z.union([z.literal(44100),z.literal(48000)]),channels:z.union([z.literal(1),z.literal(2)]),loudness_milli_lufs:integer(-70000,0),peak_milli_dbfs:integer(-12000,0),duration_ms:integer(1,14400000)}).strict();
const item=z.object({node_id:z.string().min(1).max(120),version_id:id.nullable(),start_ms:time,trim_in_ms:time,duration_ms:integer(1,14400000),transition_ms:time,gain_milli_db:integer(-96000,12000),placeholder:z.boolean()}).strict();
const schemas={
 record_assembly:z.object({...common,action:z.literal('record_assembly'),base_manifest_id:id.nullable(),spec,items:z.array(item).min(1).max(160),provenance:description}).strict(),
 bind_final:z.object({...common,action:z.literal('bind_final'),version_id:id,manifest_id:id,manifest_hash:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),
 private_release:z.object({...common,action:z.literal('private_release'),final_binding:binding}).strict(),
 revoke_release:z.object({...common,action:z.literal('revoke_release'),release_id:id,reason:description}).strict(),
 // request 22 (the owner, 2026-10-24: the producer does everything but review and approve). The producing session's link binds the final it placed to
 // the assembly it sent with it, as his Confirm did. It is no decision: his ticks and Approve still decide the final.
 relay_bind:z.object({...common,action:z.literal('relay_bind'),version_id:id}).strict()
};
// An assembly saved as the current one, from delivery settings and items already checked by their schema. Each item names a clip, the music or the end card
// at an exact version, and fits its source and the export.
function assemble(line:Line,cuts:NonNullable<Line['final_cuts']>,mode:Mode,actor:string,now:string,b:{spec:z.infer<typeof spec>;items:z.infer<typeof item>[];provenance:string}):Promise<AssemblyManifest>{
 return (async()=>{
  if(cuts.manifests.length>=150)throw new RuleError(422,'Export assembly history before extending capacity');
  if(!line.shots.length)throw new RuleError(422,'Save the exact shot plan first');
  if(b.spec.width%2||b.spec.height%2)throw new RuleError(422,'Use even export dimensions');
  if(b.spec.container==='video/mp4'?(b.spec.video_codec!=='h264'||b.spec.audio_codec!=='aac'):(b.spec.video_codec!=='vp9'||b.spec.audio_codec!=='opus'))throw new RuleError(422,'Choose matching container, picture and audio codecs');
  const items=b.items.map(i=>{
   const n=nodeFor(line,i.node_id);if(!['clip','music','endcard'].includes(n.role))throw new RuleError(422,'Assemblies use native clips, music and end-card versions only');
   const v=i.version_id?versionFor(line,i.version_id):null;if(v&&v.node_id!==i.node_id)throw new RuleError(422,'The selected version belongs to another production step');
   if(i.placeholder?!!v:!v)throw new RuleError(422,'A placeholder has no version; each finished item needs its exact version');
   // A clip approved as a 480p draft is a proof of the shot. Only its 1080p final goes into a cut, and a tier never changes once a version is placed.
   if(v&&tierOf(line,v.id)==='draft')throw new RuleError(422,'A 480p draft cannot go into an assembly');
   if(n.role==='endcard'&&(i.trim_in_ms!==0||i.gain_milli_db!==0))throw new RuleError(422,'A still end card has no source trim or audio gain');
   if(n.role==='music'&&i.transition_ms!==0)throw new RuleError(422,'Music uses its declared trim and gain, not a picture transition');
   if(i.start_ms+i.duration_ms>b.spec.duration_ms||i.transition_ms>i.duration_ms||(v?.duration_ms!==null&&v&&i.trim_in_ms+i.duration_ms>v.duration_ms!))throw new RuleError(422,'An item exceeds its source or export duration');
   return {...i,hash:v?.hash||null,role:n.role as 'clip'|'music'|'endcard'};
  });
  const content={project_id:line.project_id,mode,plan_version:line.plan_version,spec:b.spec,items,provenance:b.provenance};
  const manifest:AssemblyManifest={...content,id:crypto.randomUUID(),hash:await requestHash(content),delivery_hash:await requestHash(b.spec),created_at:now,created_by:actor};cuts.manifests.push(manifest);cuts.current_manifest=manifest.id;
  return manifest;
 })();
}
// This exact export, bound to the current assembly. A version is bound once only.
function bindExport(line:Line,cuts:NonNullable<Line['final_cuts']>,available:Availability,versionId:string,manifestId:string,manifestHash:string,mode:Mode,actor:string,now:string){
 const v=versionFor(line,versionId),m=cuts.manifests.find(m=>m.id===manifestId);
 if(v.node_id!=='final'||line.current.final!==v.id)throw new RuleError(409,'Bind the current final export version');
 if(!m||m.mode!==mode||m.project_id!==line.project_id)throw new RuleError(404,'Assembly not found in this project and workspace');
 if(cuts.current_manifest!==m.id||m.hash!==manifestHash)throw new RuleError(409,'Assembly changed. Reload before binding this export');
 if(cuts.candidates.some(c=>c.version_id===v.id))throw new RuleError(409,'This export is already bound. Changed assembly settings require a new export version and full review');
 if(!available[v.asset_id])throw new RuleError(422,'Upload and verify the entire export first');
 if(v.duration_ms!==m.spec.duration_ms||v.mime!==m.spec.container)throw new RuleError(422,'Export duration or container does not match the assembly');
 const candidate={id:crypto.randomUUID(),version_id:v.id,export_hash:v.hash,manifest_id:m.id,manifest_hash:m.hash,delivery_hash:m.delivery_hash,created_at:now,created_by:actor};cuts.candidates.push(candidate);
 return candidate;
}
export function checkFinalReview(line:Line,versionId:string,provided:unknown){
 const result=binding.safeParse(provided);if(!result.success||!sameFinalBinding(result.data,finalBinding(line,versionId)))throw new RuleError(409,'Final assembly changed. Reload its exact candidate before reviewing.');
 return result.data;
}
export async function prepareFinalCut(raw:Record<string,unknown>,line:Line,available:Availability,mode:Mode,actor:string,now:string){
 const schema=schemas[raw.action as keyof typeof schemas];if(!schema)throw new RuleError(400,'Unknown final-cut action');const parsed=schema.safeParse(raw);if(!parsed.success)throw new RuleError(400,parsed.error.issues.map(x=>x.path.join('.')+': '+x.message).join('; '));const b=parsed.data;
 const cuts=line.final_cuts??={manifests:[],current_manifest:null,candidates:[],releases:[],revocations:[]};
 if(b.action==='record_assembly'){
  if(b.base_manifest_id!==cuts.current_manifest)throw new RuleError(409,'The assembly changed while this draft was open. Load the current assembly before saving.');
  const manifest=await assemble(line,cuts,mode,actor,now,b);
  return {details:{manifest},result:{manifest_id:manifest.id,manifest_hash:manifest.hash}};
 }
 if(b.action==='bind_final'){
  const candidate=bindExport(line,cuts,available,b.version_id,b.manifest_id,b.manifest_hash,mode,actor,now);
  return {details:{candidate},result:{candidate_id:candidate.id}};
 }
 if(b.action==='relay_bind'){
  // The assembly sent with this exact export is saved as the current one, unless it already is the saved one, and the export is bound to it, in one save.
  const v=versionFor(line,b.version_id);if(v.node_id!=='final'||line.current.final!==v.id)throw new RuleError(409,'Bind the current final export version');
  const sent=(line.candidates?.[v.id] as {assembly?:ProposedAssembly}|undefined)?.assembly;if(!sent)throw new RuleError(422,'This final was offered with no assembly to bind');
  if(cuts.candidates.some(c=>c.version_id===v.id))throw new RuleError(409,'This export is already bound. Changed assembly settings require a new export version and full review');
  const current=cuts.manifests.find(m=>m.id===cuts.current_manifest)||null;
  const manifest=current&&sameAssembly(current,sent)?current:await assemble(line,cuts,mode,actor,now,{spec:sent.spec,items:sent.items.map(i=>({...i,placeholder:false})),provenance:sent.provenance});
  const candidate=bindExport(line,cuts,available,v.id,manifest.id,manifest.hash,mode,actor,now);
  return {details:{...(manifest===current?{}:{manifest}),candidate,bound_by:'the producing session, as the file was placed'},result:{candidate_id:candidate.id}};
 }
 if(b.action==='revoke_release'){
  const r=cuts.releases.find(r=>r.id===b.release_id);if(!r)throw new RuleError(404,'Private release not found in this project and workspace');
  if(cuts.revocations.some(x=>x.release_id===r.id))throw new RuleError(409,'This receipt was already revoked');
  const revocation={id:crypto.randomUUID(),release_id:r.id,reason:b.reason,created_at:now,created_by:actor,blocked_decision_ids:[...r.decision_ids]};cuts.revocations.push(revocation);return {details:{revocation},result:{release_id:r.id,revoked:true}};
 }
 const v=versionFor(line,line.current.final),exact=checkFinalReview(line,v.id,b.final_binding),c=cuts.candidates.find(c=>c.id===exact.candidate_id)!;
 const status=statusFor(line,'final',available),reasons=finalCutReasons(line,v,available);if(status.state!=='approved'||reasons.length)throw new RuleError(422,[...status.reasons,...reasons,'Complete every exact final-review criterion before private release'].join('. '));
 const decisionIds=finalDecisionIds(line,v.id);
 const heldReviews=heldFinalReviews(line,c.id);
 if(decisionIds.some(id=>heldReviews.has(id)))throw new RuleError(422,'This release was revoked. Record fresh full-picture, full-sound and delivery reviews before a new private release.');
 const prior=cuts.releases.find(r=>r.candidate_id===c.id&&JSON.stringify(r.decision_ids)===JSON.stringify(decisionIds));
 if(prior){const blocked=releaseReasons(line,prior,status);if(blocked.length)throw new RuleError(422,blocked.join('. '));return {details:{existing_release_id:prior.id},result:{release_id:prior.id,release_duplicate:true}};}
 // The receipt names every step that was marked as not reviewed here when the final was approved. A mark is never listed as an approval.
 const notReviewed:NotReviewed[]=finalSkips(line).map(s=>({skip_id:s.id,node_id:s.node_id,title:nodeFor(line,s.node_id).title,reason:s.reason,marked_by:s.created_by,marked_at:s.created_at}));
 const release:PrivateRelease={id:crypto.randomUUID(),candidate_id:c.id,export_version_id:v.id,export_hash:v.hash,manifest_hash:c.manifest_hash,delivery_hash:c.delivery_hash,decision_ids:decisionIds,created_at:now,created_by:actor,purpose:'private_internal_review',...(notReviewed.length?{not_reviewed_here:notReviewed}:{})};cuts.releases.push(release);return {details:{release},result:{release_id:release.id}};
}
export function privateReleasePackage(line:Line,id:string,available:Availability,mode:Mode){
 const release=line.final_cuts?.releases.find(r=>r.id===id);if(!release)throw new RuleError(404,'Private release not found in this project and workspace');
 const reasons=releaseReasons(line,release,statusFor(line,'final',available));if(reasons.length)throw new RuleError(422,reasons.join('. '));
 const candidate=line.final_cuts!.candidates.find(c=>c.id===release.candidate_id)!,manifest=line.final_cuts!.manifests.find(m=>m.id===candidate.manifest_id)!;
 if(manifest.mode!==mode||manifest.project_id!==line.project_id)throw new RuleError(404,'Private release not found in this workspace');
 // A marked step that has since been approved here is said to be so; its mark is still in place and stays on the record until withdrawn.
 const unreviewed=release.not_reviewed_here||[],approvedSince=(x:NotReviewed)=>nodes(line).some(n=>n.id===x.node_id)&&statusFor(line,x.node_id,available).state==='approved';
 return {purpose:'Private internal review only; no client delivery or publication authorization',provenance_limit:'The declared assembly identifies inputs and settings. It does not prove that externally supplied bytes were rendered from them. Full human playback remains required.',...(unreviewed.length?{review_limit:notReviewedWords(unreviewed,approvedSince)+' The owner marked '+(unreviewed.length===1?'this step':'these steps')+' so that review could begin at a later step. A mark is not an approval and records no decision.'}:{}),release,candidate,manifest,decisions:line.decisions.filter(d=>release.decision_ids.includes(d.id))};
}
