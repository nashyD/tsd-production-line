import {z} from 'zod';
import {sqlDatabase} from '../../lib/storage/sql';
import {RuleError,issueWords} from '../../lib/production-line/model';
import {useRegistered,registeredPolicy,policyFor,deliveredOf,DELIVERED_TAP_WORDS,type ProjectPolicy,type Delivered} from '../../lib/production-line/rollout';
import {validateDraft,linesFault,REGISTRATION_LIMITS,UUID,CLOSE_AS,type RegistrationDraft,type RegistrationState,type RegistrationView} from '../../lib/production-line/registrations';
import {databaseBlocked} from '../../lib/production-line/database-words';

// REGISTERING A COMMERCIAL WITHOUT A RELEASE. One row for each version of a draft: what a session drafted on the owner's words (carried as the
// act draft_registration by the link of a commercial its token holds), the id the Site gave the new commercial, the commercial it came through, the Mac that
// drafted it, and his own decision on it. A draft gates nothing. Only his own signed-in tap approves one, and an approved row is read beside PROJECT_POLICY.
// server/production-line/registration-store.ts creates the table if it is missing, as the acts table does, so a copy that skipped migration 0018 still works.
let ready:Promise<void>|null=null;
const TABLE='production_line_registrations';
const COLUMNS='project_id TEXT NOT NULL, version INTEGER NOT NULL, state TEXT NOT NULL, draft TEXT NOT NULL, his_words TEXT NOT NULL, said_at TEXT NOT NULL, via TEXT NOT NULL, token_id TEXT, drafted_by TEXT NOT NULL, drafted_label TEXT NOT NULL, drafted_at TEXT NOT NULL, request_id TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL, decided_by TEXT, decided_at TEXT, lines TEXT, decided_request_id TEXT UNIQUE, closed_by TEXT, closed_at TEXT, closed_request_id TEXT, closed_hash TEXT, decided_hash TEXT, PRIMARY KEY (project_id, version)';
async function table(){ready??=sqlDatabase().exec('CREATE TABLE IF NOT EXISTS '+TABLE+' ('+COLUMNS+');CREATE INDEX IF NOT EXISTS production_line_registrations_via ON '+TABLE+' (via,state);CREATE INDEX IF NOT EXISTS production_line_registrations_state ON '+TABLE+' (state,drafted_at);CREATE UNIQUE INDEX IF NOT EXISTS production_line_registrations_closed ON '+TABLE+' (closed_request_id);').then(()=>undefined);await ready;}
type Row={project_id:string;version:number;state:RegistrationState;draft:string;his_words:string;said_at:string;via:string;token_id:string|null;drafted_by:string;drafted_label:string;drafted_at:string;request_id:string;request_hash:string;decided_by:string|null;decided_at:string|null;lines:string|null;decided_request_id:string|null;decided_hash:string|null;closed_by?:string|null;closed_at?:string|null;closed_request_id?:string|null;closed_hash?:string|null};
const view=(row:Row):RegistrationView=>({project_id:row.project_id,version:row.version,state:row.state,draft:JSON.parse(row.draft) as RegistrationDraft,his_words:row.his_words,said_at:row.said_at,via:row.via,drafted_by:row.drafted_label,drafted_at:row.drafted_at,decided_by:row.decided_by,decided_at:row.decided_at,lines:row.lines?JSON.parse(row.lines) as string[]:[],closed_at:row.closed_at??null});
// The newest version of a draft is the one that stands. A row that is still a draft is always the newest of its commercial, since a revision is written only
// after he sent the one before back, so what waits on him is read from the state alone, by its index.
const NEWEST=`r.version=(SELECT MAX(v.version) FROM ${TABLE} v WHERE v.project_id=r.project_id)`;
const noTable=(error:unknown)=>error instanceof Error&&/no such table/i.test(error.message);

