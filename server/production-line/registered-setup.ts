import {policyFor,eventPrefix,listedIds} from '../../lib/production-line/rollout';
import {framesOn,oneAnimatic,type Line,type OneAnimatic} from '../../lib/production-line/model';
import {nextPlanVersion,type PlanChange} from '../../lib/production-line/plan-change';
import {readLine,commit,requestHash} from './store';
import {rolloutFor} from './rollout-store';
// A commercial registered in rollout.ts with its setup (owner, whether it has speech, its first shot list, and the words the owner said them in) is saved once,
// as his Settings save would be, by the release that carries it: on the first read of that commercial, through the same commit, recorded as "configure"
// by release:registration with his words. It never runs where the line already has an owner or a shot list, so his own Settings always stand, and a
// failure here changes nothing (the next read tries again). Later shot-list changes go through relay_plan on his words as before.
// ONE ANIMATIC. A commercial the release lists with one_animatic is put on that layout once, on its first read: in the same commit as
// its registered setup while that is still to be saved, and otherwise in a commit of its own, recorded as "one_animatic" by release:layout with his words.
// It never moves a commercial on Frames, one already moved, or one that is not in review; its Scene and Voice versions stay in the record as history.
const done=new Set<string>();
const unset=(owner:string)=>!owner.trim()||owner==='Owner assignment pending';
const moveFor=(projectId:string,line:Line,now:string):OneAnimatic|null=>{
 const words=policyFor(projectId)?.one_animatic;if(!words||framesOn(line)||oneAnimatic(line))return null;
 line.one_animatic={moved_at:now,moved_by:'release:layout',his_words:words.his_words,said_at:words.said_at};return line.one_animatic;
};
export async function ensureRegisteredSetup(projectId:string):Promise<void>{
 const policy=policyFor(projectId);if((!policy?.setup&&!policy?.one_animatic)||done.has(projectId))return;
 try{
  const rollout=await rolloutFor(projectId);if(!rollout||rollout.stage!=='review')return;
  const data=await readLine(projectId,'pilot'),line=data.line,setup=policy.setup,now=new Date().toISOString(),expected=line.revision;
  if(setup&&!line.shots.length&&unset(line.owner)){
   const shots=setup.shots.map(shot=>({id:shot.id,title:shot.title}));
   line.owner=setup.owner;line.plan_version=nextPlanVersion(line as typeof line&{plan_changes?:PlanChange[]});line.shots=shots;line.speech_required=setup.speech_required;
   const moved=moveFor(projectId,line,now),eventId=eventPrefix(projectId)+'registration-setup';
   const hash=await requestHash({action:'configure',project_id:projectId,owner:setup.owner,speech_required:setup.speech_required,shots,his_words:setup.his_words,said_at:setup.said_at,...(moved?{one_animatic:true}:{})});
   const details={owner:line.owner,shots,speech_required:line.speech_required,plan_version:line.plan_version,his_words:setup.his_words,said_at:setup.said_at,via:'registration release',...(moved?{one_animatic:moved}:{})};
   await commit(line,expected,eventId,hash,'release:registration','configure',details,{plan_version:line.plan_version,shots:shots.length},()=>[],'pilot',rollout);
   done.add(projectId);return;
  }
  const moved=moveFor(projectId,line,now);
  if(moved){
   const eventId=eventPrefix(projectId)+'one-animatic',hash=await requestHash({action:'one_animatic',project_id:projectId,his_words:moved.his_words,said_at:moved.said_at});
   await commit(line,expected,eventId,hash,'release:layout','one_animatic',{one_animatic:moved,retired:['scene','voice'],via:'layout release',creates_review_decision:false},{retired:2},()=>[],'pilot',rollout);
  }
  done.add(projectId);
 }catch{/* Left for the next read to try again. */}
}
// The home page lists every commercial at once, so it sets up, and puts on its layout, every registered one that is still waiting.
export async function ensureRegisteredSetups():Promise<void>{for(const id of listedIds()){const policy=policyFor(id);if(policy?.setup||policy?.one_animatic)await ensureRegisteredSetup(id);}}
