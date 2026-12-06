// STAGED HAND-OFFS (2026-10-20), so the owner never has to find the right file to import. A hand-off that needs his Import tap
// (one that carries a person's words, a receipt or provider figures) is put on the Site by the producer's own link: READY.json and the plan as they were
// written, and each copy in private storage under its SHA-256. The Import page then reads it from the Site as it reads a hand-off folder, with the same
// checks, the same dry run and the same one tap, and there is no folder to connect or file to find. Nothing is recorded by staging.
// These are the checks the Import page makes of a hand-off folder (app/production-line/import/handoff.ts, readPlan and openCopies), made here on the text.
import {HANDOFF,buildSteps,canonicalPlanText,planErrors,planLeaks,readyProblems,sha256Hex,type HandoffReady,type ImportPlan} from './import-plan';

// A staged file is read back in parts no larger than a function may answer with.
export const STAGED_CHUNK=4*1024*1024;
// How much one staged hand-off may hold. A larger one stays in the hand-off folder for the Import page to read there.
export const STAGED_MAX_BYTES=300*1024*1024,STAGED_MAX_TEXT=3*1024*1024;
export const stagedKey=(projectId:string,name:string,sha256:string)=>'production-line-staged/'+projectId+'/'+name+'/sha256-'+sha256;
export type StagedFile={sha256:string;size:number;mime:string;name:string};
export type StagedCheck={ready:HandoffReady;plan:ImportPlan;files:StagedFile[];plan_sha256:string};
const SHA=/^[a-f0-9]{64}$/;
const utf8=(text:string)=>new TextEncoder().encode(text);

// The copies a hand-off must hold: exactly the files the importer would record into an empty commercial, one per SHA-256 (openCopies, the same rule).
export async function wantedFiles(plan:ImportPlan):Promise<StagedFile[]>{
 const wanted=new Map<string,StagedFile>();
 for(const step of await buildSteps(plan,{line:{project_id:plan.project_id,revision:0},source_assets:[]})){
  if(step.type!=='source'||step.status!=='new')continue;const file=plan.files.find(item=>item.external_id===step.external_id);
  if(file&&SHA.test(file.sha256)&&!wanted.has(file.sha256))wanted.set(file.sha256,{sha256:file.sha256,size:file.size_bytes,mime:file.mime,name:file.name});
 }
 return [...wanted.values()];
}

// READY.json and the plan, as text, checked as the Import page checks them. Returns what was found, or the reasons it is refused.
export async function checkStaged(projectId:string,name:string,readyText:string,planText:string):Promise<StagedCheck|string[]>{
 if(typeof name!=='string'||!HANDOFF.name.test(name))return ['Name the hand-off as its folder is named'];
 if(typeof readyText!=='string'||typeof planText!=='string')return ['Send READY.json and the plan as text'];
 const readyBytes=utf8(readyText),planBytes=utf8(planText);
 if(readyBytes.byteLength>HANDOFF.maxReadyBytes)return ['READY.json is far larger than a hand-off writes it'];
 if(planBytes.byteLength>STAGED_MAX_TEXT)return ['The plan is too large to stage. The owner imports it from the hand-off folder.'];
 let value:unknown;try{value=JSON.parse(readyText);}catch{return ['READY.json could not be read as JSON'];}
 const problems=readyProblems(value,name,projectId);if(problems.length)return problems;
 const ready=value as HandoffReady;
 if(planBytes.byteLength!==ready.plan_bytes||await sha256Hex(planBytes)!==ready.plan_sha256)return ['The plan is not the one READY.json describes'];
 let parsed:unknown;try{parsed=JSON.parse(planText);}catch{return ['The plan could not be read as JSON'];}
 if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return ['The plan is not an import plan'];
 const plan=parsed as ImportPlan;
 let errors:string[];try{errors=planErrors(plan,projectId);}catch{errors=['The plan could not be checked'];}
 if(errors.length)return errors;
 let exact=false;try{exact=canonicalPlanText(plan)===planText;}catch{/* Left false. */}
 if(!exact)return ['The plan is not in the form the hand-off tool writes'];
 let leaks:string[];try{leaks=planLeaks(plan);}catch{leaks=['a field that could not be checked'];}
 if(leaks.length)return ['The plan carries a local path, an address or a credential'];
 const items=ready.items;
 if(items.files!==plan.files.length||items.human_receipts!==plan.human_receipts.length||items.feedback!==plan.feedback.length||items.provider_observations!==plan.provider_observations.length)return ['READY.json miscounts what the plan holds'];
 const files=await wantedFiles(plan),bytes=files.reduce((sum,file)=>sum+file.size,0);
 if(files.length!==ready.files||bytes!==ready.bytes)return ['READY.json miscounts the files in the hand-off'];
 if(bytes>STAGED_MAX_BYTES)return ['The hand-off is too large to stage. The owner imports it from the hand-off folder.'];
 if(files.some(file=>file.size>HANDOFF.maxFileBytes))return ['A file is larger than the source limit'];
 return {ready,plan,files,plan_sha256:ready.plan_sha256};
}
