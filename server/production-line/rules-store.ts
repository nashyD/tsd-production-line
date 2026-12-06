import {z} from 'zod';
import {RuleError,issueWords,type Line} from '../../lib/production-line/model';
import {guardBeat,relayOfThisRelease} from './guard-beat';
import {heldBack} from './loop-switches';

import {readRules,rulesOf,rulesUnread,stillsAtOnce,boundBy,cardCovers,rulesAfter,besideOf,optionSetAt,RULE_LIMITS,type Rules,type RuleName,type RuleChanges,type Beside} from '../../lib/production-line/rules';
export {rulesOf,rulesUnread,stillsAtOnce,boundBy,cardCovers,besideOf,optionSetAt};
export type {Rules,Beside};

// The standing rules of one commercial (the shot card before the first still left the line on 2026-11-04 and is never turned on), his lessons sent to the session, the likeness gate, two or three stills at once,
// and paid work that needs the spend guard. Each is off until the owner's own save turns it on for that commercial. The route takes set_rules only from the
// signed-in production line page, at the review stage of the real workspace, and the relay holds no builder for it. Saving the rules is no decision: the rule
// that works out a step's state never reads them, so no state, reason or approval moves, and nothing already approved or placed is touched.
export const ruleActions:ReadonlySet<unknown>=new Set(['set_rules']);
// Each row of the form, as he reads it.
const ROW:Readonly<Record<RuleName,string>>={cards:'Shot card before the first still',lessons:'Send my lessons to this session',likeness:'Likeness gate',stills:'Stills at once',guard:'Paid work needs the spend guard',draft_cut:'Draft cut · 480p before 1080p finals',upscale_finals:'Upscaled finals'};
// A refusal the page answers with one more tap: the code says which.
export class CodedError extends RuleError {code:string;constructor(status:number,message:string,code:string) {super(status,message);this.code=code;}}
export const OLD_RELAY='old_relay';
const on=z.object({on:z.boolean()}).strict();
const changes=z.object({cards:z.object({on:z.boolean(),include:z.array(z.string().min(1).max(100)).max(RULE_LIMITS.exempt).optional()}).strict().optional(),lessons:on.optional(),likeness:z.object({on:z.boolean(),min_hundredths:z.number().int().optional(),tries:z.number().int().optional()}).strict().optional(),stills:z.object({max:z.union([z.literal(1),z.literal(2),z.literal(3)])}).strict().optional(),guard:on.optional(),draft_cut:on.optional(),upscale_finals:z.object({on:z.boolean(),shots:z.array(z.string().min(1).max(100)).max(RULE_LIMITS.exempt).optional(),face_shots:z.array(z.string().min(1).max(100)).max(RULE_LIMITS.exempt).optional()}).strict().optional()}).strict();
const save=z.object({project_id:z.string(),mode:z.enum(['pilot','validation']),event_id:z.string(),expected_revision:z.number().int().nonnegative(),action:z.literal('set_rules'),changes,confirm_old_relay:z.literal(true).optional()}).strict();
export async function prepareRules(raw:Record<string,unknown>,line:Line,actor:string,now:string) {
  const parsed=save.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data;
  // The same footing a first file needs: the card rule names shots, and a session's check reads the rules beside the shot list.
  if(!line.shots.length||!line.owner.trim()||line.owner==='Owner assignment pending') throw new RuleError(422,'Save the owner and shot list first');
  // Rules that cannot be read are never read as no rules: until he saves the form again a session's file is refused and its gate opens nothing. His own save is
  // the way out. It is worked out from no rules at all, so what is saved is exactly the rows he turned on in it, and the history says what it replaced.
  const before=readRules(line),unreadable:unknown=(line as Line&{rules?:unknown}).rules,from:Line=before.unread?{...line,rules:undefined} as Line:line;
  const after=rulesAfter(from,b.changes as RuleChanges,now,actor);if(after.errors.length) throw new RuleError(400,after.errors.join('; '));
  if(!after.changed.length&&!before.unread) throw new RuleError(409,'The standing rules already read that way. Nothing was changed.');
  const was=before.rules||{},will=after.rules||{},kept=after.changed.filter(name=>!!will[name]),turnedOn=kept.filter(name=>!was[name]);
  // A feature held back in this release can be turned off and never on, and a rule that is on is not changed while its feature is held back.
  const held=heldBack(kept);
  if(held.length) throw new RuleError(422,held.map(name=>'"'+ROW[name]+'"').join(' and ')+(held.length===1?' is':' are')+' not part of this release yet. Nothing was changed.');
  // The first rule that is on puts a new key into the gate, and a relay window or a session tool from before this release reads such a gate as unreadable,
  // which holds the session. So the save asks once more when no relay window of this release has asked for this commercial in the last three minutes.
  if(turnedOn.length&&b.confirm_old_relay!==true&&!relayOfThisRelease(await guardBeat(line.project_id),Date.parse(now))) throw new CodedError(409,'No relay window of this release has asked for this commercial in the last three minutes. A session on an older tool reads its gate as unreadable and is held until its checkout is updated. Reload the relay window first, or turn the rules on anyway.',OLD_RELAY);
  const record=line as Line&{rules?:Rules};if(after.rules) record.rules=after.rules;else delete record.rules;
  // A card rule from before 2026-11-04 binds nothing and is read as off, so his save writes the rules without it. The history keeps what it held.
  const retired=!before.unread&&!!unreadable&&typeof unreadable==='object'&&!Array.isArray(unreadable)&&Object.prototype.hasOwnProperty.call(unreadable,'cards')?{retired_card_rule:(unreadable as Record<string,unknown>).cards}:{};
  return {details:{changed:after.changed,rules:after.rules,before:before.rules,...retired,...(before.unread?{replaced_unreadable:JSON.stringify(unreadable??null).slice(0,2000)}:{}),...(turnedOn.length?{turned_on:turnedOn}:{}),...(b.confirm_old_relay?{confirmed_old_relay:true}:{}),creates_review_decision:false,moves_no_step:true},result:{rules:after.rules,changed:after.changed}};
}
