import {z} from 'zod';
import {database} from '../../lib/db';
import {RuleError,issueWords,type Role} from '../../lib/production-line/model';
import {unsafeText} from '../../lib/production-line/evidence';
import {unprintable} from '../../lib/production-line/gate';
import {rolloutFence,type Rollout} from './rollout-store';

import {LESSON_LIMITS,LESSON_FAMILIES,familyOf,foldLessons,type Lesson,type LessonFamily} from '../../lib/production-line/lessons';
export type {Lesson,LessonFamily};

// The owner's standing lessons, in his own words. A lesson is kept, reworded or retired only by his own act on the signed-in page: the route takes the three
// actions from that page alone, in the real workspace of a commercial at review, and the relay holds no builder for any of them. Rows are append-only and keyed
// by request ID, so the same request sent twice is one row. A lesson belongs to no commercial's workflow record: writing one moves no revision, changes no step
// and refuses nothing anywhere. It reaches a commercial's session only where he turned "Send my lessons to this session" on for that commercial.
export const lessonActions:ReadonlySet<unknown>=new Set(['add_lesson','revise_lesson','retire_lesson']);
type Row={id:string;project_id:string;request_hash:string;actor:string;kind:string;lesson_id:string;number:number|null;words:string|null;rule:string|null;scope:string|null;family:string|null;from_ref:string|null;created_at:string};
const COLUMNS='id,project_id,request_hash,actor,kind,lesson_id,number,words,rule,scope,family,from_ref,created_at',TABLE='production_line_lessons';
// Lessons are kept from the real workspace only, and its request IDs live in these tables.
const LINES='production_lines',EVENTS='production_line_events',USED='That request ID was already used for a different action';
const noTable=(error:unknown)=>error instanceof Error&&/no such table/i.test(error.message);
const NOT_READY='This release has not finished setting up storage for lessons, so none can be kept yet. Nothing was saved.';
const FULL=(every:boolean)=>every?`${LESSON_LIMITS.all} lessons for every commercial are in force. Retire one first.`:`${LESSON_LIMITS.per_commercial} lessons for this commercial alone are in force. Retire one first.`;
const isObject=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);

// A lesson in force is one that was added and not retired. Its scope is the last one he gave it.
const ACTIVE=`a.kind='add' AND NOT EXISTS (SELECT 1 FROM ${TABLE} r WHERE r.kind='retire' AND r.lesson_id=a.lesson_id)`;
const SCOPE=`COALESCE((SELECT v.scope FROM ${TABLE} v WHERE v.kind='revise' AND v.lesson_id=a.lesson_id AND v.scope IS NOT NULL ORDER BY v.created_at DESC,v.rowid DESC LIMIT 1),a.scope)`;
const IN_FORCE=`(SELECT COUNT(*) FROM ${TABLE} a WHERE ${ACTIVE} AND ${SCOPE}=?)`;
const limitFor=(scope:string)=>scope==='all'?LESSON_LIMITS.all:LESSON_LIMITS.per_commercial;

async function rows():Promise<Row[]> {
  try {return (await database().prepare(`SELECT ${COLUMNS} FROM ${TABLE} ORDER BY created_at,rowid`).all<Row>()).results;}
  catch(error) {if(noTable(error)) return [];throw error;}
}
// What one commercial's page reads: every lesson for every commercial and every lesson for this commercial alone, retired ones included with the time they ended.
// A lesson kept for another commercial alone is never listed here. A database that has not received the table yet has none.
export const lessonsOf=(all:Row[],projectId:string):Lesson[]=>foldLessons(all).filter(lesson=>lesson.scope==='all'||lesson.scope===projectId);
export async function lessonsFor(projectId:string):Promise<Lesson[]> {return lessonsOf(await rows(),projectId);}
// How many rows the table holds. Rows are only ever added, so the number moves with every lesson kept, reworded or retired, and never otherwise.
export async function lessonsRevision():Promise<number> {
  try {return (await database().prepare(`SELECT COUNT(*) AS n FROM ${TABLE}`).first<{n:number}>())?.n??0;}
  catch(error) {if(noTable(error)) return 0;throw error;}
}
// Whether a request ID was saved as a lesson row, for the same lookup a caller makes after a lost reply.
export async function lessonReceipt(projectId:string,eventId:string,actor:string):Promise<{status:'committed';event_id:string;result:Record<string,unknown>}|null> {
  let row:{project_id:string;actor:string;lesson_id:string;n:number|null}|null;
  try {row=await database().prepare(`SELECT l.project_id,l.actor,l.lesson_id,(SELECT a.number FROM ${TABLE} a WHERE a.kind='add' AND a.lesson_id=l.lesson_id) AS n FROM ${TABLE} l WHERE l.id=?`).bind(eventId).first<{project_id:string;actor:string;lesson_id:string;n:number|null}>();}
  catch(error) {if(noTable(error)) return null;throw error;}
  if(!row) return null;
  if(row.project_id!==projectId||row.actor!==actor) throw new RuleError(404,'Saved request not found');
  return {status:'committed',event_id:eventId,result:{lesson_id:row.lesson_id,n:row.n}};
}

