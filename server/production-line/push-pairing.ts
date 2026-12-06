import {readPushSettings,PUSH_OWNER_ID} from './push-settings';
import {database} from '../../lib/db';
import {sendWebPush,type PushSubscriptionRecord} from '../../lib/production-line/web-push';
import {type Pairing} from '../../lib/production-line/link-pairing';
// A Mac asked for a producer token: tell the owner, once per request, so his part is the one tap on the Producer Macs page. Same consent and device rules as the
// review alert; the request is claimed in the alert ledger first, so a retry never repeats it.
export async function notifyOwnerPairing(pairing:Pairing){
 const owner=PUSH_OWNER_ID;if(!owner)return;
 const db=database(),claim=await db.prepare('INSERT OR IGNORE INTO production_line_push_events (owner_id,project_id,version_id,node_id,created_at,result) VALUES (?,?,?,?,?,?)').bind(owner,'producer-macs',pairing.id,'pair',new Date().toISOString(),'claimed').run();
 if(!claim.meta.changes)return;
 const settings=await readPushSettings();if(!settings){await finish('not_configured');return;}const config=settings.config;
 const subscriptions=(await db.prepare('SELECT endpoint_hash,subscription,key_id FROM production_line_push_subscriptions WHERE owner_id=? ORDER BY updated_at DESC LIMIT 8').bind(owner).all<{endpoint_hash:string;subscription:string;key_id:string|null}>()).results;
 let accepted=0,failed=0;
 await Promise.all(subscriptions.map(async row=>{
  try{if(row.key_id&&row.key_id!==settings.keyId)return;if(!await db.prepare('SELECT endpoint_hash FROM production_line_push_subscriptions WHERE owner_id=? AND endpoint_hash=?').bind(owner,row.endpoint_hash).first())return;
   const status=await sendWebPush(JSON.parse(row.subscription) as PushSubscriptionRecord,{title:'A Mac asks for a producer token',body:pairing.label+' · '+pairing.projects.join(', ')+' · code '+pairing.code,url:'/production-line/links',tag:'tsdpl-pair-'+pairing.id},config);
   if(status===404||status===410)await db.prepare('DELETE FROM production_line_push_subscriptions WHERE owner_id=? AND endpoint_hash=?').bind(owner,row.endpoint_hash).run();
   if(status>=200&&status<300)accepted++;else failed++;
  }catch{failed++;}
 }));
 await finish(JSON.stringify({accepted,failed,devices:subscriptions.length}));
 async function finish(result:string){await db.prepare('UPDATE production_line_push_events SET result=? WHERE owner_id=? AND project_id=? AND version_id=?').bind(result,owner,'producer-macs',pairing.id).run();}
}
