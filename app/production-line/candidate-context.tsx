'use client';
import type {ReactNode} from 'react';
import {framingWords,adjustmentWords,compositeWords,frameWords,type ProducerReview,type DeterministicReview,type AdjustmentReview,type CompositeReview,type FrameReview,type EndcardFrameReview} from '../../lib/production-line/producer-review';
import {productionTime} from '../../lib/display-time';
import {plainText,type Tier} from '../../lib/production-line/gate';
import {formatCredits,ageShort} from '../../lib/production-line/accounts';
import {Glyph,Mark} from './stage-rail';

// What stands beside a version: how it arrived, its tier, what the session reported about it, and what approving it opens.
// Everything a session wrote is shown as plain text under its own heading. None of it ticks, presets or decides anything.
export type RecordView={via:'relay'|'owner';produced_by:string;tier:Tier;historic:boolean;cost:string|null;model:string|null;unlocks:{label:string;quote:string|null}[];checks:{name:string;result:string;could:string;could_not:string}[];questions:string[];addresses:string[];inputs:{node_id:string;sha256:string}[];bought_before_approval:boolean;withdrawn_at:string|null};
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{},list=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const words=(v:unknown,max:number)=>typeof v==='string'?plainText(v,max).trim():'';
// An amount is shown only when it reads as an exact number of a named unit. Anything else shows no figure, never a zero.
export function amountWords(raw:unknown):string|null{
 const a=obj(raw),amount=a.amount_minor,scale=a.scale,unit=words(a.unit,20);
 if(typeof amount!=='number'||!Number.isSafeInteger(amount)||amount<0||typeof scale!=='number'||!Number.isInteger(scale)||scale<0||scale>6||!/^[A-Z][A-Z0-9_]{1,19}$/.test(unit))return null;
 return formatCredits({amount_minor:amount,scale})+' '+unit;
}
// The record the server keeps beside a version, read field by field. Until every version carries one this is often null, and the page says nothing it does not know.
export function readRecord(raw:unknown):RecordView|null{
 const r=obj(raw);if(r.via!=='relay'&&r.via!=='owner')return null;const job=obj(r.job),tier:Tier=r.tier==='draft'||r.tier==='final'?r.tier:null;
 if(r.via==='owner')return {via:'owner',produced_by:'',tier,historic:false,cost:null,model:null,unlocks:[],checks:[],questions:[],addresses:[],inputs:[],bought_before_approval:false,withdrawn_at:null};
 return {via:'relay',produced_by:words(r.produced_by,60),tier,historic:job.historic===true,cost:amountWords(job.charge),model:words(job.model,120)||null,
  unlocks:list(r.unlocks).slice(0,3).map(u=>({label:words(obj(u).label,120),quote:amountWords(obj(u).quote)})).filter(u=>u.label),
  checks:list(r.checks).slice(0,6).map(c=>({name:words(obj(c).name,80),result:words(obj(c).result,200),could:words(obj(c).could_perceive,300),could_not:words(obj(c).could_not_perceive,300)})).filter(c=>c.name||c.result),
  questions:list(r.open_questions).slice(0,6).map(q=>words(q,300)).filter(Boolean),addresses:list(r.addresses_note_ids).filter((id):id is string=>typeof id==='string').slice(0,20),
  inputs:list(r.inputs).slice(0,12).flatMap(i=>{const input=obj(i);return typeof input.node_id==='string'&&typeof input.sha256==='string'?[{node_id:input.node_id,sha256:input.sha256}]:[];}),
  bought_before_approval:r.bought_before_approval===true,withdrawn_at:typeof r.withdrawn_at==='string'&&r.withdrawn_at?r.withdrawn_at:null};
}
// What the decision bar says an approval opens. One job: that job and its quote. More than one: every label, and an amount only where it is the whole of it,
// which is the sum the figures line gives. That line speaks of the first step that waits on him and adds the quotes only when every one is in HF, so the sum is
// taken only while it names the step on screen. Otherwise no amount is given: the card beside the file lists each job with its own, and the first quote alone,
// beside Approve, would understate what he is about to open.
export function barOpens(unlocks:RecordView['unlocks'],next:unknown,stepId:string|undefined):{label:string;quote:string|null}|null{
 if(!unlocks.length)return null;if(unlocks.length===1)return unlocks[0];
 const n=obj(next),sum=!!stepId&&n.step_id===stepId?amountWords({...obj(n.cost),unit:'HF'}):null;
 return {label:unlocks.map(u=>u.label).join(', '),quote:sum};
}
export const recordFor=(line:unknown,versionId:string|undefined):RecordView|null=>{const all=obj(obj(line).candidates);return versionId&&Object.prototype.hasOwnProperty.call(all,versionId)?readRecord(all[versionId]):null;};
export const tierWords=(tier:Tier)=>tier==='draft'?'480p draft':tier==='final'?'1080p final':'';
export const placedWords=(record:RecordView|null)=>!record?'':record.via==='owner'?'Added by you':'Placed by the relay for '+(record.produced_by||'a producing session');
// The short name of what is on screen, as the bar's cost line says it: "This still", "This draft".
export const thingWords=(role:string,tier:Tier,mime='')=>role==='endcard'&&mime.startsWith('video/')?'This motion end card':role==='clip'?(tier==='draft'?'This draft':tier==='final'?'This final':'This clip'):role==='reference'||role==='endcard'?'This still':role==='voice'||role==='music'?'This audio':role==='script'?'This script':'This file';

