import {producerReviewSchema,producerReviewRefusals,producerBindingRefusals} from '../../lib/production-line/producer-review';
import {z} from 'zod';
import {database} from '../../lib/db';
import {RuleError,issueWords,nodeFor,inputsFor,inputsHold,validateMedia,LINE_LIMITS,type Line,type Version} from '../../lib/production-line/model';
import {placementRefusals,type OwnerUpload,type PlacedFrom} from '../../lib/production-line/candidates';
import {NO_DRAFT} from '../../lib/production-line/gate';
import {storageFor,type ReviewMode} from './store';

// The owner puts bytes this commercial already stores at a step: an imported source file, or the file of another version.
// Nothing is uploaded a second time. The new version gets an asset row of its own that points at the stored object, so
// every later read checks that object against the SHA-256 and size of the version, exactly as it does for an upload, and
// no stored object is ever moved or deleted. It is his own action and it judges nothing: no decision is written.
export const placeActions:ReadonlySet<unknown>=new Set(['place_existing']);
const from=z.union([z.object({source_id:z.string().uuid()}).strict(),z.object({version_id:z.string().min(1).max(120)}).strict()]);
const place=z.object({project_id:z.string(),mode:z.enum(['pilot','validation']),event_id:z.string(),expected_revision:z.number().int().nonnegative(),action:z.literal('place_existing'),producer_review:producerReviewSchema.optional(),node_id:z.string().min(1).max(120),from,duration_ms:z.number().int().positive().max(4*60*60*1000).nullable().optional(),tier:z.enum(['draft','final']).optional(),reply:z.literal('receipt').optional()}).strict();
const GONE='The stored bytes of that file are missing or no longer match their SHA-256, so they cannot be placed. Restore the original file first.';
type Snapshot={line:Line;steps:{id:string;state:string;reasons:string[]}[];assets:{id:string;available:boolean}[];source_assets:{id:string;available:boolean}[]};

