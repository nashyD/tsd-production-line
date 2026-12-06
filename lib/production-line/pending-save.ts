// This is a recovery pointer, never the authoritative request or an approval.
// Do not persist feedback, playback declarations, media, or credentials here.
// Keep this module import-free: its suite loads it from a data: URL.
export type PendingSave={schema:1;project_id:string;event_id:string;action:string;expected_revision:number;started_at:string};
export type SaveRequest=Record<string,unknown>&{project_id:string;event_id:string;action:string;expected_revision:number};
const UNREADABLE='The saved recovery marker is unreadable. Keep this tab open and ask the producer to reconcile its last save.';
// One namespace per signed-in viewer and commercial. Both segments are URI-encoded,
// so neither can forge a ':' delimiter. The original pilot's key is byte-identical
// to the one earlier builds wrote, so its unresolved markers are still found.
export function pendingKey(viewerId:string,projectId:string) {return 'tsdpl-pending-v1:'+encodeURIComponent(viewerId)+':'+encodeURIComponent(projectId);}
type RecoveryStorage=Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>;
const requestKey=(base:string,eventId:string)=>base+':request:'+encodeURIComponent(eventId);
export function readPointers(storage:RecoveryStorage,base:string,projectId:string):PendingSave[] {
  const keys=new Set([base]);
  for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key?.startsWith(base+':request:'))keys.add(key);}
  const pointers=new Map<string,PendingSave>();
  // A readable marker for another commercial is not this workspace's to check or
  // cancel. It is left in place and skipped, so it can never block these saves.
  for(const key of keys){const pointer=readPointer(storage.getItem(key));if(pointer&&pointer.project_id===projectId)pointers.set(pointer.event_id,pointer);}
  return [...pointers.values()].sort((a,b)=>a.started_at.localeCompare(b.started_at)||a.event_id.localeCompare(b.event_id));
}
export function writePointer(storage:RecoveryStorage,base:string,pointer:PendingSave,projectId:string) {
  // A marker filed under another commercial would be skipped on read and lost.
  if(pointer.project_id!==projectId) throw new Error('This save belongs to another commercial. Reload before continuing.');
  // Distinct event keys survive simultaneous tabs without last-writer overwrite.
  storage.setItem(requestKey(base,pointer.event_id),JSON.stringify(pointer));
}
export function removePointer(storage:RecoveryStorage,base:string,eventId:string) {
  storage.removeItem(requestKey(base,eventId));
  // Read an earlier single-marker format without removing another request.
  if(readPointer(storage.getItem(base))?.event_id===eventId)storage.removeItem(base);
}
export function pointerFor(request:SaveRequest,startedAt:string):PendingSave {
  return {schema:1,project_id:request.project_id,event_id:request.event_id,action:request.action,expected_revision:request.expected_revision,started_at:startedAt};
}
export function readPointer(raw:string|null):PendingSave|null {
  if(raw===null) return null;
  const value:unknown=JSON.parse(raw);
  if(!value||typeof value!=='object') throw new Error(UNREADABLE);
  const pointer=value as Partial<PendingSave>;
  if(pointer.schema!==1||typeof pointer.project_id!=='string'||!pointer.project_id||pointer.project_id.length>120||typeof pointer.event_id!=='string'||pointer.event_id.length>160||!pointer.event_id||typeof pointer.action!=='string'||typeof pointer.expected_revision!=='number'||!Number.isInteger(pointer.expected_revision)||pointer.expected_revision<0||typeof pointer.started_at!=='string'||!Number.isFinite(Date.parse(pointer.started_at))) throw new Error(UNREADABLE);
  return pointer as PendingSave;
}
// The server checks the saved revision before it writes anything, so a request answered with one of these two sentences was not saved.
// Any other 409 says something else (a replaced version, a reused request ID, a closed commercial) and keeps its marker.
export const REVISION_CONFLICTS:readonly string[]=['This workspace changed since it loaded. Refresh and review the latest version before saving.','The project changed. Refresh before saving this decision.'];
// The server also names the case in a code beside the sentence, so a later page can stop reading words.
export const REVISION_CONFLICT='revision_conflict';
export function revisionConflict(status:number,error:unknown):boolean {return status===409&&typeof error==='string'&&REVISION_CONFLICTS.includes(error.trim());}
// A refusal that was received is not a lost reply. With one of these statuses and its own sentence the server has read the request and turned it down.
// 401 is left out (the page can ask nothing more without a sign-in), and so is every fault and every missing answer: none of them says what happened.
export const REFUSED_STATUSES:readonly number[]=[400,403,404,409,413,415,422,423];
const isRecord=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
// One 503 is a refusal as well. A database that has not received the readings table answers a typed balance with this sentence: the request was read, and nothing
// was saved or can be yet. It settles like any other refusal, by one read of the request's receipt, so he is told beside the form and is never left with a marker
// that only a cancellation clears. The sentence is NOT_READY in server/production-line/account-store.ts. Every other 503 is a fault and says nothing of the request.
// A lesson, the words of a shot card and a session's question each have a table of their own as well, and a Site that has not received one says so the same way:
// the request was read and nothing was saved. Each sentence is NOT_READY in its store: lesson-store.ts, card-store.ts and ask-store.ts.
export const NOT_SET_UP:readonly string[]=['This release has not finished setting up account storage, so no reading can be saved yet. Nothing was saved.',
  'This release has not finished setting up storage for lessons, so none can be kept yet. Nothing was saved.',
  'This release has not finished setting up storage for shot cards, so none can be taken yet. Nothing was saved, and the card is tried again.',
  'This release has not finished setting up storage for questions, so none can be taken yet. Nothing was saved.'];