// One plain line in his own words. A line break he typed becomes a space, since a lesson is printed on one line in a session's terminal; nothing else is touched.
// A URL, a local path or a credential shape is refused, and so is a character that draws nothing: he then adds the lesson in his own shorter words.
const oneLine=(value:string)=>value.replace(/\s*[\r\n\t]+\s*/g,' ').trim();
function lessonWords(raw:string,max:number,what:string):string {
  const said=oneLine(raw);
  if(!said) throw new RuleError(400,what+' has no words to keep.');
  if(said.length>max) throw new RuleError(400,`${what} is ${said.length} characters and a lesson holds ${max}. Add it in your own shorter words.`);
  if(unsafeText(said,max)||unprintable(said)) throw new RuleError(400,what+' holds a URL, a local path, an access credential or a character that cannot be printed. Add it in your own shorter words.');
  return said;
}
// expected_revision is accepted and never used: a lesson belongs to no line revision.
const common={project_id:z.string(),mode:z.literal('pilot'),event_id:z.string().min(1).max(160),expected_revision:z.number().int().nonnegative().optional()};
const from=z.union([z.object({note_id:z.string().min(1).max(160)}).strict(),z.object({decision_id:z.string().min(1).max(160)}).strict(),z.object({card_decision_id:z.string().min(1).max(160),line:z.number().int().min(0).max(5)}).strict()]);
const scope=z.enum(['all','this']),family=z.enum(LESSON_FAMILIES),lessonId=z.string().min(1).max(120);
const schemas={
  add_lesson:z.object({...common,action:z.literal('add_lesson'),from:from.optional(),words:z.string().max(4000).optional(),family:family.optional(),scope:scope.optional(),rule:z.string().max(1000).optional()}).strict(),
  revise_lesson:z.object({...common,action:z.literal('revise_lesson'),lesson_id:lessonId,rule:z.string().max(1000).nullable().optional(),scope:scope.optional(),family:family.optional()}).strict(),
  retire_lesson:z.object({...common,action:z.literal('retire_lesson'),lesson_id:lessonId}).strict()
};
// The role of the step a note sits on, read from the step's id alone, so a note at a shot that has since left the shot list is still kept. A step that
// cannot be told is read as the full cut, which is picture and sound, so its lesson starts as one for any of it.
const ROLES:readonly Role[]=['script','scene','voice','animatic','frame','reference','clip','music','endcard','final'];
const roleOf=(nodeId:unknown):Role=>{const named=typeof nodeId==='string'?nodeId.includes(':')?nodeId.slice(nodeId.lastIndexOf(':')+1):nodeId:'';return ROLES.find(role=>role===named)||'final';};
// Where a lesson came from: a few words for a person, then the one thing it was kept from, which is what holds a note to one lesson.
const sourceOf=(words:string,tail:string)=>{const room=LESSON_LIMITS.from-tail.length-3;if(room<0) throw new RuleError(400,'That cannot be kept as a lesson from where it is. Add it in your own words.');return (room>0&&words?words.slice(0,room)+' · ':'')+tail;};
type Source={words:string;family:LessonFamily;from_ref:string;tail:string};
// A lesson kept from one of his notes takes the note's own text on the server, so the page sends no words. Only a note, a request for changes or a line on a
// shot card that this account wrote is kept.
async function sourceFor(projectId:string,actor:string,named:z.infer<typeof from>):Promise<Source> {
  const stored=await database().prepare(`SELECT data FROM ${LINES} WHERE project_id=?`).bind(projectId).first<{data:string}>(),line:Record<string,unknown>=stored?JSON.parse(stored.data):{};
  const list=(value:unknown):Record<string,unknown>[]=>Array.isArray(value)?value.filter(isObject):[],versions=list(line.versions),NOT_HIS='Only a note you wrote yourself is kept as a lesson.';
  const where=(nodeId:unknown,versionId:unknown)=>{const version=versions.find(v=>v.id===versionId);return (typeof nodeId==='string'?nodeId:'a step')+(version&&typeof version.number==='number'?' v'+version.number:'');};
  if('note_id' in named) {
    const note=list(line.notes).find(n=>n.id===named.note_id);if(!note||typeof note.text!=='string') throw new RuleError(404,'That note was not found in this commercial.');
    if(note.created_by!==actor) throw new RuleError(403,NOT_HIS);
    const tail='note:'+named.note_id;return {words:lessonWords(note.text,LESSON_LIMITS.words,'That note'),family:familyOf(roleOf(note.node_id)),tail,from_ref:sourceOf('Note on '+where(note.node_id,note.version_id),tail)};
  }
  if('decision_id' in named) {
    const decision=list(line.decisions).find(d=>d.id===named.decision_id);if(!decision||typeof decision.note!=='string') throw new RuleError(404,'That decision was not found in this commercial.');
    if(decision.actor!==actor) throw new RuleError(403,NOT_HIS);
    const version=versions.find(v=>v.id===decision.version_id),tail='decision:'+named.decision_id;
    return {words:lessonWords(decision.note,LESSON_LIMITS.words,'That decision'),family:familyOf(roleOf(version?.node_id)),tail,from_ref:sourceOf('Your words on '+where(version?.node_id,decision.version_id),tail)};
  }
  for(const [shotId,entry] of Object.entries(isObject(line.cards)?line.cards:{})) {
    const decision=list(isObject(entry)?entry.decisions:null).find(d=>d.id===named.card_decision_id);if(!decision) continue;
    if(decision.actor!==actor) throw new RuleError(403,NOT_HIS);
    const said=list(decision.lines)[named.line],card=list(isObject(entry)?entry.versions:null).find(v=>v.id===decision.card_id);
    if(!said||typeof said.text!=='string') throw new RuleError(404,'That line was not found on the card decision.');
    const tail='card:'+named.card_decision_id+'#'+named.line;
    return {words:lessonWords(said.text,LESSON_LIMITS.words,'That line'),family:familyOf('card'),tail,from_ref:sourceOf('Your line on the card of shot '+shotId+(card&&typeof card.number==='number'?' v'+card.number:''),tail)};
  }
  throw new RuleError(404,'That card decision was not found in this commercial.');
}

