import {sqlDatabase} from '../../lib/storage/sql';
import {RuleError} from '../../lib/production-line/model';
import {ACT_LIMITS} from '../../lib/production-line/acts';

// ACTS ON HIS WORD. Every act a producing session did on the owner's words in its own chat, one row each, kept: the act and its
// body, what it answered, what stood before it, his words and when he said them, who carried it, and whether it was undone. The page lists them with his words
// and offers Undo where an act can be put back. The act itself is saved where it always is; this row is its record of whose word it was.
let ready:Promise<void>|null=null;
const COLUMNS='event_id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL, request_id TEXT NOT NULL, act TEXT NOT NULL, body TEXT NOT NULL, result TEXT NOT NULL, before TEXT NOT NULL, summary TEXT NOT NULL, his_words TEXT NOT NULL, said_at TEXT NOT NULL, done_by TEXT NOT NULL, done_at TEXT NOT NULL, undone_at TEXT, undone_by TEXT, undone_event_id TEXT';
async function table(){ready??=sqlDatabase().exec('CREATE TABLE IF NOT EXISTS production_line_acts ('+COLUMNS+')').then(()=>undefined);await ready;}
export type ActRow={event_id:string;project_id:string;request_id:string;act:string;body:Record<string,unknown>;result:Record<string,unknown>;before:Record<string,unknown>;summary:string;his_words:string;said_at:string;done_by:string;done_at:string;undone_at:string|null;undone_by:string|null;undone_event_id:string|null};
type Stored=Omit<ActRow,'body'|'result'|'before'>&{body:string;result:string;before:string};
const read=(row:Stored):ActRow=>({...row,body:JSON.parse(row.body),result:JSON.parse(row.result),before:JSON.parse(row.before)});

// At most so many acts on his word an hour for one commercial: a runaway session stops, and says why.
export async function underHourLimit(projectId:string,now:string){
 await table();
 const since=new Date(Date.parse(now)-3600000).toISOString(),row=await sqlDatabase().prepare('SELECT COUNT(*) AS n FROM production_line_acts WHERE project_id=? AND done_at>?').bind(projectId,since).first<{n:number}>();
 if(Number(row?.n||0)>=ACT_LIMITS.per_hour)throw new RuleError(429,'This commercial has had '+ACT_LIMITS.per_hour+' acts on his word in the last hour. Wait, and tell him why.');
}
export async function recordAct(row:Omit<ActRow,'undone_at'|'undone_by'|'undone_event_id'>){
 await table();
 await sqlDatabase().prepare('INSERT OR IGNORE INTO production_line_acts (event_id,project_id,request_id,act,body,result,before,summary,his_words,said_at,done_by,done_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
  .bind(row.event_id,row.project_id,row.request_id,row.act,JSON.stringify(row.body),JSON.stringify(row.result),JSON.stringify(row.before),row.summary,row.his_words,row.said_at,row.done_by,row.done_at).run();
}
// The acts of one commercial, newest first, for the page.
export async function actsOf(projectId:string,limit=40):Promise<ActRow[]>{
 await table();
 const rows=(await sqlDatabase().prepare('SELECT * FROM production_line_acts WHERE project_id=? ORDER BY done_at DESC, event_id DESC LIMIT ?').bind(projectId,limit).all<Stored>()).results||[];
 return rows.map(read);
}
export async function actByRequest(projectId:string,requestId:string):Promise<ActRow|null>{
 await table();
 const row=await sqlDatabase().prepare('SELECT * FROM production_line_acts WHERE project_id=? AND request_id=?').bind(projectId,requestId).first<Stored>();
 return row?read(row):null;
}
// The acts of one kind for one commercial done since a time and not undone, newest first: an import his word opened is one.
export async function openActs(projectId:string,act:string,since:string):Promise<ActRow[]>{
 await table();
 const rows=(await sqlDatabase().prepare('SELECT * FROM production_line_acts WHERE project_id=? AND act=? AND undone_at IS NULL AND done_at>? ORDER BY done_at DESC LIMIT 20').bind(projectId,act,since).all<Stored>()).results||[];
 return rows.map(read);
}
// A lost reply to an act that keeps no line revision (a stage, a lead, an import his word opened) is found here by its request ID, so it is never sent twice.
export async function actReceipt(projectId:string,eventId:string,actor:string):Promise<{status:'committed';event_id:string;result:Record<string,unknown>}|null>{
 await table();
 const row=await sqlDatabase().prepare('SELECT * FROM production_line_acts WHERE event_id=?').bind(eventId).first<Stored>();
 if(!row)return null;
 if(row.project_id!==projectId||row.done_by!==actor)throw new RuleError(404,'Saved request not found');
 return {status:'committed',event_id:eventId,result:JSON.parse(row.result)};
}
export async function markUndone(projectId:string,requestId:string,by:string,at:string,eventId:string){
 await table();
 await sqlDatabase().prepare('UPDATE production_line_acts SET undone_at=?, undone_by=?, undone_event_id=? WHERE project_id=? AND request_id=? AND undone_at IS NULL').bind(at,by,eventId,projectId,requestId).run();
}
