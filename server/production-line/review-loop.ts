import {z} from 'zod';
import {RuleError,issueWords,nodeFor,versionFor,validateNote,statusFor,setAside,type Line,type Version,type Note,type Decision,type Availability} from '../../lib/production-line/model';
import {approvedDraftVersionOf} from '../../lib/production-line/gate';
import {unsafeText} from '../../lib/production-line/evidence';
import {MARKS_BLOCK_BY_DEFAULT,APPROVAL_MAY_CLOSE_NOTES,MAX_MARKS,MAX_CLOSED_NOTES} from './loop-switches';
import {besideOf,optionSetAt,type Beside} from './rules-store';

// What the owner's one decision may carry with it, and how he takes an approval back. Every action here is his own:
// the route accepts each only from the signed-in production line page.
export {MARKS_BLOCK_BY_DEFAULT,APPROVAL_MAY_CLOSE_NOTES,MAX_MARKS,MAX_CLOSED_NOTES};
const MAX_NOTES=2000;
// Actions that are the owner's alone and need the page's own Origin, with the words used when one arrives from anywhere else. The relay's two reports of
// delivery are held to the same Origin: they come from the relay window in his signed-in browser and from nowhere else.
export const pageActions:Readonly<Record<string,string>>={relay_voice_authorization:'Relay firsthand owner Voice authorization',relay_voice_batch:'Carry a Voice batch request',authorize_voice_batch:'Record firsthand owner authorization for an exact Voice batch',authorize_voice_retry:'Record firsthand authorization for one Voice retry',review:'Record a review decision',note:'Add a note',resolve_note:'Resolve a note',reopen_note:'Reopen a note',configure:'Save the owner and shot list',withdraw_approval:'Take back an approval',withdraw_candidate:'Withdraw a version',record_account_reading:'Record an account reading',relay_account_reading:'Record an account reading',relay_carried:'Report what the relay carried',relay_seen:'Report what a session read',place_existing:'Place a stored file',set_hold:'Set a hold',lift_hold:'Lift a hold',set_allocation:'Set a spending cap',end_allocation:'End a spending cap',relay_reopen:'Relay a reopen',undo_reopen:'Undo a reopen',relay_plan:'Relay a shot-list change',undo_plan:'Undo a shot-list change',tap_plan:'Change the shot list',move_to_frames:'Move this commercial to Frames',keep_approvals:'Keep approvals across a new voice',accept_upscaled_finals:'Approve upscaled finals under the waiver',
  // Release 20. The standing rules, a decision on a shot card, a lesson and an answer to a session's question are the owner's own acts. A card and a question the
  // relay carries in are held to the same Origin, as its two reports of delivery are: they come from the relay window in his signed-in browser and from nowhere else.
  set_rules:'Save the standing rules',decide_card:'Decide on a shot card',add_lesson:'Keep a lesson',revise_lesson:'Change a lesson',retire_lesson:'Retire a lesson',relay_card:'Carry a shot card',relay_ask:'Carry a question',answer_ask:'Answer a question',dismiss_ask:'Dismiss a question'};
export const pageAction=(action:string):string|null=>Object.prototype.hasOwnProperty.call(pageActions,action)?pageActions[action]:null;
// Actions that belong to the real workspace of a commercial. The validation workspace refuses each of them in these words.
const HOLDS='Holds are set and lifted in the real workspace only',CAPS='Spending caps are set and ended in the real workspace only',DELIVERY='Delivery is reported from the real workspace only';
const REOPEN="A step is reopened on the owner's word, and that is undone, in the real workspace only";
const PLAN="The shot list is changed on the owner's word, and that is undone, in the real workspace only";
const RELAYED='A superseded file is recorded, and an approval restored on his word, in the real workspace only';
const CARDS='Shot cards are carried and decided in the real workspace only',LESSONS='Lessons are kept in the real workspace only',ASKS='Questions are carried and answered in the real workspace only';
export const realActions:Readonly<Record<string,string>>={relay_voice_authorization:'Voice authorizations require the real workspace',relay_voice_batch:'Voice batches require the real workspace',authorize_voice_batch:'Voice batches require the real workspace',authorize_voice_retry:'Voice batches require the real workspace',place_existing:'Stored files are placed from the real workspace only',set_hold:HOLDS,lift_hold:HOLDS,set_allocation:CAPS,end_allocation:CAPS,relay_carried:DELIVERY,relay_seen:DELIVERY,relay_reopen:REOPEN,undo_reopen:REOPEN,relay_plan:PLAN,undo_plan:PLAN,tap_plan:PLAN,relay_supersede:RELAYED,relay_restore:RELAYED,move_to_frames:'A commercial is moved to Frames in the real workspace only',keep_approvals:'Approvals are kept in the real workspace only',accept_upscaled_finals:'Upscaled finals are approved in the real workspace only',
  set_rules:'Standing rules are saved in the real workspace only',relay_card:CARDS,decide_card:CARDS,add_lesson:LESSONS,revise_lesson:LESSONS,retire_lesson:LESSONS,relay_ask:ASKS,relay_bind:'A final is bound by the relay in the real workspace only',answer_ask:ASKS,dismiss_ask:ASKS};
