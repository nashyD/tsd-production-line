import {producerBindingRefusals,producerReviewRefusals} from '../../lib/production-line/producer-review';
import {voiceBatch,voiceContext} from '../../lib/production-line/voice-batch';
import {z} from 'zod';
import {RuleError,issueWords,nodeFor,versionFor,statusFor,LINE_LIMITS,type Line,type Node,type Availability} from '../../lib/production-line/model';
import {validateCandidate,candidateRefusals,boughtBeforeApproval,mediaClaimRefusals,narrationOnly,OWNER_UPLOAD,type StoredCandidate} from '../../lib/production-line/candidates';
import {standingOf,awaitsDecision,approvedDraftVersionOf,TAKE_BACK_MS} from '../../lib/production-line/gate';
import {unsafeText} from '../../lib/production-line/evidence';
import type {Rollout} from './rollout-store';
import {besideOf} from '../../lib/production-line/rules';

// The record the server keeps beside every version: how it arrived and, for a clip, at which tier. A candidate is a
// description of work a session offers. Nothing in this file writes a decision, resolves a note or approves a step, and
// nothing a record carries is read by the rules that work out whether a step is approved.
export const candidateActions:ReadonlySet<unknown>=new Set(['withdraw_candidate']);
// What the descriptions sessions attach may take of a commercial's record, so they can never crowd out the owner's decisions and notes.
export const CANDIDATE_REGISTRY_BYTES=LINE_LIMITS.candidate_bytes;
const bytes=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
const recorded=(line:Line,versionId:string)=>!!line.candidates&&Object.prototype.hasOwnProperty.call(line.candidates,versionId);

// A version saved before records existed has none. It is read as the owner's own upload, with no tier, and its record
// is written with the next save of the line. A tier is never made up for it.
export function withRecords(line:Line):Line {
  for(const version of line.versions) if(!recorded(line,version.id)) (line.candidates??={})[version.id]={...OWNER_UPLOAD};
  return line;
}
export const withdrawnAt=(line:Line,versionId:string):string|null=>recorded(line,versionId)?line.candidates![versionId].withdrawn_at:null;
export const tierOf=(line:Line,versionId:string)=>recorded(line,versionId)?line.candidates![versionId].tier:null;

import {likenessRefusals,besideFor,guardRecordMissing} from '../../lib/production-line/candidates';
const readCandidate=validateCandidate,refusalsFor=candidateRefusals;
type StoredRecord=StoredCandidate;

type Snapshot={line:Line;steps:{id:string;state:string;reasons:string[]}[];source_assets?:{id:string;available:boolean}[];assets?:{id:string;available:boolean}[]};
// The record for a file the relay places for a session. It is refused before anything is created: a malformed candidate
// with 400, and with 422 a candidate at a step that is not open for it, in the words the session will read.
export function prepareCandidate(raw:unknown,snapshot:Snapshot,node:Node,sha256:string,rollout:Rollout,now:string,available:Availability={},mime?:string,duration?:number|null):StoredRecord {
  const {candidate,errors}=readCandidate(raw);if(!candidate) throw new RuleError(400,errors.join('; '));
  const line=snapshot.line,statuses=Object.fromEntries(snapshot.steps.map(step=>[step.id,{state:step.state,reasons:step.reasons}]));
  // A session's files stop short of the versions a commercial holds, withdrawn ones included, so the room the owner's own uploads need is never used up.
  if(line.versions.length>=LINE_LIMITS.session_versions) throw new RuleError(422,'This commercial holds as many versions as it takes from a session. The review history is archived with the producer before another file is offered');
  if(candidate.voice_batch)voiceContext(line,voiceBatch(line,candidate.voice_batch.batch_id).plan,available);
  // A proposed assembly belongs to the full cut only. It records and binds nothing: his Confirm on the page does, checked in full there.
  if(candidate.assembly&&node.role!=='final') throw new RuleError(422,'Only the full cut carries a proposed assembly');
  const refusals=refusalsFor(line,node.id,candidate,statuses,{sha256,review_since:rollout.stage==='review'?rollout.updated_at:null});
  // A reference still and a paid end card need the inspection; any other file that brings one has it checked the same way, so a free end card offered
  // as a whole-frame adjustment is held to its proof too.
  // Release B2: an upscaled final and a narration-only end card are held to their claims, and a narration-only end card needs no still self-check.
  refusals.push(...mediaClaimRefusals(line,node.id,candidate,{sha256,duration_ms:duration??null}));
  if(node.role==='reference'||(node.role==='endcard'&&candidate.job&&!narrationOnly(line,node.id,candidate,sha256))||candidate.producer_review)refusals.push(...producerReviewRefusals(candidate.producer_review,{sha256,step:node.id,producer:candidate.produced_by,submitted_at:candidate.job?.submitted_at,has_provider_job:!!candidate.job,job_id:candidate.job?.job_id,now:Date.parse(now),...(mime?{mime}:{})}));
  if(candidate.producer_review)refusals.push(...producerBindingRefusals(line,node,candidate.producer_review,snapshot.source_assets||[],snapshot.assets||[]));
  if(refusals.length) throw new RuleError(422,refusals.join('. '));
  // A 1080p final over its approved draft is the one placement that replaces a version an approval sits on. The owner may take that approval back for
  // 30 seconds, so the final waits them out here, whatever the session's own check said. An approval whose time cannot be read is treated as just given.
  if(candidate.tier==='final') {
    const draft=approvedDraftVersionOf(line,node,statuses[node.id]?.state||''),at=draft?standingOf(line,node,draft.version_id)?.approved_at:null;
    if(draft&&!(Date.parse(now)-Date.parse(at||'')>=TAKE_BACK_MS)) throw new RuleError(422,`The draft of this clip was approved less than ${TAKE_BACK_MS/1000} seconds ago and the owner can still take that back. Offer the final again after that`);
  }
  // The likeness gate, on a still or a clip the rule binds. A file that does not say who is in frame is refused and offered again with its scores, with no new
  // job. A take under his figure for anyone passes every refusal above and is then kept beside its step as evidence: it never becomes the current version, so
  // it never waits on him. An option that is not the lead stands beside its step too, and the lead is an ordinary candidate.
  const unscored=likenessRefusals(line,node.id,candidate);if(unscored.length) throw new RuleError(422,unscored.join('. '));
  const {beside,held}=besideFor(line,node.id,candidate);
  // Where paid work needs the spend guard, a paid file the rule binds that carries no record from the guard is stamped as that. It is placed all the same.
  const unguarded=guardRecordMissing(line,candidate);
  const record:StoredRecord={...candidate,bought_before_approval:false,withdrawn_at:null,...(beside?{beside}:{}),...(held?{held}:{}),...(unguarded?{no_guard_record:true as const}:{})};record.bought_before_approval=boughtBeforeApproval(snapshot,node,record,now);
  if(bytes(line.candidates||{})+bytes(record)>CANDIDATE_REGISTRY_BYTES) throw new RuleError(413,'This commercial has reached its capacity for the descriptions sessions attach to their files. Decisions and notes are untouched. Export the review history and ask the producer to extend storage before another file is offered.');
  return record;
}

