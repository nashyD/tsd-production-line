import {z} from 'zod';
import {database} from '../../lib/db';
import {RuleError,issueWords,type Line,type Availability} from '../../lib/production-line/model';
import {supersedeRecord,restoreApproval,RELAYED_LIMITS} from '../../lib/production-line/relayed-records';
import {storageFor,type ReviewMode} from './store';
import {SESSIONS_MAY_SUPERSEDE,SESSIONS_MAY_RESTORE} from './loop-switches';

// Two requests a session writes and the relay carries (release B), as the Site takes them. relay_supersede records a paid file the session will not offer:
// its job, its charge and its hash at the step it was bought for, so the spend is on record and nothing waits on him. relay_restore places again a file he
// approved himself and writes his approval on it again, on his words in the session's own chat. Both come only through the relay, at the review stage of
// the real workspace, and both are idempotent by request ID like every other write. Take 3s are lib/production-line/relayed-records.ts.
export const relayedRecordActions:ReadonlySet<unknown>=new Set(['relay_supersede','relay_restore']);
const common={project_id:z.string(),mode:z.literal('pilot'),event_id:z.string().min(1).max(160),expected_revision:z.number().int().nonnegative(),request_id:z.string().min(1).max(40)};
const supersede=z.object({...common,action:z.literal('relay_supersede'),step:z.string().max(120),job:z.unknown(),file:z.unknown(),reason:z.string().max(4000)}).strict();
const restore=z.object({...common,action:z.literal('relay_restore'),step:z.string().max(120),version_id:z.string().max(120),his_words:z.string().max(4000),said_at:z.string().max(40)}).strict();
const HOUR_MS=3600000,GONE='The stored bytes of that file are missing or no longer match their SHA-256, so nothing was restored.';
type Snapshot={line:Line;assets:{id:string;available:boolean}[]};
// So many of one kind an hour for one commercial. A request that was saved and is sent again is answered before this is reached.
async function perHour(line:Line,kind:string,now:string,what:string){
  const recent=await database().prepare('SELECT COUNT(*) AS n FROM production_line_events WHERE project_id=? AND kind=? AND created_at>?').bind(line.project_id,kind,new Date(Date.parse(now)-HOUR_MS).toISOString()).first<{n:number}>();
  if((recent?.n??0)>=RELAYED_LIMITS.per_hour) throw new RuleError(422,'Sessions have '+what+' '+RELAYED_LIMITS.per_hour+' times on this commercial in the last hour, and that is the most the application takes. Nothing was saved. Ask the owner.');
}
export async function prepareSupersede(raw:Record<string,unknown>,line:Line,now:string){
  if(!SESSIONS_MAY_SUPERSEDE) throw new RuleError(423,'Recording a superseded file is switched off');
  const parsed=supersede.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,record=supersedeRecord(line,{project_id:b.project_id,event_id:b.event_id,request_id:b.request_id,step:b.step,job:b.job,file:b.file,reason:b.reason},now);
  await perHour(line,'relay_supersede',now,'recorded superseded files');
  (line.superseded??=[]).push(record);
  return {details:{superseded:record,via:'relay',creates_review_decision:false,creates_approval:false,authorizes_spend:false},result:{request_id:b.request_id,recorded:true,step:record.step,job_id:record.job.job_id}};
}
export async function prepareRestore(raw:Record<string,unknown>,snapshot:Snapshot,mode:ReviewMode,now:string,eventId:string){
  if(!SESSIONS_MAY_RESTORE) throw new RuleError(423,'Restoring an approval on his word is switched off');
  if(mode!=='pilot') throw new RuleError(400,'An approval is restored in the real workspace only');
  const parsed=restore.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,line=snapshot.line,available:Availability=Object.fromEntries(snapshot.assets.map(a=>[a.id,a.available])),storage=storageFor(mode,line.project_id),revision=line.revision;
  await perHour(line,'relay_restore',now,'restored approvals');
  const {version,from,decision}=restoreApproval(line,available,{project_id:b.project_id,event_id:b.event_id,request_id:b.request_id,step:b.step,version_id:b.version_id,his_words:b.his_words,said_at:b.said_at},now,()=>crypto.randomUUID());
  // The file placed again is found where its bytes already live, by the asset row of the version it repeats, before anything is saved (as keep-approvals does).
  const row=await database().prepare(`SELECT r2_key FROM ${storage.assets} WHERE id=? AND project_id=? AND expected_sha256=? AND expected_size=? AND stage_id LIKE ?`).bind(from.asset_id,line.project_id,from.hash,from.size,storage.assetPrefix+'%').first<{r2_key:string|null}>();
  if(!row?.r2_key) throw new RuleError(422,GONE);
  return {
    details:{restored:{step:version.node_id,version_id:version.id,number:version.number,from_version_id:from.id,from_number:from.number,decision_id:decision.id,from_decision_ids:decision.restored!.decision_ids},his_words:b.his_words,said_at:decision.restored!.said_at,relayed_by:decision.actor,decisions:[decision],via:'relay',creates_review_decision:true},
    result:{request_id:b.request_id,restored:true,step:version.node_id,version_id:version.id,number:version.number,from_version_id:from.id,from_number:from.number},
    extra:(d1:D1Database)=>[d1.prepare(`INSERT INTO ${storage.assets} (id,project_id,stage_id,version,name,mime,source,r2_key,expected_sha256,expected_size,size,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM ${storage.lines} WHERE project_id=? AND revision=? AND last_event_id=?)`).bind(version.asset_id,line.project_id,storage.assetPrefix+version.node_id,'v'+version.number,version.name,version.mime,'Private Production Line approval restored on the owner\'s word (same stored bytes)',row.r2_key,version.hash,version.size,version.size,now,line.project_id,revision+1,eventId)]
  };
}