export const realAction=(action:string):string|null=>Object.prototype.hasOwnProperty.call(realActions,action)?realActions[action]:null;

const MARK_KEYS=['text','blocking','x','y','start_ms','end_ms'];
// The marks of one request for changes, as notes on that exact version. A mark on an image carries its pin and a mark on
// audio or video its time; a script has neither, so a mark on one is words alone. One mark that cannot be saved refuses
// the whole request, so the owner never ends up with a decision and half of his marks.
export function marksFor(raw:unknown,line:Line,version:Version,decisionId:string,actor:string,now:string):Note[] {
  if(!Array.isArray(raw)||raw.length>MAX_MARKS) throw new RuleError(400,'Add at most '+MAX_MARKS+' marks to one request for changes');
  if(line.notes.length+raw.length>MAX_NOTES) throw new RuleError(422,'Export the review history before adding more notes');
  const image=version.mime.startsWith('image/'),timed=/^(video|audio)\//.test(version.mime);
  return raw.map((value:unknown,index):Note=>{
    const where='Mark '+(index+1),bad=(why:string)=>new RuleError(400,where+': '+why);
    if(!value||typeof value!=='object'||Array.isArray(value)) throw bad('give its words and its place');
    const mark=value as Record<string,unknown>,given=(key:string)=>mark[key]!==undefined&&mark[key]!==null;
    if(Object.keys(mark).some(key=>!MARK_KEYS.includes(key))) throw bad('a field is not part of a mark');
    if(typeof mark.text!=='string'||!mark.text.trim()||mark.text.length>2000) throw bad('write 1 to 2000 characters');
    if(mark.blocking!==undefined&&typeof mark.blocking!=='boolean') throw bad('must-fix is either on or off');
    if(['x','y','start_ms','end_ms'].some(key=>given(key)&&typeof mark[key]!=='number')) throw bad('a place is given as numbers');
    if(image&&!(given('x')&&given('y'))) throw bad('tap the place on the image it is about');
    if(timed&&!given('start_ms')) throw bad('give the time in the file it is about');
    let place:ReturnType<typeof validateNote>;try {place=validateNote(version,mark);} catch(error) {throw error instanceof RuleError?bad(error.message):error;}
    return {id:crypto.randomUUID(),node_id:version.node_id,version_id:version.id,text:mark.text.trim(),blocking:mark.blocking===undefined?MARKS_BLOCK_BY_DEFAULT:mark.blocking,...place,created_by:actor,created_at:now,resolved_at:null,resolved_by:null,resolution:null,decision_id:decisionId};
  });
}
// The words a note carries when an approval closed it. Taking that approval back finds the note again by them.
const closedBy=(version:Version)=>'Closed when v'+version.number+' was approved';
// The earlier notes an approval closes, resolved before the approval is checked so that a refused approval saves neither.
// Only open notes of this same step from earlier versions can be named. A note on the version being approved is resolved by hand.
export function closeNotes(raw:unknown,line:Line,version:Version,actor:string,now:string):string[] {
  if(!APPROVAL_MAY_CLOSE_NOTES) throw new RuleError(422,'Notes are resolved one by one. An approval does not close them.');
  if(!Array.isArray(raw)||raw.length>MAX_CLOSED_NOTES||raw.some(id=>typeof id!=='string'||!id||id.length>120)) throw new RuleError(400,'Name at most '+MAX_CLOSED_NOTES+' earlier notes to close');
  const ids=[...new Set(raw as string[])];
  for(const id of ids) {
    const note=line.notes.find(note=>note.id===id);if(!note) throw new RuleError(404,'Note not found in this project');
    if(note.node_id!==version.node_id) throw new RuleError(422,'A note from another step cannot be closed by this approval');
    if(note.version_id===version.id) throw new RuleError(422,'A note on the version being approved is resolved by hand before it is approved');
    if(note.resolved_at) throw new RuleError(422,'That note is already resolved');
    note.resolved_at=now;note.resolved_by=actor;note.resolution=closedBy(version);
  }
  return ids;
}

