import {z} from 'zod';
import {database} from '../../lib/db';
import {RuleError,issueWords,type Line} from '../../lib/production-line/model';
import {decisionRef} from '../../lib/production-line/gate';
import {ASK_LIMITS} from '../../lib/production-line/asks';
import {rolloutFence,type Rollout} from './rollout-store';
import {accountReceipt} from './account-store';

// Where the owner's decisions have got to on their way to a session, as the relay reports it. relay_carried says which line revision the gate file it wrote
// into the session's folder was read at. relay_seen names the decisions a session's tool left an acknowledgement for, the first time it printed each.
// Both are reports. Rows are append-only and keyed by request ID, so the same report sent twice is one row. Nothing here touches a commercial's workflow
// record or moves its revision, no rule reads it, and a database that has not received the table yet has no delivery to show and breaks nothing else.
export const deliveryActions:ReadonlySet<unknown>=new Set(['relay_carried','relay_seen']);
// seen holds decisions on current versions and recent settled questions, each with the earliest reported read. It grants no gate or spending authority.
export type Delivery={carried_revision:number|null;carried_at:string|null;seen:Record<string,string>};
type Row={id:string;project_id:string;request_hash:string;actor:string;kind:string;line_revision:number|null;decision_ids:string|null;at:string};
const COLUMNS='id,project_id,request_hash,actor,kind,line_revision,decision_ids,at',TABLE='production_line_delivery';
// Delivery is reported from the real workspace only, and its request IDs live in these tables.
const LINES='production_lines',EVENTS='production_line_events',USED='That request ID was already used for a different action';
const noTable=(error:unknown)=>error instanceof Error&&/no such table/i.test(error.message);
const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/,NAME=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
const NONE:Delivery={carried_revision:null,carried_at:null,seen:{}};
const ids=(raw:string|null):string[]=>{try {const list:unknown=JSON.parse(raw||'[]');return Array.isArray(list)?list.filter((id):id is string=>typeof id==='string'):[];} catch {return [];}};
const resultOf=(row:Row)=>row.kind==='carried'?{noted:'carried',line_revision:row.line_revision,at:row.at}:{noted:'seen',decision_ids:ids(row.decision_ids),at:row.at};

// Ask IDs are admitted only from this commercial's settled rows. A question still awaiting the owner cannot be acknowledged as his answer.
// Older Sites have no asks table; their decision delivery remains available. No line revision or pass accounting is changed.
async function settledAsks(projectId:string,wanted?:readonly string[],now:number=Date.now()):Promise<{id:string;at:number}[]> {
  if(wanted&&!wanted.length) return [];
  const select=wanted?` AND id IN (${wanted.map(()=>'?').join(',')})`:' AND COALESCE(answered_at,dismissed_at)>=?';
  try {
    const rows=await database().prepare(`SELECT id,COALESCE(answered_at,dismissed_at) AS at FROM production_line_asks WHERE project_id=? AND (answered_at IS NOT NULL OR dismissed_at IS NOT NULL)${select}`).bind(projectId,...(wanted?[...wanted]:[new Date(now-ASK_LIMITS.settled_ms).toISOString()])).all<{id:string;at:string}>();
    return rows.results.map(row=>({id:row.id,at:Date.parse(row.at)})).filter(row=>Number.isFinite(row.at));
  } catch(error) {if(noTable(error)) return [];throw error;}
}

