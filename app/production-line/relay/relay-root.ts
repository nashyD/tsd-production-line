import {type DirHandle,permissionOf,folderAdapter} from './relay-folder';
import {type RelayFolder,type Remembered} from './relay-core';

// This is a dedicated transfer queue. The browser grant covers this root and all its children.
// Only source-controlled project IDs are ever opened, and every child keeps the existing packet protocol.
export const ROOT_NAME='TSDPL Relay';
export type RootBinding={handle:DirHandle;bound_at:string;projects:Record<string,Remembered>};
export type RootRead={kind:'saved';bound:RootBinding}|{kind:'unbound'}|{kind:'storage_error'};
export function rootProblem(handle:unknown):string|null {
 const h=handle as Partial<DirHandle>|null;
 return !h||h.kind!=='directory'||h.name!==ROOT_NAME||typeof h.getDirectoryHandle!=='function'||typeof h.resolve!=='function'
  ?'Choose only the dedicated folder named TSDPL Relay. Documents, Home and individual production folders are not accepted.':null;
}
export function projectFolderName(id:string):string {
 if(!/^[a-z0-9][a-z0-9-]{0,119}$/.test(id))throw new Error('Invalid commercial folder name.');
 return id;
}
const missing=(e:unknown)=>e instanceof Error&&e.name==='NotFoundError';
export async function sharedProjectFolder(root:DirHandle,id:string,allowed:readonly string[],create=false):Promise<DirHandle> {
 const fault=rootProblem(root);if(fault)throw new Error(fault);
 if(!allowed.includes(id))throw new Error('This commercial is not enabled for this connection.');
 const name=projectFolderName(id);
 if(await permissionOf(root)!=='granted')throw new Error('Reconnect the saved folder to continue.');
 const project=await root.getDirectoryHandle(name,{create});
 const folder=await project.getDirectoryHandle('tsdpl',{create});
 const resolved=await root.resolve!(folder);
 if(folder.kind!=='directory'||folder.name!=='tsdpl'||!resolved||resolved.length!==2||resolved[0]!==name||resolved[1]!=='tsdpl')throw new Error('The commercial folder must be a real child of the dedicated root.');
 // A malformed or unreadable existing gate is not permission to overwrite another commercial's evidence.
 let file;
 try{file=await folder.getFileHandle('GATE.json');}catch(e){if(!missing(e))throw e;}
 if(file){
  const bytes=await file.getFile();if(bytes.size>8*1024*1024)throw new Error('The existing gate cannot be safely identified.');
  let gate;try{gate=JSON.parse(new TextDecoder().decode(await bytes.arrayBuffer()));}catch{throw new Error('The existing gate cannot be safely identified.');}
  if(gate?.project_id!==id)throw new Error('This child folder holds a gate for another commercial or an unidentified gate.');
 }
 return folder;
}
// Revalidate containment and the root grant before each filesystem call, including a late upload receipt.
export function sharedFolderAdapter(root:DirHandle,id:string,allowed:readonly string[],current:()=>Promise<boolean>=async()=>true):RelayFolder {
 const names=['listOutbox','listPacket','openPacketFile','writeGate','writeSources','writeRegistrations','writeReply','listRequests','openRequest','removeRequest','writeAnswer','listReadings','openReading','listSeen','openSeen','openGuardState','listAsks','openAsk'] as const;
 return Object.fromEntries(names.map(name=>[name,async(...args:unknown[])=>{
  if(!await current())throw new Error('The saved connection changed.');
  const folder=await sharedProjectFolder(root,id,allowed);
  if(!await current())throw new Error('The saved connection changed.');
  const adapter=folderAdapter(folder,current);
  const fn=adapter[name] as (...given:unknown[])=>Promise<unknown>;
  return fn.apply(adapter,args);
 }])) as unknown as RelayFolder;
}
export async function pickRoot():Promise<DirHandle|null> {
 const picker=(window as unknown as {showDirectoryPicker?:(o:{id:string;mode:'readwrite'})=>Promise<DirHandle>}).showDirectoryPicker;
 if(!picker)throw new Error('Use Chrome or Edge on this Mac.');
 try{return await picker.call(window,{id:'tsdpl-shared-root',mode:'readwrite'});}catch(e){if(e instanceof Error&&e.name==='AbortError')return null;throw e;}
}
// Separate database: legacy project connections remain readable by already-open v22 relays.
const DB='tsdpl-shared-connection',STORE='roots';
function database():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{
 const request=indexedDB.open(DB,1);request.onupgradeneeded=()=>request.result.createObjectStore(STORE);
 request.onerror=()=>reject(request.error);request.onblocked=()=>reject(new Error('Connection storage is blocked.'));
 request.onsuccess=()=>resolve(request.result);
});}
async function read(viewer:string):Promise<RootBinding|undefined>{const db=await database();return new Promise((resolve,reject)=>{
 const tx=db.transaction(STORE,'readonly'),request=tx.objectStore(STORE).get(viewer);
 tx.oncomplete=()=>{db.close();resolve(request.result);};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error);};
});}
export async function recallRoot(viewer:string):Promise<RootRead>{try{const bound=await read(viewer);if(!bound)return {kind:'unbound'};
 if(rootProblem(bound.handle)||typeof bound.bound_at!=='string'||!bound.projects||typeof bound.projects!=='object')return {kind:'storage_error'};
 return {kind:'saved',bound};}catch{return {kind:'storage_error'};}}
export const rootChangedKey=(viewer:string)=>'tsdpl-root-changed:'+viewer;
export async function saveRoot(viewer:string,bound:RootBinding|null):Promise<void>{const db=await database();return new Promise((resolve,reject)=>{
 const tx=db.transaction(STORE,'readwrite'),s=tx.objectStore(STORE);if(bound)s.put(bound,viewer);else s.delete(viewer);
 tx.oncomplete=()=>{db.close();try{localStorage.setItem(rootChangedKey(viewer),crypto.randomUUID());}catch{/* Boundary reads remain authoritative. */}resolve();};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error);};
});}
export async function saveRootMemory(viewer:string,epoch:string,id:string,memory:Remembered):Promise<boolean>{const db=await database();return new Promise((resolve,reject)=>{
 const tx=db.transaction(STORE,'readwrite'),s=tx.objectStore(STORE),request=s.get(viewer);let saved=false;
 request.onsuccess=()=>{const old=request.result as RootBinding|undefined;if(old?.bound_at===epoch){s.put({...old,projects:{...old.projects,[id]:memory}},viewer);saved=true;}};
 tx.oncomplete=()=>{db.close();resolve(saved);};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error);};
});}
export async function sameRoot(a:RootBinding,b:RootBinding):Promise<boolean>{return a.bound_at===b.bound_at&&(a.handle===b.handle||!!a.handle.isSameEntry&&await a.handle.isSameEntry(b.handle));}