const reason=z.string().trim().min(1).max(500).refine(s=>!unsafeText(s,500),'Use a plain reason without URLs, local paths or access credentials');
const takeBack=z.object({project_id:z.string(),mode:z.enum(['pilot','validation']),event_id:z.string(),expected_revision:z.number().int().nonnegative(),action:z.literal('withdraw_approval'),version_id:z.string().min(1).max(120),reason:reason.optional()}).strict();
// The owner takes back what he approved on the current version of a step. One decision is added that names the criteria
// approved so far, so each reads undecided and the step is back in review, and the earlier notes those approvals closed are
// open again. Nothing is deleted: the approvals stay in the history beneath it. The full cut is left out: its approval is
// bound to an export, an assembly and a private release, and is undone by requesting changes on it.
// One version that is no longer current can still be taken back: the approved 480p draft of a clip beneath a 1080p final he has
// not approved. Until he approves that final, the draft's approval is what keeps another final open, so it stays his to withdraw.
export function prepareWithdrawApproval(raw:Record<string,unknown>,line:Line,available:Availability,eventId:string,actor:string,now:string) {
  const parsed=takeBack.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,version=versionFor(line,b.version_id),node=nodeFor(line,version.node_id);
  if(line.current[node.id]!==version.id&&approvedDraftVersionOf(line,node,statusFor(line,node.id,available).state)?.version_id!==version.id) throw new RuleError(409,'This version has been replaced. Open the latest version');
  if(node.role==='final') throw new RuleError(422,'The approval of a full cut is bound to its export and assembly. To undo it, request changes on the full cut.');
  const latest=new Map<string,Decision>();for(const d of line.decisions)if(d.version_id===version.id&&d.hash===version.hash&&!setAside(d))for(const scope of d.scopes)latest.set(scope,d);
  const scopes=node.scopes.filter(scope=>latest.get(scope)?.decision==='approved');
  if(!scopes.length) throw new RuleError(422,'Nothing on this version is approved, so there is nothing to take back.');
  const decision:Decision={id:eventId,version_id:version.id,hash:version.hash,decision:'withdrawn',scopes,note:b.reason??'',actor,created_at:now,watched_entire:false,heard_audio:false,input_versions:{...version.input_versions}};
  // The earlier notes an approval of this version closed are open again, so the hold he placed returns with the take-back. A take-back leaves no criterion
  // approved on this version, so every approval of it is matched, by the time it was saved. A note he has since resolved in his own words stays resolved.
  const stamps=new Set(line.decisions.filter(d=>d.version_id===version.id&&d.hash===version.hash&&d.decision==='approved'&&!setAside(d)).map(d=>d.created_at)),reopened:string[]=[];
  for(const note of line.notes) if(note.node_id===node.id&&note.resolved_at&&stamps.has(note.resolved_at)&&note.resolution===closedBy(version)) {note.resolved_at=null;note.resolved_by=null;note.resolution=null;reopened.push(note.id);}
  line.decisions.push(decision);
  return {details:{decision,...(reopened.length?{reopened_note_ids:reopened}:{})},result:{decision_id:decision.id,withdrawn_scopes:scopes,...(reopened.length?{reopened_note_ids:reopened}:{})}};
}

// A version beside its step, a take the likeness gate held back or an option that is not the lead, is one nobody is deciding. A note or a pin is taken on the
// current version only, so a must-fix note can never sit where no decision will ever answer it.
export function refuseNoteBeside(line:Line,version:Version) {
  if(besideOf(line,version.id)) throw new RuleError(409,'This version stands beside its step and is not the one being decided. Add the note to the current version, or put this one up for review first.');
}
// The owner picks one of the options that stand beside the version now at a step, in the same save as his decision on it. The option becomes the current
// version and the one it replaces stands beside the step as an option in its turn, so taking the decision back leaves the whole set open again. It is refused
// unless the version named is an option of the set the current version belongs to, and at a step that reads approved, where he takes the approval back first.
// Every check a decision passes still runs after this, on the version he picked, and nothing is saved unless all of them pass.
export function pickOption(line:Line,version:Version,available:Availability):{set:string;replaced_version_id:string} {
  const node=nodeFor(line,version.node_id),at=optionSetAt(line,node.id);
  if(!at||!at.lead||!at.alternates.includes(version.id)) throw new RuleError(409,'That version is not one of the options beside the version now at this step, so it cannot be chosen. Open the current version.');
  if(statusFor(line,node.id,available).state==='approved') throw new RuleError(409,'This step is approved. Take the approval back before choosing another option.');
  const records=line.candidates as Record<string,{beside?:Beside}>|undefined,picked=records?.[version.id],former=records?.[at.lead];
  if(!picked||!former) throw new RuleError(409,'The record beside that option could not be read, so it cannot be chosen.');
  delete picked.beside;former.beside='alternate';line.current[node.id]=version.id;
  return {set:at.set,replaced_version_id:at.lead};
}
