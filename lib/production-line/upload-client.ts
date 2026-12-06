// SENDING A FILE'S BYTES. One path for every uploader: the review page, the import page, the relay hub and `tsdpl link`. The app says
// where the bytes go (GET /api/production-line/upload). On a developer's Mac they are sent to the app as before. On Vercel they go straight to the private
// Blob store at the one pathname the app signed for that file, and then the app reads them back and checks their SHA-256 (PUT ...&finalize=1). The answer
// is the app's answer to that last request, the same JSON the old upload gave, so no caller reads it differently.
export type UploadTarget={projectId:string;kind:'asset'|'source';id:string;validation?:boolean};
// upload: the Blob SDK's own uploader, handed in by a caller that cannot import packages from here (`tsdpl link` loads this file as a rule file).
export type UploadIO={fetch:typeof fetch;base?:string;headers?:Record<string,string>;signal?:AbortSignal;upload?:(pathname:string,body:Blob|Uint8Array,options:Record<string,unknown>)=>Promise<unknown>};
export type UploadAnswer={status:number;json:Record<string,unknown>|null};
// Files over 32 MB go up in parts, which the Blob SDK retries one by one.
export const MULTIPART_FROM=32*1024*1024;
const query=(t:UploadTarget,more:Record<string,string>={})=>new URLSearchParams({project_id:t.projectId,[t.kind==='asset'?'asset_id':'source_id']:t.id,...(t.validation?{validation:'1'}:{}),...more}).toString();
async function answer(response:Response):Promise<UploadAnswer>{let json:Record<string,unknown>|null=null;try{const v=await response.json();json=v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;}catch{/* No JSON. */}return {status:response.status,json};}
export async function sendBytes(target:UploadTarget,bytes:Blob|Uint8Array,mime:string,io:UploadIO):Promise<UploadAnswer>{
 const base=io.base||'',mode=target.validation?'validation':'pilot',common={...(io.headers||{})};
 const where=await io.fetch(base+'/api/production-line/upload?'+query(target),{headers:common,cache:'no-store',redirect:'manual',signal:io.signal});
 if(!where.ok)return answer(where);
 const said=await where.json() as {via?:unknown;pathname?:unknown};
 const put=(more:Record<string,string>,body:BodyInit|null)=>io.fetch(base+'/api/production-line?'+query(target,more),{method:'PUT',headers:{...common,'Content-Type':mime,'X-TSDPL-Mode':mode},body,cache:'no-store',redirect:'manual',signal:io.signal});
 if(said.via==='stored')return answer(await put({finalize:'1'},null));
 if(said.via!=='blob')return answer(await put({},bytes as BodyInit));
 if(typeof said.pathname!=='string')return {status:503,json:{error:'The app did not say where this file goes. Try again.'}};
 const upload=io.upload||(await import('@vercel/blob/client')).upload as unknown as NonNullable<UploadIO['upload']>,size=bytes instanceof Blob?bytes.size:bytes.byteLength;
 // The bytes go to the SDK as a Blob. Its multipart path reads a plain Uint8Array (not a Node Buffer) as text, so a file over 32 MB arrived as the
 // printed list of its byte values and never matched its SHA-256 (a 34 MB final failed this way on 2026-10-22). A Blob is streamed as it is, on every path.
 const body=bytes instanceof Blob?bytes:new Blob([bytes as BlobPart],{type:mime});
 try{
  await upload(said.pathname,body,{access:'private',handleUploadUrl:(base||(typeof location!=='undefined'?location.origin:''))+'/api/production-line/upload?'+query(target),contentType:mime,multipart:size>MULTIPART_FROM,headers:common,abortSignal:io.signal});
 }catch(error){
  // Nothing counts until the app has checked the bytes, so a failed upload changes nothing and the same file is simply sent again.
  return {status:0,json:{error:'The upload did not finish'+(error instanceof Error&&error.message?': '+error.message.slice(0,200):'')+'. Nothing was saved; send the same file again.'}};
 }
 return answer(await put({finalize:'1'},null));
}
// The relay's own upload request (kind "bytes": PUT /api/production-line?project_id&asset_id with the file's bytes), sent the same way. Every relay transport,
// the browser windows and `tsdpl link`, hands its bytes requests here and so needs no change of its own when the bytes have to go to Blob.
export async function relayBytes(request:{path:string;headers:Record<string,string>;body:unknown},io:UploadIO):Promise<UploadAnswer>{
 const url=new URL(request.path,'http://relay.invalid'),projectId=url.searchParams.get('project_id')||'',id=url.searchParams.get('asset_id')||'';
 if(!projectId||!id||!(request.body instanceof Uint8Array))return {status:400,json:{error:'Name the commercial and the file, with its bytes'}};
 return sendBytes({projectId,kind:'asset',id},request.body,request.headers['Content-Type']||'application/octet-stream',io);
}
