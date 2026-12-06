// RFC 8291 aes128gcm + RFC 8292 VAPID, using the Worker's Web Crypto API.
// No endpoint or key is returned to logs. No credentials are created here.
export type PushSubscriptionRecord={endpoint:string;keys:{p256dh:string;auth:string}};
export type PushConfig={publicKey:string;privateKey:string;subject:string};
const utf8=(s:string)=>new TextEncoder().encode(s);
export const b64=(b:Uint8Array)=>btoa(String.fromCharCode(...b)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
export function unb64(s:string){if(!/^[A-Za-z0-9_-]+$/.test(s))throw new Error('Invalid key');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));}
const bytes=(b:Uint8Array)=>new Uint8Array(b).buffer;
const join=(...parts:Uint8Array[])=>{const b=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){b.set(p,at);at+=p.length;}return b;};
export function safePushEndpoint(endpoint:string){
 try{const u=new URL(endpoint);return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&!u.port&&endpoint.length<=2048&&(u.hostname==='fcm.googleapis.com'||u.hostname==='web.push.apple.com'||u.hostname==='updates.push.services.mozilla.com'||/^[a-z0-9-]+\.push\.services\.mozilla\.com$/.test(u.hostname));}catch{return false;}
}
export function readPushSubscription(raw:unknown):PushSubscriptionRecord|null{
 if(!raw||typeof raw!=='object')return null;const r=raw as PushSubscriptionRecord;
 try{if(typeof r.endpoint!=='string'||!safePushEndpoint(r.endpoint)||typeof r.keys?.p256dh!=='string'||typeof r.keys?.auth!=='string'||r.keys.p256dh.length>100||r.keys.auth.length>30)return null;
 const p=unb64(r.keys.p256dh);if(p.length!==65||p[0]!==4||unb64(r.keys.auth).length!==16)return null;return {endpoint:r.endpoint,keys:{p256dh:r.keys.p256dh,auth:r.keys.auth}};}catch{return null;}
}
async function hmac(key:Uint8Array,message:Uint8Array){const k=await crypto.subtle.importKey('raw',bytes(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);return new Uint8Array(await crypto.subtle.sign('HMAC',k,bytes(message)));}
async function expand(key:Uint8Array,info:Uint8Array,length:number){return (await hmac(key,join(info,new Uint8Array([1])))).slice(0,length);}
export async function encryptPush(subscription:PushSubscriptionRecord,message:string){
 const body=utf8(message);if(body.length>3000)throw new Error('Push payload too large');
 const ua=unb64(subscription.keys.p256dh),auth=unb64(subscription.keys.auth),pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const publicKey=new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey)),remote=await crypto.subtle.importKey('raw',bytes(ua),{name:'ECDH',namedCurve:'P-256'},false,[]);
 const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:remote},pair.privateKey,256));
 const ikm=await expand(await hmac(auth,shared),join(utf8('WebPush: info\0'),ua,publicKey),32),salt=crypto.getRandomValues(new Uint8Array(16)),prk=await hmac(salt,ikm);
 const cek=await expand(prk,utf8('Content-Encoding: aes128gcm\0'),16),nonce=await expand(prk,utf8('Content-Encoding: nonce\0'),12),key=await crypto.subtle.importKey('raw',bytes(cek),'AES-GCM',false,['encrypt']);
 const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:bytes(nonce)},key,bytes(join(body,new Uint8Array([2])))));
 const header=new Uint8Array(21);header.set(salt);new DataView(header.buffer).setUint32(16,4096);header[20]=65;
 return join(header,publicKey,ciphertext);
}
export async function vapidAuthorization(endpoint:string,config:PushConfig,now=Date.now()){
 const p=unb64(config.publicKey),privateKey=unb64(config.privateKey);if(p.length!==65||p[0]!==4||privateKey.length!==32)throw new Error('Push configuration invalid');
 const key=await crypto.subtle.importKey('jwk',{kty:'EC',crv:'P-256',x:b64(p.slice(1,33)),y:b64(p.slice(33)),d:config.privateKey},{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const token=b64(utf8(JSON.stringify({typ:'JWT',alg:'ES256'})))+'.'+b64(utf8(JSON.stringify({aud:new URL(endpoint).origin,exp:Math.floor(now/1000)+3600,sub:config.subject})));
 const signature=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,bytes(utf8(token))));
 return 'vapid t='+token+'.'+b64(signature)+', k='+config.publicKey;
}
export async function sendWebPush(subscription:PushSubscriptionRecord,payload:unknown,config:PushConfig){
 if(!safePushEndpoint(subscription.endpoint))throw new Error('Unsupported push service');
 const body=await encryptPush(subscription,JSON.stringify(payload)),authorization=await vapidAuthorization(subscription.endpoint,config);
 const response=await fetch(subscription.endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:authorization,'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'3600',Urgency:'normal'},body:bytes(body)});
 await response.body?.cancel();return response.status;
}
