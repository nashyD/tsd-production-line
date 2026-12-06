// A small adapter over the browser's folder access, for pages that read files a producing session left in a folder.
// Where the browser has the File System Access API (Chrome, Edge) a folder can be picked or dropped once and its
// handle remembered. Elsewhere (Safari, Firefox) a folder dropped or picked on each visit is read the same way.
// A page sees one shape, Folder, whichever it was.
//
// Reading is the only thing a page gets by default. Asking for write access is a separate call, askToWrite, that
// nothing here makes for itself. Everything read through a Folder is data from outside: names, sizes and
// contents are whatever sits on disk, and the caller checks all of it before believing any of it.

// The parts of the File System Access API this adapter leans on. A test can stand in for any of them.
export type AccessMode='read'|'readwrite';
export type Access='granted'|'prompt'|'denied';
export type FileHandleLike={kind:'file';name:string;getFile():Promise<File>};
export type DirectoryHandleLike={kind:'directory';name:string;getFileHandle(name:string):Promise<FileHandleLike>;getDirectoryHandle(name:string):Promise<DirectoryHandleLike>;entries():AsyncIterable<[string,FileHandleLike|DirectoryHandleLike]>;queryPermission?(descriptor:{mode:AccessMode}):Promise<Access>;requestPermission?(descriptor:{mode:AccessMode}):Promise<Access>;isSameEntry?(other:DirectoryHandleLike):Promise<boolean>};
// A file opened for reading: its size is known before a byte is read, and it reads as a stream or whole.
export type FolderFile=Pick<File,'name'|'size'|'lastModified'|'stream'|'arrayBuffer'|'text'>;
export type FolderEntry={name:string;kind:'file'|'directory'};
// handle is present only for a folder the browser can remember. cut is how many files of a plain file list were left unread because the list was too long.
export type Folder={name:string;via:'handle'|'drop'|'files';handle?:DirectoryHandleLike;cut?:number;list(most?:number):Promise<FolderEntry[]>;folder(name:string):Promise<Folder|null>;file(name:string):Promise<FolderFile|null>};

// One path segment and nothing else: no separator, no dot segment, no control character. Every name is checked here
// before it reaches the disk, so a name read from a file can never walk out of the folder it was read in.
export const safeName=(name:unknown):name is string=>typeof name==='string'&&name.length>0&&name.length<=255&&name!=='.'&&name!=='..'&&!/[\/\\\x00-\x1f\x7f]/.test(name);
// A folder is listed up to this many entries unless the caller asks for another bound; one holding more is someone's mistake or mischief, and the rest is left unread.
export const MAX_ENTRIES=2000;
const missing=(error:unknown)=>error instanceof Error&&(error.name==='NotFoundError'||error.name==='TypeMismatchError');

export function folderFromHandle(handle:DirectoryHandleLike):Folder {
  return {name:handle.name,via:'handle',handle,
    async list(most=MAX_ENTRIES) {const out:FolderEntry[]=[];for await(const [name,entry] of handle.entries()) {if(out.length>=most) break;if(safeName(name)&&(entry.kind==='file'||entry.kind==='directory')) out.push({name,kind:entry.kind});}return out;},
    async folder(name) {if(!safeName(name)) return null;try {const next=await handle.getDirectoryHandle(name);return next.kind==='directory'?folderFromHandle(next):null;} catch(error) {if(missing(error)) return null;throw error;}},
    async file(name) {if(!safeName(name)) return null;try {const next=await handle.getFileHandle(name);return next.kind==='file'?await next.getFile():null;} catch(error) {if(missing(error)) return null;throw error;}}};
}

// A plain list of files, as a folder input or a drop without folder support gives them. Each file's relative path places it;
// a path with an unsafe segment is left out. When every file sits under one top folder, that folder is the root.
// A list longer than the bound is cut by whole folders, never through the middle of one, and the folders kept are the ones whose
// names sort last, which for folders named by time are the newest. How many files were left out is reported as cut.
type Tree={folders:Map<string,Tree>;files:Map<string,File>};
export function folderFromFiles(files:File[],name='Chosen files',most=MAX_ENTRIES*4):Folder {
  const root:Tree={folders:new Map(),files:new Map()},groups=new Map<string,[string[],File][]>();let kept=0,cut=0,full=false;
  for(const file of files) {const parts=((file as File&{webkitRelativePath?:string}).webkitRelativePath||file.name).split('/'),inside=parts.slice(0,-1).join('/');groups.set(inside,[...(groups.get(inside)||[]),[parts,file]]);}
  for(const inside of Array.from(groups.keys()).sort().reverse()) {
    const group=groups.get(inside)!;if(full||(kept&&kept+group.length>most)) {full=true;cut+=group.length;continue;}
    kept+=group.length;
    for(const [parts,file] of group) {
      if(!parts.every(safeName)) continue;
      let at=root;for(const part of parts.slice(0,-1)) {let next=at.folders.get(part);if(!next) {next={folders:new Map(),files:new Map()};at.folders.set(part,next);}at=next;}
      at.files.set(parts[parts.length-1],file);
    }
  }
  const wrap=(tree:Tree,label:string):Folder=>({name:label,via:'files',
    async list(most=MAX_ENTRIES) {return [...Array.from(tree.folders.keys(),(key):FolderEntry=>({name:key,kind:'directory'})),...Array.from(tree.files.keys(),(key):FolderEntry=>({name:key,kind:'file'}))].slice(0,most);},
    async folder(key) {const next=safeName(key)?tree.folders.get(key):undefined;return next?wrap(next,key):null;},
    async file(key) {return (safeName(key)&&tree.files.get(key))||null;}});
  const only=!root.files.size&&root.folders.size===1?Array.from(root.folders)[0]:null;
  return {...(only?wrap(only[1],only[0]):wrap(root,name)),...(cut?{cut}:{})};
}

