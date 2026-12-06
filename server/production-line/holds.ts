import {z} from 'zod';
import {RuleError,issueWords,nodeFor,type Line,type Hold,type Allocation} from '../../lib/production-line/model';
import {unsafeText} from '../../lib/production-line/evidence';
import {unprintable} from '../../lib/production-line/gate';

// The owner puts a hold on some steps, or on all of them, and lifts it again. A hold stops sessions only: the gate lists
// it, the session tool refuses a held step and the server refuses a file the relay places there. It is not a review
// decision, it is never read by the rules that work out a step's state, and it never limits what the owner does himself.
// The route accepts both actions only from the signed-in production line page, at the review stage of the real workspace.
export const holdActions:ReadonlySet<unknown>=new Set(['set_hold','lift_hold']);
export const MAX_HOLDS=100,MAX_ALLOCATIONS=100;
// One plain line: it is printed in a session's terminal and written into its gate file.
const words=(max:number)=>z.string().trim().min(1).max(max).refine(s=>!unsafeText(s,max)&&!unprintable(s),'Use one plain line without URLs, local paths or access credentials');
const common={project_id:z.string(),mode:z.enum(['pilot','validation']),event_id:z.string(),expected_revision:z.number().int().nonnegative()};
export const stepList=z.union([z.literal('all'),z.array(z.string().min(1).max(120)).min(1).max(100)]);
const schemas={
  set_hold:z.object({...common,action:z.literal('set_hold'),steps:stepList,reason:words(300)}).strict(),
  lift_hold:z.object({...common,action:z.literal('lift_hold'),hold_id:z.string().uuid(),reason:words(300).optional()}).strict()
};
// Each step named must be a step of this commercial as it is planned now, named once.
export function namedSteps(line:Line,steps:string[]|'all'):string[]|'all' {return steps==='all'?'all':[...new Set(steps.map(id=>nodeFor(line,id).id))];}
// The owner types a spending cap over some steps, or all of them, and ends it again: so many HF credits, optionally so many paid attempts, and what it
// is for in his own words. It is a record the session's check reads through the gate. Nothing is reserved, no job is created, and paid generation inside
// the application stays locked. Like a hold it is never a decision and never part of a step's state.
export const allocationActions:ReadonlySet<unknown>=new Set(['set_allocation','end_allocation']);
const cap=z.object({amount_minor:z.number().int().min(0).max(1e12),scale:z.number().int().min(0).max(6),unit:z.literal('HF')}).strict();
const caps={
  set_allocation:z.object({...common,action:z.literal('set_allocation'),steps:stepList,cap,attempts:z.number().int().min(1).max(99).optional(),words:words(300)}).strict(),
  end_allocation:z.object({...common,action:z.literal('end_allocation'),allocation_id:z.string().uuid(),reason:words(300).optional()}).strict()
};
export function prepareAllocation(raw:Record<string,unknown>,line:Line,actor:string,now:string) {
  const schema=caps[raw.action as keyof typeof caps];if(!schema) throw new RuleError(400,'Unknown production action');
  const parsed=schema.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));const b=parsed.data;
  if(b.action==='set_allocation') {
    if((line.allocations?.length||0)>=MAX_ALLOCATIONS) throw new RuleError(422,'This commercial already has '+MAX_ALLOCATIONS+' spending caps on record. Export its history and ask the producer before adding another.');
    const allocation:Allocation={id:crypto.randomUUID(),steps:namedSteps(line,b.steps),cap:b.cap,attempts:b.attempts??null,words:b.words,set_at:now,set_by:actor,ended_at:null};(line.allocations??=[]).push(allocation);
    return {details:{allocation_id:allocation.id,steps:allocation.steps,cap:allocation.cap,attempts:allocation.attempts,words:allocation.words,creates_reservation:false,authorizes_spend:false,creates_review_decision:false},result:{allocation_id:allocation.id}};
  }
  const allocation=line.allocations?.find(a=>a.id===b.allocation_id);if(!allocation) throw new RuleError(404,'That spending cap was not found in this commercial.');
  if(allocation.ended_at) throw new RuleError(409,'That spending cap was already ended.');
  allocation.ended_at=now;allocation.ended_by=actor;if(b.reason) allocation.ended_reason=b.reason;
  return {details:{allocation_id:allocation.id,steps:allocation.steps,reason:b.reason??null,creates_review_decision:false},result:{allocation_id:allocation.id,ended:true}};
}
export function prepareHold(raw:Record<string,unknown>,line:Line,actor:string,now:string) {
  const schema=schemas[raw.action as keyof typeof schemas];if(!schema) throw new RuleError(400,'Unknown production action');
  const parsed=schema.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));const b=parsed.data;
  if(b.action==='set_hold') {
    if((line.holds?.length||0)>=MAX_HOLDS) throw new RuleError(422,'This commercial already has '+MAX_HOLDS+' holds on record. Export its history and ask the producer before adding another.');
    const hold:Hold={id:crypto.randomUUID(),steps:namedSteps(line,b.steps),reason:b.reason,set_at:now,set_by:actor,lifted_at:null};(line.holds??=[]).push(hold);
    return {details:{hold_id:hold.id,steps:hold.steps,reason:hold.reason,stops_sessions_only:true,creates_review_decision:false},result:{hold_id:hold.id}};
  }
  const hold=line.holds?.find(h=>h.id===b.hold_id);if(!hold) throw new RuleError(404,'That hold was not found in this commercial.');
  if(hold.lifted_at) throw new RuleError(409,'That hold was already lifted.');
  hold.lifted_at=now;hold.lifted_by=actor;if(b.reason) hold.lifted_reason=b.reason;
  return {details:{hold_id:hold.id,steps:hold.steps,reason:b.reason??null,creates_review_decision:false},result:{hold_id:hold.id,lifted:true}};
}
