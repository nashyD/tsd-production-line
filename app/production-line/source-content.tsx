'use client';
import {useEffect,useRef,useState,type Ref} from 'react';
import {FileText,LoaderCircle,RotateCcw,AlertCircle} from 'lucide-react';
import type {SourceEvidence} from '../../lib/production-line/evidence';
import StillViewer,{FullScreenButton} from './still-viewer';

export default function SourceContent({source,url,mediaRef,onReady}:{source:SourceEvidence;url:string;mediaRef?:Ref<HTMLMediaElement>;onReady?:(ready:boolean)=>void}){
 const [text,setText]=useState(''),[error,setError]=useState(''),[ready,setReady]=useState(false),[attempt,setAttempt]=useState(0),[full,setFull]=useState<string|null>(null);
 const plain=source.mime==='text/plain'||source.mime==='text/markdown',media=/^(video|audio|image)\//.test(source.mime),retryUrl=url+(url.includes('?')?'&':'?')+'preview_retry='+attempt;
 function loaded(){setReady(true);onReady?.(true);}
 // A file that finished loading before this page took over the server's markup has already fired its event, so what the element holds is read once here.
 const box=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{const el=box.current?.querySelector<HTMLMediaElement|HTMLImageElement>('video,audio,img');if(!el)return;
  if(el instanceof HTMLImageElement?el.complete&&el.naturalWidth>0:el.readyState>=2){setReady(true);onReady?.(true);}
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[retryUrl]);
 function failed(){setError('This file could not load. Your saved source is unchanged.');onReady?.(false);}
 useEffect(()=>{
  if(!plain||source.size>256000)return;
  const abort=new AbortController();void(async()=>{try{const r=await fetch(retryUrl,{signal:abort.signal,cache:'no-store'});if(!r.ok)throw new Error('Source text is unavailable. Retry the original file.');const bytes=await r.arrayBuffer();if(bytes.byteLength!==source.size)throw new Error('Source text size changed. Restore its original bytes.');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(hash!==source.hash)throw new Error('Source text identity changed. Restore the original bytes.');setText(new TextDecoder().decode(bytes));setReady(true);}catch(e){if(!abort.signal.aborted)setError((e as Error).message);}})();return()=>abort.abort();
 },[source.hash,source.size,retryUrl,plain]);
 const status=error?<div className="review-media-status is-error" role="alert"><AlertCircle size={24}/><strong>Preview unavailable</strong><p>{error}</p><button onClick={()=>{setError('');setReady(false);onReady?.(false);setAttempt(n=>n+1)}}><RotateCcw size={14}/>Retry this file</button></div>:!ready?<div className="review-media-status" role="status"><LoaderCircle className="review-spin" size={22}/><span>{plain?'Verifying the original text…':'Loading your file…'}</span></div>:null;
 if(media)return <div ref={box} className={'review-asset-content '+(source.mime.startsWith('audio/')?'is-audio':'')}>
 {source.mime.startsWith('video/')?<video key={retryUrl} ref={mediaRef as Ref<HTMLVideoElement>} src={retryUrl} controls playsInline preload="metadata" onLoadedData={loaded} onError={failed}/>:source.mime.startsWith('audio/')?<audio key={retryUrl} ref={mediaRef as Ref<HTMLAudioElement>} src={retryUrl} controls preload="metadata" onLoadedData={loaded} onError={failed}/>:
 // Private source bytes must stay on the authenticated Site route.
 // eslint-disable-next-line @next/next/no-img-element
 <img key={retryUrl} src={retryUrl} alt={source.name} onLoad={loaded} onError={failed}/>}{source.mime.startsWith('image/')&&ready&&!error&&<FullScreenButton onOpen={()=>setFull(retryUrl)}/>}{status}{full&&full===retryUrl&&<StillViewer src={full} name={source.name} detail={'Source file'} onClose={()=>setFull(null)}/>}</div>;
 if(plain&&source.size<=256000)return <div className="line-script">{ready?<><div className="review-script-label"><FileText size={14}/> {source.kind==='script_document'?'Original script':'Original document'}</div><pre>{text}</pre></>:status}</div>;
 return <div className="line-empty"><FileText size={28}/><h2>Original document</h2><p>Open a private copy to inspect this source.</p><a href={url} download={source.name}>Download exact source</a></div>;
}
