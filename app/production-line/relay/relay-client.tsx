'use client';
/* Links are plain anchors: full document navigation rechecks sign-in and avoids the deployed Vinext RSC prefetch failure. */
import {relayBytes} from '../../../lib/production-line/upload-client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {createRelay,carryAlone,keepRelay,heartbeat,keptBinding,RELAY,type LockManagerLike,type RelayEvent,type RelayView,type SiteReply,type SiteRequest,type Timer,type WatchView} from './relay-core';
import {relaySupported,pickFolder,droppedFolder,folderAdapter,folderProblem,servesAnother,boundElsewhere,permissionOf,askPermission,rememberFolder,recallFolder,storedFolder,sameFolder,forgetFolder,writeRelayBeat,relayBeatOf,CARRIED_STALE_MS,NEEDS_CHROME,type Bound,type DirHandle} from './relay-folder';
import {measure} from './relay-measure';

// The relay window. It hands the core a folder and a way to reach the Site, runs one turn every few seconds and shows what happened.
// Everything a session wrote reaches this screen as plain text in a text node. Nothing here builds a request: the core builds each one
// and this file only passes it to the browser.
const TICK_MS=5000,ASLEEP_MS=45000,ELSEWHERE_MS=4000,HANDOVER_MS=400;
const site={async send(request:SiteRequest,signal?:AbortSignal):Promise<SiteReply> {
  try {
    // A file's bytes go where the app says, to it or straight to the private Blob store.
    if(request.kind==='bytes') return await relayBytes(request,{fetch:globalThis.fetch.bind(globalThis),signal});
    // Redirects are never followed, so a signed-out request cannot carry a file to another address. The relay ends a request that takes too long, or that is in flight when it is paused.
    const response=await fetch(request.path,{method:request.method,headers:request.headers,body:request.body as BodyInit|null,cache:'no-store',credentials:'same-origin',redirect:'manual',signal});
    if(response.type==='opaqueredirect') return {status:401,json:null};
    let parsed:unknown=null;try {parsed=await response.json();} catch { /* An answer that is not JSON is reported by its status. */ }
    return {status:response.status,json:parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed as Record<string,unknown>:null};
  } catch {return {status:0,json:null};}
}};
// The two timers the core's heartbeat is handed. A timer in a worker keeps its pace when the window is in the background, where a plain interval is slowed.
// A worker that stops beating gives no sign of it, so the plain interval watches it, takes the turn when it falls silent and has a new one armed.
const workerTimer:Timer=(ms,beat)=>{
  let url='';
  try {url=URL.createObjectURL(new Blob(['setInterval(function(){postMessage(0)},'+ms+')'],{type:'text/javascript'}));const worker=new Worker(url);worker.onmessage=beat;worker.onerror=()=>worker.terminate();return()=>{worker.terminate();URL.revokeObjectURL(url);};}
  catch {if(url) URL.revokeObjectURL(url);return null;}
};
const plainTimer:Timer=(ms,beat)=>{const id=setInterval(beat,ms);return()=>clearInterval(id);};
const clock=(ms:number)=>new Date(ms).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',second:'2-digit'});
const day=(iso:string)=>{const at=Date.parse(iso);return Number.isFinite(at)?new Date(at).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'earlier';};
const span=(ms:number)=>{const s=Math.max(0,Math.round(ms/1000));return s<90?s+' s':s<5400?Math.round(s/60)+' min':Math.round(s/3600)+' h';};
const pausedKey=(viewerId:string,projectId:string)=>'tsdpl-relay-paused:'+viewerId+'|'+projectId;
// When the watch on the relay reloaded this window, kept for this tab alone so the window can say so after the reload and does not reload a second time.
const reloadedKey=(viewerId:string,projectId:string)=>'tsdpl-relay-reloaded:'+viewerId+'|'+projectId;
const Icon=({d,flip=false}:{d:string;flip?:boolean})=><svg className={'lg-icon'+(flip?' lg-flip':'')} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}/></svg>;
const FOLDER='M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',BACK='M9 6l6 6-6 6',NOTICE='M12 8v5m0 3.5v.5M4.5 19h15L12 5z';