// A folder dropped in a browser without handles, read through the older entry interface. Nothing can be remembered from it.
type EntryLike={isFile:boolean;isDirectory:boolean;name:string};
type FileEntryLike=EntryLike&{file(done:(file:File)=>void,failed:(error:unknown)=>void):void};
type DirectoryEntryLike=EntryLike&{createReader():{readEntries(done:(entries:EntryLike[])=>void,failed:(error:unknown)=>void):void};getFile(name:string,options:object,done:(entry:FileEntryLike)=>void,failed:(error:unknown)=>void):void;getDirectory(name:string,options:object,done:(entry:DirectoryEntryLike)=>void,failed:(error:unknown)=>void):void};
export function folderFromEntry(entry:DirectoryEntryLike):Folder {
  return {name:entry.name,via:'drop',
    async list(most=MAX_ENTRIES) {
      const reader=entry.createReader(),out:FolderEntry[]=[];
      // The reader hands entries over in batches and says it is done with an empty one.
      for(;;) {const batch=await new Promise<EntryLike[]>((done,failed)=>reader.readEntries(done,failed));if(!batch.length||out.length>=most) break;for(const item of batch) if(safeName(item.name)) out.push({name:item.name,kind:item.isDirectory?'directory':'file'});}
      return out.slice(0,most);
    },
    async folder(name) {if(!safeName(name)) return null;return new Promise<Folder|null>(done=>entry.getDirectory(name,{},next=>done(next.isDirectory?folderFromEntry(next):null),()=>done(null)));},
    async file(name) {if(!safeName(name)) return null;return new Promise<FolderFile|null>(done=>entry.getFile(name,{},next=>next.isFile?next.file(done,()=>done(null)):done(null),()=>done(null)));}};
}

type PickerWindow=Window&{showDirectoryPicker?:(options:{id?:string;mode?:AccessMode})=>Promise<DirectoryHandleLike>};
type DroppedItem={kind:string;getAsFileSystemHandle?:()=>Promise<FileHandleLike|DirectoryHandleLike|null>;webkitGetAsEntry?:()=>EntryLike|null};
// True where the browser can hand over a folder that can be remembered between visits.
export const canRemember=()=>typeof window!=='undefined'&&typeof (window as PickerWindow).showDirectoryPicker==='function'&&typeof indexedDB!=='undefined';
// Opens the browser's own folder chooser for reading. Null when the person closes it without choosing.
export async function pickFolder(id='tsdpl-folder'):Promise<Folder|null> {
  const picker=(window as PickerWindow).showDirectoryPicker;if(!picker) return null;
  try {return folderFromHandle(await picker.call(window,{id,mode:'read'}));} catch(error) {if(error instanceof Error&&error.name==='AbortError') return null;throw error;}
}
// What was dropped, as a folder. The drop's items are only alive while the drop event is being handled, so everything is taken
// from them at once, before the first wait. A dropped folder wins; loose files are gathered into one flat folder.
export function takeDrop(transfer:DataTransfer|null):Promise<Folder|null> {
  if(!transfer) return Promise.resolve(null);
  const items=(Array.from(transfer.items||[]) as unknown as DroppedItem[]).filter(item=>item.kind==='file'),loose=Array.from(transfer.files||[]);
  const handles=items.map(item=>typeof item.getAsFileSystemHandle==='function'?item.getAsFileSystemHandle().catch(()=>null):null),entries=items.map(item=>typeof item.webkitGetAsEntry==='function'?item.webkitGetAsEntry():null);
  return (async()=>{
    for(const pending of handles) {const handle=pending&&await pending;if(handle&&handle.kind==='directory') return folderFromHandle(handle);}
    const folder=entries.find(entry=>entry?.isDirectory);if(folder) return folderFromEntry(folder as DirectoryEntryLike);
    return loose.length?folderFromFiles(loose,'Dropped files'):null;
  })();
}

