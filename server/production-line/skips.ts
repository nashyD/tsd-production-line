import {z} from 'zod';
import {RuleError,issueWords,nodeFor,nodes,statusFor,activeSkip,sentBack,SKIPPABLE_ROLES,type Line,type Availability,type Skip} from '../../lib/production-line/model';
import {unsafeText} from '../../lib/production-line/evidence';

// The owner marks one early step as not reviewed here, or withdraws that mark, so review can begin at the step a
// production is really at. Neither action is a review decision: no Decision is written and no criterion is approved.
// The route accepts both only from the signed-in production line page, and only at the review stage.
export const skipActions:ReadonlySet<unknown>=new Set(['skip_step','withdraw_skip']);
const MAX_SKIPS=40;
const reason=z.string().trim().min(1).max(500).refine(s=>!unsafeText(s,500),'Use a plain reason without URLs, local paths or access credentials');
const common={project_id:z.string(),mode:z.enum(['pilot','validation']),event_id:z.string(),expected_revision:z.number().int().nonnegative()};
const schemas={
 skip_step:z.object({...common,action:z.literal('skip_step'),node_id:z.string().min(1).max(120),reason}).strict(),
 withdraw_skip:z.object({...common,action:z.literal('withdraw_skip'),skip_id:z.string().uuid(),reason}).strict()
};
export function prepareSkip(raw:Record<string,unknown>,line:Line,available:Availability,actor:string,now:string){
 const schema=schemas[raw.action as keyof typeof schemas];if(!schema)throw new RuleError(400,'Unknown production action');const parsed=schema.safeParse(raw);if(!parsed.success)throw new RuleError(400,issueWords(parsed.error.issues));const b=parsed.data;
 if(b.action==='skip_step'){
  // The same footing a first version needs: a named owner and a saved shot list.
  if(!line.shots.length||!line.owner.trim()||line.owner==='Owner assignment pending')throw new RuleError(422,'Save the owner and shot list first');
  const node=nodeFor(line,b.node_id);
  if(!SKIPPABLE_ROLES.includes(node.role))throw new RuleError(422,'Only Script, Scene, Voice and Animatic can be marked as not reviewed here.');
  if(activeSkip(line,node.id))throw new RuleError(409,'This step is already marked as not reviewed here.');
  if(statusFor(line,node.id,available).state==='approved')throw new RuleError(409,'This step is already approved here, so it cannot be marked as not reviewed here.');
  // A step that was reviewed here and sent back was reviewed here. A new version, or resolving the note, comes first.
  if(sentBack(line,node.id))throw new RuleError(409,'Changes were requested on this step here, or a blocking note is open. Add a new version or resolve the note before marking it as not reviewed here.');
  if((line.skips?.length||0)>=MAX_SKIPS)throw new RuleError(422,'This commercial already holds '+MAX_SKIPS+' of these marks. Export its history and ask the producer before adding another.');
  const skip:Skip={id:crypto.randomUUID(),node_id:node.id,reason:b.reason,created_by:actor,created_at:now,withdrawn_at:null};(line.skips??=[]).push(skip);
  return {details:{node_id:node.id,step:node.title,skip_id:skip.id,reason:skip.reason,creates_review_decision:false},result:{skip_id:skip.id}};
 }
 const skip=line.skips?.find(s=>s.id===b.skip_id);if(!skip)throw new RuleError(404,'That mark was not found in this commercial and workspace.');
 if(skip.withdrawn_at)throw new RuleError(409,'That mark was already withdrawn.');
 skip.withdrawn_at=now;skip.withdrawn_by=actor;skip.withdrawn_reason=b.reason;
 // The step may have left the plan since it was marked; the mark can still be withdrawn.
 return {details:{node_id:skip.node_id,step:nodes(line).find(n=>n.id===skip.node_id)?.title||skip.node_id,skip_id:skip.id,reason:b.reason,creates_review_decision:false},result:{skip_id:skip.id,withdrawn:true}};
}
