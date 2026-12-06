'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import {Check,FileText,Film,Image as ImageIcon,Minus,Music2,ChevronRight} from 'lucide-react';
import {Button} from '../../components/ui/button';
import type {LineData} from '../../server/production-line/store';
import type {Rollout,RolloutEvent} from '../../server/production-line/rollout-store';
import type {EvidenceKind,SourceEvidence} from '../../lib/production-line/evidence';
import {newEventId,newRolloutEventId,rolloutStages,stageLabel,stageRank,type RolloutStage} from '../../lib/production-line/rollout';
import {SKIPPABLE_ROLES,sentBack,skipPreview} from '../../lib/production-line/model';
import {refusedAt,type Refused} from '../../lib/production-line/pending-save';
import {Refusal} from './stage-rail';
import {BEAT_STALE_MS,relayBeatWords,type RelayBeat} from './relay/relay-folder';

export const stamp=(value:string)=>new Date(value).toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short'});
export const fmt=(ms:number|null)=>ms===null?'':Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
export const OTHER_COMMERCIAL='This workspace belongs to another commercial. Reload before continuing.';
// CONTRACT G. What the server last heard from the relay window on the Mac, for a browser that holds no relay note of its own, such as his phone.
// Both times are the server's, and they are compared with the server time of the same snapshot, so the phone's own clock plays no part.
// Past the limit at which a session treats its gate as missing, the relay is said to be down. With nothing on record there is no line at all.
// Shot S2a says when the relay was last seen asking: that is what tells him it is alive. When it last placed a file is another time, said apart in "more",
// so a healthy relay with nothing to place never reads as stalled. The relay window's own line says "carried" for its last check; this one never uses that word.
export const RELAY_SEEN_LIMIT_MS=180000;
export type RelayWords={moving:boolean;text:string;more:string};
export function relaySeenWords(raw:unknown,serverTime:string|null|undefined):RelayWords|null{
 const r=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:null,seen=typeof r?.last_seen==='string'?Date.parse(r.last_seen):NaN,now=typeof serverTime==='string'?Date.parse(serverTime):NaN;
 if(!r||!Number.isFinite(seen)||!Number.isFinite(now))return null;if(now-seen>RELAY_SEEN_LIMIT_MS)return {moving:false,text:'No relay · nothing is moving',more:''};
 const placed=typeof r.last_carried==='string'?Date.parse(r.last_carried):NaN,ago=(ms:number)=>{const seconds=Math.max(0,Math.round(ms/1000));return seconds<90?seconds+' s':seconds<5400?Math.round(seconds/60)+' min':Math.round(seconds/3600)+' h';};
 return {moving:true,text:'Relay on the Mac · seen '+ago(now-seen)+' ago',more:Number.isFinite(placed)&&placed<=now?'last file placed '+ago(now-placed)+' ago':'no file placed yet'};
}
// Which relay line a page shows, from the note this browser's own relay window leaves and from what the server last heard. here: this browser has run the
// relay window, so the line leads to it. A note written in the last half minute is the freshest word there is, whatever it says. An older note says nothing
// about a relay running in another browser or on the other Mac, so the server's word stands in its place. The one exception is a relay that stopped here
// after the server last heard from any relay: that one is down, and is said to be at once.
export function relayLineFor(beat:RelayBeat|null,now:number,relay:unknown,serverTime:string|null|undefined):(RelayWords&{here:boolean})|null{
 const local=relayBeatWords(beat,now),seen=relaySeenWords(relay,serverTime);
 if(beat&&local&&now-beat.at<=BEAT_STALE_MS)return {...local,more:'',here:true};
 const heard=Date.parse(String((relay as {last_seen?:unknown}|null)?.last_seen??''));
 if(seen&&!(beat&&!beat.moving&&Number.isFinite(heard)&&beat.at>heard))return {...seen,here:!!beat};
 return local?{...local,more:'',here:true}:null;
}
// THE SPEND GUARD ON THE RELAY LINE. The relay's check tells the Site one of four words about the guard of the session it serves: on (refusing, and it ran in
// the last five minutes), watch (watching and refusing nothing, likewise), idle (a guard that has not run lately) and none. The Site keeps the last word with
// the time it heard it. Shot S2a says "guard on" and "guard watching" only for a word heard in the last three minutes, on the server's own clock, as it says
// the relay itself is alive. Every other case reads "no guard": an older word, idle, none, and a Site that has the guard's table and has heard no word at all.
// A snapshot with no guard key is a Site from before the guard, or the test workspace. It adds nothing, and the line reads as it always did.
export const GUARD_SEEN_LIMIT_MS=180000;
export type GuardSaid={state:'on'|'watch'|'idle'|'none';text:string;none:boolean};
export function guardSaid(raw:unknown,serverTime:string|null|undefined):GuardSaid|null{
 if(raw===undefined)return null;
 const g=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:{},seen=typeof g.seen_at==='string'?Date.parse(g.seen_at):NaN,now=typeof serverTime==='string'?Date.parse(serverTime):NaN,fresh=Number.isFinite(seen)&&Number.isFinite(now)&&now-seen<=GUARD_SEEN_LIMIT_MS;
 return fresh&&g.state==='on'?{state:'on',text:'Claude hook on',none:false}:fresh&&g.state==='watch'?{state:'watch',text:'Claude hook watching',none:false}:{state:fresh&&g.state==='idle'?'idle':'none',text:'no guard',none:true};
}
// The words are added only to a line that says the relay is moving: a guard word the Site last heard from a relay that has since stopped says nothing of now.
export const relayGuard=(line:{moving:boolean}|null,guard:unknown,serverTime:string|null|undefined):GuardSaid|null=>line?.moving?guardSaid(guard,serverTime):null;
const stageGroups=[['Script',['script']],['Scene',['scene']],['Voice',['voice']],['Animatic',['animatic']],['Shots',['frame','reference','clip']],['Sound',['music']],['End card',['endcard']],['Final',['final']]] as const;
// A step marked as not reviewed here no longer holds review back. It is shown as its own thing and is never counted as approved.
const settled=(step?:{state:string})=>step?.state==='approved'||step?.state==='skipped';
export function ProductionProgress({steps,selectedId,sourceView,onSelect}:{steps:LineData['steps'];selectedId?:string;sourceView:boolean;onSelect:(id:string)=>void}){
 const groups=stageGroups.map(([label,roles])=>({label,steps:steps.filter(s=>(roles as readonly string[]).includes(s.role))})).filter(g=>g.steps.length);
 const isApproved=(g:typeof groups[number])=>g.steps.every(s=>s.state==='approved'),isSkipped=(g:typeof groups[number])=>!isApproved(g)&&g.steps.every(settled);
 const done=groups.filter(isApproved).length,unreviewed=groups.filter(isSkipped).length;
 const next=groups.find(g=>g.steps.some(s=>!settled(s)));
 return <div className="review-progress"><div className="review-progress-caption"><span>Production stages</span><span>{done} of {groups.length} approved{unreviewed>0?' · '+unreviewed+' not reviewed here':''}</span></div><nav aria-label="Production progress">{groups.map((g,index)=>{const approved=isApproved(g),skipped=isSkipped(g),selected=!sourceView&&g.steps.some(s=>s.id===selectedId),target=g.steps.find(s=>!settled(s))||g.steps[0];return <button key={g.label} className={(approved?'is-complete ':'')+(skipped?'is-skipped ':'')+(selected?'is-viewed ':'')+(next===g?'is-next':'')} aria-label={`View ${g.label} · ${approved?'Approved':skipped?'Not reviewed here':next===g?'Next stage':'Pending'}`} aria-current={selected?'step':undefined} onClick={()=>onSelect(target.id)}><span className="review-stage-dot">{approved?<Check size={12} aria-hidden="true"/>:skipped?<Minus size={12} aria-hidden="true"/>:String(index+1).padStart(2,'0')}</span><span>{g.label}</span></button>;})}</nav></div>;
}
// What a form says before the owner confirms, built from what the change would do: what opens, what still waits, what waits again,
// which current versions will need a new version and whether the final review ends. It never promises what the save will not do.
// Self-contained and import-free: tests/production-line-domain.mjs compiles this one function from the source text.
function skipWords(title:string,effect:{withdraw:boolean;opens:string[];held:string[];waits:string[];renew:string[];ends_final_review:boolean;ends_release:boolean}):string{
 const listed=(items:string[])=>items.length>6?items.slice(0,6).join(', ')+' and '+(items.length-6)+' more':items.join(', ');
 const ends=effect.ends_final_review?'This also ends the final review on record'+(effect.ends_release?' and its private release':'')+'. The final cut will need a fresh review.':effect.ends_release?'This also ends the current private release. A new one will have to be recorded.':'';
 return (effect.withdraw?['Withdrawing puts '+title+' back in line for review here.',effect.waits.length?'These steps wait on it again until it is approved here or marked again: '+listed(effect.waits)+'.':'',effect.renew.length?'These versions were registered under this mark and each will need a new version: '+listed(effect.renew)+'. Work built on them waits until then.':ends?'':'No current version was registered under this mark, so nothing needs a new version.',ends]
  :['This marks '+title+' as not reviewed here so review can start at a later step. It is not an approval, it records no decision, and you can withdraw it.',effect.opens.length?'It unlocks '+listed(effect.opens)+'.':'It unlocks no step by itself right now.',effect.held.length?'Still waiting on other steps: '+listed(effect.held)+'.':'',effect.renew.length?'These versions were added before this mark and each will need a new version afterwards: '+listed(effect.renew)+'.':'',ends]).filter(Boolean).join(' ');
}
// The owner's mark that an early step was not reviewed here, and its withdrawal. A form belongs to the step it was opened on,
// sends nothing by itself and never prefills a reason. The server accepts both actions only from this signed-in page.
// The control is offered on an early step that is neither approved nor marked and was not sent back here. SkipControl only decides that and holds no state,
// so the form and whatever was typed into it are dropped the moment the control stops being offered.
type SkipProps={step:LineData['steps'][number];data:LineData;blocked:boolean;send:(payload:Record<string,unknown>,success:string)=>Promise<unknown>;refused?:Refused|null};
export function SkipControl(props:SkipProps){const {step,data}=props;return step.skip||(SKIPPABLE_ROLES.includes(step.role)&&step.state!=='approved'&&!sentBack(data.line,step.id))?<SkipForm {...props}/>:null;}
function SkipForm({step,data,blocked,send,refused}:SkipProps){
 const [open,setOpen]=useState(false),[reason,setReason]=useState('');
 const mark=step.skip,line=data.line,assets=data.assets;
 // Worked out by trying the change on a copy of the saved line while a form is on screen.
 const says=useMemo(()=>open?skipWords(step.title,skipPreview(line,step.id,Object.fromEntries(assets.map(a=>[a.id,a.available])))):'',[open,line,assets,step.id,step.title]);
 function shut(){setOpen(false);setReason('');}
 const why=(label:string)=><label>{label}<textarea name="reason" aria-label={label} rows={2} value={reason} onChange={e=>setReason(e.target.value)} required maxLength={500} placeholder="Plain words. No links, file paths or credentials."/></label>;
 if(!mark){
  // The server asks for a named owner and a saved shot list first, as it does for a first version.
  const unready=!line.shots.length||!line.owner.trim()||line.owner==='Owner assignment pending';
  return <div className="review-skip">{!open?<><button type="button" className="review-skip-open" disabled={blocked||unready} onClick={()=>setOpen(true)}>Start review past this stage</button>{unready&&<small> · Save the owner and shot list first</small>}</>:
   <form onSubmit={async e=>{e.preventDefault();if(blocked||!reason.trim())return;if(await send({action:'skip_step',node_id:step.id,reason:reason.trim()},step.title+' is marked as not reviewed here. No approval was recorded.'))shut();}}>
    <p>{says}</p>
    {why('Reason')}
    <Refusal said={refusedAt(refused,'skip_step',step.id)}/>
    <div className="line-under-media"><Button disabled={blocked||!reason.trim()}>Mark as not reviewed here</Button><Button type="button" variant="outline" onClick={shut}>Cancel</Button></div>
   </form>}</div>;
 }
 // A marked step that is neither skipped nor approved was sent back here: the mark is in place and does not cover that review.
 const sent=step.state!=='skipped'&&step.state!=='approved';
 return <div className="review-skip is-marked"><strong>{step.state==='approved'?'Approved here · an earlier mark is still in place':sent?'Marked as not reviewed here · sent back here since':'Not reviewed here'}</strong><p>{mark.reason}</p>{sent&&<p>Changes were requested here or a blocking note is open, so the steps that wait on this one stay locked until a new version or a resolved note settles it.{sentBack(line,step.id)&&' A session cannot send a new version here until you withdraw this mark, or you can upload one yourself.'}</p>}<small>Marked {stamp(mark.created_at)} · {mark.created_by}</small>
  {!open?<div className="line-under-media"><Button variant="outline" disabled={blocked} onClick={()=>setOpen(true)}>Withdraw</Button></div>:
   <form onSubmit={async e=>{e.preventDefault();if(blocked||!reason.trim())return;if(await send({action:'withdraw_skip',skip_id:mark.id,reason:reason.trim()},'The mark on '+step.title+' is withdrawn. It stays in the history.'))shut();}}>
    <p>{says}</p>
    {why('Reason for withdrawing')}
    <Refusal said={refusedAt(refused,'withdraw_skip',mark.id)}/>
    <div className="line-under-media"><Button disabled={blocked||!reason.trim()}>Withdraw this mark</Button><Button type="button" variant="outline" onClick={shut}>Keep the mark</Button></div>
   </form>}
 </div>;
}
// Takes the progress cell of the header grid when no production stage is open, so the phone layout keeps its second row.
export function StageCell({label,detail}:{label:string;detail:string}){return <div className="review-progress review-stage-cell" role="note"><strong>{label}</strong><span> · {detail}</span></div>;}
export function SourceGlyph({mime,size=18}:{mime:string;size?:number}){const Icon=mime.startsWith('video/')?Film:mime.startsWith('image/')?ImageIcon:mime.startsWith('audio/')?Music2:FileText;return <Icon size={size} aria-hidden="true"/>;}
// A role this table does not name yet is shown in its own words, so a newly added kind never breaks the screen.
const roles:Record<string,string>={original_photo:'Original photograph',appearance_reference:'Likeness reference',scene_project:'Scene source',scene_script:'Scene script',structural_guide:'Structural guide',audio_reference:'Voice reference',failed_proof:'Unaccepted proof',script_document:'Original script',approval_receipt:'Approval receipt',qa_report:'QA report',historical_plan:'Historical plan',end_card:'End card',reference_cut:'Reference cut',native_take:'Native take',provider_receipt:'Provider receipt',feedback_record:'Feedback record',original_recording:'Original recording',music_source:'Music source',working_proof:'Working proof'};
export const sourceRole=(kind:EvidenceKind)=>roles[kind]||kind.charAt(0).toUpperCase()+kind.slice(1).replaceAll('_',' ');
// A stored source time says what kind of time it is. A file's modification time is labelled as only that.
const timeBases:Record<string,string>={provider_job_time:'provider job time',manifest_record:'from a manifest record',human_message_time:'time of the message',file_mtime:'file modification time only',unknown:'basis not known'};
export const sourceTime=(s:SourceEvidence)=>s.source_time?stamp(s.source_time)+(s.source_time_basis?' · '+(timeBases[s.source_time_basis]||s.source_time_basis.replaceAll('_',' ')):''):'Not reported';
export const reportedTime=(value:string|null|undefined)=>value?stamp(value):'time not on record';
// These document roles are headed by their file name. "Opening mechanics" is the
// original pilot's own guide; every other commercial gets the neutral role name.
const headedByName:readonly EvidenceKind[]=['scene_script','approval_receipt','qa_report','historical_plan'];
export function sourceTitle(s:SourceEvidence,pilot:boolean){return s.kind==='structural_guide'&&pilot?'Opening mechanics':headedByName.includes(s.kind)?s.name:sourceRole(s.kind);}
export function sourceKind(s:SourceEvidence,pilot:boolean){return ({structural_guide:pilot?'Partial guide':'Guide',script_document:'Script source',appearance_reference:'Exact still',original_photo:'Original photo',audio_reference:'Audio source',failed_proof:'Not accepted',end_card:'Source artwork',reference_cut:'Reference only',native_take:'Recorded take',provider_receipt:'Provider document',feedback_record:'Reported feedback',original_recording:'Original media',music_source:'Audio source',working_proof:'Work in progress'} as Record<string,string>)[s.kind]||'Source file';}
export function MaterialStrip({data,selectedId,onSelect,pilot}:{data:LineData;selectedId?:string;onSelect:(id:string)=>void;pilot:boolean}){
 const sources=data.line.evidence?.records.filter(s=>s.kind!=='approval_receipt')||[];
 if(!sources.length)return null;
 return <nav className="review-material-strip" aria-label="Source materials">{sources.map(s=>{const asset=data.source_assets.find(a=>a.id===s.id),selected=s.id===selectedId;return <button key={s.id} className={selected?'is-selected':''} onClick={()=>onSelect(s.id)} aria-pressed={selected} aria-label={`View source: ${sourceTitle(s,pilot)} · ${s.name} · file ${(data.line.evidence?.records.findIndex(item=>item.id===s.id)??-1)+1}`}><span className="review-material-thumb">{s.mime.startsWith('image/')&&asset?.url?/* Private source stays on its authenticated route. */
 // eslint-disable-next-line @next/next/no-img-element
 <img src={asset.url} alt="" loading="lazy"/>:<SourceGlyph mime={s.mime} size={22}/>}</span><span className="review-material-label"><strong>{sourceTitle(s,pilot)}</strong><small>{sourceKind(s,pilot)}{!asset?.available?' · unavailable':''}</small>{sources.filter(item=>item.kind===s.kind).length>1&&<small className="review-material-filename" title={s.name}>{s.name} · file {(data.line.evidence?.records.findIndex(item=>item.id===s.id)??-1)+1}</small>}</span><ChevronRight size={14} className="review-material-arrow" aria-hidden="true"/></button>;})}</nav>;
}
// The stage and its history for one listed commercial. It carries no workflow content.
// registration: present for a commercial registered on the Site, with whether anything is offered on it yet.
export type SiteRegistration={version:number;state:'approved'|'delivered';approved_at:string|null;offered:boolean};
export type RolloutStatus={project_id:string;project_title:string;rollout:Rollout;history:RolloutEvent[];registration?:SiteRegistration;server_time:string};
// Null means this address is not offered at all. Any other failure is thrown.
export async function readRollout(projectId:string):Promise<RolloutStatus|null>{
 const r=await fetch('/api/production-line?project_id='+encodeURIComponent(projectId)+'&rollout=1',{cache:'no-store'}),out=await r.json() as RolloutStatus&{error?:string};
 if(r.status===403)return null;if(!r.ok)throw new Error(out.error||'The rollout stage could not be read.');
 if(out.project_id!==projectId||out.rollout?.project_id!==projectId)throw new Error(OTHER_COMMERCIAL);return out;
}
const allows:Record<RolloutStage,string>={disabled:'Nothing is read or recorded in the production line for this commercial, and its existing workspace is unaffected.',intake:'Source files, reported decisions, source notes and provider observations can be recorded, and nothing can be reviewed, approved or assembled.',review:'The full review workflow is open, with exact versions, notes, human approvals and final assembly, while paid generation stays disabled.'};
const stageName=(value:string)=>stageLabel[value as RolloutStage]||value;
// Moving a commercial between stages is the owner's decision, made here one step
// at a time with a reason. Nothing in this control
// submits by itself, prefills the ID or the reason, or retries a refused change.
export function RolloutControl({projectId,title,initial,revision,onChanged}:{projectId:string;title:string;initial:RolloutStatus|null;revision:number;onChanged:(status:RolloutStatus)=>void}){
 const [status,setStatus]=useState(initial),[target,setTarget]=useState<RolloutStage|null>(null),[opened,setOpened]=useState<number|null>(null),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const load=useCallback(async(quiet=false)=>{try{const next=await readRollout(projectId);if(!next)throw new Error('The production line is not available for this commercial.');setStatus(next);return next;}catch(e){if(!quiet)setError((e as Error).message||'The rollout stage could not be read.');return null;}},[projectId]);
 // The page's own poll reports the saved revision; a different one means the stage or its history moved.
 const known=status?.rollout.revision;useEffect(()=>{if(known!==revision)queueMicrotask(()=>{void load(known!==undefined)});},[known,revision,load]);
 if(!status)return <div className="review-rollout">{error?<><p role="alert" className="review-rollout-error">{error}</p><Button variant="outline" onClick={()=>{setError('');void load();}}>Try again</Button></>:<p role="status">Reading the rollout stage…</p>}</div>;
 const now=status.rollout,rank=stageRank(now.stage),down=rolloutStages[rank-1],up=rolloutStages[rank+1],offered=(stage:RolloutStage)=>stageRank(stage)<=stageRank(now.ceiling),locked=busy||now.storage!=='ready',confirmed=!!reason.trim();
 // A form belongs to the one move it was opened for, under the revision it was opened at. Its reason never carries to another form. No ID is typed:
 // the form names the commercial and the move, and the server checks the move against the revision the form was opened at.
 function shut(){setTarget(null);setOpened(null);setReason('');}
 function choose(stage:RolloutStage|null){shut();if(stage){setTarget(stage);setOpened(now.revision);}setError('');setNotice('');}
 // The stage or its history moved while a form was open. The form is closed and nothing is sent; the owner reads the saved stage and chooses again.
 if(target&&!busy&&opened!==now.revision){shut();setNotice('');setError('The rollout stage changed while this form was open, so the form was closed and nothing was sent. Read the current stage before choosing again.');}
 async function move(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(!target||opened===null||locked||!confirmed)return;setBusy(true);setError('');setNotice('');
  try{
   const r=await fetch('/api/production-line?project_id='+encodeURIComponent(projectId),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project_id:projectId,mode:'pilot',action:'set_rollout',event_id:newRolloutEventId(projectId),expected_rollout_revision:opened,stage:target,reason:reason.trim()})}),out=await r.json() as RolloutStatus&{error?:string};
   // A refusal is shown in the server's own words. A stale stage is reloaded for the owner to read, never resubmitted.
   if(!r.ok){setError(out.error||'The rollout stage was not changed.');if(r.status===409){shut();await load(true);}return;}
   // Saved, but the server could not read the status back: read it here, and never resubmit.
   if((out as {status_unread?:boolean}).status_unread){shut();const fresh=await load(true);if(fresh){setNotice('The change was saved. The stage shown below is the saved one.');onChanged(fresh);}else setError('The change was saved, but the new stage could not be read back. Reload this page to see it; do not submit it again.');return;}
   if(out.project_id!==projectId||out.rollout?.project_id!==projectId)throw new Error(OTHER_COMMERCIAL);
   shut();setStatus(out);setNotice(title+' is now at '+stageLabel[out.rollout.stage]+'.');onChanged(out);
  }catch(e){shut();const fresh=await load(true);setError(((e as Error).message||'The request did not complete.')+(fresh?' The saved stage is shown below. Check it before trying again.':' The saved stage could not be reloaded. Reload this page before trying again.'));}
  finally{setBusy(false);}
 }
 const changes=[...status.history].reverse(),entry=(h:RolloutEvent)=><li key={h.id}><strong>{stageName(h.from_stage)} to {stageName(h.to_stage)}</strong><span>{stamp(h.created_at)}</span><p>{h.reason}</p><small>Change {h.revision} · {h.actor}</small></li>;
 return <div className="review-rollout">
  <p className="review-rollout-now">Current stage <strong>{stageLabel[now.stage]}</strong> · this release allows up to <strong>{stageLabel[now.ceiling]}</strong></p>
  <ol className="review-rollout-stages" aria-label="Rollout stages">{rolloutStages.map(stage=><li key={stage} className={stage===now.stage?'is-current':''} aria-current={stage===now.stage?'step':undefined}><strong>{stageLabel[stage]}{stage===now.stage?' · current':''}{offered(stage)?'':' · not offered in this release'}</strong><span>{allows[stage]}</span></li>)}</ol>
  {now.storage!=='ready'&&<p role="alert" className="review-rollout-error">Rollout storage is unavailable. The stage shown is the release default and cannot be changed right now.</p>}
  {error&&<p role="alert" className="review-rollout-error">{error}</p>}{notice&&<p role="status" className="review-rollout-notice">{notice}</p>}
  {!target&&<div className="line-under-media">{up&&offered(up)&&<Button variant="outline" disabled={locked} onClick={()=>choose(up)}>Move up to {stageLabel[up]}</Button>}{down&&<Button variant="outline" disabled={locked} onClick={()=>choose(down)}>Move down to {stageLabel[down]}</Button>}</div>}
  {target&&<form className="review-rollout-confirm" onSubmit={move}><h3>Move {title} from {stageLabel[now.stage]} to {stageLabel[target]}</h3><p>{allows[target]}</p>
   <label>Reason for this change<textarea name="reason" aria-label="Reason for this change" rows={2} value={reason} onChange={e=>setReason(e.target.value)} required maxLength={500} placeholder="Plain words. No links, file paths or credentials."/></label>
   <div className="line-under-media"><Button disabled={locked||!confirmed}>{busy?'Saving…':'Confirm move to '+stageLabel[target]}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>choose(null)}>Keep {stageLabel[now.stage]}</Button></div></form>}
  {status.registration?.state==='approved'&&<RegistrationTaps projectId={projectId} title={title} registration={status.registration} onDelivered={async()=>{const fresh=await load(true);if(fresh)onChanged(fresh);}}/>}
  <h3>Stage history</h3>
  {changes.length?<><ol className="review-rollout-history" aria-label="Stage changes, newest first">{changes.slice(0,5).map(entry)}</ol>{changes.length>5&&<details className="line-identity"><summary>{changes.length-5} earlier change{changes.length===6?'':'s'}</summary><ol className="review-rollout-history" aria-label="Earlier stage changes">{changes.slice(5).map(entry)}</ol></details>}</>:<p className="quiet">No stage change is recorded. This commercial is at its release default.</p>}
 </div>;
}

