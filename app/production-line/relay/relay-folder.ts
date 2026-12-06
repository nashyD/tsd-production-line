import {NAMES,plainName,type RelayFolder,type FolderItem,type FolderFile,type ReplyName} from './relay-core';
// The folder side of the relay in the owner's browser, over the File System Access API. The owner grants one folder named tsdpl
// per commercial; every path below starts at that folder, is walked one checked name at a time and is confirmed to sit inside it.
// Nothing here talks to the Site. Safari and Firefox have no such API, and for them the page offers nothing.

type Permission='granted'|'denied'|'prompt';
type Writable={write(data:string):Promise<void>;close():Promise<void>;abort?():Promise<void>};
export type FileHandle={kind:string;name:string;getFile():Promise<{size:number;arrayBuffer():Promise<ArrayBuffer>}>;createWritable(options?:{keepExistingData?:boolean}):Promise<Writable>};
export type DirHandle={kind:string;name:string;getDirectoryHandle(name:string,options?:{create?:boolean}):Promise<DirHandle>;getFileHandle(name:string,options?:{create?:boolean}):Promise<FileHandle>;removeEntry(name:string):Promise<void>;entries():AsyncIterable<[string,{kind:string}]>;
 resolve?(handle:unknown):Promise<string[]|null>;queryPermission?(descriptor:{mode:'readwrite'}):Promise<Permission>;requestPermission?(descriptor:{mode:'readwrite'}):Promise<Permission>;isSameEntry?(other:unknown):Promise<boolean>};
export const FOLDER_NAME='tsdpl',NEEDS_CHROME='The relay needs Chrome or Edge on this Mac. This browser cannot be given a folder to read and write, so nothing is offered here.';
const WRONG_FOLDER='Choose the folder named tsdpl inside the session\'s production folder. Any other folder is refused.';
type Picker={showDirectoryPicker?:(options:{id:string;mode:'readwrite'})=>Promise<DirHandle>};
export const relaySupported=()=>typeof window!=='undefined'&&typeof (window as unknown as Picker).showDirectoryPicker==='function'&&typeof indexedDB!=='undefined'&&typeof navigator!=='undefined'&&!!navigator.locks;
// Why a handle cannot be the relay's folder, or null when it can.
export const folderProblem=(handle:unknown):string|null=>{const h=handle as Partial<DirHandle>|null;return !h||h.kind!=='directory'||h.name!==FOLDER_NAME||typeof h.getDirectoryHandle!=='function'?WRONG_FOLDER:null;};