const reason=z.string().trim().min(1).max(500).refine(s=>!unsafeText(s,500),'Use a plain reason without URLs, local paths or access credentials');
const withdraw=z.object({project_id:z.string(),mode:z.enum(['pilot','validation']),event_id:z.string(),expected_revision:z.number().int().nonnegative(),action:z.literal('withdraw_candidate'),version_id:z.string().min(1).max(120),sha256:z.string().regex(/^[a-f0-9]{64}$/),reason:reason.optional(),reply:z.literal('receipt').optional()}).strict();
// A session takes back a file it offered, while the owner has not decided on it. The version and its file stay on record;
// only the record beside it changes, and no decision is written.
export function prepareWithdrawCandidate(raw:Record<string,unknown>,line:Line,available:Availability,now:string) {
  const parsed=withdraw.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,version=versionFor(line,b.version_id),node=nodeFor(line,version.node_id);
  if(version.hash!==b.sha256) throw new RuleError(409,'That hash does not match this version. Nothing was withdrawn.');
  // A version beside its step, a take the likeness gate held back or an option that is not the lead, was never the current version and waits on nobody. Its
  // session may take it back for as long as it is not withdrawn, which is also how the relay clears one whose bytes could not be stored.
  const beside=besideOf(line,version.id);
  if(!beside&&line.current[node.id]!==version.id) throw new RuleError(409,'This version has been replaced, so there is nothing to withdraw.');
  const record=recorded(line,version.id)?line.candidates![version.id]:null;
  if(!record||record.via!=='relay') throw new RuleError(422,'Only a version placed for a session can be withdrawn. The owner replaces his own upload with a new version.');
  if(record.withdrawn_at) throw new RuleError(409,'This version was already withdrawn.');
  // A version the owner approved is his, also while its stored bytes read as missing. Withdrawn then, it would come back approved and withdrawn at once,
  // and his request for changes on it would be refused.
  const standing=standingOf(line,node,version.id);
  if(standing?.approved) throw new RuleError(409,'The owner approved this version, so it cannot be withdrawn.');
  if(!beside&&!awaitsDecision(statusFor(line,node.id,available).state,standing)) throw new RuleError(409,'This version is no longer waiting for the owner\'s decision, so it cannot be withdrawn.');
  record.withdrawn_at=now;
  return {details:{node_id:node.id,step:node.title,version_id:version.id,sha256:version.hash,reason:b.reason??null,via:'relay',...(beside?{beside}:{}),creates_review_decision:false},result:{version_id:version.id,withdrawn:true}};
}
