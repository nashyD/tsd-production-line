import {z} from 'zod';
import {database} from '../../lib/db';
import {RuleError,issueWords,versionFor,type Line} from '../../lib/production-line/model';
import {keepApprovals} from '../../lib/production-line/keep-approvals';
import {storageFor,type ReviewMode} from './store';

// Keeping his approvals across a new voice, as the Site takes it: the owner's one tap, from the page's own Origin, in the real
// workspace. One save writes his approval again on each clip he left ticked. Where the approved version is still current, the same bytes are placed again
// against today's inputs, and that new version gets an asset row of its own pointing at the stored object, as a placed file does, so nothing is uploaded
// again and no stored object is moved or deleted.
export const keepActions:ReadonlySet<unknown>=new Set(['keep_approvals']);
const pick=z.object({step:z.string().min(1).max(120),version_id:z.string().min(1).max(120)}).strict();
const keep=z.object({project_id:z.string(),mode:z.literal('pilot'),event_id:z.string().min(1).max(160),expected_revision:z.number().int().nonnegative(),action:z.literal('keep_approvals'),steps:z.array(pick).min(1).max(120)}).strict();
const GONE='The stored bytes of a clip to keep are missing or no longer match their SHA-256, so nothing was kept. Restore that file first.';
type Snapshot={line:Line;assets:{id:string;available:boolean}[]};

export async function prepareKeepApprovals(raw:Record<string,unknown>,snapshot:Snapshot,mode:ReviewMode,actor:string,now:string,eventId:string) {
  if(mode!=='pilot') throw new RuleError(400,'Approvals are kept from the real workspace only');
  const parsed=keep.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const line=snapshot.line,projectId=line.project_id,storage=storageFor(mode,projectId),db=database(),revision=line.revision;
  const available=Object.fromEntries(snapshot.assets.map(a=>[a.id,a.available]));
  const kept=keepApprovals(line,available,parsed.data.steps,actor,now,eventId,()=>crypto.randomUUID());
  // Every file placed again is found where its bytes already live, by the asset row of the version it repeats, before anything is saved.
  const placements=kept.flatMap(k=>[...(k.draft?[{version:k.draft.version,from_version_id:k.draft.from_version_id}]:[]),...(k.placed?[{version:k.version,from_version_id:k.from_version_id}]:[])]);
  const rows=await Promise.all(placements.map(async k=>{
    const from=versionFor(line,k.from_version_id);
    const row=await db.prepare(`SELECT r2_key FROM ${storage.assets} WHERE id=? AND project_id=? AND expected_sha256=? AND expected_size=? AND stage_id LIKE ?`).bind(from.asset_id,projectId,from.hash,from.size,storage.assetPrefix+'%').first<{r2_key:string|null}>();
    if(!row?.r2_key) throw new RuleError(422,GONE);
    return {version:k.version,key:row.r2_key};
  }));
  return {
    details:{kept:kept.map(k=>({step:k.step,version_id:k.version.id,number:k.version.number,placed:k.placed,from_version_id:k.from_version_id,decision_id:k.decision.id,kept_from_decision_ids:k.decision.kept!.decision_ids,...(k.draft?{draft:{version_id:k.draft.version.id,number:k.draft.version.number,from_version_id:k.draft.from_version_id,decision_id:k.draft.decision.id}}:{})})),decisions:kept.flatMap(k=>[...(k.draft?[k.draft.decision]:[]),k.decision]),creates_review_decision:true},
    result:{kept:kept.length,placed:rows.length,decision_ids:kept.flatMap(k=>[...(k.draft?[k.draft.decision.id]:[]),k.decision.id])},
    // The asset rows are written only if this save is the one that lands, and each names the object the clip's bytes already live in.
    extra:(d1:D1Database)=>rows.map(r=>d1.prepare(`INSERT INTO ${storage.assets} (id,project_id,stage_id,version,name,mime,source,r2_key,expected_sha256,expected_size,size,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM ${storage.lines} WHERE project_id=? AND revision=? AND last_event_id=?)`).bind(r.version.asset_id,projectId,storage.assetPrefix+r.version.node_id,'v'+r.version.number,r.version.name,r.version.mime,'Private Production Line approval kept across a new voice (same stored bytes)',r.key,r.version.hash,r.version.size,r.version.size,now,projectId,revision+1,eventId))
  };
}
