import {z} from 'zod';
import {database} from '../../lib/db';
import {RuleError,issueWords,nodes,seedLine,type Line} from '../../lib/production-line/model';
import {rolloutFence,type Rollout} from './rollout-store';
import {WAVE2} from './loop-switches';

import {ASK_LIMITS,ASK_KEYS,validateAsk,askView,askState,askViews,askRefusal,type AskView} from '../../lib/production-line/asks';
export {ASK_LIMITS};
export type {AskView};

// A question from a session and the owner's answer to it. The relay carries the question in from the session's folder, and one tap of his on the signed-in
// page answers or dismisses it. An ask is never an approval of a file: it opens no step, moves no stage, mark, hold or cap, and gives no spending authority the
// gate does not already give. A row is added once and settled once. Nothing here touches a commercial's workflow record or moves its revision, and a database
// that has not received the table yet has no asks to show and can take none.
export const askActions:ReadonlySet<unknown>=new Set(['relay_ask','answer_ask','dismiss_ask']);
type Row={id:string;project_id:string;step:string|null;question:string;choices:string;recommended:string|null;session:string;created_at:string;answered_at:string|null;answer_key:string|null;answered_by:string|null;dismissed_at:string|null;dismissed_by:string|null;request_id:string;request_hash:string;actor:string;received_at:string;settled_request_id:string|null;settled_hash:string|null};
const COLUMNS='id,project_id,step,question,choices,recommended,session,created_at,answered_at,answer_key,answered_by,dismissed_at,dismissed_by,request_id,request_hash,actor,received_at,settled_request_id,settled_hash',TABLE='production_line_asks';
// Asks are carried and answered in the real workspace only, and its request IDs live in these tables.
const LINES='production_lines',EVENTS='production_line_events',USED='That request ID was already used for a different action';
const noTable=(error:unknown)=>error instanceof Error&&/no such table/i.test(error.message);
const NOT_READY='This release has not finished setting up storage for questions, so none can be taken yet. Nothing was saved.',OFF='Questions from sessions are not turned on in this release. Nothing was saved.';
const OPEN='answered_at IS NULL AND dismissed_at IS NULL';

async function rowsOf(projectId:string):Promise<Row[]> {
  try {return (await database().prepare(`SELECT ${COLUMNS} FROM ${TABLE} WHERE project_id=? ORDER BY created_at,rowid`).bind(projectId).all<Row>()).results;}
  catch(error) {if(noTable(error)) return [];throw error;}
}
// What the page and the gate read for one commercial: its open asks and those settled in the last 24 hours, oldest first. With the feature held back there are none.
export async function asksFor(projectId:string,now:number=Date.now()):Promise<AskView[]> {return WAVE2.asks?askViews(await rowsOf(projectId),now):[];}
export const openAsks=(asks:AskView[])=>asks.filter(ask=>!ask.answer&&!ask.dismissed_at);
// Every commercial's open asks in one read, for the home page.
export async function openAsksByCommercial(now:number=Date.now()):Promise<Map<string,AskView[]>> {
  const out=new Map<string,AskView[]>();if(!WAVE2.asks) return out;
  let rows:Row[];try {rows=(await database().prepare(`SELECT ${COLUMNS} FROM ${TABLE} WHERE ${OPEN} ORDER BY created_at,rowid`).all<Row>()).results;} catch(error) {if(noTable(error)) return out;throw error;}
  for(const row of rows) {const view=askState(row,now)==='open'?askView(row):null;if(view) out.set(row.project_id,[...(out.get(row.project_id)||[]),view]);}
  return out;
}
// A number that moves whenever an ask of this commercial is added or settled, and never otherwise.
export async function asksRevision(projectId:string):Promise<number> {
  try {return (await database().prepare(`SELECT COUNT(*)+COUNT(answered_at)+COUNT(dismissed_at) AS n FROM ${TABLE} WHERE project_id=?`).bind(projectId).first<{n:number}>())?.n??0;}
  catch(error) {if(noTable(error)) return 0;throw error;}
}
const settledBy=(row:Row)=>row.answered_at?row.answered_by:row.dismissed_by;
const resultOf=(row:Row,eventId:string):Record<string,unknown>=>row.request_id===eventId?{ask_id:row.id,noted:'asked'}:row.answered_at?{ask_id:row.id,noted:'answered',answer_key:row.answer_key,at:row.answered_at}:{ask_id:row.id,noted:'dismissed',at:row.dismissed_at};
const holder=(eventId:string)=>database().prepare(`SELECT ${COLUMNS} FROM ${TABLE} WHERE request_id=? OR settled_request_id=?`).bind(eventId,eventId).first<Row>();
// Whether a request ID was saved as an ask or as its answer, for the same lookup a caller makes after a lost reply.
export async function askReceipt(projectId:string,eventId:string,actor:string):Promise<{status:'committed';event_id:string;result:Record<string,unknown>}|null> {
  let row:Row|null;try {row=await holder(eventId);} catch(error) {if(noTable(error)) return null;throw error;}
  if(!row) return null;
  if(row.project_id!==projectId||(row.request_id===eventId?row.actor:settledBy(row))!==actor) throw new RuleError(404,'Saved request not found');
  return {status:'committed',event_id:eventId,result:resultOf(row,eventId)};
}

