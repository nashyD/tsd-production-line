'use client';
/* Links are plain anchors: full document navigation rechecks sign-in and avoids the deployed Vinext RSC prefetch failure. */
import {useCallback,useEffect,useMemo,useRef,useState,type ButtonHTMLAttributes,type CSSProperties,type DragEvent} from 'react';
import '../review.css';
import '../glass.css';
import './import.css';
import {ArrowRight,Ban,Download,FileJson,Files,FolderOpen,FolderSync,ListFilter,LoaderCircle,LockKeyhole,RotateCcw,TriangleAlert,Unplug} from 'lucide-react';
import {RailFrame,Glyph} from '../stage-rail';
import {sendBytes} from '../../../lib/production-line/upload-client';
import {HANDOFF,CAPACITY,capacityProblem,fileProblem,planCode,planErrors,runImport,sendWithRetry,sha256Hex,type ImportIO,type ImportPlan,type ImportReport,type ImportResponse,type ImportState,type StepResult,type StepStatus,type StepType} from '../../../lib/production-line/import-plan';
import {isStage,stageLabel,type RolloutStage} from '../../../lib/production-line/rollout';
import type {Rollout} from '../../../server/production-line/rollout-store';
import {browserStore,canRemember,folderFromFiles,forgetFolder,pickFolder,readAccess,recallFolder,rememberFolder,sameFolder,takeDrop,type Access,type Folder,type FolderFile} from '../folder-access';
import {relayHandoff,insideRelayHandoff} from './relay-handoff';
import {stagedFolder,isStagedFolder} from './staged-folder';
import {LOOKED_AT,Unreadable,copyKey,isHandoffFolder,leftToRecord,listHandoffs,openCopies,readPlan,standing,verifyCopies,type Copies,type Left,type Listed,type ReadPlan} from './handoff';

type Status={project_title:string;rollout:Rollout;line_revision:number|null;server_time:string};
type Chosen={id:string;file:File;where:string;hash:string|null;state:'waiting'|'reading'|'ready'|'set_aside'|'unreadable';note:string};
// via: where the plan and its files come from. A hand-off folder brings both; by hand the owner chooses each.
type LoadedPlan={plan:ImportPlan;name:string;hash:string;via:'hand'|'handoff'};
// spent: a commit has started since this dry run, so it no longer says what is saved and cannot authorize another commit.
type DryPass={key:string;at:string;report:ImportReport;spent:boolean};
type CommitPass={at:string;planned:StepResult[];results:StepResult[];report:ImportReport|null;stopped:string;byOwner:boolean};
// closed: a save landed as the commercial was closed. The planner reports that itself; this page only refuses to send anything further.
type Halt={reason:string;soft:boolean;closed:boolean};
type Tone='ok'|'todo'|'idle'|'warn'|'bad'|'wait';
type Row={no:number;type:StepType;label:string;external_id:string;status:StepStatus;tone:Tone;effect:string;reason:string|null;note:string|null};
// One finished hand-off in the folder. read is its checked plan, problems is why it was refused, and left is what its items come to against what the Site has saved, once that is known.
// unread: something in it could not be read this time. That is not a refusal: the hand-off stays as it is and is tried again.
type Waiting={name:string;listed:Listed;read:ReadPlan|null;problems:string[];left:Left|null;unread:string};
type Checking={done:number;total:number;file:string};
// What a run works with, fixed when it starts, so nothing that changes on the page afterwards can reach a run in progress.
type Job={plan:ImportPlan;key:string;local:Map<string,FolderFile>;planned:StepResult[]};
// Progress of a commit. Bytes count only once the Site has confirmed the file they belong to. saves and saveMs are the record requests answered so far
// and the time they took, which is what the time estimate for the records still to save is measured from.
type Meter={bytesTotal:number;bytesDone:number;itemsTotal:number;itemsDone:number;saves:number;saveMs:number;flying:{id:string;label:string;bytes:number;since:number}[];startedAt:number;retries:number};

const MAX_BYTES=100*1024*1024,MAX_PLAN_BYTES=8*1024*1024,API='/api/production-line?project_id=',UPLOADS=4,IN_FLIGHT_BYTES=256*1024*1024,POLL_MS=5000,SHORT_LIST=12;
const types=['source','claim','note','observation'] as const,statuses=['new','upload_needed','present','conflict','blocked'] as const;
const typeLabel:Record<StepType,string>={source:'File',claim:'Reported decision',note:'Feedback',observation:'Provider observation'};
const statusLabel:Record<StepStatus,string>={new:'New',upload_needed:'Upload needed',present:'Present',conflict:'Conflict',blocked:'Blocked'};
const happened:Record<Exclude<StepResult['outcome'],'skipped'>,[Tone,string]>={recorded:['ok','Recorded.'],uploaded:['ok','Bytes uploaded and verified.'],recorded_and_uploaded:['ok','Recorded. Bytes uploaded and verified.'],unchanged:['idle','Already saved. No change.'],planned:['todo','Would record.'],failed:['bad','Failed.']};
const left=(status:StepStatus):[Tone,string]=>status==='blocked'?['warn','Blocked. Left exactly as it is.']:status==='conflict'?['bad','Conflict. Left exactly as it is.']:['warn','Skipped. Nothing is sent for it.'];
const stamp=(value:string)=>new Date(value).toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short'});
// To the minute, for a line that says when something was last checked. The full stamp stays where a record's own time is given.
const minute=(value:string)=>new Date(value).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'});
const bytes=(n:number)=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB';
const count=(n:number,one:string,many=one+'s')=>n+' '+(n===1?one:many);
const said=(out:ImportResponse)=>String(out.json.error||'HTTP '+out.status);
const listed=(value:unknown):string[]=>(Array.isArray(value)?value:value===undefined||value===null?[]:[value]).map(item=>typeof item==='string'?item:JSON.stringify(item));
const show=(value:unknown)=>typeof value==='string'?value:value===undefined||value===null?'':JSON.stringify(value);
// A planner note rides on an item that still proceeds, such as a link that was left out.
const noteOf=(step:StepResult)=>typeof step.warning==='string'&&step.warning?step.warning:null;
// The planner appends its note to the detail of every result. The detail is shown without it and the note once, as the note.
const detailOf=(step:StepResult)=>{const note=noteOf(step),detail=step.detail||'';return !note?detail:detail===note?'':detail.endsWith(' · '+note)?detail.slice(0,-note.length-3):detail;};
const why=(step:StepResult)=>{const detail=detailOf(step);return !detail?null:detail==='Local bytes are not available'?'Its file is not at hand: it is not in the hand-off folder and was not chosen by hand.':detail;};
// How the planner reports a save that landed as the commercial was closed: that step is recorded under the Site's own sentence,
// which starts "Saved.", and every later step is skipped for that reason. Neither is a failure.
const savedThenClosed=(step:StepResult)=>step.outcome==='recorded'&&/^Saved\./.test(detailOf(step));
const closedBefore=(step:StepResult)=>step.outcome==='skipped'&&/^The commercial was closed during this run/.test(detailOf(step));
// The attribute is not in React's input typings; browsers without folder picking fall back to choosing files.
const folderOnly={webkitdirectory:''} as Record<string,string>;
// Bring a part of the page into view; a field is also given the cursor.
const goTo=(id:string)=>{const target=document.getElementById(id);if(!target) return;target.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});if(target instanceof HTMLInputElement) target.focus({preventScroll:true});};
// A rough, honest time: nothing is promised to the second.
const about=(seconds:number)=>seconds<8?'a few seconds':seconds<90?'about '+Math.ceil(seconds/5)*5+' s':'about '+Math.round(seconds/60)+' min';
const records=(read:ReadPlan)=>read.plan.human_receipts.length+read.plan.feedback.length+read.plan.provider_observations.length;

// Redirects are never followed, so a signed-out or moved request cannot carry plan text or file bytes to another address.
async function call(url:string,init:RequestInit={}):Promise<ImportResponse> {
  try {
    const response=await fetch(url,{cache:'no-store',credentials:'same-origin',redirect:'manual',...init});
    if(response.type==='opaqueredirect') return {status:401,json:{error:'The Site asked for sign-in again. Reload this page, sign in and run again.'}};
    const raw=await response.text();let parsed:unknown=null;
    try {parsed=JSON.parse(raw);} catch { /* A non-JSON answer is reported by its own text or status below. */ }
    if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)) return {status:response.status,json:parsed as Record<string,unknown>};
    return {status:response.status===200?502:response.status,json:{error:!raw.trim()||/^\s*</.test(raw)?'The Site answered with HTTP '+response.status+' and no readable message.':raw.trim().slice(0,300)}};
  } catch {return {status:0,json:{error:'The Site could not be reached. Check the connection and run again.'}};}
}
// Lost sign-in, a refused commercial or a changed account ends the run: no later step is attempted.
// A save that lands as the commercial is closed is the planner's to report: it marks that step saved and skips the rest.
// From that reply on, nothing further leaves this page in the same run.
function makeIo(projectId:string,viewerId:string,local:Map<string,FolderFile>,halt:Halt,say:(text:string)=>void,retried:()=>void):ImportIO {
  const endpoint=API+encodeURIComponent(projectId);
  const open=()=>{if(halt.reason&&!halt.soft) throw new Error(halt.reason);if(halt.closed) throw new Error('The commercial was closed during this run. Nothing more was sent.');};
  // A request that got no answer, or only a gateway error, goes again exactly as it was, up to three more times. Anything the Site itself
  // answered is final. A request still unanswered after that ends the run, so a dead connection is not tried once per item.
  const sendVia=async(attempt:()=>Promise<ImportResponse>,what:string)=>{
    const out=await sendWithRetry(attempt,{stop:()=>!!halt.reason||halt.closed,onRetry:attempt=>{retried();say('No answer for '+what+'. Sending the same request again, try '+(attempt+1)+' of 4');}});
    if([0,502,503,504].includes(out.status)&&!halt.reason) {halt.reason='The Site did not answer after four tries'+(out.status?' (HTTP '+out.status+')':'')+'. Nothing more was sent. Check the connection, then run the dry run again.';halt.soft=false;}
    if(out.status===401||out.status===403) {halt.reason=said(out);halt.soft=false;} else if(out.status===409&&out.json.committed===true) halt.closed=true;
    return out;
  };
  const send=(url:string,init:RequestInit,what:string)=>sendVia(()=>call(url,init),what);
  return {
    async load() {
      open();say('Reading what is saved for this commercial');const out=await send(endpoint,{},'the read');
      if(out.status!==200) throw new Error(said(out));
      const state=out.json as unknown as ImportState&{viewer_id?:string;mode?:string};
      if(state.viewer_id!==viewerId||state.mode!=='pilot'||state.line?.project_id!==projectId||!Array.isArray(state.source_assets)) {halt.reason='Your signed-in account or the commercial changed. Reload this page before importing.';halt.soft=false;throw new Error(halt.reason);}
      return state;
    },
    async post(body) {open();const what=String(body.external_id||body.action);say('Recording '+what);return send(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)},what);},
    // The bytes go where the app says: to the app itself, or straight to the private Blob store and then checked by the app.
    async putSource(id,data,mime) {open();return sendVia(async()=>{const out=await sendBytes({projectId,kind:'source',id},new Blob([data as BlobPart],{type:mime}),mime,{fetch:(url,init)=>fetch(url,{credentials:'same-origin',...init})});return {status:out.status,json:out.json||{}};},'an upload');},
    // Only a file matched to this exact plan entry by SHA-256 and size can be read; nothing else on this computer is reachable from a run.
    async bytesFor(file) {
      const match=local.get(copyKey(file.sha256,file.size_bytes));if(!match) return null;
      say('Checking '+file.name+' · '+bytes(match.size));
      try {return new Uint8Array(await match.arrayBuffer());} catch {throw new Error('The copy of '+file.name+' can no longer be read. Reconnect the hand-off folder, or choose the file again.');}
    },
  };
}
// The planner walks each file's related list without checking its form, so a form it cannot read is refused here in plain words.
// Every other malformed field is the planner's to judge: it blocks that one item and the rest of the plan stays usable.
function shapeErrors(value:unknown):string[] {
  if(!value||typeof value!=='object'||Array.isArray(value)) return ['This file is not an import plan.'];
  const files=(value as Record<string,unknown>).files,errors:string[]=[];
  if(Array.isArray(files)) files.forEach((item:unknown,index)=>{
    const related=item&&typeof item==='object'?(item as Record<string,unknown>).related_external_ids:null;
    if(related!==undefined&&related!==null&&(!Array.isArray(related)||related.some(id=>typeof id!=='string'))) errors.push('File '+(index+1)+' lists its related files in a form that cannot be read.');
  });
  return errors.slice(0,25);
}
const classify=(file:File,sizes:Set<number>):Pick<Chosen,'state'|'note'>=>!file.size?{state:'set_aside',note:'Empty file'}:file.size>MAX_BYTES?{state:'set_aside',note:'Larger than the 100 MB source limit'}:!sizes.has(file.size)?{state:'set_aside',note:'No plan file has this byte size, so it was not fingerprinted'}:{state:'waiting',note:''};

