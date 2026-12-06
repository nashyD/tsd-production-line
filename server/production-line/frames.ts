import {z} from 'zod';
import {database} from '../../lib/db';
import {RuleError,issueWords,type Line} from '../../lib/production-line/model';
import {moveToFrames} from '../../lib/production-line/frames';
import {storageFor,type ReviewMode} from './store';

// Moving a commercial to Frames, as the Site takes it: the owner's one tap, from the page's own Origin, in the real workspace. One save
// turns Frames on, places each shot's 3D frame from a render this commercial already stores and records the frames his approved stills were checked
// against as carried over. Each new version gets an asset row of its own pointing at the stored object, as a placed file does, so nothing is uploaded
// again and no stored object is moved or deleted.
export const framesActions:ReadonlySet<unknown>=new Set(['move_to_frames']);
const move=z.object({project_id:z.string(),mode:z.literal('pilot'),event_id:z.string().min(1).max(160),expected_revision:z.number().int().nonnegative(),action:z.literal('move_to_frames')}).strict();
const GONE='The stored bytes of a 3D render are missing or no longer match their SHA-256, so nothing was moved. Restore that render first, or ask the producer to offer the 3D frame.';
type Snapshot={line:Line;assets:{id:string;available:boolean}[];source_assets:{id:string;available:boolean}[]};

export async function prepareMoveToFrames(raw:Record<string,unknown>,snapshot:Snapshot,mode:ReviewMode,actor:string,now:string,eventId:string) {
  if(mode!=='pilot') throw new RuleError(400,'A commercial is moved to Frames from the real workspace only');
  const parsed=move.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const line=snapshot.line,projectId=line.project_id,storage=storageFor(mode,projectId),db=database(),revision=line.revision;
  const available=Object.fromEntries(snapshot.assets.map(a=>[a.id,a.available])),readable=(id:string)=>snapshot.source_assets.some(a=>a.id===id&&a.available);
  const moved=moveToFrames(line,available,readable,actor,now,eventId,()=>crypto.randomUUID());
  // Every render placed is found where its source file lives, by its SHA-256 and size, before anything is saved.
  const rows=await Promise.all(moved.placed.map(async p=>{
    const row=await db.prepare('SELECT r2_key FROM production_line_source_files WHERE id=? AND project_id=? AND mode=? AND expected_sha256=? AND expected_size=?').bind(p.source_id,projectId,mode,p.version.hash,p.version.size).first<{r2_key:string|null}>();
    if(!row?.r2_key) throw new RuleError(422,GONE);
    return {...p,key:row.r2_key};
  }));
  const shots=moved.moves.map(m=>({shot_id:m.shot_id,came_from:m.came_from,source_id:m.from?.id??null,carried_from:m.carried_from,version_id:moved.placed.find(p=>p.version.node_id===m.step)?.version.id??null}));
  return {
    details:{moved_at:now,shots,carried_decision_ids:moved.carried.map(d=>d.id),retired:['scene','animatic'],creates_review_decision:false},
    result:{moved:true,frames:moved.placed.length,carried:moved.carried.length,empty:shots.filter(s=>!s.source_id).map(s=>s.shot_id)},
    // The asset rows are written only if this save is the one that lands, and each names the object the render's bytes already live in.
    extra:(d1:D1Database)=>rows.map(p=>d1.prepare(`INSERT INTO ${storage.assets} (id,project_id,stage_id,version,name,mime,source,r2_key,expected_sha256,expected_size,size,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM ${storage.lines} WHERE project_id=? AND revision=? AND last_event_id=?)`).bind(p.version.asset_id,projectId,storage.assetPrefix+p.version.node_id,'v'+p.version.number,p.version.name,p.version.mime,'Private Production Line placement of stored bytes',p.key,p.version.hash,p.version.size,p.version.size,now,projectId,revision+1,eventId)),
  };
}