export async function recordLesson(raw:Record<string,unknown>,hash:string,actor:string,rollout:Rollout,now:number=Date.now()) {
  const schema=schemas[raw.action as keyof typeof schemas];if(!schema) throw new RuleError(400,'Unknown production action');
  const parsed=schema.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,db=database(),find=()=>db.prepare(`SELECT ${COLUMNS} FROM ${TABLE} WHERE id=?`).bind(b.event_id).first<Row>();
  const reply=async(row:Row,duplicate:boolean)=>{const all=await rows(),lesson=foldLessons(all).find(l=>l.id===row.lesson_id);return {...(duplicate?{duplicate:true}:{}),lesson_id:row.lesson_id,n:lesson?.n??row.number??null,lessons:lessonsOf(all,b.project_id),server_time:new Date().toISOString()};};
  const same=(row:Row)=>row.project_id===b.project_id&&row.actor===actor&&row.request_hash===hash;
  let prior:Row|null;try {prior=await find();} catch(error) {if(noTable(error)) throw new RuleError(503,NOT_READY);throw error;}
  if(prior) {if(!same(prior)) throw new RuleError(409,USED);return reply(prior,true);}
  const stamp=new Date(now).toISOString(),fence=rolloutFence(rollout),fenced=fence?' AND '+fence.sql:'',fenceBinds=fence?fence.binds:[];
  const lessons=foldLessons(await rows()),known=(id:string)=>{const lesson=lessons.find(l=>l.id===id&&(l.scope==='all'||l.scope===b.project_id));if(!lesson) throw new RuleError(404,'That lesson was not found.');if(lesson.retired_at) throw new RuleError(409,'Lesson '+lesson.n+' was already retired.');return lesson;};
  let row:Row,statement:D1PreparedStatement,why:()=>Promise<RuleError|null>;
  if(b.action==='add_lesson') {
    if((b.from===undefined)===(b.words===undefined)) throw new RuleError(400,'Keep a lesson from one of your notes, or type its words. Give one of the two.');
    if(b.from!==undefined&&b.family!==undefined) throw new RuleError(400,'A lesson kept from a note takes the kind of the step the note is on. Change it afterwards if it is for something else.');
    const source:Source|null=b.from?await sourceFor(b.project_id,actor,b.from):null,words=source?source.words:lessonWords(b.words as string,LESSON_LIMITS.words,'A lesson');
    const rule=b.rule===undefined||!oneLine(b.rule)?null:lessonWords(b.rule,LESSON_LIMITS.rule,'Take 3 line'),kept=b.scope==='this'?b.project_id:'all';
    row={id:b.event_id,project_id:b.project_id,request_hash:hash,actor,kind:'add',lesson_id:crypto.randomUUID(),number:null,words,rule,scope:kept,family:source?source.family:b.family??'any',from_ref:source?source.from_ref:null,created_at:stamp};
    // The number is the next one, taken inside the insert, and so are the three tests: no write to a commercial holds this ID, fewer lessons are in force than
    // the scope takes, and the note is not already a lesson in force. No second tab and no cancellation can slip in between.
    const tail=source?.tail??null,taken=`EXISTS (SELECT 1 FROM ${TABLE} a WHERE ${ACTIVE} AND a.from_ref IS NOT NULL AND substr(a.from_ref,-length(?))=?)`;
    statement=db.prepare(`INSERT INTO ${TABLE} (${COLUMNS}) SELECT ?,?,?,?,?,?,(SELECT COALESCE(MAX(number),0)+1 FROM ${TABLE} WHERE kind='add'),?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM ${EVENTS} WHERE id=?) AND ${IN_FORCE}<? AND (? IS NULL OR NOT ${taken})${fenced}`).bind(row.id,row.project_id,row.request_hash,row.actor,row.kind,row.lesson_id,row.words,row.rule,row.scope,row.family,row.from_ref,row.created_at,row.id,kept,limitFor(kept),tail,tail??'',tail??'',...fenceBinds);
    why=async()=>{
      if(tail) {const twin=foldLessons(await rows()).find(l=>!l.retired_at&&!!l.from?.endsWith(tail));if(twin) return new RuleError(409,'That is already kept as Lesson '+twin.n+'.');}
      const inForce=await db.prepare(`SELECT ${IN_FORCE} AS n`).bind(kept).first<{n:number}>();
      return (inForce?.n??0)>=limitFor(kept)?new RuleError(422,FULL(kept==='all')):null;
    };
  } else if(b.action==='revise_lesson') {
    const lesson=known(b.lesson_id),rule=b.rule===undefined?null:b.rule===null||!oneLine(b.rule)?'':lessonWords(b.rule,LESSON_LIMITS.rule,'Take 3 line'),kept=b.scope===undefined?null:b.scope==='this'?b.project_id:'all';
    // A column left empty stays as it was, and a rule line of no characters takes the shorter line away again.
    const changes={rule:rule!==null&&(rule||null)!==lesson.rule?rule:null,scope:kept!==null&&kept!==lesson.scope?kept:null,family:b.family!==undefined&&b.family!==lesson.family?b.family:null};
    if(changes.rule===null&&changes.scope===null&&changes.family===null) throw new RuleError(409,'Lesson '+lesson.n+' already reads that way. Nothing was changed.');
    row={id:b.event_id,project_id:b.project_id,request_hash:hash,actor,kind:'revise',lesson_id:lesson.id,number:null,words:null,rule:changes.rule,scope:changes.scope,family:changes.family,from_ref:null,created_at:stamp};
    statement=db.prepare(`INSERT INTO ${TABLE} (${COLUMNS}) SELECT ?,?,?,?,?,?,NULL,NULL,?,?,?,NULL,? WHERE NOT EXISTS (SELECT 1 FROM ${EVENTS} WHERE id=?) AND NOT EXISTS (SELECT 1 FROM ${TABLE} r WHERE r.kind='retire' AND r.lesson_id=?) AND (? IS NULL OR ${IN_FORCE}<?)${fenced}`).bind(row.id,row.project_id,row.request_hash,row.actor,row.kind,row.lesson_id,row.rule,row.scope,row.family,row.created_at,row.id,row.lesson_id,changes.scope,changes.scope??'',changes.scope?limitFor(changes.scope):0,...fenceBinds);
    why=async()=>{
      if(await db.prepare(`SELECT 1 AS n FROM ${TABLE} WHERE kind='retire' AND lesson_id=?`).bind(lesson.id).first()) return new RuleError(409,'Lesson '+lesson.n+' was already retired.');
      if(!changes.scope) return null;
      const inForce=await db.prepare(`SELECT ${IN_FORCE} AS n`).bind(changes.scope).first<{n:number}>();
      return (inForce?.n??0)>=limitFor(changes.scope)?new RuleError(422,FULL(changes.scope==='all')):null;
    };
  } else {
    const lesson=known(b.lesson_id);
    row={id:b.event_id,project_id:b.project_id,request_hash:hash,actor,kind:'retire',lesson_id:lesson.id,number:null,words:null,rule:null,scope:null,family:null,from_ref:null,created_at:stamp};
    statement=db.prepare(`INSERT INTO ${TABLE} (${COLUMNS}) SELECT ?,?,?,?,?,?,NULL,NULL,NULL,NULL,NULL,NULL,? WHERE NOT EXISTS (SELECT 1 FROM ${EVENTS} WHERE id=?) AND NOT EXISTS (SELECT 1 FROM ${TABLE} r WHERE r.kind='retire' AND r.lesson_id=?)${fenced}`).bind(row.id,row.project_id,row.request_hash,row.actor,row.kind,row.lesson_id,row.created_at,row.id,row.lesson_id,...fenceBinds);
    why=async()=>await db.prepare(`SELECT 1 AS n FROM ${TABLE} WHERE kind='retire' AND lesson_id=?`).bind(lesson.id).first()?new RuleError(409,'Lesson '+lesson.n+' was already retired.'):null;
  }
  try {
    const saved=await statement.run();
    if(!saved.meta.changes) {
      const used=await db.prepare(`SELECT kind FROM ${EVENTS} WHERE id=?`).bind(row.id).first<{kind:string}>();
      if(used) throw new RuleError(409,used.kind==='cancelled'?'This request was cancelled. Reload and review before starting a new action.':USED);
      throw await why()||new RuleError(409,'The rollout stage changed while this lesson was being saved. Reload, then send it again.');
    }
  } catch(error) {
    // A second copy of this exact request may have been saved first, and a lesson is retired once whichever tab asked.
    const raced=error instanceof RuleError?null:await find().catch(()=>null);
    if(!raced) {if(!(error instanceof RuleError)&&error instanceof Error&&/UNIQUE constraint/i.test(error.message)) throw await why()||new RuleError(409,'Another lesson was saved in the same instant. Send this one again.');throw error;}
    if(!same(raced)) throw new RuleError(409,USED);
    return reply(raced,true);
  }
  return reply((await find())||row,false);
}