// The spec keeps an earlier version's pins off the film until he holds compare. The plan for the loop draws them on the new version, so he can see at a
// glance whether what he pinned was fixed. Tonight they are drawn, dashed, and this is the one switch.
export const EARLIER_PINS_AT_REST=true;
export type EarlierNote={id:string;number:number;text:string;where:string;version:number|null;addressed:boolean;must_fix:boolean};
// The shot before and the shot after the one on screen, each with the current still of its reference, so he can judge one frame against the frames it sits between.
// thumb is null while that shot has no still whose picture can be shown. href leads to that shot's reference, and to its exact version when it has one.
export type Neighbour={number:number;title:string;step_id:string;thumb:string|null;href:string};
export type Neighbours={before:Neighbour|null;after:Neighbour|null};
// Null for a step that belongs to no shot and for a commercial of one shot. The first shot has nothing before it and the last has nothing after it.
export function neighboursOf(shots:readonly {id:string;title:string}[],shotId:string|null|undefined,still:(shotId:string)=>{version_id:string;thumb:string|null}|null,href:(stepId:string,versionId:string)=>string):Neighbours|null{
 const at=shotId?shots.findIndex(shot=>shot.id===shotId):-1;if(at<0||shots.length<2)return null;
 const one=(i:number):Neighbour|null=>{const shot=shots[i];if(!shot)return null;const now=still(shot.id),step=shot.id+':reference';return {number:i+1,title:plainText(shot.title,120),step_id:step,thumb:now?.thumb||null,href:href(step,now?.version_id||'')};};
 return {before:one(at-1),after:one(at+1)};
}
// tag: one more tag beside the title, such as "Card v2" or "Option B of 2". placedLine: the line under the title, where the page has its own words for it.
// beside: the version on screen stands beside its step: a take held back under his likeness gate, or an option he has not picked. It never replaced anything, so
// it is never called a replaced version, and nobody withdrew a take that was held back, so that is never said of one.
// before: what the page puts after the lead and ahead of the neighbours. noteExtra: what it adds under one of his earlier notes, by the note's id.
export type ContextProps={title:string;sub?:string;version?:{number:number;created_at:string}|null;current:boolean;record:RecordView|null;now:number;tag?:string;placedLine?:string;beside?:''|'held_back'|'alternate';before?:ReactNode;noteExtra?:(noteId:string)=>ReactNode;
 madeFrom?:{label:string;number:number|null;words:string;thumb:string|null}[];
 // relayed: the note is his words as a session quoted them from its chat when it sent that version back, so it is said as that and never as a note he wrote here.
 previous?:{number:number;note:string|null;relayed?:boolean;thumb:string|null;hold:boolean;timed?:boolean}|null;onCompare?:(on:boolean)=>void;onOpenPrevious?:()=>void;
 earlier?:EarlierNote[];skip?:{reason:string;when:string;sent?:boolean}|null;spendLine?:string|null;capLine?:string|null;finished?:boolean;lead?:ReactNode;children?:ReactNode;
 neighbours?:Neighbours|null;onNeighbour?:(stepId:string)=>void};
