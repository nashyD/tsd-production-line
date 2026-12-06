import {readPushSettings,PUSH_OWNER_ID} from './push-settings';
import {leadOf} from './leads';
import {database} from '../../lib/db';
import {sendWebPush,type PushSubscriptionRecord} from '../../lib/production-line/web-push';
import {reviewNotificationTarget,reviewNotificationBody} from '../../lib/production-line/review-notifications';
import {type Line,type Availability} from '../../lib/production-line/model';
import {addressFor} from '../../lib/production-line/pending-save';
// Called only after a verified file enters review, never by GET/polling. The unique
// version event is claimed before any send, so retries cannot repeat alerts.
export async function notifyOwnerReview(_actor:string,line:Line,versionId:string,available:Availability){
 const target=reviewNotificationTarget(line,versionId,available);if(!target)return;const {version,node}=target;
 // The alert goes to whoever leads the commercial: the person the owner made its lead, or the owner himself.
 const owner=(await leadOf(line.project_id))||PUSH_OWNER_ID;if(!owner)return;
 const db=database(),claim=await db.prepare('INSERT OR IGNORE INTO production_line_push_events (owner_id,project_id,version_id,node_id,created_at,result) VALUES (?,?,?,?,?,?)').bind(owner,line.project_id,version.id,node.id,new Date().toISOString(),'claimed').run();
 if(!claim.meta.changes)return;
 const settings=await readPushSettings();if(!settings){await finish('not_configured');return;}const config=settings.config;
 const subscriptions=(await db.prepare('SELECT endpoint_hash,subscription,key_id FROM production_line_push_subscriptions WHERE owner_id=? ORDER BY updated_at DESC LIMIT 8').bind(owner).all<{endpoint_hash:string;subscription:string;key_id:string|null}>()).results;
 let accepted=0,failed=0;
 await Promise.all(subscriptions.map(async row=>{
  // Recheck consent immediately before sending, including another device's opt-out.
  try{if(row.key_id&&row.key_id!==settings.keyId)return;if(!await db.prepare('SELECT endpoint_hash FROM production_line_push_subscriptions WHERE owner_id=? AND endpoint_hash=?').bind(owner,row.endpoint_hash).first())return;
  const status=await sendWebPush(JSON.parse(row.subscription) as PushSubscriptionRecord,{title:'Ready for your review',body:reviewNotificationBody(line.candidates?.[version.id]?.producer_review),url:addressFor({project_id:line.project_id,step:node.id,version:version.id}),tag:'tsdpl-'+version.id},config);
   if(status===404||status===410)await db.prepare('DELETE FROM production_line_push_subscriptions WHERE owner_id=? AND endpoint_hash=?').bind(owner,row.endpoint_hash).run();
   if(status>=200&&status<300)accepted++;else failed++;
  }catch{failed++;}
 }));
 await finish(JSON.stringify({accepted,failed,devices:subscriptions.length}));
 async function finish(result:string){await db.prepare('UPDATE production_line_push_events SET result=? WHERE owner_id=? AND project_id=? AND version_id=?').bind(result,owner,line.project_id,version!.id).run();}
}
