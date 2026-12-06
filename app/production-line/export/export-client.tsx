'use client';
import {useState} from 'react';
import {runExport,MANIFEST_FILE,type ExportProgress,type ExportFolder,type ExportSite} from './export-core';
import type {Manifest} from '../../../lib/production-line/export-plan';

// THE EXPORT PAGE. One tap: he picks a folder, and every table and every stored file is written into a new folder inside it, with a manifest that counts
// and hashes each one. Nothing on the Site changes. A disk with room is best, such as an external drive.
type DirHandle={name:string;getDirectoryHandle(name:string,o?:{create?:boolean}):Promise<DirHandle>;getFileHandle(name:string,o?:{create?:boolean}):Promise<{createWritable():Promise<{write(d:BufferSource|string):Promise<void>;close():Promise<void>}>}>};
const API='/api/production-line/export';
const site:ExportSite={
 async json(query){const r=await fetch(API+'?'+new URLSearchParams(query),{cache:'no-store',credentials:'same-origin'});let body:unknown=null;try{body=await r.json();}catch{/* A reply that is not JSON is said by its status. */}return {status:r.status,json:body};},
 async bytes(key){const r=await fetch(API+'?'+new URLSearchParams({part:'object',key}),{cache:'no-store',credentials:'same-origin'});return {status:r.status,bytes:r.ok?new Uint8Array(await r.arrayBuffer()):null};},
};
const sha256=async(data:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data as BufferSource)),b=>b.toString(16).padStart(2,'0')).join('');
function folderOf(root:DirHandle):ExportFolder{
 return {async write(path,data){const parts=path.split('/');let dir=root;for(const part of parts.slice(0,-1))dir=await dir.getDirectoryHandle(part,{create:true});
  const file=await dir.getFileHandle(parts.at(-1) as string,{create:true}),out=await file.createWritable();await out.write(typeof data==='string'?data:data as BufferSource);await out.close();}};
}
const stamp=()=>new Date().toISOString().replace(/[-:]/g,'').replace(/\..*$/,'').replace('T','-');
const size=(n:number)=>n>=1073741824?(n/1073741824).toFixed(2)+' GB':n>=1048576?(n/1048576).toFixed(1)+' MB':Math.round(n/1024)+' KB';
export default function ExportClient(){
 const [state,setState]=useState<'idle'|'running'|'done'|'failed'>('idle'),[progress,setProgress]=useState<ExportProgress|null>(null),[result,setResult]=useState<Manifest|null>(null),[error,setError]=useState(''),[where,setWhere]=useState('');
 async function start(){
  const pick=(window as unknown as {showDirectoryPicker?:(o:object)=>Promise<DirHandle>}).showDirectoryPicker;
  if(!pick){setError('This browser cannot write to a folder. Open this page in Chrome or Edge on a computer.');setState('failed');return;}
  let root:DirHandle;try{root=await pick({mode:'readwrite',id:'tsdpl-export'});}catch{return;}
  const name='tsdpl-export-'+stamp();setWhere(root.name+'/'+name);setError('');setResult(null);setState('running');
  try{const dir=await root.getDirectoryHandle(name,{create:true});
   const manifest=await runExport({site,folder:folderOf(dir),sha256,now:()=>new Date().toISOString(),siteName:location.origin,progress:setProgress});
   setResult(manifest);setState('done');}
  catch(e){setError(e instanceof Error?e.message:'The export stopped.');setState('failed');}
 }
 const p=progress;
 return <div className="line-app line-refined lg"><main className="lg-main"><section className="lg-hand" style={{maxWidth:640,margin:'40px auto',padding:'0 16px'}}>
  <h1 className="lg-h1">Export the production line</h1>
  <p className="lg-lede">Saves everything the Site keeps into a folder you pick: every commercial&apos;s record, history, notes and decisions, and every stored file, with a manifest that checks each one. Nothing on the Site changes.</p>
  <p className="lg-lede">Pick a folder on a disk with room, such as an external drive. The files can take several GB.</p>
  {state!=='running'&&<button type="button" className="lg-btn" onClick={()=>{void start();}}><span className="lg-btn-t"><span>{state==='idle'?'Choose a folder and export':'Export again into a new folder'}</span></span></button>}
  {state==='running'&&p&&<p className="lg-sub" role="status">{p.phase==='tables'?'Reading records: '+p.current+' ('+(p.done+1)+' of '+p.total+' tables, '+p.rows+' rows)':p.phase==='files'?'Saving files: '+(p.done+1)+' of '+p.total+' · '+size(p.bytes)+(p.problems?' · '+p.problems+' problems so far':''):'Writing the manifest'}</p>}
  {state==='running'&&!p&&<p className="lg-sub" role="status">Starting…</p>}
  {state==='done'&&result&&<div role="status"><p className="lg-sub"><strong>{result.complete?'Done. Everything checks out.':'Done, with '+result.totals.problems+(result.totals.problems===1?' problem':' problems')+'.'}</strong></p>
   <p className="lg-sub">{result.totals.tables} tables · {result.totals.rows} rows · {result.totals.files} files · {size(result.totals.bytes)} · {result.totals.matched} files matched their records{result.totals.unreferenced?' · '+result.totals.unreferenced+' files no record names':''}</p>
   <p className="lg-sub">Saved in {where}. {MANIFEST_FILE} lists every table and file with its hash.</p>
   {!result.complete&&<ul className="lg-sub">{[...result.files.filter(f=>f.problem).map(f=>f.key+': '+f.problem),...result.missing.map(m=>m.key+': named by '+m.by+' but not stored')].slice(0,12).map(line=><li key={line}>{line}</li>)}</ul>}</div>}
  {state==='failed'&&<p className="lg-sub" role="alert">{error||'The export stopped.'} Nothing on the Site changed. Try again.</p>}
 </section></main></div>;
}