// What the snapshot of the real workspace carries. A revision past the record is never shown as carried, so nothing here claims a delivery that cannot have happened.
export async function deliveryFor(projectId:string,line:Pick<Line,'revision'|'versions'|'current'|'decisions'>):Promise<Delivery> {
  try {
    const db=database(),[carried,seen]=await db.batch<{line_revision:number|null;at:string|null;decision_ids:string|null}>([
      db.prepare(`SELECT line_revision,MIN(at) AS at,NULL AS decision_ids FROM ${TABLE} WHERE project_id=? AND kind='carried' AND line_revision=(SELECT MAX(line_revision) FROM ${TABLE} WHERE project_id=? AND kind='carried' AND line_revision<=?)`).bind(projectId,projectId,line.revision),
      db.prepare(`SELECT NULL AS line_revision,at,decision_ids FROM ${TABLE} WHERE project_id=? AND kind='seen'`).bind(projectId)
    ]);
    const first=new Map<string,string>();for(const row of seen.results) for(const id of ids(row.decision_ids)) if(row.at&&(!first.has(id)||row.at<first.get(id)!)) first.set(id,row.at);
    const current=new Set(line.versions.filter(version=>line.current[version.node_id]===version.id).map(version=>version.id)),read:Record<string,string>={};
    for(const decision of line.decisions) {const at=first.get(decision.id);if(at&&current.has(decision.version_id)) read[decision.id]=at;}
    for(const ask of await settledAsks(projectId)) {const at=first.get(ask.id);if(at) read[ask.id]=at;}
    const top=carried.results[0];
    return typeof top?.line_revision==='number'&&top.at?{carried_revision:top.line_revision,carried_at:top.at,seen:read}:{...NONE,seen:read};
  } catch(error) {if(noTable(error)) return {...NONE,seen:{}};throw error;}
}
// Whether a request ID was saved as a delivery report, for the same lookup a caller makes after a lost reply.
export async function deliveryReceipt(projectId:string,eventId:string,actor:string):Promise<{status:'committed';event_id:string;result:Record<string,unknown>}|null> {
  let row:Row|null;
  try {row=await database().prepare(`SELECT ${COLUMNS} FROM ${TABLE} WHERE id=?`).bind(eventId).first<Row>();}
  catch(error) {if(noTable(error)) return null;throw error;}
  if(!row) return null;
  if(row.project_id!==projectId||row.actor!==actor) throw new RuleError(404,'Saved request not found');
  return {status:'committed',event_id:eventId,result:resultOf(row)};
}