const gone=(error:unknown)=>error instanceof Error&&(error.name==='NotFoundError'||error.name==='TypeMismatchError');
class Outside extends Error{constructor(){super('Refusing a name that is not part of the tsdpl folder.');this.name='SecurityError';}}
export function folderAdapter(root:DirHandle,mayUse:()=>Promise<boolean>=async()=>true):RelayFolder{
 if(folderProblem(root))throw new Error(WRONG_FOLDER);
 const assertUse=async()=>{if(!await mayUse())throw new Outside();};
 // Walks down by exact names and then asks the granted folder where the result sits. A folder that is missing is null;
 // one that sits anywhere other than the path asked for is refused.
 async function dir(names:string[]):Promise<DirHandle|null>{
  await assertUse();let here=root;
  for(const name of names){try{here=await here.getDirectoryHandle(name);}catch(error){if(gone(error))return null;throw error;}}
  if(names.length&&root.resolve){const path=await root.resolve(here);if(!path||path.length!==names.length||path.some((part,i)=>part!==names[i]))throw new Outside();}
  return here;
 }
 async function list(names:string[],most=2000):Promise<FolderItem[]>{
  const folder=await dir(names),out:FolderItem[]=[];if(!folder)return out;
  for await(const [name,handle] of folder.entries()){out.push({name,kind:handle.kind==='file'?'file':handle.kind==='directory'?'folder':'other'});if(out.length>=most)break;}
  return out;
 }
 async function open(names:string[],name:string,limit:number):Promise<FolderFile|null>{
  const folder=await dir(names);if(!folder)return null;
  let handle:FileHandle;try{handle=await folder.getFileHandle(name);}catch(error){if(gone(error))return null;throw error;}
  if(handle.kind!=='file')return null;
  const file=await handle.getFile();if(file.size>limit)return {size:file.size,bytes:null};
  // A file that changes while it is read is reported as it was found: the caller compares size and hash with the packet.
  try{const bytes=new Uint8Array(await file.arrayBuffer());await assertUse();return {size:file.size,bytes};}catch{return null;}
 }
 // The browser writes to a hidden copy and swaps it in when the write closes, so a reader sees the old file or the new one.
 async function write(names:string[],name:string,text:string):Promise<void>{
  const folder=await dir(names);if(!folder)throw new Error('The folder to write into is missing.');
  await assertUse();const writable=await (await folder.getFileHandle(name,{create:true})).createWritable({keepExistingData:false});
  try{await assertUse();await writable.write(text);await assertUse();await writable.close();}catch(error){await writable.abort?.().catch(()=>undefined);throw error;}
 }
 const step=(name:string)=>{if(typeof name!=='string'||!NAMES.step_folder.test(name))throw new Outside();return name;};
 const packet=(name:string)=>{if(!plainName(name))throw new Outside();return name;};
 const named=(name:string,pattern:RegExp)=>{if(typeof name!=='string'||!pattern.test(name))throw new Outside();return name;};
 return {
  listOutbox:stepFolder=>list(stepFolder===undefined?['outbox']:['outbox',step(stepFolder)]),
  listPacket:(stepFolder,packetFolder)=>list(['outbox',step(stepFolder),packet(packetFolder)]),
  openPacketFile:(stepFolder,packetFolder,name,limit)=>open(['outbox',step(stepFolder),packet(packetFolder)],name==='CANDIDATE.json'||name==='CARD.json'||name==='RECEIPT.json'||name==='REFUSAL.json'?name:named(name,NAMES.stored),limit),
  writeGate:text=>write([],'GATE.json',text),
  writeSources:text=>write([],'sources.json',text),
  writeRegistrations:text=>write([],'registrations.json',text),
  writeReply:(stepFolder,packetFolder,name:ReplyName,text)=>{if(name!=='RECEIPT.json'&&name!=='REFUSAL.json')throw new Outside();return write(['outbox',step(stepFolder),packet(packetFolder)],name,text);},
  listRequests:()=>list(['requests']),
  openRequest:(name,limit)=>open(['requests'],named(name,NAMES.request),limit),
  removeRequest:async name=>{const file=named(name,NAMES.request),folder=await dir(['requests']);if(folder){await assertUse();await folder.removeEntry(file).catch(error=>{if(!gone(error))throw error;});}},
  writeAnswer:(name,text)=>write(['requests'],named(name,NAMES.answer),text),
  listReadings:()=>list(['accounts']),
  openReading:(name,limit)=>open(['accounts'],named(name,NAMES.reading),limit),
  // One small file for each decision the session's tool has printed. They are kept, so this list grows with the production.
  listSeen:()=>list(['seen'],5000),
  openSeen:(name,limit)=>open(['seen'],named(name,NAMES.seen),limit),
  // The one file the spend guard's hook keeps for the relay. Its log beside it is never opened, and nothing is written under guard.
  openGuardState:limit=>open(['guard'],'STATE.json',limit),
  // One small file for each question a session left for the owner. They are listed and read, and nothing is ever written or removed there.
  listAsks:()=>list(['asks']),
  openAsk:(name,limit)=>open(['asks'],named(name,NAMES.ask),limit),
 };
}
// The commercial a folder's gate file was last written for, when it holds one. A folder that served another commercial is not bound to this one.
export async function gateOwner(root:DirHandle):Promise<string|null>{
 try{const file=await (await root.getFileHandle('GATE.json')).getFile();if(file.size>8*1024*1024)return null;const gate:unknown=JSON.parse(new TextDecoder().decode(await file.arrayBuffer()));return gate&&typeof gate==='object'&&typeof (gate as {project_id?:unknown}).project_id==='string'?(gate as {project_id:string}).project_id:null;}catch{return null;}
}
// Why a folder cannot serve this commercial, or null when it can. The relay asks this each time it starts, once the browser has said yes
// to the folder, so it holds for the picker, a dropped folder, a grant given again, a remembered folder and Resume alike.
export async function servesAnother(root:DirHandle,projectId:string):Promise<string|null>{
 const owner=await gateOwner(root);
 return owner&&owner!==projectId?'That folder holds a gate file written for another commercial ('+owner.slice(0,120)+'). Choose the tsdpl folder of this commercial\'s session.':null;
}