// lead: what the page puts straight under the title, such as a hold on the step. children: what it adds at the foot.
// finished: a clip whose record names no tier. It is neither a draft nor a final, so approving it counts as the finished clip, and the card says so.
// skip.sent: he sent the version at a marked step back. The server takes no session's file at a marked step, so the card says what he can do.
// neighbours: the strip of the shot before and the shot after. A plain click moves within the page through onNeighbour; any other click is the browser's, so a neighbour opens in a tab of its own.
export default function CandidateContext({title,sub,version,current,record,now,madeFrom=[],previous,onCompare,onOpenPrevious,earlier=[],skip,spendLine,capLine,finished=false,lead,children,neighbours,onNeighbour,tag,placedLine,beside='',before,noteExtra}:ContextProps){
 const placed=placedWords(record),age=version&&Number.isFinite(Date.parse(version.created_at))&&Number.isFinite(now)?ageShort(version.created_at,now):'',tier=record?tierWords(record.tier):'',withdrawn=!!record?.withdrawn_at&&beside!=='held_back';
 const hold=(on:boolean)=>()=>onCompare?.(on);
 return <>
  <div><div className="lg-titleline"><h1 className="lg-title">{title}</h1>{version&&<span className="lg-tag">v{version.number}</span>}{tier&&<span className="lg-tag is-quiet lg-rv-outline">{tier}</span>}{record?.historic&&<span className="lg-tag is-quiet lg-rv-outline">Made before the loop</span>}{finished&&<span className="lg-tag is-quiet lg-rv-outline">Counts as the finished clip</span>}{tag&&<span className={'lg-tag'+(beside==='held_back'?' is-care':'')}>{tag}</span>}{version&&!current&&!beside&&<span className="lg-tag is-care">Replaced version</span>}{withdrawn&&<span className="lg-tag is-care">Withdrawn</span>}</div>
   {sub&&<p className="lg-sub">{sub}</p>}
   {placedLine?<p className="lg-placed">{placedLine}</p>:version&&(placed||age)&&<p className="lg-placed">{[placed,age].filter(Boolean).join(' · ')}</p>}
   {/* What approving sets going, first and plain, with its cost: the one fact his decision turns on. The file's own figures follow, quieter. */}
   {record?.via==='relay'&&record.unlocks.length>0&&<p className="lg-rv-opens lg-num"><Glyph name="arrow"/><span>Approving opens {record.unlocks.map(u=>u.label+(u.quote?' · '+u.quote:'')).join(', then ')}</span></p>}
   {record?.via==='relay'&&record.cost&&<p className="lg-placed lg-num">Reported cost {record.cost}{record.model?' · '+record.model:''}</p>}
   {spendLine&&<p className="lg-placed lg-num">{spendLine}</p>}
   {capLine&&<p className="lg-placed lg-num">{capLine.charAt(0).toUpperCase()+capLine.slice(1)}</p>}</div>
  {lead}
  {before}
  {neighbours&&<section className="lg-card lg-rv-near" aria-label="Neighbours"><p className="lg-card-k">Neighbours</p><div className="lg-rv-nearrow">{[neighbours.before,neighbours.after].map((n,i)=>n?<a key={n.step_id} className="lg-rv-nearby" href={n.href} aria-label={'The shot '+(i?'after':'before')+': Shot '+n.number+', '+n.title+(n.thumb?'. Open its current still':'. It has no still to show yet')} onClick={e=>{if(!onNeighbour||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();onNeighbour(n.step_id);}}>{n.thumb?<span className="lg-thumb">{/* Private media stays on the authenticated Site route. */}<img src={n.thumb} alt="" loading="lazy"/></span>:<span className="lg-thumb lg-thumb--none"><span>No still yet</span></span>}<span className="lg-rv-neark">{i?'After':'Before'} · Shot {n.number}</span><span className="lg-rv-nearn">{n.title}</span></a>:<span key={i?'after':'before'} className="lg-rv-nearby is-none" aria-hidden="true"/>)}</div></section>}
  {skip&&<div className="lg-skip"><Mark look="not_reviewed_here"/><b>Not reviewed here</b><p>{skip.reason}</p><p>{skip.when}. It was never approved in the app.</p>{skip.sent&&<p>You sent this version back while the mark is in place. A session cannot send a new version here until you withdraw the mark, or you can upload one yourself.</p>}</div>}
  {withdrawn&&<div className="lg-banner" role="status"><Glyph name="caution"/><span><b>The producer withdrew this version.</b> It can no longer be decided. A new version will follow.</span></div>}
  {record?.bought_before_approval&&<div className="lg-banner" role="note"><Glyph name="caution"/><span><b>Bought before approval.</b> The session reported this job as submitted before the newest approval among the steps above it.</span></div>}
  {madeFrom.length>0&&<section className="lg-card" aria-label="Made from"><p className="lg-card-k">Made from</p>{madeFrom.map((m,i)=><div className="lg-prev" key={i}>{m.thumb?<span className="lg-thumb">{/* Private media stays on the authenticated Site route. */}<img src={m.thumb} alt="" loading="lazy"/></span>:<span className="lg-thumb" aria-hidden="true"/>}<div><p className="lg-prev-k">{m.label} {m.number!==null&&<span className="lg-tag is-quiet">v{m.number}</span>}</p><p className="lg-prev-q">{m.words}</p></div></div>)}</section>}
  {record&&record.checks.length>0&&<div className="lg-checks"><p className="lg-card-k lg-rv-flush">Agent {record.checks.length===1?'check':'checks'} · advisory</p>
   <div className="lg-chips">{record.checks.map((c,i)=><details className="lg-rv-check" key={i}><summary className="lg-chip"><Glyph name="check"/>{[c.name,c.result].filter(Boolean).join(' · ')}</summary><p>Could perceive: {c.could||'not stated'}</p><p>Could not perceive: {c.could_not||'not stated'}</p></details>)}</div></div>}
  {record&&record.questions.length>0&&<section className="lg-card" aria-label="Questions from the session"><p className="lg-card-k">Questions from the session</p><ul className="lg-rv-list">{record.questions.map((q,i)=><li key={i}>{q}</li>)}</ul></section>}
  {previous&&<section className="lg-card" aria-label="Previous version"><div className="lg-prev">{previous.thumb?<span className="lg-thumb"><img src={previous.thumb} alt="" loading="lazy"/></span>:<span className="lg-thumb" aria-hidden="true"/>}<div><p className="lg-prev-k">Previous <span className="lg-tag is-quiet">v{previous.number}</span></p><p className="lg-prev-q">{previous.note?<>{previous.relayed?'Your word in chat, relayed by the session':'Your note'}: “{previous.note}”</>:'No note from you on it.'}</p></div>
   {previous.hold&&onCompare?<button type="button" className="lg-btn lg-btn--sm" aria-label={'Hold to see version '+previous.number+' with your pins'} onPointerDown={hold(true)} onPointerUp={hold(false)} onPointerLeave={hold(false)} onPointerCancel={hold(false)} onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();onCompare(true);}}} onKeyUp={hold(false)} onBlur={hold(false)}><Glyph name="layers"/><span className="lg-btn-t"><span>Hold to compare</span></span></button>:onOpenPrevious&&<button type="button" className="lg-btn lg-btn--sm" aria-label={previous.timed?'Open version '+previous.number+', paused at the moment you are on':undefined} onClick={onOpenPrevious}>{previous.timed&&<Glyph name="layers"/>}<span className="lg-btn-t"><span>{previous.timed?'Compare v'+previous.number+' at this moment':'Open v'+previous.number}</span></span></button>}</div></section>}
  {earlier.length>0&&<section className="lg-card" aria-label="Your earlier notes"><p className="lg-card-k">Your earlier notes · {earlier.length} open</p><ol className="lg-rv-notes">{earlier.map(n=><li key={n.id}><span className="lg-pinno" aria-hidden="true">{n.number}</span><span><span className="lg-rv-note">{n.text}</span><span className="lg-quote-n">{[n.version!==null?'v'+n.version:'',n.where,n.must_fix?'must fix':''].filter(Boolean).join(' · ')}</span>{n.addressed&&<span className="lg-chip">Producer says addressed</span>}{noteExtra?.(n.id)}</span></li>)}</ol></section>}
  {children}
 </>;
}

