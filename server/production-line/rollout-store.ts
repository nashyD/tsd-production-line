import {z} from 'zod';
import {database} from '../../lib/db';
import {RuleError,issueWords} from '../../lib/production-line/model';
import {policyFor,isStage,lowerStage,stageRank,actionAllowed,eventIdAllowed,rolloutEventPrefix,deliveredOf,DELIVERED_SAYS,listedIds,type RolloutStage,type Delivered} from '../../lib/production-line/rollout';
import {unsafeText} from '../../lib/production-line/evidence';
import {ensureRegisteredProject} from './registered-project';
import {databaseBlocked} from '../../lib/production-line/database-words';

type Mode='pilot'|'validation';
// delivered: the commercial is delivered: read as not open, whatever stage is stored, and closed to every write.
export type Rollout={project_id:string;stage:RolloutStage;ceiling:RolloutStage;default_stage:RolloutStage;validation:boolean;revision:number;updated_at:string|null;storage:'ready'|'unavailable';delivered?:Delivered};
export type RolloutEvent={id:string;actor:string;from_stage:string;to_stage:string;reason:string;revision:number;created_at:string};
const NOT_ENABLED='The production line is not enabled for this commercial.';

// Only a database that has not received the rollout tables yet falls back to
// the source defaults (pilot at review, everything else disabled); no stage can
// have been stored there. Any other read failure ends the request, so a stored
// step-down is never bypassed by a transient error.
// known: every stored stage, read once by rolloutRows for a read that names every commercial, so it is not read again for each one.
type StageRow={stage:string;revision:number;updated_at:string};
export async function rolloutFor(projectId:string,known?:Map<string,StageRow>|null):Promise<Rollout|null> {
  const policy=policyFor(projectId);if(!policy) return null;
  await ensureRegisteredProject(projectId);
  let row:StageRow|null=null,storage:Rollout['storage']='ready';
  if(known===null) storage='unavailable';
  else if(known) row=known.get(projectId)||null;
  else try {row=await database().prepare('SELECT stage,revision,updated_at FROM production_line_rollout WHERE project_id=?').bind(projectId).first<StageRow>();}
  catch(error) {if(databaseBlocked(error)) throw error;if(!(error instanceof Error&&/no such table/i.test(error.message))) throw new RuleError(503,'The rollout stage could not be read. Check the saved state before trying again.');storage='unavailable';}
  const stored:RolloutStage=storage==='unavailable'?policy.default_stage:!row?policy.default_stage:isStage(row.stage)?lowerStage(row.stage,policy.ceiling):'disabled';
  // A delivered commercial reads below review, so nothing opens for a producer, and above closed, so its record is always there to read.
  // With no stage row, a commercial registered straight into review entered it when it went on the line: updated_at says so, and
  // review_since in its gate with it, so work made before that can go up as made before the loop.
  const delivered=deliveredOf(projectId),stage:RolloutStage=delivered?'intake':stored;
  return {project_id:projectId,stage,ceiling:delivered?'intake':policy.ceiling,default_stage:policy.default_stage,validation:policy.validation,revision:row?.revision||0,updated_at:row?row.updated_at||null:policy.review_since??null,storage,...(delivered?{delivered}:{})};
}
// One uniform refusal for unknown, unlisted, disabled and wrong-workspace
// requests, so the response never says which of those it was.
export async function requireRollout(projectId:string,mode:Mode='pilot'):Promise<Rollout> {
  const rollout=await rolloutFor(projectId);
  if(!rollout||rollout.stage==='disabled'||(mode==='validation'&&!rollout.validation)) throw new RuleError(403,NOT_ENABLED);
  return rollout;
}
export function requireAction(rollout:Rollout,mode:Mode,action:string) {
  if(rollout.delivered) throw new RuleError(423,DELIVERED_SAYS);
  if(!actionAllowed(rollout.stage,mode,action)) throw new RuleError(423,'This commercial is at the evidence-intake stage. Source files, reported decisions, source notes and provider observations can be recorded; review versions, decisions and final assembly stay locked until the owner opens review.');
}
export function requireEventId(projectId:string,eventId:string) {
  if(!eventIdAllowed(projectId,eventId)) throw new RuleError(400,'Use a request ID issued for this commercial.');
}
// Joined into the aggregate's own compare-and-swap statement, so a stage change
// that lands between the access check and the save makes that save lose.
export function rolloutFence(rollout:Rollout):{sql:string;binds:(string|number)[]}|null {
  if(rollout.storage!=='ready') return null;
  return rollout.revision?{sql:'(SELECT revision FROM production_line_rollout WHERE project_id=?)=?',binds:[rollout.project_id,rollout.revision]}:{sql:'NOT EXISTS (SELECT 1 FROM production_line_rollout WHERE project_id=?)',binds:[rollout.project_id]};
}
export async function rolloutHistory(projectId:string):Promise<RolloutEvent[]> {
  try {return (await database().prepare('SELECT id,actor,from_stage,to_stage,reason,revision,created_at FROM production_line_rollout_events WHERE project_id=? ORDER BY revision').bind(projectId).all<RolloutEvent>()).results;}
  catch(error) {if(error instanceof Error&&/no such table/i.test(error.message)) return [];if(databaseBlocked(error)) throw error;throw new RuleError(503,'Rollout history could not be read; try again.');}
}
// Stage of every listed project, for the commercial selector. Never includes
// line data and never lists a project the source policy does not name.
export async function rolloutIndex():Promise<Record<string,RolloutStage>> {
  const out:Record<string,RolloutStage>={},known=await rolloutRows();
  for(const id of listedIds()) out[id]=(await rolloutFor(id,known))?.stage||'disabled';
  return out;
}
// Every stored stage in one statement, for rolloutFor. Null on a database without the rollout tables, which falls back as rolloutFor does.
export async function rolloutRows():Promise<Map<string,StageRow>|null> {
  try {return new Map((await database().prepare('SELECT project_id,stage,revision,updated_at FROM production_line_rollout').all<StageRow&{project_id:string}>()).results.map(({project_id,...row})=>[project_id,row]));}
  catch(error) {if(databaseBlocked(error)) throw error;if(error instanceof Error&&/no such table/i.test(error.message)) return null;throw new RuleError(503,'The rollout stage could not be read. Check the saved state before trying again.');}
}
const reason=z.string().trim().min(1).max(500).refine(s=>!unsafeText(s,500),'Use a plain reason without URLs, local paths or access credentials');
const change=z.object({project_id:z.string(),mode:z.literal('pilot'),action:z.literal('set_rollout'),event_id:z.string().min(1).max(160),expected_rollout_revision:z.number().int().nonnegative(),stage:z.enum(['disabled','intake','review']),reason}).strict();
export async function setRollout(raw:Record<string,unknown>,hash:string,actor:string) {
  const parsed=change.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,current=await rolloutFor(b.project_id);
  if(deliveredOf(b.project_id)) throw new RuleError(423,DELIVERED_SAYS);
  if(!current) throw new RuleError(403,NOT_ENABLED);
  if(!b.event_id.startsWith(rolloutEventPrefix(b.project_id))||b.event_id.length<=rolloutEventPrefix(b.project_id).length) throw new RuleError(400,'Use a rollout request ID issued for this commercial.');
  if(current.storage!=='ready') throw new RuleError(503,'This release has not finished setting up rollout storage, so no stage can be changed yet. Nothing was changed.');
  const db=database(),prior=await db.prepare('SELECT project_id,request_hash,actor,to_stage,revision FROM production_line_rollout_events WHERE id=?').bind(b.event_id).first<{project_id:string;request_hash:string;actor:string;to_stage:string;revision:number}>();
  if(prior) {
    if(prior.project_id!==b.project_id||prior.actor!==actor||prior.request_hash!==hash) throw new RuleError(409,'That rollout request ID was already used for a different change.');
    return {duplicate:true,stage:prior.to_stage,rollout_revision:prior.revision};
  }
  if(b.expected_rollout_revision!==current.revision) throw new RuleError(409,'The rollout stage changed. Reload it before changing it again.');
  if(stageRank(b.stage)>stageRank(current.ceiling)) throw new RuleError(422,'That stage is above what this release allows for this commercial.');
  if(Math.abs(stageRank(b.stage)-stageRank(current.stage))!==1) throw new RuleError(422,'Move one stage at a time: not enabled, evidence intake, then review.');
  const exists=await db.prepare('SELECT id FROM projects WHERE id=?').bind(b.project_id).first();
  if(!exists) throw new RuleError(404,'Project not found');
  const now=new Date().toISOString(),next=current.revision+1;
  const write=current.revision?db.prepare('UPDATE production_line_rollout SET stage=?,revision=?,last_event_id=?,updated_at=? WHERE project_id=? AND revision=?').bind(b.stage,next,b.event_id,now,b.project_id,current.revision):db.prepare('INSERT INTO production_line_rollout (project_id,stage,revision,last_event_id,updated_at) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM production_line_rollout WHERE project_id=?)').bind(b.project_id,b.stage,next,b.event_id,now,b.project_id);
  const event=db.prepare('INSERT INTO production_line_rollout_events (id,project_id,request_hash,actor,from_stage,to_stage,reason,revision,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM production_line_rollout WHERE project_id=? AND revision=? AND last_event_id=?)').bind(b.event_id,b.project_id,hash,actor,current.stage,b.stage,b.reason,next,now,b.project_id,next,b.event_id);
  try {
    const saved=await db.batch([write,event]);
    if(!saved[0].meta.changes) throw new RuleError(409,'The rollout stage changed. Reload it before changing it again.');
  } catch(error) {
    // A concurrent copy of this exact request may have committed first.
    const raced=await db.prepare('SELECT project_id,request_hash,actor,to_stage,revision FROM production_line_rollout_events WHERE id=?').bind(b.event_id).first<{project_id:string;request_hash:string;actor:string;to_stage:string;revision:number}>();
    if(raced&&raced.project_id===b.project_id&&raced.actor===actor&&raced.request_hash===hash) return {duplicate:true,stage:raced.to_stage,rollout_revision:raced.revision};
    throw error;
  }
  return {stage:b.stage,rollout_revision:next};
}
