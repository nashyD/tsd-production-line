import {requestOrigin} from '../../../../lib/request-origin';
import {database} from '../../../../lib/db';
import {requirePushPerson,pushHash,readPushSettings,pushStatusFor,setupPush,PushError} from '../../../../server/production-line/push-settings';
import {sendDeviceTest,confirmDeviceTest} from '../../../../server/production-line/push-test';
import {readPushSubscription,unb64} from '../../../../lib/production-line/web-push';
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
// Only curated error messages cross this boundary. Never log keys, DB errors or bindings.
const failure=(error:unknown)=>json({error:error instanceof PushError?error.message:'Notification settings are unavailable. No delivery confirmation is available.'},error instanceof PushError?error.status:503);
export async function GET(req:Request){try{
 const id=requirePushPerson(req),device=new URL(req.url).searchParams.get('device'),status=await pushStatusFor(id);let subscribed=false;
 if(device&&/^[a-f0-9]{64}$/.test(device)){const row=await database().prepare('SELECT key_id FROM production_line_push_subscriptions WHERE owner_id=? AND endpoint_hash=?').bind(id,device).first<{key_id:string|null}>();subscribed=!!row&&status.ready===true&&row.key_id===status.keyId;}
 return json({...status,subscribed});
}catch(error){return failure(error);}}
export async function POST(req:Request){try{
 const id=requirePushPerson(req);
 if(req.headers.get('origin')!==requestOrigin(req)||req.headers.get('sec-fetch-site')==='cross-site')return json({error:'Use the signed-in Production Line page'},403);
 if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return json({error:'Use JSON'},415);
 const reader=req.body?.getReader();if(!reader)return json({error:'Missing request'},400);let text='',size=0;const decoder=new TextDecoder();
 try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>4096){await reader.cancel();return json({error:'Request too large'},413);}text+=decoder.decode(part.value,{stream:true});}text+=decoder.decode();}finally{reader.releaseLock();}
 let raw:Record<string,unknown>;try{raw=JSON.parse(text);if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error();}catch{return json({error:'Invalid request'},400);}
 const allowed:Record<string,string[]>={setup:['action'],subscribe:['action','subscription','keyId'],unsubscribe:['action','endpoint'],test:['action','device','requestId'],confirm_test:['action','requestId']};
 if(typeof raw.action!=='string'||!allowed[raw.action]||Object.keys(raw).some(k=>!allowed[raw.action as string].includes(k)))return json({error:'Invalid notification action'},400);
 if(raw.action==='setup')return json(await setupPush(id));
 if(raw.action==='test'&&typeof raw.device==='string'&&typeof raw.requestId==='string')return json(await sendDeviceTest(id,raw.device,raw.requestId));
 if(raw.action==='confirm_test'&&typeof raw.requestId==='string')return json(await confirmDeviceTest(id,raw.requestId));
 if(raw.action==='unsubscribe'&&typeof raw.endpoint==='string'){
  await database().prepare('DELETE FROM production_line_push_subscriptions WHERE owner_id=? AND endpoint_hash=?').bind(id,await pushHash(raw.endpoint)).run();return json({subscribed:false});
 }
 const subscription=readPushSubscription(raw.subscription);if(raw.action!=='subscribe'||!subscription)return json({error:'This browser returned an unsupported subscription'},400);
 try{await crypto.subtle.importKey('raw',new Uint8Array(unb64(subscription.keys.p256dh)).buffer,{name:'ECDH',namedCurve:'P-256'},false,[]);}catch{return json({error:'This browser returned an invalid subscription key'},400);}
 const settings=await readPushSettings();if(!settings||raw.keyId!==settings.keyId)return json({error:'Set up notifications and reload this page before enabling the device. No key was changed.'},409);
 const key=await pushHash(subscription.endpoint);
 // Capacity and insert are one statement, including concurrent device registration.
 const saved=await database().prepare('INSERT INTO production_line_push_subscriptions (owner_id,endpoint_hash,subscription,updated_at,key_id) SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM production_line_push_subscriptions WHERE owner_id=? AND endpoint_hash=?) OR (SELECT COUNT(*) FROM production_line_push_subscriptions WHERE owner_id=?)<8 ON CONFLICT(owner_id,endpoint_hash) DO UPDATE SET subscription=excluded.subscription,updated_at=excluded.updated_at,key_id=excluded.key_id').bind(id,key,JSON.stringify(subscription),new Date().toISOString(),settings.keyId,id,key,id).run();
 if(!saved.meta.changes)return json({error:'Turn off notifications on an older device first; eight devices are already registered.'},409);
 return json({subscribed:true});
}catch(error){return failure(error);}}
