import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {sqlDatabase} from './sql';
// THE STORED FILES ON VERCEL. The production line was written against Cloudflare R2: head, get with a range, put with the SHA-256 the
// bytes must have, and list. This adapter keeps those calls. On Vercel the bytes live in a private Blob store; on a developer's Mac and in the tests, in a
// folder. Either way, an object counts as stored only once its bytes have been read back and found to have the SHA-256 and size expected of them, and
// that finding is kept in media_objects. head() answers from that table, so the read that checks every file of a commercial costs no network call per file.
// A Vercel Function cannot carry a body over 4.5 MB in or out, so on Vercel a file is uploaded straight to Blob with a URL signed for that one pathname,
// then verified here (verify), and it is read through a short-lived signed URL (readUrl) after the sign-in check.
export type StoredObject={key:string;size:number;uploaded:Date;httpEtag:string;checksums:{sha256:ArrayBuffer}};
export type StoredBody=StoredObject&{body:ReadableStream<Uint8Array>;range?:{offset:number;length:number}};
export type MediaStore={
 kind:'folder'|'blob';
 head(key:string):Promise<StoredObject|null>;
 // head() of many keys in a few statements: the stored objects found, by key. A key with none is left out.
 heads(keys:readonly string[]):Promise<Map<string,StoredObject>>;
 get(key:string,options?:{range?:Headers}):Promise<StoredBody|null>;
 put(key:string,body:ReadableStream<Uint8Array>|Uint8Array,options:{httpMetadata?:{contentType?:string};sha256:ArrayBuffer|string;size?:number}):Promise<StoredObject>;
 list(options?:{limit?:number;cursor?:string}):Promise<{objects:{key:string;size:number;uploaded:Date}[];truncated:boolean;cursor?:string}>;
 // Read the bytes stored at key, hash them and record them as stored when they are exactly what was expected. Null when they are not, or not there.
 verify(key:string,expected:{sha256:string;size:number;contentType?:string}):Promise<StoredObject|null>;
 // Where a signed-in reader may fetch the bytes directly, for a short while. Null where the store serves them itself (the folder).
 readUrl(key:string):Promise<string|null>;
 remove(key:string):Promise<void>;
};
export class MediaError extends Error{constructor(readonly code:'checksum'|'length'|'key',message:string){super(message);}}
const KEY=/^[A-Za-z0-9._:-]+(?:\/[A-Za-z0-9._:-]+)*$/;
const hexOf=(v:ArrayBuffer|string)=>typeof v==='string'?v:Array.from(new Uint8Array(v),b=>b.toString(16).padStart(2,'0')).join('');
const bufferOf=(hex:string)=>Uint8Array.from(hex.match(/../g)||[],pair=>parseInt(pair,16)).buffer;
function checkKey(key:string){if(typeof key!=='string'||key.length>1024||!KEY.test(key)||key.split('/').some(part=>part==='.'||part==='..'))throw new MediaError('key','This stored file key cannot be used');}
// The verified-objects table. Created on first use, so a store that predates it needs no separate step.
let ready:Promise<void>|null=null;
async function table(){ready??=sqlDatabase().exec('CREATE TABLE IF NOT EXISTS media_objects (key TEXT PRIMARY KEY NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, content_type TEXT, verified_at TEXT NOT NULL)');return ready;}
async function recorded(key:string):Promise<StoredObject|null>{
 await table();const row=await sqlDatabase().prepare('SELECT key,size,sha256,verified_at FROM media_objects WHERE key=?').bind(key).first<{key:string;size:number;sha256:string;verified_at:string}>();
 return row?{key:row.key,size:Number(row.size),uploaded:new Date(row.verified_at),httpEtag:'"'+row.sha256+'"',checksums:{sha256:bufferOf(row.sha256)}}:null;
}
// The same finding for many keys, a hundred to a statement, so the read that checks every file of a commercial is a few statements and not one per file.
async function recordedMany(keys:readonly string[]):Promise<Map<string,StoredObject>>{
 await table();const out=new Map<string,StoredObject>(),unique=[...new Set(keys)];
 for(let i=0;i<unique.length;i+=100){
  const part=unique.slice(i,i+100),rows=await sqlDatabase().prepare('SELECT key,size,sha256,verified_at FROM media_objects WHERE key IN ('+part.map(()=>'?').join(',')+')').bind(...part).all<{key:string;size:number;sha256:string;verified_at:string}>();
  for(const row of rows.results)out.set(row.key,{key:row.key,size:Number(row.size),uploaded:new Date(row.verified_at),httpEtag:'"'+row.sha256+'"',checksums:{sha256:bufferOf(row.sha256)}});
 }
 return out;
}
async function record(key:string,size:number,sha256:string,contentType:string|null){
 await table();const now=new Date().toISOString();
 await sqlDatabase().prepare('INSERT INTO media_objects (key,size,sha256,content_type,verified_at) VALUES (?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET size=excluded.size,sha256=excluded.sha256,content_type=excluded.content_type,verified_at=excluded.verified_at').bind(key,size,sha256,contentType,now).run();
 return {key,size,uploaded:new Date(now),httpEtag:'"'+sha256+'"',checksums:{sha256:bufferOf(sha256)}};
}
async function forget(key:string){await table();await sqlDatabase().prepare('DELETE FROM media_objects WHERE key=?').bind(key).run();}
// A byte range from a Range header, as R2 reads one: bytes=a-b, bytes=a- or bytes=-n. Anything else is no range.
function rangeOf(headers:Headers|undefined,size:number):{offset:number;length:number}|undefined{
 const m=/^bytes=(\d*)-(\d*)$/.exec(headers?.get('range')||'');if(!m||(!m[1]&&!m[2]))return undefined;
 if(!m[1]){const n=Math.min(size,Number(m[2]));return {offset:size-n,length:n};}
 const offset=Number(m[1]),end=m[2]?Math.min(size-1,Number(m[2])):size-1;return offset<size&&end>=offset?{offset,length:end-offset+1}:undefined;
}
async function bytesOf(body:ReadableStream<Uint8Array>|Uint8Array):Promise<Uint8Array>{if(body instanceof Uint8Array)return body;return new Uint8Array(await new Response(body).arrayBuffer());}

