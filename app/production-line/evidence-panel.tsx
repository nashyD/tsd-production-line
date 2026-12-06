'use client';
import SourceContent from './source-content';
import {useState} from 'react';
import {AlertCircle} from 'lucide-react';
import {Button} from '../../components/ui/button';
import {evidenceKinds,observationNeedsUncertainty,type EvidenceKind,type ProviderAmount,type SourceEvidence,type SourceNote} from '../../lib/production-line/evidence';
import {notReviewedWords} from '../../lib/production-line/final-cut';
import {validateMedia,relayedStanding,type Role} from '../../lib/production-line/model';
import {placementRefusals,type CandidateLine} from '../../lib/production-line/candidates';
import {plainText} from '../../lib/production-line/gate';
import type {LineData} from '../../server/production-line/store';
import {sourceRole,sourceTime,reportedTime,stamp,fmt} from './review-chrome';
import {Refusal} from './stage-rail';
import {refusedAt,type Refused} from '../../lib/production-line/pending-save';
import {recordFor,placedWords} from './candidate-context';
import {RELAYED_KIND} from './relayed-card';
const label=(value:string)=>value.replaceAll('_',' ');
// The original pilot keeps the wording its first twelve roles already show. Roles added since, and every other commercial, use the role's own name.
const earlyRoles:readonly string[]=['original_photo','appearance_reference','scene_project','scene_script','structural_guide','audio_reference','failed_proof','script_document','approval_receipt','qa_report','historical_plan','end_card'];
const roleName=(kind:EvidenceKind,pilot:boolean)=>pilot&&earlyRoles.includes(kind)?label(kind):sourceRole(kind);
// Fixed-precision text built from the integer, so no amount passes through floating point.
function amountText(amount:ProviderAmount){const digits=String(Math.trunc(amount.amount_minor)).padStart(amount.scale+1,'0'),whole=digits.slice(0,digits.length-amount.scale),fraction=amount.scale?'.'+digits.slice(-amount.scale):'';return Number(whole).toLocaleString('en-US')+fraction+' '+amount.unit;}
const LEDGER_LIMIT=40,observed:Record<string,string>={completed:'completed',failed:'failed',running:'still running',unknown:'state unknown'};
const truncated=(count:number)=>count>LEDGER_LIMIT&&<p className="quiet">Showing the latest {LEDGER_LIMIT} of {count}. The audit export holds every record.</p>;
// Feedback recorded on someone's behalf names who said it and when. Recording it
// here resolves nothing: it stays open until a person answers it in review.
export function SourceNoteRecord({note,sourceName,onJump}:{note:SourceNote;sourceName?:string;onJump?:()=>void}){
 const reported=!!(note.reported_by||note.reported_at||note.origin_ref);
 return <article className="review-record">{reported&&<strong className="review-reported">Reported feedback · stays open</strong>}<p>{note.text}</p>
 {reported&&<small className="review-reported-by">Reported by {note.reported_by||'a person not named'}{note.reported_at?' · said '+stamp(note.reported_at):' · time not reported'}{note.origin_ref?' · '+note.origin_ref:''}</small>}
 <small>{sourceName?sourceName+' · ':''}{reported?'Recorded ':''}{stamp(note.created_at)}{note.at_ms===null?'':' · '+fmt(note.at_ms)}</small>{note.at_ms!==null&&onJump&&<Button variant="outline" onClick={onJump}>Go to {fmt(note.at_ms)}</Button>}</article>;
}
// Read-only. An observation is what a provider account was seen to show for one
// job. It is never a reservation, a settlement or authority to spend.
export function ProviderObservations({data,open=false}:{data:LineData;open?:boolean}){
 const evidence=data.line.evidence,records=evidence?.records||[],list=[...(evidence?.provider_observations||[])].sort((a,b)=>Date.parse(b.observed_at)-Date.parse(a.observed_at)||a.id.localeCompare(b.id));
 const named=(id:string)=>records.find(s=>s.id===id)?.name||'a source that is no longer listed',ready=(id:string)=>!!data.source_assets.find(a=>a.id===id)?.available;
 return <details className="line-plan review-observations" open={open}><summary>Provider observations · {list.length}</summary><p>What a provider account showed for a job, read from its receipt document. An observation reserves nothing, settles nothing and authorizes no spend.</p>
 {list.slice(0,LEDGER_LIMIT).map(o=><article className="review-record" key={o.id}><strong className="review-observation-job">{o.job_id?'Job '+o.job_id:'No job ID reported'} · observed {observed[o.state]||o.state}</strong><p>{o.what}</p>
 {(o.uncertainty||observationNeedsUncertainty(o))&&<p className="review-uncertainty" role="note"><AlertCircle size={15} aria-hidden="true"/><span><b>Uncertain</b> {o.uncertainty||'This record does not confirm the state or cost of the job, and it does not say why.'}</span></p>}
 <dl className="review-observation-facts"><div><dt>Charge</dt><dd>{o.charge?amountText(o.charge)+(o.charge.confirmed?' · confirmed':' · not confirmed'):'None reported'}</dd></div><div><dt>Held</dt><dd>{o.held?amountText(o.held)+' · on hold':'None reported'}</dd></div><div><dt>Observed</dt><dd>{stamp(o.observed_at)}</dd></div><div><dt>Provider</dt><dd>{o.provider} · {o.account_ref}</dd></div><div><dt>Receipt</dt><dd>{named(o.receipt_id)}{ready(o.receipt_id)?'':' · currently unavailable'}</dd></div>{o.output_source_id&&<div><dt>Output</dt><dd>{named(o.output_source_id)}</dd></div>}</dl>
 <small>Recorded {stamp(o.created_at)} · {o.external_id}</small></article>)}
 {!list.length&&<p className="quiet">No provider observation is recorded.</p>}{truncated(list.length)}</details>;
}
// Everything recorded at evidence intake that is not a file: what was reported, what was said and what a provider showed.
export function EvidenceLedger({data}:{data:LineData}){
 const evidence=data.line.evidence,records=evidence?.records||[],claims=[...(evidence?.claims||[])].reverse(),notes=[...(evidence?.notes||[])].reverse();
 const named=(id:string)=>records.find(s=>s.id===id)?.name||'a source that is no longer listed',ready=(id:string)=>!!data.source_assets.find(a=>a.id===id)?.available;
 return <section className="review-ledger" aria-label="Recorded evidence">
 <details className="line-plan" open><summary>Reported decisions · {claims.length}</summary>{claims.slice(0,LEDGER_LIMIT).map(c=><div className="line-source-claim" key={c.id}><strong>Reported by {c.reported_approver} · {reportedTime(c.reported_at)}</strong><p>About: {named(c.subject_id)}</p>{c.verbatim&&<blockquote className="review-verbatim">{c.verbatim}</blockquote>}<p>Scope: {c.scopes.join(', ')}</p><p>Exclusions: {c.exclusions}</p><p>Receipt: {named(c.receipt_id)}{ready(c.receipt_id)?'':' · currently unavailable'}</p>{c.external_id&&<small>{c.external_id}</small>}</div>)}{!claims.length&&<p className="quiet">No reported decision is recorded.</p>}{truncated(claims.length)}</details>
 <details className="line-plan" open><summary>Source notes · {notes.length}</summary>{notes.slice(0,LEDGER_LIMIT).map(n=><SourceNoteRecord key={n.id} note={n} sourceName={named(n.source_id)}/>)}{!notes.length&&<p className="quiet">No source note is recorded.</p>}{truncated(notes.length)}</details>
 <ProviderObservations data={data} open/>
 </section>;
}
// Read-only. What review saved for this commercial before its owner stepped it down to evidence intake.
// It lists and links to saved records. It holds no form, no checkbox and no save, and nothing in it is decided at intake.
export function ReviewRecordsKept({data,endpoint}:{data:LineData;endpoint:string}){
 const line=data.line,cuts=line.final_cuts,stepName=(id:string)=>data.steps.find(s=>s.id===id)?.title||'A step that is no longer in the plan',named=(id:string)=>{const v=line.versions.find(item=>item.id===id);return v?stepName(v.node_id)+' · v'+v.number:'a version that is no longer listed';};
 const versions=line.versions.slice(-LEDGER_LIMIT),groups=[...new Set([...data.steps.map(s=>s.id),...versions.map(v=>v.node_id)])].map(id=>({id,versions:versions.filter(v=>v.node_id===id).reverse()})).filter(group=>group.versions.length);
 const decisions=[...line.decisions].reverse(),notes=[...line.notes].reverse(),assemblies=[...(cuts?.manifests||[])].reverse(),releases=[...(data.final_releases||[])].reverse(),marks=[...(line.skips||[])].reverse();
 return <section className="review-ledger review-kept" id="review-records-kept" aria-labelledby="review-records-kept-title">
 <h2 id="review-records-kept-title">Review records kept</h2>
 <p className="review-kept-intro">Review is closed for this commercial. Everything it saved while it was open is kept exactly as it was and can be read here. Nothing in this list can be changed from evidence intake, and whether a step counts as approved is worked out again when review reopens. <a href={endpoint+'&export=1'}>Download the full audit record</a></p>
 <details className="line-plan" open><summary>Versions · {line.versions.length}</summary>{groups.map(group=><div key={group.id}><h3>{stepName(group.id)}</h3>{group.versions.map(v=>{const asset=data.assets.find(a=>a.id===v.asset_id);return <article className="review-record" key={v.id}><strong>v{v.number} · {v.name}</strong><p>{line.current[v.node_id]===v.id?'Current version for its step':'Replaced by a later version'} · {asset?.available?'file stored and verified':'file not stored'}{v.duration_ms===null?'':' · '+fmt(v.duration_ms)}</p><code>{v.hash}</code><small>Saved {stamp(v.created_at)} · {recordFor(line,v.id)?.via==='relay'?placedWords(recordFor(line,v.id)):v.created_by}</small>{asset?.playback_url&&<a href={asset.playback_url} target="_blank" rel="noreferrer">Open this exact file</a>}</article>;})}</div>)}{!line.versions.length&&<p className="quiet">No version was saved.</p>}{truncated(line.versions.length)}</details>
 <details className="line-plan" open><summary>Decisions · {decisions.length}</summary>{decisions.slice(0,LEDGER_LIMIT).map(d=><article className="review-record" key={d.id}><strong>{d.decision==='approved'?'Approved':d.decision==='withdrawn'?'Approval taken back':d.relayed?RELAYED_KIND+(d.undone_at?' · undone':''):'Changes requested'} · {named(d.version_id)}</strong><p>Criteria: {d.scopes.map(label).join(', ')||'none recorded'}</p>{d.note&&<p>{d.relayed?'“'+d.note+'”':d.note}</p>}<small>{d.relayed?'relayed by the session of this commercial · said in chat '+stamp(d.relayed.said_at)+(d.undone_at?' · undone '+stamp(d.undone_at):''):d.actor} · {stamp(d.created_at)}</small></article>)}{!decisions.length&&<p className="quiet">No review decision was saved.</p>}{truncated(decisions.length)}</details>
 {marks.length>0&&<details className="line-plan" open><summary>Steps marked as not reviewed here · {marks.length}</summary><p>The owner marked these early steps so review could begin at a later step. A mark is not an approval and records no decision.</p>{marks.slice(0,LEDGER_LIMIT).map(s=><article className="review-record" key={s.id}><strong>{stepName(s.node_id)} · {s.withdrawn_at?'mark withdrawn':'not reviewed here'}</strong><p>{s.reason}</p>{s.withdrawn_at&&<p>Withdrawn {stamp(s.withdrawn_at)}: {s.withdrawn_reason}</p>}<small>{s.created_by} · {stamp(s.created_at)}</small></article>)}{truncated(marks.length)}</details>}
 <details className="line-plan" open><summary>Review notes · {notes.length}</summary>{notes.slice(0,LEDGER_LIMIT).map(n=><article className="review-record" key={n.id}><strong>{n.blocking?'Blocking issue':'Note'} · {named(n.version_id)}{n.start_ms!==null?' · '+fmt(n.start_ms):''}{n.x!==null?' · image pin':''}</strong><p>{n.text}</p><small>{n.created_by} · {stamp(n.created_at)} · {n.resolved_at?'Resolved '+stamp(n.resolved_at)+': '+n.resolution:'Open'}</small></article>)}{!notes.length&&<p className="quiet">No review note was saved.</p>}{truncated(notes.length)}</details>
 <details className="line-plan" open><summary>Assemblies and private releases · {assemblies.length+releases.length}</summary>
 {assemblies.slice(0,LEDGER_LIMIT).map(m=><article className="review-record" key={m.id}><strong>Assembly · {m.spec.label}{m.id===cuts?.current_manifest?' · current':''}</strong><p>{m.spec.width} × {m.spec.height} · {m.spec.fps} fps · {m.spec.duration_ms/1000}s</p><code>{m.hash}</code><small>Saved {stamp(m.created_at)} · {m.created_by}</small></article>)}
 {releases.slice(0,LEDGER_LIMIT).map(r=>{const revoked=cuts?.revocations.find(x=>x.release_id===r.id),href=endpoint+'&release_id='+encodeURIComponent(r.id);return <article className="review-record" key={r.id}><strong>Private internal release · {r.reasons.length?'not currently usable':'on record'}</strong><p>{named(r.export_version_id)}. It sent nothing to a client and authorized no publication.</p>{!!r.not_reviewed_here?.length&&<p>{notReviewedWords(r.not_reviewed_here,x=>!!line.skips?.some(s=>s.id===x.skip_id&&!s.withdrawn_at)&&data.steps.find(n=>n.id===x.node_id)?.state==='approved')}</p>}{revoked&&<p>Revoked {stamp(revoked.created_at)}: {revoked.reason}</p>}{r.reasons.length?<ul>{r.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul>:<><a href={href}>Download release record</a><a href={href+'&file=1'}>Download approved export</a></>}<small>Saved {stamp(r.created_at)} · {r.created_by}</small></article>;})}
 {!assemblies.length&&!releases.length&&<p className="quiet">No assembly or private release was saved.</p>}{truncated(Math.max(assemblies.length,releases.length))}</details>
 </section>;
}
// "Put up for review at…". An imported file this commercial already stores is put at a step as a new version, by pointer: nothing is uploaded
// again, the record beside the version is the owner's, and no decision is made. The server applies the same lock and media rules as an upload there.
export const fitsStep=(role:string,mime:string)=>{try{validateMedia(role as Role,mime);return true;}catch{return false;}};
// sure: what a second tap is asked for, in words. Set only for a step he has approved, where a new version sets that approval aside. Empty for every other row.
export type PlaceRow={id:string;name:string;open:boolean;why:string;clip:boolean;sure?:string};
type PlaceStep={id:string;role:string;state:string;reasons:string[];depends_on?:string[]};
// End cards take images and MP4 visual plates. Other video types remain visible with an exact refusal.
export const ENDCARD_MEDIA='Takes PNG, JPEG, WebP or MP4';
const listed=(names:string[])=>names.length<=2?names.join(' and '):names.slice(0,2).join(', ')+' and '+(names.length-2)+' more';
// A version a session sent back on his word in chat is said as that. "You sent" is kept for a version he sent back himself.
const SENT_ON_HIS_WORD='Open · the last version was sent back on your word in chat';
const OPEN_WORDS:Record<string,string>={ready:'Open',upload_needed:'Open · its version is waiting for its file',review:'Open · it becomes the version waiting on you',changes_requested:'Open · you sent the last version back',blocked:'Open',approved:'Open · a new version sets your approval aside',skipped:'Open · marked as not reviewed here'};
// Every step that takes this kind of file. A step is open once everything above it is approved or marked; one that is not says what it waits on.
// line: the line itself, when the page has it. The list is then read with the rule the server applies to a placement, so a step where the server would
// always refuse is never offered: one that holds a session's file still waiting on him, or a full cut over a clip approved as a draft only.
// A step he has approved is open, and its row says what a new version there sets aside: his approval, and every approved step made from it.
export function placeRows(steps:readonly PlaceStep[],mime:string,name:(id:string)=>string,opens:Record<string,string>={},line?:unknown):PlaceRow[]{
 const statuses=Object.fromEntries(steps.map(step=>[step.id,{state:step.state,reasons:step.reasons}]));
 const refused=(id:string):string[]=>{if(!line)return [];try{return placementRefusals(line as CandidateLine,id,statuses);}catch{return [];}};
 // Whether the version that stands at a step was sent back by a session alone, read from the line with the rule's own test. Without the line nothing says so.
 const relayedAt=(id:string):boolean=>{try{const held=line as {current?:Record<string,string>;decisions?:{version_id?:string;decision?:unknown;scopes?:unknown;relayed?:unknown}[]}|undefined,at=held?.current?.[id];return !!at&&Array.isArray(held?.decisions)&&!!relayedStanding(held.decisions.filter(d=>d?.version_id===at));}catch{return false;}};
 return steps.filter(step=>fitsStep(step.role,mime)||(step.role==='endcard'&&mime.startsWith('video/'))).map(step=>{
  const base={id:step.id,name:name(step.id),clip:step.role==='clip',sure:''};if(!fitsStep(step.role,mime))return {...base,open:false,why:ENDCARD_MEDIA};
  const waits=step.reasons.filter(reason=>/^(Approve |Add the exact shot list)/.test(reason)),free=step.state!=='locked'&&!waits.length,no=free?refused(step.id):[],open=free&&!no.length;
  if(!open)return {...base,open,why:no.length?(/still waiting for your decision/.test(no[0])?'A session’s file waits on your decision here':plainText(no[0],200)):(Object.prototype.hasOwnProperty.call(opens,step.id)&&opens[step.id])||(waits.length?waits[0]+(waits.length>1?' and '+(waits.length-1)+' more':''):'Locked')};
  const rests=step.state==='approved'?steps.filter(other=>other.state==='approved'&&other.depends_on?.includes(step.id)).map(other=>name(other.id)):[],one=rests.length===1;
  return {...base,open,why:(step.state==='changes_requested'&&relayedAt(step.id)?SENT_ON_HIS_WORD:OPEN_WORDS[step.state]||'Open')+(rests.length?' and sends '+listed(rests)+' back':''),sure:step.state==='approved'?'This sets your approval of '+base.name+' aside.'+(rests.length?' '+listed(rests)+', and what was made from '+(one?'it':'them')+', will need a new version. Putting the old file back does not restore '+(one?'it':'them')+'.':''):''};
 });
}
export type PlaceTier='final';
// The one request. A clip is sent as its 1080p final, since no 480p draft is placed any more (2026-10-27), and a length only for audio and video.
export function placeRequest(sourceId:string,row:Pick<PlaceRow,'id'|'clip'>,durationMs:number|null):Record<string,unknown>{
 return {action:'place_existing',node_id:row.id,from:{source_id:sourceId},...(durationMs!==null?{duration_ms:durationMs}:{}),...(row.clip?{tier:'final' as PlaceTier}:{})};
}
// The length of a stored audio or video file, read from its own metadata the way an upload reads it.
export function storedDuration(url:string,mime:string):Promise<number|null>{
 if(!/^(video|audio)\//.test(mime))return Promise.resolve(null);
 return new Promise((resolve,reject)=>{
  const el=document.createElement(mime.startsWith('video/')?'video':'audio'),stop=()=>{clearTimeout(timer);el.onloadedmetadata=null;el.onerror=null;el.removeAttribute('src');el.load();};
  const timer=setTimeout(()=>{stop();reject(new Error('The length of this file could not be read. Nothing was sent.'));},15000);
  el.onloadedmetadata=()=>{const ms=Math.round(el.duration*1000);stop();if(Number.isSafeInteger(ms)&&ms>0)resolve(ms);else reject(new Error('The length of this file could not be read. Nothing was sent.'));};
  el.onerror=()=>{stop();reject(new Error('This browser could not open the stored file. Nothing was sent.'));};el.preload='metadata';el.src=url;
 });
}
export const placeWords=(row:PlaceRow|undefined,busy:boolean)=>busy?'Putting it up…':!row?'Pick a step':'Put up at '+row.name;
type PlaceFormProps={rows:PlaceRow[];chosen:string;busy:boolean;blocked:boolean;error:string;refused?:string;sure?:boolean;onChoose:(id:string)=>void;onSubmit:()=>void;onSure?:(on:boolean)=>void};
// Nothing is chosen for him: no step is set until he sets it. A clip goes up as its 1080p final, with no question asked (2026-10-27). At a step he has approved the first tap sends nothing: it says what a new version
// there sets aside, and only the second tap puts the file up. The button that asks and the button that sends carry different keys, so the first is taken out
// of the page and never becomes a submit button under the tap that pressed it.
export function PlaceForm({rows,chosen,busy,blocked,error,refused='',sure=false,onChoose,onSubmit,onSure}:PlaceFormProps){
 const row=rows.find(r=>r.id===chosen&&r.open),asks=!!row?.sure&&!sure,filled=!!row&&!busy&&!blocked,ready=filled&&!asks,label=blocked&&!busy?'Check your last save first':placeWords(row,busy);
 return <form className="lg-card lg-rv-place" aria-label="Put up for review" onSubmit={e=>{e.preventDefault();if(ready)onSubmit();}}>
  <p className="lg-card-k">Put up for review at…</p>
  <p className="lg-rv-quiet">The stored file goes to the step you pick as a new version. Nothing is uploaded again and no decision is made.</p>
  {rows.length?<div className="lg-rv-placerows" role="radiogroup" aria-label="Step">{rows.map(r=><label key={r.id} className={'lg-rv-placerow'+(r.open?'':' is-locked')}><input type="radio" name="place_step" value={r.id} checked={r.open&&chosen===r.id} disabled={!r.open||busy} onChange={()=>onChoose(r.id)}/><span className="lg-rv-placename">{r.name}</span><span className="lg-rv-placewhy">{r.why}</span></label>)}</div>:<p className="lg-rv-quiet">No step of this commercial takes this kind of file.</p>}
  {row?.clip&&<p className="lg-rv-quiet lg-rv-tiers">It goes up as the 1080p final of this shot.</p>}
  {error&&<p className="lg-rv-errors" role="alert">{error}</p>}
  <Refusal said={refused}/>
  {row?.sure&&sure&&<p className="lg-rv-care" role="alert">{row.sure}</p>}
  {rows.length>0&&(asks?<button key="ask" type="button" className="lg-btn lg-btn--sm" disabled={!filled} onClick={e=>{e.preventDefault();onSure?.(true);}}><span className="lg-btn-t"><span>{label}</span></span></button>
   :<button key="send" type="submit" className="lg-btn lg-btn--sm" disabled={!ready}><span className="lg-btn-t"><span>{row?.sure&&ready?'Set my approval aside and put it up':label}</span></span></button>)}
  {row?.sure&&sure&&<button type="button" className="lg-btn lg-btn--sm lg-btn--quiet" onClick={()=>onSure?.(false)}><span className="lg-btn-t"><span>Keep my approval</span></span></button>}
 </form>;
}
export type Placing={name:(id:string)=>string;opens:Record<string,string>;send:(payload:Record<string,unknown>,label:string)=>Promise<boolean>;refused?:Refused|null;line?:unknown};
export function PlaceExisting({source,url,steps,placing,blocked}:{source:Pick<SourceEvidence,'id'|'mime'>;url:string;steps:readonly PlaceStep[];placing:Placing;blocked:boolean}){
 const [chosen,setChosen]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[sure,setSure]=useState(false);
 const rows=placeRows(steps,source.mime,placing.name,placing.opens,placing.line);
 async function submit(){
  const row=rows.find(r=>r.id===chosen&&r.open);if(!row||busy||blocked||(row.sure&&!sure))return;setBusy(true);setError('');
  try{await placing.send(placeRequest(source.id,row,await storedDuration(url,source.mime)),row.name);}catch(e){setError((e as Error).message||'Nothing was sent.');}finally{setBusy(false);}
 }
 return <PlaceForm rows={rows} chosen={chosen} busy={busy} blocked={blocked} error={error} refused={refusedAt(placing.refused,'place_existing',source.id)} sure={sure} onSure={setSure} onChoose={id=>{setChosen(id);setError('');setSure(false);}} onSubmit={submit}/>;
}
export default function EvidencePanel({data,blocked,send,upload,pilot,intake=false,placing}:{data:LineData;blocked:boolean;send:(payload:Record<string,unknown>,success:string)=>Promise<unknown>;upload:(file:File,metadata:Record<string,unknown>,retry?:SourceEvidence)=>Promise<string|null>;pilot:boolean;intake?:boolean;placing?:Placing}){
 const [selected,setSelected]=useState(''),records=data.line.evidence?.records||[],claims=data.line.evidence?.claims||[],source=records.find(s=>s.id===selected)||records.at(-1),asset=data.source_assets.find(a=>a.id===source?.id),receipts=records.filter(s=>s.kind==='approval_receipt'&&data.source_assets.find(a=>a.id===s.id)?.available);
 // The panel holds this one section, so it is open when the panel is: nothing waits behind a second tap.
 return <details className="line-plan line-evidence" open><summary>Source files & historical evidence · {records.length} files</summary><p>Keep originals, working scenes and failed proofs here. Adding a file or reported approval never approves a production gate. Scene and code files are downloads only.</p>
 <details><summary>Add an original source file</summary><form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget),file=f.get('source_file') as File,related=String(f.get('related')||'');const id=await upload(file,{kind:f.get('kind'),source_time:f.get('source_time')?String(f.get('source_time')):null,provenance:f.get('provenance'),limitations:f.get('limitations'),related_ids:related?[related]:[],supersedes:f.get('supersedes')||null});if(id)setSelected(id);}}>
 <label>Original source file<input name="source_file" type="file" required/></label><label>Source role<select name="kind">{evidenceKinds.map(kind=><option key={kind} value={kind}>{roleName(kind,pilot)}</option>)}</select></label><label>Original source time · optional, with timezone<input name="source_time" type="text" placeholder="2026-10-06T20:24:00Z" pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}T.*(Z|[+-][0-9]{2}:[0-9]{2})"/></label><label>Where it came from<textarea name="provenance" required maxLength={2000} placeholder="Describe the owner and handoff; omit local paths and access credentials"/></label><label>Limitations or known defects<textarea name="limitations" required maxLength={2000} placeholder="State the intended use and what this file does not prove"/></label>
 <label>Related source<select name="related"><option value="">None</option>{records.map(s=><option key={s.id} value={s.id}>{s.name} · {s.id.slice(0,8)}</option>)}</select></label><label>Corrects an earlier record<select name="supersedes"><option value="">New source</option>{records.map(s=><option key={s.id} value={s.id}>{s.name} · {s.id.slice(0,8)}</option>)}</select></label><Button disabled={blocked}>Save original source</Button></form></details>
 {!!records.length&&<><label>Exact source record<select value={source?.id||''} onChange={e=>setSelected(e.target.value)}>{[...records].reverse().map(s=><option value={s.id} key={s.id}>{s.name} · {s.id.slice(0,8)}</option>)}</select></label>{source&&<article key={source.id} className="review-record"><h3>{source.name}</h3><p><strong>{roleName(source.kind,pilot)}</strong> · {asset?.available?'Original bytes verified':label(asset?.storage_state||'upload_needed')}</p><p>{source.provenance}</p><p className="line-source-warning">{source.limitations}</p><p>Source time: {sourceTime(source)}<br/>Recorded: {stamp(source.created_at)}</p>{source.external_id&&<p>External version ID: {source.external_id}</p>}<code>SHA-256 {source.hash}</code><p>{source.size.toLocaleString('en-US')} bytes</p>
 {source.supersedes&&<p>Correction of {records.find(s=>s.id===source.supersedes)?.name} · earlier record retained.</p>}{source.related_ids.length>0&&<p>Related: {source.related_ids.map(id=>records.find(s=>s.id===id)?.name).join(', ')}</p>}
 {asset?.url&&<><div className="line-source-preview"><SourceContent key={source.id} source={source} url={asset.url}/></div><a href={asset.url} download={source.name}>Download exact source</a></>}
 {placing&&!intake&&asset?.available&&asset.url&&<PlaceExisting key={'place:'+source.id} source={source} url={asset.url} steps={data.steps} placing={placing} blocked={blocked}/>}
 {!asset?.available&&<form onSubmit={async e=>{e.preventDefault();await upload(new FormData(e.currentTarget).get('retry_source') as File,{},source);}}><label>Restore original source bytes<input name="retry_source" type="file" required/></label><Button disabled={blocked}>Retry same source</Button></form>}
 <h4>Reported historical approvals</h4>{claims.filter(c=>c.subject_id===source.id).map(c=><div className="line-source-claim" key={c.id}><strong>Reported {c.reported_approver} · {reportedTime(c.reported_at)}</strong>{c.verbatim&&<blockquote className="review-verbatim">{c.verbatim}</blockquote>}<p>Scope: {c.scopes.join(', ')}</p><p>Exclusions: {c.exclusions}</p><p>Receipt: {records.find(s=>s.id===c.receipt_id)?.name} · {c.receipt_hash.slice(0,16)}…</p><p>{!data.source_assets.find(a=>a.id===c.receipt_id)?.available?'Supporting receipt currently unavailable. ':''}Historical evidence only. No production review decision was created.</p></div>)}{!claims.some(c=>c.subject_id===source.id)&&<p>No historical approval claim recorded.</p>}
 {asset?.available&&receipts.some(r=>r.id!==source.id)&&<details><summary>Record a historical claim</summary><p>Describe only the exact scope supported by the separate receipt. This creates no approval or playback declaration.</p><form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await send({action:'record_source_claim',subject_id:source.id,receipt_id:f.get('receipt'),reported_approver:f.get('approver'),reported_at:String(f.get('reported_at')),scopes:String(f.get('scopes')).split('\n').map(s=>s.trim()).filter(Boolean),exclusions:f.get('exclusions')},'Historical claim recorded with exact subject and receipt hashes. Production gates are unchanged.');}}><label>Supporting approval receipt<select name="receipt">{receipts.filter(r=>r.id!==source.id).map(r=><option key={r.id} value={r.id}>{r.name} · {r.id.slice(0,8)}</option>)}</select></label><label>Reported reviewer<input name="approver" required maxLength={2000}/></label><label>Reported time with timezone<input name="reported_at" required placeholder="2026-10-06T20:24:00Z" pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}T.*(Z|[+-][0-9]{2}:[0-9]{2})"/></label><label>Reported scopes · one per line<textarea name="scopes" required/></label><label>Scope exclusions<textarea name="exclusions" required maxLength={2000}/></label><Button disabled={blocked}>Save historical claim</Button></form></details>}
 </article>}</>}
 {(intake||!!data.line.evidence?.provider_observations?.length)&&<ProviderObservations data={data} open={intake}/>}
 </details>;
}
