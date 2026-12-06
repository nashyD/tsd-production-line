// SIDE BY SIDE. Two stills compared in place: by default a shot's current still beside the shot before it in edit order, with every pair
// of neighbours one tap away (1→2, 2→3...), and either side set to any shot or to any earlier version of a step. Everything here reads the snapshot the review
// page already holds. Nothing records, decides or changes anything; a request for changes made from the compare view is sent by the page as any other.
type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const obj=(v:unknown):Obj=>isObj(v)?v:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown):string=>typeof v==='string'?v:'';

// One version of a shot's still. beside: it stands beside the step as a take held back or an option, and was never the version at the step.
export type CompareVersion={version_id:string;number:number;hash:string;url:string;mime:string;current:boolean;beside:'held_back'|'alternate'|null};
// One shot in edit order, with its still step, how that step stands, and every version of its still that can be shown, oldest first.
export type CompareShot={shot_id:string;number:number;title:string;step_id:string;state:string;current:CompareVersion|null;versions:CompareVersion[]};
// One side of the view: a version of one shot's still.
export type Side={step_id:string;version_id:string};

// The stills of a commercial in edit order, the order of his shot list. A version is shown only while its bytes are stored and it is an image.
// On a commercial moved to Frames the same view compares 3D frames with 3D frames (role 'frame').
export function compareShots(snapshot:unknown,role:'reference'|'frame'='reference'):CompareShot[]{
 const s=obj(snapshot),line=obj(s.line),current=obj(line.current),candidates=obj(line.candidates);
 const urls=new Map(arr(s.assets).map(obj).filter(a=>a.available===true&&str(a.id)&&str(a.playback_url)).map(a=>[str(a.id),str(a.playback_url)]));
 const states=new Map(arr(s.steps).map(obj).map(step=>[str(step.id),str(step.state)]));
 const shots=arr(line.shots).map(obj).filter(shot=>str(shot.id));
 return shots.map((shot,i):CompareShot=>{
  const stepId=str(shot.id)+':'+role;
  const versions=arr(line.versions).map(obj).filter(v=>v.node_id===stepId&&str(v.id)&&str(v.mime).startsWith('image/')&&urls.has(str(v.asset_id))&&typeof v.number==='number')
   .sort((a,b)=>(a.number as number)-(b.number as number))
   .map((v):CompareVersion=>{const beside=obj(candidates[str(v.id)]).beside;return {version_id:str(v.id),number:v.number as number,hash:str(v.hash),url:urls.get(str(v.asset_id)) as string,mime:str(v.mime),current:current[stepId]===v.id,beside:beside==='held_back'||beside==='alternate'?beside:null};});
  return {shot_id:str(shot.id),number:i+1,title:str(shot.title)||str(shot.id),step_id:stepId,state:states.get(stepId)||'locked',current:versions.find(v=>v.current)||null,versions};
 });
}
// The pairs of neighbours he steps through: each shot that has a still beside the next shot that has one. A shot with no still yet is passed over.
export function comparePairs(shots:CompareShot[]):[Side,Side][]{
 const lit=shots.filter(shot=>shot.current);
 return lit.slice(1).map((shot,i):[Side,Side]=>[{step_id:lit[i].step_id,version_id:lit[i].current!.version_id},{step_id:shot.step_id,version_id:shot.current!.version_id}]);
}
// Where the view opens from a still's own page: that still beside the shot before it, or beside the shot after it when it is the first. With no neighbour
// that has a still, its own current version beside the one before it, or the view does not open.
export function openingPair(shots:CompareShot[],stepId:string,versionId?:string):[Side,Side]|null{
 const pairs=comparePairs(shots),at=shots.find(shot=>shot.step_id===stepId);if(!at)return null;
 const own:Side|null=versionId&&at.versions.some(v=>v.version_id===versionId)?{step_id:stepId,version_id:versionId}:at.current?{step_id:stepId,version_id:at.current.version_id}:null;if(!own)return null;
 const before=pairs.find(pair=>pair[1].step_id===stepId),after=pairs.find(pair=>pair[0].step_id===stepId);
 if(before)return [before[0],own];if(after)return [own,after[1]];
 const earlier=at.versions.filter(v=>v.version_id!==own.version_id&&!v.beside).at(-1);return earlier?[{step_id:stepId,version_id:earlier.version_id},own]:null;
}
// The index of a pair among the pairs of neighbours, when the two sides are exactly that pair's current stills; -1 when he has set a side to something else.
export const pairIndex=(pairs:[Side,Side][],left:Side,right:Side)=>pairs.findIndex(([a,b])=>a.step_id===left.step_id&&a.version_id===left.version_id&&b.step_id===right.step_id&&b.version_id===right.version_id);
// The pair to step to from where he is, going back or on. From a pair he set by hand, the neighbours around the right side's shot.
export function stepPair(shots:CompareShot[],left:Side,right:Side,by:-1|1):[Side,Side]|null{
 const pairs=comparePairs(shots);if(!pairs.length)return null;const at=pairIndex(pairs,left,right);
 if(at>=0){const next=at+by;return next>=0&&next<pairs.length?pairs[next]:null;}
 const near=pairs.findIndex(([,b])=>b.step_id===right.step_id);const base=near>=0?near:0;return pairs[Math.min(pairs.length-1,Math.max(0,by>0?base:base-1))]||null;
}
export const versionOf=(shots:CompareShot[],side:Side)=>{const shot=shots.find(s=>s.step_id===side.step_id);const version=shot?.versions.find(v=>v.version_id===side.version_id);return shot&&version?{shot,version}:null;};
// A side in his words: "Shot 3 · Kitchen v4", with "current" or what stands beside the step where that is so.
export function sideWords(shots:CompareShot[],side:Side):string{
 const found=versionOf(shots,side);if(!found)return 'Nothing chosen';const {shot,version}=found;
 return 'Shot '+shot.number+' · '+shot.title+' v'+version.number+(version.current?'':version.beside==='held_back'?' (held back)':version.beside==='alternate'?' (option)':' (earlier)');
}
// Flicker and wipe lay one picture over the other, so they are offered only when the two have the same shape: widths over heights within half a percent.
export const sameAspect=(a:{w:number;h:number}|null|undefined,b:{w:number;h:number}|null|undefined)=>!!a&&!!b&&a.w>0&&a.h>0&&b.w>0&&b.h>0&&Math.abs(a.w/a.h-b.w/b.h)<=0.005*(a.w/a.h);
// What a note made from the compare view adds, so the producer knows what he was looking at beside it: "Seen beside Shot 2 · Kitchen v3."
export function seenBeside(shots:CompareShot[],other:Side):string{const found=versionOf(shots,other);return found?'Seen beside Shot '+found.shot.number+' · '+found.shot.title+' v'+found.version.number+'.':'';}
// A request for changes on one side's version, pinned where he tapped, with the comparison said in the note. It is the page's own review action: the Site
// takes it only on the version that stands at its step, and his pin is a must-fix pin as on the page.
export function compareRequest(shots:CompareShot[],mine:Side,other:Side,text:string,spot:{x:number;y:number}|null,blocking:boolean):Record<string,unknown>|null{
 const found=versionOf(shots,mine),words=text.trim().slice(0,1900);if(!found||!found.version.current||!words)return null;
 const said=(words+' '+seenBeside(shots,other)).trim();
 return {action:'review',version_id:found.version.version_id,hash:found.version.hash,decision:'changes_requested',scopes:[],note:said.slice(0,4000),watched_entire:false,heard_audio:false,...(spot?{marks:[{text:said.slice(0,2000),blocking,x:spot.x,y:spot.y}]}:{})};
}