// THE FOLDER. TSDPL_MEDIA_DIR, or .data/media beside the app.
function folderStore():MediaStore{
 // Runtime-only local storage is supplied by the developer; it is not a deployment input.
 const root=path.resolve(/*turbopackIgnore: true*/ process.env.TSDPL_MEDIA_DIR||'.data/media'),at=(key:string)=>{checkKey(key);return path.join(/*turbopackIgnore: true*/ root,...key.split('/'));};
 const store:MediaStore={kind:'folder',
  async head(key){const known=await recorded(key);if(!known)return null;try{return fs.statSync(at(key)).size===known.size?known:null;}catch{return null;}},
  async heads(keys){const known=await recordedMany(keys);for(const [key,object] of known){try{if(fs.statSync(at(key)).size!==object.size)known.delete(key);}catch{known.delete(key);}}return known;},
  async get(key,options){
   const known=await store.head(key);if(!known)return null;const range=rangeOf(options?.range,known.size);
   const stream=fs.createReadStream(at(key),range?{start:range.offset,end:range.offset+range.length-1}:{});
   return {...known,body:Readable.toWeb(stream) as ReadableStream<Uint8Array>,...(range?{range}:{})};
  },
  async put(key,body,options){
   const bytes=await bytesOf(body),want=hexOf(options.sha256),got=createHash('sha256').update(bytes).digest('hex');
   if(options.size!==undefined&&bytes.byteLength!==options.size)throw new MediaError('length','The bytes are not the length expected of them');
   if(got!==want)throw new MediaError('checksum','The bytes do not match the SHA-256 expected of them');
   const file=at(key);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.part',bytes);fs.renameSync(file+'.part',file);
   return record(key,bytes.byteLength,got,options.httpMetadata?.contentType||null);
  },
  async list(options){
   const out:{key:string;size:number;uploaded:Date}[]=[];
   const walk=(dir:string,prefix:string)=>{let names:string[]=[];try{names=fs.readdirSync(dir).sort();}catch{return;}for(const name of names){const full=path.join(dir,name);const stat=fs.statSync(full);if(stat.isDirectory())walk(full,prefix+name+'/');else if(!name.endsWith('.part'))out.push({key:prefix+name,size:stat.size,uploaded:stat.mtime});}};
   walk(root,'');const from=options?.cursor?Number(options.cursor):0,limit=options?.limit||1000,page=out.slice(from,from+limit);
   return {objects:page,truncated:from+limit<out.length,...(from+limit<out.length?{cursor:String(from+limit)}:{})};
  },
  async verify(key,expected){
   let bytes:Buffer;try{bytes=fs.readFileSync(at(key));}catch{return null;}
   const got=createHash('sha256').update(bytes).digest('hex');if(got!==expected.sha256||bytes.byteLength!==expected.size)return null;
   return record(key,bytes.byteLength,got,expected.contentType||null);
  },
  async readUrl(){return null;},
  async remove(key){try{fs.rmSync(at(key),{force:true});}catch{/* Already gone. */}await forget(key);},
 };
 return store;
}

