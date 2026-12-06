import {replayVoiceResult} from '../../lib/production-line/voice-batch-protocol';
import {releaseReasons} from '../../lib/production-line/final-cut';
import {inspectEvidenceAssets} from './evidence-store';
import {database, media} from '../../lib/db';
import {project} from '../store';
import {PILOT_PROJECT, RuleError, seedLine, nodes, statusFor, activeSkip, LINE_LIMITS, type Line, type Version} from '../../lib/production-line/model';
import {requireRollout, rolloutFence, rolloutIndex, type Rollout} from './rollout-store';
import {registeredOnSite} from '../../lib/production-line/rollout';
import {withRecords} from './candidate-store';
import {latestAccountReadings, accountReceipt} from './account-store';
import {deliveryReceipt} from './delivery-store';
import {lessonReceipt,lessonsRevision} from './lesson-store';
import {askReceipt,asksRevision} from './ask-store';
import {actReceipt} from './acts-store';
import {registrationReceipt} from './registration-store';

export type AssetRow = {id:string; name:string; mime:string; r2_key:string|null; size:number; expected_sha256:string|null; expected_size:number|null};
export type AuditEvent = {id:string; kind:string; actor:string; created_at:string; data:{details:Record<string,unknown>; result:Record<string,unknown>}};
export type Receipt = {status:'committed'|'cancelled'|'not_recorded'; event_id:string; result?:Record<string,unknown>};
export type ReviewMode='pilot'|'validation';
// Fixed identifiers only: callers cannot select an arbitrary table or prefix.
// The original pilot's review media stays in the shared legacy assets table where
// its rows already are. Every other commercial uses production_line_assets, which
// no legacy route, feed or tool reads.
export function storageFor(mode:ReviewMode='pilot',projectId:string=PILOT_PROJECT) {
  return mode==='validation'?{lines:'production_line_validation',events:'production_line_validation_events',assets:'production_line_validation_assets',assetPrefix:'validation-line:',r2Prefix:'production-line-validation/'}:{lines:'production_lines',events:'production_line_events',assets:projectId===PILOT_PROJECT?'assets':'production_line_assets',assetPrefix:'line:',r2Prefix:'production-line/'};
}
export function storedVersionMatches(object:R2Object|null, version:Pick<Version,'size'|'hash'>) {
  if(!object||object.size!==version.size||!object.checksums.sha256) return false;
  return Array.from(new Uint8Array(object.checksums.sha256),byte=>byte.toString(16).padStart(2,'0')).join('')===version.hash;
}
// Many stored objects looked up at once, where the store can. Null where it cannot, and the caller looks each up by itself.
export async function headsOf(keys:string[]):Promise<Map<string,R2Object>|null> {
  const store=media() as unknown as {heads?:(keys:readonly string[])=>Promise<Map<string,R2Object>>};
  return keys.length&&typeof store.heads==='function'?store.heads(keys):keys.length?null:new Map();
}
// The saved record of a commercial as it stands, or null when nothing has been saved for it yet. Nothing in storage is looked at. It is what the read of one
// stored file names its version from: that read checks the one object it serves, and has no use for the state of every other file. The caller has checked the stage.
export async function savedLine(projectId:string,mode:ReviewMode='pilot'):Promise<Line|null> {
  const storage=storageFor(mode,projectId),row=await database().prepare(`SELECT data,revision FROM ${storage.lines} WHERE project_id=?`).bind(projectId).first<{data:string;revision:number}>();
  if(!row) return null;
  const line:Line={...JSON.parse(row.data),revision:row.revision};
  if(line.project_id!==projectId) throw new RuleError(500,'Stored workflow record does not belong to this commercial.');
  return line;
}
export async function readLine(projectId:string,mode:ReviewMode='pilot') {
  const rollout=await requireRollout(projectId,mode);
  const p=await project(projectId),db=database(),storage=storageFor(mode,projectId);
  // Only the original pilot seeds its owner from the legacy record. A newly
  // enabled commercial never inherits old tracker text as current ownership.
  const line:Line=await savedLine(projectId,mode)||seedLine(projectId,mode==='validation'||projectId!==PILOT_PROJECT?'Owner assignment pending':p.owner);
  if(line.project_id!==projectId) throw new RuleError(500,'Stored workflow record does not belong to this commercial.');
  // Every version is read with a record beside it. One saved before records existed reads as the owner's own upload, and the next save writes that down.
  withRecords(line);
  const result=await db.prepare(`SELECT id,name,mime,r2_key,size,expected_sha256,expected_size FROM ${storage.assets} WHERE project_id=? AND stage_id LIKE ?`).bind(projectId,storage.assetPrefix+'%').all<AssetRow>();
  const versions=new Map(line.versions.map(version=>[version.asset_id,version]));
  const assets:Array<Omit<AssetRow,'r2_key'>&{available:boolean;storage_state:'ready'|'upload_needed'|'missing'|'integrity_error';playback_url:string|null}>=[];
  // Verify actual objects. A database receipt alone cannot keep an unavailable prerequisite approved or unlock its dependents. A store that can look up many
  // objects at once does it in a few statements; otherwise each is looked up by itself, with bounded concurrency.
  const objects=await headsOf(result.results.flatMap(row=>row.r2_key?[row.r2_key]:[]));
  for(let offset=0;offset<result.results.length;offset+=6) {
    assets.push(...await Promise.all(result.results.slice(offset,offset+6).map(async row=>{
      const {r2_key,...metadata}=row,version=versions.get(row.id);
      const object=!r2_key?null:objects?objects.get(r2_key)||null:await media().head(r2_key);
      const available=!!version&&row.expected_sha256===version.hash&&row.expected_size===version.size&&storedVersionMatches(object,version);
      const storage_state=available?'ready':!r2_key?'upload_needed':!object?'missing':'integrity_error';
      return {...metadata,available,storage_state,playback_url:available?'/api/production-line?project_id='+encodeURIComponent(projectId)+'&asset_id='+encodeURIComponent(row.id)+(mode==='validation'?'&validation=1':''):null} as const;
    })));
  }
  const available=Object.fromEntries(assets.map(asset=>[asset.id,asset.available]));
  // A step that carries an active mark shows it: its ID, the reason, who marked it and when. A step without one gains no key.
  const steps=nodes(line).map(node=>{const skip=activeSkip(line,node.id);return {...node,...statusFor(line,node.id,available),...(skip?{skip:{id:skip.id,reason:skip.reason,created_by:skip.created_by,created_at:skip.created_at}}:{})};});
  // A step marked as not reviewed here is never the next action; it reports "skipped", which is not in this list.
  // A clip approved as a 480p draft is not settled: its 1080p final is the next thing there, so no step that waits on the clip is named as open before it.
  const draftOnly=(node:{id:string;role:string;state:string})=>node.role==='clip'&&node.state==='approved'&&line.candidates?.[line.current[node.id]]?.tier==='draft';
  const next=steps.find(node=>draftOnly(node)||['upload_needed','review','changes_requested','ready'].includes(node.state));
  const source_assets=await inspectEvidenceAssets(line,mode);
  const projectRows=await db.prepare('SELECT data FROM projects ORDER BY rowid').all<{data:string}>();
  const stages=await rolloutIndex();
  const commercials=projectRows.results.map(r=>JSON.parse(r.data) as {id:string;title:string;kind:string}).filter(p=>p.kind==='film_commercial').map(p=>({id:p.id,title:p.title,stage:stages[p.id]||'disabled',...(registeredOnSite(p.id)?{registered:true as const}:{})}));
  const final_releases=(line.final_cuts?.releases||[]).map(release=>({...release,reasons:releaseReasons(line,release,statusFor(line,'final',available))}));
  const intake=rollout.stage==='intake'&&mode==='pilot',sources=line.evidence?.records.length||0;
  // What each Higgsfield account was last seen to hold, in the real workspace only. With no reading on record the snapshot carries no such key.
  const readings=mode==='pilot'?await latestAccountReadings():[];
  return {mode,rollout,line,...(readings.length?{account_readings:readings}:{}),source_assets,final_releases,commercials,project_title:mode==='validation'?'Synthetic validation workspace':p.title,assets,steps,server_time:new Date().toISOString(),integration:{owner_feed:'not_connected',paid_generation:'disabled',client_delivery:'separate_approval_required'},next_action:intake?(sources?`Evidence intake · ${sources} source file${sources===1?'':'s'} recorded · review is not open`:'Evidence intake · record the current source files'):!line.shots.length?'Name an owner and save the exact shot list':next?next.title+' · '+(draftOnly(next)?'draft approved · the 1080p final is to come':next.state.replaceAll('_',' ')):steps.every(s=>s.state==='approved'||s.state==='skipped')?(final_releases.some(r=>!r.reasons.length)?'Private internal release recorded':'Final review approved · record a private internal release'):'Resolve the listed upstream blockers'};
}
// The cheap answer to "did anything move": the two revisions and how many files have their bytes stored. It reads no line content and checks no stored
// object. The relay asks it every turn and takes a verified read when an answer moves. Its numbers are kept in production_line_counts (migration 0017), each
// moved by the database itself in the same transaction as the write that moves it, so the check is one statement over a few rows. A
// database without that table answers from the counts it replaces. The relay's own check also reads the two rows of its heartbeat here (beats), so noting
// that the relay asked costs no statement more than the check, unless a row is due to be written.
export type Beats={relay:{last_seen:string}|null;guard:{state:string;seen_at:string}|null};
const noTable=(error:unknown)=>error instanceof Error&&/no such table/i.test(error.message);
export const countNames=(mode:ReviewMode,projectId:string)=>{const table=storageFor(mode,projectId).assets;return {assets:(table==='production_line_assets'?'assets:':table==='assets'?'pilot_assets:':'validation_assets:')+projectId,sources:'sources:'+mode+':'+projectId,asks:'asks:'+projectId,acts:'acts:'+projectId};};
export async function check(rollout:Rollout,mode:ReviewMode='pilot',beats=false):Promise<{answer:Awaited<ReturnType<typeof probe>>;beats?:Beats}> {
  const projectId=rollout.project_id,storage=storageFor(mode,projectId),names=countNames(mode,projectId),pilot=mode==='pilot';
  const counted='COALESCE((SELECT n FROM production_line_counts WHERE name=?),0)',binds:(string|number)[]=[projectId,names.assets,names.sources,'lessons',names.asks];
  const heard=beats?`,(SELECT last_seen FROM production_line_relay_beats WHERE project_id=?) AS relay_seen,(SELECT state||' '||seen_at FROM production_line_guard_beats WHERE project_id=?) AS guard_seen`:'';
  let row:{line_revision:number|null;assets_stored:number;sources_stored:number;lessons_rev:number;asks_rev:number;relay_seen?:string|null;guard_seen?:string|null}|null;
  try {row=await database().prepare(`SELECT (SELECT revision FROM ${storage.lines} WHERE project_id=?) AS line_revision,${counted} AS assets_stored,${counted} AS sources_stored,${counted} AS lessons_rev,${counted} AS asks_rev${heard}`).bind(...binds,...(beats?[projectId,projectId]:[])).first();}
  catch(error) {if(!noTable(error)) throw error;return {answer:await probe(rollout,mode)};}
  const answer={project_id:projectId,line_revision:row?.line_revision??0,rollout_revision:rollout.revision,assets_stored:row?.assets_stored??0,sources_stored:row?.sources_stored??0,lessons_rev:pilot?row?.lessons_rev??0:0,asks_rev:pilot?row?.asks_rev??0:0,server_time:new Date().toISOString()};
  if(!beats) return {answer};
  const guard=typeof row?.guard_seen==='string'?row.guard_seen.split(' '):null;
  return {answer,beats:{relay:typeof row?.relay_seen==='string'?{last_seen:row.relay_seen}:null,guard:guard&&guard.length===2?{state:guard[0],seen_at:guard[1]}:null}};
}
// THE PAGE'S POLL. His page asks for the whole snapshot every 15 seconds, and most of those times nothing in it has moved but the
// relay's and the guard's heartbeat. So the snapshot carries a tag of everything it is built from, read in one statement over a few rows, and a poll that
// names the tag it holds is answered 304 with the two heartbeats alone. The tag holds: this record's revision; every commercial's stored stage (the commercial
// list on the page names them); the numbers in production_line_counts for this commercial (stored files, stored sources, its questions and acts) and for
// lessons; the newest row of the delivery reports, the account readings and the leads, which are only ever added to; who is asking and in which workspace;
// the build; and the five minutes it is read in, so whatever the snapshot shows that turns on the clock alone is read again within five minutes. Null on a
// database without migration 0017, which answers every poll in full as before.
export const SNAPSHOT_TAG_MS=300000;
export async function snapshotTag(rollout:Rollout,mode:ReviewMode,actor:string,build:string,now:number=Date.now()):Promise<{tag:string;beats:{relay:{last_seen:string;last_carried:string|null}|null;guard:{state:string;seen_at:string}|null};server_time:string}|null> {
  const projectId=rollout.project_id,storage=storageFor(mode,projectId),names=countNames(mode,projectId),counted='COALESCE((SELECT n FROM production_line_counts WHERE name=?),0)';
  let row:Record<string,string|number|null>|null;
  try {
    row=await database().prepare(`SELECT (SELECT revision FROM ${storage.lines} WHERE project_id=?) AS line,(SELECT COUNT(*)||' '||IFNULL(MAX(revision),0)||' '||IFNULL(MAX(updated_at),'') FROM production_line_rollout) AS stages,${counted} AS assets,${counted} AS sources,${counted} AS lessons,${counted} AS asks,${counted} AS acts,(SELECT MAX(rowid) FROM production_line_delivery) AS delivery,(SELECT MAX(rowid) FROM production_line_account_readings) AS readings,(SELECT MAX(rowid) FROM production_line_leads) AS leads,(SELECT last_seen FROM production_line_relay_beats WHERE project_id=?) AS relay_seen,(SELECT last_carried FROM production_line_relay_beats WHERE project_id=?) AS relay_carried,(SELECT state FROM production_line_guard_beats WHERE project_id=?) AS guard_state,(SELECT seen_at FROM production_line_guard_beats WHERE project_id=?) AS guard_seen`).bind(projectId,names.assets,names.sources,'lessons',names.asks,names.acts,projectId,projectId,projectId,projectId).first();
  } catch(error) {if(noTable(error)) return null;throw error;}
  if(!row) return null;
  const {relay_seen,relay_carried,guard_state,guard_seen,...moved}=row,tag='W/"'+(await requestHash([build,actor,mode,projectId,rollout.stage,rollout.revision,moved,Math.floor(now/SNAPSHOT_TAG_MS)])).slice(0,32)+'"';
  return {tag,server_time:new Date(now).toISOString(),beats:{relay:typeof relay_seen==='string'?{last_seen:relay_seen,last_carried:typeof relay_carried==='string'?relay_carried:null}:null,guard:typeof guard_state==='string'&&typeof guard_seen==='string'?{state:guard_state,seen_at:guard_seen}:null}};
}
// The same answer from the counts themselves, for a database that has not received migration 0017.
export async function probe(rollout:Rollout,mode:ReviewMode='pilot') {
  const projectId=rollout.project_id,db=database(),storage=storageFor(mode,projectId);
  const [line,assets,sources]=await db.batch<{n:number}>([
    db.prepare(`SELECT revision AS n FROM ${storage.lines} WHERE project_id=?`).bind(projectId),
    db.prepare(`SELECT COUNT(*) AS n FROM ${storage.assets} WHERE project_id=? AND stage_id LIKE ? AND r2_key IS NOT NULL`).bind(projectId,storage.assetPrefix+'%'),
    db.prepare('SELECT COUNT(*) AS n FROM production_line_source_files WHERE project_id=? AND mode=? AND r2_key IS NOT NULL').bind(projectId,mode)
  ]);
  // Two things the gate carries change without the record's own revision moving, and each has a number here that moves when it does: lessons_rev when a lesson
  // is kept, reworded or retired, and asks_rev when a question of this commercial is asked, answered or dismissed. Each is a count and carries nothing of
  // what it counts. Both are 0 in the validation workspace and on a database that has not received migration 0012.
  const [lessons_rev,asks_rev]=mode==='pilot'?await Promise.all([lessonsRevision(),asksRevision(projectId)]):[0,0];
  return {project_id:projectId,line_revision:line.results[0]?.n??0,rollout_revision:rollout.revision,assets_stored:assets.results[0]?.n??0,sources_stored:sources.results[0]?.n??0,lessons_rev,asks_rev,server_time:new Date().toISOString()};
}
export async function audit(projectId:string,mode:ReviewMode='pilot'):Promise<AuditEvent[]> {
  await requireRollout(projectId,mode);
  const out=await database().prepare(`SELECT id,kind,actor,data,created_at FROM ${storageFor(mode).events} WHERE project_id=? ORDER BY created_at,id`).bind(projectId).all<Omit<AuditEvent,'data'>&{data:string}>();
  return out.results.map(row=>({...row,data:JSON.parse(row.data)}));
}
export async function receipt(projectId:string,eventId:string,actor:string,mode:ReviewMode='pilot'):Promise<Receipt> {
  await requireRollout(projectId,mode);
  const row=await database().prepare(`SELECT project_id,actor,kind,data FROM ${storageFor(mode).events} WHERE id=?`).bind(eventId).first<{project_id:string;actor:string;kind:string;data:string}>();
  // An account reading is saved in its own table, under its own request ID, and so are a report of delivery, a lesson and a session's question with its answer.
  // Each is found here too, so a lost reply is never answered with "not recorded".
  if(!row) return (mode==='pilot'?await accountReceipt(projectId,eventId,actor)||await deliveryReceipt(projectId,eventId,actor)||await lessonReceipt(projectId,eventId,actor)||await askReceipt(projectId,eventId,actor)||await actReceipt(projectId,eventId,actor)||await registrationReceipt(projectId,eventId,actor):null)||{status:'not_recorded',event_id:eventId};
  if(row.project_id!==projectId||row.actor!==actor) throw new RuleError(404,'Saved request not found');
  return {status:row.kind==='cancelled'?'cancelled':'committed',event_id:eventId,result:replayVoiceResult((JSON.parse(row.data) as AuditEvent['data']).result)};
}
export async function requestHash(value:unknown) {
  const canonical=(value:unknown):unknown=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical((value as Record<string,unknown>)[key])])):value;
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(canonical(value))));
  return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
}
export async function duplicate(eventId:string,projectId:string,hash:string,actor:string,mode:ReviewMode='pilot') {
  const row=await database().prepare(`SELECT project_id,request_hash,actor,kind,data FROM ${storageFor(mode).events} WHERE id=?`).bind(eventId).first<{project_id:string;request_hash:string;actor:string;kind:string;data:string}>();
  if(!row) return null;
  if(row.project_id!==projectId||row.actor!==actor) throw new RuleError(409,'That request ID was already used for a different action');
  if(row.kind==='cancelled') throw new RuleError(409,'This request was cancelled. Reload and review before starting a new action.');
  if(row.request_hash!==hash) throw new RuleError(409,'That request ID was already used for a different action');
  return {duplicate:true,...replayVoiceResult((JSON.parse(row.data) as AuditEvent['data']).result)};
}
export async function commit(line:Line,expected:number,eventId:string,hash:string,actor:string,kind:string,details:unknown,result:Record<string,unknown>,extras:(db:D1Database)=>D1PreparedStatement[]=()=>[],mode:ReviewMode='pilot',rollout?:Rollout,voiceFence?:{sql:string;binds:(string|number)[]}) {
  const db=database(),storage=storageFor(mode),now=new Date().toISOString();line.revision=expected+1;line.updated_at=now;line.source_timestamp=now;
  // The save and the rollout stage it was authorized under commit or lose together.
  const fence=rollout?rolloutFence(rollout):null,guard=(fence?' AND '+fence.sql:'')+(voiceFence?' AND ('+voiceFence.sql+')':''),guards=[...(fence?fence.binds:[]),...(voiceFence?voiceFence.binds:[])];
  if(new TextEncoder().encode(JSON.stringify(line)).byteLength>LINE_LIMITS.line_bytes) throw new RuleError(413,'This commercial has reached its review-history capacity. Existing decisions are preserved; export them and ask the producer to extend storage before adding records.');
  const change=expected===0?db.prepare(`INSERT INTO ${storage.lines} (project_id,data,revision,last_event_id,updated_at) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM ${storage.lines} WHERE project_id=?)${guard}`).bind(line.project_id,JSON.stringify(line),1,eventId,now,line.project_id,...guards):db.prepare(`UPDATE ${storage.lines} SET data=?,revision=?,last_event_id=?,updated_at=? WHERE project_id=? AND revision=?${guard}`).bind(JSON.stringify(line),line.revision,eventId,now,line.project_id,expected,...guards);
  const event=db.prepare(`INSERT INTO ${storage.events} (id,project_id,request_hash,actor,kind,data,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM ${storage.lines} WHERE project_id=? AND revision=? AND last_event_id=?)`).bind(eventId,line.project_id,hash,actor,kind,JSON.stringify({mode,details,result:replayVoiceResult(result)}),now,line.project_id,line.revision,eventId);
  try {
    const saved=await db.batch([change,event,...extras(db)]);
    if(!saved[0].meta.changes) throw new RuleError(409,'The project changed. Refresh before saving this decision.');
  } catch(error) {
    if(kind!=='cancelled') {const prior=await duplicate(eventId,line.project_id,hash,actor,mode);if(prior) return prior;}
    throw error;
  }
  return {revision:line.revision,...result};
}
// lead and people: who leads this commercial and the people the owner may choose from. A read from before that release carries neither.
export type LineData=Awaited<ReturnType<typeof readLine>>&{audit:AuditEvent[];viewer_id:string;lead?:{person_id:string;name:string}|null;people?:{id:string;name:string}[];acts?:unknown};
