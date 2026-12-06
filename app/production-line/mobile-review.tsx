'use client';
import {useEffect,useRef,useState} from 'react';
const API='/api/production-line/push';
const TEST_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
type PushReply={ready?:boolean;setupNeeded?:boolean;publicKey?:string;keyId?:string;reason?:string;subscribed?:boolean;error?:string;testId?:string;testStatus?:string;ownerConfirmed?:boolean};
async function readReply(response:Response):Promise<PushReply>{
 const raw:unknown=await response.json();if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Notification settings returned an unreadable response');
 const r=raw as Record<string,unknown>,out:PushReply={};for(const k of ['ready','setupNeeded','subscribed','ownerConfirmed'] as const)if(typeof r[k]==='boolean')out[k]=r[k];for(const k of ['publicKey','keyId','reason','error','testId','testStatus'] as const)if(typeof r[k]==='string')out[k]=r[k];return out;
}
const decode=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const deviceHash=async(endpoint:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(endpoint))),b=>b.toString(16).padStart(2,'0')).join('');
export default function MobileReview(){
 const [config,setConfig]=useState<PushReply|null>(null),[busy,setBusy]=useState(false),[enabled,setEnabled]=useState(false),[message,setMessage]=useState(''),[supported,setSupported]=useState<boolean|null>(null),[test,setTest]=useState<PushReply|null>(null),[expanded,setExpanded]=useState(false);
 const heldTest=useRef<{device:string;requestId:string}|null>(null);
 useEffect(()=>{let live=true;const controller=new AbortController();
  const available=window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;setSupported(available);
  const testId=new URL(location.href).searchParams.get('notification_test');if(testId&&TEST_ID.test(testId)){setTest({testId});setExpanded(true);}else if(location.hash==='#notifications')setExpanded(true);
  fetch(API,{credentials:'same-origin',cache:'no-store',signal:controller.signal}).then(async r=>{const data=await readReply(r);if(!r.ok)throw new Error(data.error);if(live)setConfig(data);
   if(available){const sub=await (await navigator.serviceWorker.getRegistration('/production-line'))?.pushManager.getSubscription();if(sub){const saved=await fetch(API+'?device='+await deviceHash(sub.endpoint),{credentials:'same-origin',cache:'no-store',signal:controller.signal});if(saved.ok&&live)setEnabled((await readReply(saved)).subscribed===true);}}
  }).catch(error=>{if(live)setMessage(error instanceof Error&&error.message?error.message:'Notification settings could not be checked. Nothing has been enabled.');});return()=>{live=false;controller.abort();};
 },[]);
 async function save(body:unknown){const response=await fetch(API,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});const result=await readReply(response);if(!response.ok)throw new Error(result.error||'Notification settings were not saved');return result;}
 async function setup(){if(busy)return;setBusy(true);setMessage('');try{const result=await save({action:'setup'});setConfig(result);setMessage('Private notification setup is saved. Now enable notifications on each device.');}catch(error){setMessage(error instanceof Error?error.message:'Setup was not confirmed. Try the same setup action again.');}finally{setBusy(false);}}
 async function enable(){
  if(busy||!config?.ready||!config.publicKey||!config.keyId)return;setBusy(true);setMessage('');let created:PushSubscription|null=null,createdNew=false;
  try{
   // Permission is requested only inside the owner's direct tap, before any network wait.
   if(await Notification.requestPermission()!=='granted')throw new Error('Notifications were not allowed. You can keep reviewing here.');
   const registration=await navigator.serviceWorker.register('/tsdpl-review-sw.js',{scope:'/production-line'});
   let timer:ReturnType<typeof setTimeout>|undefined;try{await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('This private Site could not activate its service worker. Notifications are not enabled.')),12000);})]);}finally{clearTimeout(timer);}
   const existing=await registration.pushManager.getSubscription(),key=decode(config.publicKey);
   if(existing&&String(new Uint8Array(existing.options.applicationServerKey||new ArrayBuffer(0)))!==String(key))throw new Error('This device uses a different notification key. It has been preserved; recover the original setup before continuing.');
   createdNew=!existing;created=existing||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key.buffer as ArrayBuffer});
   const result=await save({action:'subscribe',subscription:created.toJSON(),keyId:config.keyId});if(result.subscribed!==true)throw new Error('Subscription was not confirmed');setEnabled(true);setMessage('This device is subscribed. Send a test to check delivery.');
  }catch(error){if(created&&createdNew)await created.unsubscribe().catch(()=>false);setMessage(error instanceof Error?error.message:'Notifications could not be enabled.');}finally{setBusy(false);}
 }
 async function disable(){setBusy(true);try{const sub=await (await navigator.serviceWorker.getRegistration('/production-line'))?.pushManager.getSubscription();if(sub){await save({action:'unsubscribe',endpoint:sub.endpoint});await sub.unsubscribe();}setEnabled(false);heldTest.current=null;setMessage('Notifications are off on this device.');}catch{setMessage('Could not confirm notifications are off. Try again while connected.');}finally{setBusy(false);}}
 async function sendTest(){if(busy||!enabled)return;setBusy(true);setMessage('');try{const sub=await (await navigator.serviceWorker.getRegistration('/production-line'))?.pushManager.getSubscription();if(!sub)throw new Error('Enable notifications on this device first');
  const device=await deviceHash(sub.endpoint);if(!heldTest.current||heldTest.current.device!==device)heldTest.current={device,requestId:crypto.randomUUID()};
  const result=await save({action:'test',...heldTest.current});setTest(result);heldTest.current=null;
  const words:Record<string,string>={accepted:'The push service accepted your test. Check your notifications; this does not yet confirm phone delivery.',claimed:'The test was started. Its delivery is not confirmed; it will not be sent again automatically.',uncertain:'The push service response was uncertain. Check your notifications; this test will not be sent again automatically.',expired:'This device subscription expired. Turn it off and enable it again.',rejected:'The push service rejected the test. Delivery is not confirmed.',unsubscribed:'This device was unsubscribed before sending.'};setMessage(words[result.testStatus||'']||'Test status is unavailable.');
 }catch(error){setMessage((error instanceof Error?error.message:'Test status is unavailable')+'. If the request did not finish, tap again to check that same test without sending a duplicate.');}finally{setBusy(false);}}
 async function confirm(){if(busy||!test?.testId)return;setBusy(true);try{setTest(await save({action:'confirm_test',requestId:test.testId}));setMessage('You confirmed receiving the test notification.');}catch(error){setMessage(error instanceof Error?error.message:'Confirmation was not saved');}finally{setBusy(false);}}
 return <details id="notifications" className="mobile-review" open={expanded} onToggle={event=>setExpanded(event.currentTarget.open)}><summary>Review on your phone &amp; notifications</summary><p>Save <a href="/production-line/inbox">this review inbox</a> to your Home Screen. On iPhone: open it in Safari, tap Share, then Add to Home Screen. Open the saved app to enable notifications. On Android, use your browser’s Install or Add to Home screen action.</p><p>New producer-checked assets can notify this device and open their exact version. Your creative approval still happens on the review page.</p>
 {config?.setupNeeded&&<><p>One-time setup creates the notification key inside this private Site. It stays in server-side storage; privileged database administrators can access it.</p><button type="button" disabled={busy} onClick={setup}>Set up private notifications</button></>}
 {supported===false&&<p>This browser does not currently expose Web Push. On iPhone, use the Home Screen app on iOS 16.4 or later.</p>}
 {config&&!config.ready&&<p>{config.reason}</p>}
 <button type="button" disabled={busy||(!enabled&&(!supported||!config?.ready))} onClick={enabled?disable:enable}>{busy?'Saving…':enabled?'Turn off notifications on this device':'Enable notifications on this device'}</button>
 {enabled&&<button type="button" disabled={busy||!config?.ready} onClick={sendTest}>Send test to this device</button>}
 {test?.testId&&!test.ownerConfirmed&&<p>After you see the requested test notification: <button type="button" disabled={busy} onClick={confirm}>I received the test notification</button></p>}
 {message&&<p role="status">{message}</p>}</details>;
}
