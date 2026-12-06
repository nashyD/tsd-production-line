import {statusFor,nodes,type Line,type Availability} from './model';
import {producerReviewRefusals,type ProducerReview} from './producer-review';
export function reviewNotificationTarget(line:Line,versionId:string,available:Availability){
 const version=line.versions.find(v=>v.id===versionId),record=version?line.candidates?.[version.id]:undefined;
 if(!version||line.current[version.node_id]!==version.id||!available[version.asset_id]||record?.withdrawn_at||record?.via==='relay'&&record.beside||!record?.producer_review)return null;
 const node=nodes(line).find(n=>n.id===version.node_id);
 if(!node||statusFor(line,node.id,available).state!=='review'||producerReviewRefusals(record.producer_review,{sha256:version.hash,step:node.id}).length)return null;
 return {version,node};
}

export const reviewNotificationBody=(review:ProducerReview|undefined)=>review?.framing_exception?'A disclosed framing exception is ready for your decision in your private Production Line.':review?.operation==='deterministic_edit'?'A producer-checked local edit, with no new generation, is ready in your private Production Line.':review?.operation==='composite'?'A producer-checked composite of generated parts, with nothing new generated at this step, is ready in your private Production Line.':review?.operation==='deterministic_adjustment'?'A whole-frame light and colour adjustment, with no new generation, is ready in your private Production Line.':review?.operation==='frame_from_clip'?'A still lifted unchanged from a frame of a clip you approved, with no new generation, is ready in your private Production Line.':review?.operation==='endcard_from_frame'?'A paid end card generated from a frame of a clip you approved is ready in your private Production Line.':'A producer-checked asset is ready in your private Production Line.';
