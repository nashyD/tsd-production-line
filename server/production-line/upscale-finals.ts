import {z} from 'zod';
import {RuleError,issueWords,type Line} from '../../lib/production-line/model';
import {acceptUpscales} from '../../lib/production-line/upscale-finals';
import type {ReviewMode} from './store';

// Approving upscaled finals under his waiver (release B2), as the Site takes it: the owner's one tap, from the page's own Origin, in the real workspace. One
// save writes his approval on each final he left ticked, each named by step, version and SHA-256. Nothing is placed, uploaded or moved.
export const upscaleActions:ReadonlySet<unknown>=new Set(['accept_upscaled_finals']);
const SHA=/^[a-f0-9]{64}$/;
const pick=z.object({step:z.string().min(1).max(120),version_id:z.string().min(1).max(120),sha256:z.string().regex(SHA)}).strict();
const accept=z.object({project_id:z.string(),mode:z.literal('pilot'),event_id:z.string().min(1).max(160),expected_revision:z.number().int().nonnegative(),action:z.literal('accept_upscaled_finals'),finals:z.array(pick).min(1).max(120)}).strict();
type Snapshot={line:Line;assets:{id:string;available:boolean}[]};

export function prepareAcceptUpscales(raw:Record<string,unknown>,snapshot:Snapshot,mode:ReviewMode,actor:string,now:string,eventId:string){
  if(mode!=='pilot') throw new RuleError(400,'Upscaled finals are approved in the real workspace only');
  const parsed=accept.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const available=Object.fromEntries(snapshot.assets.map(a=>[a.id,a.available]));
  const accepted=acceptUpscales(snapshot.line,available,parsed.data.finals,actor,now,eventId);
  return {
    details:{accepted:accepted.map(a=>({step:a.step,version_id:a.version_id,decision_id:a.decision.id,draft_version_id:a.decision.accepted!.draft_version_id})),decisions:accepted.map(a=>a.decision),creates_review_decision:true},
    result:{approved:accepted.length,decision_ids:accepted.map(a=>a.decision.id)}
  };
}
