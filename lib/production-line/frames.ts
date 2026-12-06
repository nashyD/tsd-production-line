import {nodes,nodeFor,statusFor,dependencies,framesOn,oneAnimatic,LINE_LIMITS,RuleError,type Line,type Version,type Decision,type Availability} from './model';
import type {SourceEvidence} from './evidence';
import type {OwnerUpload} from './candidates';
// FRAMES: moving a commercial to Frames, worked out on the line as it stands. PURE: it reads the line and returns what one save
// changes. The Site writes the asset rows, which point at objects the commercial already stores, so nothing is uploaded again.
//
// Each shot's 3D frame comes from a render this commercial already stores, by its label. pl-guides labels a people-free generation guide
// '<shot id, lowercased>-guide' and a display-only render, which may show licensed scanned people, '<shot id, lowercased>-frame'. A shot's 3D frame is its
// newest stored -frame, else its newest -guide, else the guide its current still was checked against. A shot with none keeps an empty 3D frame step.
// Where the frame brought in is the very guide his approved still of that shot was checked against, it comes in approved, marked as carried over from that
// still. Every other frame waits on him. Stills, clips, the draft cut and the full cut are untouched, and no decision of his is changed.
export const EXTERNAL_PARTS=/^([a-z0-9][a-z0-9-]{0,118}):([^:]+):([a-f0-9]{8})$/;
// A shot's name in a render label, as pl-guides writes it.
export const renderSlug=(shotId:string)=>String(shotId).toLowerCase().replace(/[^a-z0-9._-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80);
const IMAGE=/^image\/(png|jpeg|webp)$/;
// Which shot a stored render is for and which kind it is, read from its external id. Null for anything else: another commercial, another label, bytes that
// disagree with the id, or a file that is not an image.
export function renderOf(projectId:string,record:Pick<SourceEvidence,'kind'|'external_id'|'hash'|'mime'>):{slug:string;kind:'frame'|'guide'}|null{
 if(record.kind!=='structural_guide'||!IMAGE.test(record.mime)||typeof record.external_id!=='string')return null;
 const parts=EXTERNAL_PARTS.exec(record.external_id);if(!parts||parts[1]!==renderSlug(projectId)&&parts[1]!==projectId||!record.hash.startsWith(parts[3]))return null;
 const label=parts[2],kind=label.endsWith('-frame')?'frame':label.endsWith('-guide')?'guide':null;
 return kind?{slug:label.slice(0,-('-'+kind).length),kind}:null;
}
// A display-only render is never a still's generation guide.
export const displayOnly=(projectId:string,record:Pick<SourceEvidence,'kind'|'external_id'|'hash'|'mime'>)=>renderOf(projectId,record)?.kind==='frame';
// The renders a shot has, newest first within each kind. Superseded records and records whose bytes cannot be read now are passed over.
export function rendersFor(line:Line,shotId:string,readable:(sourceId:string)=>boolean):{frame:SourceEvidence|null;guide:SourceEvidence|null}{
 const records=line.evidence?.records||[],superseded=new Set(records.map(r=>r.supersedes).filter((x):x is string=>!!x)),slug=renderSlug(shotId);
 const newest=(kind:'frame'|'guide')=>records.filter(r=>!superseded.has(r.id)&&readable(r.id)&&renderOf(line.project_id,r)?.slug===slug&&renderOf(line.project_id,r)?.kind===kind)
  .sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).at(0)||null;
 return {frame:newest('frame'),guide:newest('guide')};
}
// What his still of a shot was checked against: the guide its current version's self-check bound, when the still has one.
export function checkedGuide(line:Line,shotId:string):{still_version_id:string;source_id:string;sha256:string}|null{
 const still=line.versions.find(v=>v.id===line.current[shotId+':reference']&&v.node_id===shotId+':reference');if(!still)return null;
 const review=(line.candidates?.[still.id] as {producer_review?:{guide?:{source_id?:unknown;sha256?:unknown}}}|undefined)?.producer_review?.guide;
 return review&&typeof review.source_id==='string'&&typeof review.sha256==='string'?{still_version_id:still.id,source_id:review.source_id,sha256:review.sha256}:null;
}
export type FrameMove={shot_id:string;step:string;from:SourceEvidence|null;came_from:'frame'|'guide'|'checked'|null;carried_from:string|null};
// What the move brings in, shot by shot, in edit order.
export function framesMovePlan(line:Line,available:Availability,readable:(sourceId:string)=>boolean):FrameMove[]{
 const records=line.evidence?.records||[],stills=Object.fromEntries(line.shots.map(s=>{try{return [s.id,statusFor(line,s.id+':reference',available).state];}catch{return [s.id,'unknown'];}}));
 return line.shots.map(shot=>{
  const renders=rendersFor(line,shot.id,readable),checked=checkedGuide(line,shot.id);
  const bound=checked?records.find(r=>r.id===checked.source_id&&r.hash===checked.sha256&&r.kind==='structural_guide'&&IMAGE.test(r.mime)&&readable(r.id))||null:null;
  const from=renders.frame||renders.guide||bound,came_from=renders.frame?'frame' as const:renders.guide?'guide' as const:bound?'checked' as const:null;
  const carried=!!from&&!!checked&&stills[shot.id]==='approved'&&from.id===checked.source_id&&from.hash===checked.sha256;
  return {shot_id:shot.id,step:shot.id+':frame',from,came_from,carried_from:carried?checked!.still_version_id:null};
 });
}
export type FramesMoved={moves:FrameMove[];placed:{version:Version;source_id:string}[];carried:Decision[]};
// The move itself, applied to the line in the same save. Refused while the commercial is already on Frames, and when the record has no room for the frames.
// Each placed frame gets a version number of its own at its new step, inputs as that step stands, and the plain record of his own placement.
export function moveToFrames(line:Line,available:Availability,readable:(sourceId:string)=>boolean,actor:string,now:string,eventId:string,newId:()=>string):FramesMoved{
 if(framesOn(line))throw new RuleError(409,'This commercial is already on Frames.');
 if(oneAnimatic(line))throw new RuleError(409,'This commercial reviews its scene and voice on its Animatic, so it stays off Frames.');
 if(!line.shots.length)throw new RuleError(422,'Save the shot list first.');
 const moves=framesMovePlan(line,available,readable),going=moves.filter(m=>m.from);
 if(line.versions.length+going.length>LINE_LIMITS.versions)throw new RuleError(422,'Archive review history with the producer before moving to Frames: the record has room for '+Math.max(0,LINE_LIMITS.versions-line.versions.length)+' more versions and the 3D frames need '+going.length+'.');
 line.frames={moved_at:now,moved_by:actor};
 const placed:FramesMoved['placed']=[],carried:Decision[]=[];
 for(const move of going){
  const node=nodeFor(line,move.step),record=move.from!,id=newId();
  const version:Version={id,node_id:node.id,number:line.versions.filter(v=>v.node_id===node.id).length+1,asset_id:newId(),name:record.name,hash:record.hash,size:record.size,mime:record.mime,duration_ms:null,input_versions:dependencies(line,node),created_at:now,created_by:actor};
  const beside:OwnerUpload={via:'owner',tier:null,withdrawn_at:null,placed_from:{source_id:record.id,sha256:record.hash}};
  line.versions.push(version);line.current[node.id]=id;(line.candidates??={})[id]=beside;placed.push({version,source_id:record.id});
 }
 // The carried approvals are written once every frame stands, each only where the frame step reads open for a decision: the script approved or marked.
 const bytes=Object.fromEntries(placed.map(p=>[p.version.asset_id,true])),now_available={...available,...bytes};
 for(const [i,move] of going.entries()){
  if(!move.carried_from)continue;const version=placed[i].version,node=nodeFor(line,move.step);
  if(statusFor(line,node.id,now_available).reasons.length)continue;
  const decision:Decision={id:eventId+'.f'+(i+1),version_id:version.id,hash:version.hash,decision:'approved',scopes:[...node.scopes],note:'',actor,created_at:now,watched_entire:false,heard_audio:false,input_versions:{...version.input_versions},carried:{still_version_id:move.carried_from}};
  line.decisions.push(decision);carried.push(decision);
 }
 return {moves,placed,carried};
}
// How the strip reads one shot: its frame and its still, as the page shows them side by side. Wide and portrait of one moment share a row when their ids
// differ only by a trailing -wide / -portrait (or -w / -p, -16x9 / -9x16).
const ASPECT=/^(.*?)[-_](wide|portrait|w|p|16x9|9x16)$/i;
export function aspectOf(shotId:string):{moment:string;aspect:'W'|'P'}|null{const m=ASPECT.exec(shotId);if(!m||!m[1])return null;const a=m[2].toLowerCase();return {moment:m[1],aspect:a==='wide'||a==='w'||a==='16x9'?'W':'P'};}
export type FrameRow={key:string;title:string;shots:{shot_id:string;title:string;aspect:'W'|'P'|null}[]};
// The rows of the strip in edit order: one row per moment, holding its wide and its portrait shot when the list has both next to each other or apart.
export function frameRows(shots:readonly {id:string;title:string}[]):FrameRow[]{
 const rows:FrameRow[]=[],at=new Map<string,FrameRow>();
 for(const shot of shots){
  const a=aspectOf(shot.id),key=a?a.moment.toLowerCase():'#'+shot.id,row=a?at.get(key):undefined;
  if(row&&!row.shots.some(s=>s.aspect===a!.aspect)){row.shots.push({shot_id:shot.id,title:shot.title,aspect:a!.aspect});continue;}
  const fresh:FrameRow={key:a&&!row?key:'#'+shot.id,title:shot.title.replace(/\s*[·(-]?\s*(wide|portrait|16x9|9x16)\)?\s*$/i,'')||shot.title,shots:[{shot_id:shot.id,title:shot.title,aspect:a?a.aspect:null}]};
  rows.push(fresh);if(a&&!row)at.set(key,fresh);
 }
 return rows;
}
// The counts the stage shows: how many 3D frames and stills stand approved, of how many shots.
export function framesCounts(line:Line,available:Availability):{shots:number;frames_approved:number;stills_approved:number;frames_waiting:number}{
 const all=nodes(line),state=(id:string)=>{try{return statusFor(line,id,available).state;}catch{return 'unknown';}};
 const frames=all.filter(n=>n.role==='frame'),stills=all.filter(n=>n.role==='reference');
 return {shots:line.shots.length,frames_approved:frames.filter(n=>state(n.id)==='approved').length,stills_approved:stills.filter(n=>state(n.id)==='approved').length,frames_waiting:frames.filter(n=>state(n.id)==='review').length};
}