// Whether the folder can be read right now. With ask true the browser may show its own prompt, which it only does in answer
// to a click. A folder that came from a drop or a file list is readable for as long as the page is open.
export async function readAccess(folder:Folder,ask=false):Promise<Access> {
  const handle=folder.handle;if(!handle?.queryPermission) return 'granted';
  const now=await handle.queryPermission({mode:'read'});
  return now==='prompt'&&ask&&handle.requestPermission?handle.requestPermission({mode:'read'}):now;
}
// True when two folders are the same place on disk, as far as the browser can tell. Only folders it holds handles for can be compared.
export async function sameFolder(a:Folder,b:Folder):Promise<boolean> {
  if(a===b) return true;
  if(!a.handle?.isSameEntry||!b.handle) return false;
  try {return await a.handle.isSameEntry(b.handle);} catch {return false;}
}
// Asking to write is its own explicit step, kept apart from reading so that a page that only reads can never widen
// what it holds by accident. Nothing in this file calls it. It answers "denied" where a folder cannot be written at all.
export async function askToWrite(folder:Folder):Promise<Access> {
  const handle=folder.handle;if(!handle?.requestPermission) return 'denied';
  return handle.requestPermission({mode:'readwrite'});
}

// Remembering. One folder per signed-in account, commercial and purpose, under a key made of exactly those three, so
// the page of one commercial has no way to ask for another's folder. Only the handle is kept: no file, no file name
// inside the folder, no contents.
export type FolderStore={get(key:string):Promise<unknown>;set(key:string,value:unknown):Promise<void>;delete(key:string):Promise<void>};
type Kept={viewer_id:string;project_id:string;purpose:string;name:string;saved_at:string;handle:DirectoryHandleLike};
export const folderKey=(viewerId:string,projectId:string,purpose='handoff')=>JSON.stringify([purpose,viewerId,projectId]);
// The browser's own store for this Site. Null where the browser has none, in which case nothing is remembered.
export function browserStore(name='tsdpl-folders'):FolderStore|null {
  if(typeof indexedDB==='undefined') return null;
  const open=()=>new Promise<IDBDatabase>((done,failed)=>{const request=indexedDB.open(name,1);request.onupgradeneeded=()=>{request.result.createObjectStore('folders');};request.onsuccess=()=>done(request.result);request.onerror=()=>failed(request.error);request.onblocked=()=>failed(new Error('The browser store is busy'));});
  const run=async<T>(mode:IDBTransactionMode,work:(store:IDBObjectStore)=>IDBRequest<T>)=>{const db=await open();try {return await new Promise<T>((done,failed)=>{const request=work(db.transaction('folders',mode).objectStore('folders'));request.onsuccess=()=>done(request.result);request.onerror=()=>failed(request.error);});} finally {db.close();}};
  return {get:key=>run('readonly',store=>store.get(key)),set:async(key,value)=>{await run('readwrite',store=>store.put(value,key));},delete:async key=>{await run('readwrite',store=>store.delete(key));}};
}
// True when the folder was kept. A folder without a handle cannot be kept and the answer is false.
export async function rememberFolder(store:FolderStore|null,viewerId:string,projectId:string,folder:Folder,purpose='handoff'):Promise<boolean> {
  if(!store||!folder.handle) return false;
  const kept:Kept={viewer_id:viewerId,project_id:projectId,purpose,name:folder.name,saved_at:new Date().toISOString(),handle:folder.handle};
  try {await store.set(folderKey(viewerId,projectId,purpose),kept);return true;} catch {return false;}
}
// The folder kept for exactly this account, commercial and purpose, or null. What comes back is checked against all three again before it is used.
export async function recallFolder(store:FolderStore|null,viewerId:string,projectId:string,purpose='handoff'):Promise<{folder:Folder;savedAt:string}|null> {
  if(!store) return null;
  let kept:Partial<Kept>|null=null;try {kept=await store.get(folderKey(viewerId,projectId,purpose)) as Partial<Kept>|null;} catch {return null;}
  if(!kept||kept.viewer_id!==viewerId||kept.project_id!==projectId||kept.purpose!==purpose||!kept.handle||kept.handle.kind!=='directory') return null;
  return {folder:folderFromHandle(kept.handle),savedAt:typeof kept.saved_at==='string'?kept.saved_at:''};
}
export async function forgetFolder(store:FolderStore|null,viewerId:string,projectId:string,purpose='handoff') {
  if(store) try {await store.delete(folderKey(viewerId,projectId,purpose));} catch { /* Nothing was kept, or the store is gone; either way nothing is remembered. */ }
}

// The folders directly inside this one whose names fit the pattern and that hold the marker file, oldest name first.
// A folder still being written has no marker yet and is passed over. When more fit than "most", the newest are the ones
// looked at, and tally.older says how many older ones were not looked at so the caller can say so. If the folder itself
// holds the marker and its own name fits, it is the one answer: that is a single finished folder picked or dropped directly.
export async function foldersHolding(root:Folder,marker:string,pattern:RegExp,most=100,tally?:{older:number}):Promise<Folder[]> {
  if(tally) tally.older=0;
  if(pattern.test(root.name)&&await root.file(marker)) return [root];
  const names=(await root.list(MAX_ENTRIES*10)).filter(entry=>entry.kind==='directory'&&pattern.test(entry.name)).map(entry=>entry.name).sort().reverse(),found:Folder[]=[];let looked=0;
  for(const name of names) {if(found.length>=most) break;looked++;const next=await root.folder(name);if(next&&await next.file(marker)) found.push(next);}
  if(tally) tally.older=names.length-looked;
  return found.reverse();
}