// expected_revision and reply are taken and never used: a report belongs to no line revision and its answer is always short.
const time=z.string().max(40).refine(value=>ISO.test(value)&&Number.isFinite(Date.parse(value)),'Use an ISO time with its zone');
const common={project_id:z.string(),mode:z.literal('pilot'),event_id:z.string().min(1).max(160),expected_revision:z.number().int().nonnegative().optional(),reply:z.literal('receipt').optional()};
const schemas={
  relay_carried:z.object({...common,action:z.literal('relay_carried'),line_revision:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),read_at:time}).strict(),
  relay_seen:z.object({...common,action:z.literal('relay_seen'),decision_ids:z.array(z.string().regex(NAME,'Name each decision by its ID')).min(1).max(50),seen_at:time}).strict()
};
export async function recordDelivery(raw:Record<string,unknown>,hash:string,actor:string,rollout:Rollout,now:number=Date.now()) {
  const schema=schemas[raw.action as keyof typeof schemas];if(!schema) throw new RuleError(400,'Unknown production action');
  const parsed=schema.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,db=database(),find=()=>db.prepare(`SELECT ${COLUMNS} FROM ${TABLE} WHERE id=?`).bind(b.event_id).first<Row>();
  const reply=(row:Row,more:Record<string,unknown>={})=>({...more,...resultOf(row),receipt:{status:'committed',event_id:row.id},server_time:new Date().toISOString()});
  const same=(row:Row)=>row.project_id===b.project_id&&row.actor===actor&&row.request_hash===hash;
  // One request ID names one request: an ID that a write to a commercial holds, saved or cancelled, carries no report as well.
  const heldByWrite=async()=>{const used=await db.prepare(`SELECT kind FROM ${EVENTS} WHERE id=?`).bind(b.event_id).first<{kind:string}>();if(used) throw new RuleError(409,used.kind==='cancelled'?'This request was cancelled. Reload and review before starting a new action.':USED);};
  // With no table there is nothing to note it in. The relay is answered as it is when its heartbeat cannot be written: plainly, and it carries on.
  let prior:Row|null;try {prior=await find();} catch(error) {if(noTable(error)) return {noted:null,receipt:{status:'not_recorded',event_id:b.event_id},server_time:new Date().toISOString()};throw error;}
  if(prior) {if(!same(prior)) throw new RuleError(409,USED);return reply(prior,{duplicate:true});}
  // One request ID names one request: an ID that saved an account reading never carries a report as well.
  if(await accountReceipt(b.project_id,b.event_id,actor).catch(error=>{if(error instanceof RuleError) return true;throw error;})) throw new RuleError(409,USED);
  const stored=await db.prepare(`SELECT data,revision FROM ${LINES} WHERE project_id=?`).bind(b.project_id).first<{data:string;revision:number}>();
  const given=Date.parse(b.action==='relay_carried'?b.read_at:b.seen_at);let at=Math.min(given,now),line_revision:number|null=null,decision_ids:string|null=null,unknown:string[]=[];
  if(b.action==='relay_carried') {
    // The relay cannot have written a gate for a revision this commercial has not reached.
    if(b.line_revision>(stored?.revision??0)) throw new RuleError(422,'That revision is ahead of this commercial\'s record, so nothing was noted.');
    line_revision=b.line_revision;
  } else {
    // An acknowledgement counts only for a decision on record in this commercial, named by its own ID or by the name a session forms from the gate file.
    // It is kept under the decision's ID. One that names nothing here is answered as unknown and never stored.
    const line=stored?JSON.parse(stored.data) as Pick<Line,'decisions'>:{decisions:[]},names=new Map<string,{id:string;at:number}[]>();
    for(const decision of Array.isArray(line.decisions)?line.decisions:[]) {
      const saved=Date.parse(decision.created_at),ref=Number.isFinite(saved)?decisionRef(decision.version_id,{decision:decision.decision,at:new Date(saved).toISOString()}):null;
      for(const name of new Set([decision.id,ref])) if(name) names.set(name,[...(names.get(name)||[]),{id:decision.id,at:saved}]);
    }
    const asked=[...new Set(b.decision_ids)];
    for(const ask of await settledAsks(b.project_id,asked,now)) names.set(ask.id,[...(names.get(ask.id)||[]),ask]);
    const known=asked.flatMap(name=>names.get(name)||[]);unknown=asked.filter(name=>!names.has(name));
    if(!known.length) return {noted:'seen',decision_ids:[],unknown,at:new Date(at).toISOString(),receipt:{status:'not_recorded',event_id:b.event_id},server_time:new Date().toISOString()};
    // A decision already marked as read stays read from its first time, so a report that names only such decisions adds nothing: it is answered as read, with the
    // earliest time on record, and no row is kept. An acknowledgement file that is removed and written again goes up under a new request ID each time, and every
    // snapshot reads every seen row of the commercial, so without this the table would grow by a row for each rewrite. The same request sent again gets this
    // same answer, and it says `seen`. An answer that nothing was noted is what the relay takes for a Site with nowhere to keep reports.
    const wanted=[...new Set(known.map(decision=>decision.id))],first=new Map<string,string>();
    for(const row of (await db.prepare(`SELECT at,decision_ids FROM ${TABLE} WHERE project_id=? AND kind='seen'`).bind(b.project_id).all<{at:string;decision_ids:string|null}>()).results) for(const id of ids(row.decision_ids)) if(wanted.includes(id)&&row.at&&(!first.has(id)||row.at<first.get(id)!)) first.set(id,row.at);
    if(wanted.every(id=>first.has(id))) {await heldByWrite();return {noted:'seen',decision_ids:wanted,...(unknown.length?{unknown}:{}),at:wanted.map(id=>first.get(id)!).sort()[0],receipt:{status:'not_recorded',event_id:b.event_id},server_time:new Date().toISOString()};}
    // A decision cannot have been read before it was made, whatever the clock of the Mac says.
    at=Math.min(Math.max(at,...known.map(decision=>decision.at).filter(Number.isFinite)),now);decision_ids=JSON.stringify(wanted);
  }
  const row:Row={id:b.event_id,project_id:b.project_id,request_hash:hash,actor,kind:b.action==='relay_carried'?'carried':'seen',line_revision,decision_ids,at:new Date(at).toISOString()};
  // Saved only while the commercial is still at the stage this request was accepted under, and only under a request ID that no write to a commercial
  // holds. The test is part of the insert itself, so no cancellation can slip in between.
  const fence=rolloutFence(rollout);
  try {
    const saved=await db.prepare(`INSERT INTO ${TABLE} (${COLUMNS},created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM ${EVENTS} WHERE id=?)${fence?' AND '+fence.sql:''}`).bind(row.id,row.project_id,row.request_hash,row.actor,row.kind,row.line_revision,row.decision_ids,row.at,new Date(now).toISOString(),row.id,...(fence?fence.binds:[])).run();
    if(!saved.meta.changes) {
      await heldByWrite();
      throw new RuleError(409,'The rollout stage changed while this report was being saved. Reload, then send it again.');
    }
  } catch(error) {
    // A second copy of this exact request may have been saved first.
    const raced=error instanceof RuleError?null:await find().catch(()=>null);
    if(!raced) throw error;
    if(!same(raced)) throw new RuleError(409,USED);
    return reply(raced,{duplicate:true});
  }
  return reply(row,unknown.length?{unknown}:{});
}