// The dry run is the planner's own report, row for row: its outcome, its reason and its note.
// Nothing about what a commit would do is worked out on this page, so the table, the downloaded report and a commit follow one set of rules.
function dryRows(report:ImportReport):Row[] {
  return report.results.map((result,index)=>{
    const waits=result.outcome==='skipped'&&result.status!=='blocked'&&result.status!=='conflict';
    const [tone,effect]:[Tone,string]=result.outcome==='planned'?['todo',(detailOf(result)||'Would record')+'.']:waits?['warn','Would be skipped. Nothing is sent for it.']:result.outcome==='skipped'?left(result.status):result.outcome==='failed'?['bad','Could not be checked.']:happened[result.outcome];
    return {no:index+1,type:result.type,label:result.label,external_id:show(result.external_id),status:result.status,tone,effect,reason:result.outcome==='planned'?null:why(result),note:noteOf(result)};
  });
}
// Rows follow the dry run's order. Each takes the result that carries its own request ID, in the order results arrived,
// so two items can never share a result. A result the dry run did not list is added at the end, so nothing reported is hidden.
// doing says what is happening right now to an item that has no result yet; several files can be on their way at once.
function commitRows(planned:StepResult[],results:StepResult[],running:boolean,doing:Map<string,string>):Row[] {
  const arrived=new Map<string,StepResult[]>();for(const result of results) arrived.set(result.event_id,[...(arrived.get(result.event_id)||[]),result]);
  const pairs=(planned.length?planned:results).map((step):[StepResult,StepResult|undefined]=>[step,arrived.get(step.event_id)?.shift()]);
  for(const unlisted of arrived.values()) for(const result of unlisted) pairs.push([result,result]);
  return pairs.map(([step,result],index)=>{
    const base={no:index+1,type:step.type,label:step.label,external_id:show(step.external_id),status:(result||step).status,note:noteOf(result||step)};
    // A blocked or conflicting item is never shown as waiting: nothing will be sent for it in any run of this plan.
    if(!result&&(step.status==='blocked'||step.status==='conflict')) {const [tone,effect]=left(step.status);return {...base,tone,effect,reason:why(step)};}
    if(!result) return {...base,tone:'wait',effect:doing.get(step.event_id)||(running?'Waiting for its turn.':'Not attempted in this run.'),reason:null};
    // A save that landed as the commercial was closed is a save, and the steps after it were never attempted. Neither takes the failure tone.
    if(savedThenClosed(result)) return {...base,tone:'idle',effect:'Saved, then the commercial was closed.',reason:why(result)};
    if(closedBefore(result)) return {...base,tone:'wait',effect:'Not attempted in this run.',reason:why(result)};
    const [tone,effect]=result.outcome==='skipped'?left(result.status):happened[result.outcome];
    return {...base,tone,effect,reason:why(result)};
  });
}

function Provided({value}:{value:unknown}) {
  if(value===undefined||value===null||value==='') return <span className="import-none">Not stated in the plan</span>;
  if(typeof value!=='object') return <>{String(value)}</>;
  if(Array.isArray(value)||Object.values(value).some(item=>item&&typeof item==='object')) return <pre className="import-provided">{JSON.stringify(value,null,2)}</pre>;
  return <dl className="import-provided">{Object.entries(value).map(([name,item])=><div key={name}><dt>{name}</dt><dd>{String(item)}</dd></div>)}</dl>;
}
// The design system's button, as a plain element: an outline unless it is the one white button of the screen.
function Btn({primary=false,quiet=false,tall=false,className='',children,...rest}:ButtonHTMLAttributes<HTMLButtonElement>&{primary?:boolean;quiet?:boolean;tall?:boolean}) {
  return <button type="button" className={'lg-btn'+(tall?'':' lg-btn--sm')+(primary?' lg-btn--primary':'')+(quiet?' lg-btn--quiet':'')+(className?' '+className:'')} {...rest}>{children}</button>;
}
// One row per kind: what the items of that kind come to, in words, and how many there are.
function Summary({summary,caption}:{summary:ImportReport['summary'];caption:string}) {
  return <table className="lg-table import-summary"><caption>{caption}</caption><tbody>{types.map(type=>{
    const found=statuses.map(status=>[status,Number(summary[type]?.[status]||0)] as const).filter(([,n])=>n>0),total=found.reduce((sum,[,n])=>sum+n,0);
    return <tr key={type}><th scope="row">{typeLabel[type]}</th><td>{found.length?found.map(([status,n],index)=><span key={status}>{index>0&&' · '}<span className={status==='blocked'||status==='conflict'?'is-bad':undefined}>{n} {statusLabel[status].toLowerCase()}</span></span>):<span className="import-none">None</span>}</td><td>{total}</td></tr>;
  })}</tbody></table>;
}
function StepList({rows,title}:{rows:Row[];title:string}) {
  return <ol className="import-steps" aria-label={title}>{rows.map(row=><li key={row.no} className={'is-'+row.status+' tone-'+row.tone}>
    <span className="import-step-no">{row.no}</span>
    <div className="import-step-item"><strong>{row.label}</strong><span>{typeLabel[row.type]}</span><code><span className="lg-sr">External ID </span>{row.external_id}</code></div>
    <span className={'lg-tag '+(row.status==='conflict'?'is-bad':row.status==='blocked'?'is-care':'is-quiet')}><span className="lg-sr">Status: </span>{row.status==='blocked'?<Ban className="lg-icon" aria-hidden="true"/>:row.status==='conflict'?<TriangleAlert className="lg-icon" aria-hidden="true"/>:null}{statusLabel[row.status]}</span>
    <div className="import-step-effect"><strong>{row.effect}</strong>{row.reason&&<p>{row.reason}</p>}{row.note&&<p className="import-step-note">Note: {row.note}</p>}</div>
  </li>)}</ol>;
}
// The system's progress line, with its meaning spoken. White, because nothing this page does is an approval.
function Progress({value,max,label}:{value:number;max:number;label:string}) {
  const share=max>0?Math.min(1,Math.max(0,value/max)):0;
  return <span className="lg-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={Math.round(max)} aria-valuenow={Math.round(Math.min(value,max))} style={{'--lg-done':share.toFixed(4)} as CSSProperties}><i/></span>;
}