export function notSetUp(status:number,error:unknown):boolean {return status===503&&typeof error==='string'&&NOT_SET_UP.includes(error.trim());}
// The server's sentence from a well-formed refusal, or null. A revision conflict has its own path, and a reply that says the request was saved or cancelled is no refusal.
export function refusal(status:number,body:unknown):string|null {
  if(!isRecord(body)||!(REFUSED_STATUSES.includes(status)||notSetUp(status,body.error))||typeof body.error!=='string'||body.committed===true||body.cancelled===true||isRecord(body.receipt)) return null;
  const said=body.error.trim();
  return !said||revisionConflict(status,said)||(status===409&&body.code===REVISION_CONFLICT)?null:said.slice(0,600);
}
// The one rule by which the page clears a marker by itself. A revision conflict or a worded refusal is followed by one read of that request's receipt, and only the
// answer "not recorded" for this exact request settles it. In every other case (no refusal, no answer to the read, a read that says saved, cancelled or anything else)
// this returns null and the marker stays. Nothing here cancels: a cancellation writes to the commercial, so it is only ever the owner's own tap.
export async function unsavedReply(status:number,body:unknown,eventId:string,readReceipt:()=>Promise<unknown>):Promise<{conflict:boolean;sentence:string}|null> {
  const error=isRecord(body)&&typeof body.error==='string'?body.error.trim():'',conflict=revisionConflict(status,error)||(status===409&&!!error&&isRecord(body)&&body.code===REVISION_CONFLICT),sentence=conflict?error:refusal(status,body);
  if(!sentence) return null;
  let receipt:unknown;try {receipt=await readReceipt();} catch {return null;}
  return isRecord(receipt)&&receipt.status==='not_recorded'&&receipt.event_id===eventId?{conflict,sentence}:null;
}
// Whether a 2xx reply is the saved result of this request. A typed balance is answered with the reading and no snapshot, and is saved when the reply names the
// request. Every other action is answered with the snapshot of this viewer, this workspace and this commercial.
// A lesson and an answer to a session's question are kept the same way, each in a table of its own and never in the commercial's record. Such a reply is the saved
// row: a lesson by its id and number, an ask by its id. One that carries the snapshot all the same is read as any other action's.
export const OWN_RECORD_ACTIONS:readonly string[]=['record_account_reading','add_lesson','revise_lesson','retire_lesson','answer_ask','dismiss_ask'];
export const ownRecord=(action:unknown):boolean=>typeof action==='string'&&OWN_RECORD_ACTIONS.includes(action);
export function savedReply(request:{action:string;event_id:string;project_id:string;lesson_id?:unknown;ask_id?:unknown},reply:unknown,viewerId:string,mode:string):'saved'|'unconfirmed'|'other_account'|'other_commercial' {
  const out=isRecord(reply)?reply:{},snapshot=out.viewer_id===viewerId&&out.mode===mode&&isRecord(out.line)&&out.line.project_id===request.project_id;
  if(request.action==='record_account_reading') return out.reading_id===request.event_id?'saved':'unconfirmed';
  if(request.action==='add_lesson') return (typeof out.lesson_id==='string'&&!!out.lesson_id&&typeof out.n==='number')||snapshot?'saved':'unconfirmed';
  if(request.action==='revise_lesson'||request.action==='retire_lesson') return (typeof request.lesson_id==='string'&&out.lesson_id===request.lesson_id)||snapshot?'saved':'unconfirmed';
  if(request.action==='answer_ask'||request.action==='dismiss_ask') return (typeof request.ask_id==='string'&&(out.ask_id===request.ask_id||(isRecord(out.ask)&&out.ask.ask_id===request.ask_id)))||snapshot?'saved':'unconfirmed';
  if(out.viewer_id!==viewerId||out.mode!==mode) return 'other_account';
  return isRecord(out.line)&&out.line.project_id===request.project_id?'saved':'other_commercial';
}
// A refused request, kept so the page can say so beside the control that sent it: the action, the one thing it was about, and the server's sentence.
export type Refused={action:string;about:string;text:string};
const ABOUT=['hold_id','allocation_id','lesson_id','ask_id','card_id','note_id','decision_id','card_decision_id','skip_id','release_id','change_id','version_id','source_id','account_id','node_id','request_id'];
export function refusedFrom(request:Record<string,unknown>,text:string):Refused {
  const from=isRecord(request.from)?request.from:{},named=ABOUT.map(key=>request[key]??from[key]).find(value=>typeof value==='string'&&!!value);
  return {action:typeof request.action==='string'?request.action:'',about:typeof named==='string'?named:'',text};
}
// The sentence to show at one control: its action was the one refused and, where the control names a thing, the refusal was about that thing.
export function refusedAt(refused:Refused|null|undefined,action:string|readonly string[],about?:string):string {
  return refused&&(typeof action==='string'?action===refused.action:action.includes(refused.action))&&(about===undefined||about===refused.about)?refused.text:'';
}
// A review that lost to a revision conflict is sent again once, under a new request ID, only when the page has re-read the commercial and
// nothing the decision rests on has moved: the same exact version is still current, the step reads the same state and gives the same reasons,
// every note the approval names is still open, and that version carries exactly the decisions it carried when he tapped. A decision of his own
// from another device is a move, whatever else matches. Anything else stops, and the owner looks again before deciding.
export type ReviewSent={version_id:string;hash:string;state:string;reasons:string[];closes_note_ids:string[];decisions:string[]};
export type ReviewNow={current_version_id:string|null|undefined;hash:string|null|undefined;state:string;reasons:string[];open_note_ids:string[];decisions:string[]};
const sameList=(a:unknown,b:unknown)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((item,i)=>item===b[i]);
export function resendAllowed(sent:ReviewSent,now:ReviewNow):boolean {
  return !!sent.version_id&&now.current_version_id===sent.version_id&&now.hash===sent.hash&&typeof sent.state==='string'&&!!sent.state&&now.state===sent.state&&sameList(sent.reasons,now.reasons)&&sameList(sent.decisions,now.decisions)&&sent.closes_note_ids.every(id=>now.open_note_ids.includes(id));
}
// WHERE A SAVED DECISION HAS GOT TO. A decision is saved on the Site at once. It reaches a session only when the relay window writes a gate at or past the
// revision it was saved at into that session's folder, and it has been read once the session's own tool has printed it. The snapshot of the real workspace says
// both in its delivery block: {carried_revision, carried_at, seen: {[decision id]: time}}. Everything here is read from that block and from what the Site last
// heard of the relay. Nothing below claims a delivery the Site has not been told of, and nothing is called undelivered unless that is shown: by a relay that
// reports and stopped short of the decision, or by a relay that has not asked since the decision was saved. A file he placed himself has no session waiting on it.
export type DeliveryBlock={carried_revision:number|null;carried_at:number|null;seen:ReadonlyMap<string,number>};
const whole=(value:unknown):number|null=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
const moment=(value:unknown):number|null=>{const at=typeof value==='string'?Date.parse(value):NaN;return Number.isFinite(at)?at:null;};
const own=(from:unknown,key:string):unknown=>isRecord(from)&&Object.prototype.hasOwnProperty.call(from,key)?from[key]:undefined;
// Null when the snapshot carries no such block, which is a Site that does not record delivery yet. That is kept apart from a block with nothing carried.
export function readDelivery(raw:unknown):DeliveryBlock|null {
  if(!isRecord(raw)) return null;
  const seen=new Map<string,number>();
  if(isRecord(raw.seen)) for(const [id,at] of Object.entries(raw.seen).slice(0,500)) {const when=moment(at);if(when!==null) seen.set(id,when);}
  return {carried_revision:whole(raw.carried_revision),carried_at:moment(raw.carried_at),seen};
}
// The revision a decision was saved at: the record's own when the Site keeps one, and otherwise counted back from the line's revision. Every save is one row of
// the history and one step of the revision, so the rows saved after the decision are the steps since. A row stamped in the same instant is not counted as after
// it, and neither is a row newer than the line in hand, so the answer is never lower than the truth. Null when it cannot be told.
export function savedRevision(decision:{id:string;revision?:unknown},line:{revision?:unknown;updated_at?:unknown},audit:unknown):number|null {
  const kept=whole(decision.revision);if(kept) return kept;
  const rows=(Array.isArray(audit)?audit:[]).filter((row):row is {id:string;created_at:string}=>isRecord(row)&&typeof row.id==='string'&&typeof row.created_at==='string'),mine=rows.find(row=>row.id===decision.id),now=whole(line.revision);
  if(!mine||now===null) return null;
  const until=typeof line.updated_at==='string'?line.updated_at:'',saved=now-rows.filter(row=>row.created_at>mine.created_at&&(!until||row.created_at<=until)).length;
  return saved>0?saved:null;
}
// How far one decision has got. session: its version was placed for a session. carried_at is given only when the gate that carried it is the last one the relay
// reported; a later gate carried it too, and when that one was written says nothing of when this decision arrived. unsure: the block does not show that this
// decision was left behind. It shows that only when a relay has reported a gate and the newest it reported is older than the decision. With no block, with no
// gate ever reported or with a decision whose own revision is not known, it does not: a relay window from before this release carries gates and reports none,
// and so does one on a database that has no table for its reports.
// The carried time is the relay's, stamped on the Mac's clock. The gate it speaks of holds the decision, so it cannot have been read before the decision was
// saved: where the decision's own time is known (created_at on the record, at on the page's list) the time given is never before it, whatever the Mac's clock said.
export type Progress={session:boolean;carried:boolean;carried_at:number|null;seen_at:number|null;unsure:boolean};
export function progressOf(decision:{id:string;revision?:unknown;at?:unknown;created_at?:unknown},line:{revision?:unknown;updated_at?:unknown},session:boolean,block:DeliveryBlock|null,audit:unknown):Progress {
  const revision=savedRevision(decision,line,audit),top=block?block.carried_revision:null,all=whole(line.revision),seen_at=block?.seen.get(decision.id)??null;
  const exact=top!==null&&revision!==null&&top>=revision,carried=exact||(top!==null&&all!==null&&top>=all)||seen_at!==null;
  const read=exact&&top===revision&&block?block.carried_at:null,saved=moment(decision.created_at)??moment(decision.at);
  return {session,carried,carried_at:read!==null&&saved!==null?Math.max(read,saved):read,seen_at,unsure:!carried&&(top===null||revision===null)};
}
// Whether the relay window of a commercial is quiet. A note its window wrote in this browser in the last half minute is exact, whatever it says. Otherwise the
// Site's word stands. The Site notes a relay that is asking at most once in every pace (BEAT_MS in server/production-line/relay-beat.ts), so a live relay's
// last word is at most one pace and one turn old. A Site that records delivery keeps a pace of RELAY_NOTE_MS, and there a relay not seen for RELAY_QUIET_MS is
// closed. A Site from before that kept RELAY_NOTE_OLD_MS, and its word is given two of its own notes before the relay is called closed. The caller hands in
// the pace of the Site it reads, and with none the older and slower one is taken. Where the relay window of this browser was the last thing heard anywhere,
// its own note is the measure: a minute with nothing written, or a note that says it stopped.
export const RELAY_QUIET_MS=60000,RELAY_NOTE_MS=20000,RELAY_NOTE_OLD_MS=60000,RELAY_TURN_MS=5000,RELAY_NOTE_FRESH_MS=30000;
// The pace of the Site a snapshot came from: one that carries a delivery block is this release's.
export const relayPace=(block:unknown):number=>block?RELAY_NOTE_MS:RELAY_NOTE_OLD_MS;
const heardAt=(relay:unknown):number|null=>{const seen=moment(own(relay,'last_seen')),placed=moment(own(relay,'last_carried'));return seen===null?placed:placed===null?seen:Math.max(seen,placed);};
export function relayQuiet(relay:unknown,serverTime:unknown,note:{at:number;moving:boolean}|null|undefined,noteNow:number,pace:number=RELAY_NOTE_OLD_MS):boolean {
  if(note&&noteNow-note.at<=RELAY_NOTE_FRESH_MS) return !note.moving;
  // A snapshot that says nothing of a relay, as the page's first paint may, is no ground for calling it closed.
  if(relay===undefined) return note?!note.moving||noteNow-note.at>RELAY_QUIET_MS:false;
  const here=note?!note.moving||noteNow-note.at>RELAY_QUIET_MS:null,heard=heardAt(relay),now=moment(serverTime);
  if(heard===null||now===null) return here??true;
  // The two are on two clocks. A note that says its relay stopped is taken at its word. One that has only gone silent counts once the Site's own word is a
  // minute old and older than a live relay's could be, so a browser whose clock runs ahead never calls a relay closed that the Site has just heard.
  if(note&&note.at>heard) return !note.moving||(!!here&&now-heard>Math.max(RELAY_QUIET_MS,pace+RELAY_TURN_MS));
  return now-heard>Math.max(RELAY_QUIET_MS,2*(pace+RELAY_TURN_MS));
}
// Whether no relay has asked the Site since a decision was saved. The Site's last word of a live relay is at most one pace and one turn behind it, so a relay
// last heard longer than that before the decision has not read a gate since, and the decision is in no session's folder. Null from the Site is its own word that
// it has heard from no relay for the commercial. A snapshot that says nothing of a relay, a word that cannot be read and a decision with no time show nothing.
export function relaySilentSince(relay:unknown,decidedAt:unknown,pace:number=RELAY_NOTE_OLD_MS):boolean {
  const at=typeof decidedAt==='number'&&Number.isFinite(decidedAt)?decidedAt:moment(decidedAt);if(relay===undefined||at===null) return false;
  if(relay===null) return true;
  const heard=heardAt(relay);return heard!==null&&at-heard>pace+RELAY_TURN_MS;
}
// The one line. "Saved here", then "In the session's folder", then "Read by the session", each with how long ago where that is known. With neither of the
// last two and the relay window quiet it says the decision is not delivered, which is the one state that asks something of him: to open the relay window.
// That is said only where it is shown: the block shows the decision was left behind, or silent says no relay has asked since it was saved.
// unread: a session's file whose decision is in the folder and was not read, with the relay window quiet. The gate in that folder goes stale within minutes
// of the relay stopping and the session's tool then prints nothing from it, so the line says all three things and the step's own bar offers the relay window.
// It is quiet and is no caution: the page looks for the closed state alone when it raises one, so approvals of finished work that no tool printed raise nothing.
export type Delivery={state:'saved'|'carried'|'seen'|'closed'|'unread';text:string};
// ASSUMED, one switch. A file he placed himself is never called undelivered, since no session waits on it. Once the Site has been told that a session's folder
// holds his decision on it, or that a session read it, the line says so. With the switch off such a file says only "Saved here", whatever the block shows.
export const OWN_FILES_FOLLOWED=true;
const ago=(from:number,now:number):string=>{if(!Number.isFinite(now)) return '';const s=Math.max(0,Math.round((now-from)/1000));return ' · '+(s<2?'just now':(s<90?s+' s':s<5400?Math.round(s/60)+' min':s<172800?Math.round(s/3600)+' h':Math.round(s/86400)+' d')+' ago');};
export function deliveryLine(progress:Progress,quiet:boolean,now:number,silent:boolean=false):Delivery {
  if(!progress.session&&!(OWN_FILES_FOLLOWED&&(progress.carried||progress.seen_at!==null))) return {state:'saved',text:'Saved here'};
  if(progress.seen_at!==null) return {state:'seen',text:'Read by the session'+ago(progress.seen_at,now)};
  if(progress.carried&&progress.session&&quiet) return {state:'unread',text:'In the session’s folder · not read yet · the relay window is closed'};
  if(progress.carried) return {state:'carried',text:'In the session’s folder'+(progress.carried_at===null?'':ago(progress.carried_at,now))};
  return quiet&&(!progress.unsure||silent)?{state:'closed',text:'Not delivered yet: the relay window is closed'}:{state:'saved',text:'Saved here'};
}
// The newest decision of a commercial, when it stands on the current version of its step. A take-back puts the step back in front of him, a decision on a
// version that was replaced has been answered, and a version its session withdrew is no longer decided on: none of the three is anything to report.
export type NewestDecision={id:string;revision:unknown;step_id:string;decision:'approved'|'changes_requested';at:string;session:boolean};
// The review page also follows an approval he took back on a session's file: taking back is how he stops a purchase, and until now nothing said whether it had
// left the Site. It is followed only where it is the last word on a session's current version. On a file of his own no session waits on it.
export type FollowedDecision=Omit<NewestDecision,'decision'>&{decision:'approved'|'changes_requested'|'withdrawn'};
const followed=(line:unknown,last:unknown,takenBack:boolean):FollowedDecision|null=>{
  if(!isRecord(last)||typeof last.id!=='string'||typeof last.version_id!=='string'||(last.decision!=='approved'&&last.decision!=='changes_requested'&&!(takenBack&&last.decision==='withdrawn'))||typeof last.created_at!=='string') return null;
  // A decision a session relayed from his words is that session's own doing, so there is nothing of his to deliver to it and the line is never said for it.
  if(last.relayed) return null;
  const versions=own(line,'versions'),version=(Array.isArray(versions)?versions:[]).find(v=>isRecord(v)&&v.id===last.version_id),step=isRecord(version)&&typeof version.node_id==='string'?version.node_id:'';
  if(!step||own(own(line,'current'),step)!==last.version_id) return null;
  const record=own(own(line,'candidates'),last.version_id);if(isRecord(record)&&typeof record.withdrawn_at==='string'&&record.withdrawn_at) return null;
  const session=isRecord(record)&&record.via==='relay';if(last.decision==='withdrawn'&&!session) return null;
  return {id:last.id,revision:last.revision,step_id:step,decision:last.decision,at:last.created_at,session};
};
const standing=(line:unknown,last:unknown):NewestDecision|null=>{const one=followed(line,last,false);return one&&one.decision!=='withdrawn'?{...one,decision:one.decision}:null;};
// A relayed decision he undid is passed over, as the rule that works out a step's state passes over it: the decision before it is the last word again.
// So is a relayed decision that is anything other than a request for changes. This module imports nothing, so the test of lib/production-line/model.ts
// (setAside) is spelled out here.
const setAside=(d:unknown):boolean=>isRecord(d)&&!!d.relayed&&(d.decision!=='changes_requested'||(typeof d.undone_at==='string'&&d.undone_at.length>0));
const live=(line:unknown):unknown[]=>{const decisions=own(line,'decisions');return Array.isArray(decisions)?decisions.filter(d=>!setAside(d)):[];};
const lastOnEach=<T>(line:unknown,limit:number,read:(last:unknown)=>T|null):T[]=>{
  const decisions=live(line),out:T[]=[],met=new Set<string>();
  for(let i=decisions.length-1;i>=0&&out.length<limit;i--) {
    const last:unknown=decisions[i],version=isRecord(last)&&typeof last.version_id==='string'?last.version_id:'';if(!version||met.has(version)) continue;
    met.add(version);const one=read(last);if(one) out.push(one);
  }
  return out;
};
export function newestDecision(line:unknown):NewestDecision|null {return standing(line,live(line).at(-1)??null);}
// Every decision that stands, newest first: the last decision on each version, when that version is current at its step and not withdrawn and the decision is an
// approval or a request for changes. The home page's read is built from these two, and neither ever answers with a take-back.
export function standingDecisions(line:unknown,limit:number=40):NewestDecision[] {return lastOnEach(line,limit,last=>standing(line,last));}
// The same two for the review page alone, which follows a take-back as well. It looks through the list for a decision on a session's file that is not
// delivered, however many were made after it.
export function newestFollowed(line:unknown):FollowedDecision|null {return followed(line,live(line).at(-1)??null,true);}
export function followedDecisions(line:unknown,limit:number=40):FollowedDecision[] {return lastOnEach(line,limit,last=>followed(line,last,true));}
// Shot S2a for a decision the review page follows. A take-back is said first, in two words, and the rest is the line any decision has: it is saved, in the
// folder, read, or not delivered. The caution after a take-back is about what he can see. What stops a purchase in that time is the rule a session's check
// applies: an approval counts only once the relay has confirmed the gate thirty seconds or more after it, and a gate that holds the take-back shows no approval.
export const followedLine=(decision:{decision:string},said:Delivery):Delivery=>decision.decision==='withdrawn'?{state:said.state,text:'Taken back · '+said.text}:said;
// HIS UNDO OF A REOPEN. Undoing is how he stops a retake he did not ask for, so the line beside the file has to speak of the undo. Once he has undone a
// reopen the last word that stands on the version is his older decision again, and that one was carried and read long ago: said of it, "Read by the session"
// would suggest the session knows the step is approved again while its folder may still hold the gate that shows it sent back.
// undoneLast: the relayed decision he undid, when it is the newest record on that version, set-aside ones included. Null once he has decided on it since.
export function undoneLast(line:unknown,versionId:string):{id:string;at:string}|null {
  const decisions=own(line,'decisions'),last=(Array.isArray(decisions)?decisions:[]).filter(d=>isRecord(d)&&d.version_id===versionId).at(-1);
  return isRecord(last)&&!!last.relayed&&last.decision==='changes_requested'&&typeof last.undone_at==='string'&&last.undone_at.length>0&&typeof last.id==='string'?{id:last.id,at:last.undone_at}:null;
}
// Shot S2a for it, led by "Undone". The undo is one save with its own row of the history, and that row's revision is what the relay's reports are held to:
// it is in the session's folder once a gate at or past that revision was carried, and it is not delivered while the relay window is closed. No file says a
// session read an undo, so "Read by the session" is never said of one, and a gate that carried it with the relay closed since reads as in the folder.
export function undoneLine(undone:{id:string;at:string},line:{revision?:unknown;updated_at?:unknown},block:DeliveryBlock|null,audit:unknown,quiet:boolean,now:number,silent:boolean=false):Delivery {
  const row=(Array.isArray(audit)?audit:[]).find(event=>isRecord(event)&&event.kind==='undo_reopen'&&own(own(own(event,'data'),'details'),'decision_id')===undone.id);
  const progress=progressOf({id:isRecord(row)&&typeof row.id==='string'?row.id:'',created_at:undone.at},line,true,block,audit),said=deliveryLine({...progress,seen_at:null},quiet,now,silent);
  return said.state==='unread'?{state:'carried',text:'Undone · In the session’s folder'}:{state:said.state,text:'Undone · '+said.text};
}
// What the home page's read may carry for each commercial, so one line there says where the newest decision has got to. It holds a step, the kind of decision,
// its time and how far it has got, and no note, version or decision ID. Built on the Site by the overview, from the line and the same delivery block the snapshot carries.
export type LastDecision={step_id:string;decision:'approved'|'changes_requested';at:string;session:boolean;carried:boolean;carried_at:string|null;seen_at:string|null;unsure:boolean};
export function lastDecisionOf(line:unknown,delivery:unknown,audit?:unknown):LastDecision|null {
  const newest=newestDecision(line);if(!newest) return null;
  const said=progressOf(newest,{revision:own(line,'revision'),updated_at:own(line,'updated_at')},newest.session,readDelivery(delivery),audit),time=(at:number|null)=>at===null?null:new Date(at).toISOString();
  return {step_id:newest.step_id,decision:newest.decision,at:newest.at,session:said.session,carried:said.carried,carried_at:time(said.carried_at),seen_at:time(said.seen_at),unsure:said.unsure};
}
// The same block, read back field by field on the home page. One that cannot be read says nothing, and only a plain false says the decision was shown to be left behind.
export function readLastDecision(raw:unknown):{step_id:string;decision:'approved'|'changes_requested';at:number;progress:Progress}|null {
  if(!isRecord(raw)) return null;const at=moment(raw.at);
  if(typeof raw.step_id!=='string'||!ADDRESS_STEP.test(raw.step_id)||(raw.decision!=='approved'&&raw.decision!=='changes_requested')||at===null||typeof raw.session!=='boolean'||typeof raw.carried!=='boolean') return null;
  return {step_id:raw.step_id,decision:raw.decision,at,progress:{session:raw.session,carried:raw.carried,carried_at:moment(raw.carried_at),seen_at:moment(raw.seen_at),unsure:raw.unsure!==false}};
}
// The address of what is on screen: one step and one exact version, by their IDs. No file name, hash or note text is ever put in an address.
// A value that is repeated, malformed or oversized names nothing. The step pattern is the one lib/production-line/gate.ts calls STEP_ID.
const ADDRESS_STEP=/^(?:script|scene|voice|animatic|music|endcard|draft_cut|final|[A-Za-z0-9-]{1,100}:(?:frame|reference|clip))$/,ADDRESS_VERSION=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function readAddress(query:{step?:unknown;v?:unknown}):{step:string;version:string} {
  const step=typeof query.step==='string'&&ADDRESS_STEP.test(query.step)?query.step:'',version=typeof query.v==='string'&&ADDRESS_VERSION.test(query.v)?query.v:'';
  return {step,version};
}
// Without a project_id the address is the original pilot's, so '/production-line' and saved links keep opening what they always did.
// An empty one is kept as written: it names nothing, and the page says so.
export function addressFor(at:{project_id?:string;step?:string;version?:string;validation?:boolean}):string {
  const step=readAddress({step:at.step,v:at.version}),parts=[...(at.project_id!==undefined?['project_id='+encodeURIComponent(at.project_id)]:[]),...(step.step?['step='+encodeURIComponent(step.step)]:[]),...(step.version?['v='+encodeURIComponent(step.version)]:[]),...(at.validation?['validation=1']:[])];
  return '/production-line'+(parts.length?'?'+parts.join('&'):'');
}
