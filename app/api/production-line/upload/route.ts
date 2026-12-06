import {uploadStagingKey} from '../../../../lib/storage/media';
import {database,mediaStore} from '../../../../lib/db';
import {RuleError} from '../../../../lib/production-line/model';
import {databaseBlocked,DATABASE_BLOCKED,DATABASE_BLOCKED_CODE} from '../../../../lib/production-line/database-words';
import {readLine,storageFor,type ReviewMode} from '../../../../server/production-line/store';
import {requireAction} from '../../../../server/production-line/rollout-store';
import {sourceKey} from '../../../../server/production-line/evidence-store';
import {linkMay,linkSourceBytesRefusal} from '../../../../lib/production-line/link-access';
import {stagedTarget} from '../../../../server/production-line/staged-store';
import {isPerson,VIEW_ONLY} from '../../../../lib/production-line/people';
import {roleOn} from '../../../../server/production-line/leads';
import {sourceOnWord} from '../../../../server/production-line/import-word';
import {deliveredOf,DELIVERED_SAYS} from '../../../../lib/production-line/rollout';
import {loadRegistered} from '../../../../server/production-line/registration-store';
// A listed person sends a file's bytes only to a commercial he leads.
const leadOnly=async(req:Request)=>{if(isPerson(req)&&await roleOn(req,new URL(req.url).searchParams.get('project_id')||'')!=='lead')throw new RuleError(403,VIEW_ONLY);};

// UPLOADS ON VERCEL. A Vercel Function takes at most 4.5 MB in a request, and a review file runs to 100 MB, so its bytes go straight from
// the browser or the producer's Mac to the private Blob store. This route decides where, file by file, and nothing else:
// - GET ?project_id&asset_id (or &source_id)[&validation=1] answers {via, pathname}: "put" to send the bytes to the app as before (a developer's Mac and the
//   tests), or "blob" to upload them to Blob to an isolated staging pathname and then ask the app to check them (PUT ...&finalize=1).
// - POST is the Blob SDK's own request for a client upload. It is signed for that one pathname only, for the exact size and media type
//   registered, and only for a file still waiting for its bytes. What arrives counts only once the app has read it back and found its SHA-256 (finalize).
// Sign-in is the proxy's, as everywhere: the owner, or a producer token for a file that token placed.
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
type Target={pathname:string;size:number;mime:string};
async function targetOf(req:Request,url:URL):Promise<Target>{
 const id=req.headers.get('x-tsdpl-user-id');if(!id)throw new RuleError(401,'Sign in to your private production workspace');
 if(req.headers.get('x-tsdpl-caller')==='link'){const why=linkMay({method:req.method,url,action:null},(req.headers.get('x-tsdpl-link-projects')||'').split(',').filter(Boolean));if(why)throw new RuleError(403,why);}
 const projectId=url.searchParams.get('project_id')||'',validation=url.searchParams.get('validation'),assetId=url.searchParams.get('asset_id'),sourceId=url.searchParams.get('source_id');
 // A delivered commercial takes no file's bytes, staged or not.
 if(deliveredOf(projectId))throw new RuleError(423,DELIVERED_SAYS);
 // A staged hand-off's copy, for the link that staged it (2026-10-20): signed for its one pathname, size and type, and counted once checked (finalize).
 const staged=url.searchParams.get('staged');
 if(staged!==null){if(req.headers.get('x-tsdpl-caller')!=='link'||assetId||sourceId||validation!==null)throw new RuleError(403,'Only the link that staged a hand-off sends its files.');return stagedTarget(projectId,staged,url.searchParams.get('sha256')||'',id);}
 if(!projectId||(validation!==null&&validation!=='1')||(!assetId)===(!sourceId))throw new RuleError(400,'Name the commercial and one file');
 const mode:ReviewMode=validation==='1'?'validation':'pilot',data=await readLine(projectId,mode);
 if(sourceId){
  requireAction(data.rollout,mode,'record_source');
  const source=data.line.evidence?.records.find(s=>s.id===sourceId);
  // A producer token uploads only the bytes of a 3D scene or guide it recorded itself under the guides-only rule.
  // Or of a source it recorded under an import his word opened.
  if(req.headers.get('x-tsdpl-caller')==='link'){const why=linkSourceBytesRefusal(source,id);if(why&&!await sourceOnWord(projectId,id,source))throw new RuleError(403,why);}
  if(!source)throw new RuleError(404,'Source evidence not found in this project and workspace');
  const row=await database().prepare('SELECT r2_key,expected_sha256,expected_size FROM production_line_source_files WHERE id=? AND project_id=? AND mode=?').bind(sourceId,projectId,mode).first<{r2_key:string|null;expected_sha256:string;expected_size:number}>();
  if(!row||row.expected_sha256!==source.hash||Number(row.expected_size)!==source.size)throw new RuleError(409,'Source registration does not match this workspace');
  return {pathname:sourceKey(mode,projectId,source.id,source.hash),size:source.size,mime:source.mime};
 }
 requireAction(data.rollout,mode,'register');
 const version=data.line.versions.find(v=>v.asset_id===assetId);if(!version)throw new RuleError(404,'Version not found in this project');
 if(req.headers.get('x-tsdpl-caller')==='link'&&version.created_by!==id)throw new RuleError(403,'This producer token did not place that file.');
 return {pathname:storageFor(mode,projectId).r2Prefix+projectId+'/'+assetId+'/sha256-'+version.hash,size:version.size,mime:version.mime};
}
async function boundary(fn:()=>Promise<Response>){
 try{return await fn();}catch(error){
  if(databaseBlocked(error))return json({error:DATABASE_BLOCKED,code:DATABASE_BLOCKED_CODE},503);
  const status=error instanceof RuleError?error.status:503;if(!(error instanceof RuleError))console.error('Production line upload',error instanceof Error?error.message:'failed');
  return json({error:error instanceof RuleError?error.message:'Private storage is temporarily unavailable. Try again.'},status);
 }
}
export const GET=(req:Request)=>boundary(async()=>{
 await loadRegistered();
 await leadOnly(req);
 const target=await targetOf(req,new URL(req.url)),store=mediaStore();
 const stored=store.kind==='blob'&&await store.head(target.pathname);
 return json({via:stored?'stored':store.kind==='blob'?'blob':'put',pathname:store.kind==='blob'?uploadStagingKey(target.pathname):target.pathname,size:target.size,mime:target.mime});
});
export const POST=(req:Request)=>boundary(async()=>{
 await loadRegistered();
 await leadOnly(req);
 const store=mediaStore();if(store.kind!=='blob')throw new RuleError(404,'Upload the bytes to the app directly on this copy');
 if(!process.env.BLOB_READ_WRITE_TOKEN)throw new RuleError(503,'The private file upload connection is not configured.');
 const target=await targetOf(req,new URL(req.url)),body=await req.json() as {type?:unknown;payload?:{pathname?:unknown}};
 if(body?.type!=='blob.generate-client-token')throw new RuleError(400,'Unknown upload request');
 if(await store.head(target.pathname))throw new RuleError(409,'The original file is already stored. Finalize the same version again.');
 const {handleUpload}=await import('@vercel/blob/client');
 return json(await handleUpload({body:body as never,request:req,onBeforeGenerateToken:async(pathname)=>{
  if(pathname!==uploadStagingKey(target.pathname))throw new RuleError(403,'That is not where this file goes');
  // Retryable client PUTs can affect staging only, never approved final bytes.
  return {validUntil:Date.now()+15*60*1000,maximumSizeInBytes:target.size,allowedContentTypes:[target.mime],allowOverwrite:true,addRandomSuffix:false};
 }}));
});