// THE REGISTERED COMMERCIALS, read once and kept by this server for a short while, so a request adds at most one statement and most add none. His approval
// reads them again at once on the server that took it; another server sees it within KEEP_MS.
export const KEEP_MS=15000;
// A commercial he marked Delivered stays listed and reads as delivered; one he took back is not listed at all. Each listed one's review
// starts at his approval while it has no stage row. A copy that has not had migration 0019 has no closed_at; it is read as null.
let kept:{at:number;policies:Record<string,ProjectPolicy>;delivered:Record<string,Delivered>}|null=null;
export async function loadRegistered(now:number=Date.now()):Promise<void>{
 if(kept&&now-kept.at<KEEP_MS){useRegistered(kept.policies,kept.delivered);return;}
 let rows:Row[]=[];
 try{rows=(await sqlDatabase().prepare(`SELECT * FROM ${TABLE} WHERE state IN ('approved','delivered')`).all<Row>()).results||[];}
 catch(error){if(databaseBlocked(error))throw error;if(!noTable(error)){if(kept)useRegistered(kept.policies,kept.delivered);return;}}
 const policies:Record<string,ProjectPolicy>={},delivered:Record<string,Delivered>={};
 for(const row of rows){
  const {draft}=validateDraft(JSON.parse(row.draft));if(!draft)continue;
  policies[row.project_id]=registeredPolicy(draft,row.his_words,row.said_at,row.decided_at);
  if(row.state==='delivered')delivered[row.project_id]={on:row.closed_at||row.decided_at||'',his_words:DELIVERED_TAP_WORDS};
 }
 kept={at:now,policies,delivered};useRegistered(policies,delivered);
}
export const forgetRegistered=()=>{kept=null;};

// What waits on him: every draft whose newest version is undecided, oldest first, for the home page.
export async function waitingRegistrations():Promise<RegistrationView[]>{
 try{await table();return ((await sqlDatabase().prepare(`SELECT * FROM ${TABLE} WHERE state='draft' ORDER BY drafted_at`).all<Row>()).results||[]).map(view);}
 catch(error){if(databaseBlocked(error))throw error;if(noTable(error))return [];throw error;}
}
// The drafts that came through one commercial, newest version of each, for the relay's tsdpl/registrations.json: a Mac's own drafts only when it asks.
export async function registrationsVia(via:string,tokenId:string|null):Promise<RegistrationView[]>{
 try{await table();return ((await sqlDatabase().prepare(`SELECT r.* FROM ${TABLE} r WHERE r.via=?${tokenId?' AND r.token_id=?':''} AND ${NEWEST} ORDER BY r.drafted_at`).bind(...(tokenId?[via,tokenId]:[via])).all<Row>()).results||[]).map(view);}
 catch(error){if(databaseBlocked(error))throw error;if(noTable(error))return [];throw error;}
}
// Whether a request ID was saved as a draft or a decision here, for the receipt a caller asks for after a lost reply.
export async function registrationReceipt(projectId:string,eventId:string,actor:string):Promise<{status:'committed';event_id:string;result:Record<string,unknown>}|null>{
 let row:Row|null=null;try{await table();row=await priorOf(eventId);}catch(error){if(databaseBlocked(error))throw error;if(noTable(error))return null;throw error;}
 if(!row)return null;
 const closing=row.closed_request_id===eventId,mine=row.request_id===eventId?row.drafted_by:closing?row.closed_by:row.decided_by;
 if((closing?row.project_id:row.via)!==projectId||mine!==actor)throw new RuleError(404,'Saved request not found');
 return {status:'committed',event_id:eventId,result:resultOf(row,eventId)};
}
const resultOf=(row:Row,eventId:string):Record<string,unknown>=>row.request_id===eventId?{registration_id:row.project_id,version:row.version,state:'draft'}:row.closed_request_id===eventId?{registration_id:row.project_id,version:row.version,state:row.state}:{registration_id:row.project_id,version:row.version,state:row.closed_request_id?'approved':row.state};
// The row a request ID was saved on, as a draft, a decision or a closing. A copy that has not had migration 0019 has no closed_request_id to look in.
async function priorOf(eventId:string):Promise<Row|null>{
 const db=sqlDatabase();
 try{return await db.prepare(`SELECT * FROM ${TABLE} WHERE request_id=? OR decided_request_id=? OR closed_request_id=?`).bind(eventId,eventId,eventId).first<Row>();}
 catch(error){if(error instanceof Error&&/no such column/i.test(error.message))return await db.prepare(`SELECT * FROM ${TABLE} WHERE request_id=? OR decided_request_id=?`).bind(eventId,eventId).first<Row>();throw error;}
}