// expected_revision and reply are taken and never used: an ask belongs to no line revision and the relay's answer is always short.
const common={project_id:z.string(),mode:z.literal('pilot'),event_id:z.string().min(1).max(160),expected_revision:z.number().int().nonnegative().optional()};
const askId=z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,'Name the question by its id');
const schemas={
  relay_ask:z.object({...common,action:z.literal('relay_ask'),ask:z.unknown(),reply:z.literal('receipt').optional()}).strict(),
  answer_ask:z.object({...common,action:z.literal('answer_ask'),ask_id:askId,choice:z.enum(ASK_KEYS)}).strict(),
  dismiss_ask:z.object({...common,action:z.literal('dismiss_ask'),ask_id:askId}).strict()
};
export async function recordAsk(raw:Record<string,unknown>,hash:string,actor:string,rollout:Rollout,now:number=Date.now()) {
  const schema=schemas[raw.action as keyof typeof schemas];if(!schema) throw new RuleError(400,'Unknown production action');
  const parsed=schema.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  if(!WAVE2.asks) throw new RuleError(422,OFF);
  const b=parsed.data,db=database(),stamp=new Date(now).toISOString(),fence=rolloutFence(rollout),fenced=fence?' AND '+fence.sql:'',fenceBinds=fence?fence.binds:[];
  const views=async()=>askViews(await rowsOf(b.project_id),Date.now()),unused=`NOT EXISTS (SELECT 1 FROM ${EVENTS} WHERE id=?)`;
  // Why a write changed nothing, said in the same words whichever request lost: its ID belongs to a write on a commercial, or the stage moved.
  const lost=async()=>{const used=await db.prepare(`SELECT kind FROM ${EVENTS} WHERE id=?`).bind(b.event_id).first<{kind:string}>();return used?new RuleError(409,used.kind==='cancelled'?'This request was cancelled. Reload and review before starting a new action.':USED):null;};
  let prior:Row|null;try {prior=await holder(b.event_id);} catch(error) {if(noTable(error)) throw new RuleError(503,NOT_READY);throw error;}
  if(b.action==='relay_ask') {
    const reply=async(row:Row,duplicate:boolean)=>({...(duplicate?{duplicate:true}:{}),ask_id:row.id,open:openAsks(await views()).length,receipt:{status:'committed',event_id:b.event_id},server_time:new Date().toISOString()});
    const same=(row:Row)=>row.request_id===b.event_id&&row.project_id===b.project_id&&row.actor===actor&&row.request_hash===hash;
    if(prior) {if(!same(prior)) throw new RuleError(409,USED);return reply(prior,true);}
    const {ask,errors}=validateAsk(b.ask);if(!ask) throw new RuleError(400,errors.join('; '));
    if(ask.project_id!==b.project_id) throw new RuleError(400,'This question was written for another commercial, so it is not taken here.');
    // A question names a step of this commercial as it is planned now, or none.
    const stored=await db.prepare(`SELECT data FROM ${LINES} WHERE project_id=?`).bind(b.project_id).first<{data:string}>(),line:Line=stored?JSON.parse(stored.data):seedLine(b.project_id);
    if(ask.step!==null&&!nodes(line).some(node=>node.id===ask.step)) throw new RuleError(422,'This commercial has no step with that id, so the question was not taken.');
    const twin=await db.prepare(`SELECT project_id FROM ${TABLE} WHERE id=?`).bind(ask.ask_id).first<{project_id:string}>();
    if(twin) throw new RuleError(409,'A question with that id is already on record. Nothing was saved.');
    const row:Row={id:ask.ask_id,project_id:b.project_id,step:ask.step,question:ask.question,choices:JSON.stringify(ask.choices),recommended:ask.recommended,session:ask.session,created_at:new Date(Math.min(Date.parse(ask.created_at),now)).toISOString(),answered_at:null,answer_key:null,answered_by:null,dismissed_at:null,dismissed_by:null,request_id:b.event_id,request_hash:hash,actor,received_at:stamp,settled_request_id:null,settled_hash:null};
    // The two limits are part of the insert itself, so two questions carried in the same instant cannot both be the third, or both be the one at a step.
    try {
      const saved=await db.prepare(`INSERT INTO ${TABLE} (${COLUMNS}) SELECT ?,?,?,?,?,?,?,?,NULL,NULL,NULL,NULL,NULL,?,?,?,?,NULL,NULL WHERE ${unused} AND (SELECT COUNT(*) FROM ${TABLE} WHERE project_id=? AND ${OPEN})<? AND (? IS NULL OR NOT EXISTS (SELECT 1 FROM ${TABLE} WHERE project_id=? AND step=? AND ${OPEN}))${fenced}`).bind(row.id,row.project_id,row.step,row.question,row.choices,row.recommended,row.session,row.created_at,row.request_id,row.request_hash,row.actor,row.received_at,b.event_id,b.project_id,ASK_LIMITS.open,row.step,b.project_id,row.step??'',...fenceBinds).run();
      if(!saved.meta.changes) {
        const refused=await lost();if(refused) throw refused;
        const why=askRefusal(openAsks(await views()),row.step);
        throw new RuleError(409,why||'The rollout stage changed while this question was being saved. Reload, then send it again.');
      }
    } catch(error) {
      // A second copy of this exact request may have been saved first.
      const raced=error instanceof RuleError?null:await holder(b.event_id).catch(()=>null);
      if(!raced) throw error;
      if(!same(raced)) throw new RuleError(409,USED);
      return reply(raced,true);
    }
    return reply(row,false);
  }
  // His answer, or his dismissal. Either settles the ask once. The same request sent again is answered as saved, and any other request finds it settled.
  const reply=async(row:Row,duplicate:boolean)=>{const view=askView(row);return {...(duplicate?{duplicate:true}:{}),ask_id:row.id,...(row.answered_at?{answer:view?.answer??null}:{dismissed_at:row.dismissed_at}),asks:await views(),server_time:new Date().toISOString()};};
  const same=(row:Row)=>row.settled_request_id===b.event_id&&row.project_id===b.project_id&&settledBy(row)===actor&&row.settled_hash===hash&&row.id===b.ask_id;
  if(prior) {if(!same(prior)) throw new RuleError(409,USED);return reply(prior,true);}
  const find=()=>db.prepare(`SELECT ${COLUMNS} FROM ${TABLE} WHERE id=? AND project_id=?`).bind(b.ask_id,b.project_id).first<Row>(),row=await find();
  if(!row) throw new RuleError(404,'That question was not found in this commercial.');
  const SETTLED=(at:Row)=>new RuleError(409,at.answered_at?'That question was already answered. Nothing was changed.':'That question was already dismissed. Nothing was changed.');
  if(row.answered_at||row.dismissed_at) throw SETTLED(row);
  if(b.action==='answer_ask'&&!askView(row)?.choices.some(choice=>choice.key===b.choice)) throw new RuleError(400,'That question has no such choice.');
  const set=b.action==='answer_ask'?'answered_at=?,answer_key=?,answered_by=?':'dismissed_at=?,dismissed_by=?',values=b.action==='answer_ask'?[stamp,b.choice,actor]:[stamp,actor];
  try {
    const saved=await db.prepare(`UPDATE ${TABLE} SET ${set},settled_request_id=?,settled_hash=? WHERE id=? AND project_id=? AND ${OPEN} AND ${unused}${fenced}`).bind(...values,b.event_id,hash,b.ask_id,b.project_id,b.event_id,...fenceBinds).run();
    if(!saved.meta.changes) {
      const refused=await lost();if(refused) throw refused;
      const after=await find();if(after&&same(after)) return reply(after,true);
      throw after&&(after.answered_at||after.dismissed_at)?SETTLED(after):new RuleError(409,'The rollout stage changed while this answer was being saved. Reload, then send it again.');
    }
  } catch(error) {
    const raced=error instanceof RuleError?null:await holder(b.event_id).catch(()=>null);
    if(!raced) throw error;
    if(!same(raced)) throw new RuleError(409,USED);
    return reply(raced,true);
  }
  return reply((await find())||row,false);
}
