import {sqlDatabase} from '../../lib/storage/sql';
import {mediaStore} from '../../lib/storage/media';
import {RuleError} from '../../lib/production-line/model';
import {checkStaged,stagedKey,STAGED_CHUNK,type StagedFile} from '../../lib/production-line/staged-handoff';
import {buildSteps,type ImportPlan} from '../../lib/production-line/import-plan';
import {readLine} from './store';
// STAGED HAND-OFFS, the Site's side (2026-10-20). The producer's link stages a hand-off that waits for the owner: READY.json and the plan are kept as text, exactly
// as written, and each copy is stored privately under its SHA-256 and checked on arrival. Only a hand-off whose every copy has arrived is listed, and only to
// the owner, so the Import page can read it as it reads a folder. Staging records nothing in the commercial and is never the owner's tap.
let ready:Promise<void>|null=null;
async function table(){ready??=sqlDatabase().exec('CREATE TABLE IF NOT EXISTS production_line_staged_handoffs (project_id TEXT NOT NULL, name TEXT NOT NULL, ready_text TEXT NOT NULL, plan_text TEXT NOT NULL, plan_sha256 TEXT NOT NULL, files TEXT NOT NULL, staged_by TEXT NOT NULL, staged_at TEXT NOT NULL, PRIMARY KEY (project_id, name))');await ready;}
type Row={project_id:string;name:string;ready_text:string;plan_text:string;plan_sha256:string;files:string;staged_by:string;staged_at:string};
const filesOf=(row:Row)=>JSON.parse(row.files) as StagedFile[];
async function rowOf(projectId:string,name:string):Promise<Row|null>{await table();return await sqlDatabase().prepare('SELECT * FROM production_line_staged_handoffs WHERE project_id=? AND name=?').bind(projectId,name).first<Row>()||null;}
// One staged hand-off as kept, for an import his word opened (server/production-line/import-word.ts).
export const stagedRow=rowOf;
const stored=async(projectId:string,name:string,file:StagedFile)=>!!await mediaStore().head(stagedKey(projectId,name,file.sha256));

