// The hand-off folder the relay hub already reaches. The hub keeps one saved grant to the dedicated TSDPL Relay folder in this browser; a producing
// session leaves its hand-offs in TSDPL Relay/<commercial id>/handoff. This page opens that one folder through the same saved grant: read only, never
// created, and only when the browser says the grant still stands. Nothing here asks for permission, writes, or remembers anything of its own, so
// letting go of the folder on this page never touches the hub's connection. When any of that fails the page falls back to its own folder or the picker.
import {recallRoot,projectFolderName} from '../relay/relay-root';
import type {DirHandle} from '../relay/relay-folder';
import {folderFromHandle,type DirectoryHandleLike,type Folder} from '../folder-access';

export const HANDOFF_FOLDER='handoff';
type ReadableRoot=DirHandle&{queryPermission?(options:{mode:'read'|'readwrite'}):Promise<string>};
const granted=async(handle:ReadableRoot)=>{try{return handle.queryPermission?await handle.queryPermission({mode:'read'})==='granted':false;}catch{return false;}};

// TSDPL Relay/<projectId>/handoff as a read-only folder, or null with nothing asked and nothing made.
export async function relayHandoff(viewerId:string,projectId:string):Promise<Folder|null>{
 let name:string;try{name=projectFolderName(projectId);}catch{return null;}
 const saved=await recallRoot(viewerId);if(saved.kind!=='saved')return null;
 const root=saved.bound.handle as ReadableRoot;if(!await granted(root))return null;
 try{
  const project=await root.getDirectoryHandle(name,{create:false}),folder=await project.getDirectoryHandle(HANDOFF_FOLDER,{create:false});
  const resolved=root.resolve?await root.resolve(folder):null;
  if(folder.kind!=='directory'||folder.name!==HANDOFF_FOLDER||!resolved||resolved.length!==2||resolved[0]!==name||resolved[1]!==HANDOFF_FOLDER)return null;
  return folderFromHandle(folder as unknown as DirectoryHandleLike);
 }catch{return null;}
}

// Whether a folder someone chose is one dated hand-off inside this commercial's relay hand-off folder. Then the page uses that hand-off folder itself,
// which keeps working for every later hand-off, in place of the one dated folder.
export async function insideRelayHandoff(viewerId:string,projectId:string,chosen:Folder):Promise<boolean>{
 if(!chosen.handle)return false;
 let name:string;try{name=projectFolderName(projectId);}catch{return false;}
 const saved=await recallRoot(viewerId);if(saved.kind!=='saved')return false;
 const root=saved.bound.handle as ReadableRoot;if(!await granted(root)||!root.resolve)return false;
 try{const resolved=await root.resolve(chosen.handle as unknown as DirHandle);return !!resolved&&resolved.length===3&&resolved[0]===name&&resolved[1]===HANDOFF_FOLDER;}catch{return false;}
}
