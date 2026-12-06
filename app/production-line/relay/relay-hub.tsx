'use client';
import {relayBytes} from '../../../lib/production-line/upload-client';
import {useEffect,useRef,useState} from 'react';
import {createRelay,type LockManagerLike,type SiteReply,type SiteRequest} from './relay-core';
import {relaySupported,permissionOf,askPermission,relayBeatOf,writeRelayBeat,type DirHandle} from './relay-folder';
import {ROOT_NAME,rootProblem,pickRoot,recallRoot,saveRoot,saveRootMemory,sameRoot,sharedProjectFolder,sharedFolderAdapter,rootChangedKey,type RootRead,type RootBinding} from './relay-root';
import {createRelayHub,type HubItem} from './relay-hub-core';
import {measure} from './relay-measure';
export type HubProject={id:string;title:string};
const site={async send(request:SiteRequest,signal?:AbortSignal):Promise<SiteReply>{
 // A file's bytes go where the app says, to it or straight to the private Blob store.
 try{if(request.kind==='bytes')return await relayBytes(request,{fetch:globalThis.fetch.bind(globalThis),signal});const r=await fetch(request.path,{method:request.method,headers:request.headers,body:request.body as BodyInit|null,cache:'no-store',credentials:'same-origin',redirect:'manual',signal});
 if(r.type==='opaqueredirect')return {status:401,json:null};let json=null;try{json=await r.json();}catch{/* Status carries the failure. */}return {status:r.status,json:json&&typeof json==='object'&&!Array.isArray(json)?json as Record<string,unknown>:null};
 }catch{return {status:0,json:null};}
}};
const reason=(error:unknown)=>error instanceof Error?error.message:'The connection could not be read.';
export function connectionWords(read:RootRead|null,permission:string|null,paused:boolean,elsewhere:boolean){
 if(!read)return 'Checking the saved connection';
 if(read.kind==='storage_error')return 'Connection storage is unavailable';
 if(read.kind==='unbound')return 'Choose the dedicated relay folder once';
 if(permission!=='granted')return 'Reconnect the saved folder';
 if(paused)return 'Connection paused';
 if(elsewhere)return 'Another window is carrying the shared connection';
 return 'Shared connection on this Mac';
}
export default function RelayHub({viewerId,projects}:{viewerId:string;projects:HubProject[]}){
 const [syncRevision,setSyncRevision]=useState(0);
 const [supported,setSupported]=useState<boolean|null>(null),[saved,setSaved]=useState<RootRead|null>(null),[permission,setPermission]=useState<string|null>(null),[note,setNote]=useState(''),[paused,setPaused]=useState(false),[elsewhere,setElsewhere]=useState(false),[items,setItems]=useState<HubItem[]>([]),[now,setNow]=useState(0);
 const binding=useRef(false),pauseKey='tsdpl-shared-paused:'+viewerId;
 const bound=saved?.kind==='saved'?saved.bound:null,ids=projects.map(p=>p.id).join('|');
 async function refresh(){const read=await recallRoot(viewerId);setSaved(read);setPermission(read.kind==='saved'?await permissionOf(read.bound.handle):null);if(read.kind!=='storage_error')setNote('');}
 useEffect(()=>{let live=true;void(async()=>{const can=relaySupported();if(!live)return;setSupported(can);setNow(Date.now());
 try{setPaused(localStorage.getItem(pauseKey)==='1');}catch{/* The persisted root must still be read successfully. */}
 if(can){const read=await recallRoot(viewerId);const allowed=read.kind==='saved'?await permissionOf(read.bound.handle):null;if(live){setSaved(read);setPermission(allowed);}}})();return()=>{live=false;};},[viewerId,pauseKey]);
 useEffect(()=>{
  let live=true;
  const storage=(event:StorageEvent)=>{
   if(event.key===pauseKey){setPaused(event.newValue==='1');}
   else if(event.key===rootChangedKey(viewerId)){void(async()=>{const read=await recallRoot(viewerId);const allowed=read.kind==='saved'?await permissionOf(read.bound.handle):null;if(live){setSaved(read);setPermission(allowed);}})();}
   else if(event.key?.startsWith('tsdpl-relay-paused:'+viewerId+'|'))setSyncRevision(n=>n+1);
  };
  window.addEventListener('storage',storage);return()=>{live=false;window.removeEventListener('storage',storage);};
 },[viewerId,pauseKey]);
 useEffect(()=>{
  if(!bound||permission!=='granted'||paused||!supported)return;
  let stopped=false,release:(()=>void)|null=null,hub:ReturnType<typeof createRelayHub>|null=null,timer:ReturnType<typeof setInterval>|null=null,worker:Worker|null=null,workerUrl='',checking=false;
  const allowed=ids.split('|').filter(Boolean);
  async function currentBinding(){
   const current=await recallRoot(viewerId);
   if(current.kind!=='saved'){if(!stopped){setSaved(current);setNote('The saved connection cannot be used. No folder picker has been opened.');}return false;}
   if(!await sameRoot(bound!,current.bound)){if(!stopped){setSaved(current);setPermission(await permissionOf(current.bound.handle));}return false;}
   const permitted=await permissionOf(bound!.handle);if(permitted!=='granted'&&!stopped)setPermission(permitted);
   return permitted==='granted';
  }
  async function valid(){if(stopped)return false;try{if(localStorage.getItem(pauseKey)==='1'){setPaused(true);return false;}}catch{setNote('Pause state could not be read. The connection is stopped.');return false;}return currentBinding();}
  const ready=async(id:string)=>{try{return localStorage.getItem('tsdpl-relay-paused:'+viewerId+'|'+id)!=='1';}catch{return false;}};
  const guardedSite=(id:string)=>({send:async(request:SiteRequest,signal?:AbortSignal):Promise<SiteReply>=>{if(!await valid()||!await ready(id))return {status:0,json:null};return site.send(request,signal);}});
  function show(rows:HubItem[]){if(stopped)return;setItems(rows);for(const row of rows)if(row.view)writeRelayBeat(viewerId,row.id,relayBeatOf(row.view,Date.now()));}
  const beat=()=>{if(stopped)return;setNow(Date.now());if(hub){hub.tick();show(hub.view());}};
  const wake=()=>{hub?.nudge();beat();};
  async function own(){
   if(stopped||checking||hub)return;checking=true;
   try{await navigator.locks.request('tsdpl-shared:'+viewerId,{ifAvailable:true},async lock=>{
    if(!lock||stopped){if(!stopped)setElsewhere(true);return;}
    const latest=await recallRoot(viewerId);if(stopped)return;if(latest.kind!=='saved'||!await sameRoot(bound!,latest.bound)){setSaved(latest);return;}
    if(stopped)return;setElsewhere(false);
    hub=createRelayHub({ids:allowed,locks:navigator.locks as unknown as LockManagerLike,valid,ready,memories:latest.bound.projects,
     start:async(id,memory)=>{await sharedProjectFolder(bound!.handle,id,allowed,true);if(!await valid())throw new Error('The saved connection changed.');return createRelay({project_id:id,folder:sharedFolderAdapter(bound!.handle,id,allowed,currentBinding),site:guardedSite(id),origin:window.location.origin,duration:measure,remembered:memory});},
     save:(id,memory)=>saveRootMemory(viewerId,bound!.bound_at,id,memory),changed:show});
    await new Promise<void>(resolve=>{release=resolve;beat();});
   });}catch(error){if(!stopped)setNote(reason(error));}finally{checking=false;}
  }
  void own();timer=setInterval(()=>{if(!hub)void own();else beat();},5000);
  // Worker timer supplements throttled background intervals. Both enter the same serialized queue.
  try{workerUrl=URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),5000)'],{type:'text/javascript'}));worker=new Worker(workerUrl);worker.onmessage=beat;}catch{/* The visible page interval and wake events remain active. */}
  window.addEventListener('online',wake);window.addEventListener('pageshow',wake);document.addEventListener('visibilitychange',wake);
  return()=>{stopped=true;if(timer)clearInterval(timer);worker?.terminate();if(workerUrl)URL.revokeObjectURL(workerUrl);window.removeEventListener('online',wake);window.removeEventListener('pageshow',wake);document.removeEventListener('visibilitychange',wake);
   // stop waits for any in-flight folder call before releasing project and hub locks.
   void(hub?hub.stop():Promise.resolve()).finally(()=>release?.());
   for(const id of allowed)writeRelayBeat(viewerId,id,{at:Date.now(),carried_at:null,moving:false});
  };
 },[bound,permission,paused,supported,viewerId,ids,pauseKey,syncRevision]);
 async function choose(){
  if(binding.current)return;binding.current=true;
  try{const handle=await pickRoot();if(!handle)return;const error=rootProblem(handle);if(error){setNote(error);return;}
   const allowed=await permissionOf(handle);if(allowed!=='granted'){setNote('The browser has not allowed read and write access. Nothing was connected.');return;}
   const next:RootBinding={handle,bound_at:crypto.randomUUID(),projects:{}};await saveRoot(viewerId,next);setSaved({kind:'saved',bound:next});setPermission(allowed);setNote('');
  }catch(error){setNote(reason(error)+' No new connection was started.');}finally{binding.current=false;}
 }
 async function reconnect(handle:DirHandle){const allowed=await askPermission(handle);setPermission(allowed);if(allowed==='granted'){setNote('');await refresh();}else setNote('Folder permission is still required. The saved connection was preserved.');}
 function pause(value:boolean){setPaused(value);try{if(value)localStorage.setItem(pauseKey,'1');else localStorage.removeItem(pauseKey);}catch{setNote('Pause applies in this window; browser storage could not remember it.');}}
 function resumeProject(id:string){try{localStorage.removeItem('tsdpl-relay-paused:'+viewerId+'|'+id);setSyncRevision(n=>n+1);}catch{setNote('The project pause could not be changed. Nothing resumed.');}}
 async function forget(){try{await saveRoot(viewerId,null);setSaved({kind:'unbound'});setPermission(null);setItems([]);setNote('Connection forgotten in this browser. Files are preserved.');}catch{setNote('Connection storage is unavailable. The saved folder was preserved.');}}
 return <div className="line-app line-refined lg relay-page"><main className="lg-main"><div className="lg-hand">
  <header className="lg-pagehead"><a className="lg-link" href="/production-line/inbox">All commercials</a><h1 className="lg-h1">One connection for your productions</h1><p className="lg-lede">Keep this window open on the Mac. This window carries files one commercial at a time; each commercial keeps its own gate, receipts and review history. This connection records no review decision.</p></header>
  <section className="lg-card" aria-label="Shared folder connection"><h2 className="relay-fact" role="status">{supported===false?'Use Chrome or Edge on this Mac':connectionWords(saved,permission,paused,elsewhere)}</h2>
   <p className="relay-dim">Connect only <strong>{ROOT_NAME}</strong>, proposed at Documents / TSDPL Relay. Your browser grant includes staged files in this folder and its project subfolders. Keep original footage and unrelated documents elsewhere.</p>
   {supported&&saved?.kind==='unbound'&&<button className="lg-btn lg-btn--primary" onClick={()=>void choose()}>Connect TSDPL Relay</button>}
   {supported&&saved?.kind==='storage_error'&&<><p role="alert">The browser could not read its saved connection. This is different from a folder that has never been connected.</p><button className="lg-btn" onClick={()=>void refresh()}>Retry saved connection</button></>}
   {bound&&permission!=='granted'&&<button className="lg-btn lg-btn--primary" onClick={()=>void reconnect(bound.handle)}>Reconnect saved folder</button>}
   {bound&&permission==='granted'&&<button className="lg-btn" onClick={()=>pause(!paused)}>{paused?'Resume connection':'Pause connection'}</button>}
   {bound&&<button className="lg-link" onClick={()=>void forget()}>Forget connection</button>}
   {items.some(item=>item.state==='error')&&<p><a className="lg-btn" href="/production-line/relay">Reload connection</a></p>}
   {note&&<p className="relay-note" role="alert">{note}</p>}
  </section>
  <div className="relay-projects">{projects.map(project=>{const item=items.find(x=>x.id===project.id),view=item?.view;const status=!bound?'Waiting for connection':permission!=='granted'?'Waiting for folder permission':paused?'Paused':elsewhere?'Another window is carrying this connection':item?.state==='elsewhere'?'Existing project relay is active':null;
   const words=status||item?.error||view?.problem?.text||(view?.doing?'Placing '+view.doing.name:view?.carried_at?'Carried '+Math.max(0,Math.round((now-view.carried_at)/1000))+' s ago':'Waiting for this connection');
   return <section className="lg-card" key={project.id} aria-label={project.title}><h2 className="relay-fact"><a className="lg-link" href={'/production-line?project_id='+encodeURIComponent(project.id)}>{project.title}</a></h2><p role="status" className="relay-dim">{words}</p><p className="relay-id lg-mono">{ROOT_NAME}/{project.id}/tsdpl</p>
   {item?.state==='elsewhere'&&<p className="relay-dim">Close the existing project relay before switching its producer to this folder. Existing packets and gates have not been moved.</p>}
   {item?.state==='paused'&&<><p className="relay-dim">This commercial was paused separately. Close its old relay window before resuming it here.</p><button className="lg-btn" onClick={()=>resumeProject(project.id)}>Resume this commercial</button></>}
   {!!view?.front&&<p className="relay-note">Keep this window visible so it can read the waiting media.</p>}
   {view?.events.filter(e=>e.kind==='placed'||e.kind==='refused_here'||e.kind==='refused_by_app').slice(0,3).map((event,i)=><p className="relay-dim" key={event.at+':'+i}>{event.title}{event.link?.startsWith(window.location.origin+'/production-line?')&&<>{' '}<a className="lg-link" href={event.link}>Open exact version</a></>}</p>)}
   </section>;
  })}</div>
  <p className="relay-dim">If this Mac sleeps, the window closes or access is revoked, gates become stale and production waits. Reload this page to include newly enabled commercials. Existing per-commercial connections remain available during transition.</p>
 </div></main></div>;
}
