// No fetch interception, offline cache, private media storage or polling.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
const testId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function reviewURL(value){
 try{const url=new URL(value,self.location.origin);if(url.origin!==self.location.origin||url.pathname!=='/production-line')return null;
 if(!url.searchParams.get('project_id')||!url.searchParams.get('step')||!url.searchParams.get('v'))return null;return url.href;}catch{return null;}
}
function testURL(value,id){try{const url=new URL(value,self.location.origin);return testId.test(id)&&url.origin===self.location.origin&&url.pathname==='/production-line/inbox'&&!url.hash&&url.search==='?notification_test='+id?url.href:null;}catch{return null;}}
self.addEventListener('push',event=>{
 let payload;try{payload=event.data?.json();}catch{return;}
 if(payload?.kind==='notification_test'){
  const url=testURL(payload.url,payload.testId);if(!url||payload.tag!=='tsdpl-test-'+payload.testId)return;
  event.waitUntil(self.registration.showNotification('Production Line test',{body:'This is your requested notification test. Tap to open your private inbox.',tag:payload.tag,renotify:false,icon:'/production-line/tsd-icon-192.png',badge:'/production-line/tsd-badge-96.png',data:{url,testId:payload.testId}}));return;
 }
 const url=reviewURL(payload?.url);if(!url||typeof payload.tag!=='string'||!/^tsdpl-[A-Za-z0-9_-]{1,120}$/.test(payload.tag))return;
 event.waitUntil(self.registration.showNotification('Ready for your review',{body:'A producer-checked asset is ready in your private Production Line.',tag:payload.tag,renotify:false,icon:'/production-line/tsd-icon-192.png',badge:'/production-line/tsd-badge-96.png',data:{url}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const data=event.notification.data,url=data?.testId?testURL(data.url,data.testId):reviewURL(data?.url);if(!url)return;
 event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});const found=windows.find(w=>w.url===url);if(found)return found.focus();return self.clients.openWindow(url);})());
});
