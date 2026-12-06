'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import type {LineData} from '../../server/production-line/store';
import type {Version} from '../../lib/production-line/model';
import {PREVIEW_LIMITS,previewDuration,previewFrame,previewManifests,privatePreviewUrl,readPreviewBytes,resolveScenePreview,type ResolvedScenePreview} from '../../lib/production-line/scene-preview';
import {PreviewClock} from './scene-preview-clock';
import './scene-preview.css';

type Runtime={clock:PreviewClock;start:()=>void;engine:Awaited<ReturnType<typeof import('./scene-preview-engine')['createScenePreview']>>;resolved:ResolvedScenePreview};
export default function ScenePreview({data,version,children,onActive}:{data:LineData;version:Version;children:ReactNode;onActive:()=>void}){
 const manifests=previewManifests(data.line,version),[selected,setSelected]=useState(''),[open,setOpen]=useState(false);
 const manifest=manifests.find(s=>s.id===selected)||manifests[0];
 const [state,setState]=useState<'loading'|'ready'|'error'>('loading'),[error,setError]=useState(''),[notice,setNotice]=useState(''),[time,setTime]=useState(0),[playing,setPlaying]=useState(false),[starting,setStarting]=useState(false),[inspect,setInspect]=useState(false),[resolved,setResolved]=useState<ResolvedScenePreview|null>(null);
 const host=useRef<HTMLDivElement>(null),runtime=useRef<Runtime|null>(null),latest=useRef(data),invalidate=useRef<(message:string)=>void>(()=>{});
 const pauseAndPresent=()=>{const run=runtime.current;if(!run)return;run.clock.pause();run.engine.setTime(run.clock.time);setTime(run.clock.time);setPlaying(false);};
 useEffect(()=>{
  latest.current=data;
  const run=runtime.current;if(!run)return;
  try{resolveScenePreview(run.resolved.manifest,data.line,version,data.mode,new Set(data.source_assets.filter(s=>s.available).map(s=>s.id)),new Set(data.assets.filter(s=>s.available).map(s=>s.id)));}
  catch(e){invalidate.current(e instanceof Error?e.message:'Preview binding changed.');}
 },[data,version]);
 useEffect(()=>{
  if(!open||!manifest||!host.current)return;
  const abort=new AbortController(),signal=abort.signal;let cancelled=false,frame=0,audio:HTMLAudioElement|null=null,audioUrl='',engine:Runtime['engine']|null=null,lastFrame=-1,lastUi=0;
  const teardown=()=>{cancelAnimationFrame(frame);runtime.current?.clock.pause();runtime.current=null;audio?.pause();if(audio){audio.onerror=null;audio.removeAttribute('src');audio.load();}if(audioUrl){URL.revokeObjectURL(audioUrl);audioUrl='';}engine?.dispose();};
  const fail=(message:string)=>{if(cancelled||signal.aborted)return;teardown();abort.abort();setError(message);setState('error');setPlaying(false);};
  invalidate.current=fail;
  const timeout=window.setTimeout(()=>fail('Preview loading timed out. The saved review file is available below.'),45000);
  setState('loading');setError('');setNotice('');setResolved(null);setTime(0);setPlaying(false);setInspect(false);
  const load=async()=>{
   if(!data.source_assets.some(s=>s.id===manifest.id&&s.available))throw new Error('The preview manifest has not reached private storage.');
   const bytes=await readPreviewBytes(privatePreviewUrl(data.line.project_id,data.mode,'source_id',manifest.id),{size:manifest.size,sha256:manifest.hash},PREVIEW_LIMITS.manifest,signal);
   const snapshot=latest.current;
   const next=resolveScenePreview(JSON.parse(new TextDecoder().decode(bytes)),snapshot.line,version,snapshot.mode,new Set(snapshot.source_assets.filter(s=>s.available).map(s=>s.id)),new Set(snapshot.assets.filter(s=>s.available).map(s=>s.id)));
   const model=await readPreviewBytes(next.model.url,next.manifest.model,PREVIEW_LIMITS.model,signal);
   const {createScenePreview}=await import('./scene-preview-engine');
   if(signal.aborted)return;
   engine=await createScenePreview(host.current!,model,next.manifest,signal,()=>fail('The graphics context was lost. Return to the saved review file.'));
   if(next.narration&&next.manifest.narration){
    const n=next.manifest.narration,audioBytes=await readPreviewBytes(next.narration.url,n,PREVIEW_LIMITS.audio,signal);
    audio=new Audio();audio.preload='auto';audioUrl=URL.createObjectURL(new Blob([audioBytes],{type:next.narration.version.mime}));audio.src=audioUrl;
    await new Promise<void>((resolve,reject)=>{
     const clean=()=>{audio!.removeEventListener('loadedmetadata',ready);audio!.removeEventListener('error',bad);signal.removeEventListener('abort',stopped);};
     const ready=()=>{clean();resolve();},bad=()=>{clean();reject(new Error('Narration could not be decoded.'));},stopped=()=>{clean();reject(new DOMException('Closed','AbortError'));};
     audio!.addEventListener('loadedmetadata',ready,{once:true});audio!.addEventListener('error',bad,{once:true});signal.addEventListener('abort',stopped,{once:true});audio!.load();
    });
    if(!Number.isFinite(audio.duration)||Math.abs(audio.duration-n.duration_seconds)>.05)throw new Error('Decoded narration timing differs from the approved file.');
    audio.onerror=()=>fail('Narration playback failed. Return to the saved review file.');
   }
   if(signal.aborted)return;
   const current=latest.current;resolveScenePreview(next.manifest,current.line,version,current.mode,new Set(current.source_assets.filter(s=>s.available).map(s=>s.id)),new Set(current.assets.filter(s=>s.available).map(s=>s.id)));
   const clock=new PreviewClock(previewDuration(next.manifest),audio,next.manifest.narration?.offset_seconds||0,undefined,()=>{setPlaying(false);setNotice('Sound needs your tap to start. Tap Play to resume.');});
   setResolved(next);setState('ready');clearTimeout(timeout);
   const tick=(now:number)=>{
    if(signal.aborted)return;
    if(clock.playing){const t=clock.tick(),f=previewFrame(next.manifest,t);if(f!==lastFrame){engine!.setTime(t);lastFrame=f;}if(now-lastUi>80||!clock.playing){setTime(t);setPlaying(clock.playing);lastUi=now;}}
    if(clock.playing)frame=requestAnimationFrame(tick);
   };
   runtime.current={clock,engine,resolved:next,start:()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(tick);}};
  };
  void load().catch(e=>{if(!signal.aborted)fail(e instanceof Error?e.message:'Preview could not be loaded.');});
  const background=(event:Event)=>{if(document.hidden||event.type==='pagehide'){if(runtime.current){pauseAndPresent();setNotice('Paused while this page was in the background. Tap Play to resume.');}}};
  document.addEventListener('visibilitychange',background);window.addEventListener('pagehide',background);
  return()=>{cancelled=true;clearTimeout(timeout);abort.abort();teardown();document.removeEventListener('visibilitychange',background);window.removeEventListener('pagehide',background);};
  // Snapshot refreshes with the same identities must not restart a playing scene. Approval/availability changes do.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[open,manifest?.id,manifest?.hash,version.id,version.hash]);
 if(!manifest)return children;
 const close=()=>{runtime.current?.clock.pause();setOpen(false);setPlaying(false);setStarting(false);};
 const play=async()=>{const run=runtime.current;if(!run)return;if(run.clock.playing){pauseAndPresent();return;}setStarting(true);setNotice('');try{await run.clock.play();if(runtime.current===run){setPlaying(run.clock.playing);run.start();}}catch{if(runtime.current===run)setNotice('Sound needs your tap to start. Tap Play again, or return to the saved review file.');}finally{setStarting(false);}};
 const scrub=(value:number)=>{const run=runtime.current;if(!run)return;run.clock.seek(value);run.engine.setTime(run.clock.time);setTime(run.clock.time);setPlaying(false);};
 return <div className="scene-preview-wrap">
  <section className="scene-preview" aria-label="Interactive scene preview" onTouchStart={e=>e.stopPropagation()} onTouchEnd={e=>e.stopPropagation()}>
   <div className="scene-preview-heading"><div><strong>3D preview</strong><p>Blender remains the master. Review the saved export for approval.</p></div>{open?<button type="button" onClick={close}>Return to review file</button>:<button type="button" onClick={()=>{onActive();setSelected(manifest.id);setOpen(true);}}>Open interactive preview</button>}</div>
   {open&&<>
    {manifests.length>1&&<label className="scene-preview-version">Preview export<select value={manifest.id} onChange={e=>{onActive();setSelected(e.target.value);}}>{manifests.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
    <div className="scene-preview-canvas" ref={host} style={{aspectRatio:resolved?.manifest.camera.aspect_ratio||16/9}} hidden={state==='error'}/>
    {state==='loading'&&<p role="status">Loading private scene and narration… <button type="button" onClick={close}>Cancel</button></p>}
    {state==='error'&&<p role="alert">{error} <button type="button" onClick={close}>Use saved review file</button></p>}
    {state==='ready'&&resolved&&<>
     <div className="scene-preview-controls"><button type="button" disabled={starting} onClick={()=>void play()}>{starting?'Starting…':playing?'Pause':'Play'}</button><output aria-live="off">{time.toFixed(2)} / {previewDuration(resolved.manifest).toFixed(2)} s · Frame {previewFrame(resolved.manifest,time)}</output><button type="button" onClick={()=>{runtime.current?.engine.inspect(false);setInspect(false);}}>Reset to shot camera</button><button type="button" aria-pressed={inspect} onClick={()=>{runtime.current?.engine.inspect(!inspect);setInspect(!inspect);}}>{inspect?'Inspection view':'Inspect alternate view'}</button></div>
     <label className="scene-preview-scrub">Scene position<input aria-label="Scene position" type="range" min={0} max={previewDuration(resolved.manifest)} step={resolved.manifest.timing.fps_den/resolved.manifest.timing.fps_num} value={time} onPointerDown={pauseAndPresent} onChange={e=>scrub(Number(e.target.value))}/></label>
     <p className="scene-preview-view">{inspect?'Inspection view · changes here do not alter the shot camera or creative approval.':'Shot camera · '+resolved.manifest.camera.name} · {resolved.manifest.timing.fps_num}/{resolved.manifest.timing.fps_den} fps</p>
     <p>{resolved.narration?'Approved narration v'+resolved.narration.version.number+' · offset '+resolved.manifest.narration!.offset_seconds+' s':'Silent preview · no narration bound'}</p>
     {notice&&<p role="status">{notice}</p>}
     <details><summary>Preview lineage and limitations</summary><p>Scene v{version.number} · preview {resolved.manifest.revision}</p><p>Master: {resolved.master.name}</p><p>{resolved.manifest.limitations}</p><p>Preview display: ACES tone mapping · exposure {resolved.manifest.display.exposure}. Blender final lighting remains authoritative.</p><p className="scene-preview-hash">Master SHA-256 {resolved.manifest.master.sha256}<br/>Preview SHA-256 {resolved.manifest.model.sha256}</p></details>
    </>}
   </>}
  </section>
  {(!open||state==='error')&&children}
 </div>;
}
