'use client';
/* Full document navigation avoids the observed deployed Vinext RSC prefetch failure and rechecks authentication. */
/* eslint-disable @next/next/no-html-link-for-pages, @next/next/no-location-assign-relative-destination */
import {APP_NAME} from '../../lib/brand';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import './review.css';
import './glass.css';
import {ArrowRight,Check,ChevronDown,Clock3,FileUp,Info,LockKeyhole,MessageSquare,RotateCcw,History,LoaderCircle,AlertCircle,X} from 'lucide-react';
import {ProductionProgress,SkipControl,MaterialStrip,SourceGlyph,RolloutControl,readRollout,relayLineFor,relayGuard,sourceTitle,sourceKind,sourceRole,sourceTime,stamp,fmt,OTHER_COMMERCIAL,type RolloutStatus} from './review-chrome';
import {Button} from '../../components/ui/button';
import StageRail,{readBar,RailFrame,railOf,tabTitle,cellLabel,cellWords,shownLook,waitingWords,Glyph,Refusal,type MapShortcut,type RailView} from './stage-rail';
import DecisionBar,{PINS_MUST_FIX,EMPTY_COMPOSER,placeSpot,composed,composedLessons,marksPayload,notesToClose,earlierOpenNotes,reasonsAfterClosing,clampMoment,MapButton,TakeBackPill,type Composer,type TakeBack} from './decision-bar';
import CandidateContext,{FramingExceptionNotice,LocalEditDisclosure,CompositeDisclosure,AdjustmentNotice,AdjustmentDetails,FrameNotice,FrameDetails,EndcardFrameNotice,EndcardFrameDetails,recordFor,thingWords,neighboursOf,barOpens,EARLIER_PINS_AT_REST,type EarlierNote} from './candidate-context';
import ShotListEditor,{shotListErrors,type Shot} from './shot-list-editor';
import AccountReadingForm from './account-reading-form';
import AccountMeter from './account-meter';
import AccountSummary from './account-summary';
import {readRelayBeat,type RelayBeat} from './relay/relay-folder';
import {meterFor,meterClock,DEFAULT_ACCOUNTS,type Reading} from '../../lib/production-line/accounts';
import {TAKE_BACK_MS,approvedDraftOf,standingOf} from '../../lib/production-line/gate';
import {pendingOptionsAt} from '../../lib/production-line/rules';
import {setAside,reviewNeedsSound,framesOn,oneAnimatic,type Line,type Version} from '../../lib/production-line/model';
import {framingCaution,frameWords} from '../../lib/production-line/producer-review';
import {sourceAge} from '../../lib/display-time';
import type {LineData,Receipt,ReviewMode} from '../../server/production-line/store';
import {pendingKey,pointerFor,readPointers,writePointer,removePointer,unsavedReply,savedReply,refusedFrom,refusedAt,resendAllowed,ownRecord,addressFor,readDelivery,progressOf,relayQuiet,relaySilentSince,relayPace,deliveryLine,newestFollowed,followedDecisions,followedLine,undoneLast,undoneLine,type PendingSave,type SaveRequest,type Refused,type Delivery,type DeliveryBlock,type FollowedDecision} from '../../lib/production-line/pending-save';
import {policyFor,actionAllowed,newEventId,rolloutStages,stageLabel,DELIVERED_SAYS,type RolloutStage} from '../../lib/production-line/rollout';
import {answeredBuild,answeredBeats,answeredTag,answeredAt,newerBuild,mayReload,typedOnPage,UPDATED_WORDS,RELOAD_LOOK_MS} from './release-watch';
import SourceContent from './source-content';
import StillViewer,{FullScreenButton,type ViewerPin} from './still-viewer';
import {sendBytes} from '../../lib/production-line/upload-client';
import StillCompare,{CompareButton,type ComparePin} from './still-compare';
import {compareShots,openingPair,type Side} from '../../lib/production-line/compare';
import ScenePreview from './scene-preview';
import ScriptView,{readsInPlace,opensUnder,type ScriptState} from './script-view';
import {ReportedWords} from './reported-card';
import VoiceBatches from './voice-batches';
import HoldControl,{HoldLine,activeHolds,holdOn,heldSteps} from './hold-control';
import {RelayedCard,relayedOn,undoneWords,RELAYED_KIND} from './relayed-card';
import {PlanChangeCard,freshPlanChange,PLAN_KIND} from './plan-change-card';
import {standingPlanChange,undoPlanRequest,TAP_UNDO_MS,PLAN_UNDONE} from '../../lib/production-line/plan-change';
import FramesBoard,{MoveToFrames,RetiredVideos} from './frames-board';
import {KeepApprovals} from './keep-approvals-card';
import {keepableApprovals} from '../../lib/production-line/keep-approvals';
import {UpscaledFinals} from './upscale-finals-card';
import {acceptableUpscales} from '../../lib/production-line/upscale-finals';
import ToolsSheet from './tools-sheet';
import CreditsPanel,{useSpend,activeCaps,capLeft,stepLine,atRiskHere} from './credits-panel';
import {SweepStrip,startSweep,startCardSweep,sweepNext,sweepRuns,sweepNoun,sweepPlace,sweepOffer,type Sweep,type FileKind} from './sweep';
import FinalCutPanel from './final-cut-panel';
import {finalBinding,finalSkips,BIND_REASON} from '../../lib/production-line/final-cut';
import {confirmAssembly,proposedAssembly,assemblyWords,revisionFor,type BindLine,type OwnSave} from '../../lib/production-line/final-bind';
import SimulationPanel from './simulation-panel';
import EvidencePanel,{EvidenceLedger,ReviewRecordsKept,SourceNoteRecord,PlaceExisting} from './evidence-panel';
import {sourceMime,type SourceEvidence} from '../../lib/production-line/evidence';
import {readRules,readCards,shownCard,cardWordsFor,cardStandsWords,useCard,ShotCard,CardBar,CardBeside,FaceSwitch,EMPTY_CARD_COMPOSER,pickRow,cardLines,decideCardRequest,stillsCeiling,opensWords,obj as objOf,list as listOf,own as ownOf,type CardComposer,type CardState} from './shot-card';
import {ContextStrip,DeskParts,RealPhotos,LessonsSaid,LessonControl,SaidLines,readLessons,lessonChecks,lessonsSummary,notFollowedWords,extrasOf,likenessWords,guardRecordWords,mediaClaimWords,photosOf,holdHandlers,worstMean,fineGate,type StripPart,type LessonFrom} from './context-strip';
import {OptionsStrip,optionSetOf,waitingOptions,waitingOptionsWords,optionTag,setWords,approvedSetWords,swipeTo} from './options-strip';
import {HeldLine,HeldCover,HeldBar,heldTakes,heldTakeAt,putUpFrom,underGateWords,heldLabel,putUpRequest} from './held-back';
import AskCard,{readAsks,openAsks,askStep,asksAt,type Ask} from './ask-card';
import * as LOOP from '../../server/production-line/loop-switches';
import RulesPanel from './rules-panel';
import LessonsPanel from './lessons-panel';
import GuardCard from './guard-card';
const WAVE2=LOOP.WAVE2;
// CONTRACT A. The bar and the figures under it are worked out by the rules, barFor and lineFigures in lib/production-line/metrics.ts, one seam line each.
import {barFor as barFromRules} from '../../lib/production-line/metrics';
import {lineFigures as figuresFromRules} from '../../lib/production-line/metrics';
import {VIEW_ONLY} from '../../lib/production-line/people';
import {LeadCard,leadWords} from './lead-card';
import {ActsCard,actsShown} from './acts-card';
import {StageMargin} from './daylight';
// Whatever their own types are, the page hands each the snapshot as it is and passes on what it answers. A rule that fails hands over nothing and the bar draws as it did before.
type FromRules=((snapshot:unknown)=>unknown)|undefined;
const RULES:{barFor?:FromRules;lineFigures?:FromRules}={barFor:barFromRules as unknown as FromRules,lineFigures:figuresFromRules as unknown as FromRules};
type SaveResult=LineData&{version_id?:string;asset_id?:string;note_id?:string;receipt?:Receipt;source_id?:string;committed?:boolean;decision_id?:string;note_ids?:unknown;n?:unknown};
const friendly:Record<string,string>={locked:'Waiting on earlier approvals',ready:'Ready for an asset',upload_needed:'Upload unfinished',review:'Ready for review',approved:'Approved',blocked:'Needs attention',changes_requested:'Changes requested',skipped:'Not reviewed here'};
const auditSummary=(details:Record<string,unknown>,name:(id:string)=>string=id=>id)=>{
 // A reopen a session relayed: his words in quotation marks, then each step that was sent back. One he undid: the step it was undone at.
 if(typeof details.his_words==='string'&&Array.isArray(details.steps)){const sent=details.steps.flatMap(item=>item&&typeof item==='object'&&(item as Record<string,unknown>).outcome==='reopened'&&typeof (item as Record<string,unknown>).step==='string'?[name((item as Record<string,string>).step)]:[]);return '“'+details.his_words+'” · '+(sent.length?sent.slice(0,12).join(', '):'nothing was sent back');}
 if(typeof details.decision_id==='string'&&typeof details.request_id==='string'&&typeof details.node_id==='string')return name(details.node_id)+' · your earlier decision stands';
 for(const key of ['decision','note','version','source','source_note','historical_claim','provider_observation']){const item=details[key];if(item&&typeof item==='object'){const value=item as Record<string,unknown>;for(const field of ['note','text','name','reported_approver','what'])if(typeof value[field]==='string')return value[field];}}return typeof details.explanation==='string'?details.explanation:typeof details.skip_id==='string'&&typeof details.reason==='string'?(typeof details.step==='string'?details.step+' · ':'')+details.reason:'Saved against the exact project revision';};