// The link's stage of one hand-off. The same hand-off again is the same answer; another plan under the same name is refused.
export async function stageHandoff(projectId:string,name:string,readyText:string,planText:string,by:string,now=new Date().toISOString()){
 const checked=await checkStaged(projectId,name,readyText,planText);if(Array.isArray(checked))throw new RuleError(422,checked[0]);
 await table();const was=await rowOf(projectId,name);
 if(was&&was.plan_sha256!==checked.plan_sha256)throw new RuleError(409,'Another plan was staged under this hand-off\'s name. Hand over again under a new name.');
 if(!was)await sqlDatabase().prepare('INSERT OR IGNORE INTO production_line_staged_handoffs (project_id,name,ready_text,plan_text,plan_sha256,files,staged_by,staged_at) VALUES (?,?,?,?,?,?,?,?)').bind(projectId,name,readyText,planText,checked.plan_sha256,JSON.stringify(checked.files),by,now).run();
 const row=(await rowOf(projectId,name))!;
 return {name,files:await Promise.all(filesOf(row).map(async file=>({sha256:file.sha256,size:file.size,mime:file.mime,stored:await stored(projectId,name,file)})))};
}
// Where one staged copy goes, for the link that staged it. The bytes count only once checked by their SHA-256.
export async function stagedTarget(projectId:string,name:string,sha256:string,by:string):Promise<{pathname:string;size:number;mime:string}>{
 const row=await rowOf(projectId,name);if(!row)throw new RuleError(404,'That hand-off is not staged here');
 if(row.staged_by!==by)throw new RuleError(403,'Only the link that staged this hand-off sends its files.');
 const file=filesOf(row).find(item=>item.sha256===sha256);if(!file)throw new RuleError(404,'That file is not one this hand-off holds');
 return {pathname:stagedKey(projectId,name,file.sha256),size:file.size,mime:file.mime};
}
// One copy's bytes: sent to the app, or already uploaded to private storage and checked here (finalize).
export async function putStagedBytes(projectId:string,name:string,sha256:string,by:string,body:ReadableStream<Uint8Array>|null,finalize:boolean){
 const target=await stagedTarget(projectId,name,sha256,by),store=mediaStore();
 if(finalize){if(!await store.verify(target.pathname,{sha256,size:target.size,contentType:target.mime}))throw new RuleError(422,'The staged file was not found, or its bytes do not match. Send it again.');}
 else{if(!body)throw new RuleError(400,'Send the file\'s bytes');try{await store.put(target.pathname,body,{httpMetadata:{contentType:target.mime},sha256,size:target.size});}catch{throw new RuleError(422,'The bytes do not match the file the hand-off lists. Send it again.');}}
 return {sha256,stored:true};
}
// The owner's list: hand-offs whose every copy has arrived, oldest first, with what the Import page needs to read each as a folder.
export async function listStaged(projectId:string){
 await table();const rows=(await sqlDatabase().prepare('SELECT * FROM production_line_staged_handoffs WHERE project_id=? ORDER BY name').bind(projectId).all<Row>()).results;
 const out=[];
 for(const row of rows){const files=filesOf(row);if(!(await Promise.all(files.map(file=>stored(projectId,row.name,file)))).every(Boolean))continue;
  out.push({name:row.name,ready_bytes:new TextEncoder().encode(row.ready_text).byteLength,plan_bytes:new TextEncoder().encode(row.plan_text).byteLength,files:files.map(file=>({sha256:file.sha256,size:file.size})),staged_by:row.staged_by,staged_at:row.staged_at});}
 return out;
}
// The owner's read of one staged hand-off: READY.json or the plan as written, or a part of one copy.
export async function readStagedText(projectId:string,name:string,which:'READY.json'|'IMPORT-PLAN.json'):Promise<string>{
 const row=await rowOf(projectId,name);if(!row)throw new RuleError(404,'That hand-off is not staged here');return which==='READY.json'?row.ready_text:row.plan_text;
}
export async function readStagedPart(projectId:string,name:string,sha256:string,offset:number,length:number):Promise<Uint8Array>{
 const row=await rowOf(projectId,name);if(!row)throw new RuleError(404,'That hand-off is not staged here');
 const file=filesOf(row).find(item=>item.sha256===sha256);if(!file)throw new RuleError(404,'That file is not one this hand-off holds');
 if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<1||length>STAGED_CHUNK||offset+length>file.size)throw new RuleError(400,'Ask for a part of the file inside it');
 const got=await mediaStore().get(stagedKey(projectId,name,sha256),{range:new Headers({range:'bytes='+offset+'-'+(offset+length-1)})});
 if(!got)throw new RuleError(404,'That staged file is not stored');
 const bytes=new Uint8Array(await new Response(got.body).arrayBuffer());if(bytes.byteLength!==length)throw new RuleError(503,'The staged file could not be read whole just now. Try again.');
 return bytes;
}
// Whether a hand-off this link staged is saved now: worked out on the Site from the whole record, so the link can tell that the owner imported one carrying a
// person's words, which a token cannot read. Only a yes or no, and only for the link that staged it. on_word: his word in a session's chat opened it to
// this link to import itself (release G2); onWord is asked only while it is not saved.
export async function stagedSaved(projectId:string,name:string,by:string,onWord?:()=>Promise<boolean>):Promise<{saved:boolean;on_word?:true}>{
 const row=await rowOf(projectId,name);if(!row)throw new RuleError(404,'That hand-off is not staged here');
 if(row.staged_by!==by)throw new RuleError(403,'Only the link that staged this hand-off asks after it.');
 const data=await readLine(projectId,'pilot'),steps=await buildSteps(JSON.parse(row.plan_text) as ImportPlan,{line:data.line,source_assets:data.source_assets});
 const saved=steps.length>0&&steps.every(step=>step.status==='present'||step.status==='blocked')&&steps.some(step=>step.status==='present');
 return {saved,...(!saved&&onWord&&await onWord()?{on_word:true as const}:{})};
}