// The owner picks the folder once. A cancelled picker is null.
export async function pickFolder():Promise<DirHandle|null>{
 const picker=(window as unknown as Picker).showDirectoryPicker;if(!picker)throw new Error(NEEDS_CHROME);
 try{return await picker.call(window,{id:'tsdpl-relay',mode:'readwrite'});}catch(error){if(error instanceof Error&&error.name==='AbortError')return null;throw error;}
}
type Dropped={kind:string;getAsFileSystemHandle?:()=>Promise<unknown>};
export async function droppedFolder(items:ArrayLike<Dropped>):Promise<DirHandle|null>{
 const item=Array.from(items).find(entry=>entry.kind==='file'&&typeof entry.getAsFileSystemHandle==='function');
 return item?.getAsFileSystemHandle?(await item.getAsFileSystemHandle()) as DirHandle|null:null;
}
export const permissionOf=async(handle:DirHandle):Promise<Permission>=>{try{return handle.queryPermission?await handle.queryPermission({mode:'readwrite'}):'granted';}catch{return 'denied';}};
// Must run inside a click: the browser shows its own prompt, in place.
export const askPermission=async(handle:DirHandle):Promise<Permission>=>{try{return handle.requestPermission?await handle.requestPermission({mode:'readwrite'}):'granted';}catch{return 'denied';}};

// What this browser remembers, per signed-in viewer and commercial: the folder handle, which reading files were already carried, which
// acknowledgement files were already dealt with, the newest revision reported as carried, and which question files were dealt with. A folder
// remembered before delivery existed holds none of the last three.
export type Bound={handle:DirHandle;bound_at:string;readings:Record<string,string>;seen?:string[];carried?:{revision:number;at:number};asks?:Record<string,string>};
const DB='tsdpl-relay',STORE='folders',keyOf=(viewerId:string,projectId:string)=>viewerId+'|'+projectId;
function store<T>(mode:IDBTransactionMode,work:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 return new Promise((resolve,reject)=>{
  const opening=indexedDB.open(DB,1);opening.onupgradeneeded=()=>{opening.result.createObjectStore(STORE);};opening.onerror=()=>reject(opening.error);
  opening.onsuccess=()=>{const db=opening.result,tx=db.transaction(STORE,mode),request=work(tx.objectStore(STORE));tx.oncomplete=()=>{db.close();resolve(request.result);};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error);};};
 });
}
const readBound=async(viewerId:string,projectId:string):Promise<Bound|null>=>{const found=await store<Bound|undefined>('readonly',s=>s.get(keyOf(viewerId,projectId)));return found&&!folderProblem(found.handle)?{handle:found.handle,bound_at:String(found.bound_at||''),readings:found.readings&&typeof found.readings==='object'?found.readings:{},seen:Array.isArray(found.seen)?found.seen.filter(name=>typeof name==='string'):[],...(found.carried&&typeof found.carried==='object'?{carried:found.carried}:{}),...(found.asks&&typeof found.asks==='object'&&!Array.isArray(found.asks)?{asks:found.asks}:{})}:null;};
export const recallFolder=async(viewerId:string,projectId:string):Promise<Bound|null>=>{try{return await readBound(viewerId,projectId);}catch{return null;}};
// The folder remembered now, for a relay that is running and asks whether its own is still the one. Undefined when storage could not be read: that says
// nothing either way, and is kept apart from null, which says no folder is remembered.
export const storedFolder=async(viewerId:string,projectId:string):Promise<Bound|null|undefined>=>{try{return await readBound(viewerId,projectId);}catch{return undefined;}};
// Whether two remembered folders are one folder on disk. A handle read back from storage is a copy, so the browser is asked. A browser that cannot say is
// taken to mean yes: the moment the folder was bound already told the two apart, and a window must never let its folder go on a guess.
export const sameFolder=async(a:Bound,b:Bound):Promise<boolean>=>a.handle===b.handle||!a.handle.isSameEntry||await a.handle.isSameEntry(b.handle);
export const rememberFolder=async(viewerId:string,projectId:string,bound:Bound):Promise<void>=>{await store('readwrite',s=>s.put(bound,keyOf(viewerId,projectId)));};
export const forgetFolder=async(viewerId:string,projectId:string):Promise<void>=>{await store('readwrite',s=>s.delete(keyOf(viewerId,projectId)));};
// The other commercial this viewer already bound the same folder to, if any. One folder serves one commercial.
export async function boundElsewhere(viewerId:string,projectId:string,handle:DirHandle):Promise<string|null>{
 try{
  const keys=await store<IDBValidKey[]>('readonly',s=>s.getAllKeys()),mine=viewerId+'|';
  for(const key of keys){
   if(typeof key!=='string'||!key.startsWith(mine)||key===keyOf(viewerId,projectId))continue;
   const other=await store<Bound|undefined>('readonly',s=>s.get(key));
   if(other?.handle&&handle.isSameEntry&&await handle.isSameEntry(other.handle))return key.slice(mine.length);
  }
 }catch{/* Nothing remembered, or storage is unavailable: the gate file check still applies. */}
 return null;
}

