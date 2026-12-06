import type {Availability,Line,Skip,Version} from './model';

export type DeliverySpec={label:string;width:number;height:number;fps:24|25|30|60;container:'video/mp4'|'video/webm';video_codec:'h264'|'vp9';audio_codec:'aac'|'opus';sample_rate_hz:44100|48000;channels:1|2;loudness_milli_lufs:number;peak_milli_dbfs:number;duration_ms:number};
export type AssemblyItem={node_id:string;version_id:string|null;hash:string|null;role:'clip'|'music'|'endcard';start_ms:number;trim_in_ms:number;duration_ms:number;transition_ms:number;gain_milli_db:number;placeholder:boolean};
export type AssemblyManifest={id:string;hash:string;delivery_hash:string;project_id:string;mode:'pilot'|'validation';plan_version:number;spec:DeliverySpec;items:AssemblyItem[];provenance:string;created_at:string;created_by:string};
// skip_ids names every active mark on a step that feeds the final cut. It is absent when there is none.
export type FinalBinding={candidate_id:string;manifest_hash:string;delivery_hash:string;skip_ids?:string[]};
export type NotReviewed={skip_id:string;node_id:string;title:string;reason:string;marked_by:string;marked_at:string};
export type FinalCandidate={id:string;version_id:string;export_hash:string;manifest_id:string;manifest_hash:string;delivery_hash:string;created_at:string;created_by:string};
export type PrivateRelease={id:string;candidate_id:string;export_version_id:string;export_hash:string;manifest_hash:string;delivery_hash:string;decision_ids:string[];created_at:string;created_by:string;purpose:'private_internal_review';not_reviewed_here?:NotReviewed[]};
export type ReleaseRevocation={id:string;release_id:string;reason:string;created_at:string;created_by:string;blocked_decision_ids?:string[]};
export type FinalCuts={manifests:AssemblyManifest[];current_manifest:string|null;candidates:FinalCandidate[];releases:PrivateRelease[];revocations:ReleaseRevocation[]};
// Active marks on the steps that feed the final cut, in plan order. Only Script, Scene, Voice and Animatic can carry one,
// and each of them sits upstream of the final whenever it is in the plan. A mark never stands in for a clip, music or end card.
export function finalSkips(line:Line):Skip[]{
 // On one Animatic the Scene and the Voice have left the plan, so a mark left on either from before stands for nothing.
 const one=!!line.one_animatic&&typeof line.one_animatic==='object'&&!line.frames;
 return ['script','scene','voice','animatic'].filter(id=>(id!=='voice'||line.speech_required)&&!(one&&(id==='scene'||id==='voice'))).flatMap(id=>line.skips?.find(s=>s.node_id===id&&!s.withdrawn_at)||[]);
}
// A final review is bound to its export, its assembly, its delivery settings and the marks it was made under.
// Withdrawing one of those marks, or adding one, changes the binding, so an approval made under it no longer counts.
export function finalBinding(line:Line,versionId:string):FinalBinding|null{
 const c=line.final_cuts?.candidates.find(c=>c.version_id===versionId);if(!c)return null;const skip_ids=finalSkips(line).map(s=>s.id).sort();
 return {candidate_id:c.id,manifest_hash:c.manifest_hash,delivery_hash:c.delivery_hash,...(skip_ids.length?{skip_ids}:{})};
}
// The same export, assembly and delivery settings, whatever marks were in place. For each criterion the latest decision on this exact export stands:
// an approval counts only under the exact marks it was made with, and a request for changes counts whatever marks were in place then or since, so adding or withdrawing a mark never sets it aside.
export function sameFinalExport(a:FinalBinding|null|undefined,b:FinalBinding|null|undefined){return !!a&&!!b&&a.candidate_id===b.candidate_id&&a.manifest_hash===b.manifest_hash&&a.delivery_hash===b.delivery_hash;}
export function sameFinalBinding(a:FinalBinding|null|undefined,b:FinalBinding|null|undefined){return sameFinalExport(a,b)&&JSON.stringify(a!.skip_ids||[])===JSON.stringify(b!.skip_ids||[]);}
// The words for the steps a release names as not reviewed here. A step approved here since it was marked, with that mark still in place, is named apart.
export function notReviewedWords<T extends {title:string}>(items:T[],approvedSince:(item:T)=>boolean){
 const since=items.filter(approvedSince),still=items.filter(x=>!since.includes(x)),names=(list:T[])=>list.map(x=>x.title).join(', ');
 return [still.length?'Not reviewed here: '+names(still)+'.':'',since.length?'Marked as not reviewed here, then approved here with the mark still in place: '+names(since)+'.':''].filter(Boolean).join(' ');
}
/** A declared edit list is evidence of identity, not proof of what rendered the file. */
export function manifestReasons(line:Line,m:AssemblyManifest,available:Availability):string[]{
 const reasons:string[]=[];
 if(m.project_id!==line.project_id)reasons.push('Assembly belongs to another project');
 if(m.plan_version!==line.plan_version)reasons.push('The shot plan changed after this assembly');
 const required=[...line.shots.map(s=>s.id+':clip'),'music','endcard'];
 for(const id of required)if(!m.items.some(i=>i.node_id===id&&!i.placeholder&&i.version_id))reasons.push('Assembly is missing '+(line.shots.find(s=>s.id+':clip'===id)?.title||id));
 if(!line.shots.length)reasons.push('Add the exact shot list before assembling');
 for(const [index,item] of m.items.entries()){
  const label='Assembly item '+(index+1);
  if(item.placeholder||!item.version_id){reasons.push(label+' is a placeholder');continue;}
  const v=line.versions.find(v=>v.id===item.version_id);
  if(!v||v.node_id!==item.node_id||v.hash!==item.hash){reasons.push(label+' no longer matches its exact input');continue;}
  if(line.current[item.node_id]!==v.id)reasons.push(label+' uses a superseded input');
  if(!available[v.asset_id])reasons.push(label+' needs verified original bytes');
  if(!required.includes(item.node_id))reasons.push(label+' is no longer in the shot plan');
  if(item.start_ms+item.duration_ms>m.spec.duration_ms)reasons.push(label+' extends beyond the export');
  if(v.duration_ms!==null&&item.trim_in_ms+item.duration_ms>v.duration_ms)reasons.push(label+' extends beyond its source duration');
 }
 const picture=m.items.filter(i=>i.role!=='music');
 let end=0;
 for(const [i,item] of picture.entries()){
  if(item.start_ms!==end-item.transition_ms||item.transition_ms>Math.min(item.duration_ms,i?picture[i-1].duration_ms:0))reasons.push('Picture timeline has an unexplained gap, overlap or transition at item '+(i+1));
  end=item.start_ms+item.duration_ms;
 }
 if(end!==m.spec.duration_ms)reasons.push('Picture timeline must cover the entire export');
 if(picture.at(-1)?.role!=='endcard')reasons.push('The last picture item must be the approved end card');
 return [...new Set(reasons)];
}
// What holds a final whose export is not bound yet. The review bar offers the bind itself when the export came with its assembly.
export const BIND_REASON='Bind this export to its exact assembly and delivery settings before final approval';
export function finalCutReasons(line:Line,v:Version,available:Availability):string[]{
 const c=line.final_cuts?.candidates.find(c=>c.version_id===v.id),m=line.final_cuts?.manifests.find(m=>m.id===c?.manifest_id);
 if(!c||!m)return [BIND_REASON];
 const reasons=manifestReasons(line,m,available);
 if(line.final_cuts?.current_manifest!==m.id)reasons.push('Assembly or delivery settings changed; upload a new export version and review it');
 if(c.export_hash!==v.hash||c.manifest_hash!==m.hash||c.delivery_hash!==m.delivery_hash)reasons.push('Final candidate identity no longer matches');
 if(v.duration_ms!==m.spec.duration_ms||v.mime!==m.spec.container)reasons.push('Export duration or container does not match the assembly');
 return reasons;
}
export function finalDecisionIds(line:Line,versionId:string):string[]{
 const binding=finalBinding(line,versionId),latest=new Map<string,typeof line.decisions[number]>();
 // A relayed decision counts only as a request for changes, and one he undid is passed over, as everywhere else. None is ever written on a full cut. This file
 // takes only types from the model, so the test of setAside there is spelled out here.
 for(const d of line.decisions.filter(d=>d.version_id===versionId&&d.hash===line.versions.find(v=>v.id===versionId)?.hash&&!(!!d.relayed&&(d.decision!=='changes_requested'||(typeof d.undone_at==='string'&&d.undone_at.length>0)))&&sameFinalExport(d.final_binding,binding)))for(const s of d.scopes)latest.set(s,d);
 return [...new Set(['full_picture','full_sound','delivery_spec'].map(s=>latest.get(s)).filter(d=>d?.decision==='approved'&&d.watched_entire===true&&d.heard_audio===true&&sameFinalBinding(d.final_binding,binding)).map(d=>d!.id))].sort();
}
/** Revocation withdraws the named receipt's authority, never unrelated later reviews. */
export function heldFinalReviews(line:Line,candidateId:string):Set<string>{
 const cuts=line.final_cuts,receipts=cuts?.releases.filter(r=>r.candidate_id===candidateId)||[];
 return new Set((cuts?.revocations||[]).filter(r=>receipts.some(x=>x.id===r.release_id)).flatMap(r=>r.blocked_decision_ids||receipts.find(x=>x.id===r.release_id)?.decision_ids||[]));
}
export function releaseReasons(line:Line,r:PrivateRelease,finalStatus:{state:string;reasons:string[]}):string[]{
 const c=line.final_cuts?.candidates.find(c=>c.id===r.candidate_id),reasons:string[]=[];
 if(!c||line.current.final!==c.version_id||c.export_hash!==r.export_hash||c.manifest_hash!==r.manifest_hash||c.delivery_hash!==r.delivery_hash)reasons.push('This receipt does not cover the current final export');
 if(line.final_cuts?.revocations.some(x=>x.release_id===r.id))reasons.push('This private release was revoked');
 if(r.decision_ids.some(id=>heldFinalReviews(line,r.candidate_id).has(id)))reasons.push('A review used by this receipt was withdrawn. Complete fresh final reviews before release');
 if(finalStatus.state!=='approved')reasons.push(...(finalStatus.reasons.length?finalStatus.reasons:['Complete all current final-review criteria']));
 if(JSON.stringify(finalDecisionIds(line,r.export_version_id))!==JSON.stringify(r.decision_ids))reasons.push('Final review receipts changed after release');
 if(JSON.stringify((r.not_reviewed_here||[]).map(x=>x.skip_id).sort())!==JSON.stringify(finalSkips(line).map(s=>s.id).sort()))reasons.push('The steps marked as not reviewed here changed after this release');
 return [...new Set(reasons)];
}