export default function ImportClient({projectId,viewerId}:{projectId:string;viewerId:string}) {
  const lineHref='/production-line?project_id='+encodeURIComponent(projectId);
  const [status,setStatus]=useState<Status|null>(null),[statusError,setStatusError]=useState(''),[loaded,setLoaded]=useState<LoadedPlan|null>(null),[planName,setPlanName]=useState(''),[problems,setProblems]=useState<string[]>([]),[chosen,setChosen]=useState<Chosen[]>([]);
  const [phase,setPhase]=useState<''|'dry'|'commit'>(''),[activity,setActivity]=useState(''),[live,setLive]=useState<StepResult[]>([]),[stopping,setStopping]=useState(false),[dry,setDry]=useState<DryPass|null>(null),[dryError,setDryError]=useState(''),[commit,setCommit]=useState<CommitPass|null>(null),[listMode,setListMode]=useState<'auto'|'all'|'closer'>('auto'),[everyOutcome,setEveryOutcome]=useState(false);
  // The hand-off folder: what is connected, whether it can be read, what finished hand-offs it holds and which one is open.
  const [viaRoot,setViaRoot]=useState(false),[folder,setFolder]=useState<Folder|null>(null),[access,setAccess]=useState<Access>('granted'),[kept,setKept]=useState(false),[canKeep,setCanKeep]=useState(false),[folderNote,setFolderNote]=useState(''),[over,setOver]=useState(false),[queue,setQueue]=useState<Waiting[]>([]),[scanned,setScanned]=useState(false),[picked,setPicked]=useState(''),[copies,setCopies]=useState<Map<string,FolderFile>|null>(null),[checking,setChecking]=useState<Checking|null>(null),[byHand,setByHand]=useState(false);
  const [doing,setDoing]=useState<Map<string,string>>(new Map()),[meter,setMeter]=useState<Meter|null>(null),[clock,setClock]=useState(0),[lockNote,setLockNote]=useState(''),[slots,setSlots]=useState<number|null>(null);
  // older: finished hand-offs in the folder that were not looked at because there are too many. asking: a folder waiting for the owner's word before it replaces the connected one. handoffNote: one line about the last thing that happened to the open hand-off or to a drop.
  const [older,setOlder]=useState(0),[asking,setAsking]=useState<{next:Folder;remember:boolean}|null>(null),[handoffNote,setHandoffNote]=useState('');
  // holds: whether the owner opened or closed what the plan holds, for the plan it was done on. Another plan starts as its own content asks.
  const [holds,setHolds]=useState<{plan:string;open:boolean}|null>(null);
  const picking=useRef<Chosen[]>([]),pumping=useRef(false),planTurn=useRef(0),halting=useRef<Halt|null>(null),planInput=useRef<HTMLInputElement>(null),fileInput=useRef<HTMLInputElement>(null),folderInput=useRef<HTMLInputElement>(null),handoffInput=useRef<HTMLInputElement>(null);
  // What the page's own background work needs to know at the moment it acts, whatever was on screen when it started.
  const session=useRef({busy:false,scanning:null as Promise<void>|null,unread:false,turn:0,picked:'',pickedHash:'',kept:false,viaRoot:false,byHand:false,stage:'' as RolloutStage|'',folder:null as Folder|null,rows:[] as Waiting[]});
  const acts=useRef<{scan:(triage?:boolean,wait?:boolean,byOwner?:boolean)=>Promise<void>}>({scan:async()=>{}});

  const refreshStatus=useCallback(async():Promise<RolloutStage|null>=>{
    const out=await call(API+encodeURIComponent(projectId)+'&rollout=1'),next=out.json as Partial<Status>;
    if(out.status!==200||!isStage(next.rollout?.stage)) {setStatusError(out.status===200?'The Site answered without a rollout stage.':said(out));return null;}
    const opened=session.current.stage==='disabled'&&next.rollout.stage!=='disabled';session.current.stage=next.rollout.stage;
    setStatus(next as Status);setStatusError('');
    // Opened since this page last looked, usually in another tab: the waiting hand-offs can now be compared with what is saved.
    if(opened) void acts.current.scan(true,true);
    return next.rollout.stage;
  },[projectId]);
  // The stage is changed on the production line page, often in another tab; coming back here rereads it.
  useEffect(()=>{const again=()=>{void refreshStatus();};queueMicrotask(again);window.addEventListener('focus',again);return()=>window.removeEventListener('focus',again);},[refreshStatus]);
  // Leaving mid-commit cannot corrupt anything, but it strands the run; the browser asks first.
  useEffect(()=>{if(phase!=='commit') return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};const tick=window.setInterval(()=>setClock(Date.now()),1000);window.addEventListener('beforeunload',warn);return()=>{window.clearInterval(tick);window.removeEventListener('beforeunload',warn);};},[phase]);

  // One file at a time: a 100 MB file is read and digested off the main thread, and only one is held in memory.
  async function pump() {
    if(pumping.current) return;pumping.current=true;
    const patch=(id:string,change:Partial<Chosen>)=>{picking.current=picking.current.map(item=>item.id===id?{...item,...change}:item);setChosen(picking.current);};
    try {
      for(let next=picking.current.find(item=>item.state==='waiting');next;next=picking.current.find(item=>item.state==='waiting')) {
        patch(next.id,{state:'reading'});
        try {patch(next.id,{state:'ready',note:'',hash:await sha256Hex(await next.file.arrayBuffer())});} catch {patch(next.id,{state:'unreadable',note:'Could not be read. Choose it again.'});}
      }
    } finally {pumping.current=false;}
  }
  const clearRun=()=>{setDry(null);setDryError('');setCommit(null);setListMode('auto');setEveryOutcome(false);setLockNote('');};
  async function choosePlan(file:File):Promise<ImportPlan|null> {
    // Only the plan chosen last counts, even if an earlier, larger one finishes reading after it. Choosing by hand sets any open hand-off aside.
    const turn=++planTurn.current;session.current.turn++;session.current.picked='';session.current.byHand=true;
    setPicked('');setCopies(null);setChecking(null);setByHand(true);setPlanName(file.name);setLoaded(null);setProblems([]);clearRun();
    if(file.size>MAX_PLAN_BYTES) {setProblems(['This file is too large to be an import plan.']);return null;}
    let text='',parsed:unknown;
    try {text=await file.text();parsed=JSON.parse(text);} catch {if(turn===planTurn.current) setProblems(['This file could not be read as JSON.']);return null;}
    let errors=shapeErrors(parsed);
    if(!errors.length) try {errors=planErrors(parsed as ImportPlan,projectId);} catch {errors=['The plan could not be checked. Rebuild it and choose it again.'];}
    const plan=parsed as ImportPlan,hash=errors.length?'':await sha256Hex(new TextEncoder().encode(text));
    if(turn!==planTurn.current) return null;
    if(errors.length) {setProblems(errors);return null;}
    const sizes=new Set(plan.files.map(item=>item.size_bytes));
    picking.current=picking.current.map(item=>item.hash||item.state==='unreadable'?item:{...item,...classify(item.file,sizes)});setChosen(picking.current);
    setLoaded({plan,name:file.name,hash,via:'hand'});void pump();return plan;
  }
  function addFiles(list:File[],plan:ImportPlan|undefined=loaded?.via==='hand'?loaded.plan:undefined) {
    if(!list.length||!plan) return;
    const sizes=new Set(plan.files.map(item=>item.size_bytes)),incoming=new Map(list.map(file=>{const where=file.webkitRelativePath||file.name;return [where+'\n'+file.size+'\n'+file.lastModified,{file,where}] as const;}));
    // Choosing a file again replaces a copy that could not be read; an identical readable copy is kept once.
    const held=picking.current.filter(item=>!(item.state==='unreadable'&&incoming.has(item.id))),known=new Set(held.map(item=>item.id));
    picking.current=[...held,...Array.from(incoming).filter(([id])=>!known.has(id)).map(([id,{file,where}]):Chosen=>({id,file,where,hash:null,...classify(file,sizes)}))];setChosen(picking.current);void pump();
  }
  // A staged bundle folder carries its own IMPORT-PLAN.json. When no plan was chosen by hand yet, choosing that folder loads the plan and then its files in one step.
  function take(list:File[]) {
    const own=loaded?.via==='hand'?undefined:list.find(file=>file.name==='IMPORT-PLAN.json');
    if(own) {void choosePlan(own).then(plan=>{if(plan) addFiles(list.filter(file=>file!==own),plan);});return;}
    addFiles(list);
  }
  const match=useMemo(()=>{
    const local=new Map<string,Chosen>();for(const item of chosen) if(item.hash) local.set(copyKey(item.hash,item.file.size),item);
    const files=loaded?.via==='hand'?loaded.plan.files:[],wanted=new Set(files.map(file=>copyKey(file.sha256,file.size_bytes)));
    const matched=files.filter(file=>local.has(copyKey(file.sha256,file.size_bytes))),missing=files.filter(file=>!local.has(copyKey(file.sha256,file.size_bytes))).map(file=>({file,problem:fileProblem(file)}));
    const extra=chosen.filter(item=>item.state==='set_aside'||item.state==='unreadable'||(item.state==='ready'&&!wanted.has(copyKey(item.hash||'',item.file.size))));
    return {local,matched,missing,extra,key:[...new Set(matched.map(file=>copyKey(file.sha256,file.size_bytes)))].sort().join(',')};
  },[chosen,loaded]);
  // A dry run stays valid only for the exact plan text and the exact files it was run with: the matched set chosen by hand, or the one hand-off folder it came from.
  const runKey=!loaded?'':loaded.via==='handoff'?loaded.hash+'|handoff:'+picked:loaded.hash+'|'+match.key,fresh=dry&&dry.key===runKey?dry:null;
  const dryView=useMemo(()=>fresh?dryRows(fresh.report):[],[fresh]);

  // One run, dry or committing. The job carries everything it reads from; the page only shows what the planner reports.
  async function work(write:boolean,job:Job) {
    const halt:Halt={reason:'',soft:false,closed:false},results:StepResult[]=[],at=()=>new Date().toISOString(),now=new Map<string,string>(),sizes=new Map(job.plan.files.map(file=>[file.external_id,file.size_bytes]));
    const due=job.planned.filter(step=>step.outcome==='planned'),gauge:Meter={bytesTotal:due.filter(step=>step.type==='source').reduce((sum,step)=>sum+(sizes.get(step.external_id)||0),0),bytesDone:0,itemsTotal:due.length,itemsDone:0,saves:0,saveMs:0,flying:[],startedAt:Date.now(),retries:0},saving=new Map<string,number>(),saved=(id:string)=>{const began=saving.get(id);if(began===undefined) return;saving.delete(id);gauge.saves++;gauge.saveMs+=Date.now()-began;};
    // Many things can happen within one frame of a fast run. The screen is brought up to date a few times a second and once more at the end;
    // the run itself never waits for it.
    let owed=false,saying='Reading what is saved for this commercial';const show=()=>{owed=false;setActivity(saying);setLive([...results]);setDoing(new Map(now));setMeter({...gauge,flying:[...gauge.flying]});},paint=()=>{if(owed) return;owed=true;window.setTimeout(()=>{if(owed) show();},140);};
    halting.current=halt;setPhase(write?'commit':'dry');setLive([]);setStopping(false);setLockNote('');setActivity('Reading what is saved for this commercial');setClock(Date.now());show();
    // A commit uses up the dry run it imports; the next import runs a new one.
    if(write) {setCommit(null);setDry(pass=>pass&&{...pass,spent:true});} else {setDry(null);setDryError('');}
    const io=makeIo(projectId,viewerId,job.local,halt,text=>{saying=text;paint();},()=>{gauge.retries++;paint();});
    try {
      // The limits are judged against what this commit's own dry run said it would record.
      const report=await runImport(job.plan,io,{commit:write,uploads:UPLOADS,inFlightBytes:IN_FLIGHT_BYTES,refuseOverCapacity:true,expecting:due.map(step=>step.event_id),
        onPhase:(step,what,size)=>{
          if(!write) return;
          if(what==='recording') saving.set(step.event_id,Date.now()); else saved(step.event_id);
          if(what==='uploading') gauge.flying.push({id:step.event_id,label:step.label,bytes:size,since:Date.now()});
          if(what==='stored') {gauge.bytesDone+=gauge.flying.some(item=>item.id===step.event_id)?size:0;gauge.flying=gauge.flying.filter(item=>item.id!==step.event_id);}
          now.set(step.event_id,what==='reading'?'Checking its bytes against the plan.':what==='recording'?'Recording now.':what==='queued'?'Recorded. Waiting for a free upload.':what==='uploading'?'Uploading now · '+bytes(size)+'.':'Stored and checked by the Site.');paint();
        },
        // A throwing reporter is how the importer is told to stop between steps. An item reported a second time, after the closing read took a file back,
        // replaces its earlier line and is not counted twice.
        onStep:(result,again)=>{
          const at=again?results.findIndex(item=>item.event_id===result.event_id):-1;if(at>=0) results[at]=result; else results.push(result);
          saved(result.event_id);now.delete(result.event_id);gauge.flying=gauge.flying.filter(item=>item.id!==result.event_id);
          if(at<0&&due.some(step=>step.event_id===result.event_id)&&result.outcome!=='skipped') gauge.itemsDone=Math.min(gauge.itemsTotal,gauge.itemsDone+1);
          paint();if(halt.reason) throw new Error(halt.reason);}});
      show();
      setSlots(report.capacity.source.saved+(write?report.results.filter(result=>result.type==='source'&&(result.outcome==='recorded'||result.outcome==='recorded_and_uploaded')).length:0));
      if(write) setCommit({at:at(),planned:job.planned,results:report.results,report,stopped:'',byOwner:false});else setDry({key:job.key,at:at(),report,spent:false});
    } catch(error) {
      const cause=error instanceof Error&&error.message?error.message:'The run stopped unexpectedly.';show();
      if(write) setCommit({at:at(),planned:job.planned,results,report:null,stopped:cause,byOwner:halt.soft});else setDryError(cause);
    } finally {owed=false;halting.current=null;setPhase('');setActivity('');setStopping(false);setDoing(new Map());void refreshStatus();}
  }
  async function execute(write:boolean,job:Job) {
    const s=session.current;if(s.busy) return;s.busy=true;
    try {
      // One window imports a commercial at a time. A second window is told so and sends nothing.
      // What that window saves makes this window's dry run stale, so the dry run is used up, exactly as the note says.
      if(write&&typeof navigator!=='undefined'&&navigator.locks) await navigator.locks.request('tsdpl-import:'+projectId,{ifAvailable:true},async lock=>{if(lock) await work(true,job);else {setLockNote('Another window is importing this commercial right now. Nothing was sent from this one. When that run has finished, run the dry run again here.');setDry(pass=>pass&&{...pass,spent:true});}});
      else await work(write,job);
    } finally {s.busy=false;}
    // What is saved has changed; the waiting hand-offs are compared with it again.
    if(write) void acts.current.scan(true,true);
  }
  function run(write:boolean) {
    if(!loaded||phase||halting.current) return;
    // A commit needs a dry run of this exact plan and file set that no commit has used yet.
    if(write&&(!fresh||fresh.spent)) return;
    const local=loaded.via==='handoff'?copies||new Map<string,FolderFile>():new Map<string,FolderFile>(Array.from(match.local,([key,item])=>[key,item.file])),job:Job={plan:loaded.plan,key:runKey,local,planned:fresh?.report.results||[]};
    // A commit from a hand-off first makes sure the hand-off is still in the folder. One that was removed since its dry run is set aside and nothing is sent.
    if(write&&loaded.via==='handoff') void stillThere().then(there=>{if(there) void execute(true,job);else setAside('That hand-off is no longer in the folder, so it was set aside and nothing was sent.');});
    else void execute(write,job);
  }
  function stop() {if(!halting.current||halting.current.reason) return;halting.current.reason='You stopped the run. Uploads already on their way were finished and nothing new was started.';halting.current.soft=true;setStopping(true);}
  function download(report:ImportReport,kind:string) {
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'})),link=document.createElement('a');
    link.href=url;link.download='tsd-import-'+kind+'-'+projectId+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  // The open hand-off is put down: its plan and its dry run go with it, and one line says why.
  function setAside(why:string) {
    const s=session.current;s.turn++;s.picked='';s.pickedHash='';
    setPicked('');setCopies(null);setChecking(null);setLoaded(current=>current?.via==='handoff'?null:current);clearRun();setHandoffNote(why);
  }
  // Whether the open hand-off can still be found where it was opened, with the folder still readable.
  async function stillThere():Promise<boolean> {
    const s=session.current,root=s.folder,row=s.rows.find(item=>item.name===s.picked);if(!root||!row) return false;
    try {return await readAccess(root)==='granted'&&!!await row.listed.folder.file('READY.json');} catch {return false;}
  }
  // Open one hand-off: account for its copies, hash each against its name, then run the dry run. Reads only, from the folder and from the Site.
  async function choose(row:Waiting) {
    const s=session.current,read=row.read,root=s.folder;if(!read||!root||s.busy) return;
    const turn=++s.turn,live=()=>turn===s.turn&&s.folder===root;s.picked=row.name;s.pickedHash=read.hash;s.byHand=false;planTurn.current++;
    // Put it down again with what was found. A refusal is final for this hand-off. One that could not be read stays whole and is tried again when the owner asks.
    const putDown=(change:Partial<Waiting>)=>{if(!live()) return;s.picked='';s.pickedHash='';s.rows=s.rows.map(item=>item.name===row.name?{...item,...change}:item);setQueue(s.rows);setPicked('');setLoaded(null);setCopies(null);setChecking(null);
      // It stays listed with its reason. Whatever waits behind it is looked at next.
      void acts.current.scan(true,true);};
    setPicked(row.name);setByHand(false);setPlanName('');setProblems([]);setCopies(null);setHandoffNote('');clearRun();setLoaded({plan:read.plan,name:'Hand-off '+read.code,hash:read.hash,via:'handoff'});setChecking({done:0,total:row.listed.ready?.bytes||0,file:''});
    let held:Copies|null=null;
    try {
      const opened=await openCopies(row.listed,read.plan);if(!live()) return;
      if(Array.isArray(opened)) return putDown({read:null,problems:opened});
      const damaged=await verifyCopies(opened,read.plan,(done,file)=>{if(live()) setChecking({done,total:opened.bytes,file});});if(!live()) return;
      if(damaged.length) return putDown({read:null,problems:damaged});
      held=opened;
    } catch(error) {return putDown({unread:error instanceof Unreadable?error.message:'Its files could not be checked just now'});}
    setCopies(held.files);setChecking(null);
    if(row.unread) {s.rows=s.rows.map(item=>item.name===row.name?{...item,unread:''}:item);setQueue(s.rows);}
    // The dry run starts by itself when the commercial is open to imports. It writes nothing; a commit waits for one tap on Import.
    const stage=await refreshStatus();if(!live()||!stage||stage==='disabled') return;
    await execute(false,{plan:read.plan,key:read.hash+'|handoff:'+row.name,local:held.files,planned:[]});
  }
  // Look in the folder for finished hand-offs. With triage, also read what the Site has saved, once, and work out how much of each is left to record.
  // A look that is asked for waits its turn behind one already under way; the regular look every few seconds simply skips that turn.
  // byOwner: the owner asked for this look, so hand-offs that could not be read last time are tried again.
  async function scan(triage=false,wait=false,byOwner=false) {
    const s=session.current;if(s.scanning) {if(!wait) return;await s.scanning;}
    const job=look(triage,byOwner);s.scanning=job;
    try {await job;} finally {if(s.scanning===job) s.scanning=null;}
  }
  async function look(triage:boolean,byOwner:boolean) {
    // A look belongs to the folder it started with. Once the owner disconnects that folder or connects another, it reads nothing further and changes nothing.
    const s=session.current,root=s.folder;if(!root) return;const here=()=>s.folder===root;
    const allowed=await readAccess(root);if(!here()) return;
    if(allowed!=='granted') {setAccess(allowed);if(s.picked&&!s.busy) setAside('The browser no longer lets this page read the folder, so the open hand-off was set aside. Reconnect the folder to open it again.');return;}
    const tally={older:0};
    let found:Listed[];try {found=await listHandoffs(root,projectId,tally);} catch {if(here()) {s.unread=true;setFolderNote('The folder could not be read. It may have been moved or renamed. Connect it again.');}return;}
    if(!here()) return;
    if(s.unread) {s.unread=false;setFolderNote('');}
    setOlder(tally.older);
    if(byOwner) s.rows=s.rows.map(row=>row.read&&row.unread?{...row,unread:''}:row);
    const id=(name:string,item:Listed)=>name+'|'+(item.ready?.plan_sha256||''),known=new Map(s.rows.map(row=>[id(row.name,row.listed),row]));
    const same=found.length===s.rows.length&&found.every(item=>!item.unread&&known.has(id(item.name,item)))&&!s.rows.some(row=>!row.read&&row.unread);
    if(same&&!triage) {setScanned(true);return;}
    const rows:Waiting[]=[];
    for(const item of found) {
      const before=known.get(id(item.name,item));
      // A hand-off already read is not read again. One that could not be read last time is.
      if(before&&!item.unread&&(before.read||!before.unread)) {rows.push({...before,listed:item});continue;}
      let read:ReadPlan|string[]|null=null,unread=item.unread?'READY.json could not be read just now':'';
      if(!unread) try {read=item.ready?await readPlan(item,projectId):item.problems;} catch(error) {unread=error instanceof Unreadable?error.message:'Its plan could not be read just now';}
      if(!here()) return;
      rows.push(!read||Array.isArray(read)?{name:item.name,listed:item,read:null,problems:read||[],left:null,unread}:{name:item.name,listed:item,read,problems:[],left:null,unread:''});
    }
    // One read of what is saved serves every hand-off in the folder. A closed commercial cannot be read, and then nothing is opened by itself.
    if(rows.some(row=>row.read)&&s.stage!=='disabled') {
      const out=await call(API+encodeURIComponent(projectId)),state=out.json as unknown as ImportState&{viewer_id?:string;mode?:string};
      if(!here()) return;
      if(out.status===200&&state.viewer_id===viewerId&&state.mode==='pilot'&&state.line?.project_id===projectId&&Array.isArray(state.source_assets)) {
        setSlots(state.line.evidence?.records.length||0);
        // Records are only ever added, so a hand-off with nothing left to record stays that way and is not worked out again.
        for(const row of rows) if(row.read&&!(row.left&&!row.left.record)) try {row.left=await leftToRecord(row.read.plan,state);} catch {row.left=null;}
        if(!here()) return;
      }
    }
    s.rows=rows;setQueue(rows);setScanned(true);
    // The open hand-off is tied to the folder. When it is no longer there as it was opened, it is put down.
    if(s.picked&&!s.busy&&rows.find(row=>row.name===s.picked)?.read?.hash!==s.pickedHash) setAside('The open hand-off is no longer in the folder, so it was set aside. Nothing more can be recorded from it.');
    // The oldest hand-off with something left to record opens by itself, unless one is already open or the owner is working by hand.
    if(!s.picked&&!s.byHand&&!s.busy) {const next=rows.find(row=>row.read&&!row.unread&&row.left&&row.left.record>0);if(next) void choose(next);}
  }
  // Connect a folder. Only a folder that is a hand-off folder is kept by the browser; anything else is read for this visit at most.
  async function connect(next:Folder,remember:boolean,viaRelay=false) {
    const s=session.current;if(s.busy) return;
    // One dated hand-off chosen by hand. Inside this commercial's relay hand-off folder, that folder is used in its place and keeps working for every later
    // hand-off. Anywhere else it is read for this visit only: a browser that kept one dated folder would show nothing new the next time.
    const dated=!viaRelay&&HANDOFF.name.test(next.name);
    if(dated&&await insideRelayHandoff(viewerId,projectId,next)) {const parent=await relayHandoff(viewerId,projectId);if(parent) {await connect(parent,false,true);return;}}
    const byHandPlan=loaded?.via==='hand',here=()=>s.folder===next;
    s.folder=next;s.rows=[];s.turn++;s.picked='';s.pickedHash='';s.kept=false;s.viaRoot=viaRelay;
    setAsking(null);setFolder(next);setKept(false);setViaRoot(viaRelay);setQueue([]);setOlder(0);setScanned(false);setFolderNote('');setHandoffNote('');setPicked('');setCopies(null);setChecking(null);if(loaded?.via==='handoff') {setLoaded(null);clearRun();}
    const allowed=await readAccess(next);if(!here()) return;setAccess(allowed);if(allowed!=='granted') return;
    let fit=false;try {fit=!viaRelay&&!dated&&await isHandoffFolder(next);} catch { /* Read for this visit at most. */ }
    if(!here()) return;
    if(fit&&remember) {const did=await rememberFolder(browserStore(),viewerId,projectId,next);if(!here()) return;s.kept=did;setKept(did);}
    await scan(true,true);
    if(!here()||fit||viaRelay) return;
    if(dated&&s.rows.length) {setFolderNote('This is one hand-off, so it is read for this visit only. Choose the folder named handoff that holds it, and each later hand-off shows up here by itself.');return;}
    if(s.rows.length) {if(next.handle) setFolderNote('This folder holds other things besides hand-offs, so it is read for this visit only and this browser does not keep it. Drop the hand-off folder itself to have it remembered.');return;}
    // No hand-off directly inside, and other things are. The folder is let go. A staged bundle, or files for a plan already chosen by hand, are first taken the by-hand way.
    let note='That folder holds other things and no finished hand-off directly inside it, so it was not connected. Drop the hand-off folder itself.';
    try {
      const names=(await next.list()).filter(entry=>entry.kind==='file').map(entry=>entry.name),staged=names.includes('IMPORT-PLAN.json')&&!names.includes('READY.json');
      if(staged||(byHandPlan&&names.length)) {
        const files:File[]=[];for(const name of names) {const file=await next.file(name);if(file instanceof File) files.push(file);}
        if(!here()) return;
        note=staged?'That folder holds a staged bundle, so its plan and files were taken the by-hand way below. It is not kept as the hand-off folder.':'The files in that folder were added to the plan you chose by hand, below. It is not kept as the hand-off folder.';
        setByHand(true);take(files);
      }
    } catch { /* Nothing was taken from it. */ }
    if(!here()) return;
    s.folder=null;s.rows=[];setFolder(null);setQueue([]);setScanned(false);setFolderNote(note);
  }
  // A folder the owner picked or dropped. The same folder again is simply looked at again. Another folder takes the place of a remembered one,
  // or of one with a hand-off open, only after the owner says so.
  async function offer(next:Folder,remember:boolean) {
    const s=session.current;if(s.busy) return;
    const current=s.folder;
    if(current&&await sameFolder(current,next)) {setAsking(null);void scan(true,true,true);return;}
    if(current&&(s.kept||s.picked)) {setAsking({next,remember});return;}
    await connect(next,remember);
  }
  async function reconnect() {const root=session.current.folder;if(!root) return;const allowed=await readAccess(root,true);if(session.current.folder!==root) return;setAccess(allowed);if(allowed==='granted') {setHandoffNote('');await scan(true,true,true);}}
  async function disconnect() {
    const s=session.current;if(s.busy) return;
    // Only a folder this browser keeps is forgotten. Letting go of one read for this visit leaves an earlier kept folder alone.
    if(s.kept) await forgetFolder(browserStore(),viewerId,projectId);
    s.folder=null;s.rows=[];s.turn++;s.picked='';s.pickedHash='';s.kept=false;s.viaRoot=false;setViaRoot(false);setAsking(null);setFolder(null);setQueue([]);setOlder(0);setScanned(false);setKept(false);setFolderNote('');setHandoffNote('');setPicked('');setCopies(null);setChecking(null);if(loaded?.via==='handoff') {setLoaded(null);clearRun();}
  }
  async function pick() {
    if(!canRemember()) {handoffInput.current?.click();return;}
    try {const next=await pickFolder('tsdpl-handoff');if(next) await offer(next,true);} catch {setFolderNote('The browser would not open that folder. Chrome refuses Desktop, Documents and Downloads themselves; choose a folder inside one of them.');}
  }
  // Whatever is dropped is read from the drop at once, while the browser still allows it. A folder is offered as the hand-off folder.
  // Loose files are never taken for a folder: they go to a plan chosen by hand, or are one hand-off's own files, or change nothing.
  function dropped(event:DragEvent) {
    event.preventDefault();setOver(false);if(phase) return;
    const loose=Array.from(event.dataTransfer?.files||[]),taking=takeDrop(event.dataTransfer);
    void taking.then(next=>{
      if(!next) {setHandoffNote('Nothing readable was dropped. Drop the hand-off folder itself.');return;}
      if(next.via!=='files') {void offer(next,true);return;}
      const names=new Set(loose.map(file=>file.name)),connected=!!session.current.folder;
      if(loaded?.via==='hand') {setByHand(true);addFiles(loose);setHandoffNote(count(loose.length,'dropped file')+' went to the plan you chose by hand, below.');}
      else if(!connected&&names.has('READY.json')) void connect(next,false);
      else if(!connected&&names.has('IMPORT-PLAN.json')) {setByHand(true);take(loose);setHandoffNote('Those files hold a staged plan, so they were taken the by-hand way below.');}
      else setHandoffNote(connected?'Loose files were dropped, so nothing changed and the connected folder is as it was. To change the folder, drop a folder.':'Loose files were dropped. Drop the hand-off folder itself, or choose a plan by hand below and add its files there.');
    },()=>setHandoffNote('What was dropped could not be read. Try choosing the folder instead.'));
  }
  useEffect(()=>{acts.current={scan};});
  // On arrival: the folder this browser kept for this account and this commercial, if any. Then a look every few seconds, less often while the window is hidden.
  useEffect(()=>{
    let alive=true,ticks=0;
    queueMicrotask(async()=>{
      setCanKeep(canRemember());
      if(await openStaged()) return;if(!alive) return;
      const viaRelay=await relayHandoff(viewerId,projectId);if(!alive) return;
      if(viaRelay) {const s=session.current;s.folder=viaRelay;s.kept=false;s.viaRoot=true;setFolder(viaRelay);setKept(false);setViaRoot(true);setAccess('granted');await refreshStatus();if(alive) await acts.current.scan(true,true);return;}
      const back=await recallFolder(browserStore(),viewerId,projectId);if(!alive) return;
      if(!back) {setScanned(true);return;}
      const s=session.current;s.folder=back.folder;s.kept=true;setFolder(back.folder);setKept(true);
      const allowed=await readAccess(back.folder);if(!alive) return;setAccess(allowed);
      if(allowed==='granted') {await refreshStatus();if(alive) await acts.current.scan(true,true);} else setScanned(true);
    });
    // The staged hand-offs open by themselves when none was there on arrival and nothing else is connected.
    async function openStaged():Promise<boolean> {
      const site=stagedFolder(projectId);let found=0;try {found=(await site.list()).length;} catch { /* No staged hand-off can be read just now. */ }
      const s=session.current;if(!alive||!found||s.folder||s.busy) return false;
      s.folder=site;s.kept=false;s.viaRoot=false;setFolder(site);setKept(false);setViaRoot(false);setAccess('granted');await refreshStatus();if(alive) await acts.current.scan(true,true);return true;
    }
    const timer=window.setInterval(()=>{ticks++;if(document.visibilityState!=='visible'&&ticks%12) return;if(!session.current.folder&&!session.current.byHand&&ticks%3===0) {void openStaged();return;}void acts.current.scan();},POLL_MS);
    return()=>{alive=false;window.clearInterval(timer);};
  },[projectId,viewerId,refreshStatus]);

  const stage=status&&isStage(status.rollout.stage)?status.rollout.stage:null,plan=loaded?.plan,viaHand=loaded?.via==='hand',gates=listed(plan?.open_human_gates),conflicts=listed(plan?.unresolved_conflicts),manifests=listed(plan?.current_manifest_paths);
  const pending=chosen.filter(item=>item.state!=='set_aside'),checked=pending.filter(item=>item.state==='ready'||item.state==='unreadable'),reading=chosen.find(item=>item.state==='reading'),hashing=viaHand&&pending.length>checked.length,sum=(items:Chosen[])=>items.reduce((total,item)=>total+item.file.size,0);
  const todo=dryView.filter(row=>row.tone==='todo').length,saved=dryView.filter(row=>row.tone==='idle').length,keptRows=dryView.filter(row=>row.tone==='warn'||row.tone==='bad'),noted=dryView.filter(row=>row.note).length,closer=dryView.filter(row=>row.tone==='warn'||row.tone==='bad'||row.note),blocked=keptRows.filter(row=>row.status==='blocked').length,clashing=keptRows.filter(row=>row.status==='conflict').length,dryFailed=!!fresh?.report.results.some(result=>result.outcome==='failed');
  // What the dry run found, said first: how much is new, and where that leaves the commercial against its limits.
  const capacity=fresh?.report.capacity,tooMany=capacity?capacityProblem(capacity):null,newFiles=fresh?fresh.report.results.filter(result=>result.type==='source'&&result.outcome==='planned'):[],newBytes=newFiles.reduce((total,result)=>total+(plan?.files.find(file=>file.external_id===result.external_id)?.size_bytes||0),0),newRecords=fresh?fresh.report.results.filter(result=>result.type!=='source'&&result.outcome==='planned').length:0;
  // A long list opens on the items that need a look; the whole list is one click away. A short one is shown whole.
  const everyRow=listMode==='all'||(listMode==='auto'&&dryView.length<=SHORT_LIST);
  const stuck=match.missing.filter(item=>item.problem).length,filesWhy=phase?'A run is in progress.':!viaHand?'Choose a plan that passes its checks first.':'';
  const dryWhy=phase?'A run is in progress.':!loaded?'Connect a hand-off folder, or choose a plan by hand, first.':checking?'Wait until every file in the hand-off is checked.':loaded.via==='handoff'&&!copies?'The hand-off could not be opened.':hashing?'Wait until every chosen file is fingerprinted.':stage==='disabled'?'This commercial is closed to imports.':'';
  const commitWhy=phase?'A run is in progress.':!loaded?'Connect a hand-off folder, or choose a plan by hand, first.':checking?'Wait until every file in the hand-off is checked.':hashing?'Wait until every chosen file is fingerprinted.':!dry?'Run a dry run first.':!fresh?'The plan or the files changed after the dry run. Run it again.':fresh.spent?'An import has run since this dry run. Run the dry run again to see what is saved now.':dryFailed?'The dry run could not check every item. Fix what it reported and run it again.':!stage?'The rollout stage could not be confirmed. Check it again above.':!(stage==='intake'||stage==='review')?'This commercial is closed to imports.':!todo?'The dry run found nothing new to record.':tooMany?tooMany:'';
  const report=commit?.report,outcomes=(wanted:StepResult['outcome'][])=>(commit?.results||[]).filter(result=>wanted.includes(result.outcome)).length,recorded=outcomes(['recorded','uploaded','recorded_and_uploaded']),failed=outcomes(['failed']);
  // The commercial was closed during the commit: a save landed, the steps after it were not attempted, and nothing about that is a failure.
  const unattempted=(commit?.results||[]).filter(closedBefore).length,keptNow=outcomes(['skipped'])-unattempted,closedStop=unattempted>0||!!commit?.results.some(savedThenClosed);
  // After a long run the list opens on what did not record; the whole list is one click away.
  const outcomeRows=commit&&!phase?commitRows(commit.planned,commit.results,false,doing):[],notable=outcomeRows.filter(item=>item.tone!=='ok'&&item.tone!=='idle'),allOutcomes=everyOutcome||outcomeRows.length<=SHORT_LIST;
  // Items the dry run said would be recorded that this run did not leave saved.
  const short=commit?commit.planned.filter(step=>step.outcome==='planned'&&!commit.results.some(result=>result.event_id===step.event_id&&['recorded','uploaded','recorded_and_uploaded','unchanged'].includes(result.outcome))).length:0;
  // The hand-off folder as the owner sees it. Nothing of a hand-off is shown once its folder is let go.
  // waiting: something to record, or not yet compared. toSee: nothing to record and a reason to look. done: nothing left and nothing wrong.
  // retry: could not be read this time. refused: wrong, and stays wrong. elsewhere: made for another commercial.
  const where=(item:Waiting)=>item.read&&item.left?standing(item.left):null,open=folder?queue.find(item=>item.name===picked)||null:null,rest=folder?queue.filter(item=>item.name!==picked):[];
  const retry=rest.filter(item=>item.unread),sound=rest.filter(item=>item.read&&!item.unread),elsewhere=rest.filter(item=>!item.read&&!item.unread&&item.listed.foreign),refused=rest.filter(item=>!item.read&&!item.unread&&!item.listed.foreign);
  const waiting=sound.filter(item=>(where(item)?.state||'waiting')==='waiting'),toSee=sound.filter(item=>where(item)?.state==='look'),done=sound.filter(item=>where(item)?.state==='settled'),next=waiting[0]||null,code=loaded?planCode(loaded.hash):'';
  const ready=folder?queue.filter(item=>item.read&&!item.unread&&!!item.left?.record).length:0;
  const used=slots??capacity?.source.saved??null,after=capacity?capacity.source.saved+capacity.source.adding:null;
  // Time left is the slower of the two things still going on: bytes to store, at the rate measured so far, and records to save, at the time each has
  // taken so far. While bytes remain and no file has been stored there is no rate to measure from, and no time is given: how fast records were
  // saved says nothing about how long the files will take.
  const elapsed=meter&&clock>meter.startedAt?(clock-meter.startedAt)/1000:0,rate=meter&&elapsed>3&&meter.bytesDone?meter.bytesDone/elapsed:0,bytesLeft=meter?Math.max(0,meter.bytesTotal-meter.bytesDone):0,byBytes=rate?bytesLeft/rate:0,bySaves=meter&&meter.saves>=3?Math.max(0,meter.itemsTotal-meter.saves)*meter.saveMs/meter.saves/1000:0;
  const unfinished=!!meter&&(bytesLeft>0||meter.itemsDone<meter.itemsTotal),remaining=!unfinished||(bytesLeft>0&&!rate)||!(byBytes||bySaves)?'':about(Math.max(byBytes,bySaves))+' left';
  const basis=remaining?(rate&&bytesLeft>0?'at '+bytes(rate)+' a second':'from the records saved so far'):bytesLeft>0?'an estimate, once a file is stored':'an estimate, once a few records are saved';
  const name=status?.project_title||projectId,title=(ready?'('+ready+') Hand-off ready · ':'')+'Import · '+name;
  useEffect(()=>{document.title=title;},[title]);
  // The bar at the foot holds one thing at a time: a check or a run under way, the result of the last commit, or Import.
  // A dry run that no commit has used yet always brings Import back, so a run that stopped part-way can be finished from the same place.
  const working=!!checking||!!phase,confirming=!working&&!!loaded&&(!commit||!!(fresh&&!fresh.spent)),notDone=!!commit&&(!!commit.stopped||failed>0||closedStop||short>0);
  // After a commit the bar stays only while there is something to do next: a run to finish, or another hand-off to open.
  const result=!working&&!confirming&&commit&&(notDone||(loaded?.via==='handoff'&&!!next))?commit:null,barOn=working||confirming||!!result;
  // One white button on the screen: Import when a dry run is ready, the next hand-off after a finished run, the way to open a commercial that is
  // closed to imports, and otherwise the way to connect a folder.
  const shut=stage==='disabled'&&!confirming&&!result,spare=!confirming&&!shut&&!(result&&loaded?.via==='handoff'&&next);
  // With a dry run in hand the line under the heading says what it found, so the figures are the first thing read on a phone.
  const awaiting=!working&&!!fresh&&!fresh.spent&&todo>0,found=[newFiles.length?count(newFiles.length,'new file')+' ('+bytes(newBytes)+')':'',newRecords?count(newRecords,'new record'):''].filter(Boolean).join(' and ')+(blocked?', '+blocked+' blocked':'')+(clashing?', '+count(clashing,'conflict'):'');
  const heading=phase==='commit'&&meter?'Bringing '+count(meter.itemsTotal,'item')+' in':awaiting?(viaHand?'A plan is ready':'A hand-off is ready'):stage==='disabled'?'Closed to imports':folder&&access==='granted'&&scanned&&!queue.length&&!loaded?'No hand-off yet':'Bring files in';
  const lede=phase==='commit'&&meter?count(meter.itemsTotal,'item')+' for '+name+'. Keep this window open until it finishes; you can use other windows.':stage==='disabled'?name+' is not enabled, so nothing can be recorded for it yet.':(awaiting?found+' for ':'For ')+name+(stage?', now at '+stageLabel[stage]:'')+'. Nothing is recorded until you tap Import.';
  const [sizeNumber,sizeUnit]=bytes(newBytes).split(' ');
  // The dry run whose figures still hold. One that an import has used up is not drawn as if it did: the card says so and offers to run it again.
  const shown=fresh&&!fresh.spent?fresh:null,needsHim=gates.length>0||conflicts.length>0,holdsOpen=holds&&holds.plan===loaded?.hash?holds.open:needsHim;
  const row=(item:Waiting,state:'open'|'waiting'|'look'|'done'|'unread'|'elsewhere'|'refused')=>{
    const made=item.listed.ready,read=item.read,at=where(item),busy=!!phase||!!checking;
    return <li key={item.name} className={'is-'+state}>
      <code className="import-code" title={read?'SHA-256 '+read.hash:undefined}>{read?.code||made?.plan_code||'no code'}</code>
      <div className="import-queue-what"><strong>{read?count(read.plan.files.length,'file')+' listed · '+bytes(made?.bytes||0)+' · '+count(records(read),'record'):'Hand-off folder '+item.name}</strong>
        <span>{made?'Built '+stamp(made.built_at):state==='elsewhere'?'Made for another commercial':state==='unread'?'Not read yet':'Not opened'}{made?.claimed_by?<> · from session <q>{made.claimed_by}</q></>:null}</span>
        {state==='refused'&&<p className="import-queue-why"><Ban className="lg-icon" aria-hidden="true"/><span>Refused. {item.problems.slice(0,4).map(problem=>problem.replace(/\.$/,'')).join('. ')}. Nothing in it was read further and nothing can be imported from it. Ask the session to hand over again.</span></p>}
        {state==='elsewhere'&&<p className="import-queue-why is-soft"><ArrowRight className="lg-icon" aria-hidden="true"/><span>This hand-off belongs to another commercial. Open that commercial&apos;s import page to bring it in.</span></p>}
        {state==='unread'&&<p className="import-queue-why is-soft"><RotateCcw className="lg-icon" aria-hidden="true"/><span>{item.unread.replace(/\.$/,'')}. Nothing was refused: the hand-off is as the session left it. Try again, or reconnect the folder.</span></p>}
        {state==='look'&&at&&<p className="import-queue-why is-warn"><TriangleAlert className="lg-icon" aria-hidden="true"/><span>{at.words}. {item.left?.conflict?'What it carries differs from what is already saved, and the saved records stay as they are. ':item.left?.present?'':'Nothing of it is saved. '}Open it to read the reason for each item in its dry run.</span></p>}
      </div>
      <div className="import-queue-act">{state==='open'?<span className="lg-tag import-chip">Open</span>
        :state==='refused'?<span className="lg-tag is-care import-chip"><Ban className="lg-icon" aria-hidden="true"/>Refused</span>
        :state==='elsewhere'?<span className="lg-tag is-quiet import-chip">Other commercial</span>
        :state==='unread'?<Btn disabled={busy} onClick={()=>{if(read) void choose(item);else void scan(true,true,true);}}><RotateCcw className="lg-icon" aria-hidden="true"/>Try again</Btn>
        :state==='done'?<>{at&&<span className="lg-tag is-quiet import-chip">{at.words}</span>}<Btn quiet disabled={busy} onClick={()=>void choose(item)}>Open</Btn></>
        :<Btn disabled={busy} onClick={()=>void choose(item)}>{state==='waiting'&&at?'Open · '+at.words:'Open'}</Btn>}</div>
    </li>;
  };

  return <div className="line-app line-refined lg import-page" onDragOver={event=>{if(Array.from(event.dataTransfer.types).includes('Files')) {event.preventDefault();if(!over) setOver(true);}}} onDragLeave={event=>{if(event.currentTarget===event.target||!event.relatedTarget) setOver(false);}} onDrop={dropped}>
  <div className="lg-ambient" aria-hidden="true"/>
  <RailFrame id={<a className="lg-switch" href={lineHref} aria-label="Back to the production line for this commercial"><Glyph name="next" className="lg-flip"/><span>Bring files in</span></a>} side={<span className={'lg-tag'+(stage==='intake'||stage==='review'?'':stage||statusError?' is-care':' is-quiet')}>{stage?stageLabel[stage]:statusError?'Stage unknown':'Checking…'}</span>}/>
  <main className="lg-main import-main"><div className="lg-hand">
  <div className="lg-pagehead"><h1 className="lg-h1">{heading}</h1><p className="lg-lede">{lede}</p>
    <div className="import-status" role="group" aria-label="Commercial status"><code>{projectId}</code><span>{!status?(statusError?'Saved record not read':'Checking…'):(status.line_revision===null?'Nothing recorded yet':'Saved revision '+status.line_revision)+', checked '+minute(status.server_time)}</span>{used!==null&&<span className={used/CAPACITY.source>.9?'is-care':undefined}>{used} of {CAPACITY.source} file slots used{used/CAPACITY.source>.9?', nearly full':''}{after!==null&&after!==used?' · '+after+' after this import':''}</span>}<button type="button" className="lg-link" disabled={!!phase} onClick={()=>void refreshStatus()}>Check stage again</button></div>
  </div>
  {statusError&&<div role="alert" className="lg-banner"><Glyph name="caution"/><span><b>The rollout stage could not be read.</b> {statusError}</span></div>}
  {stage==='disabled'&&<div className="lg-banner import-closed" role="status"><LockKeyhole className="lg-icon" aria-hidden="true"/><span><b>This commercial is closed to imports.</b> Open the production line and move it to evidence intake, then come back. This page never changes the stage.</span><a className={'lg-btn lg-btn--sm'+(shut?' lg-btn--primary':'')} href={lineHref}>Open the production line</a></div>}

  <section className={'lg-card import-handoff'+(over?' is-over':'')} aria-labelledby="import-handoff-title">
    <div className="import-head"><h2 id="import-handoff-title">Hand-off folder</h2>{!folder&&<p>A producing session leaves each hand-off in this commercial&apos;s hand-off folder: the plan and an exact copy of every file. Connect that folder and this page finds each finished hand-off, checks its files and runs the dry run by itself. It only reads.</p>}</div>
    <input ref={handoffInput} type="file" multiple hidden {...folderOnly} onChange={event=>{const list=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';if(list.length) void offer(folderFromFiles(list),false);}}/>
    {!folder?<div className="import-drop"><FolderOpen className="lg-icon" aria-hidden="true"/><strong>{over?'Let go to connect this folder':<><span className="import-wide">Drop this commercial’s hand-off folder here</span><span className="import-narrow">Choose this commercial’s hand-off folder</span></>}</strong><span className="import-wide">Drag it from Finder onto this page, or choose it.</span><Btn primary={spare} disabled={!!phase} onClick={()=>void pick()}>Choose the hand-off folder</Btn><small>{canKeep?'This browser remembers the folder for this commercial, so later hand-offs need no choosing.':'This browser reads the folder for this visit only. Choose it again on the next visit.'}</small></div>
    :<div className="import-folder">
      {access==='granted'?<FolderSync className="lg-icon" aria-hidden="true"/>:<Unplug className="lg-icon" aria-hidden="true"/>}
      <div className="import-folder-what"><p className="lg-folder-p">{viaRoot?'TSDPL Relay › '+projectId+' › handoff':folder.name}</p><p className="lg-folder-s">{isStagedFolder(folder)?'Put here by the producer\'s link, with every file. Nothing to connect or choose; read only, and checked every few seconds for a new hand-off.':access==='granted'&&viaRoot?'Opened through the relay connection on this Mac. Read only, and checked every few seconds for a finished hand-off.':access==='granted'?(kept?'Remembered in this browser for this commercial only. ':'Read for this visit only. ')+(folder.via==='files'?'Read as it was when you chose it; choose it again to see a newer hand-off.':'Checked every few seconds for a finished hand-off.'):access==='prompt'?'The browser needs one click before this page may read the folder again.':'Reading this folder was turned off in the browser. Drop the folder here again.'}</p></div>
      <div className="import-actions">{access==='prompt'&&<Btn primary={spare} onClick={()=>void reconnect()}>Reconnect the folder</Btn>}{access==='granted'&&<Btn disabled={!!phase||!!checking} onClick={()=>void scan(true,true,true)}><RotateCcw className="lg-icon" aria-hidden="true"/>Look again now</Btn>}<Btn quiet disabled={!!phase} onClick={()=>void disconnect()}>{viaRoot||isStagedFolder(folder)?'Use another folder':kept?'Forget this folder':'Disconnect'}</Btn></div>
    </div>}
    {asking&&folder&&<div className="lg-banner is-info import-ask" role="group" aria-label="Change the hand-off folder"><span>Use <b>{asking.next.name}</b> in place of <b>{folder.name}</b>?{picked?' The open hand-off and its dry run are set aside.':''}{kept?' This browser keeps one folder for this commercial, so '+folder.name+' is no longer remembered.':''}</span><Btn disabled={!!phase} onClick={()=>void connect(asking.next,asking.remember)}>Use {asking.next.name}</Btn><Btn onClick={()=>setAsking(null)}>Keep {folder.name}</Btn></div>}
    {folderNote&&<p className="import-why" role="status">{folderNote}</p>}
    {handoffNote&&<p className="import-why" role="status">{handoffNote}</p>}
    {folder&&!!folder.cut&&<p className="import-why" role="status">This folder was chosen with more files than this page reads at once. {count(folder.cut,'file')} in its oldest folders {folder.cut===1?'was':'were'} left unread. Remove the saved hand-offs from the folder, then choose it again.</p>}
    {folder&&older>0&&<p className="import-why" role="status">Looking at the newest {LOOKED_AT} hand-offs. {count(older,'older folder')} {older===1?'was':'were'} passed over. Remove the saved ones from the folder.</p>}
    {folder&&access==='granted'&&scanned&&!queue.length&&!folderNote&&<p className="import-hint">No finished hand-off is in this folder yet. A session finishes one by running the hand-off command; it then shows up here by itself.</p>}
    {open&&<ol className="import-queue" aria-label="The open hand-off">{row(open,'open')}</ol>}
    {open&&checking&&<div className="import-progress" role="status"><Progress value={checking.done} max={checking.total||1} label="Checking the hand-off's files"/><p className="import-now"><LoaderCircle className="lg-icon review-spin" aria-hidden="true"/><span>Checking every file · {bytes(checking.done)} of {bytes(checking.total)}{checking.file?' · '+checking.file:''}</span></p></div>}
    {open&&copies&&!checking&&<p className="import-verified"><Glyph name="check"/><span>{count(copies.size,'file')} checked byte for byte. Plan code <code>{code}</code>: it should match the code the session printed.</span></p>}
    {open&&loaded?.via==='handoff'&&commit&&!phase&&<div className={'lg-banner import-after'+(notDone?'':' is-info')} role="status"><Glyph name={notDone?'caution':'check'}/><span><b>Hand-off {code}: {recorded} recorded, {keptNow} left as {keptNow===1?'it is':'they are'}, {failed} failed.</b> {commit.stopped||failed||closedStop?'It is not finished. Run the dry run again to see exactly what is left, then import again.':short?count(short,'item')+' the dry run planned '+(short===1?'was':'were')+' not recorded. Run the dry run again to see why.':'Everything this hand-off could record is saved. This run approved nothing.'}{next?'':' No other hand-off is waiting.'}</span>{next&&<Btn onClick={()=>void choose(next)}>Open the next hand-off · {next.read?.code}</Btn>}</div>}
    {waiting.length>0&&<><h3 className="import-queue-title">Waiting, oldest first ({waiting.length})</h3><ol className="import-queue" aria-label="Hand-offs waiting, oldest first">{waiting.map(item=>row(item,'waiting'))}</ol></>}
    {toSee.length>0&&<><h3 className="import-queue-title">Nothing to record, and worth a look ({toSee.length})</h3><ol className="import-queue" aria-label="Hand-offs with nothing to record that need a look">{toSee.map(item=>row(item,'look'))}</ol></>}
    {retry.length>0&&<><h3 className="import-queue-title">Could not be read just now ({retry.length})</h3><ol className="import-queue" aria-label="Hand-offs that could not be read just now">{retry.map(item=>row(item,'unread'))}</ol></>}
    {refused.length>0&&<><h3 className="import-queue-title">Refused ({refused.length})</h3><ol className="import-queue" aria-label="Hand-offs that were refused">{refused.map(item=>row(item,'refused'))}</ol></>}
    {elsewhere.length>0&&<><h3 className="import-queue-title">For another commercial ({elsewhere.length})</h3><ol className="import-queue" aria-label="Hand-offs made for another commercial">{elsewhere.map(item=>row(item,'elsewhere'))}</ol></>}
    {done.length>0&&<details className="import-fold"><summary>Earlier hand-offs with nothing left to record ({done.length})<Glyph name="chevron"/></summary><ol className="import-queue" aria-label="Hand-offs with nothing left to record">{done.map(item=>row(item,'done'))}</ol></details>}
  </section>

  <details className="lg-card import-byhand" open={byHand} onToggle={event=>setByHand(event.currentTarget.open)}>
    <summary><Files className="lg-icon" aria-hidden="true"/><span>No hand-off folder? Choose a plan and its files by hand</span><Glyph name="chevron"/></summary>
    <div className="import-byhand-body">
      <div className="import-head"><h2 id="import-plan-title">Plan file</h2><p>Choose the import plan (.json) that was built from the existing production. It is read in this browser and checked before anything else can happen. A staged folder that holds IMPORT-PLAN.json together with its files can be chosen in one step.</p></div>
      <div className="import-actions"><Btn disabled={!!phase} aria-describedby={phase?'import-plan-why':undefined} onClick={()=>planInput.current?.click()}><FileJson className="lg-icon" aria-hidden="true"/>{planName?'Choose another plan':'Choose plan file'}</Btn>{!viaHand&&<Btn disabled={!!phase} onClick={()=>folderInput.current?.click()}><FolderOpen className="lg-icon" aria-hidden="true"/>Choose a staged folder</Btn>}{planName&&<span className="import-file-name">{planName}{viaHand&&loaded&&<code title={'SHA-256 '+loaded.hash}> · sha256 {loaded.hash.slice(0,12)}…</code>}</span>}</div>
      {phase&&<p className="import-why" id="import-plan-why">A run is in progress.</p>}
      <input ref={planInput} type="file" accept=".json,application/json" hidden onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file) void choosePlan(file);}}/>
      {problems.length>0&&<div role="alert" className="lg-banner import-rejected"><Glyph name="caution"/><div><b>This plan was rejected. Nothing can be imported from it.</b><ul>{problems.map(problem=><li key={problem}>{problem}</li>)}</ul></div></div>}
      <div className="import-head import-byhand-next"><h2 id="import-files-title">Files</h2><p>Choose the actual files the plan lists, as files, as a folder, or both, as many times as you need. Each one is fingerprinted in this browser with SHA-256 and matched to the plan by its exact bytes and size. A file that matches no plan entry is never uploaded.</p></div>
      <div className="import-actions"><Btn disabled={!!filesWhy} aria-describedby={filesWhy?'import-files-why':undefined} onClick={()=>fileInput.current?.click()}><Files className="lg-icon" aria-hidden="true"/>Add files</Btn><Btn disabled={!!filesWhy} aria-describedby={filesWhy?'import-files-why':undefined} onClick={()=>folderInput.current?.click()}><FolderOpen className="lg-icon" aria-hidden="true"/>Add a folder</Btn>{chosen.length>0&&<Btn quiet disabled={!!phase} onClick={()=>{picking.current=[];setChosen([]);}}>Clear chosen files</Btn>}</div>
      {filesWhy&&<p className="import-why" id="import-files-why">{filesWhy}</p>}
      <input ref={fileInput} type="file" multiple hidden onChange={event=>{const list=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';take(list);}}/>
      <input ref={folderInput} type="file" multiple hidden {...folderOnly} onChange={event=>{const list=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';take(list);}}/>
      {hashing&&<div className="import-progress" role="status"><Progress value={sum(checked)} max={sum(pending)||1} label="Fingerprinting chosen files"/><p className="import-now"><LoaderCircle className="lg-icon review-spin" aria-hidden="true"/><span>Fingerprinting {Math.min(checked.length+1,pending.length)} of {pending.length}{reading?' · '+reading.file.name+' ('+bytes(reading.file.size)+')':''} · {bytes(sum(checked))} of {bytes(sum(pending))} done</span></p></div>}
      {viaHand&&plan&&<>
        <div className="lg-tally import-tally"><div><b>{match.matched.length}</b><span>of {count(plan.files.length,'plan file')} matched by exact bytes</span></div><div className={match.missing.length?undefined:'is-zero'}><b>{match.missing.length}</b><span>not yet provided{stuck?', including '+stuck+' blocked, which '+(stuck===1?'needs':'need')+' no file':''}</span></div><div className={match.extra.length?undefined:'is-zero'}><b>{match.extra.length}</b><span>chosen but absent from the plan; never uploaded</span></div></div>
        <details className="import-fold"><summary>Matched ({match.matched.length})<Glyph name="chevron"/></summary>{match.matched.length?<ul className="import-names" tabIndex={0} aria-label="Matched plan files">{match.matched.map((file,index)=>{const local=match.local.get(copyKey(file.sha256,file.size_bytes));return <li key={index}><strong>{show(file.name)}</strong><span>{bytes(file.size_bytes)}</span><code>{show(file.external_id)}</code>{local&&local.file.name!==file.name&&<span>chosen as {local.where}</span>}</li>;})}</ul>:<p className="import-hint">No chosen file matches the plan yet.</p>}</details>
        <details className="import-fold" open={match.missing.length>0&&match.missing.length<=12}><summary>Not yet provided ({match.missing.length})<Glyph name="chevron"/></summary>{match.missing.length?<ul className="import-names" tabIndex={0} aria-label="Plan files not yet provided">{match.missing.map(({file,problem},index)=><li key={index}><strong>{show(file.name)}</strong><span>{bytes(Number(file.size_bytes)||0)}</span><code>{show(file.external_id)}</code>{problem&&<span className="import-flag"><Ban className="lg-icon" aria-hidden="true"/>Blocked: {problem}</span>}{typeof file.path==='string'&&file.path&&<span className="import-path">Hint, kept on this computer: {file.path}</span>}</li>)}</ul>:<p className="import-hint">Every plan file has a matching chosen file.</p>}</details>
        <details className="import-fold"><summary>Chosen but absent from the plan ({match.extra.length})<Glyph name="chevron"/></summary>{match.extra.length?<ul className="import-names" tabIndex={0} aria-label="Chosen files absent from the plan">{match.extra.map(item=><li key={item.id}><strong>{item.where}</strong><span>{bytes(item.file.size)}</span><span>{item.note||'Its bytes match no plan file'}</span></li>)}</ul>:<p className="import-hint">Nothing chosen falls outside the plan.</p>}</details>
      </>}
    </div>
  </details>

  {(phase==='commit'||commit)&&<section className="lg-card" id="import-commit" aria-labelledby="import-commit-title">
    <div className="import-head"><h2 id="import-commit-title">Import</h2><p>Each item the dry run listed as new, as the Site answered it. If a step fails, run the dry run and then the import again: what is already saved is skipped and the rest is finished.</p></div>
    {phase==='commit'&&meter&&<><div className="import-running" role="status">
      <div className="lg-tally import-meter"><div><b>{bytes(meter.bytesDone)}</b><span>of {bytes(meter.bytesTotal)} stored and checked by the Site</span></div><div><b>{meter.itemsDone} of {meter.itemsTotal}</b><span>items done</span></div><div><b>{remaining||'Measuring…'}</b><span>{basis}</span></div></div>
      <p className="import-now"><LoaderCircle className="lg-icon review-spin" aria-hidden="true"/><span>{meter.flying.length?'Uploading '+meter.flying.map(item=>item.label+' ('+bytes(item.bytes)+(clock-item.since>5000?', '+Math.round((clock-item.since)/1000)+' s so far':'')+')').join(', ')+'. ':''}{activity}.{meter.retries?' '+count(meter.retries,'request')+' had to be sent again.':''} Keep this window open until it finishes; you can use other windows.</span></p>
    </div><StepList rows={commitRows(fresh?.report.results||[],live,true,doing)} title="Import in progress"/></>}
    {commit&&!phase&&<div className="import-result">
      {commit.stopped?<div role={commit.byOwner?'status':'alert'} className={'lg-banner'+(commit.byOwner?' is-info':'')}><Glyph name="caution"/><span>{commit.byOwner?'':'The run stopped before it finished. '}{commit.stopped} {recorded?'Steps already recorded stay recorded. ':''}Run the dry run again to see exactly what is saved now.</span></div>
      :closedStop?<div role="status" className="lg-banner is-info"><LockKeyhole className="lg-icon" aria-hidden="true"/><span>The run stopped because this commercial was closed while it was saving. {recorded?count(recorded,'item')+' recorded before that '+(recorded===1?'stays':'stay')+' saved':'What was saved before that stays saved'}{unattempted?', and '+count(unattempted,'item')+' '+(unattempted===1?'was':'were')+' not attempted':''}.{failed?' '+count(failed,'step')+' failed earlier in the run; each shows its message below.':''} After the commercial is reopened, run the dry run and then the import again. It continues from there and skips what is already saved. This run approved nothing.</span></div>
      :failed?<div role="alert" className="lg-banner"><Glyph name="caution"/><span>The run finished with {count(failed,'failed step')}. Each one shows its message below. Run the dry run and then the import again to finish {failed===1?'it':'them'}.</span></div>
      :<p role="status" className="import-totals">The run finished at {stamp(commit.at)}. <strong>{count(recorded,'item')}</strong> recorded{keptNow?' and '+count(keptNow,'item')+' left exactly as '+(keptNow===1?'it was':'they were'):''}. This run approved nothing.</p>}
      {report?.unconfirmed&&<div role="status" className="lg-banner"><Glyph name="caution"/><span>Every item below is as the Site answered it, but the one read that confirms what was stored could not be made: {report.unconfirmed.replace(/\.$/,'')}. Run the dry run again to see what is saved now.</span></div>}
      {report&&<div className="import-report"><dl><div><dt>Writes</dt><dd>{report.writes}</dd></div>{!closedStop&&<div><dt>Saved revision</dt><dd>{report.revision_before} → {report.revision_after}</dd></div>}<div><dt>Recorded</dt><dd>{recorded}</dd></div><div><dt>Already saved</dt><dd>{outcomes(['unchanged'])}</dd></div><div><dt>Left as they are</dt><dd className={keptNow?'is-kept':''}>{keptNow}</dd></div>{closedStop&&<div><dt>Not attempted</dt><dd>{unattempted}</dd></div>}<div><dt>Failed</dt><dd className={failed?'is-failed':''}>{failed}</dd></div></dl><div className="import-actions"><Btn onClick={()=>download(report,'report')}><Download className="lg-icon" aria-hidden="true"/>Download report (.json)</Btn>{outcomeRows.length>SHORT_LIST&&<Btn quiet aria-pressed={allOutcomes} onClick={()=>setEveryOutcome(!allOutcomes)}><ListFilter className="lg-icon" aria-hidden="true"/>{allOutcomes?(notable.length?'Show only the '+count(notable.length,'item')+' that did not record':'Hide the full list'):'Show every item ('+outcomeRows.length+')'}</Btn>}</div></div>}
      {report&&(closedStop?<p className="import-hint">The saved revision and the totals by type could not be read again once the commercial was closed. A dry run after it reopens shows exactly what is saved.</p>:<Summary summary={report.summary} caption="What is saved now, by type"/>)}
      {!report&&outcomeRows.length>SHORT_LIST&&<div className="import-actions"><Btn quiet aria-pressed={allOutcomes} onClick={()=>setEveryOutcome(!allOutcomes)}><ListFilter className="lg-icon" aria-hidden="true"/>{allOutcomes?(notable.length?'Show only the '+count(notable.length,'item')+' that did not record':'Hide the full list'):'Show every item ('+outcomeRows.length+')'}</Btn></div>}
      {!allOutcomes&&!notable.length&&<p className="import-hint">All {outcomeRows.length} items were recorded or already saved. The full list is one click away.</p>}
      {(allOutcomes||notable.length>0)&&<StepList rows={allOutcomes?outcomeRows:notable} title={allOutcomes?'Import outcomes, in order':'Import outcomes that did not record'}/>}
    </div>}
  </section>}

  {loaded&&<section className="lg-card" aria-labelledby="import-dry-title">
    <div className="import-head"><h2 id="import-dry-title">Dry run</h2><p>What importing would record, set against what is already saved for this commercial. A dry run writes nothing.</p></div>
    {dryError&&!phase&&<div role="alert" className="lg-banner"><Glyph name="caution"/><span><b>The dry run stopped and nothing was written.</b> {dryError}</span></div>}
    {dry&&!fresh&&!phase&&<p className="import-why">The plan or the files changed after the last dry run, so its result is no longer shown. Run it again.</p>}
    {fresh?.spent&&!phase&&<p className="import-why">An import has run since this dry run, so it no longer says what is saved. Run it again.</p>}
    {shown&&plan&&<>
      <div className="lg-tally import-delta" role="status"><div className={newFiles.length?undefined:'is-zero'}><b>{newFiles.length}</b><span>new {newFiles.length===1?'file':'files'}</span></div><div className={newBytes?undefined:'is-zero'}><b>{sizeNumber} <small>{sizeUnit}</small></b><span>to bring in</span></div><div className={newRecords?undefined:'is-zero'}><b>{newRecords}</b><span>new {newRecords===1?'record':'records'}</span></div><div className={blocked?'is-bad':'is-zero'}><b>{blocked}</b><span>blocked</span></div><div className={clashing?'is-bad':'is-zero'}><b>{clashing}</b><span>{clashing===1?'conflict':'conflicts'}</span></div></div>
      <p className="lg-dry-note">Dry run at {minute(shown.at)} · nothing was written</p>
      {tooMany&&<div role="alert" className="lg-banner"><Glyph name="caution"/><span>{tooMany}</span></div>}
      {keptRows.length>0&&<div className="lg-banner import-kept" role="status"><Ban className="lg-icon" aria-hidden="true"/><span><b>{count(keptRows.length,'item')} will be left exactly as {keptRows.length===1?'it is':'they are'}{blocked||clashing?' ('+[blocked?blocked+' blocked':'',clashing?count(clashing,'conflict'):'',keptRows.length-blocked-clashing?(keptRows.length-blocked-clashing)+' skipped':''].filter(Boolean).join(', ')+')':''}.</b> An import sends nothing for these and changes nothing already saved for them. Each one shows its reason in the list below.</span></div>}
      <p className="import-totals">Importing would record <strong>{count(todo,'item')}</strong>. <strong>{saved}</strong> {saved===1?'is':'are'} already saved and <strong>{keptRows.length}</strong> would be left as {keptRows.length===1?'it is':'they are'}.{noted?' '+count(noted,'item')+' '+(noted===1?'carries':'carry')+' a note to read in the list.':''}{viaHand&&<> Plan code <code>{code}</code>.</>}</p>
      <Summary summary={shown.report.summary} caption="Compared with what is saved, by type"/>
    </>}
    <div className={'import-actions'+(shown?' lg-card-foot import-dryfoot':'')}><Btn disabled={!!dryWhy} aria-describedby={dryWhy&&phase!=='dry'?'import-dry-why':undefined} onClick={()=>run(false)}>{phase==='dry'?<LoaderCircle className="lg-icon review-spin" aria-hidden="true"/>:<RotateCcw className="lg-icon" aria-hidden="true"/>}{phase==='dry'?'Running the dry run…':dry||dryError?'Run the dry run again':'Run the dry run'}</Btn>{shown&&!phase&&<Btn quiet onClick={()=>download(shown.report,'dry-run')}><Download className="lg-icon" aria-hidden="true"/>Download dry-run report (.json)</Btn>}{shown&&dryView.length>SHORT_LIST&&<Btn quiet aria-pressed={everyRow} onClick={()=>setListMode(everyRow?'closer':'all')}><ListFilter className="lg-icon" aria-hidden="true"/>{everyRow?(closer.length?'Show only the '+count(closer.length,'item')+' to look at':'Hide the full list'):'Show every item ('+dryView.length+')'}</Btn>}</div>
    {dryWhy&&phase!=='dry'&&<p className="import-why" id="import-dry-why">{dryWhy}</p>}
    {phase==='dry'&&<p className="import-now" role="status"><span>Checked {count(live.length,'item')} · {activity}</span></p>}
    {shown&&plan&&<>
      {!everyRow&&(closer.length?<p className="import-hint">Shown below: the {count(closer.length,'item')} left as {closer.length===1?'it is':'they are'}{noted?' or carrying a note':''}. The other {dryView.length-closer.length} are plain.</p>:<p className="import-hint">All {dryView.length} items are plain: nothing is blocked, nothing conflicts and none carries a note. The full list is one click away.</p>)}
      {(everyRow||closer.length>0)&&<StepList rows={everyRow?dryView:closer} title={everyRow?'Dry run, in the order of an import':'Dry run, the items to look at'}/>}
    </>}
  </section>}

  {plan&&loaded&&<details className="lg-card import-byhand import-holds" open={holdsOpen} onToggle={event=>setHolds({plan:loaded.hash,open:event.currentTarget.open})}>
    <summary><FileJson className="lg-icon" aria-hidden="true"/><span>What this plan holds{needsHim?' · '+[gates.length?count(gates.length,'open human gate'):'',conflicts.length?count(conflicts.length,'unresolved conflict'):''].filter(Boolean).join(', '):''}</span><Glyph name="chevron"/></summary>
    <div className="import-byhand-body">
    <div className="import-head"><p>{viaHand?'Read from the plan file you chose.':'Read from the hand-off folder. Plan code '}{!viaHand&&<code>{code}</code>}{!viaHand&&'.'} Everything below is as the producing session wrote it.</p></div>
    <dl className="import-facts">
      <div><dt>Production observed</dt><dd>{stamp(plan.observed_at)}</dd></div>
      <div><dt>Owner, as written in the plan</dt><dd><Provided value={plan.owner}/></dd></div>
      <div><dt>Session holding the production, as written</dt><dd><Provided value={plan.current_claude_session}/></dd></div>
      {plan.next_action_stated_by_session!==undefined&&<div><dt>Next action stated by that session</dt><dd><Provided value={plan.next_action_stated_by_session}/></dd></div>}
      <div><dt>In this plan</dt><dd>{count(plan.files.length,'file')}, {count(plan.human_receipts.length,'reported decision')}, {count(plan.feedback.length,'feedback note')}, {count(plan.provider_observations.length,'provider observation')}</dd></div>
    </dl>
    {gates.length>0?<div className="import-open"><h3>Open human gates ({gates.length})</h3><p>Each of these still waits for a person. Importing leaves every one of them open.</p><ul>{gates.map((gate,index)=><li key={index}>{gate}</li>)}</ul></div>:<p className="import-hint">Open human gates: none listed in the plan.</p>}
    {conflicts.length>0?<div className="import-open"><h3>Unresolved conflicts ({conflicts.length})</h3><p>Importing settles none of these.</p><ul>{conflicts.map((conflict,index)=><li key={index}>{conflict}</li>)}</ul></div>:<p className="import-hint">Unresolved conflicts: none listed in the plan.</p>}
    {viaHand&&<p className="import-hint">The plan also says where each file sat on the computer that built it. Those paths appear here and under Files as hints for finding the files, and they are never sent to the Site.</p>}
    {manifests.length>0&&<details className="import-fold"><summary>Manifests the plan was built from ({manifests.length})<Glyph name="chevron"/></summary><ul className="import-names" tabIndex={0} aria-label="Manifest paths, hints only">{manifests.map((path,index)=><li key={index}><code>{path}</code></li>)}</ul></details>}
  </div>
  </details>}

  <p className="import-records">Imports go to this commercial&apos;s real workspace and never to the validation workspace. What is imported is a record of what happened elsewhere: nothing here approves anything, and paid generation stays off.</p>
  <p className="lg-rv-links import-foot"><a className="lg-link" href={lineHref}>Back to the production line</a><a className="lg-link" href="/production-line/inbox">All commercials</a></p>
  </div>
  {barOn&&<div className="lg-bottom"><div className="lg-rv-stack">
    {lockNote&&!phase&&<div role="status" className="lg-banner is-info"><LockKeyhole className="lg-icon" aria-hidden="true"/><span>{lockNote}</span></div>}
    {checking?<div className="lg-bar lg-bar--progress lg-glass import-dock" role="group" aria-label="Where this import stands"><p className="lg-bar-status" role="status"><LoaderCircle className="lg-icon review-spin" aria-hidden="true"/>Checking the hand-off&apos;s files</p><p className="lg-bar-line">{bytes(checking.done)} of {bytes(checking.total)}</p><Progress value={checking.done} max={checking.total||1} label="Checking the hand-off's files, in brief"/></div>
    :phase==='dry'?<div className="lg-bar lg-bar--progress lg-glass import-dock" role="group" aria-label="Where this import stands"><p className="lg-bar-status" role="status"><LoaderCircle className="lg-icon review-spin" aria-hidden="true"/>Running the dry run</p><p className="lg-bar-line">Checked {count(live.length,'item')} · it writes nothing</p></div>
    :phase==='commit'?<div className="lg-bar lg-bar--progress lg-glass import-dock" role="group" aria-label="Where this import stands"><p className="lg-bar-status" role="status">{meter?'Importing '+meter.itemsDone+' of '+meter.itemsTotal:'Importing…'}</p>{meter&&<p className="lg-bar-line">{bytes(meter.bytesDone)} of {bytes(meter.bytesTotal)} · {remaining||'measuring how long it will take'}</p>}{meter&&<Progress value={meter.bytesTotal?meter.bytesDone:meter.itemsDone} max={(meter.bytesTotal?meter.bytesTotal:meter.itemsTotal)||1} label="Import progress"/>}<Btn tall disabled={stopping} onClick={stop}>{stopping?'Stopping…':'Stop the run'}</Btn></div>
    :result?<div className="lg-bar lg-bar--progress lg-glass import-dock" role="group" aria-label="Where this import stands"><p className="lg-bar-status">{loaded?.via==='handoff'?'Hand-off '+code:'This run'}: {recorded} recorded, {keptNow} left as {keptNow===1?'it is':'they are'}, {failed} failed</p><p className="lg-bar-line">{notDone?'It is not finished. Run the dry run again to see what is left.':'This run approved nothing.'}</p>{loaded?.via==='handoff'&&next?<Btn tall primary onClick={()=>void choose(next)}>Open the next hand-off</Btn>:<Btn tall onClick={()=>goTo('import-commit')}>See what happened</Btn>}</div>
    :<div className="lg-bar lg-bar--import lg-glass import-dock" role="group" aria-label="Import">
      {/* No ID to type: the bar names the commercial the files go into, and one tap imports them. */}
      <span className="lg-match" id="import-commit-why">{commitWhy||'Into '+name}</span>
      <Btn tall primary disabled={!!commitWhy} onClick={()=>run(true)}>{fresh&&!fresh.spent?'Import '+count(todo,'item'):'Import'}</Btn>
    </div>}
  </div></div>}
  </main>
  </div>;
}