// THE PRIVATE BLOB STORE. Connected projects authenticate with OIDC and BLOB_STORE_ID, or with BLOB_READ_WRITE_TOKEN.
export const uploadStagingKey=(key:string)=>{checkKey(key);return 'tsdpl-incoming/'+key;};
export function blobStore(sdk:()=>Promise<typeof import('@vercel/blob')>=()=>import('@vercel/blob')):MediaStore{
 const auth=process.env.BLOB_READ_WRITE_TOKEN?{token:process.env.BLOB_READ_WRITE_TOKEN}:{};
 const read=async(pathname:string,expected:{sha256:string;size:number})=>{
    const {get}=await sdk(),found=await get(pathname,{...auth,access:'private',useCache:false});
    if(!found||found.statusCode!==200||!found.stream)return null;
    const chunks:Uint8Array[]=[];let size=0;const hash=createHash('sha256'),reader=(found.stream as ReadableStream<Uint8Array>).getReader();
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>expected.size){await reader.cancel();return null;}chunks.push(value);hash.update(value);}}
    finally{reader.releaseLock();}
    if(size!==expected.size||hash.digest('hex')!==expected.sha256)return null;
    return Buffer.concat(chunks,size);
   };
 const store:MediaStore={kind:'blob',
  head:recorded,
  heads:recordedMany,
  async get(key,options){
   const known=await recorded(key);if(!known)return null;const {get}=await sdk();
   const found=await get(key,{...auth,access:'private',useCache:false});if(!found||found.statusCode!==200||!found.stream)return null;
   const range=rangeOf(options?.range,known.size);let body=found.stream as ReadableStream<Uint8Array>;
   if(range){const all=await bytesOf(body);body=new Response(all.slice(range.offset,range.offset+range.length)).body as ReadableStream<Uint8Array>;}
   return {...known,body,...(range?{range}:{})};
  },
  async put(key,body,options){
   checkKey(key);const bytes=await bytesOf(body),want=hexOf(options.sha256),got=createHash('sha256').update(bytes).digest('hex');
   if(options.size!==undefined&&bytes.byteLength!==options.size)throw new MediaError('length','The bytes are not the length expected of them');
   if(got!==want)throw new MediaError('checksum','The bytes do not match the SHA-256 expected of them');
   const {put}=await sdk(),expected={sha256:got,size:bytes.byteLength};
   try{await put(key,Buffer.from(bytes),{...auth,access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:options.httpMetadata?.contentType,multipart:bytes.length>32*1024*1024});}
   catch(error){if(!await read(key,expected))throw error;}
   if(!await read(key,expected))throw new MediaError('checksum','Stored bytes did not pass readback verification');
   return record(key,bytes.byteLength,got,options.httpMetadata?.contentType||null);
  },
  async list(options){
   const {list}=await sdk(),page=await list({...auth,limit:options?.limit||1000,...(options?.cursor?{cursor:options.cursor}:{})});
   return {objects:page.blobs.filter(b=>!b.pathname.startsWith('tsdpl-incoming/')).map(b=>({key:b.pathname,size:b.size,uploaded:new Date(b.uploadedAt)})),truncated:page.hasMore,...(page.cursor?{cursor:page.cursor}:{})};
  },
  async verify(key,expected){
   checkKey(key);
   // Client grants name only staging objects. Hash a fixed byte buffer before
   // writing the immutable final path; a late staging PUT cannot change it.
   // A lost finalize response may leave the final bytes already present.
   let bytes=await read(key,expected);
   if(!bytes){
    bytes=await read(uploadStagingKey(key),expected);if(!bytes)return null;
    const {put}=await sdk();
    try{await put(key,bytes,{...auth,access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:expected.contentType,multipart:bytes.length>32*1024*1024});}
    catch(error){if(!await read(key,expected))throw error;}
    // Verify the stored final object, not only the submitted buffer.
    if(!await read(key,expected))return null;
   }
   return record(key,expected.size,expected.sha256,expected.contentType||null);
  },
  async readUrl(key){
   checkKey(key);if(!await recorded(key))return null;const {issueSignedToken,presignUrl}=await sdk(),validUntil=Date.now()+10*60*1000;
   const token=await issueSignedToken({...auth,pathname:key,operations:['get'],validUntil});
   return (await presignUrl(token,{operation:'get',pathname:key,access:'private',validUntil,useCache:false})).presignedUrl;
  },
  async remove(key){checkKey(key);const {del}=await sdk();try{await del(key,auth);}catch{/* Already gone. */}await forget(key);},
 };
 return store;
}
let chosen:MediaStore|null=null;
export function mediaStore():MediaStore{
 chosen??=(process.env.BLOB_STORE_ID||process.env.BLOB_READ_WRITE_TOKEN)&&process.env.TSDPL_MEDIA!=='folder'?blobStore():folderStore();
 return chosen;
}
export function resetMediaStore(){chosen=null;ready=null;}