function Rows({events,origin,empty}:{events:RelayEvent[];origin:string;empty:string}) {
  if(!events.length) return <p className="lg-empty">{empty}</p>;
  return <ul className="relay-rows">{events.map((event,index)=>{
    // A link is shown only when it is this Site's own review address, built by the relay from an id the Site returned.
    const link=event.link&&origin&&event.link.startsWith(origin+'/production-line?')?event.link:null,by=event.kind==='refused_by_app'?'The app said':event.kind==='refused_here'?'The relay said':'';
    return <li key={event.at+':'+index} className="relay-row">
      <div className="relay-row-main"><span className="relay-row-title">{event.title}</span>{event.detail.map((line,i)=><span key={i} className="relay-row-detail">{i===0&&by?by+': ':''}{line}</span>)}</div>
      <div className="relay-row-side"><span className="relay-row-when">{event.step&&<span className="lg-tag is-quiet lg-mono">{event.step}</span>}<span className="lg-num">{clock(event.at)}</span></span>{link&&<a className="lg-link" href={link}>Open to review</a>}</div>
    </li>;
  })}</ul>;
}

// What the screen shows, as plain values. The screen is drawn from these alone, so it can be drawn and checked without a browser.
// view.watch is what the watch on the relay has done: started it again, reloaded this window, or found that neither cured it. told: he closed the line that says this window reloaded itself.
export type ScreenState={projectId:string;title:string;supported:boolean|null;folder:{name:string;bound_at:string}|null;permission:'granted'|'prompt'|'denied'|null;paused:boolean;elsewhere:boolean;view:(RelayView&{watch?:WatchView})|null;slept:{ms:number;until:number}|null;note:string;now:number;origin:string;over:boolean;told?:boolean};
export type ScreenActions={choose():void;allow():void;unbind():void;pause(value:boolean):void;awake():void;hover(over:boolean):void;drop(items:ArrayLike<{kind:string}>):void;told?():void};
// The Claude Code hook's own file reports a word and its last run. This never proves interception or protection of a Codex call.
export function guardLine(guard:RelayView['guard']|undefined,now:number):string {
  if(!guard) return '';
  const ran=guard.last_run_at===null?'':' It last ran '+span(now-guard.last_run_at)+' ago.';
  const report=guard.word==='on'?'Claude Code hook reported on in this folder.'+ran:guard.word==='watch'?'Claude Code hook reported watching in this folder, and refusing nothing.'+ran:guard.word==='idle'?'Claude Code hook quiet.'+ran+' The Claude Code session may be closed.':'No Claude Code hook reported in this folder.';
  return report+' Codex protection is unavailable.';
}
// One line that says whether anything is moving, in the same words wherever it is shown. `rest` is the part a narrow rail leaves out.
export function relayStatus(state:ScreenState):{moving:boolean;text:string;lead:string;rest:string} {
  const problem=state.view?.problem||null,carried=state.view?.carried_at??null,doing=state.view?.doing||null,running=!!state.folder&&state.permission==='granted'&&!state.paused;
  const say=(moving:boolean,lead:string,rest='')=>({moving,text:lead+rest,lead,rest}),none=()=>say(false,'No relay',' · nothing is moving');
  if(state.supported===false) return none();
  if(state.supported===null) return say(false,'Checking this browser');
  if(!state.folder||state.permission!=='granted'||(running&&problem?.kind==='folder')) return say(false,'Waiting for the folder');
  if(!running||state.elsewhere||problem) return none();
  if(carried===null) return say(false,'Relay on this Mac',' · starting');
  // A large file can take minutes to go up, and the line says so while it does. With nothing on its way, a relay asks the Site every few seconds: no answer for over a minute means nothing is moving.
  if(doing) return say(true,'Relay on this Mac',' · placing a file · '+span(state.now-doing.since));
  return state.now-carried>CARRIED_STALE_MS?none():say(true,'Relay on this Mac',' · carried '+span(state.now-carried)+' ago');
}
export function RelayScreen({state,actions}:{state:ScreenState;actions:ScreenActions}) {
  const {projectId,title,supported,folder,permission,paused,elsewhere,view,slept,note,now,origin,over}=state,lineHref='/production-line?project_id='+encodeURIComponent(projectId);
  const status=relayStatus(state),problem=view?.problem||null,gate=view?.gate||null,events=view?.events||[],delivery=view?.delivery||null,watch=view?.watch||null,guard=guardLine(view?.guard,now);
  // Whether the review screen can say this gate is in the folder: it can once the Site has taken the report for this revision.
  const told=!gate?.readable||!delivery?'':delivery.off?'This Site does not take delivery reports yet, so your review screen cannot say that a decision reached this folder. This window asks again every four minutes. Reload this window to ask at once.':delivery.reported_revision!==null&&delivery.reported_revision===gate.line_revision&&delivery.reported_at!==null?'Your review screen was told at '+clock(delivery.reported_at)+' that this revision is in the folder.':'';
  // A shot card waits on him as a file does, so it is listed with what was placed for his review. A take held back under his gate does not, and is listed with the rest.
  const placed=events.filter(e=>e.kind==='placed'||e.kind==='card'),refused=events.filter(e=>e.kind==='refused_by_app'||e.kind==='refused_here'),other=events.filter(e=>!placed.includes(e)&&!refused.includes(e));
  return <div className="line-app line-refined lg relay-page">
    <div className="lg-ambient" aria-hidden="true"/>
    <header className="lg-top"><nav className="lg-rail lg-rail--home lg-glass" aria-label="Relay">
      <div className="lg-rail-id"><a className="lg-switch" href={lineHref} aria-label="Back to the production line"><Icon d={BACK} flip/><span>Relay</span></a></div>
      <div className="lg-rail-side"><span className={'lg-relay'+(status.moving?'':' is-down')} role="status" title={status.text}><span className="lg-relay-t">{status.lead}{status.rest&&<span className="lg-word">{status.rest}</span>}</span></span></div>
    </nav></header>
    <main className="lg-main"><div className="lg-hand">
      <div className="lg-pagehead"><h1 className="lg-h1">{title||projectId}</h1><p className="lg-lede">This window carries one session&rsquo;s files and questions to your review screen and writes your decisions and answers back into its folder. A decision, a hold or a spending cap of yours reaches the session at this window&rsquo;s next check, within a few seconds while it stays open. Your review screen then says when the decision is in the folder and when the session has read it. When you ask that session in chat for a change to a file on the page, this window also carries its request to send that file back, in your words: your review screen shows it as relayed from chat, with Undo. Keep it open on this Mac while that session works. It places files for you to judge and approves nothing.</p><p className="relay-id lg-mono">{projectId}</p><p><a className="lg-link" href="/production-line/relay">Connect all productions with one dedicated folder</a></p></div>

      {supported===false&&<div className="lg-banner" role="alert"><Icon d={NOTICE}/><span><b>This browser cannot run the relay.</b> {NEEDS_CHROME}</span></div>}
      {supported&&elsewhere&&!paused&&<div className="lg-banner is-info" role="status"><Icon d={NOTICE}/><span><b>Another window is the relay for this commercial.</b> This one carries nothing. It takes over by itself when that window closes or is paused.</span></div>}
      {supported&&problem&&problem.kind!=='folder'&&!paused&&<div className="lg-banner" role="alert"><Icon d={NOTICE}/><span><b>{problem.kind==='signed_out'?'Signed out.':problem.kind==='closed'?'Closed.':'The Site is not answering as expected.'}</b> {problem.text}</span>{problem.kind==='signed_out'&&<a className="lg-btn lg-btn--sm" href={'/production-line/relay?project_id='+encodeURIComponent(projectId)}><span className="lg-btn-t"><span>Reload and sign in</span></span></a>}</div>}
      {supported&&!paused&&!elsewhere&&view&&view.front>0&&<div className="lg-banner is-info" role="status"><Icon d={NOTICE}/><span><b>{view.front===1?'One file is waiting for this window to be in front.':view.front+' files are waiting for this window to be in front.'}</b> The length of that kind of file can be read only while this window is showing. Keep it in front for a few seconds and {view.front===1?'the file goes':'they go'} up by {view.front===1?'itself':'themselves'}.</span></div>}
      {supported&&slept&&<div className="lg-banner is-info" role="status"><Icon d={NOTICE}/><span><b>This window was asleep for {span(slept.ms)}, until {clock(slept.until)}.</b> Nothing was carried in that time and the gate file went stale, so the session was held. A window of its own that stays on screen sleeps least.</span><button className="lg-btn lg-btn--sm" onClick={actions.awake}><span className="lg-btn-t"><span>Got it</span></span></button></div>}
      {supported&&watch?.reloading&&<div className="lg-banner" role="alert"><Icon d={NOTICE}/><span><b>The relay stopped {RELAY.restart_limit} times in a row, so this window is reloading itself.</b> Nothing you did is lost. The relay asks the Site what was saved before it sends anything again.</span></div>}
      {supported&&watch&&!watch.reloading&&watch.stuck&&!paused&&<div className="lg-banner" role="alert"><Icon d={NOTICE}/><span><b>The relay keeps stopping.</b> {watch.reloaded_at!==null?'This window reloaded itself at '+clock(watch.reloaded_at)+' and that did not cure it. ':''}Reload it by hand, and check that it may still use the folder. The session is held while nothing is carried.</span><a className="lg-btn lg-btn--sm" href={'/production-line/relay?project_id='+encodeURIComponent(projectId)}><span className="lg-btn-t"><span>Reload this window</span></span></a></div>}
      {supported&&watch&&!watch.reloading&&!watch.stuck&&watch.reloaded_at!==null&&!state.told&&<div className="lg-banner is-info" role="status"><Icon d={NOTICE}/><span><b>This window reloaded itself at {clock(watch.reloaded_at)}.</b> The relay had stopped {RELAY.restart_limit} times in a row, and starting it again from inside the window had not cured it. Nothing was sent twice.</span>{actions.told&&<button className="lg-btn lg-btn--sm" onClick={actions.told}><span className="lg-btn-t"><span>Got it</span></span></button>}</div>}
      {supported&&watch&&!watch.reloading&&!watch.stuck&&watch.restarts>0&&watch.restarted_at!==null&&!paused&&<div className="lg-banner is-info" role="status"><Icon d={NOTICE}/><span><b>The relay had stopped and was started again at {clock(watch.restarted_at)}.</b> {watch.why} Nothing is sent a second time.</span></div>}

      {supported&&<>
        <section className={'lg-card lg-folder relay-folder'+(over?' is-over':'')} aria-label="Session folder" onDragOver={event=>{event.preventDefault();actions.hover(true);}} onDragLeave={()=>actions.hover(false)} onDrop={event=>{event.preventDefault();actions.hover(false);actions.drop(event.dataTransfer.items as unknown as ArrayLike<{kind:string}>);}}>
          <Icon d={FOLDER}/>
          {folder?<><p className="lg-folder-p">{folder.name}</p><p className="lg-folder-s">{permission==='granted'?'Bound '+day(folder.bound_at)+' · this window may read and write it':'Bound '+day(folder.bound_at)+' · the browser needs your yes again'}</p>
            {permission==='granted'?<button className="lg-btn lg-btn--sm" onClick={actions.choose}><span className="lg-btn-t"><span>Change</span></span></button>:<button className="lg-btn lg-btn--sm lg-btn--primary" onClick={actions.allow}><span className="lg-btn-t"><span>Allow this folder again</span></span></button>}</>
          :<><p className="lg-folder-p relay-words">No folder yet</p><p className="lg-folder-s">Choose the folder named tsdpl inside the session&rsquo;s production folder, or drop it here.</p><button className="lg-btn lg-btn--sm lg-btn--primary" onClick={actions.choose}><span className="lg-btn-t"><span>Choose the tsdpl folder</span></span></button></>}
        </section>
        {note&&<p className="relay-note" role="alert">{note}</p>}
        {folder&&permission==='denied'&&<p className="relay-note" role="alert">The browser is blocking this folder for this Site. Choose the folder again to grant it.</p>}

        {folder&&<section className="lg-card" aria-label="Gate file"><p className="lg-card-k">Gate file</p>
          {gate?gate.readable?<><p className="relay-fact">Written {clock(gate.written_at)} <span className="relay-dim">· {span(now-gate.written_at)} ago</span></p><p className="relay-dim lg-num">Revision {gate.line_revision} · stage {gate.stage} · read from the Site at {clock(gate.read_at)}</p>
              {told&&<p className="relay-dim">{told}</p>}{guard&&<p className="relay-dim relay-guard">{guard}</p>}</>
            :<><p className="relay-fact">A file that opens nothing was written at {clock(gate.written_at)}</p><p className="relay-dim">The Site&rsquo;s gate for this commercial could not be read, so every step is held until it can.</p></>
            :<p className="lg-empty">No gate file has been written from this window yet.</p>}
          {gate&&gate.waiting_on_owner>0&&<div className="lg-card-foot"><a className="lg-link" href={lineHref}>{gate.waiting_on_owner} waiting on you · open the production line</a></div>}
        </section>}
        {folder&&<section className="lg-card" aria-label="Placed for your review"><p className="lg-card-k">Placed for your review{view&&view.waiting>0?' · '+view.waiting+' more on the way':''}</p><Rows events={placed} origin={origin} empty="Nothing has been placed from this window yet."/></section>}
        {refused.length>0&&<section className="lg-card" aria-label="Refused"><p className="lg-card-k">Refused</p><Rows events={refused} origin={origin} empty=""/></section>}
        {other.length>0&&<section className="lg-card" aria-label="Also from this folder"><p className="lg-card-k">Also from this folder</p><Rows events={other} origin={origin} empty=""/></section>}
        {folder&&<p className="relay-foot"><button className="lg-link" onClick={actions.unbind}>Forget this folder</button><span className="relay-dim">The session never signs in to the Site, and this window holds no sign-in for it.</span></p>}
      </>}
    </div>
    {supported&&folder&&permission==='granted'&&<div className="lg-bottom"><div className="lg-bar lg-glass relay-bar" role="group" aria-label="Relay">
      <p className="lg-bar-status" role="status">{paused?'Paused':status.lead}</p>
      <p className="lg-bar-line">{paused?'Nothing moves until you resume. The session is held.':elsewhere?'another window is carrying this commercial':status.rest.replace(/^ · /,'')}</p>
      {paused?<button className="lg-btn lg-btn--primary" onClick={()=>actions.pause(false)}><span className="lg-btn-t"><span>Resume</span></span></button>:<button className="lg-btn" onClick={()=>actions.pause(true)}><span className="lg-btn-t"><span>Pause</span><span className="lg-btn-2">holds the session</span></span></button>}
    </div></div>}
    </main>
  </div>;
}