// History names these two actions in the words the page uses for them.
const auditKind:Record<string,string>={skip_step:'marked as not reviewed here',withdraw_skip:'not-reviewed-here mark withdrawn',relay_plan:PLAN_KIND,undo_plan:'Shot-list change undone',relay_reopen:RELAYED_KIND,undo_reopen:'Reopen undone',relay_supersede:'Paid file recorded as superseded · not placed',relay_restore:'Approval restored on your word in chat · relayed',accept_upscaled_finals:'Upscaled finals approved under your waiver'};
// Evidence intake opens these drawer panels only. Every other panel belongs to review. Budget is here for the account meter, which is read wherever a line is open.
const intakePanels=['tools','feedback','queue','sources','history','budget','rollout'];
const drawerNav=[['queue','Browse materials'],['sources','Source evidence'],['uploads','Versions'],['history','History'],['budget','Credits'],['lessons','Lessons'],['hold','Holds'],['settings','Settings'],['assembly','Final cut'],['rollout','Rollout']];
// The Tools panels whose own controls say a refusal, each with the actions it answers for. A refusal of anything else is said in the banner above the bar.
const saysRefusal:Record<string,string[]>={hold:['set_hold','lift_hold'],budget:['set_allocation','end_allocation','record_account_reading'],settings:['configure'],uploads:['register'],history:['note','resolve_note','reopen_note','add_lesson','revise_lesson'],tools:['skip_step','withdraw_skip'],sources:['place_existing']};
// The panels of release 20 are handed the refusal and say it themselves. Their actions join the list only once the panel is mounted, so a refusal is never left unsaid.
const panelSays=(panel:string):string[]=>[...(saysRefusal[panel]||[]),...(panel==='settings'?['set_rules','undo_plan']:[]),...(panel==='lessons'?['add_lesson','revise_lesson','retire_lesson']:[])];
// Holds and the rollout stage are the real commercial's own. The test workspace has neither.
const pilotPanels=['rollout','hold','lessons'];
// Where every commercial is listed, and the value the switch uses for it. No commercial has this ID.
const HOME='/production-line/inbox',ALL_COMMERCIALS='__all__';
const wordmark=<span className="lg-switch lg-switch--plain"><span>{APP_NAME}</span></span>;
// When something was decided, in the owner's own time zone: the time for today, the date for any other day.
const sizeWords=(bytes:number)=>bytes>=1048576?(bytes/1048576).toFixed(1)+' MB':Math.max(1,Math.round(bytes/1024))+' KB';
const zoneDay=(ms:number)=>new Date(ms).toLocaleDateString('en-CA',{timeZone:'America/New_York'});
const dayWords=(iso:string)=>{const at=Date.parse(iso);return Number.isFinite(at)?new Date(at).toLocaleDateString('en-GB',{timeZone:'America/New_York',day:'numeric',month:'short'}).replace(/\s/g,' '):'';};
const whenWords=(iso:string,now:number)=>{const at=Date.parse(iso);if(!Number.isFinite(at))return '';return zoneDay(at)===zoneDay(now)?new Date(at).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}).replace(/\s/g,' '):dayWords(iso);};
// One screen for every address this release does not offer. It takes no ID and looks nothing up, so an unknown ID and an unlisted one cannot be told apart.
export function LineUnavailable(){
 return <div className="line-app line-simple line-refined lg"><div className="lg-ambient" aria-hidden="true"/><RailFrame id={wordmark}><span className="lg-tag is-care">Not available here</span></RailFrame><main className="lg-main"><section className="lg-hand lg-rv-closed"><div className="lg-pagehead"><h1 className="lg-h1">Not available here</h1><p className="lg-lede">The production line is not open at this address.</p></div><p className="lg-rv-links"><a className="lg-link" href="/production-line">Back to the production line</a></p></section></main></div>;
}
// What a 409 from a commercial that was closed around one request says about that request. Only a reply that names the
// request settles its marker, a cancellation is never worded as a save, and a reply that contradicts itself settles nothing.
// Self-contained and import-free: tests/production-line-pending.mjs compiles this one function from the source text.
function closedReply(out:{committed?:unknown;cancelled?:unknown;event_id?:unknown;error?:unknown},eventId:string):{settles:boolean;saved:boolean;text:string}{
 const said=typeof out.error==='string'?out.error.trim():'',named=out.event_id===eventId,saved=named&&out.committed===true&&out.cancelled!==true&&!/^cancelled\b/i.test(said),cancelled=named&&out.cancelled===true&&out.committed!==true&&!/^saved\b/i.test(said);
 return {settles:saved||cancelled,saved,text:saved?said||'Saved.':cancelled?said||'Cancelled. Nothing from that request was saved.':said};
}
// What a step is said to be wherever the page names its state outside the rail and the bar. Where the gate can be read, a step the rail calls locked says what opens it and
// a clip approved only as a 480p draft says so, in the rail's own words: neither ever reads ready or approved. Without a gate the plain words for the state stand.
export function stepSaid(view:RailView|null,step:{id:string;state:string}):string{
 const cell=view?.rail.cells.find(c=>c.id===step.id),look=cell?shownLook(cell):null;
 return view&&look==='locked'?view.opens[step.id]||'Locked':cell&&look==='draft_approved'?cellWords(cell):friendly[step.state]||step.state.replaceAll('_',' ');
}
// The next action, as Tools says it. The server names the first step that is not settled and takes no account of a clip approved only as a draft, so its sentence can name
// the full cut while the rail still reads it locked. Then the page names what that step waits on. Any other sentence is said as the server said it.
export function nextSaid(view:RailView|null,steps:readonly {id:string;title:string;state:string}[],fromServer:string,name:(id:string)=>string):string{
 const named=steps.find(s=>fromServer===s.title+' · '+s.state.replaceAll('_',' ')),locked=(id:string)=>view?.rail.cells.find(c=>c.id===id)?.look==='locked';
 if(!view||!named||!locked(named.id))return fromServer;
 const draft=view.rail.cells.find(c=>c.look==='draft_approved');if(draft)return name(draft.id)+' · draft approved · the 1080p final is to come';
 const next=steps.find(s=>['upload_needed','review','changes_requested','ready'].includes(s.state)&&!locked(s.id));return next?next.title+' · '+next.state.replaceAll('_',' '):view.opens[named.id]||fromServer;
}
// The 480p draft he approved, seen as a replaced version while the 1080p final that stands over it is not approved. Only there can a replaced version's approval be taken back.
export function draftUnderFinal(line:Line|undefined,step:{id:string;role:string;depends_on:string[];scopes:string[];state:string}|undefined,versionId:string|undefined):boolean{
 if(!line||!step||!versionId||step.role!=='clip')return false;const now=line.current[step.id],version=line.versions.find(v=>v.id===versionId&&v.node_id===step.id);
 if(!version||!now||now===versionId||recordFor(line,now)?.tier!=='final')return false;
 const standing=standingOf(line,step,versionId);return !!standing&&standing.tier==='draft'&&standing.approved&&approvedDraftOf(line,step,step.state)===version.hash;
}
// Whether the version on screen is one he sent back. With a pin, which is must-fix, the application's own state for the step is "blocked"; the bar still says what he did.
export function sentBackHere(line:Line|undefined,step:{id:string;role:string;depends_on:string[];scopes:string[];state:string}|undefined,versionId:string|undefined):boolean{
 return !!line&&!!step&&!!versionId&&line.current[step.id]===versionId&&(step.state==='changes_requested'||(step.state==='blocked'&&!!standingOf(line,step,versionId)?.rejected));
}
// What his ticks and the loaded file belong to. In the production view that is the exact version and the marks a final is reviewed under; in the source view it is
// the source file alone. A source file recorded while a version is on screen, or a version that arrives behind the source view, changes neither. Nor does his own
// bind of the final on screen (the owner, 2026-10-24): an export is bound once only and its bytes never change, so his ticks and the playing file stay.
export const resetKey=(view:'production'|'source',versionId:string|undefined,marks:string,sourceId:string|undefined)=>JSON.stringify(view==='source'?['source',sourceId||'']:['production',versionId||'',marks]);
// A snapshot read before the one on screen never replaces it: at the same stage revision, a lower line revision is an older read. A slow poll that left before a save
// would otherwise put the earlier state back, with a live Approve on a step he has just decided.
export function newerSnapshot<T extends {line:{revision:number};rollout?:{revision?:number}|null}>(was:T|null|undefined,out:T):T{return was&&was.rollout?.revision===out.rollout?.revision&&was.line.revision>out.line.revision?was:out;}
// Whether a request for changes being written belongs to this version. With no version named, whatever is being written is taken as the one.
export const composerOf=(key:string,versionId:string|undefined)=>!versionId||key.includes('|version:'+versionId+':');
// A take-back opens again the notes that approval had closed, and the server's answer names them. Said after the notice, so he knows why Approve asks to close them once more.
export function reopenedWords(out:unknown):string{const ids=(out as {reopened_note_ids?:unknown}|null)?.reopened_note_ids,count=Array.isArray(ids)?ids.filter(id=>typeof id==='string').length:0;return count===1?'The note your approval closed is open again.':count>1?'The '+count+' notes your approval closed are open again.':'';}
// CONTRACT D. Where the page opens when its address names no step: the first step that waits on him, in the order of the bar; with none, the first that is with a
// session and holds a file, as a still he sent back does; with none, the first that holds a file at all; with none, the first empty step a session may make; and
// with none of those the first step. An open step with nothing placed is a session's move too, and it is passed over while any step holds a file, so what he opens
// on is never an empty step while his files sit elsewhere. Where the gate cannot be read the saved states stand in: a version in review waits on him, and one sent
// back or still uploading is with a session.
export function openingStep(view:RailView|null,steps:readonly {id:string;state:string}[],current:Record<string,string>={},also:readonly string[]=[]):string{
 const cells=view?.rail.cells,has=(id:string)=>Object.prototype.hasOwnProperty.call(current,id)&&!!current[id];
 if(cells)return (cells.find(c=>c.whose_move==='owner'||also.includes(c.id))||cells.find(c=>c.whose_move==='producer'&&has(c.id))||cells.find(c=>has(c.id))||cells.find(c=>c.whose_move==='producer'))?.id||steps[0]?.id||'';
 return (steps.find(s=>s.state==='review'||also.includes(s.id))||steps.find(s=>['changes_requested','upload_needed'].includes(s.state))||steps.find(s=>has(s.id))||steps[0])?.id||'';
}
// The steps where a shot card or an open question waits on him, read from a snapshot of the real workspace at review. Neither is a version, so the gate names neither.
export function alsoWaiting(data:unknown):string[]{
 const d=objOf(data),line=d.line,steps=listOf(d.steps).flatMap(s=>{const id=objOf(s).id;return typeof id==='string'?[{id}]:[];});if(d.mode!=='pilot'||objOf(d.rollout).stage!=='review')return [];
 const cards=cardWordsFor(line,listOf(ownOf(line,'shots')).flatMap(s=>{const id=objOf(s).id;return typeof id==='string'?[{id}]:[];}));
 return [...Object.keys(cards).filter(id=>cards[id]==='waiting'),...openAsks(readAsks(d.asks)).map(ask=>askStep(ask,steps))];
}
// Which lines of a saved request for changes are kept as lessons, as the Site can find them: the decision itself for the general line, and the note of each
// pinned line, by its place among the marks. Read from the reply to the review, so a line is never matched to another decision's note.
export function lessonRefs(out:unknown,versionId:string,keep:{general:boolean;marks:number[]}):LessonFrom[]{
 const line=ownOf(out,'line'),decision=objOf([...listOf(ownOf(line,'decisions'))].reverse().find(d=>objOf(d).version_id===versionId&&objOf(d).decision==='changes_requested')),id=typeof decision.id==='string'?decision.id:'';
 const given=ownOf(out,'note_ids'),notes:unknown[]=Array.isArray(given)?given:id?listOf(ownOf(line,'notes')).filter(n=>objOf(n).decision_id===id).map(n=>objOf(n).id):[];
 return [...(keep.general&&id?[{decision_id:id}]:[]),...keep.marks.flatMap(i=>{const note=notes[i];return typeof note==='string'&&note?[{note_id:note}]:[];})];
}
// What the notice says once a request for changes is saved and its lessons were asked for: which were kept, and in the Site's own sentence why one was not.
export function lessonNotice(said:string,kept:readonly number[],why:string):string{
 return said+(kept.length?' Lesson'+(kept.length===1?' ':'s ')+(kept.length<=2?kept.join(' and '):kept.slice(0,-1).join(', ')+' and '+kept.at(-1))+' kept.':'')+(why?' The lesson was not kept: '+why.replace(/[.\s]+$/,'')+'. Use Make this a lesson on the note.':'');
}
// The version a move to a step puts on screen: the one that was asked for when it belongs to that step, as a Drafts tile asks for the approved draft beneath
// a final, and otherwise the step's current version.
export const versionToShow=(line:{current:Record<string,string>;versions:readonly {id:string;node_id:string}[]}|undefined,stepId:string,asked?:string|null):string=>{const now=line?.current[stepId]||'';return asked&&line?.versions.some(v=>v.id===asked&&v.node_id===stepId)?asked:now;};
// CONTRACT E. What the page hands the bar across the top beyond what it always did: the bar and the figures the rules work out from the snapshot, an address for a
// file's picture, and the delivery words. A rule that is absent, answers nothing or fails hands over nothing, and the bar then draws as it does without it.
export function railMore(data:unknown,rules:{barFor?:FromRules;lineFigures?:FromRules},fileUrl:(assetId:string)=>string,delivery:string|null):{bar?:unknown;figures?:unknown;fileUrl:(assetId:string)=>string;delivery:string|null}{
 const from=(rule:FromRules)=>{try{return rule&&data?rule(data):undefined;}catch{return undefined;}},bar=from(rules.barFor),figures=from(rules.lineFigures);
 return {...(bar?{bar}:{}),...(figures?{figures}:{}),fileUrl,delivery};
}
// CONTRACT C, for the bar across the top. Where the newest decision of this commercial has got to, while that is news: for ten minutes after it was made, and for
// as long as it is not delivered. The words come first, as they are said in the bar below; the step is named after them when it is another than the one on screen.
// relay: what the Site last heard of the relay, as the snapshot gives it. Where no gate was ever reported, that is what shows whether any relay has asked since the decision.
export const DELIVERY_NEWS_MS=600000;
// A decision on a session's file that is not delivered comes first, however many decisions were made after it, so sending one file back and then deciding another never hides it.
// An approval he took back on a session's file is followed like a decision, and its words lead with "Taken back". Only the closed state is looked for among the
// older ones: a decision that is in the folder and was never read is said on its own step and raises nothing here once it is old news.
export function newestDelivery(line:unknown,block:DeliveryBlock|null,audit:unknown,quiet:boolean,now:number,name:(id:string)=>string,onScreen?:string,relay?:unknown):(Delivery&{step_id:string})|null{
 const held=(line||{}) as {revision?:unknown;updated_at?:unknown},pace=relayPace(block),say=(d:FollowedDecision)=>followedLine(d,deliveryLine(progressOf(d,held,d.session,block,audit),quiet,now,relaySilentSince(relay,d.at,pace))),words=(d:FollowedDecision,said:Delivery)=>({state:said.state,text:said.text+(d.step_id===onScreen?'':' ('+name(d.step_id)+')'),step_id:d.step_id});
 // Nothing is called undelivered while a relay is running, so the others are looked through only when it is quiet.
 if(quiet)for(const d of followedDecisions(line)){if(!d.session)continue;const said=say(d);if(said.state==='closed')return words(d,said);}
 const newest=newestFollowed(line);if(!newest)return null;
 const said=say(newest),age=now-Date.parse(newest.at);
 return said.state==='closed'||(Number.isFinite(age)&&age<=DELIVERY_NEWS_MS)?words(newest,said):null;
}
// On a phone the delivery words are said once. Whether the decision bar is saying the very words the bar across the top was handed: then the copy up there is
// not drawn. While a request for changes is being written the decision bar says no such line, so the bar across the top keeps it.
export const saidBelow=(above:string|null|undefined,below:string|null|undefined,composing:boolean):boolean=>!!above&&above===below&&!composing;
// A row of the history that is his own request for changes with words in it: those words can be kept as a lesson.
export function saidBack(event:{kind:string;actor:string;data:{details:Record<string,unknown>}},viewerId:string):boolean{const decision=objOf(event.data.details.decision);return event.kind==='review'&&event.actor===viewerId&&decision.decision==='changes_requested'&&typeof decision.note==='string'&&!!decision.note.trim();}
// These save a record first and upload its file second.
const twoStep=['register','record_source'];
// The type an upload is registered under: the browser's own, or, when it gives none, the one the file's name says. Some browsers give no type for a .md file.
export const uploadMime=(file:{name:string;type:string}):string=>file.type==='text/x-markdown'?'text/markdown':file.type||sourceMime(file.name);
// End cards take images or MP4 visual plates. Refuse other media before sending anything.
export const uploadRefusal=(role:string,mime:string):string=>role==='endcard'&&!(/^image\/(png|jpeg|webp)$/.test(mime)||mime==='video/mp4')?'The End card step takes PNG, JPEG, WebP or MP4. Nothing was sent.':'';
export default function ProductionLine({initial,initialRollout=null,viewerId,person=false,projectId,projectTitle,pilot,mode='pilot',initialStep='',initialVersion=''}:{initial:LineData|null;initialRollout?:RolloutStatus|null;viewerId:string;person?:boolean;projectId:string;projectTitle:string;pilot:boolean;mode?:ReviewMode;initialStep?:string;initialVersion?:string}){
 const query='project_id='+encodeURIComponent(projectId),endpoint='/api/production-line?'+query+(mode==='validation'?'&validation=1':'');
 // A snapshot or stage that names another commercial is never put on screen.
 const seed=initial?.line.project_id===projectId?initial:null;
 // The address may name a step and one exact version. A version it names decides the step; an ID this commercial does not hold names nothing.
 const linked=seed?.line.versions.find(v=>v.id===initialVersion),linkedStep=linked?.node_id||(seed?.steps.some(s=>s.id===initialStep)?initialStep:'');
 const [data,setData]=useState<LineData|null>(seed),[nodeId,setNodeId]=useState(()=>linkedStep||(seed?openingStep(railOf(seed),seed.steps,seed.line.current,alsoWaiting(seed)):'')||'final'),[versionId,setVersionId]=useState(linked?.id||''),[watching,setWatching]=useState(linked&&seed?.line.current[linked.node_id]===linked.id?linked.id:''),[error,setError]=useState(''),[notice,setNotice]=useState(seed&&initialVersion&&!linked?'That version is not in this commercial, so the current one is shown.':''),[busy,setBusy]=useState(false),[online,setOnline]=useState(true),[checked,setChecked]=useState(seed?.server_time||''),[now,setNow]=useState(()=>Date.parse(seed?.server_time||'1970-01-01'));
 const [closed,setClosed]=useState<RolloutStatus|null>(!seed&&initialRollout?.project_id===projectId?initialRollout:null),[unavailable,setUnavailable]=useState(false);
 // The still open full screen, by its address, so moving to another step or version closes it.
 const [fullStill,setFullStill]=useState<string|null>(null);
 // The Frames strip, and the Undo of his last one-tap shot change, offered for TAP_UNDO_MS.
 const [boardOpen,setBoardOpen]=useState(false),[tapUndo,setTapUndo]=useState<{id:string;words:string}|null>(null);
 // The pair the compare view opened on, with the step it opened from, so moving to another step closes it.
 const [comparing,setComparing]=useState<{step:string;pair:[Side,Side]}|null>(null);
 // Shot-list changes relayed from chat that he tapped OK on, on this device. A convenience only: the change stays on record and in Settings either way.
 const [dismissedPlans,setDismissedPlans]=useState<string[]>([]),dismissKey='tsdpl-plan-ok:'+projectId;
 useEffect(()=>{const read=()=>{try{const kept=JSON.parse(localStorage.getItem(dismissKey)||'[]');if(Array.isArray(kept))setDismissedPlans(kept.filter((x:unknown):x is string=>typeof x==='string').slice(-20));}catch{/* Storage may be unavailable; the card simply shows. */}};queueMicrotask(read);},[dismissKey]);
 const dismissPlan=(id:string)=>setDismissedPlans(was=>{const next=[...was.filter(x=>x!==id),id].slice(-20);try{localStorage.setItem(dismissKey,JSON.stringify(next));}catch{/* Not kept on this device. */}return next;});
 const [panel,setPanel]=useState(''),[view,setView]=useState<'production'|'source'>(linkedStep||seed?.line.versions.length?'production':seed?.line.evidence?.records.length?'source':'production'),[sourceId,setSourceId]=useState(seed?.line.evidence?.records.find(s=>s.kind==='structural_guide')?.id||seed?.line.evidence?.records.find(s=>s.kind==='script_document')?.id||'');
 // The stage is read from the latest saved snapshot on every render, so an owner's change applies on the next poll without a reload.
 // A delivered commercial reads below review, but its page shows every step, file, note and decision to read, as review does, and takes nothing.
 const delivered=!!(data?.rollout as {delivered?:unknown}|undefined)?.delivered;
 const stage:RolloutStage=data?data.rollout?.stage??'intake':'disabled',intake=stage==='intake'&&mode==='pilot'&&!delivered,shownView=intake?'source':view;
 const openPanel=!data||(intake&&!intakePanels.includes(panel))||(pilotPanels.includes(panel)&&mode!=='pilot')?'':panel;
 // Tools is one modal sheet. The dialog itself keeps focus inside, closes on Escape and gives focus back to what opened it.
 const drawerOpen=!!openPanel;
 const [draftState,setDraftState]=useState({key:'',text:''}),[composeState,setComposeState]=useState<{key:string;value:Composer}>({key:'',value:EMPTY_COMPOSER}),[at,setAt]=useState<number|null>(null),[partState,setPartState]=useState<{key:string;value:string[]|null}>({key:'',value:null}),[takeBacks,setTakeBacks]=useState<TakeBack[]>([]),[mapOpen,setMapOpen]=useState(false),[compare,setCompare]=useState(false),[compared,setCompared]=useState(''),[shape,setShape]=useState({key:'',ratio:16/9,w:0,h:0}),[playing,setPlaying]=useState(false),[watched,setWatched]=useState(false),[heard,setHeard]=useState(false),[loaded,setLoaded]=useState(false),[mediaProblem,setMediaProblem]=useState(false),[mediaNonce,setMediaNonce]=useState(0),[pending,setPending]=useState<PendingSave|null>(null),[recoveryReady,setRecoveryReady]=useState(false),[noReceipt,setNoReceipt]=useState(''),[sweepState,setSweep]=useState<Sweep|null>(null);
 // The refusal of the save in hand is also kept where a save that follows another can read it at once, to say in one notice why its second part was not kept.
 const lastRefused=useRef<Refused|null>(null),[refused,setRefused]=useState<Refused|null>(null);
 const [faceState,setFaceState]=useState<{key:string;face:'card'|'file'}>({key:'',face:'file'}),[cardDraft,setCardDraft]=useState<{key:string;value:CardComposer}>({key:'',value:EMPTY_CARD_COMPOSER}),[cardStills,setCardStills]=useState<{key:string;n:number}>({key:'',n:0}),[shownHeld,setShownHeld]=useState<Record<string,true>>({}),[photo,setPhoto]=useState<{id:string;side:boolean;hold:boolean}>({id:'',side:false,hold:false}),[optionSide,setOptionSide]=useState(false);
 const [retry,setRetry]=useState<{request:SaveRequest;success:string}|null>(null),[scriptState,setScriptState]=useState<{key:string;state:ScriptState|null}>({key:'',state:null});const saving=useRef(false),ownSave=useRef<OwnSave|null>(null);const storageKey=pendingKey(viewerId,projectId)+(mode==='validation'?':validation':'');
 const mediaRef=useRef<HTMLMediaElement|null>(null),stillRef=useRef<HTMLImageElement|null>(null),shell=useRef<HTMLDivElement|null>(null);const line:Line|undefined=data?.line,step=data?.steps.find(s=>s.id===nodeId)||data?.steps[0];const versions=line?.versions.filter(v=>v.node_id===step?.id)||[],version:Version|undefined=versions.find(v=>v.id===versionId)||versions.find(v=>v.id===line?.current[step?.id||'']);const asset=data?.assets.find(a=>a.id===version?.asset_id),notes=line?.notes.filter(n=>n.node_id===step?.id)||[],currentId=line?.current[step?.id||''],current=!!version&&version.id===currentId,currentVersion=versions.find(v=>v.id===currentId);
 // The version on screen is held by its ID from the moment it is shown. A newer one that arrives raises a banner and waits for him; nothing is swapped under his eyes or his ticks.
 if(data&&step&&currentId&&versionId!==currentId&&!versions.some(v=>v.id===versionId)){setVersionId(currentId);setWatching(currentId);}
 const arrived=!!version&&!current&&watching===version.id,record=recordFor(line,version?.id),withdrawn=!!record?.withdrawn_at;
 // RELEASE 20. His standing rules and the shot cards of this commercial are read from its record; his lessons, the questions of sessions and the spend guard's
 // word from the snapshot of the real workspace. A commercial that has none of them, and a Site from before them, draw exactly as they did.
 const atReview=mode==='pilot'&&stage==='review',rawLessons=(data as (LineData&{lessons?:unknown})|null)?.lessons,rawAsks=(data as (LineData&{asks?:unknown})|null)?.asks,rawGuard=(data as (LineData&{guard?:unknown})|null)?.guard;
 const rules=useMemo(()=>readRules(line),[line]),cards=useMemo(()=>readCards(line),[line]),lessons=useMemo(()=>mode==='pilot'?readLessons(rawLessons):null,[rawLessons,mode]),asks=useMemo(()=>mode==='pilot'?readAsks(rawAsks):[],[rawAsks,mode]),lessonsOn=atReview&&lessons!==null;
 // The clips a new voice re-opened whose files he approved, kept with one tap of his. Read from the record as the server reads it.
 const keepable=useMemo(()=>{if(!line||!data||mode!=='pilot')return [];try{return keepableApprovals(line,Object.fromEntries(data.assets.map(a=>[a.id,a.available])));}catch{return [];}},[line,data,mode]);
 const upscaled=useMemo(()=>{if(!line||!data||mode!=='pilot')return [];try{return acceptableUpscales(line,Object.fromEntries(data.assets.map(a=>[a.id,a.available])));}catch{return [];}},[line,data,mode]);
 // The card of the shot on screen, which since 2026-11-04 is none (shownCard): the page opens every Reference step on its still.
 const shotCard:CardState|null=mode==='pilot'&&step?.shot_id&&Object.prototype.hasOwnProperty.call(cards,step.shot_id)?shownCard(cards[step.shot_id]):null,cardHere=step?.role==='reference'&&shotCard?.current?shotCard:null;
 const faceKey=(step?.id||'')+'|'+(cardHere?.current?.id||''),face:'card'|'file'=!cardHere?'file':faceState.key===faceKey?faceState.face:cardHere.state==='waiting'||!version?'card':'file',setFace=(next:'card'|'file')=>setFaceState({key:faceKey,face:next}),onCard=!!cardHere&&face==='card'&&shownView==='production'&&!intake;
 // The text of a card is read by its id and held to the hash on record before it is drawn. A revised card is read with the one before it, so the rows that changed can be marked.
 const cardRead=useCard(endpoint,shotCard?.current),cardBefore=useCard(endpoint,onCard?cardHere?.before?.version:null);
 const cardComposer=cardDraft.key===faceKey?cardDraft.value:EMPTY_CARD_COMPOSER,setCardComposer=(value:CardComposer)=>setCardDraft({key:faceKey,value});
 const ceiling=cardHere?.current?stillsCeiling(cardHere.current,rules):1,stills=cardStills.key===faceKey&&cardStills.n>=1&&cardStills.n<=ceiling?cardStills.n:ceiling;
 // With nothing chosen yet, intake opens on the latest reference cut when one is recorded.
 const sourceRecord=line?.evidence?.records.find(s=>s.id===sourceId)||(intake?line?.evidence?.records.filter(s=>s.kind==='reference_cut').at(-1):undefined)||line?.evidence?.records.find(s=>s.kind==='structural_guide')||line?.evidence?.records.at(-1),sourceAsset=data?.source_assets.find(a=>a.id===sourceRecord?.id),binding=version&&line?finalBinding(line,version.id):null;
 // A final review is also bound to the not-reviewed-here marks it is made under. When they change, its draft and declarations start again. Empty when there are none.
 // They are read from the line, so his own bind of the export on screen leaves them as they were.
 const finalMarks=version?.node_id==='final'&&line?finalSkips(line).map(s=>s.id).sort():[],boundMarks=finalMarks.length?':'+finalMarks.join(','):'';
 // The source on screen is held by its ID from the moment a default is resolved. A poll or a newly recorded file never moves it; only an explicit choice does, or the loss of that record.
 if(shownView==='source'&&sourceRecord&&sourceId!==sourceRecord.id)setSourceId(sourceRecord.id);
 const sourceClaims=line?.evidence?.claims.filter(c=>c.subject_id===sourceRecord?.id)||[];
 // Versions, decisions, notes, assemblies, releases and not-reviewed-here marks saved while review was open. They stay readable after a step down to intake.
 const kept=!!line&&line.versions.length+line.decisions.length+line.notes.length+(line.final_cuts?.manifests.length||0)+(line.final_cuts?.releases.length||0)+(line.skips?.length||0)>0;
 // Drafts are keyed by commercial, workspace and exact item, so an empty selection in one never matches another.
 const reviewKey=projectId+'|'+mode+'|'+(shownView==='source'?'source:'+(sourceRecord?.id||'none'):'version:'+(version?.id||'none')+':'+boundMarks);const draft=draftState.key===reviewKey?draftState.text:'';function setDraft(text:string){setDraftState({key:reviewKey,text});}
 // A request for changes being written belongs to the exact item it was started on, as a draft does.
 const composer=composeState.key===reviewKey?composeState.value:EMPTY_COMPOSER;function setComposer(value:Composer){setComposeState({key:reviewKey,value});}
 const closeComposer=(versionId?:string)=>setComposeState(state=>composerOf(state.key,versionId)?{key:'',value:EMPTY_COMPOSER}:state);
 // Approving fewer criteria than the step has is chosen per item and starts with nothing ticked.
 const part=partState.key===reviewKey?partState.value:null;function setPart(value:string[]|null){setPartState({key:reviewKey,value});}
 const activeReviewKey=useRef(reviewKey),activeDraft=useRef(draftState);useEffect(()=>{activeReviewKey.current=reviewKey;activeDraft.current=draftState},[reviewKey,draftState]);
 function clearSavedDraft(key:string,submittedText:string){setDraftState(state=>state.key===key&&state.text===submittedText?{key,text:''}:state);if(activeReviewKey.current===key&&activeDraft.current.key===key&&activeDraft.current.text===submittedText)setAt(null);}
 const needsPlayback=!!version&&/^(video|audio)\//.test(version.mime),needsSound=!!version&&reviewNeedsSound(step?.role||'',version.mime,!!line?.speech_required);
 const inspection=version?line?.candidates?.[version.id]?.producer_review:undefined;
 const sourceNotes=line?.evidence?.notes?.filter(n=>n.source_id===sourceRecord?.id)||[];
 function chooseSource(id:string){setSourceId(id);setView('source');setDraft('');setPanel('');}
 // The address names what is on screen, so a reload or a copied link opens the same step and the same exact version.
 function address(stepId:string,version:string){try{window.history.replaceState(window.history.state,'',addressFor({project_id:projectId,step:stepId,version,validation:mode==='validation'}));}catch{/* The page works without an address. */}}
 // A move to a step keeps the sweep he is in when that step is part of it, and ends it otherwise. at: the exact file a tile of the bar named. It is put on
 // screen when it belongs to the step, and a version that is not the current one is shown as replaced, so nothing can be decided on it by mistake.
 function chooseStep(id:string,run:Sweep|null=sweepState?.ids.includes(id)?sweepState:null,at?:string|null){const now=line?.current[id]||'',shown=versionToShow(line,id,at);setRefused(null);setSweep(run);setNodeId(id);setVersionId(shown);setWatching(shown===now?now:'');setDraft('');setView('production');setPanel('');setMapOpen(false);address(id,shown);}
 function chooseVersion(id:string){if(!step)return;setVersionId(id);setWatching(id===line?.current[step.id]?id:'');setView('production');setPanel('');address(step.id,id);}
 const shut=useRef(!seed&&initialRollout?.rollout.stage==='disabled'),wanted=useRef(seed?null:{step:initialStep,version:initialVersion});
 // A newer build answered: this page takes no decision on its old code and reloads itself once nothing would be lost.
 const [updated,setUpdated]=useState(false);
 // The snapshot on screen and the tag the Site gave it. The page's own 15-second poll names that tag, and when nothing it is built from has moved the Site
 // answers 304 with the relay's and the guard's latest heartbeat. Every other read, a tap's included, is a full one.
 const shown=useRef<{tag:string;data:LineData}|null>(null);
 const refresh=useCallback(async(asked?:unknown)=>{try{
  // While a commercial is closed only its stage is asked for. Its workflow is requested again once the stage says it is open.
  if(shut.current){shown.current=null;const status=await readRollout(projectId);if(status?.rollout.stage==='disabled'){setClosed(status);setOnline(true);return null;}}
  const tagged=asked==='poll'&&shown.current?shown.current:null;
  const r=await fetch(endpoint,{cache:'no-store',...(tagged?{headers:{'If-None-Match':tagged.tag}}:{})});if(newerBuild(answeredBuild(r)))setUpdated(true);
  if(r.status===304&&tagged){const at=answeredAt(r)||new Date().toISOString(),beats=answeredBeats(r),kept={...tagged.data,server_time:at,...(beats||{})} as LineData;shown.current={tag:tagged.tag,data:kept};setData(was=>was?{...was,server_time:at,...(beats||{})} as LineData:was);setChecked(at);setOnline(true);return kept;}
  shown.current=null;const out=await r.json() as LineData&{error?:string};
  // Closed by its owner, or no longer offered. Nothing from the earlier snapshot stays on screen.
  if(r.status===403){const status=await readRollout(projectId);shut.current=status?.rollout.stage==='disabled';setData(null);setClosed(status);setUnavailable(!status||(mode==='validation'&&status.rollout.stage!=='disabled'));setOnline(true);return null;}
  if(!r.ok)throw new Error(out.error||'Request could not be completed');if(out.viewer_id!==viewerId||out.mode!==mode)throw new Error('Your signed-in account changed. Reload before reviewing.');if(out.line?.project_id!==projectId)throw new Error(OTHER_COMMERCIAL);shut.current=false;setData(was=>newerSnapshot(was,out));const tag=answeredTag(r);shown.current=tag?{tag,data:out}:null;setClosed(null);setUnavailable(false);setChecked(out.server_time);setOnline(true);
  if(wanted.current){const want=wanted.current,named=out.line.versions.find(v=>v.id===want.version),at=named?.node_id||(out.steps.some(x=>x.id===want.step)?want.step:'');wanted.current=null;if(at){setNodeId(at);setVersionId(named?.id||'');setWatching(named&&out.line.current[at]===named.id?named.id:'');setView('production');}else{const open=openingStep(railOf(out),out.steps,out.line.current,alsoWaiting(out));if(open)setNodeId(open);}}
  return out;}catch(e){setOnline(false);setError((e as Error).message||'Connection interrupted. Saved data remains visible.');return null;}},[viewerId,mode,endpoint,projectId]);
 // The relay window in this same browser leaves a note each turn. It is read every five seconds, with the moment it was read. A browser with no note (his phone) has none.
 const [relayNote,setRelayNote]=useState<{beat:RelayBeat|null;at:number}>({beat:null,at:0});
 useEffect(()=>{if(mode!=='pilot')return;const read=()=>setRelayNote({beat:readRelayBeat(viewerId,projectId),at:Date.now()});queueMicrotask(read);const timer=setInterval(read,5000);window.addEventListener('storage',read);return()=>{clearInterval(timer);window.removeEventListener('storage',read)}},[mode,viewerId,projectId]);
 useEffect(()=>{queueMicrotask(()=>{void refresh()});const timer=setInterval(()=>{setNow(Date.now());if(document.visibilityState==='visible')refresh('poll')},15000);const on=()=>refresh(),off=()=>setOnline(false);window.addEventListener('online',on);window.addEventListener('offline',off);return()=>{clearInterval(timer);window.removeEventListener('online',on);window.removeEventListener('offline',off)}},[refresh]);
 useEffect(()=>{
  const load=()=>{try{setPending(readPointers(localStorage,storageKey,projectId)[0]||null);setRecoveryReady(true);}catch(e){setError((e as Error).message);setRecoveryReady(false);}};
  load();window.addEventListener('storage',load);return()=>window.removeEventListener('storage',load);
 },[storageKey,projectId]);
 const onScreen=resetKey(shownView,version?.id,boundMarks,sourceRecord?.id);
 useEffect(()=>{
  // Each new immutable media version requires fresh human declarations.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  setLoaded(false);setMediaProblem(false);setWatched(false);setHeard(false);setAt(null);setCompare(false);setPlaying(false);
 },[onScreen]);
 // A person the owner lists works on a commercial only where the owner made him its lead. Elsewhere every control that saves stays off for him, and
 // the server refuses him too. Who leads is read with every snapshot, so a change the owner makes reaches an open page on its next read.
 const viewOnly=(person&&data?.lead?.person_id!==viewerId)||delivered;
 const mutationsBlocked=busy||!!pending||!recoveryReady||viewOnly||updated;
 // Words, marks or a card being written, a save on its way or waiting, and a file playing each keep the page as it is until they are done.
 const writingNow=!!draft.trim()||composer.marks.length>0||!!composer.spot||!!composer.text.trim()||cardComposer.lines.length>0||!!cardComposer.text.trim();
 const reloadState=useRef({saving:false,waiting:false,writing:false});reloadState.current={saving:busy,waiting:!!pending||!!retry,writing:writingNow};
 useEffect(()=>{if(!updated)return;const look=()=>{const media=mediaRef.current,s=reloadState.current;if(mayReload({...s,writing:s.writing||typedOnPage(),playing:!!media&&!media.paused&&!media.ended}))window.location.reload();};look();const timer=setInterval(look,RELOAD_LOOK_MS);return()=>clearInterval(timer);},[updated]);
 function clearPending(eventId:string){removePointer(localStorage,storageKey,eventId);setPending(readPointers(localStorage,storageKey,projectId)[0]||null);setRetry(null);}
 async function reconcile(cancel=false){
  if(!pending||!line||saving.current)return;
  // A marker for another commercial is never checked or cancelled from this one.
  if(pending.project_id!==projectId){setError(OTHER_COMMERCIAL);return;}
  setBusy(true);saving.current=true;setError('');setNoReceipt('');
  try{
   const r=await fetch(cancel?endpoint:endpoint+'&request_id='+encodeURIComponent(pending.event_id),cancel?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project_id:projectId,mode,event_id:pending.event_id,action:'cancel_request',expected_revision:line.revision})}:{cache:'no-store'});
   const out=await r.json() as Receipt&SaveResult&{error?:string};
   // Closed by its owner around this request: the server answers without a snapshot and says which of three things happened.
   // Saved and cancelled each settle the marker under the server's own sentence. Anything else keeps the marker.
   if(r.status===409){
    const closing=closedReply(out,pending.event_id);
    if(closing.settles){clearPending(pending.event_id);setWatched(false);setHeard(false);setNotice(closing.text);await refresh();return;}
    if(out.committed===false){setError(closing.text||'This commercial was closed. That request was not saved.');await refresh();return;}
   }
   if(!r.ok)throw new Error(out.error||'Could not check the saved result');
   if(cancel&&out.line?.project_id!==projectId)throw new Error(OTHER_COMMERCIAL);
   const saved=cancel?out.receipt:out;if(!saved)throw new Error('Save receipt is unavailable');
   // Shown inside the recovery banner, which is the only place visible while the marker is kept.
   if(saved.status==='not_recorded'){setNoReceipt(pending.event_id);return;}
   clearPending(pending.event_id);const fresh=await refresh();setWatched(false);setHeard(false);
   // A recovered request for changes was saved: the one he was writing on that version is closed, so the same pins are not sent a second time.
   if(saved.status==='committed'){if(pending.action==='review')closeComposer(fresh?.line.decisions.find(d=>d.id===pending.event_id)?.version_id);if(typeof saved.result?.version_id==='string'){setVersionId(saved.result.version_id);setWatching(saved.result.version_id);}if(typeof saved.result?.source_id==='string')setSourceId(saved.result.source_id);setNotice('Recovered the original saved result. No second action was submitted.');}
   else setNotice('The unresolved save is cancelled. Review the current state before starting a new action.');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);saving.current=false;}
 }
 // again: for a review, and for his Confirm's assembly and bind. It is asked, after a revision conflict and a fresh read, whether the same request may be sent once more,
 // and answers with the payload, or with null or the sentence that says what moved.
 async function send(payload:Record<string,unknown>,success:string,exact?:SaveRequest,again?:(fresh:LineData)=>Record<string,unknown>|string|null):Promise<SaveResult|null>{
  if(!line||saving.current)return null;
  if(viewOnly){setError(delivered?DELIVERED_SAYS:VIEW_ONLY);return null;}
  // A save made in the same tap as the one before it goes out on the revision that one left. Everything else goes out on the line on screen.
  const request:SaveRequest=exact||{...payload,project_id:projectId,mode,expected_revision:revisionFor({project_id:projectId,mode,revision:line.revision},ownSave.current),event_id:newEventId(projectId),action:typeof payload.action==='string'?payload.action:''};
  let durable=false,resend:SaveRequest|null=null;setError('');setNotice('');setNoReceipt('');setRefused(null);lastRefused.current=null;
  // Refused before a recovery marker exists, so an action the stage does not open can never hold later saves.
  if(request.project_id!==projectId){setError(OTHER_COMMERCIAL);return null;}
  // A typed balance is a reading of an account, taken wherever the line is open. It is no review action, so the review stage is not asked of it.
  if(!(request.action==='record_account_reading'&&stage!=='disabled'&&mode==='pilot')&&!actionAllowed(stage,mode,request.action)){setError(stage==='intake'?'Evidence intake records source files, reported decisions and source notes only. Nothing was sent.':'This commercial is not open for changes. Nothing was sent.');return null;}
  try{
   const existing=readPointers(localStorage,storageKey,projectId).find(pointer=>pointer.event_id!==request.event_id);
   if(existing){setPending(existing);throw new Error('Check the unresolved save before starting another action.');}
   if(!existing&&!recoveryReady)throw new Error('Save recovery is still loading. Try again shortly.');
   const pointer=pointerFor(request,new Date().toISOString());writePointer(localStorage,storageKey,pointer,projectId);setPending(pointer);durable=true;
   setRetry({request,success});saving.current=true;setBusy(true);
   const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)}),out=await r.json() as SaveResult&{error?:string};if(newerBuild(answeredBuild(r)))setUpdated(true);
   // Saved, then closed by its owner before a snapshot could be read. The save stands and is reported in the server's own sentence, never the caller's.
   // The reply carries no record ID, so a two-step action says its bytes were not uploaded and its caller starts no upload.
   if(r.status===409&&closedReply(out,request.event_id).saved){clearPending(request.event_id);setNotice(closedReply(out,request.event_id).text+(twoStep.includes(request.action)?' The bytes of its file were not uploaded. Add the same file after this commercial is reopened.':''));await refresh();return out;}
   // The server answered that nothing was saved: it refused the request in its own sentence, or the commercial moved under this save. One read of this request's receipt
   // confirms that, and only then is the marker cleared. A refusal is then said beside the control that was used, and he carries on. A review that lost to a move may go
   // once more, under a new request ID, and only when what it rested on has not moved. Nothing is cancelled here: a cancellation writes, so it is only ever his own tap.
   const unsaved=await unsavedReply(r.status,out,request.event_id,()=>fetch(endpoint+'&request_id='+encodeURIComponent(request.event_id),{cache:'no-store'}).then(x=>x.ok?x.json():null));
   lastRefused.current=unsaved&&!unsaved.conflict?refusedFrom(request,unsaved.sentence):null;
   if(unsaved){
    clearPending(request.event_id);durable=false;
    if(!unsaved.conflict){setRefused(refusedFrom(request,unsaved.sentence));await refresh();return null;}
    const fresh=await refresh(),next=fresh&&again?again(fresh):null;
    if(!fresh||!next||typeof next==='string'){setError(typeof next==='string'&&next?next:fresh?'Not saved. This commercial changed while you were saving. Look at it again, then decide.':'Not saved. This commercial changed while you were saving and could not be read again. Refresh before deciding.');return null;}
    resend={...next,project_id:projectId,mode,expected_revision:fresh.line.revision,event_id:newEventId(projectId),action:request.action};
   }
   if(!resend){
    if(!r.ok)throw new Error(out.error||'Save could not be confirmed');
    const said=savedReply(request,out,viewerId,mode);if(said!=='saved')throw new Error(said==='other_commercial'?OTHER_COMMERCIAL:said==='unconfirmed'?'Save could not be confirmed':'Your account or workspace changed. Reload before reviewing.');
    // A typed balance is answered with the reading alone. It is saved; the meter is read again with the next snapshot.
    if(request.action==='record_account_reading'){clearPending(request.event_id);setNotice(success);await refresh();return out;}
    // A lesson and an answer to a session's question are answered the same way, with their own row and no snapshot. Each is saved, and the next read brings it.
    if(ownRecord(request.action)&&!(out as {line?:unknown}).line){clearPending(request.event_id);setNotice(success);await refresh();return out;}
    const left=(out as {line?:{revision?:unknown}}).line?.revision;if(typeof left==='number')ownSave.current={project_id:projectId,mode,from:line.revision,to:left};
    setData(was=>newerSnapshot(was,out));clearPending(request.event_id);if(request.action==='review'&&typeof request.version_id==='string')closeComposer(request.version_id);setNotice(success);return out;
   }
  }catch(e){setError((e as Error).message+(durable?' Check the original result before resubmitting.':''));return null;}
  finally{setBusy(false);saving.current=false;}
  return resend?send({},success,resend):null;
 }
 async function configure(e:React.FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);let shots:Shot[]=[];try{shots=JSON.parse(String(f.get('shots_json')||'[]')) as Shot[];}catch{shots=[];}
  // Each shot is sent with its own ID. Nothing is matched to a saved shot by its place in the list.
  const problems=shotListErrors(shots);if(problems.length){setError(problems[0]+'. Nothing was saved.');return;}
  await send({action:'configure',owner:f.get('owner'),speech_required:f.get('speech')==='yes',shots:shots.map(shot=>({id:shot.id,title:shot.title}))},(pilot?'Pilot plan':'Plan')+' saved. Changed inputs reopen affected approvals.');}
 async function identity(file:File){if(!file.size||file.size>100*1024*1024)throw new Error('Choose a non-empty review file under 100 MB');return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');}
 async function duration(file:File,mime=uploadMime(file)):Promise<number|null>{if(!/^(video|audio)\//.test(mime))return null;return new Promise((resolve,reject)=>{const el=document.createElement(mime.startsWith('video/')?'video':'audio'),url=URL.createObjectURL(file);const cleanup=()=>{clearTimeout(timer);URL.revokeObjectURL(url);el.removeAttribute('src');el.load()};const timer=setTimeout(()=>{cleanup();reject(new Error('Could not read media duration. Use a playable MP4 or audio file.'))},15000);el.onloadedmetadata=()=>{const value=Math.round(el.duration*1000);cleanup();if(Number.isSafeInteger(value)&&value>0)resolve(value);else reject(new Error('Media duration is unavailable'))};el.onerror=()=>{cleanup();reject(new Error('This browser could not open that media file'))};el.preload='metadata';el.src=url;});}
 // The owner's tap on the Lead card. It belongs to no commercial's record, so it is sent on its own and the page reads the line again after.
 async function chooseLead(personId:string|null):Promise<string>{
  try{
   const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'set_lead',project_id:projectId,mode:'pilot',event_id:newEventId(projectId),person_id:personId})});
   const out=await r.json().catch(()=>({})) as {error?:string;lead?:string|null};
   if(!r.ok)return out.error||'The lead was not changed. Try again.';
   await refresh();return personId?'Saved. '+(data?.people?.find(p=>p.id===personId)?.name||'They')+' leads this commercial now.':'Saved. You lead this commercial now.';
  }catch{return 'The lead was not changed. Check the connection and try again.';}
 }
 async function transfer(assetId:string,file:File,source=false){if(viewOnly){setError(delivered?DELIVERED_SAYS:VIEW_ONLY);return;}setBusy(true);try{const r=await sendBytes({projectId,kind:source?'source':'asset',id:assetId,validation:mode==='validation'},file,file.type||'text/plain',{fetch:(url,init)=>fetch(url,init)}),out=(r.json||{}) as {error?:string};if(r.status<200||r.status>=300)throw new Error(out.error||'Request could not be completed');const refreshed=await refresh();
  // Verified, then closed by its owner: the bytes are stored, so nothing asks for them again.
  if(!refreshed&&shut.current){setNotice((source?'Original source bytes verified and stored.':'Private file verified and stored.')+' This commercial was closed straight afterwards; the file is kept and returns when it is reopened.');return true;}
  if(!refreshed)throw new Error('Upload receipt received, but saved state could not be refreshed.');setNotice(source?'Original source bytes verified. Production gates are unchanged.':'Private file verified and saved. Review this exact version.');return true;}catch(e){setError((e as Error).message+(source?' The source record is saved. Restore the same original bytes.':' The version is saved. Choose the same file in Retry upload.'));return false;}finally{setBusy(false)}}
 async function upload(e:React.FormEvent<HTMLFormElement>,retry=false){e.preventDefault();const file=new FormData(e.currentTarget).get('file') as File;if(!file?.size||!step||mutationsBlocked)return;setBusy(true);setError('');try{const sha=await identity(file);if(retry){if(!version||sha!==version.hash)throw new Error('Choose the original file. Changed bytes require a new version.');await transfer(version.asset_id,file);return;}const mime=uploadMime(file),refusal=uploadRefusal(step.role,mime);if(refusal)throw new Error(refusal);const ms=await duration(file,mime),out=await send({action:'register',node_id:step.id,name:file.name,mime,sha256:sha,size_bytes:file.size,duration_ms:ms},'Version registered. Uploading its original file…');if(out?.version_id&&out.asset_id&&!out.committed){setVersionId(out.version_id);setWatching(out.version_id);address(step.id,out.version_id);await transfer(out.asset_id,file);}}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 async function uploadSource(file:File,metadata:Record<string,unknown>,retry?:SourceEvidence):Promise<string|null>{if(!file?.size||mutationsBlocked)return null;setBusy(true);setError('');try{const hash=await identity(file);if(retry){if(hash!==retry.hash||file.size!==retry.size)throw new Error('Changed source bytes require a new immutable record.');return await transfer(retry.id,file,true)?retry.id:null;}const result=await send({action:'record_source',...metadata,name:file.name,mime:sourceMime(file.name),sha256:hash,size_bytes:file.size},'Source identity saved; uploading original bytes…');return result?.source_id&&!result.committed&&await transfer(result.source_id,file,true)?result.source_id:null;}catch(error){setError((error as Error).message);return null;}finally{setBusy(false)}}
 // A note for the record on the exact version on screen. It sends nothing back and decides nothing.
 async function addNote(form:HTMLFormElement){if(!version)return;const f=new FormData(form),out=await send({action:'note',version_id:version.id,text:f.get('text'),blocking:f.get('blocking')==='on',start_ms:null,x:null,y:null},'Note saved on this exact version');if(out)form.reset();}
 // What a review rests on, read from one snapshot: the version that is current at the step, the state and the reasons the step gives, the notes still open on it
 // and the decisions already made on that version. The tap and the fresh read after a conflict are both read by this one function.
 const restsOn=(d:LineData,stepId:string)=>{const now=d.line.current[stepId];return {current_version_id:now,hash:d.line.versions.find(v=>v.id===now)?.hash,state:d.steps.find(s=>s.id===stepId)?.state||'',reasons:d.steps.find(s=>s.id===stepId)?.reasons||[],open_note_ids:d.line.notes.filter(n=>n.node_id===stepId&&!n.resolved_at).map(n=>n.id),decisions:d.line.decisions.filter(x=>x.version_id===now).map(x=>x.id)};};
 const available=useMemo(()=>Object.fromEntries((data?.assets||[]).map(a=>[a.id,a.available])),[data]);
 // A take held back under his likeness gate, and an option he has not picked, each stand beside the step: they have their row, their stored bytes and their
 // job, and were never the version at the step. A held-back take is covered until he asks to see it.
 const extras=extrasOf(line,version?.id),takes=mode==='pilot'&&(step?.role==='reference'||step?.role==='clip')?heldTakes(line,step.id,available):[],heldOn=heldTakeAt(takes,version?.id),heldShown=!!heldOn&&Object.prototype.hasOwnProperty.call(shownHeld,heldOn.id),putUp=current?putUpFrom(line,version?.id):null;
 const optionSet=mode==='pilot'&&step?.role==='reference'&&!heldOn?optionSetOf(line,step.id,version?.id):null,onOption=optionSet?.members.find(m=>m.id===version?.id)||null,strays=mode==='pilot'&&step?.role==='reference'?waitingOptions(line,step.id):[],strayOn=!onOption&&strays.some(v=>v.id===version?.id);
 // One tap decides the option he is looking at. An option that is not the version at the step is decided with a pick, which the server takes only while the step is not approved.
 const pickable=!!onOption&&!current&&!!optionSet?.decidable&&step?.state!=='approved'&&!withdrawn,decidable=current||pickable;
 // The earlier notes his approval would close, and what would still hold the approval once they are closed.
 const closes=line&&step&&version&&decidable?notesToClose(line,step.id,version.id):[],reasons=line&&step?reasonsAfterClosing(line,step.id,available,closes,step.reasons):[];
 const nameOf=(id:string)=>{const s=data?.steps.find(x=>x.id===id);if(!s)return id;const n=s.shot_id?(line?.shots.findIndex(x=>x.id===s.shot_id)??-1)+1:0;return n?'Shot '+n+' · '+(s.role==='clip'?'Clip':'Reference'):cellLabel(s);};
 // THE FINAL'S BIND ON ITS OWN PAGE. The assembly sent with the final on screen, while that export is the current final and
 // nothing is bound to it yet. The bar shows it with one Confirm tap, and its Approve becomes Bind and approve.
 const sentAssembly=line&&version&&step?.role==='final'&&current?proposedAssembly(line as unknown as BindLine,version.id):null;
 const itemWords=(item:{node_id:string;version_id:string|null;start_ms:number;duration_ms:number;trim_in_ms:number;transition_ms:number;gain_milli_db:number})=>nameOf(item.node_id)+' v'+(line?.versions.find(v=>v.id===item.version_id)?.number??'?')+' · '+item.start_ms/1000+' s for '+item.duration_ms/1000+' s'+(item.trim_in_ms?' · source in '+item.trim_in_ms/1000+' s':'')+(item.transition_ms?' · crossfade '+item.transition_ms/1000+' s':'')+(item.gain_milli_db?' · gain '+item.gain_milli_db/1000+' dB':'');
 // His Confirm, from the review bar or from Tools, Final cut: the assembly sent with the current final is saved, unless it already is the saved one, and that export is
 // bound to it. Both saves are his own. The answer is the snapshot the bind left, or null when it did not go through; the page has then said why.
 async function confirm():Promise<LineData|null>{
  const at=line?.current.final;if(!line||!at)return null;
  const out=await confirmAssembly(line as unknown as BindLine,at,(payload,said,again)=>send(payload,said,undefined,fresh=>again(fresh as unknown as {line:BindLine})) as unknown as Promise<{line?:BindLine}|null>);
  return out as unknown as SaveResult|null;
 }
 // One request approves the criteria he chose, which is every criterion of the step unless he asked for fewer, and closes the notes the button named.
 async function approve(scopes:string[]){
  if(!version||!step||!decidable||!data)return;
  // Bind and approve: while the final on screen came with its assembly and is not bound yet, his one tap binds it first and then approves it, two saves of his own.
  // When the bind does not go through, nothing is approved. The approval rests on what the bind left.
  let at:LineData=data;if(sentAssembly){const bound=await confirm();if(!bound)return;at=bound;}
  const exact=finalBinding(at.line,version.id),basis=restsOn(at,step.id),sent={version_id:version.id,hash:version.hash,state:basis.state,reasons:basis.reasons,closes_note_ids:closes,decisions:basis.decisions},stepId=step.id,final=step.role==='final',label=nameOf(stepId),id=version.id;
  // An option that is not the version at the step is approved with a pick: the server makes it the version there and takes the decision in the same save.
  const payload={action:'review',version_id:id,hash:version.hash,decision:'approved',scopes,note:'',watched_entire:watched,heard_audio:heard,...(exact?{final_binding:exact}:{}),...(closes.length?{closes_note_ids:closes}:{}),...(pickable?{pick:true}:{})};
  // Every approval but the final review can be taken back in one tap for half a minute, and each keeps its own half minute: approving the next file of a sweep never
 // ends the take-back of the one before. The half minute starts before the request leaves, so it is never longer than the server's own.
  const from=new Date().getTime(),out=await send(payload,mode==='validation'?'Test approval saved in the isolated validation workspace':(onOption?'Option '+onOption.letter+' approved':'Approved')+' for this exact version'+(closes.length?', and '+closes.length+' earlier note'+(closes.length===1?'':'s')+' closed':''),undefined,pickable?undefined:fresh=>resendAllowed(sent,restsOn(fresh,stepId))?payload:null);
  if(out&&!final)setTakeBacks(list=>[...list.filter(t=>t.version_id!==id),{version_id:id,step_id:stepId,label,from,until:from+TAKE_BACK_MS}]);
 }
 // One request carries the decision and every pin with its line.
 async function requestChanges(){
  const ready=composed(composer);if(!version||!step||!decidable||!ready||!data)return;const id=version.id,stepId=step.id,basis=restsOn(data,step.id),sent={version_id:version.id,hash:version.hash,state:basis.state,reasons:basis.reasons,closes_note_ids:[],decisions:basis.decisions};
  const keep=lessonsOn?composedLessons(composer):null,scope=composer.scope||'all';
  const payload={action:'review',version_id:version.id,hash:version.hash,decision:'changes_requested',scopes:[],note:ready.note,watched_entire:watched,heard_audio:heard,...(binding?{final_binding:binding}:{}),...(ready.marks.length?{marks:marksPayload(ready.marks)}:{}),...(pickable?{pick:true}:{})};
  const out=await send(payload,'Changes requested. Dependent work remains locked.',undefined,pickable?undefined:fresh=>resendAllowed(sent,restsOn(fresh,stepId))?payload:null);
  if(!out)return;closeComposer(id);
  // The decision is saved. A line he asked to keep as a lesson goes as a request of its own, so a lesson that is refused leaves the decision as it stands.
  if(keep?.count)await keepLessons('Changes requested.',lessonRefs(out,id,keep),scope);
 }
 // Each lesson is its own request, named by the note or the decision it comes from: the Site copies the words, so none are sent. One notice says what became of them.
 async function keepLessons(said:string,from:LessonFrom[],scope:'all'|'this'){
  const kept:number[]=[];let why=from.length?'':'its note could not be found in the saved decision';
  for(const one of from){const out=await send({action:'add_lesson',from:one,scope},said),n=out?.n;if(out&&typeof n==='number')kept.push(n);else{why=(lastRefused.current as Refused|null)?.text||'the save could not be confirmed';break;}}
  // The one notice says why a lesson was not kept, so the banner does not say it a second time.
  if(why)setRefused(null);setNotice(lessonNotice(said,kept,why));
 }
 // "Make this a lesson" on a note he already wrote, and the panels of Tools: the same save, with the notice naming the lesson that was kept.
 const lessonSend=async(payload:Record<string,unknown>,success:string)=>{const out=await send(payload,success),n=out?.n;if(out&&payload.action==='add_lesson'&&typeof n==='number')setNotice('Lesson '+n+' kept.');return out;};
 // A SHOT CARD is approved or sent back by its own request. Approving it approves no step: it lets the session's own check open the stills the card asks for.
 async function approveCard(){
  const card=cardHere?.current;if(!card||!step?.shot_id||cardRead.status!=='ready')return;const shot=step.shot_id,stepId=step.id,label=nameOf(stepId).replace(/ · Reference$/,'')+' · Card',n=stills;
  const from=new Date().getTime(),out=await send(decideCardRequest(shot,card,'approved',{stills:n!==card.stills?n:null}),'Card approved. No step was approved. After '+TAKE_BACK_MS/1000+' s the session may buy '+opensWords(card,n)+'.');
  if(out)setTakeBacks(list=>[...list.filter(t=>t.version_id!==card.id),{version_id:card.id,step_id:stepId,label,from,until:from+TAKE_BACK_MS,card:{shot_id:shot,sha256:card.sha256}}]);
 }
 async function requestCardChanges(){
  const card=cardHere?.current,lines=cardLines(cardComposer);if(!card||!step?.shot_id||!lines)return;const scope=cardComposer.scope,key=faceKey,said='Changes requested on the card. The session sends a revised one.';
  const out=await send(decideCardRequest(step.shot_id,card,'changes_requested',{lines}),said);if(!out)return;
  setCardDraft(state=>state.key===key?{key:'',value:EMPTY_CARD_COMPOSER}:state);
  const id=typeof out.decision_id==='string'?out.decision_id:'',keep=lessonsOn?lines.flatMap((l,i)=>l.lesson?[{card_decision_id:id,line:i}]:[]):[];
  if(keep.length)await keepLessons(said,id?keep:[],scope);
 }
 // The take-back that was tapped is the one sent: the one for the version on screen from the bar, or the one the pill names.
 async function takeBackApproval(taken:TakeBack){
  if(new Date().getTime()>=taken.until){setTakeBacks(list=>list.filter(t=>t.version_id!==taken.version_id));return;}
  const said='Approval taken back. '+taken.label+' waits on you again.',out=await send(taken.card?decideCardRequest(taken.card.shot_id,{id:taken.version_id,sha256:taken.card.sha256},'withdrawn'):{action:'withdraw_approval',version_id:taken.version_id},said);
  if(out){setTakeBacks(list=>list.filter(t=>t.version_id!==taken.version_id));const again=reopenedWords(out);if(again)setNotice(said+' '+again);}
 }
 // Each offer ends when its own time is up, wherever he is by then. A bar drawn later has nothing to offer.
 useEffect(()=>{if(!takeBacks.length)return;const timer=setTimeout(()=>setTakeBacks(list=>list.filter(t=>t.until>Date.now())),Math.max(0,Math.min(...takeBacks.map(t=>t.until))-Date.now()));return()=>clearTimeout(timer);},[takeBacks]);
 // The approval of a draft that a final now stands over. The server takes it while that final is not approved; an earlier server refuses it in its own sentence.
 async function takeBackDraft(){if(!version||!draftUnderFinal(line,step,version.id))return;const said='Approval of the draft taken back. No final can be made from it until a draft is approved again.',out=await send({action:'withdraw_approval',version_id:version.id},said),again=out?reopenedWords(out):'';if(again)setNotice(said+' '+again);}
 // A source note goes to the file held on screen, never to a default worked out again.
 async function addSourceNote(){if(!sourceRecord||sourceRecord.id!==sourceId)return;const out=await send({action:'source_note',source_id:sourceRecord.id,hash:sourceRecord.hash,text:draft,at_ms:at},'Source feedback saved on these exact bytes. No production approval was created.');if(out)clearSavedDraft(reviewKey,draft);}
 // An imported file is put up at a step by pointer: its stored bytes become a new version there, with no second upload and no decision.
 // The page then goes to that step and that exact version.
 async function placeExisting(payload:Record<string,unknown>,label:string):Promise<boolean>{
  const node=String(payload.node_id||''),out=await send(payload,'Put up at '+label+' as a new version. No decision was made.');if(!out?.version_id)return false;
  setSweep(null);setNodeId(node);setVersionId(out.version_id);setWatching(out.version_id);setView('production');setPanel('');setMapOpen(false);address(node,out.version_id);return true;
 }
 // Comparing a clip with the one before it: the other version opens paused at the moment he was on. Nothing plays by itself.
 const seek=useRef<{id:string;at:number}|null>(null);
 function openAtMoment(id:string){const el=mediaRef.current;if(el){el.pause();seek.current={id,at:el.currentTime||0};}chooseVersion(id);}
 function mediaLoaded(el:HTMLMediaElement){
  const want=seek.current;if(want&&want.id===version?.id){seek.current=null;if(Number.isFinite(el.duration)&&want.at>0){try{el.currentTime=Math.min(want.at,Math.max(0,el.duration-.05));}catch{/* The file opens at its start. */}}}
  const actual=el.duration*1000,expected=version?.duration_ms;
  if(expected===null||expected===undefined||!Number.isFinite(actual)||Math.abs(actual-expected)>Math.max(250,expected*.01)){setLoaded(false);setMediaProblem(true);setWatched(false);setHeard(false);setError('Playback duration does not match this version. Upload a new version using the actual file metadata before approving.');return;}
  setLoaded(true);
 }
 // The owner changed the stage from this tab: show it at once and reread what that stage opens.
 function applyRollout(status:RolloutStatus){setClosed(was=>was?status:was);void refresh();}
 const source=asset?.playback_url?asset.playback_url+'&reload='+mediaNonce:undefined;
 // The bar across the top, read from the gate. Null while the gate cannot be read for this line; the earlier progress bar is drawn then.
 const railView=useMemo(()=>data?railOf(data):null,[data]),rail=railView?.rail||null;
 // Stored files are put up at a step at the review stage of the real workspace only: the server refuses a placement from the test workspace.
 const canPlace=stage==='review'&&mode==='pilot',placeOpens=railView?.opens||{};
 // A step the rail reads as locked says so wherever it has no file, with what opens it.
 const lockedWords=step&&rail?.cells.find(c=>c.id===step.id)?.look==='locked'?placeOpens[step.id]||'Locked':null;
 // What waits on him: the steps the rail reads as his move, the Reference steps whose shot card waits, and the steps a session's open question stands on. A
 // question is counted for itself, beside whatever else its step holds. A step that is his move for its card alone holds no file to decide.
 const cardWords=useMemo(()=>mode==='pilot'&&!intake&&line?cardWordsFor(line,line.shots):{},[line,mode,intake]),stepOrder=(data?.steps||[]).map(s=>s.id),inOrder=(ids:readonly string[])=>stepOrder.filter(id=>ids.includes(id));
 const cardWaitingIds=inOrder(Object.keys(cardWords).filter(id=>cardWords[id]==='waiting')),awaiting=railView?.awaiting,cardOnly=awaiting?cardWaitingIds.filter(id=>!awaiting.includes(id)):[];
 const railWaiting=rail?rail.cells.filter(c=>c.whose_move==='owner').map(c=>c.id):(data?.steps.filter(s=>s.state==='review').map(s=>s.id)||[]),fileWaitingIds=railWaiting.filter(id=>!cardOnly.includes(id));
 const asked=atReview?openAsks(asks):[],askStepIds=asked.map(ask=>askStep(ask,data?.steps||[]));
 const waitingIds=inOrder([...railWaiting,...cardWaitingIds,...askStepIds]),waitingCount=intake||delivered||mode==='validation'?0:inOrder([...railWaiting,...cardWaitingIds]).length+asked.length;
 // Several waiting stills, or several waiting clips, are gone through one after another: the same screen and the same bar, with a count and two arrows.
 // The step's ID goes to sweepNext as a plain string: the hooks lint follows any other value handed to a function of another module.
 const motionEndcard=!!line?.versions.find(v=>v.id===line.current.endcard)?.mime.startsWith('video/'),sweepExcluded=motionEndcard?[...cardOnly,'endcard']:cardOnly;
 const sweep=sweepState&&!(motionEndcard&&sweepState.kind==='still'&&sweepState.ids.includes('endcard'))&&!intake&&shownView==='production'&&step&&sweepState.ids.includes(step.id)?sweepState:null,sweepWaiting=sweep?.kind==='card'?cardWaitingIds:fileWaitingIds,sweepTo=sweep&&step?sweepNext(sweep,sweepWaiting,String(step.id)):null,runs=sweepRuns(intake?null:rail,sweepExcluded);
 // The next thing that waits on him after the step on screen, in the order of the bar, going round once.
 const elsewhere=waitingIds.filter(id=>id!==step?.id),nextId=intake?undefined:sweepTo||elsewhere.find(id=>stepOrder.indexOf(id)>stepOrder.indexOf(step?.id||''))||elsewhere[0],upNext=nextId?{label:nameOf(nextId),left:elsewhere.length,...(sweep&&sweepTo?{title:'Next '+sweepNoun(sweep.kind),place:sweepPlace(sweep,sweepTo)}:{})}:null;
 // A step is gone through with the others of its kind: the cards that wait, where its card waits, and otherwise the stills or the clips.
 const sweepFor=(id:string)=>(cardWaitingIds.includes(id)?startCardSweep(cardWaitingIds,id):null)||startSweep(rail,id,sweepExcluded);
 const goWaiting=(id:string)=>chooseStep(id,sweep?.ids.includes(id)?sweep:sweepFor(id));
 const offered=!sweep&&step?(onCard?startCardSweep(cardWaitingIds,step.id):startSweep(intake?null:rail,step.id,sweepExcluded)):null;
 // What was spent and what became of it, and the caps he has set. Figures are shown where they are known and never feed a decision.
 const spend=useSpend(data),caps=mode==='pilot'?activeCaps(line):[],capHere=capLeft(spend,caps,step?.id);
 // Holds he has set. A hold stops sessions only, so nothing else on this page reads it.
 const holds=mode==='pilot'&&!intake?activeHolds(line):[],held=heldSteps(holds,(data?.steps||[]).map(s=>s.id)),holdHere=holdOn(holds,step?.id);
 const shortcuts:MapShortcut[]=[...(cardWaitingIds.length>=2?[{icon:'layers',label:sweepOffer('card',cardWaitingIds.length),detail:'One after another',at:'top' as const,onGo:()=>chooseStep(cardWaitingIds.includes(step?.id||'')?step!.id:cardWaitingIds[0],{kind:'card' as const,ids:cardWaitingIds})}]:[]),...(Object.keys(runs) as FileKind[]).filter(kind=>runs[kind].length>=2).map(kind=>({icon:'layers',label:sweepOffer(kind,runs[kind].length),detail:'One after another',at:'top' as const,onGo:()=>chooseStep(runs[kind].includes(step?.id||'')?step!.id:runs[kind][0],{kind,ids:runs[kind]})})),...(mode==='pilot'&&!intake&&data?[{icon:'hold',label:'Holds',detail:holds.length?holds.length+' in place':'Stop sessions placing files',at:'foot' as const,onGo:()=>setPanel('hold')}]:[])];
 // The account meter is given a clock that is never older than the data on screen.
 const meterNow=meterClock(now,data?.server_time),readings=(data as (LineData&{account_readings?:Reading[]})|null)?.account_readings;
 const meterRows=useMemo(()=>data&&mode==='pilot'?meterFor(DEFAULT_ACCOUNTS,Array.isArray(readings)?readings:[],meterNow):[],[data,mode,readings,meterNow]);
 const meterNone=meterRows.filter(r=>r.no_reading).length,meterOld=meterRows.filter(r=>!r.no_reading&&(r.reset_passed||r.freshness==='stale')).length,meterFlag=meterRows.length>0&&meterNone===meterRows.length?'no readings yet':meterOld?meterOld+' old reading'+(meterOld===1?'':'s'):'';
 const kind=!version?'none':version.mime.startsWith('image/')?'image':version.mime.startsWith('video/')?'video':version.mime.startsWith('audio/')?'audio':'document';
 // A script kept as text is read in place. A PDF, or a text file too large to read comfortably, is opened beside the page.
 const reads=kind==='document'&&!!version&&readsInPlace(version.mime,version.size);
 const previous=version&&!heldOn?versions.filter(v=>v.number<version.number&&!extrasOf(line,v.id)?.beside).at(-1):undefined,previousUrl=data?.assets.find(a=>a.id===previous?.asset_id)?.playback_url||null,holdable=kind==='image'&&!!previous?.mime.startsWith('image/')&&!!previousUrl;
 // The version a whole-frame adjustment was made from: its number, whether his last word on it was an approval, and whether Hold to compare shows it.
 const adjustedVersion=inspection?.operation==='deterministic_adjustment'?versions.find(v=>v.id===inspection.target.version_id&&v.hash===inspection.target.sha256):undefined;
 const adjustedFrom=adjustedVersion?{number:adjustedVersion.number,approved:line?.decisions.filter(d=>d.version_id===adjustedVersion.id).at(-1)?.decision==='approved',comparable:holdable&&previous?.id===adjustedVersion.id}:null;
 // The clip a still was lifted from, or an end card started on: its shot, its number, when he approved it, and whether it stands approved at its step now.
 const liftedVersion=inspection?.operation==='frame_from_clip'||inspection?.operation==='endcard_from_frame'?line?.versions.find(v=>v.id===inspection.source_clip.version_id&&v.hash===inspection.source_clip.sha256&&v.node_id===inspection.source_clip.step_id):undefined;
 const liftedStep=liftedVersion?data?.steps.find(s=>s.id===liftedVersion.node_id):undefined;
 const liftedFrom=liftedVersion&&liftedStep?{shot:line?.shots.find(s=>s.id===liftedStep.shot_id)?.title||liftedStep.title,number:liftedVersion.number,approved_at:[...(line?.decisions||[])].reverse().find(d=>d.version_id===liftedVersion.id&&d.decision==='approved'&&!setAside(d))?.created_at||null,standing:liftedStep.state==='approved'&&line?.current[liftedStep.id]===liftedVersion.id}:null;
 // Two versions that both play can be compared at one moment.
 const timedPair=!!version&&!!previous&&/^(video|audio)\//.test(version.mime)&&/^(video|audio)\//.test(previous.mime);
 const previousSaid=previous?[...(line?.decisions||[])].reverse().find(d=>d.version_id===previous.id&&d.decision==='changes_requested'&&d.note&&!setAside(d)):undefined,previousNote=previous?previousSaid?.note||notes.filter(n=>n.version_id===previous.id).at(-1)?.text||null:null;
 // His open notes from earlier versions of this step stay in view on the new one, each with the producer's word that it was addressed where the candidate says so.
 const earlierOpen=line&&step&&version?earlierOpenNotes(line,step.id,version.id):[];
 const earlier:EarlierNote[]=earlierOpen.map((n,i)=>({id:n.id,number:i+1,text:n.text,where:n.x!==null?'pinned':n.start_ms!==null?'at '+fmt(n.start_ms):'',version:line?.versions.find(v=>v.id===n.version_id)?.number??null,addressed:!!record?.addresses.includes(n.id),must_fix:n.blocking}));
 const madeFrom=(record?.inputs||[]).flatMap(input=>{const from=line?.versions.find(v=>v.node_id===input.node_id&&v.hash===input.sha256),made=data?.steps.find(s=>s.id===input.node_id);if(!from||!made)return [];return [{label:input.node_id===step?.id?'Draft':made.role==='reference'?'Reference':cellLabel(made),number:from.number,words:line?.current[input.node_id]===from.id&&made.state==='approved'?'You approved it.':input.node_id===step?.id?'The draft this final was made from.':'',thumb:from.mime.startsWith('image/')?data?.assets.find(a=>a.id===from.asset_id)?.playback_url||null:null}];});
 // A still lifted from a clip's frame was made from that clip: it stands first, with the frame named.
 if(liftedVersion&&liftedStep&&liftedFrom&&(inspection?.operation==='frame_from_clip'||inspection?.operation==='endcard_from_frame'))madeFrom.unshift({label:cellLabel(liftedStep),number:liftedVersion.number,words:(inspection.operation==='frame_from_clip'?'This still is its ':'This end card starts on its ')+frameWords(inspection)+'.'+(liftedFrom.standing?' You approved it.':''),thumb:null});
 const lastApproval=step?.state==='approved'&&version&&current?[...(line?.decisions||[])].reverse().find(d=>d.version_id===version.id&&d.decision==='approved'&&!setAside(d)):undefined,draftOnly=step?.role==='clip'&&record?.tier==='draft';
 const approvedSet=step?.state==='approved'&&version&&current&&optionSet&&onOption&&lastApproval?.actor===viewerId?approvedSetWords(line,optionSet,version.id,whenWords(lastApproval.created_at,now)):'';
 // Who approved, by name: you, a person the owner lists, or the owner. A session's or the release's own record reads as on record.
 const approverWords=(actor:string)=>actor===viewerId?'you':data?.people?.find(p=>p.id===actor)?.name||(/^(session|release|tsdpl-link|rollout):/.test(actor)?'on record':person?'The owner':'on record');
 const approvedInfo=step?.state==='approved'&&version&&current?{words:approvedSet||(draftOnly?'Draft approved':'Approved')+(lastApproval?' · '+approverWords(lastApproval.actor)+' · '+whenWords(lastApproval.created_at,now):''),draft:!!draftOnly}:null;
 // CONTRACT C. Where his decision on the version on screen has got to, from the delivery block of the snapshot and from what is heard of the relay: this browser's
 // own relay note, read every five seconds, and the two times the Site keeps. Said only in the real workspace at review, on a current version that stands approved or
 // sent back, and on a session's current version whose approval he took back: the take-back is the last word on it, and the line then leads with "Taken back".
 const sentBack=sentBackHere(line,step,current?version?.id:undefined),tracked=mode==='pilot'&&stage==='review',serverNow=Date.parse(data?.server_time||'');
 // A Site that records delivery notes its relay three times a minute, and there a relay not seen for 60 seconds is closed. An older Site is given its slower pace.
 const block=useMemo(()=>readDelivery((data as (LineData&{delivery?:unknown})|null)?.delivery),[data]),heardOfRelay=(data as (LineData&{relay?:unknown})|null)?.relay,pace=relayPace(block),quiet=relayQuiet(heardOfRelay,data?.server_time,relayNote.beat,relayNote.at,pace);
 // A decision he undid is read nowhere, and one a session relayed has no delivery line: the card beside the file says who sent it back, and there is nothing of his to deliver.
 const lastHere=tracked&&line&&version&&current&&!withdrawn?line.decisions.filter(d=>d.version_id===version.id&&!setAside(d)).at(-1):undefined,decidedHere=lastHere&&!lastHere.relayed&&(approvedInfo||sentBack||(lastHere.decision==='withdrawn'&&record?.via==='relay'))?lastHere:undefined;
 // REOPEN ON HIS WORD. The relayed decision that stands on the current version, for the card beside the file. Only in the real workspace at review, where it can be undone.
 const relayedHere=tracked&&current&&version&&!withdrawn?relayedOn(line,version.id):null;
 // What sessions did on his word in their chats, shown to him only, newest first, each with one Undo where it can be put back.
 const actsHere=mode==='pilot'&&!person?actsShown(data?.acts,now):[];
 // A shot-list change a session made on his word: on every review page for two days until he taps OK, and in Settings while it stands.
 const planStanding=mode==='pilot'?standingPlanChange(line):null,planHere=mode==='pilot'&&stage==='review'?freshPlanChange(line,now,dismissedPlans):null;
 // HIS UNDO. While the relayed decision he undid is the newest record on this version, the line is drawn from the undo itself: the older decision that stands
 // again was carried and read long ago, and said of it the line would claim the session knows what it may not have been told yet.
 const undoneHere=tracked&&line&&version&&current&&!withdrawn?undoneLast(line,version.id):null;
 const deliveryHere=undoneHere&&line?undoneLine(undoneHere,line,block,data?.audit,quiet,serverNow,relaySilentSince(heardOfRelay,undoneHere.at,pace)):decidedHere&&line?followedLine(decidedHere,deliveryLine(progressOf(decidedHere,line,record?.via==='relay',block,data?.audit),quiet,serverNow,relaySilentSince(heardOfRelay,decidedHere.created_at,pace))):null;
 // The newest decision of the commercial, for the bar across the top. One that is not delivered is also said in the bar of whatever step is on screen.
 const news=tracked&&line?newestDelivery(line,block,data?.audit,quiet,serverNow,nameOf,step?.id,heardOfRelay):null,saidInBar=deliveryHere||(news?.state==='closed'?news:null);
 const barDelivery=saidInBar?{state:saidInBar.state,text:saidInBar.text,href:'/production-line/relay?project_id='+encodeURIComponent(projectId),target:'tsdpl-relay-'+projectId}:null;
 // A question from a session stands on the step it names. After his tap the card says what he answered and, in the words a decision gets, where that has got to:
 // read by the session once its tool has printed it, and undelivered only where no relay has asked since. An answer moves no revision, so "in the session's
 // folder" is never claimed for one.
 const askSeen=(ask:Ask)=>block?.seen.get(ask.ask_id)??block?.seen.get('ask:'+ask.ask_id)??null,asksHere=tracked&&data?asksAt(asks,step?.id,data.steps,serverNow,ask=>askSeen(ask)!==null):[];
 const askSaid=(ask:Ask)=>{if(!ask.answer)return null;const said=deliveryLine({session:true,carried:false,carried_at:null,seen_at:askSeen(ask),unsure:true},quiet,serverNow,relaySilentSince(heardOfRelay,ask.answer.at,pace));return {text:said.text,care:said.state==='closed'};};
 // A decision that is saved and not yet shown as carried is looked for again every five seconds for its first minute, so the line moves on while he is still looking at
 // it. Only where the Site records delivery, and never for an old decision.
 const chase=block&&deliveryHere?.state==='saved'&&record?.via==='relay'&&decidedHere&&serverNow-Date.parse(decidedHere.created_at)<120000?decidedHere.id:'';
 useEffect(()=>{if(!chase)return;let turns=0;const timer=setInterval(()=>{if(++turns>12)clearInterval(timer);else if(document.visibilityState==='visible')void refresh();},5000);return()=>clearInterval(timer);},[chase,refresh]);
 // The bar across the top is handed the bar and the figures the rules work out, and the address of each file's picture: the snapshot's own, and none for a file whose bytes are not stored.
 const fileUrl=(assetId:string)=>data?.assets.find(a=>a.id===assetId)?.playback_url||'',worked=useMemo(()=>railMore(data,RULES,()=>'',null),[data]);
 // FRAMES. On a commercial moved to Frames: the strip of 3D frames beside stills, the 3D frame beside the still on screen (and the still
 // beside its 3D frame), and his one-tap shot changes with their Undo. On any other commercial none of this is drawn.
 const framed=!!line&&framesOn(line),barRead=framed?readBar((worked as {bar?:unknown}).bar):null;
 const tilesBy=(list:{shot_id:string;step_id:string;look:string;state_words:string;version_id:string|null;asset_id:string|null}[]|undefined)=>Object.fromEntries((list||[]).map(t=>[t.shot_id,{step_id:t.step_id,look:t.look,words:t.state_words,version_id:t.version_id,asset_id:t.asset_id}]));
 const pairStep=framed&&step?.shot_id&&(step.role==='reference'||step.role==='frame')?step.shot_id+(step.role==='reference'?':frame':':reference'):null;
 const pairVersion=pairStep&&line?line.versions.find(v=>v.id===line.current[pairStep]&&v.node_id===pairStep):undefined,pairUrl=pairVersion?fileUrl(pairVersion.asset_id):'',pairCell=pairStep?rail?.cells.find(c=>c.id===pairStep):undefined;
 const tapShot=async(op:Record<string,unknown>,words:string)=>{const out=await send({action:'tap_plan',op},'');const id=(out as unknown as {change_id?:unknown}|null)?.change_id;if(typeof id==='string')setTapUndo({id,words});return !!out;};
 useEffect(()=>{if(!tapUndo)return;const timer=setTimeout(()=>setTapUndo(null),TAP_UNDO_MS);return()=>clearTimeout(timer);},[tapUndo]);
 const shotIndex=step?.shot_id?(line?.shots.findIndex(s=>s.id===step.shot_id)??-1):-1,stepTitle=step?(shotIndex>=0?nameOf(step.id):step.title):'Review workspace',stepSub=shotIndex>=0?line?.shots[shotIndex]?.title:undefined;
 // The current still of the shot before and of the shot after, beside the file, for continuity. Each leads to that shot's reference and its exact version.
 const neighbours=neighboursOf(line?.shots||[],step?.shot_id,shotId=>{const now=line?.versions.find(v=>v.id===line.current[shotId+':reference']);return now?{version_id:now.id,thumb:now.mime.startsWith('image/')?data?.assets.find(a=>a.id===now.asset_id)?.playback_url||null:null}:null;},(stepId,versionId)=>addressFor({project_id:projectId,step:stepId,version:versionId,validation:mode==='validation'}));
 // BESIDE THE FILE. Each part is there only when it has something to show: the real photos, the shot card, his lessons with the session's answers, the
 // likeness panel as the session reports it, and the spend guard's record. On the card itself the lessons are a row of the sheet and the photos sit by the names.
 const viaRelay=record?.via==='relay',answers=onCard?cardRead.body?.lessons||null:extras?.lessons||null,sameCard=!!extras?.card_sha256&&extras.card_sha256===shotCard?.current?.sha256?cardRead.body?.lessons||null:null;
 // A gap is drawn only where an answer was owed: on a card or a session's file made after he began sending his lessons to this commercial's session.
 const owed=onCard?cardRead.status==='ready'&&(!!answers||!!rules.lessons):!!version&&viaRelay&&(!!answers||(!!rules.lessons?.since&&version.created_at>=rules.lessons.since));
 const checks=lessons&&owed&&step?lessonChecks(lessons,projectId,onCard?'card':step.role,answers,onCard?null:sameCard,onCard?shotCard?.current?.placed_at||null:version?.created_at||null):[],lessonSum=checks.length?lessonsSummary(checks):null;
 const photos=useMemo(()=>mode==='pilot'?photosOf(data):[],[data,mode]),photoAt=photos.find(item=>item.id===photo.id)||photos[0]||null,canCompare=!onCard&&(kind==='image'||kind==='video')&&!!source&&(!heldOn||heldShown);
 const cardNumber=extras?.card_sha256&&step?.shot_id?cards[step.shot_id]?.versions.find(v=>v.sha256===extras.card_sha256)?.number??null:null,likeness=viaRelay?likenessWords(extras?.likeness||null,rules):null,guardLines=guardRecordWords(viaRelay?extras:null,cardNumber),mediaLines=viaRelay&&extras&&version?mediaClaimWords(extras.raw,line?.versions.filter(v=>v.node_id===version.node_id)||[]):[];
 // Open card, from beside a still or a clip: the shot's Reference step, on its card.
 const openCard=()=>{if(!step?.shot_id||!shotCard?.current)return;const ref=step.shot_id+':reference';setFaceState({key:ref+'|'+shotCard.current.id,face:'card'});if(step.id!==ref)chooseStep(ref);};
 const parts:StripPart[]=onCard||!version||!step||(!!heldOn&&!heldShown)?[]:[
  ...(photos.length&&['reference','clip','final'].includes(step.role)?[{id:'photos',chip:'Real photos '+photos.length,title:'Real photos',body:<RealPhotos photos={photos} picked={photoAt?.id||''} onPick={id=>setPhoto(was=>({...was,id}))} side={photo.side&&canCompare} onSide={canCompare?side=>setPhoto(was=>({...was,side})):undefined}/>}]:[]),
  ...(shotCard?.current&&(step.role==='reference'||step.role==='clip')?[{id:'card',chip:'Card v'+shotCard.current.number,title:cardStandsWords(shotCard,viewerId),body:<CardBeside state={shotCard} read={cardRead} viewer={viewerId} onOpen={openCard}/>}]:[]),
  ...(lessonSum?[{id:'lessons',chip:lessonSum.chip,care:lessonSum.open,title:'Lessons · what the session says',body:<LessonsSaid checks={checks}/>}]:[]),
  ...(likeness?[{id:'likeness',chip:'Likeness '+(worstMean(extras?.likeness||null,fineGate(rules.likeness?.min))||'· nobody real'),care:likeness.care,title:'Likeness panel',body:<SaidLines label="Likeness panel" lines={[likeness]}/>}]:[]),
  ...(guardLines.length?[{id:'guard',chip:extras?.no_guard_record?'No guard record':guardLines.some(l=>l.care)?'Prompt differed':'Guard record',care:guardLines.some(l=>l.care),title:'Spend guard',body:<SaidLines label="Spend guard" lines={guardLines}/>}]:[]),
  ...(mediaLines.length?[{id:'media',chip:mediaLines[0].text.startsWith('Narration')?'Narration only':'Upscaled',care:mediaLines.some(l=>l.care),title:'What the measuring script found',body:<SaidLines label="What the measuring script found" lines={mediaLines}/>}]:[])];
 const firstParts=parts.filter(part=>part.id==='photos'||part.id==='card'),lastParts=parts.filter(part=>part.id!=='photos'&&part.id!=='card');
 // Side by side on a desk: the frame is shared with the real photo he picked, or with the other options of the set. On a phone the photo is swapped in while he holds.
 const sideOptions=optionSide&&optionSet&&onOption&&kind==='image'?optionSet.members.filter(m=>m.id!==version?.id&&m.mime.startsWith('image/')):[],sidePhoto=photo.side&&canCompare&&photoAt&&!sideOptions.length?photoAt:null,paired=!!pairStep&&!sidePhoto&&!sideOptions.length,split=!!sidePhoto||sideOptions.length>0||paired;
 // On Frames the shot's 3D frame stands beside its still, and the still beside its 3D frame: above it on a phone, to its left on a wide screen.
 const pairWhat=step?.role==='reference'?'3D frame':'Still',pairFigure=paired&&pairStep?<figure className="lg-frame lg-rv-side lg-rv-pair">{pairUrl?<img className="lg-media" src={pairUrl} alt={pairWhat+' of this shot'}/>:<span className="lg-rv-sidenone">{step?.role==='reference'?'No 3D frame yet':'No still yet'}</span>}<figcaption><button type="button" className="lg-link" onClick={()=>chooseStep(pairStep)}>{pairWhat+(pairVersion?' v'+pairVersion.number:'')+(pairCell?' · '+cellWords(pairCell):'')}</button></figcaption></figure>:null;
 const sideFigures=<>{pairFigure}{sidePhoto&&<figure className="lg-frame lg-rv-side">{/* Private source stays on its authenticated route. */}<img className="lg-media" src={sidePhoto.url} alt={'Real photo: '+sidePhoto.name}/><figcaption>Real photo · {sidePhoto.name}</figcaption></figure>}{sideOptions.map(m=>{const url=fileUrl(m.asset_id);return <figure className="lg-frame lg-rv-side" key={m.id}>{url?<img className="lg-media" src={url} alt={'Option '+m.letter}/>:<span className="lg-rv-sidenone">Option {m.letter} has no stored file</span>}<figcaption><button type="button" className="lg-link" onClick={()=>chooseVersion(m.id)}>Show option {m.letter}</button></figcaption></figure>;})}</>;
 const heldPhoto=photo.hold&&canCompare&&photoAt?<img className="lg-media lg-rv-heldphoto" src={photoAt.url} alt={'Real photo: '+photoAt.name}/>:null;
 const swipe=useRef<number|null>(null);
 const ratio=shape.key===version?.id?shape.ratio:16/9,frameStyle={'--lg-ar':String(ratio)} as React.CSSProperties,sized=(w:number,h:number)=>{if(version&&w>0&&h>0)setShape({key:version.id,ratio:w/h,w,h});};
 // A file that finished loading before this page took over the server's markup has already fired its event, so what the element holds is read once here.
 // It runs after the reset above, for the same version, and goes through the same checks as the event would have.
 useEffect(()=>{
  const el=mediaRef.current,img=stillRef.current;if(shownView!=='production')return;
  if(el&&el.readyState>=2){mediaLoaded(el);if(el instanceof HTMLVideoElement)sized(el.videoWidth,el.videoHeight);}else if(img&&img.complete&&img.naturalWidth>0){setLoaded(true);sized(img.naturalWidth,img.naturalHeight);}
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[onScreen,mediaNonce]);
 // A tap on the picture drops a pin and opens the request for changes it belongs to.
 const place=(e:React.MouseEvent<HTMLImageElement>)=>{if(!decidable||withdrawn||!loaded||compare)return;const r=e.currentTarget.getBoundingClientRect(),unit=(v:number)=>Math.min(1,Math.max(0,v));setComposer(placeSpot(composer,{x:unit((e.clientX-r.left)/r.width),y:unit((e.clientY-r.top)/r.height)}));};
 // A version in a list is named for what it is. One that stands beside its step was never the version there, so it is never called historical.
 const versionLabel=(v:Version)=>{const take=heldTakeAt(takes,v.id),x=take?null:extrasOf(line,v.id),letter=x?.option&&step?optionSetOf(line,step.id,v.id)?.members.find(m=>m.id===v.id)?.letter:'';
  return take?heldLabel(take)+' · '+v.name:'v'+v.number+' · '+v.name+(v.id===line?.current[step?.id||'']?' · current':x?.beside==='alternate'?' · option'+(letter?' '+letter:'')+' on record':' · historical');};
 const openNote=(id:string)=>{setPanel('history');requestAnimationFrame(()=>document.getElementById('note-'+id)?.scrollIntoView({behavior:'smooth',block:'center'}));};
 // On a script a note has no place on the page. It is listed beside the text as his words alone.
 const wordNotes=version?notes.filter(n=>n.version_id===version.id):[];
 const pinAt=(x:number,y:number)=>({left:x*100+'%',top:y*100+'%'}),below=(y:number)=>y<.12?' is-below':'';
 const savedPins=version?notes.filter(n=>n.version_id===version.id&&n.x!==null&&n.y!==null):[],oldPins=earlier.filter((_,i)=>earlierOpen[i].x!==null&&earlierOpen[i].y!==null),heldPins=previous?notes.filter(n=>n.version_id===previous.id&&n.x!==null&&n.y!==null):[];
 const pins=compare?heldPins.map((n,i)=><button type="button" key={n.id} className={'lg-pin is-old'+below(n.y!)} style={pinAt(n.x!,n.y!)} aria-label={'Your note on version '+previous?.number+': '+n.text} onClick={()=>openNote(n.id)}><span>{i+1}</span></button>)
  :composer.open?<>{composer.marks.map((m,i)=>m.spot&&'x' in m.spot?<button type="button" key={i} className={'lg-pin is-set'+below(m.spot.y)} style={pinAt(m.spot.x,m.spot.y)} aria-label={'Pin '+(i+1)+': '+m.text} title={m.text}><span>{i+1}</span></button>:null)}{composer.spot&&'x' in composer.spot&&<button type="button" className={'lg-pin'+below(composer.spot.y)} style={pinAt(composer.spot.x,composer.spot.y)} aria-label={'Pin '+(composer.marks.length+1)+', new'}><span>{composer.marks.length+1}</span></button>}</>
  :<>{savedPins.map((n,i)=><button type="button" key={n.id} className={'lg-pin is-set'+below(n.y!)} style={pinAt(n.x!,n.y!)} aria-label={'Pin '+(i+1)+': '+n.text} title={n.text} onClick={()=>openNote(n.id)}><span>{i+1}</span></button>)}{EARLIER_PINS_AT_REST&&oldPins.map(n=>{const from=earlierOpen[n.number-1];return <button type="button" key={n.id} className={'lg-pin is-old'+below(from.y!)} style={pinAt(from.x!,from.y!)} aria-label={'Your note on version '+(n.version??'')+': '+n.text+(n.addressed?'. The producer says it is addressed':'')} title={n.text} onClick={()=>openNote(n.id)}><span>{n.number}</span></button>;})}</>;
 // The same pins for the full-screen view, drawn where they are here and never touched there.
 const viewerPins:ViewerPin[]=compare?heldPins.map((n,i)=>({n:i+1,x:n.x!,y:n.y!,text:n.text,kind:'old' as const}))
  :composer.open?[...composer.marks.flatMap((m,i)=>m.spot&&'x' in m.spot?[{n:i+1,x:m.spot.x,y:m.spot.y,text:m.text,kind:'set' as const}]:[]),...(composer.spot&&'x' in composer.spot?[{n:composer.marks.length+1,x:composer.spot.x,y:composer.spot.y,text:'Your new pin',kind:'new' as const}]:[])]
  :[...savedPins.map((n,i)=>({n:i+1,x:n.x!,y:n.y!,text:n.text,kind:'set' as const})),...(EARLIER_PINS_AT_REST?oldPins.map(n=>{const from=earlierOpen[n.number-1];return {n:n.number,x:from.x!,y:from.y!,text:n.text,kind:'old' as const};}):[])];
 const shownStill=compare&&previousUrl?previousUrl:source;
 // Side by side: every shot's still in edit order, read from what the page already holds, and where the view opens for this still.
 const stillsInOrder=compareShots(data,step?.role==='frame'?'frame':'reference'),opening=(step?.role==='reference'||step?.role==='frame')&&version?openingPair(stillsInOrder,step.id,version.id):null;
 const pinsOf=(versionId:string):ComparePin[]=>notes.filter(n=>n.version_id===versionId&&n.x!==null&&n.y!==null).map((n,i)=>({x:n.x!,y:n.y!,n:i+1,text:n.text}));
 const mediaStatus=version&&/^(video|audio|image)\//.test(version.mime)&&!loaded&&<div className={'review-media-status '+(mediaProblem?'is-error':'')} role={mediaProblem?'alert':'status'}>{mediaProblem?<><AlertCircle size={24}/><strong>Preview unavailable</strong><p>The saved version is unchanged.</p><button onClick={()=>{setMediaProblem(false);setLoaded(false);setMediaNonce(n=>n+1)}}><RotateCcw size={14}/>Retry this version</button></>:<><LoaderCircle size={22} className="review-spin"/><span>Loading your file…</span></>}</div>;
 const failed=()=>{setLoaded(false);setMediaProblem(true);};
 // The exact file, with nothing on it at rest but his own pins. Under a script read in place the stored file itself stays one tap away. The one exception is a script
 // that is not UTF-8 text: there the card's own link opens the stored file and releases Approve, so it is the only one.
 const saved=!online?'Offline · showing saved records':line?.updated_at?'Saved '+sourceAge(line.updated_at,now):line?'Nothing saved yet · checked '+sourceAge(checked,now):'Saved records not loaded yet';
 const caption=version?<p className="lg-caption"><span className="lg-mono">{version.name}</span><span>{[shape.key===version.id&&shape.w?shape.w+' × '+shape.h:'',version.duration_ms?(version.duration_ms/1000).toFixed(1)+' s':'',sizeWords(version.size)].filter(Boolean).join(' · ')}</span>{source&&<button type="button" className="lg-link" onClick={()=>{setLoaded(false);setMediaProblem(false);setMediaNonce(n=>n+1)}}>Reload file</button>}{reads&&source&&opensUnder(scriptState.key===version.id?scriptState.state:null)&&<a className="lg-link" href={source} target="_blank" rel="noreferrer">Open private script</a>}<span>{saved}</span><span>Paid generation off</span></p>:null;
 const toCome=!!step&&cardWords[step.id]==='to_come'&&!version;
 const stageBody=onCard&&cardHere?<div className="lg-rv-readbox"><ShotCard shot={stepTitle} state={cardHere} read={cardRead} before={cardBefore.status==='ready'?cardBefore.body:null} photos={photos} picking={cardComposer.open} picked={cardComposer.row} onRow={row=>setCardComposer(pickRow(cardComposer,row))} lessons={checks.length?<LessonsSaid checks={checks} bare/>:undefined} onAgain={cardRead.again}
   lineExtra={lessonsOn&&lessons?(decisionId,index)=><LessonControl from={{card_decision_id:decisionId,line:index}} lessons={lessons} blocked={mutationsBlocked||!online} send={lessonSend} refused={refused}/>:undefined}/></div>
  :heldOn&&!heldShown?<HeldCover take={heldOn} rules={rules} onShow={()=>setShownHeld(was=>({...was,[heldOn.id]:true}))} onBack={()=>{if(step)chooseStep(step.id);}}/>
  :!version||!source?<div className="lg-card lg-rv-empty"><span className="lg-rv-emptyicon"><SourceGlyph mime={version?.mime||(['voice','music'].includes(step?.role||'')?'audio/':['reference','endcard','frame'].includes(step?.role||'')?'image/':step?.role==='script'?'text/plain':'video/')} size={28}/></span><p className="lg-card-k">{step?stepSaid(railView,step):friendly.locked}</p><h2 className="lg-title">{version?'Your version is waiting for its file':step?.state==='skipped'?'Not reviewed here':lockedWords?'Not open yet':step?.role==='animatic'?'The full animatic belongs here':step?.role==='frame'?'This shot\'s 3D frame belongs here':'Ready when your next file is'}</h2>{toCome&&<p className="lg-sub lg-rv-tocome">A shot card comes first here. The session sends one, free, before any still is bought, and it waits on you in this place.</p>}<p className="lg-sub">{version?'Retry the original file. Its version and review history are preserved.':step?.state==='skipped'?'This step is marked as not reviewed here, so the steps that wait on it can go ahead. A file can still be added and reviewed here.':step?.role==='animatic'?'A complete scene-by-scene sequence is needed before shot references can be reviewed.':step?.instruction}</p><button type="button" className="lg-btn lg-btn--sm" onClick={()=>setPanel('uploads')}><FileUp size={16}/><span className="lg-btn-t"><span>{version?'Restore original file':'Add review file'}</span></span></button></div>
  :kind==='image'?<div className={'lg-fitbox'+(split?' is-split':'')+(paired?' is-pair'+(step?.role==='reference'?' is-pair-first':''):'')}><figure className={'lg-frame'+(decidable&&!withdrawn?' is-pinning':'')}>{/* Private media stays on the authenticated Site route. */}<img ref={stillRef} className="lg-media" src={source} alt={version.name} hidden={compare} onLoad={e=>{setLoaded(true);sized(e.currentTarget.naturalWidth,e.currentTarget.naturalHeight);}} onError={failed} onClick={place}/>{holdable&&compared===version.id&&previousUrl&&<img className="lg-media" src={previousUrl} alt={'Version '+previous?.number} hidden={!compare}/>}{pins}{loaded&&shownStill&&<FullScreenButton onOpen={()=>setFullStill(shownStill)}/>}{loaded&&!compare&&(step?.role==='reference'||step?.role==='frame')&&opening&&<CompareButton onOpen={()=>setComparing({step:step.id,pair:opening})}/>}{mediaStatus}{heldPhoto}</figure>{sideFigures}{caption}{fullStill&&fullStill===shownStill&&<StillViewer src={fullStill} name={compare?'Version '+previous?.number:version.name} detail={compare?'The version before this one':'Version '+version.number+' · '+sizeWords(version.size)} pins={viewerPins} onClose={()=>setFullStill(null)}/>}{comparing&&step?.id===comparing.step&&<StillCompare shots={stillsInOrder} start={comparing.pair} pins={pinsOf} send={send} blocked={mutationsBlocked||!online} mustFix={PINS_MUST_FIX} onClose={()=>setComparing(null)}/>}</div>
  :kind==='video'?<div className={'lg-fitbox'+(split?' is-split':'')}><figure className="lg-frame"><video className="lg-media" key={source+':'+boundMarks} ref={el=>{mediaRef.current=el}} src={source} controls playsInline preload="metadata" onLoadedData={e=>{mediaLoaded(e.currentTarget);sized(e.currentTarget.videoWidth,e.currentTarget.videoHeight);}} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)} onError={failed}/>{mediaStatus}{heldPhoto}</figure>{sideFigures}{caption}</div>
  :kind==='audio'?<div className="lg-fitbox"><figure className="lg-frame lg-rv-audio"><span className="lg-rv-emptyicon"><SourceGlyph mime={version.mime} size={28}/></span><audio key={source} ref={el=>{mediaRef.current=el}} src={source} controls preload="metadata" onLoadedData={e=>mediaLoaded(e.currentTarget)} onError={failed}/>{mediaStatus}</figure>{caption}</div>
  :reads?<div className="lg-rv-readbox"><ScriptView key={source} url={source} file={{hash:version.hash,size:version.size,name:version.name}} onReady={setLoaded} onState={state=>setScriptState({key:version.id,state})}/>{caption}</div>
  :<div className="lg-card lg-rv-empty"><span className="lg-rv-emptyicon"><SourceGlyph mime={version.mime} size={28}/></span><h2 className="lg-title">Read the exact script</h2><p className="lg-sub">Open the stored file before completing your review.</p><a className="lg-btn lg-btn--sm" href={source} target="_blank" rel="noreferrer" onClick={()=>setLoaded(true)}><span className="lg-btn-t"><span>Open private script</span></span><ArrowRight size={15}/></a></div>;
 const sourceControls=<>
 <div className="review-panel-heading"><div><span className="review-eyebrow">THIS SOURCE</span><h2>Leave feedback</h2></div><MessageSquare size={18}/></div>
 <p className="review-panel-intro">A note on this file. No production approval.</p>
 <label className="review-field">Your note<textarea rows={4} aria-label="Feedback" value={draft} disabled={intake&&!sourceRecord} onChange={e=>setDraft(e.target.value)} placeholder={intake&&!sourceRecord?'Add a source file before leaving a note on it':'What would you like to change?'}/></label>
 <div className="review-note-tools">{sourceRecord&&/^(video|audio)\//.test(sourceRecord.mime)&&<Button variant="outline" disabled={!loaded||mutationsBlocked} onClick={()=>setAt(Math.round((mediaRef.current?.currentTime||0)*1000))}><Clock3 size={14}/>{at===null?'Add timestamp':fmt(at)}</Button>}{at!==null&&<Button variant="ghost" aria-label="Clear time" onClick={()=>setAt(null)}><X size={13}/></Button>}</div>
 <Button className="review-primary-action" disabled={mutationsBlocked||!online||!sourceAsset?.available||!draft.trim()} onClick={addSourceNote}><MessageSquare size={15}/>Save source note</Button>
 <button className="review-history-link" onClick={()=>setPanel('history')}><History size={14}/>{sourceNotes.length?`${sourceNotes.length} source note${sourceNotes.length===1?'':'s'}`:'No notes yet'}<ArrowRight size={14}/></button>
 <div className="review-scope-reminder"><LockKeyhole size={14}/><p>{!sourceRecord?'No source file is recorded yet.':sourceRecord.kind==='structural_guide'?(pilot?'Full animatic review needs the complete sequence.':'A structural guide approves no production step.'):pilot?'Historical approval applies only to its recorded scope.':sourceClaims.length?'A reported decision applies only to its recorded scope.':'Source material only. No approval is recorded for this file.'}</p></div>
 </>;
 const title=shownView==='source'&&sourceRecord?sourceTitle(sourceRecord,pilot):intake?'Evidence intake':step?.title||'Review workspace';
 const previewType=shownView==='source'?sourceRecord?.mime:version?.mime;
 const commercialTitle=data?.commercials.find(p=>p.id===projectId)?.title||projectTitle||closed?.project_title||projectId,workspaceName=commercialTitle.toUpperCase();
 // The open commercial is always among the choices, grouped under its stage in plain words.
 // Without a snapshot its stage is not known here, so it is listed on its own and under no stage.
// A commercial registered on the Site is listed by the server, which says so; the browser holds only the release's own list.
 const listedHere=(p:{id:string;registered?:true})=>!!policyFor(p.id)||p.registered===true;
 const known=data?.commercials||[],choices=!data||known.some(p=>p.id===projectId)?known:[...known,{id:projectId,title:commercialTitle,stage}];
 const commercialGroups:[string,typeof choices][]=[...[...rolloutStages].reverse().map((s):[string,typeof choices]=>[stageLabel[s],choices.filter(p=>listedHere(p)&&p.stage===s)]),['Existing workspace only',choices.filter(p=>!listedHere(p))]];
 // A refusal is said by the control that sent it where that control is on screen. Anywhere else it is said here.
 // Beside the file a question from a session says its own refusal, and so does "Make this a lesson" on a note that is on screen.
 const lessonSpots=lessonsOn?[...(onCard?[cardHere?.decision_id||'',cardHere?.before?.decision_id||'']:[...earlier.map(n=>n.id),...wordNotes.map(n=>n.id)])].filter(Boolean):[],saidBeside=!!refused&&((['answer_ask','dismiss_ask'].includes(refused.action)&&asksHere.some(ask=>ask.ask_id===refused.about))||(['add_lesson','revise_lesson'].includes(refused.action)&&(lessonSpots.includes(refused.about)||!!lessons?.some(l=>l.id===refused.about))));
 const saidAtControl=!!refused&&(drawerOpen?panelSays(openPanel).includes(refused.action):shownView==='production'?saidBeside||(refused.action==='lift_hold'&&refused.about===holdHere?.id)||(refused.action==='undo_reopen'&&refused.about===relayedHere?.id)||(refused.action==='undo_plan'&&refused.about===(planHere||planStanding)?.id)||refused.action==='move_to_frames'||refused.action==='keep_approvals'||refused.action==='accept_upscaled_finals'||(boardOpen&&refused.action==='tap_plan'):refused.action==='place_existing'&&refused.about===sourceRecord?.id);
 const alerts=<>{error&&<div role="alert" className="lg-banner"><Glyph name="caution"/><span>{error}</span><button type="button" className="lg-btn lg-btn--sm" onClick={refresh}><span className="lg-btn-t"><span>Refresh saved state</span></span></button></div>}{refused&&!saidAtControl&&<div role="alert" className="lg-banner lg-rv-refusal"><Glyph name="caution"/><span><b>Not saved.</b> {refused.text}</span><button type="button" className="lg-ibtn" aria-label="Dismiss" onClick={()=>setRefused(null)}><Glyph name="close" size={16}/></button></div>}{notice&&!pending&&<div role="status" className="lg-banner is-info"><Check size={16} className="lg-icon"/><span>{notice}</span></div>}</>;
 const recovery=pending&&<div className="lg-banner" id="save-recovery" role="status" tabIndex={-1}><LoaderCircle size={19} className={'lg-icon'+(busy?' review-spin':'')}/><span><b>{busy?(intake?'Saving…':'Saving your review.'):'Your last save is not confirmed yet.'}</b> {busy?'Waiting for its saved receipt.':'Check its result before making another change.'} Your recovery marker survives reload.{!line&&' Its result can be checked once this workspace is open again.'}{!busy&&noReceipt===pending.event_id&&<> No receipt yet. The original save may still finish. Check again, or cancel it safely before starting another.</>}</span>{!busy&&<><button type="button" className="lg-btn lg-btn--sm" disabled={busy||!line} onClick={()=>reconcile()}><span className="lg-btn-t"><span>Check saved result</span></span></button>{retry?.request.event_id===pending.event_id&&<button type="button" className="lg-btn lg-btn--sm" disabled={busy||!line} onClick={()=>send({},retry.success,retry.request)}><span className="lg-btn-t"><span>Retry original save</span></span></button>}<button type="button" className="lg-btn lg-btn--sm" disabled={busy||!line} onClick={()=>reconcile(true)}><span className="lg-btn-t"><span>Cancel unresolved save</span></span></button></>}</div>;
 // The page behind the shell takes the shell's colour while it is mounted, so no navy shows at its edges or under the home indicator.
 useEffect(()=>{const html=document.documentElement,body=document.body,was=[html.style.background,body.style.background];html.style.background=body.style.background='#070c15';return()=>{html.style.background=was[0];body.style.background=was[1];};},[]);
 // On a phone the layout ends above the keyboard, so the bar and the line being typed stay in view.
 const shellOn=!!data||!(unavailable||closed);
 useEffect(()=>{const view=window.visualViewport,el=shell.current;if(!view||!el)return;const fit=()=>{const kb=Math.max(0,Math.round(window.innerHeight-view.height));el.style.setProperty('--lg-kb',kb+'px');el.toggleAttribute('data-lg-kb',kb>0);};fit();view.addEventListener('resize',fit);return()=>view.removeEventListener('resize',fit);},[shellOn]);
 // On a phone the frame takes exactly the height that the rail, the sweep strip and the bar leave. The bar is measured, so whatever it holds
 // (ticks, a cost line, pins being written, a notice above it) it never reaches the picture. Until it has been measured the stylesheet's own allowance stands.
 const cardTaken=cardHere?.current?takeBacks.find(t=>t.version_id===cardHere.current?.id)||null:null;
 const fitOn=!!data&&shownView==='production',sweeping=!!sweep,above=(cardHere&&version?1:0)+(!onCard&&optionSet?2:0);
 useEffect(()=>{
  const el=shell.current;if(!el||!fitOn||typeof ResizeObserver==='undefined')return;
  const part=(q:string)=>el.querySelector<HTMLElement>(q),strips=()=>[...el.querySelectorAll<HTMLElement>('.lg-rv-sweep,.lg-rv-above')],fit=()=>{const top=part('.lg-top'),bar=part('.lg-bottom')?.offsetHeight||0;if(!top||!bar)return;el.style.setProperty('--lg-rv-top',(top.offsetHeight+strips().reduce((sum,strip)=>sum+strip.offsetHeight,0)+8)+'px');el.style.setProperty('--lg-rv-bar',bar+'px');el.setAttribute('data-lg-fit','');};
  const watch=new ResizeObserver(fit);for(const node of [part('.lg-top'),part('.lg-bottom'),...strips()])if(node)watch.observe(node);fit();return()=>watch.disconnect();
 },[fitOn,sweeping,above]);
 // The arrow keys still walk the steps, as the two arrows beside the title did. They are left alone while he types, plays a file or has a drawer open.
 const stepIds=data&&!intake?data.steps.map(s=>s.id):[],stepAt=stepIds.indexOf(step?.id||''),walk=useRef<(by:number)=>void>(()=>{});useEffect(()=>{walk.current=by=>{const to=sweep?sweep.ids[sweep.ids.indexOf(step?.id||'')+by]:stepIds[stepAt+by];if(to&&shownView==='production'&&!openPanel&&!mapOpen&&!composer.open&&!cardComposer.open)chooseStep(to);};});
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||(e.key!=='ArrowLeft'&&e.key!=='ArrowRight'))return;const on=e.target;if(on instanceof Element&&on.closest('input,textarea,select,video,audio,[contenteditable],dialog'))return;walk.current(e.key==='ArrowRight'?1:-1);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
 // The browser tab carries the number of steps waiting on him.
 const hasData=!!data;useEffect(()=>{if(!hasData)return;const before=document.title;document.title=tabTitle(waitingCount,commercialTitle);return()=>{document.title=before;};},[hasData,waitingCount,commercialTitle]);
 if(!data&&unavailable)return <LineUnavailable/>;
 // Listed but not open: only the stage, its history and the owner's control. No workflow content is requested or shown.
 if(!data&&closed)return <div className="line-app line-simple line-refined lg" ref={shell}>
 <div className="lg-ambient" aria-hidden="true"/>
 <RailFrame id={<span className="lg-switch lg-switch--plain"><span>{commercialTitle}</span></span>}><span className="lg-tag is-care">{stageLabel[closed.rollout.stage]} · {closed.rollout.stage==='disabled'?'the production line is closed for this commercial':'opening its workspace'}</span></RailFrame>
 <main className="lg-main"><section className="lg-hand lg-rv-closed">{alerts}{recovery}
 <div className="lg-pagehead"><h1 className="lg-h1">{commercialTitle}</h1><p className="lg-lede">{closed.rollout.stage==='disabled'?'The production line is not open for this commercial. Nothing is read or recorded here.':<span role="status">This commercial has been opened.</span>}</p></div>
 {closed.rollout.stage!=='disabled'&&<p><button type="button" className="lg-btn lg-btn--sm" onClick={refresh}><RotateCcw size={15}/><span className="lg-btn-t"><span>Load its workspace</span></span></button></p>}
 <p className="lg-rv-links"><a className="lg-link" href={HOME}>All commercials</a>{!pilot&&<a className="lg-link" href="/production-line">Back to the production line</a>}{mode==='validation'&&<a className="lg-link" href={'/production-line?'+query}>Open the real workspace</a>}</p>
 {mode==='pilot'&&<div className="lg-card lg-rv-rollout"><h2>Rollout stage</h2><RolloutControl projectId={projectId} title={commercialTitle} initial={closed} revision={closed.rollout.revision} onChanged={applyRollout}/></div>}
 <p className="lg-caption lg-rv-closedfoot"><span>Checked {sourceAge(closed.server_time,now)}</span><span>Paid generation off</span></p>
 </section></main></div>;
 // The switch shows the open commercial's name at its own width, with the native picker laid over it. Opened, it offers every commercial and the way to all of them.
 const select=<label className="lg-switch lg-rv-switch"><span className="lg-sr">Commercial</span><span className="lg-rv-name" aria-hidden="true">{commercialTitle}</span><select className="lg-rv-pick" aria-label="Commercial" value={projectId} onChange={e=>{const id=e.target.value;if(id===projectId)return;if(id===ALL_COMMERCIALS)window.location.assign(HOME);else if(policyFor(id))window.location.assign('/production-line?project_id='+encodeURIComponent(id));else window.location.assign('/?project='+encodeURIComponent(id));}}><option value={ALL_COMMERCIALS}>All commercials</option>{!data&&<option value={projectId}>{commercialTitle}</option>}{commercialGroups.map(([label,items])=>items.length>0&&<optgroup key={label} label={label}>{items.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</optgroup>)}</select><Glyph name="chevron" size={16} className="lg-switch-c"/></label>;
 // One chip for the five accounts. It shows no balance here, because this page cannot know which account a session draws from; it says in words when a reading is old or missing.
 // One relay line. A fresh note from this browser's own relay window comes first; otherwise what the server last heard from the relay on the Mac, when the snapshot
 // carries it. In a browser that has run the relay window the line leads to that window, which is named for its commercial so each commercial keeps its own.
 const relayLine=mode==='pilot'?relayLineFor(relayNote.beat,relayNote.at,(data as (LineData&{relay?:unknown})|null)?.relay,data?.server_time):null,relayWords=(text:string)=>{const cut=text.indexOf(' · ');return cut<0?text:<>{text.slice(0,cut)}<span className="lg-word">{text.slice(cut)}</span></>;},guardWord=mode==='pilot'?relayGuard(relayLine,rawGuard,data?.server_time):null,relaySaid=relayLine?relayLine.text+(relayLine.more?' · '+relayLine.more:'')+(guardWord?' · '+guardWord.text:''):'';
 // The spend guard's two words close the relay line. On a phone a live relay is a dot with no words, so "No guard" is written out there.
 const guardWords=guardWord&&<span className={'lg-word lg-rv-guardword'+(guardWord.none?' is-none':'')}> · {guardWord.text}</span>,noGuard=guardWord?.none&&<span className="lg-rv-noguard lg-only-phone">No guard</span>;
 const side=<>{relayLine&&(relayLine.here?<a className={'lg-relay'+(relayLine.moving?'':' is-down')} href={'/production-line/relay?project_id='+encodeURIComponent(projectId)} target={'tsdpl-relay-'+projectId} aria-label={relaySaid+'. Open the relay window'} title={relayLine.more||undefined}><span className="lg-relay-t">{relayWords(relayLine.text)}{guardWords}</span>{noGuard}</a>:<span className={'lg-relay'+(relayLine.moving?'':' is-down')} role="status" aria-label={relaySaid} title={relayLine.more||undefined}><span className="lg-relay-t">{relayWords(relayLine.text)}{guardWords}</span>{noGuard}</span>)}{mode==='pilot'&&meterRows.length>0&&<button type="button" className="lg-meterchip" aria-label={'Higgsfield accounts. '+(meterNone===meterRows.length?'No account has a reading yet':(meterRows.length-meterNone)+' of '+meterRows.length+' have a reading'+(meterOld?', '+meterOld+' of them old':''))+'. Open the meter'} onClick={()=>setPanel('budget')}><Glyph name="layers"/><span className="lg-word">Accounts</span>{meterFlag&&<span className="lg-flag">{meterFlag}</span>}</button>}<button type="button" className="lg-ibtn lg-rail-tools" aria-label="Tools: versions, notes and plan" aria-expanded={!!openPanel} onClick={()=>setPanel(openPanel?'':'tools')}><Glyph name="tools" size={20}/></button></>;
 // At evidence intake the rail says review is not open, in place of the stages. Where the gate cannot be read, the earlier progress bar is drawn inside it.
 const top=intake||!railView||!data?<RailFrame id={<>{select}{mode==='validation'&&<span className="lg-tag is-care">Test workspace<span className="lg-only-desk"> · no commercial approvals</span></span>}</>} side={side}>{data&&(intake?<span className="lg-tag is-care">Evidence intake · {kept?'review is closed and its records are kept':'no production approvals'}</span>:<ProductionProgress steps={data.steps} selectedId={step?.id} sourceView={shownView==='source'} onSelect={chooseStep}/>)}</RailFrame>
  :<StageRail {...({...worked,fileUrl,delivery:news?.text??null} as object)} view={railView} selectedId={step?.id} sourceView={shownView==='source'} test={mode==='validation'} delivered={delivered} commercial={commercialTitle} mapOpen={mapOpen} onMap={setMapOpen} onSelect={(id,at)=>chooseStep(id,undefined,at)} onWaiting={goWaiting} onTools={()=>setPanel('tools')} shortcuts={shortcuts} held={held} home={mode==='pilot'?HOME:undefined} id={select} side={side} cards={cardWords} asks={asked.length} nextId={nextId||waitingIds[0]} onBoard={framed?()=>setBoardOpen(true):undefined}/>;
 const reviewing=!!data&&shownView==='production';
 // Every notice that must be seen sits directly above the bar, so a phone sees it too.
 const notices=<>{alerts}{recovery}
  {tapUndo&&<div className="lg-banner is-info" role="status"><Check size={16} className="lg-icon"/><span>{tapUndo.words}</span><button type="button" className="lg-btn lg-btn--sm" disabled={mutationsBlocked||!online} onClick={()=>{const id=tapUndo.id;setTapUndo(null);void send(undoPlanRequest(id),PLAN_UNDONE);}}><span className="lg-btn-t"><span>Undo</span></span></button></div>}
  {updated&&<div className="lg-banner is-info" role="status"><LoaderCircle size={16} className="lg-icon"/><span>{UPDATED_WORDS}</span><button type="button" className="lg-btn lg-btn--sm" onClick={()=>window.location.reload()}><span className="lg-btn-t"><span>Reload now</span></span></button></div>}
  {delivered&&<div className="lg-banner is-info" role="status"><Check size={16} className="lg-icon"/><span><b>Delivered.</b> {DELIVERED_SAYS.replace(/^Delivered\. /,'')}</span></div>}
  {viewOnly&&!delivered&&<div className="lg-banner is-info" role="status"><Glyph name="caution"/><span><b>View only.</b> {data?.lead?data.lead.name:'The owner'} leads this commercial and makes every decision and change here. You can read every step, file, note and decision.</span></div>}
  {person&&!viewOnly&&<div className="lg-banner is-info" role="status"><Check size={16} className="lg-icon"/><span><b>You lead this commercial.</b> Every decision you make here is recorded under your name.</span></div>}
  {!person&&data?.lead&&<div className="lg-banner is-info" role="status"><Glyph name="caution"/><span>{leadWords(data.lead)}</span></div>}
  {!online&&<div className="lg-banner" role="status"><Glyph name="caution"/><span><b>Offline.</b> Showing saved records. Decisions wait until you are back.</span></div>}
  {reviewing&&version&&!current&&currentVersion&&arrived&&<div className="lg-banner is-info" role="status"><Glyph name="caution"/><span><b>Version {currentVersion.number} arrived.</b> Your ticks stay as they are until you switch.</span><button type="button" className="lg-btn lg-btn--sm" onClick={()=>chooseVersion(currentVersion.id)}><span className="lg-btn-t"><span>Switch to v{currentVersion.number}</span></span></button></div>}</>;
 return <div className={'line-app line-simple line-refined lg'+(reviewing?' lg--review':'')} data-lg-playing={playing?'':undefined} data-lg-sweep={reviewing&&sweep?'':undefined} data-lg-tools={drawerOpen?'':undefined} data-lg-said={reviewing&&saidBelow(news?.text,barDelivery?.text,composer.open&&!!version&&current)?'':undefined} style={reviewing?frameStyle:undefined} ref={shell}>
 <div className="lg-ambient" aria-hidden="true"/>
 {top}
 {framed&&barRead&&line&&<FramesBoard open={boardOpen} onClose={()=>setBoardOpen(false)} shots={line.shots} frames={tilesBy(barRead.tiles.frames)} stills={tilesBy(barRead.tiles.stills)} fileUrl={fileUrl} onOpen={(id,at)=>chooseStep(id,undefined,at)}
  onAdd={tracked?(after,title)=>tapShot({op:'add',title,after},'Added '+title+'.'):undefined} onRemove={tracked?id=>{void tapShot({op:'remove',shot_id:id},'Removed '+(line.shots.find(s=>s.id===id)?.title||id)+'. Its files stay in history.');}:undefined}
  blocked={mutationsBlocked||!online} counts={barRead.segments.find(s=>s.key==='frames')?.words||''} refusal={refusedAt(refused,'tap_plan')}/>}
 {reviewing?<main className="lg-review">
  <section className={'lg-stage'+(reads||onCard?' lg-rv-readstage':'')} aria-label={onCard?'The shot card under review':'The file under review'}>{sweep&&step&&<SweepStrip sweep={sweep} at={step.id} cells={rail?.cells||[]} waiting={sweepWaiting} name={nameOf} onGo={id=>chooseStep(id)} onLeave={()=>setSweep(null)}/>}
   {cardHere?.current&&version&&<div className="lg-rv-above"><FaceSwitch card={'Card v'+cardHere.current.number+(cardHere.state==='waiting'?' · waiting':'')} file={(kind==='image'?'Still':'File')+' v'+(currentVersion?.number??version.number)} face={face} onFace={setFace}/></div>}
   {!onCard&&optionSet&&version&&<div className="lg-rv-above"><OptionsStrip set={optionSet} at={version.id} onGo={chooseVersion} side={optionSide} onSide={kind==='image'?setOptionSide:undefined}/></div>}
   {/* The margin beside the film, for the eye only: the shot's numeral, its name and the colours of the still on screen (daylight.tsx). */}
   {!reads&&!onCard&&step&&version&&source&&<StageMargin mark={shotIndex>=0?String(shotIndex+1):stepTitle.trim().charAt(0).toUpperCase()} name={shotIndex>=0?stepSub||stepTitle:stepTitle} place={shotIndex>=0&&line?({reference:'Still',clip:'Clip',frame:'3D frame'}[step.role as string]||'Shot')+' '+(shotIndex+1)+' of '+line.shots.length:undefined} still={stillRef} ready={kind==='image'&&loaded&&!compare} file={source}/>}
   <div className="lg-fit" onTouchStart={optionSet&&!onCard?e=>{swipe.current=e.touches[0]?.clientX??null;}:undefined} onTouchEnd={optionSet&&!onCard?e=>{const from=swipe.current,to=from===null?null:swipeTo(optionSet,version?.id,(e.changedTouches[0]?.clientX??from)-from);swipe.current=null;if(to&&!composer.open)chooseVersion(to);}:undefined}>{!onCard&&step?.role==='scene'&&version&&data?<ScenePreview key={projectId+':'+version.id} data={data} version={version} onActive={()=>{mediaRef.current?.pause();setLoaded(false);setPlaying(false);}}>{stageBody}</ScenePreview>:stageBody}</div></section>
  <aside className="lg-context" aria-label="About this version">
   {/* A question from a session comes first: one tap answers it. */}
   {asksHere.map(ask=><AskCard key={ask.ask_id} ask={ask} blocked={mutationsBlocked||!online} send={send} refused={refused} delivery={askSaid(ask)} where={ask.step&&ask.step===step?.id?stepTitle:undefined}/>)}
   <ActsCard acts={actsHere} commercial={commercialTitle} when={iso=>whenWords(iso,now)} blocked={mutationsBlocked||!online} send={send} refused={refused}/>
   <CandidateContext title={stepTitle} sub={stepSub} version={onCard?null:version} current={onCard||current} record={onCard?null:record} now={meterNow} madeFrom={onCard?[]:madeFrom} previous={!onCard&&previous?{number:previous.number,note:previousNote,relayed:!!previousSaid?.relayed,thumb:previous.mime.startsWith('image/')?previousUrl:null,hold:holdable,timed:timedPair}:null} onCompare={on=>{if(on&&version)setCompared(version.id);setCompare(on);}} onOpenPrevious={previous?()=>(timedPair?openAtMoment(previous.id):chooseVersion(previous.id)):undefined} earlier={onCard?[]:earlier} spendLine={stepLine(spend,step?.id)} capLine={capHere}
    tag={onCard&&cardHere?.current?'Card v'+cardHere.current.number:heldOn?'Held back'+(heldOn.mean?' · '+heldOn.mean:''):onOption&&optionSet?optionTag(optionSet,version?.id):strayOn?'Option':undefined} beside={onCard?'':heldOn?'held_back':(onOption&&!current)||strayOn?'alternate':''}
    placedLine={onCard&&cardHere?.current?['Sent by '+(cardHere.current.by||'a producing session'),cardHere.current.placed_at&&Number.isFinite(meterNow)?sourceAge(cardHere.current.placed_at,meterNow):'','free'].filter(Boolean).join(' · '):undefined}
    noteExtra={lessonsOn&&lessons?id=><LessonControl from={{note_id:id}} lessons={lessons} blocked={mutationsBlocked||!online} send={lessonSend} refused={refused}/>:undefined}
    before={<><ContextStrip parts={parts} lead={canCompare&&photoAt&&parts.length>0?<button type="button" className="lg-chip lg-rv-holdchip" aria-label="Hold to see the real photo in place of the file" {...holdHandlers(on=>setPhoto(was=>({...was,hold:on})))}><Glyph name="layers"/>Hold: real photo</button>:undefined}/><DeskParts parts={firstParts}/></>}
    lead={<>{relayedHere&&<RelayedCard relayed={relayedHere} commercial={commercialTitle} what={stepTitle} undone={version?undoneWords(relayedHere,version.number):undefined} when={relayedHere.said_at?whenWords(relayedHere.said_at,now):''} blocked={mutationsBlocked||!online} send={send} refused={refused}/>}{holdHere&&step&&<HoldLine hold={holdHere} stepId={step.id} name={nameOf} blocked={mutationsBlocked||!online} send={send} refused={refused}/>}{takes.length>0&&!heldOn&&<HeldLine takes={takes} onShow={chooseVersion}/>}{strays.length>0&&!strayOn&&!onOption&&<p className="lg-rv-heldline"><span>{waitingOptionsWords(strays.length,!!(step&&pendingOptionsAt(line,step.id)?.lead_held_back))}</span><button type="button" className="lg-link" onClick={()=>chooseVersion(strays[0].id)}>Show</button></p>}{offered&&<button type="button" className="lg-btn lg-btn--sm lg-rv-offer" onClick={()=>setSweep(offered)}><Glyph name="layers"/><span className="lg-btn-t"><span>{sweepOffer(offered.kind,offered.ids.length)}</span></span></button>}{tracked&&keepable.length>0&&<KeepApprovals items={keepable} blocked={mutationsBlocked||!online} onKeep={steps=>{void send({action:'keep_approvals',steps},steps.length===1?'Kept 1 approval.':'Kept '+steps.length+' approvals.');}} refusal={refusedAt(refused,'keep_approvals')}/>}{tracked&&upscaled.length>0&&<UpscaledFinals items={upscaled} blocked={mutationsBlocked||!online} onAccept={finals=>{void send({action:'accept_upscaled_finals',finals},finals.length===1?'Approved 1 upscaled final.':'Approved '+finals.length+' upscaled finals.');}} refusal={refusedAt(refused,'accept_upscaled_finals')}/>}{planHere&&<PlanChangeCard change={planHere} commercial={commercialTitle} when={whenWords(planHere.said_at,now)} blocked={mutationsBlocked||!online} send={send} refused={refused} onDismiss={()=>dismissPlan(planHere.id)}/>}</>} skip={step?.skip?{reason:step.skip.reason,when:'You started review past this step on '+dayWords(step.skip.created_at),sent:sentBackHere(line,step,currentId)}:null} finished={step?.role==='clip'&&!!record&&record.tier===null} neighbours={neighbours} onNeighbour={id=>chooseStep(id)}>
    <DeskParts parts={lastParts}/>
    {!onCard&&step?.role==='scene'&&version&&<section className="lg-card" aria-label="Scene review scope"><p className="lg-card-k">Blocking &amp; camera paths · v{version.number}</p><p className="lg-sub">Review the complete scene export here. Static views show layout only; check moving camera-path evidence before approving those criteria.</p><p className="lg-sub lg-mono">{version.name}</p></section>}
    {/* What is on record about this exact file, and about other files, each item under who was reported to have said it. Read only: nothing in the card reaches the bar. */}
    {!onCard&&<ReportedWords snapshot={data} version={version} criteria={step?.scopes||[]}/>}
    {!onCard&&<FramingExceptionNotice review={inspection}/>}
    {!onCard&&inspection?.operation==='deterministic_adjustment'&&<AdjustmentNotice review={inspection} from={adjustedFrom}/>}
    {!onCard&&inspection?.operation==='frame_from_clip'&&<FrameNotice review={inspection} clip={liftedFrom}/>}
    {!onCard&&inspection?.operation==='endcard_from_frame'&&<EndcardFrameNotice review={inspection} clip={liftedFrom}/>}
    {!onCard&&step?.role==='endcard'&&version?.mime.startsWith('video/')&&<p className="quiet">Review the whole visual end card, including its copy, brand and call to action. Sound is reviewed with the full cut.</p>}
    {!onCard&&inspection&&<details className="line-identity"><summary>Producer visual check · not your creative approval</summary><p>{inspection.operation==='endcard_from_frame'?'The producing session inspected this exact file. No 3D guide went into it, so none was compared.':'The producing session inspected this exact file against its bound 3D guide and scene.'} Your decision remains separate.</p>{inspection.operation==='deterministic_edit'&&<LocalEditDisclosure review={inspection}/>}{inspection.operation==='composite'&&<CompositeDisclosure review={inspection}/>}{inspection.operation==='deterministic_adjustment'&&<AdjustmentDetails review={inspection}/>}{inspection.operation==='frame_from_clip'&&<FrameDetails review={inspection}/>}{inspection.operation==='endcard_from_frame'&&<EndcardFrameDetails review={inspection}/>}{Object.entries(inspection.checks).map(([key,value])=><p key={key}><strong>{key.replaceAll('_',' ')}</strong>: {value.status} · {value.finding}</p>)}<p>Operation: {inspection.operation.replaceAll('_',' ')}</p><p>Output SHA-256: <code>{inspection.output_sha256}</code></p></details>}
    {!onCard&&kind==='document'&&version&&wordNotes.length>0&&<section className="lg-card" aria-label="Your notes on this version"><p className="lg-card-k">Your notes on this version · {wordNotes.length}</p><ol className="lg-rv-notes">{wordNotes.map((n,i)=><li key={n.id}><span className="lg-pinno" aria-hidden="true">{i+1}</span><span><button type="button" className="lg-rv-note lg-rv-notelink" onClick={()=>openNote(n.id)}>{n.text}</button><span className="lg-quote-n">{[n.resolved_at?'closed':'open',n.blocking&&!n.resolved_at?'must fix':''].filter(Boolean).join(' · ')}</span>{lessonsOn&&lessons&&n.created_by===viewerId&&<LessonControl from={{note_id:n.id}} lessons={lessons} blocked={mutationsBlocked||!online} send={lessonSend} refused={refused}/>}</span></li>)}</ol></section>}
    {!onCard&&step&&reasons.length>0&&<section className="lg-card" aria-label="Before this can be approved"><p className="lg-card-k"><Glyph name="lock"/>Before this can be approved</p><ul className="lg-rv-list">{reasons.map(reason=><li key={reason}>{sentAssembly&&reason===BIND_REASON?'Confirm the assembly sent with this file, in the bar below.':reason}</li>)}</ul></section>}
    {!version&&!onCard&&<MaterialStrip data={data} onSelect={chooseSource} pilot={pilot}/>}
    {/* The move to Frames concerns the whole commercial, so it waits at the foot of the column, after everything about the file on screen. */}
    {tracked&&line&&!framed&&!oneAnimatic(line)&&line.shots.length>0&&<MoveToFrames blocked={mutationsBlocked||!online} onMove={()=>{void send({action:'move_to_frames'},'Moved to Frames. Each shot\'s 3D frame now stands beside its still.');}} refusal={refusedAt(refused,'move_to_frames')}/>}
   </CandidateContext>
  </aside>
  <div className="lg-bottom" hidden={mapOpen}><div className="lg-rv-stack">{drawerOpen?null:notices}
   {/* A delivered commercial is read only: no bar asks him for a decision. The banner above says why. */}
   {delivered?null:onCard&&cardHere?.current?<CardBar key={cardHere.current.id} shot={stepTitle} state={cardHere} ready={cardRead.status==='ready'} ceiling={ceiling} stills={stills} onStills={n=>setCardStills({key:faceKey,n})} composer={cardComposer} onComposer={setCardComposer} lessonsOn={lessonsOn} busy={busy} held={!!pending||!recoveryReady} offline={!online} viewer={viewerId}
     takeBack={cardTaken?{from:cardTaken.from,until:cardTaken.until,onTakeBack:()=>{void takeBackApproval(cardTaken);}}:null} next={upNext?{title:upNext.title||'Next waiting',label:upNext.label}:null} onApprove={approveCard} onRequest={requestCardChanges} onNext={()=>{if(nextId)goWaiting(nextId);}}
     mapButton={<MapButton waitingWords={waitingWords(waitingCount)+(waitingCount?' on you':'')} waiting={waitingCount} onMap={()=>railView?setMapOpen(true):setPanel('queue')}/>} follow={<TakeBackPill takeBacks={takeBacks} skip={cardHere.current.id} disabled={mutationsBlocked||!online} onTakeBack={takeBackApproval}/>}/>
   :heldOn?<><TakeBackPill takeBacks={takeBacks} disabled={mutationsBlocked||!online} onTakeBack={takeBackApproval}/><HeldBar take={heldOn} shown={heldShown} busy={busy} blocked={mutationsBlocked||!online||stage!=='review'} currentNumber={currentVersion?.number??null} onBack={()=>{if(step)chooseStep(step.id);}} onPutUp={()=>{if(step)void placeExisting(putUpRequest(step.id,heldOn,step.role==='clip'),nameOf(step.id));}}/></>
   :<DecisionBar key={step?.id+':'+(version?.id||'')} mode={mode} step={step} version={version} current={decidable} currentNumber={currentVersion?.number??null}
     lessonsOn={lessonsOn} option={onOption&&optionSet&&decidable?{letter:onOption.letter,words:setWords(optionSet)}:null} caution={[framingCaution(inspection),lessonSum?notFollowedWords(lessonSum.notFollowed):null].filter(Boolean).join(' ')||null} underGate={putUp?underGateWords(putUp.mean):null}
     beside={(onOption&&!decidable)||strayOn?{status:(onOption&&optionSet?optionTag(optionSet,version?.id):'An option')+' · beside this step',line:step?.state==='approved'?'You approved another option at this step. This one stays on record.':withdrawn?'The session withdrew this option.':'The session’s lead has not arrived, so nothing can be decided on this option yet.'}:null} withdrawn={withdrawn} loaded={loaded} busy={busy} offline={!online} held={!!pending||!recoveryReady} needsWatched={needsPlayback} needsHeard={needsSound} watched={watched} heard={heard} onWatched={setWatched} onHeard={setHeard}
   reasons={sentAssembly?reasons.filter(r=>r!==BIND_REASON):reasons} assembly={sentAssembly?{words:assemblyWords(sentAssembly),items:sentAssembly.items.map(itemWords),onConfirm:()=>{void confirm();}}:null} closes={closes.length} approved={approvedInfo} sentBack={sentBack} relayed={!!relayedHere} delivery={barDelivery} waitingWords={waitingWords(waitingCount)+(waitingCount?' on you':'')} thing={thingWords(step?.role||'',record?.tier??null,version?.mime)} cost={record?.cost??(step&&waitingIds.includes(step.id)?atRiskHere(spend,step.id):null)} opens={barOpens(record?.unlocks||[],current?(worked.figures as {next_opens?:unknown}|undefined)?.next_opens:null,step?.id)} cap={capHere} locked={lockedWords} onTakeBackDraft={draftUnderFinal(line,step,version?.id)?takeBackDraft:undefined}
   composer={composer} onComposer={setComposer} part={part} onPart={setPart} mediaTime={()=>mediaRef.current&&loaded?clampMoment(mediaRef.current.currentTime,version?.duration_ms):null} takeBacks={takeBacks} now={now} next={upNext} waiting={waitingCount}
   onApprove={approve} onRequest={requestChanges} onTakeBack={takeBackApproval} onNext={()=>{if(nextId)goWaiting(nextId);}} onOpenCurrent={()=>{if(currentVersion)(version&&/^(video|audio)\//.test(version.mime)&&/^(video|audio)\//.test(currentVersion.mime)?openAtMoment:chooseVersion)(currentVersion.id);}} home={mode==='pilot'?HOME:undefined} onMap={()=>railView?setMapOpen(true):setPanel('queue')} onAdd={()=>setPanel('uploads')}/>}</div></div>
 </main>:<main className="lg-main line-main"><div className="line-statebar"><span className={mode==='validation'?'review-test-label':''}>{mode==='validation'?'TEST WORKSPACE · no commercial approvals':workspaceName+(intake?' · EVIDENCE INTAKE':'')}</span><span className={online?'':'is-offline'}><i/>{!online?'Offline · showing saved records':line?.updated_at?'Saved '+sourceAge(line.updated_at,now):line?'Nothing saved yet · checked '+sourceAge(checked,now):'Saved records not loaded yet'}</span><span>Paid generation off</span></div>
 {intake&&<p className="review-intake-note" role="note"><Info size={15} aria-hidden="true"/><span>Evidence intake only. Imported files, reported decisions, source notes and provider observations are records of what happened elsewhere. They do not approve anything here.{kept&&<> Review is closed for now. What it saved is kept and can be read under <a href="#review-records-kept">Review records kept</a>.</>}</span></p>}
 {data&&mode==='pilot'&&<AccountMeter rows={meterRows} compact/>}
 {drawerOpen?null:notices}
 {!data?<section className="review-workspace-empty"><AlertCircle size={30}/><h1>We couldn’t load your workspace</h1><p>Your saved files and reviews are unchanged.</p><Button onClick={refresh}><RotateCcw size={15}/>Try again</Button></section>:<>
 <div className="line-content-heading"><div><div className="review-context"><span>{intake?'EVIDENCE':shownView==='source'?'SOURCE REVIEW':'PRODUCTION REVIEW'}</span><i/><span>{shownView==='source'&&sourceRecord?sourceKind(sourceRecord,pilot):intake?'Awaiting first source':friendly[step?.state||'locked']}</span></div><h1>{title}</h1></div><div className="line-select-controls"><Button variant="outline" onClick={()=>setPanel('queue')}>Browse materials<ChevronDown size={14}/></Button></div></div>
 <div className="line-focus-grid"><section className="line-focus-content">
 <div className="review-player-shell"><div className="review-canvas-bar"><div><SourceGlyph mime={previewType||'text/plain'} size={16}/><span>{sourceRecord?'Original source':'Awaiting source evidence'}</span></div><div>{previewType&&<small>{previewType.split('/')[1].toUpperCase()}</small>}<button aria-label="Source file details" title="Source file details" onClick={()=>setPanel('sources')}><Info size={18}/></button></div></div>
 <div className={'line-media '+(previewType?.startsWith('text/')?'review-document-canvas':'')+(previewType?.startsWith('audio/')?' review-audio-canvas':'')}>
 {sourceRecord?(sourceAsset?.url?<SourceContent key={sourceRecord.id} source={sourceRecord} url={sourceAsset.url} mediaRef={mediaRef} onReady={setLoaded}/>:<div className="line-empty"><FileUp size={30}/><h2>Restore the original file</h2><p>The record is safe. Add its original bytes to see it here.</p><Button onClick={()=>setPanel('sources')}>Restore source</Button></div>):<div className="line-empty"><div className="review-empty-icon"><FileUp size={30} aria-hidden="true"/></div><span className="review-eyebrow">Evidence intake</span><h2>No source evidence yet</h2><p>Record the current source files here, or import an existing production. Review stays closed until its owner opens it.{kept&&' What review saved earlier is kept and listed further down this page.'}</p><Button onClick={()=>setPanel('sources')}><FileUp size={16}/>Add source evidence</Button><a className="review-empty-link" href={'/production-line/import?'+query}>Import existing production<ArrowRight size={15}/></a></div>}
 </div>
 <div className="review-canvas-footer"><span>{sourceRecord?sourceRecord.name:'Private source files'}</span><div><span className="review-source-badge">SOURCE ONLY</span></div></div></div>
 {sourceRecord&&<>
 <div className="review-source-context"><Info size={16}/><div><p>{sourceRecord.kind==='structural_guide'?(pilot?'Partial structural guide. Full animatic approval is still locked.':'Structural guide. It approves no production step.'):sourceClaims.length?'Reported historical approval applies to this exact source only.':'Source material for inspection. Production approvals stay separate.'}</p><details className="line-identity" open={intake}><summary>Scope & provenance<ChevronDown size={12}/></summary>{intake&&<><p>Role: {sourceRole(sourceRecord.kind)}</p><p>{sourceRecord.provenance}</p></>}<p>{sourceRecord.limitations}</p>{sourceClaims.map(c=><div className="review-claim" key={c.id}><strong>Reported by {c.reported_approver} · {c.scopes.join(', ')}</strong><p>{c.exclusions}{!data.source_assets.find(a=>a.id===c.receipt_id)?.available&&' Supporting receipt is currently unavailable.'}</p></div>)}<p>{sourceRecord.name}</p><code>{sourceRecord.hash}</code>{sourceRecord.external_id&&<p>External version ID: {sourceRecord.external_id}</p>}<p>Source time: {sourceTime(sourceRecord)} · Recorded {stamp(sourceRecord.created_at)}</p><Button variant="outline" onClick={()=>setPanel('sources')}>Source evidence</Button></details></div></div>
 {canPlace&&sourceAsset?.available&&sourceAsset.url&&<PlaceExisting key={'place:'+sourceRecord.id} source={sourceRecord} url={sourceAsset.url} steps={data.steps} placing={{name:nameOf,opens:placeOpens,send:placeExisting,refused,line}} blocked={mutationsBlocked||!online}/>}
 <MaterialStrip data={data} selectedId={sourceRecord.id} onSelect={chooseSource} pilot={pilot}/>
 </>}
 {intake&&<EvidenceLedger data={data}/>}
 {intake&&kept&&<ReviewRecordsKept data={data} endpoint={endpoint}/>}
 </section><aside className="review-detail review-inspector">{sourceControls}</aside></div>
 </>}
 </main>}
 {data&&!reviewing&&<div className="review-mobile-bar"><button className="review-mobile-notes" onClick={()=>setPanel('history')}><MessageSquare size={17}/>{sourceNotes.length}<span className="sr-only">notes</span></button><Button disabled={busy||(intake&&!sourceRecord&&!pending)} onClick={()=>{if(pending){setPanel('');document.getElementById('save-recovery')?.focus();document.getElementById('save-recovery')?.scrollIntoView({behavior:'smooth',block:'center'});}else setPanel('feedback');}}>{pending?'Check pending save':'Add source feedback'}<ArrowRight size={16}/></Button></div>}
 {data&&<ToolsSheet open={drawerOpen} title={({tools:'Workspace',feedback:'Source feedback',queue:'Browse materials',sources:'Source evidence',settings:'Owner & plan',uploads:'Versions & uploads',history:'Notes & history',budget:mode==='validation'?'Test budget & recovery':'Credits',lessons:'Lessons',hold:'Holds',assembly:'Assembly & private release',rollout:'Rollout stage'} as Record<string,string>)[openPanel]||'Tools'}
  tabs={openPanel==='feedback'?[]:drawerNav.filter(([id])=>(!intake||intakePanels.includes(id))&&(!pilotPanels.includes(id)||mode==='pilot')).map(([id,label])=>({id,label:id==='budget'&&mode==='validation'?'Test budget':label}))} current={openPanel} onTab={setPanel} onClose={()=>setPanel('')} notices={drawerOpen?notices:null}>
 {openPanel==='feedback'&&<div className="review-mobile-composer">{sourceControls}</div>}
 {openPanel==='tools'&&<>{!intake&&shownView==='production'&&step&&<><SkipControl key={step.id+':'+(step.skip?.id||'')} step={step} data={data} blocked={mutationsBlocked||!online} send={send} refused={refused}/>{version&&current&&!approvedInfo&&step.scopes.length>1&&<p><Button variant="outline" onClick={()=>{setPart(part?null:[]);setPanel('');}}>{part?'Approve every criterion of this step':'Approve part of this step'}</Button></p>}</>}{intake?<p>{/^Evidence intake/.test(data.next_action)?data.next_action:'Evidence intake · record the current source files'}</p>:<p>{line?.owner||'Owner assignment pending'} · {nextSaid(railView,data.steps,data.next_action,nameOf)}</p>}<p>Last saved {line?.updated_at?stamp(line.updated_at):'No activity'}. Checked {sourceAge(checked,now)}. Saved records are not continuous provider monitoring.</p>{mode==='pilot'&&<p><a href={'/production-line/import?'+query}>Import existing production</a></p>}{mode==='validation'&&<a href={pilot?'/production-line':'/production-line?'+query}>{pilot?'Return to real pilot':'Return to the real workspace'}</a>}</>}
 {openPanel==='queue'&&<><p className="review-drawer-intro">{intake?'Inspect the recorded source material.':'Choose a production step or inspect the original source material.'}</p>{!intake&&<><h3>Production steps</h3><div className="line-steps">{data.steps.map(s=><button key={s.id} className="line-step" onClick={()=>chooseStep(s.id)}><strong>{s.title}</strong><small>{stepSaid(railView,s)}</small></button>)}</div></>}<h3>Source material</h3>{line?.evidence?.records.filter(s=>s.kind!=='approval_receipt').map(s=><Button variant="outline" className="review-source-choice" key={s.id} onClick={()=>chooseSource(s.id)}><SourceGlyph mime={s.mime}/><span><strong>{sourceTitle(s,pilot)}</strong><small>{s.name}{(line?.evidence?.records.filter(item=>item.name===s.name).length||0)>1?' · file '+((line?.evidence?.records.findIndex(item=>item.id===s.id)||0)+1):''}</small></span></Button>)}{intake&&!line?.evidence?.records.length&&<p className="quiet">No source file is recorded yet.</p>}</>}
 {openPanel==='sources'&&<EvidencePanel data={data} blocked={mutationsBlocked||!online} send={send} upload={uploadSource} intake={intake} pilot={pilot} placing={canPlace?{name:nameOf,opens:placeOpens,send:placeExisting,refused,line}:undefined}/>}
 {openPanel==='settings'&&<><ActsCard acts={actsHere} commercial={commercialTitle} when={iso=>whenWords(iso,now)} blocked={mutationsBlocked||!online} send={send} refused={refused}/>{planStanding&&<PlanChangeCard change={planStanding} commercial={commercialTitle} when={whenWords(planStanding.said_at,now)} blocked={mutationsBlocked||!online} send={send} refused={refused}/>} {framed&&line&&<RetiredVideos versions={line.versions.filter(v=>v.node_id==='scene'||v.node_id==='animatic')} fileUrl={fileUrl}/>}<details className="line-plan" open><summary>Owner & shot list</summary><form onSubmit={configure}><div className="form-row"><label>End-to-end owner<input name="owner" defaultValue={line?.owner==='Owner assignment pending'?'':line?.owner} required maxLength={160}/></label><label>Speech in this film<select name="speech" defaultValue={line?.speech_required?'yes':'no'}><option value="yes">Yes · early voice approval required</option><option value="no">No dialogue</option></select></label></div><ShotListEditor key={(line?.plan_version||0)+':'+(line?.shots.map(shot=>shot.id).join(',')||'')} saved={line?.shots||[]}/><Refusal said={refusedAt(refused,'configure')}/><Button disabled={mutationsBlocked||!online}>{pilot?'Save pilot plan':'Save plan'}</Button></form></details>
 {/* Standing rules for this commercial, one form under the owner and the shot list. Every rule is off until he saves it here. */}
 {!person&&mode==='pilot'&&!!data?.people?.length&&<LeadCard lead={data.lead||null} people={data.people} blocked={busy||!online} onSet={chooseLead}/>}
 {atReview&&line&&<RulesPanel line={line} steps={data.steps} guard={rawGuard} switches={WAVE2} blocked={mutationsBlocked||!online} send={send} refused={refused}/>}
</>}
 {openPanel==='lessons'&&<LessonsPanel lessons={rawLessons} projectId={projectId} sending={!!rules.lessons} blocked={mutationsBlocked||!online||!atReview} send={lessonSend} refused={refused}/>}
 {openPanel==='uploads'&&<><p>{step?.title} · Files up to 100 MB. A new version reopens affected approvals.</p>{versions.length>0&&<label>Exact review version<select value={version?.id||''} onChange={e=>chooseVersion(e.target.value)}>{[...versions].reverse().map(v=><option key={v.id} value={v.id}>{versionLabel(v)}</option>)}</select></label>} {version&&!asset?.available&&<form className="line-upload" onSubmit={e=>upload(e,true)}><h3>Retry original upload</h3><input name="file" type="file" required/><Button disabled={mutationsBlocked||!online}>Retry same version</Button></form>}
 <form className="line-upload" onSubmit={e=>upload(e)}><h3>{versions.length?'Upload a revised version':'Add the first version'}</h3><input name="file" type="file" required accept={step?.role==='endcard'?'image/png,image/jpeg,image/webp,video/mp4':step?.role==='reference'?'image/png,image/jpeg,image/webp':step?.role==='script'?'.txt,.md,text/markdown,application/pdf':['voice','music'].includes(step?.role||'')?'audio/*':'video/mp4,video/webm,video/quicktime'}/>{step?.role==='endcard'&&<p className="quiet">The End card step takes PNG, JPEG, WebP or MP4. Review its picture, copy, brand and call to action here; review sound with the full cut.</p>}<p className="quiet">Private review file, up to 100 MB. A new version retains earlier comments and reopens affected downstream approvals.</p><Refusal said={refusedAt(refused,'register')}/><Button disabled={mutationsBlocked||!online||!line?.shots.length}>{busy?'Saving…':'Upload new version'}</Button></form></>}
 {openPanel==='budget'&&(mode==='validation'?<SimulationPanel data={data} blocked={mutationsBlocked||!online} send={send}/>:<CreditsPanel key={step?.id||''} canCap={stage==='review'} spend={spend} caps={caps} shots={line?.shots||[]} steps={data.steps} step={intake?undefined:step} stepName={stepTitle} shotName={shotIndex>=0?'Shot '+(shotIndex+1):''} name={nameOf} blocked={mutationsBlocked||!online} send={send} refused={refused} lead={atReview?<GuardCard guard={rawGuard} relay={heardOfRelay} serverTime={data.server_time} projectId={projectId} required={!!rules.guard}/>:undefined}><AccountSummary rows={meterRows} unavailable={!online}/><AccountMeter rows={meterRows} detailed unavailable={!online}/><AccountReadingForm blocked={mutationsBlocked||!online} send={send} refused={refused}/><p className="quiet">Each number is the last reading of that account, with who reported it and when. A reading reserves nothing and authorizes no spend.</p></CreditsPanel>)}
 {openPanel==='budget'&&mode==='pilot'&&line&&<VoiceBatches line={line}/>}
 {openPanel==='hold'&&<HoldControl key={step?.id||''} step={step} stepName={stepTitle} shotName={shotIndex>=0?'Shot '+(shotIndex+1):''} holds={holds} name={nameOf} blocked={mutationsBlocked||!online} send={send} refused={refused}/>}
 {openPanel==='assembly'&&<FinalCutPanel data={data} version={version?.node_id==='final'?version:line?.versions.find(v=>v.id===line.current.final)} blocked={mutationsBlocked||!online} send={send} onConfirm={confirm} pilot={pilot}/>}
 {openPanel==='rollout'&&<><p className="review-drawer-intro">Its owner decides when this commercial moves between stages. Nothing here advances by itself.</p><RolloutControl projectId={projectId} title={commercialTitle} initial={null} revision={data.rollout?.revision??0} onChanged={applyRollout}/></>}
 {openPanel==='history'&&<>{shownView==='source'?<><h3>Source notes</h3>{sourceNotes.length?sourceNotes.map(n=><SourceNoteRecord key={n.id} note={n} onJump={()=>{setPanel('');if(mediaRef.current)mediaRef.current.currentTime=n.at_ms!/1000;}}/>):<p>No notes on this source yet.</p>}</>:<> {version&&!extras?.beside&&<form className="line-upload review-add-note" onSubmit={e=>{e.preventDefault();void addNote(e.currentTarget);}}><h3>Add a note on v{version.number}</h3><textarea name="text" aria-label="Note" rows={3} required maxLength={4000} placeholder="A note for the record. To send this version back, use Request changes."/><label className="line-check"><input type="checkbox" name="blocking"/><span>Hold approval until this is resolved</span></label><Refusal said={refusedAt(refused,'note',version.id)}/><Button variant="outline" disabled={mutationsBlocked||!online}>Save note</Button></form>}<h3>Notes & revisions</h3>{notes.length?notes.map(n=><article className="review-record" id={'note-'+n.id} key={n.id}><strong>{n.blocking?'Blocking issue':'Note'} · v{line?.versions.find(v=>v.id===n.version_id)?.number}{n.start_ms!==null?' · '+fmt(n.start_ms):''}{n.x!==null?' · image pin':''}</strong><p>{n.text}</p>{n.version_id===version?.id&&n.start_ms!==null&&<Button variant="outline" onClick={()=>{setPanel('');if(mediaRef.current)mediaRef.current.currentTime=n.start_ms!/1000}}>Jump to {fmt(n.start_ms)}</Button>}<small>{stamp(n.created_at)} · {n.resolved_at?'Resolved: '+n.resolution:'Open'}</small>{lessonsOn&&lessons&&n.created_by===viewerId&&<LessonControl from={{note_id:n.id}} lessons={lessons} blocked={mutationsBlocked||!online} send={lessonSend} refused={refused}/>}<form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await send({action:n.resolved_at?'reopen_note':'resolve_note',note_id:n.id,explanation:f.get('explanation')},n.resolved_at?'Note reopened':'Resolution saved in history')}}><input name="explanation" required placeholder={n.resolved_at?'Why reopen this note?':'How was this addressed?'} maxLength={2000}/><Refusal said={refusedAt(refused,['resolve_note','reopen_note'],n.id)}/><Button variant="outline" disabled={mutationsBlocked||!online}>{n.resolved_at?'Reopen':'Resolve note'}</Button></form></article>):<p className="quiet">No notes for this step yet</p>}
</>}<section className="line-audit"><div className="section-head"><h2>{intake?(kept?'History':'Intake history'):'Decision history'}</h2><a href={endpoint+'&export=1'}>Export audit & versions</a></div>{data.audit?.length?data.audit.slice(-12).reverse().map(e=><div className="line-audit-row" key={e.id}><strong>{auditKind[e.kind]||e.kind.replaceAll('_',' ')}</strong><span>{stamp(e.created_at)}</span><small>{auditSummary(e.data.details,nameOf)}</small>{lessonsOn&&lessons&&saidBack(e,viewerId)&&<LessonControl from={{decision_id:e.id}} lessons={lessons} blocked={mutationsBlocked||!online} send={lessonSend} refused={refused}/>}</div>):<p className="line-pad quiet">{intake?'No intake records saved yet':pilot?'No pilot actions saved yet':'No actions saved yet'}</p>}</section></>}
 </ToolsSheet>}
 </div>;
}