export const registrationActions:ReadonlySet<unknown>=new Set(['draft_registration','withdraw_registration','decide_registration','close_registration']);
const common={project_id:z.string(),mode:z.literal('pilot'),event_id:z.string().min(1).max(160)};
const id=z.string().regex(UUID,'Name the draft by the id the Site gave it');
const schemas={
 draft_registration:z.object({...common,action:z.literal('draft_registration'),registration:z.unknown(),revises:id.nullable().optional()}).strict(),
 withdraw_registration:z.object({...common,action:z.literal('withdraw_registration'),registration_id:id}).strict(),
 decide_registration:z.object({...common,action:z.literal('decide_registration'),registration_id:id,version:z.number().int().min(1).max(99),decision:z.enum(['approved','changes_requested']),lines:z.array(z.string()).max(REGISTRATION_LIMITS.lines).optional()}).strict(),
 close_registration:z.object({...common,action:z.literal('close_registration'),version:z.number().int().min(1).max(99),as:z.enum(CLOSE_AS)}).strict(),
};
const USED='That request ID was already used for a different action';
export type Drafter={actor:string;label:string;token_id:string|null;his_words:string;said_at:string};
// A session's draft, or its withdrawal, on his words. by holds who carried it and the words it was done on; a draft from a Mac remembers that Mac's token.
export async function recordRegistration(raw:Record<string,unknown>,hash:string,by:Drafter,now:number=Date.now()):Promise<Record<string,unknown>>{
 const schema=schemas[raw.action as 'draft_registration'|'withdraw_registration'];if(!schema||raw.action==='decide_registration'||raw.action==='close_registration')throw new RuleError(400,'Unknown production action');
 const parsed=schema.safeParse(raw);if(!parsed.success)throw new RuleError(400,issueWords(parsed.error.issues));
 await table();const db=sqlDatabase(),stamp=new Date(now).toISOString(),b=parsed.data as Record<string,unknown>&{project_id:string;event_id:string};
 const prior=await priorOf(b.event_id);
 if(prior){const same=prior.closed_request_id!==b.event_id&&(prior.request_id===b.event_id?prior.request_hash:prior.decided_hash)===hash&&prior.via===b.project_id;if(!same)throw new RuleError(409,USED);return {duplicate:true,...resultOf(prior,b.event_id)};}
 const latest=async(projectId:string)=>db.prepare(`SELECT * FROM ${TABLE} WHERE project_id=? ORDER BY version DESC LIMIT 1`).bind(projectId).first<Row>();
 if(b.action==='withdraw_registration'){
  const row=await latest(String(b.registration_id));
  if(!row||row.via!==b.project_id)throw new RuleError(404,'That draft was not found in this commercial.');
  if(row.state!=='draft')throw new RuleError(409,row.state==='approved'||row.state==='delivered'?'He approved that commercial already, so it is not withdrawn. Nothing was changed.':'That draft is not waiting on him. Nothing was changed.');
  const saved=await db.prepare(`UPDATE ${TABLE} SET state='withdrawn',decided_by=?,decided_at=?,decided_request_id=?,decided_hash=? WHERE project_id=? AND version=? AND state='draft'`).bind(by.actor,stamp,b.event_id,hash,row.project_id,row.version).run();
  if(!saved.meta.changes)throw new RuleError(409,'That draft changed while this was being saved. Read it again.');
  return {registration_id:row.project_id,version:row.version,state:'withdrawn'};
 }
 const {draft,errors}=validateDraft(b.registration);if(!draft)throw new RuleError(400,errors.join('; ')+'. Nothing was saved.');
 const revises=typeof b.revises==='string'?b.revises:null;
 let projectId:string,version:number;
 if(revises){
  const row=await latest(revises);
  if(!row||row.via!==b.project_id)throw new RuleError(404,'The draft this revises was not found in this commercial.');
  if(row.state!=='changes_requested')throw new RuleError(409,row.state==='draft'?'That draft still waits on him. Withdraw it before sending another.':row.state==='approved'||row.state==='delivered'?'He approved that commercial already. Change it on its own page.':row.state==='taken_back'?'He took that commercial back. Send a new draft.':'That draft was withdrawn. Send a new one.');
  projectId=row.project_id;version=row.version+1;
 }else{
  const open=await db.prepare(`SELECT COUNT(*) AS n FROM ${TABLE} WHERE via=? AND state='draft'`).bind(b.project_id).first<{n:number}>();
  if(Number(open?.n||0)>=REGISTRATION_LIMITS.open_per_carrier)throw new RuleError(422,'This commercial already carries '+REGISTRATION_LIMITS.open_per_carrier+' drafts that wait on him. Wait for his decision before drafting another.');
  // The id is the Site's, never the session's, so a draft can never name a commercial that exists.
  do{projectId=crypto.randomUUID();}while(policyFor(projectId)||deliveredOf(projectId)||await db.prepare(`SELECT 1 FROM ${TABLE} WHERE project_id=?`).bind(projectId).first());
  version=1;
 }
 try{
  await db.prepare(`INSERT INTO ${TABLE} (project_id,version,state,draft,his_words,said_at,via,token_id,drafted_by,drafted_label,drafted_at,request_id,request_hash) VALUES (?,?,'draft',?,?,?,?,?,?,?,?,?,?)`)
   .bind(projectId,version,JSON.stringify(draft),by.his_words,by.said_at,b.project_id,by.token_id,by.actor,by.label,stamp,b.event_id,hash).run();
 }catch(error){
  const raced=await db.prepare(`SELECT * FROM ${TABLE} WHERE request_id=?`).bind(b.event_id).first<Row>().catch(()=>null);
  if(raced&&raced.request_hash===hash)return {duplicate:true,...resultOf(raced,b.event_id)};
  if(raced)throw new RuleError(409,USED);
  throw error;
 }
 return {registration_id:projectId,version,state:'draft'};
}
// His own decision on a draft, from his signed-in page: approve it, or send it back with his lines. On his approval the commercial is listed from that moment
// and opens in review, and the Mac that drafted it may link to it with its own token. It approves no file and moves no other commercial.
export async function decideRegistration(raw:Record<string,unknown>,hash:string,actor:string,now:number=Date.now()):Promise<Record<string,unknown>>{
 const parsed=schemas.decide_registration.safeParse(raw);if(!parsed.success)throw new RuleError(400,issueWords(parsed.error.issues));
 await table();const b=parsed.data,db=sqlDatabase(),stamp=new Date(now).toISOString();
 const prior=await priorOf(b.event_id);
 if(prior){if(prior.decided_request_id!==b.event_id||prior.decided_hash!==hash||prior.decided_by!==actor)throw new RuleError(409,USED);return {duplicate:true,...resultOf(prior,b.event_id),registrations:await waitingRegistrations()};}
 if(b.decision==='changes_requested'){const why=linesFault(b.lines);if(why)throw new RuleError(400,why+'. Nothing was saved.');}
 else if(b.lines!==undefined&&b.lines.length)throw new RuleError(400,'Lines are given when asking for changes.');
 const row=await db.prepare(`SELECT * FROM ${TABLE} WHERE project_id=? ORDER BY version DESC LIMIT 1`).bind(b.registration_id).first<Row>();
 if(!row||row.via!==b.project_id)throw new RuleError(404,'That draft was not found in this commercial.');
 if(row.version!==b.version)throw new RuleError(409,'A newer draft of this commercial came in. Read it before deciding.');
 if(row.state!=='draft')throw new RuleError(409,row.state==='approved'||row.state==='delivered'||row.state==='taken_back'?'You decided this commercial already. Nothing was changed.':row.state==='withdrawn'?'The session withdrew this draft. Nothing was changed.':'You sent this draft back already. Nothing was changed.');
 if(b.decision==='approved'&&(policyFor(row.project_id)||deliveredOf(row.project_id)))throw new RuleError(409,'A commercial with this id is already on the line. Nothing was changed.');
 const decide=db.prepare(`UPDATE ${TABLE} SET state=?,decided_by=?,decided_at=?,lines=?,decided_request_id=?,decided_hash=? WHERE project_id=? AND version=? AND state='draft'`).bind(b.decision,actor,stamp,b.decision==='changes_requested'?JSON.stringify(b.lines):null,b.event_id,hash,row.project_id,row.version);
 // The Mac that drafted it may work on it: its own token, if still good, names the new commercial too. Nothing else about that token changes.
 const token=b.decision==='approved'&&row.token_id?await db.prepare('SELECT projects FROM production_line_link_tokens WHERE id=? AND revoked_at IS NULL').bind(row.token_id).first<{projects:string}>().catch(()=>null):null;
 const projects=token?[...new Set([...(JSON.parse(token.projects) as string[]),row.project_id])]:null;
 const results=await db.batch([decide,...(projects?[db.prepare('UPDATE production_line_link_tokens SET projects=? WHERE id=? AND revoked_at IS NULL').bind(JSON.stringify(projects),row.token_id)]:[])]);
 if(!results[0]?.meta?.changes)throw new RuleError(409,'This draft changed while your decision was being saved. Read it again.');
 if(b.decision==='approved'){forgetRegistered();await loadRegistered(now);}
 return {registration_id:row.project_id,version:row.version,state:b.decision,...(projects?{linked_mac:row.drafted_label}:{}),registrations:await waitingRegistrations()};
}

