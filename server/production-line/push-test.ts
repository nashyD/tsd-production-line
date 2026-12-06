import {database} from '../../lib/db';
import {sendWebPush,readPushSubscription} from '../../lib/production-line/web-push';
import {readPushSettings,pushPerson,PushError} from './push-settings';
export const TEST_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
type TestRow={request_id:string;endpoint_hash:string;result:string;confirmed_at:string|null};
const reply=(row:TestRow)=>({testId:row.request_id,testStatus:row.result,ownerConfirmed:!!row.confirmed_at});
export async function sendDeviceTest(owner:string,device:string,requestId:string,now=Date.now()){
 if(!pushPerson(owner))throw new PushError(403,'Only the Site owner can test notifications');
 if(!HASH.test(device)||!TEST_ID.test(requestId))throw new PushError(400,'Invalid notification test');
 const db=database(),prior=await db.prepare('SELECT request_id,endpoint_hash,result,confirmed_at FROM production_line_push_tests WHERE owner_id=? AND request_id=?').bind(owner,requestId).first<TestRow>();
 if(prior){if(prior.endpoint_hash!==device)throw new PushError(409,'This test request belongs to another device');return reply(prior);}
 const settings=await readPushSettings();if(!settings)throw new PushError(409,'Set up private notifications first');
 const row=await db.prepare('SELECT subscription,key_id FROM production_line_push_subscriptions WHERE owner_id=? AND endpoint_hash=?').bind(owner,device).first<{subscription:string;key_id:string|null}>();
 if(!row||row.key_id!==settings.keyId)throw new PushError(409,'Enable notifications on this device before testing');
 const subscription=readPushSubscription(JSON.parse(row.subscription));if(!subscription)throw new PushError(409,'This device subscription is invalid. Enable it again.');
 // One D1 batch atomically claims the cooldown and inserts only that claim's test.
 const changed=await db.batch([
  db.prepare('UPDATE production_line_push_settings SET last_test_id=?,last_test_at=? WHERE singleton=1 AND owner_id=? AND (last_test_at IS NULL OR last_test_at<=?) AND NOT EXISTS (SELECT 1 FROM production_line_push_tests WHERE owner_id=? AND request_id=?)').bind(requestId,now,owner,now-60000,owner,requestId),
  db.prepare("INSERT OR IGNORE INTO production_line_push_tests (owner_id,request_id,endpoint_hash,result,created_at) SELECT ?,?,?,'claimed',? FROM production_line_push_settings WHERE singleton=1 AND owner_id=? AND last_test_id=? AND last_test_at=?").bind(owner,requestId,device,new Date(now).toISOString(),owner,requestId,now)
 ]);
 if(!changed[1].meta.changes){const saved=await db.prepare('SELECT request_id,endpoint_hash,result,confirmed_at FROM production_line_push_tests WHERE owner_id=? AND request_id=?').bind(owner,requestId).first<TestRow>();if(saved){if(saved.endpoint_hash!==device)throw new PushError(409,'This test request belongs to another device');return reply(saved);}throw new PushError(429,'Wait one minute before sending another test');}
 let result='uncertain';
 try{const consent=await db.prepare('SELECT subscription,key_id FROM production_line_push_subscriptions WHERE owner_id=? AND endpoint_hash=?').bind(owner,device).first<{subscription:string;key_id:string|null}>();
  if(!consent||consent.key_id!==settings.keyId||consent.subscription!==row.subscription)result='unsubscribed';
  else{const status=await sendWebPush(subscription,{kind:'notification_test',testId:requestId,url:'/production-line/inbox?notification_test='+requestId,tag:'tsdpl-test-'+requestId},settings.config);
   result=status>=200&&status<300?'accepted':status===404||status===410?'expired':'rejected';
   if(result==='expired')await db.prepare('DELETE FROM production_line_push_subscriptions WHERE owner_id=? AND endpoint_hash=?').bind(owner,device).run();
  }
 }catch{/* Transport outcome can be unknown. Never resend automatically. */}
 await db.prepare('UPDATE production_line_push_tests SET result=? WHERE owner_id=? AND request_id=?').bind(result,owner,requestId).run();return {testId:requestId,testStatus:result,ownerConfirmed:false};
}
export async function confirmDeviceTest(owner:string,requestId:string){
 if(!pushPerson(owner))throw new PushError(403,'Only the Site owner can confirm a test');if(!TEST_ID.test(requestId))throw new PushError(400,'Invalid notification test');
 const db=database(),saved=await db.prepare('SELECT request_id,endpoint_hash,result,confirmed_at FROM production_line_push_tests WHERE owner_id=? AND request_id=?').bind(owner,requestId).first<TestRow>();if(!saved)throw new PushError(404,'Notification test not found');
 await db.prepare('UPDATE production_line_push_tests SET confirmed_at=COALESCE(confirmed_at,?) WHERE owner_id=? AND request_id=?').bind(new Date().toISOString(),owner,requestId).run();return {testId:requestId,testStatus:saved.result,ownerConfirmed:true};
}