export async function preparePlaceExisting(raw:Record<string,unknown>,snapshot:Snapshot,mode:ReviewMode,actor:string,now:string,eventId:string) {
  if(mode!=='pilot') throw new RuleError(400,'Stored files are placed from the real workspace only');
  const parsed=place.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,line=snapshot.line,projectId=line.project_id,storage=storageFor(mode,projectId),db=database();
  // The same footing a first upload needs.
  if(!line.shots.length||!line.owner.trim()||line.owner==='Owner assignment pending') throw new RuleError(422,'Save the owner and shot list first');
  if(line.versions.length>=LINE_LIMITS.versions) throw new RuleError(422,'Archive review history with the producer before adding more versions');
  const node=nodeFor(line,b.node_id);
  // The file is looked up in this commercial's own record, so another commercial's source or version is simply not found.
  // Its bytes were checked against their SHA-256 in storage by the read this request began with.
  let file:{name:string;mime:string;hash:string;size:number;duration_ms:number|null},placed_from:PlacedFrom,row:{r2_key:string|null}|null;
  if('source_id' in b.from) {
    const source=line.evidence?.records.find(s=>s.id===(b.from as {source_id:string}).source_id);if(!source) throw new RuleError(404,'That source file was not found in this commercial.');
    if(!snapshot.source_assets.find(a=>a.id===source.id)?.available) throw new RuleError(422,GONE);
    file={name:source.name,mime:source.mime,hash:source.hash,size:source.size,duration_ms:null};placed_from={source_id:source.id,sha256:source.hash};
    row=await db.prepare('SELECT r2_key FROM production_line_source_files WHERE id=? AND project_id=? AND mode=? AND expected_sha256=? AND expected_size=?').bind(source.id,projectId,mode,source.hash,source.size).first<{r2_key:string|null}>();
  } else {
    const version=line.versions.find(v=>v.id===(b.from as {version_id:string}).version_id);if(!version) throw new RuleError(404,'That version was not found in this commercial.');
    if(!snapshot.assets.find(a=>a.id===version.asset_id)?.available) throw new RuleError(422,GONE);
    file={name:version.name,mime:version.mime,hash:version.hash,size:version.size,duration_ms:version.duration_ms};placed_from={version_id:version.id,sha256:version.hash};
    row=await db.prepare(`SELECT r2_key FROM ${storage.assets} WHERE id=? AND project_id=? AND expected_sha256=? AND expected_size=? AND stage_id LIKE ?`).bind(version.asset_id,projectId,version.hash,version.size,storage.assetPrefix+'%').first<{r2_key:string|null}>();
  }
  if(!row?.r2_key) throw new RuleError(422,GONE);
  // The exact bytes that are already the current version of this step, against the inputs it stands on, would only set his decisions on it aside. It goes by
  // the bytes, so a source file and a version are held to it alike. Three cases still go up: a version its session withdrew, which he cannot decide until
  // it is his own; a clip placed again to give it another tier; and a current version whose stored bytes cannot be read, which this restores.
  const standing=line.versions.find(v=>v.id===line.current[node.id]),beside=standing?line.candidates?.[standing.id]:undefined;
  if(standing&&standing.hash===file.hash&&inputsHold(line,standing.input_versions,node)&&!beside?.withdrawn_at&&(beside?.tier??null)===(b.tier??null)&&snapshot.assets.find(a=>a.id===standing.asset_id)?.available) throw new RuleError(409,'This exact file is already the current version of this step, against the inputs that stand today. Nothing was placed.');
  validateMedia(node.role,file.mime);
  const producer_review=b.producer_review||('version_id' in b.from?line.candidates?.[b.from.version_id]?.producer_review:undefined);
  if(node.role==='reference'||producer_review?.framing_exception){const errors=producerReviewRefusals(producer_review,{sha256:file.hash,step:node.id,now:Date.parse(now),mime:file.mime});if(producer_review)errors.push(...producerBindingRefusals(line,node,producer_review,snapshot.source_assets,snapshot.assets));if(errors.length)throw new RuleError(422,errors.join('. '));}
  if(b.tier&&node.role!=='clip') throw new RuleError(422,'Only a clip is placed as a draft or a final');
  // No 480p draft is placed any more (2026-10-27): a clip put up from stored bytes is its 1080p final.
  if(b.tier==='draft') throw new RuleError(422,NO_DRAFT);
  const timed=/^(video|audio)\//.test(file.mime),given=b.duration_ms??null;
  if(!timed&&given!==null) throw new RuleError(400,'Only audio and video have a duration');
  if(file.duration_ms!==null&&given!==null&&given!==file.duration_ms) throw new RuleError(409,'That duration differs from the one saved with this version. Leave it out to keep the saved one.');
  const duration=timed?file.duration_ms??given:null;
  if(timed&&duration===null) throw new RuleError(422,'Load the file metadata and provide its duration before placing it');
  const refusals=placementRefusals(line,node.id,Object.fromEntries(snapshot.steps.map(step=>[step.id,{state:step.state,reasons:step.reasons}])));
  if(refusals.length) throw new RuleError(422,refusals.join('. '));
  const id=crypto.randomUUID(),assetId=crypto.randomUUID(),number=line.versions.filter(version=>version.node_id===node.id).length+1,revision=line.revision;
  const version:Version={id,node_id:node.id,number,asset_id:assetId,name:file.name,hash:file.hash,size:file.size,mime:file.mime,duration_ms:duration,input_versions:inputsFor(line,node,producer_review),created_at:now,created_by:actor};
  const record:OwnerUpload={via:'owner',tier:b.tier??null,withdrawn_at:null,placed_from,...(producer_review?{producer_review}:{})};
  line.versions.push(version);line.current[node.id]=id;(line.candidates??={})[id]=record;
  const key=row.r2_key;
  return {
    details:{version,via:'owner',placed_from,tier:record.tier,creates_review_decision:false},result:{version_id:id,asset_id:assetId},
    // The asset row is written only if this save is the one that lands, and it names the object the bytes already live in.
    extra:(d1:D1Database)=>[d1.prepare(`INSERT INTO ${storage.assets} (id,project_id,stage_id,version,name,mime,source,r2_key,expected_sha256,expected_size,size,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM ${storage.lines} WHERE project_id=? AND revision=? AND last_event_id=?)`).bind(assetId,projectId,storage.assetPrefix+node.id,'v'+number,file.name,file.mime,'Private Production Line placement of stored bytes',key,file.hash,file.size,file.size,now,projectId,revision+1,eventId)]
  };
}