// Always visible for this exact version, including on a phone. Attribute the request to its reporting session; only the owner decides.
export function FramingExceptionNotice({review}:{review:ProducerReview|undefined}){
 const exception=review?.framing_exception;if(!review||!exception)return null;const request=exception.owner_request;
 return <section className="line-identity" role="note" aria-label="Disclosed framing exception"><strong>Disclosed framing exception · {framingWords(review)}</strong><p>{exception.mismatch}</p><p>Composition check: <b>fail</b> · {review.checks.composition.finding}</p>{exception.other_composition&&<p>Other composition findings: {exception.other_composition.finding}</p>}<p>This file is offered for your decision. The request to see it is not creative approval.</p><details><summary>Request to review · reported by {review.produced_by}</summary><p>{request.question}</p><blockquote>{request.reply}</blockquote><p>This chat evidence is reported by the producing session; the Site has not independently authenticated the conversation.</p><small>Question {request.question_message_id} · reply {request.reply_message_id}</small><p>Retained evidence SHA-256: <code>{request.evidence_sha256}</code></p></details></section>;
}
// A whole-frame light and colour adjustment says first, where he reads it, that nothing new was generated, which version was adjusted, with what, and that
// his decision is still required. The figures behind it are the producing session's report and are said to be.
export function AdjustmentNotice({review,from}:{review:AdjustmentReview;from:{number:number;approved:boolean;comparable:boolean}|null}){
 const which=from?'version '+from.number+(from.approved?', the one you approved,':''):'the version that stood at this step';
 return <section className="line-identity" role="note" aria-label="Whole-frame adjustment, nothing new generated"><strong>Whole-frame adjustment · nothing new was generated</strong><p>This is a light and colour adjustment of {which} made with {review.tool.name} {review.tool.version}: {adjustmentWords(review)}.</p><p>{from?.comparable?'Hold to compare shows version '+from.number+' as it was. ':''}Each colour of the earlier file becomes one colour here, at the same size, with nothing moved, added or removed, as the producing session reports from its colour-map check. The Site does not recompute it.</p><p>Your decision is still required.</p></section>;
}
export function AdjustmentDetails({review}:{review:AdjustmentReview}){
 const proof=review.colour_map_evidence,f=proof.output_format;
 return <div role="note" aria-label="Colour-map proof"><p><strong>Colour map · as reported.</strong> {proof.pixels.toLocaleString('en-US')} pixels and {proof.distinct_input_colours.toLocaleString('en-US')} distinct colours of the target checked by {proof.checker.name}: none became two colours. {f.width} × {f.height}, {f.bit_depth}-bit {f.channels.replace('_',' ')}, before and after.</p><p>{review.tool.name} {review.tool.version}, binary SHA-256 <code>{review.tool.binary_sha256}</code>. The command list and the map report stay with the producing session, pinned by hash. The 3D guide was compared by eye only; it was not an input.</p></div>;
}
// A local composite or fixed-mask repair says plainly that nothing new was generated, how it was made, what was compared, and what the pixel figures rest on.
const ORIGIN:Record<string,string>={existing_image:'existing image',generated_plate:'generated plate',font:'font',logo_artwork:'logo artwork',deterministic_graphic:'drawn graphic'};
// A composite of generated parts (the locked still method for a real person) says plainly that nothing new was generated at this step, which jobs made
// the plate and the person, where the figure was placed and from what, that nothing was redrawn, and what the pixel figures rest on.
// A still lifted from a clip's frame says first, where he reads it, which clip and which frame it is, when he approved that clip, that nothing new was
// generated, and that a retake or a take-back of the clip sends the still back to him. The extraction figures are the producing session's report.
export type LiftedFrom={shot:string;number:number;approved_at:string|null;standing:boolean};
export function FrameNotice({review,clip}:{review:FrameReview;clip:LiftedFrom|null}){
 const said=frameWords(review),which=clip?clip.shot+' v'+clip.number:'the clip it names',last=review.frame_evidence.last_frame;
 return <section className="line-identity" role="note" aria-label="Frame lifted from a clip, nothing new generated"><strong>{said[0].toUpperCase()+said.slice(1)} of {which}{clip?.approved_at?', approved '+productionTime(clip.approved_at):''} · nothing new was generated</strong><p>This still is that frame as it is, decoded at {review.frame_evidence.width} × {review.frame_evidence.height} with no scaling and saved as a PNG with {review.extraction.tool.name} {review.extraction.tool.version}, as the producing session reports. {last?'The clip made from it starts where '+which+' ends, on the same frame.':'The clip made from it starts on this frame of '+which+'.'}</p><p>{clip&&!clip.standing?'That clip no longer stands approved, so this still waits for a frame from the clip that does. ':'If that clip is retaken or you take its approval back, this still goes stale and comes back to you. '}Your decision is still required.</p></section>;
}
// An end card generated from a clip's frame says first, where he reads it, which clip and which frame the take started on, when he approved that clip, that
// it is a paid take with no 3D guide in it, and that a retake or a take-back of the clip sends the card back to him. The figures are the session's report.
export function EndcardFrameNotice({review,clip}:{review:EndcardFrameReview;clip:LiftedFrom|null}){
 const said=frameWords(review),which=clip?clip.shot+' v'+clip.number:'the clip it names';
 return <section className="line-identity" role="note" aria-label="End card generated from a frame of an approved clip"><strong>A paid take started on the {said} of {which}{clip?.approved_at?', approved '+productionTime(clip.approved_at):''}</strong><p>The provider job {review.job_id.slice(0,8)} made this end card, and its charge is on the meter. No 3D guide went into it. The producing session reports that the frame it started on is that clip's own frame, pixel for pixel.</p><p>{clip&&!clip.standing?'That clip no longer stands approved, so this card waits for one made from the clip that does. ':'If that clip is retaken or you take its approval back, this card goes stale and comes back to you. '}Your decision here is on the end card alone.</p></section>;
}
export function EndcardFrameDetails({review}:{review:EndcardFrameReview}){
 const proof=review.frame_evidence;
 return <div role="note" aria-label="Start frame proof"><p><strong>Start frame · as reported.</strong> Frame {proof.frame_index+1} of {proof.frame_count}{proof.last_frame?', the last':''}, {proof.width} × {proof.height}, no scaling, PNG. {proof.pixels_match_clip_frame?'Decoded from the clip again and compared pixel for pixel: identical.':'The pixels were never compared with the clip.'}</p><p>{review.extraction.method}</p><p>{review.extraction.tool.name} {review.extraction.tool.version}, binary SHA-256 <code>{review.extraction.tool.binary_sha256}</code>; the clip's SHA-256 <code>{proof.clip_sha256}</code>; the start frame's SHA-256 <code>{proof.start_frame_sha256}</code>. The command list and the frame report stay with the producing session, pinned by hash; the Site does not decode the frame.</p></div>;
}
export function FrameDetails({review}:{review:FrameReview}){
 const proof=review.frame_evidence;
 return <div role="note" aria-label="Frame proof"><p><strong>Frame · as reported.</strong> Frame {proof.frame_index+1} of {proof.frame_count}{proof.last_frame?', the last':''}, {proof.width} × {proof.height}, no scaling, PNG. {proof.pixels_match_clip_frame?'Decoded from the clip again and compared pixel for pixel: identical.':'The pixels were never compared with the clip.'}</p><p>{review.extraction.method}</p><p>{review.extraction.tool.name} {review.extraction.tool.version}, binary SHA-256 <code>{review.extraction.tool.binary_sha256}</code>; the clip's SHA-256 <code>{proof.clip_sha256}</code>. The command list and the frame report stay with the producing session, pinned by hash; the Site does not decode the frame. The 3D guide was compared only, and nothing was spent on this still.</p></div>;
}
export function CompositeDisclosure({review}:{review:CompositeReview}){
 const proof=review.composite_evidence,at=review.placement;
 return <div role="note" aria-label="Composite of generated parts, nothing new generated at this step"><p><strong>Composite of generated parts · nothing new was generated at this step.</strong> {compositeWords(review)}. The 3D guide set the poses and the placement.</p><p>{review.composite_method}</p><p>Placed at the stand-in's box from the {at.from==='scene'?'3D scene':'guide render'} ({Math.round(at.box.x0*100)}% to {Math.round(at.box.x1*100)}% across, {Math.round(at.box.y0*100)}% to {Math.round(at.box.y1*100)}% down{at.box.y1>1?', the soles below the bottom edge':at.box.x0<0||at.box.x1>1?', past a side edge':''}), {at.placed.w} × {at.placed.h} pixels at {at.placed.x}, {at.placed.y}. {review.target?'It replaces the version that stood at this step.':'It is the first still at this step.'}</p><p>{proof.changed_total_pixels.toLocaleString('en-US')} pixels changed inside the mask (the figure and its shadow) and none outside it, as the producing session reports. Its mask, pixel report and script are kept with that session and pinned by hash; the Site does not recompute them.</p></div>;
}
export function LocalEditDisclosure({review}:{review:DeterministicReview}){
 const proof=review.deterministic_evidence;
 return <div role="note" aria-label="Local edit, no new generation"><p><strong>Local edit · no new generation.</strong> The 3D guide was compared by eye only; it was not an input.</p><p>{review.edit_method}</p><p>Compared with the guide: {review.comparison_limits}</p><ul>{review.donors.map((d,i)=><li key={i}>{d.role}{d.origin?' · '+ORIGIN[d.origin]:''}{d.plate?' · '+d.plate.provider+' job '+d.plate.job_id+', '+d.plate.model+', quoted '+d.plate.quoted_credits:''}</li>)}</ul><p>{proof.changed_total_pixels.toLocaleString('en-US')} pixels changed inside the mask and none outside it, as the producing session reports. Its mask, patch, pixel report and script are kept with that session and pinned by hash; the Site does not recompute them.</p></div>;
}
