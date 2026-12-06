import {z} from 'zod';
import {database} from '../../lib/db';
import {RuleError,issueWords} from '../../lib/production-line/model';
import {DEFAULT_ACCOUNTS,validateReading,parseReadingFile,meterFor,type Reading} from '../../lib/production-line/accounts';
import {rolloutFence,type Rollout} from './rollout-store';

// What each Higgsfield account was last seen to hold. A reading is a report: the owner types a balance on the page, or
// the relay carries in the file a session wrote straight after its own balance read. It is never a reservation or spend
// authority, it never touches a commercial's workflow record, and it moves no revision. Rows are append-only and keyed
// by request ID, so the same report sent twice is one row.
export const accountActions:ReadonlySet<unknown>=new Set(['record_account_reading','relay_account_reading']);
type Row={id:string;project_id:string;request_hash:string;actor:string;account_id:string;amount_minor:number;scale:number;plan:string|null;observed_at:string;reported_by:string;source:string};
const COLUMNS='id,project_id,request_hash,actor,account_id,amount_minor,scale,plan,observed_at,reported_by,source',TABLE='production_line_account_readings';
// Readings are saved from the real workspace only, and its request IDs live in this table.
const EVENTS='production_line_events',USED='That request ID was already used for a different action';
// A database that has not received the table yet has no readings to show and can save none.
const noTable=(error:unknown)=>error instanceof Error&&/no such table/i.test(error.message);
const NOT_READY='This release has not finished setting up account storage, so no reading can be saved yet. Nothing was saved.';
const isObject=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
// Exactly the fields of a reading and nothing else: the meter passes over a row that carries any other key.
const readingOf=(row:Row):Reading=>({account_id:row.account_id,credits:{amount_minor:row.amount_minor,scale:row.scale},...(row.plan?{plan:row.plan}:{}),observed_at:row.observed_at,reported_by:row.reported_by,source:row.source as Reading['source']});

// The newest reading of each account, across every commercial, chosen by the meter's own rule so the page and the server never disagree on a tie.
export async function latestAccountReadings(now:number=Date.now()):Promise<Reading[]> {
  let rows:Row[];
  // The meter reads the listed accounts only, so each is asked for its newest reading by itself, a couple of rows each over the account's index (builder
  // request #34): the same rows the one GROUP BY over every reading returned for them, ties included.
  const newest=`SELECT ${COLUMNS} FROM ${TABLE} WHERE account_id=? AND observed_at=(SELECT MAX(observed_at) FROM ${TABLE} WHERE account_id=?)`;
  try {rows=(await database().prepare(DEFAULT_ACCOUNTS.map(()=>newest).join(' UNION ALL ')).bind(...DEFAULT_ACCOUNTS.flatMap(account=>[account.id,account.id])).all<Row>()).results;}
  catch(error) {if(noTable(error)) return [];throw error;}
  return meterFor(DEFAULT_ACCOUNTS,rows.map(readingOf),now).flatMap(row=>row.reading?[row.reading]:[]);
}
// Whether a request ID was saved as a reading, for the same lookup a caller makes after a lost reply.
export async function accountReceipt(projectId:string,eventId:string,actor:string):Promise<{status:'committed';event_id:string;result:Record<string,unknown>}|null> {
  let row:{project_id:string;actor:string}|null;
  try {row=await database().prepare(`SELECT project_id,actor FROM ${TABLE} WHERE id=?`).bind(eventId).first<{project_id:string;actor:string}>();}
  catch(error) {if(noTable(error)) return null;throw error;}
  if(!row) return null;
  if(row.project_id!==projectId||row.actor!==actor) throw new RuleError(404,'Saved request not found');
  return {status:'committed',event_id:eventId,result:{reading_id:eventId}};
}

