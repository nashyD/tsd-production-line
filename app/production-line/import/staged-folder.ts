// The hand-offs the producer's link staged on the Site (2026-10-20), as a hand-off folder for this page, so the owner never has to find the right file to import.
// The page reads it exactly as it reads a folder on this Mac: READY.json, the plan and each copy, hashed against its name before
// anything is believed, then the same dry run and the same one tap on Import. Nothing to connect, choose or find, on a phone too. Read only.
import {safeName,type Folder,type FolderEntry,type FolderFile} from '../folder-access';
import {STAGED_CHUNK} from '../../../lib/production-line/staged-handoff';

export const STAGED_FOLDER_NAME='Staged on the production line';
type Listing={name:string;ready_bytes:number;plan_bytes:number;files:{sha256:string;size:number}[];staged_by:string;staged_at:string};
const fileOf=(name:string,size:number,bytes:()=>Promise<Uint8Array>,text?:()=>Promise<string>):FolderFile=>({name,size,lastModified:0,
 async arrayBuffer(){const b=await bytes();return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer;},
 async text(){return text?await text():new TextDecoder().decode(await bytes());},
 stream(){throw new Error('Read the file whole');}} as unknown as FolderFile);
export const isStagedFolder=(folder:Folder|null|undefined)=>!!folder&&!folder.handle&&folder.name===STAGED_FOLDER_NAME;

// fetcher and base are for a test; the page uses its own address and its sign-in.
export function stagedFolder(projectId:string,fetcher:typeof fetch=(...a)=>fetch(...a),base=''):Folder{
 const api=base+'/api/production-line/staged?project_id='+encodeURIComponent(projectId);
 let listing:Listing[]=[];
 const read=async(url:string)=>{const r=await fetcher(url,{cache:'no-store',credentials:'same-origin',redirect:'manual'});if(r.status!==200)throw new Error('The Site answered '+r.status+' for a staged hand-off');return r;};
 const refresh=async()=>{const out=await (await read(api)).json() as {staged?:unknown};listing=Array.isArray(out.staged)?out.staged as Listing[]:[];return listing;};
 const handoff=(item:Listing):Folder=>{
  const at=api+'&name='+encodeURIComponent(item.name);let ready:string|null=null,plan:string|null=null;
  return {name:item.name,via:'files',
   async list(){return [{name:'READY.json',kind:'file'},{name:'IMPORT-PLAN.json',kind:'file'},...item.files.map(f=>({name:f.sha256,kind:'file'}))] as FolderEntry[];},
   async folder(){return null;},
   async file(name){
    if(name==='READY.json'){const text=async()=>ready??=await (await read(at+'&file=READY.json')).text();return fileOf(name,item.ready_bytes,async()=>new TextEncoder().encode(await text()),text);}
    if(name==='IMPORT-PLAN.json'){const text=async()=>plan??=await (await read(at+'&file=IMPORT-PLAN.json')).text();return fileOf(name,item.plan_bytes,async()=>new TextEncoder().encode(await text()),text);}
    const f=item.files.find(x=>x.sha256===name);if(!f)return null;
    // Read in parts no larger than the Site may answer with, put back together in order. The page hashes the whole against its name next.
    return fileOf(name,f.size,async()=>{
     const out=new Uint8Array(f.size);
     for(let offset=0;offset<f.size;offset+=STAGED_CHUNK){
      const length=Math.min(STAGED_CHUNK,f.size-offset),part=new Uint8Array(await (await read(at+'&sha256='+f.sha256+'&offset='+offset+'&length='+length)).arrayBuffer());
      if(part.byteLength!==length)throw new Error('A part of a staged file came back short');out.set(part,offset);
     }
     return out;
    });
   }};
 };
 return {name:STAGED_FOLDER_NAME,via:'files',
  async list(){return (await refresh()).map(item=>({name:item.name,kind:'directory'}) as FolderEntry);},
  async folder(name){if(!safeName(name))return null;const item=listing.find(x=>x.name===name)||(await refresh()).find(x=>x.name===name);return item?handoff(item):null;},
  async file(){return null;}};
}
