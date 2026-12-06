import {EXPORT_FORMAT,expectationsOf,judgeFile,missingObjects,manifestOf,jsonLines,filePath,type Expectation,type FileEntry,type Manifest,type TableEntry} from '../../../lib/production-line/export-plan';

// THE EXPORT, run from the owner's page. It reads every table page by page and every stored object one by one through the Site's
// read-only export route, writes them into the folder he chose, hashes each one, and writes EXPORT-MANIFEST.json last, so a folder with a manifest is a
// finished export. It changes nothing on the Site. No framework here: the page gives it a folder and a transport, and the tests give it stand-ins.
export type ExportSite={json(query:Record<string,string>):Promise<{status:number;json:unknown}>;bytes(key:string):Promise<{status:number;bytes:Uint8Array|null}>};
export type ExportFolder={write(path:string,data:Uint8Array|string):Promise<void>};
export type ExportProgress={phase:'tables'|'files'|'manifest'|'done';done:number;total:number;rows:number;bytes:number;problems:number;current:string};
type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const fail=(what:string,status:number,body:unknown)=>new Error(what+' failed ('+status+')'+(isObj(body)&&typeof body.error==='string'?': '+body.error:''));
export const MANIFEST_FILE='EXPORT-MANIFEST.json',TRIES=3;
export async function runExport(deps:{site:ExportSite;folder:ExportFolder;sha256:(data:Uint8Array)=>Promise<string>;now:()=>string;siteName:string;progress?:(p:ExportProgress)=>void;pause?:(ms:number)=>Promise<void>}):Promise<Manifest>{
 const {site,folder,sha256,now}=deps,started=now(),say=deps.progress||(()=>{}),pause=deps.pause||(ms=>new Promise(r=>setTimeout(r,ms))),encoder=new TextEncoder();
 const first=await site.json({part:'index'});if(first.status!==200||!isObj(first.json)||first.json.format!==EXPORT_FORMAT||!Array.isArray(first.json.tables))throw fail('Reading the list of tables',first.status,first.json);
 const listed=(first.json.tables as unknown[]).filter(isObj).map(t=>({name:String(t.name),rows:Number(t.rows)||0,redacted:Array.isArray(t.redacted)?t.redacted.map(String):[]}));
 const tables:TableEntry[]=[],expected:Expectation[]=[];let rowsSeen=0;
 // TABLES, each read whole before the next. Its rows are written as one file of JSON lines and hashed as written.
 for(const [i,table] of listed.entries()){
  const rows:Obj[]=[];let cursor='';
  for(;;){
   say({phase:'tables',done:i,total:listed.length,rows:rowsSeen+rows.length,bytes:0,problems:0,current:table.name});
   const got=await site.json({part:'table',name:table.name,...(cursor?{cursor}:{})});
   if(got.status!==200||!isObj(got.json)||got.json.name!==table.name||!Array.isArray(got.json.rows))throw fail('Reading '+table.name,got.status,got.json);
   rows.push(...(got.json.rows as unknown[]).filter(isObj));
   const next=got.json.next;if(typeof next!=='string'||!next)break;cursor=next;
  }
  const text=jsonLines(rows),file='tables/'+table.name+'.jsonl',bytes=encoder.encode(text);
  await folder.write(file,bytes);
  tables.push({name:table.name,rows:rows.length,file,sha256:await sha256(bytes),redacted:table.redacted});
  expected.push(...expectationsOf(table.name,rows));rowsSeen+=rows.length;
 }
 // STORED OBJECTS: every key the store lists, fetched whole, hashed, written under files/, and judged against what the rows expect of it.
 const keys:{key:string;size:number}[]=[];let cursor='';
 for(;;){
  const got=await site.json({part:'objects',...(cursor?{cursor}:{})});
  if(got.status!==200||!isObj(got.json)||!Array.isArray(got.json.objects))throw fail('Listing the stored files',got.status,got.json);
  for(const o of (got.json.objects as unknown[]).filter(isObj))if(typeof o.key==='string')keys.push({key:o.key,size:Number(o.size)||0});
  const next=got.json.next;if(typeof next!=='string'||!next)break;cursor=next;
 }
 const files:FileEntry[]=[];let bytesSeen=0,problems=0;
 for(const [i,item] of keys.entries()){
  say({phase:'files',done:i,total:keys.length,rows:rowsSeen,bytes:bytesSeen,problems,current:item.key});
  let bytes:Uint8Array|null=null;
  for(let attempt=0;attempt<TRIES&&!bytes;attempt++){
   const got=await site.bytes(item.key).catch(()=>({status:0,bytes:null}));
   if(got.status===200&&got.bytes)bytes=got.bytes;else if(attempt<TRIES-1)await pause(1000*(attempt+1));
  }
  const digest=bytes?await sha256(bytes):null,path=filePath(item.key);
  if(bytes&&path)await folder.write(path,bytes);
  const entry=judgeFile(item.key,bytes?bytes.byteLength:item.size,digest,expected);
  files.push(entry);if(entry.problem)problems++;bytesSeen+=bytes?bytes.byteLength:0;
 }
 // THE MANIFEST, written last.
 say({phase:'manifest',done:keys.length,total:keys.length,rows:rowsSeen,bytes:bytesSeen,problems,current:MANIFEST_FILE});
 const manifest=manifestOf(deps.siteName,started,now(),tables,files,missingObjects(expected,new Set(keys.map(k=>k.key))));
 await folder.write(MANIFEST_FILE,JSON.stringify(manifest,null,1)+'\n');
 say({phase:'done',done:keys.length,total:keys.length,rows:manifest.totals.rows,bytes:manifest.totals.bytes,problems:manifest.totals.problems,current:''});
 return manifest;
}