export default function RelayClient({projectId,viewerId,title}:{projectId:string;viewerId:string;title:string}) {
  const [supported,setSupported]=useState<boolean|null>(null),[bound,setBound]=useState<Bound|null>(null),[permission,setPermission]=useState<'granted'|'prompt'|'denied'|null>(null),[paused,setPaused]=useState(false);
  const [holding,setHolding]=useState<'no'|'mine'|'elsewhere'>('no'),[view,setView]=useState<(RelayView&{watch?:WatchView})|null>(null),[slept,setSlept]=useState<{ms:number;until:number}|null>(null),[note,setNote]=useState(''),[now,setNow]=useState(0),[origin,setOrigin]=useState(''),[over,setOver]=useState(false),[told,setTold]=useState(false);
  // pausing: whether the owner pressed Pause, known at the moment the relay stops, so the file it leaves can say which of the two it was.
  // reloaded: when the watch on the relay last reloaded this window, read back from this tab's own storage before any relay starts.
  const binding=useRef(false),pausing=useRef(false),reloaded=useRef<number|null>(null);
  // What this browser remembers for this viewer and commercial: the folder, and whether the owner paused the relay.
  useEffect(()=>{
    let live=true;
    queueMicrotask(async()=>{
      const can=relaySupported();if(!live) return;
      setSupported(can);setOrigin(window.location.origin);setNow(Date.now());
      try {setPaused(window.localStorage.getItem(pausedKey(viewerId,projectId))==='1');} catch { /* Private browsing: the relay starts running. */ }
      try {const at=Number(window.sessionStorage.getItem(reloadedKey(viewerId,projectId)));reloaded.current=Number.isFinite(at)&&at>0?at:null;} catch { /* Nothing is remembered of a reload. */ }
      if(!can) return;
      const found=await recallFolder(viewerId,projectId);if(!live||!found) return;
      const allowed=await permissionOf(found.handle);if(!live) return;
      setBound(found);setPermission(allowed);
    });
    const tick=setInterval(()=>setNow(Date.now()),1000);
    return()=>{live=false;clearInterval(tick);};
  },[viewerId,projectId]);

  // The relay itself. It runs only while this window holds the one lock for the commercial, so two windows can never both carry.
  useEffect(()=>{
    if(!bound||permission!=='granted'||paused) return;
    let stopped=false,carried=false,first=true,last=0,saved=JSON.stringify([bound.readings,bound.seen||[],bound.carried||null,bound.asks||null]);
    const held:{release:(()=>void)|null;beats:{stop():void;rearm():void}|null}={release:null,beats:null},letGo=()=>{held.beats?.stop();held.beats=null;held.release?.();held.release=null;};
    // The folder this window loaded when it opened may no longer be the one he chose: he may have changed it, or forgotten it, in another window of this
    // commercial. The remembered folder is the one truth, so it is read before every turn and before anything is saved. Where another is remembered now, this
    // window takes that one and runs nothing on the old one; where none is, it stops, as Forget this folder does here.
    const moved=async():Promise<boolean>=>{
      const kept=await keptBinding(bound,()=>storedFolder(viewerId,projectId),sameFolder);if(stopped||kept.kind==='mine') return stopped;
      if(kept.kind==='moved') {const allowed=await permissionOf(kept.bound.handle);if(stopped) return true;setNote('');setView(null);setSlept(null);setBound(kept.bound);setPermission(allowed);}
      else {setBound(null);setPermission(null);setView(null);}
      return true;
    };
    // The screen and the note for the review page in this browser, which reads it to say whether the relay here is carrying. They are refreshed on every beat,
    // in the middle of a turn as well, so a long upload reads as an upload.
    const show=()=>{const seen=keeper.view();setView(seen);writeRelayBeat(viewerId,projectId,relayBeatOf(seen,Date.now()));};
    // The watch on the relay. It runs the turns, and when one stops for good it starts a new relay on the same folder from what the old one remembered.
    const keeper=keepRelay({
      start:remembered=>createRelay({project_id:projectId,folder:folderAdapter(bound.handle),site,origin:window.location.origin,duration:measure,remembered}),remembered:{readings:bound.readings,seen:bound.seen||[],carried:bound.carried,asks:bound.asks},
      // Three restarts in a row cured nothing: the window reloads itself once, and remembers in this tab that it did.
      reloaded_at:reloaded.current,reload:()=>{try {window.sessionStorage.setItem(reloadedKey(viewerId,projectId),String(Date.now()));} catch { /* It reloads all the same. */ }window.location.reload();},
      healed:()=>{reloaded.current=null;try {window.sessionStorage.removeItem(reloadedKey(viewerId,projectId));} catch { /* Nothing was remembered. */ }},
      rearm:()=>held.beats?.rearm(),
      after:async report=>{
        if(stopped) return;
        show();
        // What was carried is remembered with the folder, so a window that opens again sends no reading, no acknowledgement, no carried report and no question a second time.
        const kept=keeper.remembered(),readings=kept.readings,dealt=kept.seen||[],next=JSON.stringify([readings,dealt,kept.carried||null,kept.asks||null]);
        if(next!==saved&&!await moved()) {saved=next;void rememberFolder(viewerId,projectId,{...bound,readings,seen:dealt,carried:kept.carried,asks:kept.asks}).catch(()=>undefined);}
        if(report.problem?.kind==='folder') void permissionOf(bound.handle).then(allowed=>{if(allowed!=='granted'&&!stopped) setPermission('prompt');});
      },
    });
    // One beat of either timer. Only a window that holds the lock for the commercial takes a turn.
    let checking=false;
    const beat=()=>{
      if(stopped||!held.release) return;
      if(checking)return;checking=true;
      void (async()=>{try {if(await moved())return;
      if(stopped||!held.release) return;
      // A long gap between beats means the window or the Mac slept. The gate file went stale in that time, and the screen says so.
      const at=Date.now();if(last&&at-last>ASLEEP_MS) setSlept({ms:at-last,until:at});
      last=at;carried=true;keeper.tick();show();
      }finally{checking=false;}})();
    };
    // A file that waited for this window to be in front is tried as soon as it is, and a turn is taken at once when the window is shown again or the network returns.
    const wake=()=>{if(stopped||!held.release||document.visibilityState!=='visible') return;void moved().then(changed=>{if(!changed&&!stopped&&held.release){carried=true;keeper.nudge();show();}});},back=()=>{if(stopped||!held.release) return;void moved().then(changed=>{if(!changed&&!stopped&&held.release){carried=true;keeper.tick(true);show();}});};
    document.addEventListener('visibilitychange',wake);window.addEventListener('pageshow',wake);window.addEventListener('online',back);
    (async()=>{
      // A folder that last served another commercial is not this relay's to write into. It is let go, with the reason on the screen, before the lock is asked for or anything is read, sent or written.
      const wrong=await servesAnother(bound.handle,projectId).catch(()=>null);if(stopped) return;
      if(wrong) {setNote(wrong);await forgetFolder(viewerId,projectId).catch(()=>undefined);if(!stopped) {setBound(null);setPermission(null);setView(null);}return;}
      while(!stopped) {
        const mine=await carryAlone(navigator.locks as unknown as LockManagerLike,projectId,()=>new Promise<void>(resolve=>{held.release=resolve;setHolding('mine');held.beats=heartbeat({ms:TICK_MS,turn:beat,fast:workerTimer,plain:plainTimer});beat();})).catch(()=>false);
        letGo();
        if(stopped) break;
        // A relay of this same window that was just stopped lets go a moment later, once its hold is written. Only after that is the lock someone else's.
        if(!mine&&first) {first=false;await new Promise(resolve=>setTimeout(resolve,HANDOVER_MS));continue;}
        if(!mine) {setHolding('elsewhere');await new Promise(resolve=>setTimeout(resolve,ELSEWHERE_MS));}
      }
    })();
    // Paused, or the folder let go. A relay that ran a turn replaces the gate file with one that opens nothing before it gives up the lock,
    // so the session is held from this moment and the next relay starts from a file it knows is locked. The file says which of the two it was.
    return()=>{
      stopped=true;document.removeEventListener('visibilitychange',wake);window.removeEventListener('pageshow',wake);window.removeEventListener('online',back);held.beats?.stop();held.beats=null;
      writeRelayBeat(viewerId,projectId,{at:Date.now(),carried_at:null,moving:false});
      void (carried?keeper.hold(pausing.current?'paused':'let_go'):Promise.resolve()).catch(()=>undefined).then(letGo);
    };
  },[bound,permission,paused,projectId,viewerId]);

  const take=useCallback(async(handle:DirHandle|null,picked:boolean)=>{
    if(!handle||binding.current) return;binding.current=true;
    try {
      const problem=folderProblem(handle);if(problem) {setNote(problem);return;}
      const allowed=picked?await askPermission(handle):await permissionOf(handle);
      if(picked&&allowed!=='granted') {setNote('This window was not allowed to read and write that folder. Choose it again and allow both.');return;}
      const wrong=allowed==='granted'?await servesAnother(handle,projectId):null;
      if(wrong) {setNote(wrong);return;}
      const other=await boundElsewhere(viewerId,projectId,handle);
      if(other) {setNote('That folder is already bound to '+other.slice(0,120)+' in this browser. One folder serves one commercial.');return;}
      const next:Bound={handle,bound_at:new Date().toISOString(),readings:{},seen:[]};
      await rememberFolder(viewerId,projectId,next).catch(()=>undefined);
      setNote('');setView(null);setSlept(null);setBound(next);setPermission(allowed);
    } catch {setNote('The folder could not be opened. Choose it again.');} finally {binding.current=false;}
  },[viewerId,projectId]);
  const actions:ScreenActions={
    choose:()=>{void (async()=>{try {await take(await pickFolder(),true);} catch {setNote('The folder picker could not be opened. Reload this window and try again.');}})();},
    allow:()=>{if(bound) void askPermission(bound.handle).then(setPermission);},
    unbind:()=>{void forgetFolder(viewerId,projectId).catch(()=>undefined).then(()=>{setBound(null);setPermission(null);setView(null);setNote('');});},
    pause:value=>{pausing.current=value;setPaused(value);if(value) setHolding('no');try {if(value) window.localStorage.setItem(pausedKey(viewerId,projectId),'1');else window.localStorage.removeItem(pausedKey(viewerId,projectId));} catch { /* The choice lasts until this window closes. */ }},
    awake:()=>setSlept(null),told:()=>setTold(true),hover:setOver,
    drop:items=>{void droppedFolder(items).then(handle=>take(handle,false)).catch(()=>setNote('The folder could not be opened. Choose it again.'));},
  };
  const running=!!bound&&permission==='granted'&&!paused;
  return <RelayScreen state={{projectId,title,supported,folder:bound?{name:bound.handle.name,bound_at:bound.bound_at}:null,permission,paused,elsewhere:running&&holding==='elsewhere',view:running?view:view&&{...view,problem:null},slept,note,now,origin,over,told}} actions={actions}/>;
}
