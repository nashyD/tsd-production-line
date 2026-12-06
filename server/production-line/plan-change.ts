import {z} from 'zod';
import {database} from '../../lib/db';
import {RuleError,issueWords,type Line,type Availability} from '../../lib/production-line/model';
import {planChange,applyPlanChange,undoPlanChange,tapPlanChange,tapShotId,PLAN_LIMITS,type PlanChange} from '../../lib/production-line/plan-change';
import {SESSIONS_MAY_CHANGE_PLAN} from './loop-switches';

// The shot list on the owner's word, as the Site takes it. relay_plan comes from the relay window in his signed-in browser, carrying one
// request a session wrote in its own folder: the changes, his words and when he said them. It changes the shot list in one save, recorded as relayed by the
// session of this commercial, or changes nothing and says why. It approves nothing and gives no spending authority. undo_plan is his own tap on the page.
// Both are taken only from the page's own Origin, at the review stage of the real workspace, and both are idempotent by request ID like every other write.
// tap_plan is his own one tap on the Frames strip: add a shot under the name he types, or take one off. Saved at once, undone with undo_plan.
export const planActions:ReadonlySet<unknown>=new Set(['relay_plan','undo_plan','tap_plan']);
const common={project_id:z.string(),mode:z.literal('pilot'),event_id:z.string().min(1).max(160),expected_revision:z.number().int().nonnegative()};
const relayed=z.object({...common,action:z.literal('relay_plan'),request_id:z.string().min(1).max(40),ops:z.array(z.unknown()).min(1).max(200),his_words:z.string().max(4000),said_at:z.string().max(40),confirm_reset:z.literal(true).optional()}).strict();
const undo=z.object({...common,action:z.literal('undo_plan'),change_id:z.string().min(1).max(200)}).strict();
const tap=z.object({...common,action:z.literal('tap_plan'),op:z.discriminatedUnion('op',[z.object({op:z.literal('add'),title:z.string().max(400),after:z.string().max(100).nullable()}).strict(),z.object({op:z.literal('remove'),shot_id:z.string().min(1).max(100)}).strict()])}).strict();
const HOUR_MS=3600000;
type Snapshot={line:Line;assets:{id:string;available:boolean}[]};
type Planned=Line&{plan_changes?:PlanChange[]};
export async function preparePlanChange(raw:Record<string,unknown>,snapshot:Snapshot,now:string) {
  const parsed=relayed.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,line=snapshot.line as Planned,available:Availability=Object.fromEntries(snapshot.assets.map(asset=>[asset.id,asset.available]));
  // When he last saved the shot list himself. His own later save stands over words he said before it.
  const owned=await database().prepare("SELECT created_at FROM production_line_events WHERE project_id=? AND kind IN ('configure','tap_plan') ORDER BY created_at DESC LIMIT 1").bind(line.project_id).first<{created_at:string}>();
  const {change,outcomes}=planChange(line,available,{project_id:b.project_id,event_id:b.event_id,request_id:b.request_id,ops:b.ops,his_words:b.his_words,said_at:b.said_at,...(b.confirm_reset?{confirm_reset:true}:{})},now,SESSIONS_MAY_CHANGE_PLAN,owned?.created_at??null);
  if(change){
    // So many changes an hour for one commercial. A request that was saved and is sent again is answered before this is reached.
    const recent=await database().prepare("SELECT COUNT(*) AS n FROM production_line_events WHERE project_id=? AND kind='relay_plan' AND created_at>?").bind(line.project_id,new Date(Date.parse(now)-HOUR_MS).toISOString()).first<{n:number}>();
    if((recent?.n??0)>=PLAN_LIMITS.per_hour) throw new RuleError(422,'Sessions have changed the shot list of this commercial '+PLAN_LIMITS.per_hour+' times in the last hour, and that is the most the application takes. Nothing was changed. Ask the owner.');
    applyPlanChange(line,change);
  }
  const summary=change?{plan_version:change.after.plan_version,set_aside:change.set_aside,waits_again:change.waits_again}:null;
  return {details:{request_id:b.request_id,his_words:b.his_words,said_at:change?.said_at??b.said_at,relayed_by:change?.by??null,ops:outcomes,...(b.confirm_reset?{confirm_reset:true}:{}),...(summary?{change_id:change!.id,...summary}:{}),via:'relay',creates_approval:false,authorizes_spend:false},result:{request_id:b.request_id,ops:outcomes,changed:!!change,...(summary||{})}};
}
export function prepareTapPlanChange(raw:Record<string,unknown>,snapshot:Snapshot,actor:string,now:string,eventId:string) {
  const parsed=tap.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,line=snapshot.line as Planned,available:Availability=Object.fromEntries(snapshot.assets.map(asset=>[asset.id,asset.available]));
  const taken=new Set([...line.shots.map(s=>s.id),...line.versions.map(v=>v.node_id.split(':')[0])]);
  const op=b.op.op==='add'?{op:'add' as const,shot_id:tapShotId(b.op.title,taken,()=>crypto.randomUUID().slice(0,4)),title:b.op.title.trim(),after:b.op.after}:{op:'remove' as const,shot_id:b.op.shot_id};
  const change=tapPlanChange(line,available,op,eventId,actor,now);applyPlanChange(line,change);
  const summary={plan_version:change.after.plan_version,set_aside:change.set_aside,waits_again:change.waits_again};
  return {details:{change_id:change.id,ops:change.ops,tapped:true,...summary,creates_review_decision:false},result:{change_id:change.id,shot_id:op.shot_id,...summary}};
}
export function prepareUndoPlanChange(raw:Record<string,unknown>,line:Line,actor:string,now:string) {
  const parsed=undo.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const change=undoPlanChange(line as Planned,parsed.data.change_id,actor,now);
  return {details:{change_id:change.id,request_id:change.request_id,plan_version:change.before.plan_version,creates_review_decision:false},result:{change_id:change.id,undone:true,plan_version:change.before.plan_version}};
}
