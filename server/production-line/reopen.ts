import {z} from 'zod';
import {database} from '../../lib/db';
import {RuleError,issueWords,type Line,type Availability} from '../../lib/production-line/model';
import {reopenRequest,undoReopen,savedReopen,REOPEN_LIMITS} from '../../lib/production-line/reopen';
import {SESSIONS_MAY_REOPEN} from './loop-switches';

// Reopen on the owner's word, as the Site takes it. relay_reopen comes from the relay window in his signed-in browser, carrying one request a session wrote
// in its own folder: the steps, his words and when he said them. It appends one request for changes per step that can be sent back, all in the one save of
// the request, each marked as relayed by the session of this commercial. It never approves, never touches the full cut and gives no spending authority.
// undo_reopen is his own tap on the review page. Both are taken only from the page's own Origin, at the review stage of the real workspace, and both are
// idempotent by request ID like every other write to a commercial.
export const reopenActions:ReadonlySet<unknown>=new Set(['relay_reopen','undo_reopen']);
const common={project_id:z.string(),mode:z.literal('pilot'),event_id:z.string().min(1).max(160),expected_revision:z.number().int().nonnegative()};
// The list of steps is read whole and counted by the rule, so a request that names too many is answered in a sentence and with 422.
const relayed=z.object({...common,action:z.literal('relay_reopen'),request_id:z.string().min(1).max(40),steps:z.array(z.string().min(1).max(120)).min(1).max(200),his_words:z.string().max(4000),said_at:z.string().max(40)}).strict();
const undo=z.object({...common,action:z.literal('undo_reopen'),decision_id:z.string().min(1).max(200)}).strict();
const HOUR_MS=3600000;
type Snapshot={line:Line;assets:{id:string;available:boolean}[]};
export async function prepareReopen(raw:Record<string,unknown>,snapshot:Snapshot,now:string) {
  const parsed=relayed.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,line=snapshot.line,available:Availability=Object.fromEntries(snapshot.assets.map(asset=>[asset.id,asset.available]));
  const {outcomes,decisions}=reopenRequest(line,available,{project_id:b.project_id,event_id:b.event_id,request_id:b.request_id,steps:b.steps,his_words:b.his_words,said_at:b.said_at},now,SESSIONS_MAY_REOPEN);
  // So many requests an hour for one commercial, whatever each of them did. A request that was saved and is sent again is answered before this is reached.
  const recent=await database().prepare("SELECT COUNT(*) AS n FROM production_line_events WHERE project_id=? AND kind='relay_reopen' AND created_at>?").bind(line.project_id,new Date(Date.parse(now)-HOUR_MS).toISOString()).first<{n:number}>();
  if((recent?.n??0)>=REOPEN_LIMITS.per_hour) throw new RuleError(422,'Sessions have reopened steps of this commercial '+REOPEN_LIMITS.per_hour+' times in the last hour, and that is the most the application takes. Nothing was reopened. Ask the owner.');
  line.decisions.push(...decisions);
  const steps=outcomes.map(outcome=>{const decision=decisions.find(d=>d.id===b.event_id+'.'+(b.steps.indexOf(outcome.step)+1));return {...outcome,...(decision?{version_id:decision.version_id,decision_id:decision.id}:{})};});
  const answered=outcomes.map(outcome=>{const decision=decisions.find(d=>d.id===b.event_id+'.'+(b.steps.indexOf(outcome.step)+1));return {...outcome,...(decision?{saved:savedReopen(line.project_id,line.revision+1,decision)}:{})};});
  return {details:{request_id:b.request_id,his_words:b.his_words,said_at:decisions[0]?.relayed?.said_at??b.said_at,relayed_by:decisions[0]?.actor??null,steps,via:'relay',creates_approval:false,authorizes_spend:false},result:{request_id:b.request_id,steps:answered,reopened:decisions.length}};
}
export function prepareUndoReopen(raw:Record<string,unknown>,line:Line,actor:string,now:string) {
  const parsed=undo.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const decision=undoReopen(line,parsed.data.decision_id,actor,now),version=line.versions.find(v=>v.id===decision.version_id);
  return {details:{decision_id:decision.id,node_id:version?.node_id??null,version_id:decision.version_id,request_id:decision.relayed?.request_id??null,creates_review_decision:false},result:{decision_id:decision.id,undone:true}};
}