// expected_revision is accepted and never used: a reading does not belong to a line revision.
const common={project_id:z.string(),mode:z.literal('pilot'),event_id:z.string().min(1).max(160),expected_revision:z.number().int().nonnegative().optional()};
const schemas={
  record_account_reading:z.object({...common,action:z.literal('record_account_reading'),account_id:z.unknown(),credits:z.unknown(),plan:z.unknown()}).strict(),
  relay_account_reading:z.object({...common,action:z.literal('relay_account_reading'),reading:z.unknown()}).strict()
};
// A balance the owner typed. Its time is the moment the server saves it, and it is always his.
function typed(b:{account_id?:unknown;credits?:unknown;plan?:unknown},now:number):{reading:unknown;errors:string[]} {
  const reading={account_id:b.account_id,credits:b.credits,...(b.plan===undefined||b.plan===null||b.plan===''?{}:{plan:b.plan}),observed_at:new Date(now).toISOString(),reported_by:'owner',source:'typed'};
  return {reading,errors:validateReading(reading,DEFAULT_ACCOUNTS,now)};
}
// What a session's reading file says, as the relay carried it: the reading itself, or the file as written. Either way it
// must be this commercial's own session reporting a balance it read, and it passes every rule a reading passes.
function relayed(raw:unknown,projectId:string,now:number):{reading:unknown;errors:string[]} {
  if(typeof raw==='string'||(isObject(raw)&&Object.prototype.hasOwnProperty.call(raw,'format'))) {
    const made=parseReadingFile(typeof raw==='string'?raw:JSON.stringify(raw),{now,commercial:projectId});
    return made.ok?{reading:made.reading,errors:[]}:{reading:null,errors:made.errors};
  }
  // A file writes "no plan" as null; a reading leaves the field out.
  if(isObject(raw)&&raw.plan===null) {const {plan:_none,...rest}=raw;void _none;raw=rest;}
  const errors=validateReading(raw,DEFAULT_ACCOUNTS,now);
  if(isObject(raw)&&raw.source!=='balance_read') errors.push('A session reports a balance it read from its own account. A typed balance is entered by the owner on the page');
  if(isObject(raw)&&typeof raw.reported_by==='string'&&raw.reported_by.startsWith('session:')&&raw.reported_by!=='session:'+projectId) errors.push('This reading is reported by the session of another commercial');
  return {reading:raw,errors:[...new Set(errors)]};
}
export async function recordAccountReading(raw:Record<string,unknown>,hash:string,actor:string,rollout:Rollout,now:number=Date.now()) {
  const schema=schemas[raw.action as keyof typeof schemas];if(!schema) throw new RuleError(400,'Unknown production action');
  const parsed=schema.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,db=database(),find=()=>db.prepare(`SELECT ${COLUMNS} FROM ${TABLE} WHERE id=?`).bind(b.event_id).first<Row>();
  const reply=async(row:Row,duplicate:boolean)=>({...(duplicate?{duplicate:true}:{}),reading_id:row.id,reading:readingOf(row),account_readings:await latestAccountReadings(),server_time:new Date().toISOString()});
  const same=(row:Row)=>row.project_id===b.project_id&&row.actor===actor&&row.request_hash===hash;
  let prior:Row|null;try {prior=await find();} catch(error) {if(noTable(error)) throw new RuleError(503,NOT_READY);throw error;}
  if(prior) {if(!same(prior)) throw new RuleError(409,USED);return reply(prior,true);}
  const {reading,errors}=b.action==='record_account_reading'?typed(b,now):relayed(b.reading,b.project_id,now);
  if(errors.length) throw new RuleError(400,errors.join('; '));
  const r=reading as Reading,stamp=new Date(now).toISOString();
  // Times are stored in one form, so the newest reading of an account is also the last in text order. A session's clock may run a few minutes ahead of the
  // server's. Its reading is kept as of the moment it arrived at the latest, so it never outranks a balance the owner types afterwards.
  const row:Row={id:b.event_id,project_id:b.project_id,request_hash:hash,actor,account_id:r.account_id,amount_minor:r.credits.amount_minor,scale:r.credits.scale,plan:r.plan??null,observed_at:new Date(Math.min(Date.parse(r.observed_at),now)).toISOString(),reported_by:r.reported_by,source:r.source};
  // Saved only while the commercial is still at the stage this request was accepted under, and only under a request ID that no write to a commercial
  // holds: one ID names one request, so a cancelled ID never saves a reading. The test is part of the insert itself, so no cancellation can slip in between.
  const fence=rolloutFence(rollout);
  try {
    const saved=await db.prepare(`INSERT INTO ${TABLE} (${COLUMNS},unit,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM ${EVENTS} WHERE id=?)${fence?' AND '+fence.sql:''}`).bind(row.id,row.project_id,row.request_hash,row.actor,row.account_id,row.amount_minor,row.scale,row.plan,row.observed_at,row.reported_by,row.source,'HF',stamp,row.id,...(fence?fence.binds:[])).run();
    if(!saved.meta.changes) {
      const used=await db.prepare(`SELECT kind FROM ${EVENTS} WHERE id=?`).bind(row.id).first<{kind:string}>();
      if(used) throw new RuleError(409,used.kind==='cancelled'?'This request was cancelled. Reload and review before starting a new action.':USED);
      throw new RuleError(409,'The rollout stage changed while this reading was being saved. Reload, then send it again.');
    }
  } catch(error) {
    // A second copy of this exact request may have been saved first.
    const raced=error instanceof RuleError?null:await find().catch(()=>null);
    if(!raced) throw error;
    if(!same(raced)) throw new RuleError(409,USED);
    return reply(raced,true);
  }
  return reply(row,false);
}
