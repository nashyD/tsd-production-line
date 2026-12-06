import {createHash,randomBytes} from 'node:crypto';
import {sqlDatabase} from '../storage/sql';
// PRODUCER TOKENS. One token per producer Mac and set of commercials, for `tsdpl link`, the relay turn that runs on that Mac in
// place of the browser relay hub. A token may send exactly what the relay sends, for the commercials it names, and nothing that is the owner's own act. It is shown
// once when the owner makes it, stored only as its SHA-256, expires after 30 days, and is revoked with one tap.
export const LINK_PREFIX='tsdpl_',LINK_DAYS=30;
export type LinkToken={id:string;label:string;projects:string[];created_at:string;created_by:string;expires_at:string;revoked_at:string|null;last_used_at:string|null};
let ready:Promise<void>|null=null;
async function table(){ready??=sqlDatabase().exec("CREATE TABLE IF NOT EXISTS production_line_link_tokens (id TEXT PRIMARY KEY NOT NULL, hash TEXT NOT NULL UNIQUE, label TEXT NOT NULL, projects TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT, last_used_at TEXT)");return ready;}
const hashOf=(secret:string)=>createHash('sha256').update(secret).digest('hex');
const read=(row:Record<string,unknown>):LinkToken=>({id:String(row.id),label:String(row.label),projects:JSON.parse(String(row.projects)) as string[],created_at:String(row.created_at),created_by:String(row.created_by),expires_at:String(row.expires_at),revoked_at:row.revoked_at===null?null:String(row.revoked_at),last_used_at:row.last_used_at===null?null:String(row.last_used_at)});
// The token a request carries, when it is one this Site issued, unexpired and not revoked. Null for anything else, whatever it looks like.
export async function linkTokenFor(authorization:string|null,now=Date.now()):Promise<LinkToken|null>{
 const m=/^Bearer (tsdpl_[A-Za-z0-9_-]{43})$/.exec(authorization||'');if(!m)return null;
 await table();const row=await sqlDatabase().prepare('SELECT * FROM production_line_link_tokens WHERE hash=?').bind(hashOf(m[1])).first<Record<string,unknown>>();
 if(!row)return null;const token=read(row);
 if(token.revoked_at||!(Date.parse(token.expires_at)>now))return null;
 // Last use is noted at most once a minute, so a busy relay does not write on every turn.
 if(!token.last_used_at||now-Date.parse(token.last_used_at)>60000)await sqlDatabase().prepare('UPDATE production_line_link_tokens SET last_used_at=? WHERE id=?').bind(new Date(now).toISOString(),token.id).run();
 return token;
}
export async function issueLinkToken(label:string,projects:string[],by:string,now=Date.now()):Promise<{token:LinkToken;secret:string}>{
 if(!/^[\p{L}\p{N} ._'-]{1,60}$/u.test(label))throw new Error('Name the Mac in 1 to 60 plain characters');
 if(!projects.length||projects.some(p=>!/^[A-Za-z0-9_-]{1,120}$/.test(p)))throw new Error('Name at least one commercial');
 await table();const secret=LINK_PREFIX+randomBytes(32).toString('base64url'),id=crypto.randomUUID(),created_at=new Date(now).toISOString(),expires_at=new Date(now+LINK_DAYS*86400000).toISOString();
 await sqlDatabase().prepare('INSERT INTO production_line_link_tokens (id,hash,label,projects,created_at,created_by,expires_at) VALUES (?,?,?,?,?,?,?)').bind(id,hashOf(secret),label,JSON.stringify([...new Set(projects)]),created_at,by,expires_at).run();
 return {token:{id,label,projects:[...new Set(projects)],created_at,created_by:by,expires_at,revoked_at:null,last_used_at:null},secret};
}
export async function linkTokens():Promise<LinkToken[]>{await table();return (await sqlDatabase().prepare('SELECT * FROM production_line_link_tokens ORDER BY created_at DESC').all<Record<string,unknown>>()).results.map(read);}
export async function revokeLinkToken(id:string,now=Date.now()):Promise<boolean>{await table();return (await sqlDatabase().prepare('UPDATE production_line_link_tokens SET revoked_at=? WHERE id=? AND revoked_at IS NULL').bind(new Date(now).toISOString(),id).run()).meta.changes>0;}