// A note for the review page in this same browser: when the relay window here last carried. It stays in this browser and is sent nowhere.
// No note means this browser has no relay window, which says nothing about the Mac: a phone never has one. A page shows a line only when it has a note.
// front: how many files wait for the relay window to be in front. placing: a file's bytes are on their way now. A note written before
// either was noted carries neither. The note names no file.
export type RelayBeat={at:number;carried_at:number|null;moving:boolean;front?:number;placing?:true};
// The note for one moment of a relay, from what the relay itself reports. It is written on every tick, in the middle of a turn as well.
export const relayBeatOf=(view:{carried_at:number|null;problem:unknown;front?:number;doing?:unknown},now:number):RelayBeat=>({at:now,carried_at:view.carried_at,moving:!view.problem&&view.carried_at!==null,...(view.front?{front:view.front}:{}),...(view.doing?{placing:true as const}:{})});
// A relay with nothing to place asks the Site every few seconds. One that has had no answer for this long, and has no file on its way, is not moving.
export const BEAT_STALE_MS=30000,CARRIED_STALE_MS=60000,relayBeatKey=(viewerId:string,projectId:string)=>'tsdpl-relay-beat:'+viewerId+'|'+projectId;
export function writeRelayBeat(viewerId:string,projectId:string,beat:RelayBeat|null):void{
 try{if(beat)window.localStorage.setItem(relayBeatKey(viewerId,projectId),JSON.stringify(beat));else window.localStorage.removeItem(relayBeatKey(viewerId,projectId));}catch{/* Storage is off: the review page shows no relay line. */}
}
export function readRelayBeat(viewerId:string,projectId:string):RelayBeat|null{
 try{const raw=window.localStorage.getItem(relayBeatKey(viewerId,projectId)),beat:unknown=raw?JSON.parse(raw):null;if(!beat||typeof beat!=='object')return null;const {at,carried_at,moving}=beat as Record<string,unknown>;const {front,placing}=beat as Record<string,unknown>;return typeof at==='number'&&typeof moving==='boolean'&&(carried_at===null||typeof carried_at==='number')?{at,carried_at,moving,...(typeof front==='number'&&Number.isSafeInteger(front)&&front>0?{front}:{}),...(placing===true?{placing}:{})}:null;}catch{return null;}
}
// The words for that note, the same as the relay window's own. Null when there is no note to speak of.
export function relayBeatWords(beat:RelayBeat|null,now:number):{moving:boolean;text:string}|null{
 if(!beat)return null;
 if(!beat.moving||beat.carried_at===null||now-beat.at>BEAT_STALE_MS)return {moving:false,text:'No relay · nothing is moving'};
 // A file whose length can be read only with the relay window showing: the one thing here that needs him.
 if(beat.front)return {moving:false,text:'Relay on this Mac · '+(beat.front===1?'1 file waits':beat.front+' files wait')+' for its window to be in front'};
 if(beat.placing)return {moving:true,text:'Relay on this Mac · placing a file'};
 if(now-beat.carried_at>CARRIED_STALE_MS)return {moving:false,text:'No relay · nothing is moving'};
 const seconds=Math.max(0,Math.round((now-beat.carried_at)/1000));
 return {moving:true,text:'Relay on this Mac · carried '+(seconds<90?seconds+' s':Math.round(seconds/60)+' min')+' ago'};
}