// TAKING A COMMERCIAL BACK, OR MARKING IT DELIVERED. His own tap on the commercial's page, for one he approved on the Site. Taken back,
// it leaves the list and every Mac token that names it loses it; its record, its project and this row stay. That is only while nothing was offered on it, and
// the same statement that takes it back checks so, so an offer that lands at that moment wins. Delivered, it stays listed and reads as delivered: off review,
// every write refused, its record there to read.
const NO_VERSION=`NOT EXISTS (SELECT 1 FROM production_lines l WHERE l.project_id=? AND COALESCE(json_array_length(l.data,'$.versions'),0)>0)`;
export async function closeRegistration(raw:Record<string,unknown>,hash:string,actor:string,now:number=Date.now()):Promise<Record<string,unknown>>{
 const parsed=schemas.close_registration.safeParse(raw);if(!parsed.success)throw new RuleError(400,issueWords(parsed.error.issues));
 await table();const b=parsed.data,db=sqlDatabase(),stamp=new Date(now).toISOString();
 const prior=await priorOf(b.event_id);
 if(prior){if(prior.closed_request_id!==b.event_id||prior.closed_hash!==hash||prior.closed_by!==actor)throw new RuleError(409,USED);return {duplicate:true,...resultOf(prior,b.event_id)};}
 const row=await db.prepare(`SELECT * FROM ${TABLE} WHERE project_id=? ORDER BY version DESC LIMIT 1`).bind(b.project_id).first<Row>();
 if(!row)throw new RuleError(404,'This commercial was not registered on the Site, so it is not taken back or marked Delivered here.');
 if(row.version!==b.version)throw new RuleError(409,'This commercial\'s registration changed. Read it again.');
 if(row.state!=='approved')throw new RuleError(409,row.state==='delivered'?'You marked this commercial Delivered already. Nothing was changed.':row.state==='taken_back'?'You took this commercial back already. Nothing was changed.':'This commercial is not on the line by your approval. Nothing was changed.');
 const back=b.as==='taken_back';
 const saved=await db.prepare(`UPDATE ${TABLE} SET state=?,closed_by=?,closed_at=?,closed_request_id=?,closed_hash=? WHERE project_id=? AND version=? AND state='approved'${back?' AND '+NO_VERSION:''}`)
  .bind(b.as,actor,stamp,b.event_id,hash,row.project_id,row.version,...(back?[row.project_id]:[])).run();
 if(!saved.meta.changes){
  const offered=back&&await db.prepare(`SELECT 1 AS n FROM production_lines l WHERE l.project_id=? AND COALESCE(json_array_length(l.data,'$.versions'),0)>0`).bind(row.project_id).first();
  throw new RuleError(409,offered?'Something is already offered on this commercial, so it is not taken back. Mark it Delivered instead, or ask for a release. Nothing was changed.':'This commercial\'s registration changed while this was being saved. Read it again.');
 }
 // Every Mac token that names it, the drafting one and any paired for it since, stops naming it. Each keeps every other commercial it holds.
 let unlinked=0;
 if(back){
  const tokens=((await db.prepare(`SELECT id,projects FROM production_line_link_tokens WHERE revoked_at IS NULL AND projects LIKE ?`).bind('%"'+row.project_id+'"%').all<{id:string;projects:string}>()).results||[]);
  const updates=tokens.flatMap(t=>{let list:string[]=[];try{list=JSON.parse(t.projects) as string[];}catch{return [];}if(!Array.isArray(list)||!list.includes(row.project_id))return [];return [db.prepare('UPDATE production_line_link_tokens SET projects=? WHERE id=? AND revoked_at IS NULL').bind(JSON.stringify(list.filter(p=>p!==row.project_id)),t.id)];});
  if(updates.length){await db.batch(updates);unlinked=updates.length;}
 }
 forgetRegistered();await loadRegistered(now);
 return {registration_id:row.project_id,version:row.version,state:b.as,...(back?{unlinked_macs:unlinked}:{})};
}
// What his page shows under Rollout stage for a commercial registered on the Site: its version, its state, when he approved it, and whether anything is
// offered on it yet (a take-back is open only while nothing is). Null for any other commercial.
export async function registrationOn(projectId:string):Promise<{version:number;state:RegistrationState;approved_at:string|null;offered:boolean}|null>{
 try{
  await table();const db=sqlDatabase(),row=await db.prepare(`SELECT version,state,decided_at FROM ${TABLE} WHERE project_id=? ORDER BY version DESC LIMIT 1`).bind(projectId).first<{version:number;state:RegistrationState;decided_at:string|null}>();
  if(!row||(row.state!=='approved'&&row.state!=='delivered'))return null;
  const offered=!!await db.prepare(`SELECT 1 AS n FROM production_lines l WHERE l.project_id=? AND COALESCE(json_array_length(l.data,'$.versions'),0)>0`).bind(projectId).first();
  return {version:row.version,state:row.state,approved_at:row.decided_at,offered};
 }catch(error){if(databaseBlocked(error))throw error;if(noTable(error))return null;throw error;}
}
