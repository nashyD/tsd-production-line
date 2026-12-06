import {RuleError} from '../../../../lib/production-line/model';
import {databaseBlocked,DATABASE_BLOCKED,DATABASE_BLOCKED_CODE} from '../../../../lib/production-line/database-words';
import {linkMay} from '../../../../lib/production-line/link-access';
import {policyFor,deliveredOf,DELIVERED_SAYS} from '../../../../lib/production-line/rollout';
import {loadRegistered} from '../../../../server/production-line/registration-store';
import {isPerson,VIEW_ONLY} from '../../../../lib/production-line/people';
import {roleOn} from '../../../../server/production-line/leads';
import {stageHandoff,putStagedBytes,listStaged,readStagedText,readStagedPart,stagedSaved} from '../../../../server/production-line/staged-store';
import {namedOnWord} from '../../../../server/production-line/import-word';

// STAGED HAND-OFFS (2026-10-20). The producer's link stages a hand-off that waits for the owner (POST, then each copy's bytes with PUT, or straight to private
// storage through /api/production-line/upload and then PUT ...&finalize=1), and may ask whether one it staged is saved now (a yes or no). Only the owner
// reads them (GET): the list, READY.json, the plan, and a copy in parts of at most 4 MB. Nothing here records anything in the commercial; his Import tap on the Import page does that, as it always has.
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
const who=(req:Request)=>{const id=req.headers.get('x-tsdpl-user-id');if(!id)throw new RuleError(401,'Sign in to your private production workspace');return id;};
// The owner reads every commercial's, and a person the owner made a commercial's lead reads that commercial's, for his Import tap.
const owner=async(req:Request,projectId:string)=>{const caller=req.headers.get('x-tsdpl-caller');if(isPerson(req)){if(await roleOn(req,projectId)!=='lead')throw new RuleError(403,VIEW_ONLY);return;}if(caller!=='owner'&&caller!=='local')throw new RuleError(403,'Only the owner reads staged hand-offs.');};
const link=(req:Request,action:string|null)=>{if(req.headers.get('x-tsdpl-caller')!=='link')throw new RuleError(403,'A producer Mac stages hand-offs.');const why=linkMay({method:req.method,url:new URL(req.url),action},(req.headers.get('x-tsdpl-link-projects')||'').split(',').filter(Boolean));if(why)throw new RuleError(403,why);};
const projectOf=(url:URL)=>{const id=url.searchParams.get('project_id')||'';if(!policyFor(id))throw new RuleError(404,'Unknown commercial');return id;};
// A delivered commercial takes no hand-off: nothing is staged for it or sent to it.
const openProject=(url:URL)=>{const id=projectOf(url);if(deliveredOf(id))throw new RuleError(423,DELIVERED_SAYS);return id;};
async function boundary(fn:()=>Promise<Response>){
 try{return await fn();}catch(error){
  if(databaseBlocked(error))return json({error:DATABASE_BLOCKED,code:DATABASE_BLOCKED_CODE},503);
  const status=error instanceof RuleError?error.status:503;if(!(error instanceof RuleError))console.error('Staged hand-off',error instanceof Error?error.message:'failed');
  return json({error:error instanceof RuleError?error.message:'Staged hand-offs are unavailable just now. Try again.'},status);
 }
}
export const GET=(req:Request)=>boundary(async()=>{
 await loadRegistered();
 const id=who(req),url=new URL(req.url);
 // The link that staged a hand-off may ask one thing of it: whether it is saved now.
 if(req.headers.get('x-tsdpl-caller')==='link'){link(req,null);const projectId=projectOf(url),name=url.searchParams.get('name')||'';return json(await stagedSaved(projectId,name,id,()=>namedOnWord(projectId,name,id)));}
 const projectId=projectOf(url),name=url.searchParams.get('name'),file=url.searchParams.get('file');await owner(req,projectId);
 if(!name)return json({staged:await listStaged(projectId)});
 if(file==='READY.json'||file==='IMPORT-PLAN.json')return new Response(await readStagedText(projectId,name,file),{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'}});
 const sha256=url.searchParams.get('sha256')||'';if(!/^[a-f0-9]{64}$/.test(sha256))throw new RuleError(400,'Name one staged file');
 const part=await readStagedPart(projectId,name,sha256,Number(url.searchParams.get('offset')),Number(url.searchParams.get('length')));
 return new Response(part as BodyInit,{headers:{'Content-Type':'application/octet-stream','Cache-Control':'private, no-store'}});
});
export const POST=(req:Request)=>boundary(async()=>{
 await loadRegistered();
 const id=who(req);link(req,'stage_handoff');const url=new URL(req.url),projectId=openProject(url);
 let body:Record<string,unknown>;try{body=await req.json() as Record<string,unknown>;}catch{throw new RuleError(400,'Use a JSON request');}
 if(body.action!=='stage_handoff'||typeof body.name!=='string'||typeof body.ready_text!=='string'||typeof body.plan_text!=='string')throw new RuleError(400,'Send the hand-off\'s name, READY.json and plan');
 return json(await stageHandoff(projectId,body.name,body.ready_text,body.plan_text,id));
});
export const PUT=(req:Request)=>boundary(async()=>{
 await loadRegistered();
 const id=who(req);link(req,null);const url=new URL(req.url),projectId=openProject(url),finalize=url.searchParams.get('finalize')==='1';
 return json(await putStagedBytes(projectId,url.searchParams.get('name')||'',url.searchParams.get('sha256')||'',id,finalize?null:req.body,finalize));
});