// TAKE BACK OR DELIVERED. For a commercial he approved on the Site: Mark Delivered makes it read only for good, as a delivered one is;
// Take back takes it off the line while nothing is offered on it, and every Mac loses it, with its record kept. Each is his tap and a confirm.
const CLOSE_WORDS={delivered:{button:'Mark Delivered',ask:'It becomes read only: every step, file, note and decision stays to read, and nothing more is changed or added.',go:'Confirm Delivered'},
 taken_back:{button:'Take back',ask:'It leaves the line and every Mac that links to it loses it. Its record stays. Nothing has been offered on it yet.',go:'Confirm take back'}} as const;
function RegistrationTaps({projectId,title,registration,onDelivered}:{projectId:string;title:string;registration:SiteRegistration;onDelivered:()=>Promise<void>}){
 const [asking,setAsking]=useState<'delivered'|'taken_back'|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function close(as:'delivered'|'taken_back'){
  setBusy(true);setError('');
  try{
   const r=await fetch('/api/production-line?project_id='+encodeURIComponent(projectId),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project_id:projectId,mode:'pilot',action:'close_registration',event_id:newEventId(projectId),version:registration.version,as})}),out=await r.json() as {state?:string;error?:string};
   if(!r.ok||out.state!==as){setError(out.error||'Nothing was changed.');setAsking(null);return;}
   setAsking(null);
   if(as==='taken_back'){window.location.assign('/production-line/inbox');return;}
   await onDelivered();
  }catch(e){setAsking(null);setError(((e as Error).message||'The request did not complete.')+' Reload this page to see whether it was saved before trying again.');}
  finally{setBusy(false);}
 }
 return <div className="review-rollout-confirm">
  <h3>Registered on your page</h3>
  <p>{title} went on the line with your approval{registration.approved_at?' on '+stamp(registration.approved_at):''}. Mark it Delivered when it is done, or take it back while nothing is offered on it.</p>
  {error&&<p role="alert" className="review-rollout-error">{error}</p>}
  {asking?<><p><strong>{CLOSE_WORDS[asking].button} {title}?</strong> {CLOSE_WORDS[asking].ask}</p>
   <div className="line-under-media"><Button disabled={busy} onClick={()=>void close(asking)}>{busy?'Saving…':CLOSE_WORDS[asking].go}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setAsking(null)}>Keep it as it is</Button></div></>
  :<div className="line-under-media"><Button variant="outline" disabled={busy} onClick={()=>{setError('');setAsking('delivered');}}>{CLOSE_WORDS.delivered.button}</Button>
   <Button variant="outline" disabled={busy||registration.offered} onClick={()=>{setError('');setAsking('taken_back');}}>{CLOSE_WORDS.taken_back.button}</Button>
   {registration.offered&&<span className="quiet">Something is offered on it, so it is not taken back.</span>}</div>}
 </div>;
}
