// Server-only credential custody. Never import this module into a client component.
// D1 encryption protects storage, not against privileged database administrators.
import {env} from '../../lib/runtime-env';
import {database} from '../../lib/db';
import {b64,unb64,type PushConfig} from '../../lib/production-line/web-push';
// The owner's subject, as proxy.ts sets it for the signed-in owner (TSDPL_OWNER_SUBJECT), and the owner's email (TSDPL_OWNER_EMAIL).
// The contact address a push service may write to about this server's notifications is TSDPL_PUSH_CONTACT (a mailto: address), else the owner's email.
export const PUSH_OWNER_ID=env.TSDPL_OWNER_SUBJECT||'owner';
const OWNER_EMAIL=(env.TSDPL_OWNER_EMAIL||'').trim().toLowerCase();
const SUBJECT=env.TSDPL_PUSH_CONTACT||(OWNER_EMAIL?'mailto:'+OWNER_EMAIL:'mailto:owner@example.com');
export class PushError extends Error {constructor(public status:number,message:string){super(message);}}
export function requirePushOwner(req:Request){const id=req.headers.get('x-tsdpl-user-id');if(!id)throw new PushError(401,'Sign in to your private Production Line');if(!PUSH_OWNER_ID||(id!==PUSH_OWNER_ID||!OWNER_EMAIL||req.headers.get('x-tsdpl-user-email')?.toLowerCase()!==OWNER_EMAIL))throw new PushError(403,'Only the owner can manage notifications');return id;}
// A person the owner lists turns alerts on for their own devices, for the commercials they lead. Making the notification key stays the owner's.
export function requirePushPerson(req:Request){const id=req.headers.get('x-tsdpl-user-id');if(id&&req.headers.get('x-tsdpl-caller')==='person'&&id.startsWith('tsdpl-person:'))return id;return requirePushOwner(req);}
export const pushPerson=(id:string)=>!!PUSH_OWNER_ID&&(id===PUSH_OWNER_ID||id.startsWith('tsdpl-person:'));
function requireOwner(id:string){if(!PUSH_OWNER_ID||id!==PUSH_OWNER_ID)throw new PushError(403,'Only the owner can manage notifications');}
export const pushHash=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
type CredentialRow={owner_id:string;public_key:string;private_key:string;subject:string;key_id:string};
const columns='owner_id,public_key,private_key,subject,key_id';
async function stored(){return database().prepare('SELECT '+columns+' FROM production_line_push_settings WHERE singleton=1').first<CredentialRow>();}
function environment():PushConfig|null{
 const e=env,values=[e.TSDPL_PUSH_PUBLIC_KEY,e.TSDPL_PUSH_PRIVATE_KEY,e.TSDPL_PUSH_SUBJECT,e.TSDPL_PUSH_ENABLED];
 // Unset and empty both mean no key of your own (a copied .env.example leaves them empty).
 if(values.every(v=>v===undefined||v===''))return null;
 if(e.TSDPL_PUSH_ENABLED!=='true'||!/^B[A-Za-z0-9_-]{86}$/.test(e.TSDPL_PUSH_PUBLIC_KEY||'')||!/^[A-Za-z0-9_-]{43}$/.test(e.TSDPL_PUSH_PRIVATE_KEY||'')||!/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.TSDPL_PUSH_SUBJECT||''))throw new PushError(503,'Existing notification configuration is disabled or incomplete. Its key has not been replaced.');
 return {publicKey:e.TSDPL_PUSH_PUBLIC_KEY!,privateKey:e.TSDPL_PUSH_PRIVATE_KEY!,subject:e.TSDPL_PUSH_SUBJECT!};
}
function configOf(row:CredentialRow):PushConfig{return {publicKey:row.public_key,privateKey:row.private_key,subject:row.subject};}
async function validatePair(config:PushConfig){
 try{const p=unb64(config.publicKey);if(p.length!==65||p[0]!==4||unb64(config.privateKey).length!==32)throw new Error();
 const jwk={kty:'EC',crv:'P-256',x:b64(p.slice(1,33)),y:b64(p.slice(33))},privateKey=await crypto.subtle.importKey('jwk',{...jwk,d:config.privateKey},{name:'ECDSA',namedCurve:'P-256'},false,['sign']),publicKey=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
 const proof=new TextEncoder().encode('TSDPL notification key consistency'),sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,proof);
 if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},publicKey,sig,proof))throw new Error();
 }catch{throw new PushError(503,'The stored notification key could not be verified. It has not been replaced.');}
}
export async function readPushSettings(){
 const row=await stored(),existing=environment();
 if(row&&row.owner_id!==PUSH_OWNER_ID)throw new PushError(503,'Notification ownership needs recovery. No key was changed.');
 if(row&&existing&&(row.public_key!==existing.publicKey||row.private_key!==existing.privateKey))throw new PushError(503,'Notification keys disagree. No key was changed.');
 return row?{ownerId:row.owner_id,keyId:row.key_id,config:configOf(row)}:null;
}
export async function setupPush(owner:string){
 requireOwner(owner);const found=await readPushSettings();if(found)return {ready:true,setupNeeded:false,publicKey:found.config.publicKey,keyId:found.keyId};
 let config=environment();
 if(!config){const count=await database().prepare('SELECT COUNT(*) AS n FROM production_line_push_subscriptions').first<{n:number}>();if((count?.n??0)>0)throw new PushError(409,'Existing devices require their original notification key. No replacement was created.');
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const publicKey=b64(new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey))),jwk=await crypto.subtle.exportKey('jwk',pair.privateKey);
  if(!jwk.d)throw new PushError(503,'Notification setup could not create a key');config={publicKey,privateKey:jwk.d,subject:SUBJECT};
 }
 await validatePair(config);const keyId=await pushHash(config.publicKey);
 await database().prepare('INSERT OR IGNORE INTO production_line_push_settings (singleton,owner_id,public_key,private_key,subject,key_id,created_at) VALUES (1,?,?,?,?,?,?)').bind(owner,config.publicKey,config.privateKey,config.subject,keyId,new Date().toISOString()).run();
 // Concurrent setup always returns the winning stored pair; no overwrite/rotation.
 const saved=await readPushSettings();if(!saved)throw new PushError(503,'Notification setup was not confirmed. Try the same setup action again.');
 return {ready:true,setupNeeded:false,publicKey:saved.config.publicKey,keyId:saved.keyId};
}
export async function pushStatusFor(id:string){if(id===PUSH_OWNER_ID)return pushStatus(id);if(!pushPerson(id))throw new PushError(403,'Only the owner can manage notifications');const saved=await readPushSettings();return saved?{ready:true,setupNeeded:false,publicKey:saved.config.publicKey,keyId:saved.keyId}:{ready:false,setupNeeded:false,reason:'The owner turns notifications on for the production line first. Then you can enable this device.'};}
export async function pushStatus(owner:string){requireOwner(owner);const saved=await readPushSettings();return saved?{ready:true,setupNeeded:false,publicKey:saved.config.publicKey,keyId:saved.keyId}:{ready:false,setupNeeded:true,reason:'Set up private notifications once, then enable each device.'};}
