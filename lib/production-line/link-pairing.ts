import {createHash,randomBytes,randomInt} from 'node:crypto';
import {sqlDatabase} from '../storage/sql';
import {issueLinkToken,type LinkToken} from './link-tokens';
// PAIRING A PRODUCER MAC (2026-10-19, so a token is never copied by hand). A Mac asks for a token with `link.mjs pair`, the owner approves it with
// one tap on the Producer Macs page, and the Mac collects the token itself and keeps it owner-only. The token is never shown, copied, pasted or sent through
// chat. Only the Mac that asked holds the device code that collects it; the Site keeps the code's SHA-256 alone. A request waits 10 minutes for the owner, an
// approval waits 10 minutes for its Mac, and one approval gives one token, once. The token itself is the ordinary producer token, made at that moment.
export const PAIR_PREFIX='tsdplpair_',PAIR_MINUTES=10,PAIR_PENDING_LIMIT=20;
const ALPHABET='ABCDEFGHJKMNPQRSTUVWXYZ23456789',DEVICE=/^tsdplpair_[A-Za-z0-9_-]{43}$/;
export class PairError extends Error{constructor(public status:number,message:string){super(message);}}
export type PairingStatus='pending'|'approved'|'denied'|'delivering'|'delivered';
export type Pairing={id:string;code:string;label:string;projects:string[];created_at:string;expires_at:string;status:PairingStatus;decided_at:string|null;token_id:string|null};
export type Collected={status:'pending'|'denied'|'expired'|'delivered'|'unknown'}|{status:'approved';token:LinkToken;secret:string};
let ready:Promise<void>|null=null;
async function table(){ready??=sqlDatabase().exec("CREATE TABLE IF NOT EXISTS production_line_link_pairings (id TEXT PRIMARY KEY NOT NULL, device_hash TEXT NOT NULL UNIQUE, code TEXT NOT NULL, label TEXT NOT NULL, projects TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, status TEXT NOT NULL, decided_at TEXT, decided_by TEXT, token_id TEXT)");await ready;}
const hashOf=(secret:string)=>createHash('sha256').update(secret).digest('hex');
const read=(row:Record<string,unknown>):Pairing=>({id:String(row.id),code:String(row.code),label:String(row.label),projects:JSON.parse(String(row.projects)) as string[],created_at:String(row.created_at),expires_at:String(row.expires_at),status:String(row.status) as PairingStatus,decided_at:row.decided_at==null?null:String(row.decided_at),token_id:row.token_id==null?null:String(row.token_id)});
// Eight letters and digits that cannot be mistaken for one another, shown on the Mac and beside Approve so the owner can match them if he wants to.
const userCode=()=>{let c='';for(let i=0;i<8;i++)c+=ALPHABET[randomInt(ALPHABET.length)];return c.slice(0,4)+'-'+c.slice(4);};
export async function requestPairing(label:string,projects:string[],allowed:string[],now=Date.now()):Promise<{pairing:Pairing;device:string}>{
 if(!/^[\p{L}\p{N} ._'-]{1,60}$/u.test(label))throw new PairError(400,'Name the Mac in 1 to 60 plain characters');
 const wanted=[...new Set(projects)];if(!wanted.length||wanted.some(p=>!allowed.includes(p)))throw new PairError(400,'Name only commercials this production line holds');
 await table();const db=sqlDatabase(),at=new Date(now).toISOString();
 const open=Number((await db.prepare("SELECT COUNT(*) AS n FROM production_line_link_pairings WHERE status='pending' AND expires_at>?").bind(at).first<{n:number}>())?.n||0);
 if(open>=PAIR_PENDING_LIMIT)throw new PairError(429,'Too many Macs are already waiting for the owner. Try again in a few minutes.');
 const device=PAIR_PREFIX+randomBytes(32).toString('base64url'),id=crypto.randomUUID(),code=userCode(),expires_at=new Date(now+PAIR_MINUTES*60000).toISOString();
 await db.prepare('INSERT INTO production_line_link_pairings (id,device_hash,code,label,projects,created_at,expires_at,status) VALUES (?,?,?,?,?,?,?,?)').bind(id,hashOf(device),code,label,JSON.stringify(wanted),at,expires_at,'pending').run();
 return {pairing:{id,code,label,projects:wanted,created_at:at,expires_at,status:'pending',decided_at:null,token_id:null},device};
}
export async function pendingPairings(now=Date.now()):Promise<Pairing[]>{
 await table();return (await sqlDatabase().prepare("SELECT * FROM production_line_link_pairings WHERE status='pending' AND expires_at>? ORDER BY created_at DESC").bind(new Date(now).toISOString()).all<Record<string,unknown>>()).results.map(read);
}
// The owner's one tap. Only a request still waiting can be decided, and only once.
export async function decidePairing(id:string,approve:boolean,by:string,now=Date.now()):Promise<boolean>{
 await table();const at=new Date(now).toISOString();
 return (await sqlDatabase().prepare("UPDATE production_line_link_pairings SET status=?,decided_at=?,decided_by=? WHERE id=? AND status='pending' AND expires_at>?").bind(approve?'approved':'denied',at,by,id,at).run()).meta.changes===1;
}
// The Mac's poll, with the device code only it holds. After the owner's approval the first poll makes the token and hands it over in that one answer; the Site
// keeps only the token's hash, as for any token. A second poll, or a poll racing the first, gets nothing more.
export async function collectPairing(device:string,now=Date.now()):Promise<Collected>{
 if(!DEVICE.test(device))return {status:'unknown'};
 await table();const db=sqlDatabase(),row=await db.prepare('SELECT * FROM production_line_link_pairings WHERE device_hash=?').bind(hashOf(device)).first<Record<string,unknown>>();
 if(!row)return {status:'unknown'};const p=read(row);
 if(p.status==='denied')return {status:'denied'};
 if(p.status==='delivered'||p.status==='delivering')return {status:'delivered'};
 if(p.status==='pending')return Date.parse(p.expires_at)>now?{status:'pending'}:{status:'expired'};
 if(!p.decided_at||now-Date.parse(p.decided_at)>PAIR_MINUTES*60000)return {status:'expired'};
 const claim=await db.prepare("UPDATE production_line_link_pairings SET status='delivering' WHERE id=? AND status='approved'").bind(p.id).run();
 if(claim.meta.changes!==1)return {status:'delivered'};
 try{
  const {token,secret}=await issueLinkToken(p.label,p.projects,String(row.decided_by||'owner'),now);
  await db.prepare("UPDATE production_line_link_pairings SET status='delivered',token_id=? WHERE id=?").bind(token.id,p.id).run();
  return {status:'approved',token,secret};
 }catch(error){await db.prepare("UPDATE production_line_link_pairings SET status='approved' WHERE id=? AND status='delivering'").bind(p.id).run();throw error;}
}
