'use client';
// A still looked at on its own: the exact stored image, fit to the whole screen, with pinch, scroll and double-tap zoom and a drag to move around in it.
// It reads the same private address the review page shows and changes nothing: his pins are drawn where he put them and can be hidden, and every draft,
// pin and note on the page stays as it was. Where the browser allows it (Chrome and Edge on a computer, Chrome on Android) it fills the screen itself;
// elsewhere (an iPhone) it covers the page. Esc, Close or the browser's own way out of full screen all return to the review exactly where it was.
import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
import {createPortal} from 'react-dom';
import {Maximize2,Minus,Plus,X,MapPin} from 'lucide-react';
import './still-viewer.css';

export type ViewerPin={n:number;x:number;y:number;text:string;kind:'set'|'new'|'old'};
type View={s:number;x:number;y:number};
type Gesture={kind:'pan';from:{x:number;y:number};at:View;moved:boolean;started:number}|{kind:'pinch';mid:{x:number;y:number};dist:number;at:View;local:{x:number;y:number}};

// The control drawn on the still itself. It never reaches the image under it, so a tap on it never places a pin.
export function FullScreenButton({onOpen}:{onOpen:()=>void}){
 return <button type="button" className="tsd-sv-open" aria-label="Full screen" title="Full screen" onClick={e=>{e.stopPropagation();onOpen();}} onPointerDown={e=>e.stopPropagation()}><Maximize2 size={18} aria-hidden="true"/></button>;
}

const clampTo=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v));
type Geometry={fw:number;fh:number;box:{w:number;h:number};most:number};
// A view kept inside the picture: never smaller than the fit, never further in than the most, never moved past an edge.
const settleIn=(v:View,{fw,fh,box,most}:Geometry):View=>{const s=clampTo(v.s,1,most),mx=Math.max(0,(fw*s-box.w)/2),my=Math.max(0,(fh*s-box.h)/2);return {s,x:clampTo(v.x,-mx,mx),y:clampTo(v.y,-my,my)};};

export default function StillViewer({src,name,detail,pins=[],onClose}:{src:string;name:string;detail?:string;pins?:ViewerPin[];onClose:()=>void}){
 const root=useRef<HTMLDivElement|null>(null),area=useRef<HTMLDivElement|null>(null),closer=useRef<HTMLButtonElement|null>(null);
 const [natural,setNatural]=useState<{w:number;h:number}|null>(null),[failed,setFailed]=useState(false),[box,setBox]=useState({w:0,h:0}),[view,setView]=useState<View>({s:1,x:0,y:0}),[showPins,setShowPins]=useState(true);
 const pointers=useRef(new Map<number,{x:number;y:number;type:string}>()),gesture=useRef<Gesture|null>(null),lastTap=useRef<{t:number;x:number;y:number}|null>(null);
 const closing=useRef(onClose);
 // The image fit inside the area, and how far it may be zoomed: at least four times the fit, and far enough to show each stored pixel twice over.
 const fit=natural&&box.w&&box.h?Math.min(box.w/natural.w,box.h/natural.h):0,fw=natural?natural.w*fit:0,fh=natural?natural.h*fit:0,most=fit?Math.min(16,Math.max(4,2/fit)):4;
 // What is drawn is always the view kept inside the picture, so a turned phone or a resized window never shows past an edge.
 const shown=settleIn(view,{fw,fh,box,most});
 const geometry=useRef<Geometry>({fw,fh,box,most}),current=useRef(shown);
 // Handlers read the latest drawn view and size through these, brought up to date after each render.
 useLayoutEffect(()=>{closing.current=onClose;geometry.current={fw,fh,box,most};current.current=shown;});
 const settle=(v:View):View=>settleIn(v,geometry.current);
 // Every change of view from a gesture, a key or a button: kept inside the picture, and known at once to the next event of a quick burst.
 const apply=(v:View)=>{const next=settle(v);current.current=next;setView(next);};
 const centre=()=>{const r=area.current?.getBoundingClientRect();return r?{x:r.left+r.width/2,y:r.top+r.height/2}:{x:0,y:0};};
 // Zoom to s about one point on the screen, so the part of the picture under that point stays under it.
 const zoomAt=(s:number,q?:{x:number;y:number})=>{const c=centre(),at=current.current,p=q||c,local={x:(p.x-c.x-at.x)/at.s,y:(p.y-c.y-at.y)/at.s};apply(({s,x:p.x-c.x-s*local.x,y:p.y-c.y-s*local.y}));};

 // Open: the screen itself where the browser allows it, nothing behind it scrolls, and the focus is on Close. Closed: everything as it was.
 useEffect(()=>{
  const el=root.current,before=document.activeElement as HTMLElement|null,overflow=document.documentElement.style.overflow;let full=false;
  document.documentElement.style.overflow='hidden';closer.current?.focus();
  const changed=()=>{if(document.fullscreenElement===el)full=true;else if(full){full=false;closing.current();}};
  document.addEventListener('fullscreenchange',changed);
  if(el&&document.fullscreenEnabled&&typeof el.requestFullscreen==='function')el.requestFullscreen({navigationUI:'hide'}).catch(()=>{/* A covered page is the same view. */});
  return()=>{document.removeEventListener('fullscreenchange',changed);document.documentElement.style.overflow=overflow;if(document.fullscreenElement===el)document.exitFullscreen().catch(()=>{});before?.focus?.();};
 },[]);
 useEffect(()=>{
  const el=area.current;if(!el)return;
  const measure=()=>setBox({w:el.clientWidth,h:el.clientHeight});measure();
  const seen=new ResizeObserver(measure);seen.observe(el);
  // A scroll or a trackpad pinch zooms about the pointer. The page behind never scrolls.
  const wheel=(e:WheelEvent)=>{e.preventDefault();const at=current.current;zoomAt(at.s*Math.exp(-e.deltaY*(e.ctrlKey?0.01:0.002)),{x:e.clientX,y:e.clientY});};
  el.addEventListener('wheel',wheel,{passive:false});
  return()=>{seen.disconnect();el.removeEventListener('wheel',wheel);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();closing.current();return;}
   if(e.key==='+'||e.key==='='){e.preventDefault();zoomAt(current.current.s*1.5);return;}
   if(e.key==='-'||e.key==='_'){e.preventDefault();zoomAt(current.current.s/1.5);return;}
   if(e.key==='0'){e.preventDefault();apply({s:1,x:0,y:0});return;}
   // Tab stays among the viewer's own controls.
   if(e.key==='Tab'&&root.current){const items=[...root.current.querySelectorAll<HTMLElement>('button:not([disabled])')];if(!items.length)return;const first=items[0],last=items[items.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
  };
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);

 // One finger or the mouse moves a zoomed picture; two fingers pinch about their midpoint; a double tap or double click zooms in there, or back to fit.
 const begin=()=>{const list=[...pointers.current.values()],at=current.current;
  if(list.length>=2){const [a,b]=list,mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2},c=centre();gesture.current={kind:'pinch',mid,dist:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),at,local:{x:(mid.x-c.x-at.x)/at.s,y:(mid.y-c.y-at.y)/at.s}};}
  else if(list.length===1)gesture.current={kind:'pan',from:{x:list[0].x,y:list[0].y},at,moved:false,started:Date.now()};
  else gesture.current=null;};
 const toggleAt=(q:{x:number;y:number})=>{if(current.current.s>1.05)apply({s:1,x:0,y:0});else zoomAt(Math.min(most,Math.max(2.5,1/(fit||1))),q);};
 const down=(e:ReactPointerEvent<HTMLDivElement>)=>{if(e.button!==0&&e.pointerType==='mouse')return;try{e.currentTarget.setPointerCapture(e.pointerId);}catch{/* The gesture still works without capture. */}pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY,type:e.pointerType});begin();};
 const move=(e:ReactPointerEvent<HTMLDivElement>)=>{
  if(!pointers.current.has(e.pointerId))return;pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY,type:e.pointerType});const g=gesture.current;if(!g)return;
  if(g.kind==='pan'){const dx=e.clientX-g.from.x,dy=e.clientY-g.from.y;if(Math.hypot(dx,dy)>8)g.moved=true;if(g.at.s>1)apply(({s:g.at.s,x:g.at.x+dx,y:g.at.y+dy}));return;}
  const [a,b]=[...pointers.current.values()];if(!a||!b)return;const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2},c=centre(),s=clampTo(g.at.s*Math.hypot(a.x-b.x,a.y-b.y)/g.dist,1,most);
  apply(({s,x:mid.x-c.x-s*g.local.x,y:mid.y-c.y-s*g.local.y}));
 };
 const up=(e:ReactPointerEvent<HTMLDivElement>)=>{
  const g=gesture.current,was=pointers.current.get(e.pointerId);pointers.current.delete(e.pointerId);
  if(g?.kind==='pan'&&!g.moved&&was&&was.type!=='mouse'&&Date.now()-g.started<300){const now=Date.now(),last=lastTap.current;
   if(last&&now-last.t<320&&Math.hypot(last.x-was.x,last.y-was.y)<30){lastTap.current=null;toggleAt({x:was.x,y:was.y});}else lastTap.current={t:now,x:was.x,y:was.y};}
  begin();
 };

 const percent=fit?Math.round(fit*shown.s*100):0,zoomed=shown.s>1.01;
 const stage={width:fw,height:fh,transform:`translate(-50%,-50%) translate(${shown.x}px,${shown.y}px) scale(${shown.s})`,['--tsd-sv-inv' as string]:String(1/shown.s)};
 const body=<div ref={root} className="tsd-sv" role="dialog" aria-modal="true" aria-label={'Full screen: '+name}>
  <div className="tsd-sv-bar">
   <div className="tsd-sv-what"><p className="tsd-sv-name">{name}</p><p className="tsd-sv-detail">{[detail,natural?natural.w+' × '+natural.h:''].filter(Boolean).join(' · ')}</p></div>
   <div className="tsd-sv-tools">
    {pins.length>0&&<button type="button" className={'tsd-sv-btn'+(showPins?' is-on':'')} aria-pressed={showPins} onClick={()=>setShowPins(v=>!v)} title={showPins?'Hide your pins':'Show your pins'}><MapPin size={16} aria-hidden="true"/><span className="tsd-sv-wide">{showPins?'Pins shown':'Pins hidden'}</span></button>}
    <button type="button" className="tsd-sv-btn" aria-label="Zoom out" title="Zoom out" disabled={!zoomed} onClick={()=>zoomAt(shown.s/1.5)}><Minus size={16} aria-hidden="true"/></button>
    <button type="button" className="tsd-sv-btn tsd-sv-pct" aria-label={zoomed?'Fit to screen, now '+percent+'%':'Fit to screen'} title="Fit to screen" onClick={()=>apply({s:1,x:0,y:0})}>{zoomed?percent+'%':'Fit'}</button>
    <button type="button" className="tsd-sv-btn" aria-label="Zoom in" title="Zoom in" disabled={shown.s>=most-0.01} onClick={()=>zoomAt(shown.s*1.5)}><Plus size={16} aria-hidden="true"/></button>
    <button ref={closer} type="button" className="tsd-sv-btn tsd-sv-close" aria-label="Close full screen" onClick={()=>onClose()}><X size={16} aria-hidden="true"/><span>Close</span></button>
   </div>
  </div>
  <div ref={area} className={'tsd-sv-area'+(zoomed?' is-zoomed':'')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={e=>toggleAt({x:e.clientX,y:e.clientY})}>
   <div className="tsd-sv-stage" style={stage}>
    {/* Private media stays on the authenticated Site route: the same exact version the review page shows. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src} alt={name} draggable={false} onLoad={e=>setNatural({w:e.currentTarget.naturalWidth,h:e.currentTarget.naturalHeight})} onError={()=>setFailed(true)}/>
    {showPins&&natural&&pins.map(p=><span key={p.kind+p.n+':'+p.x+':'+p.y} className={'tsd-sv-pin is-'+p.kind+(p.y<.06?' is-below':'')} style={{left:p.x*100+'%',top:p.y*100+'%'}} title={p.text} aria-label={'Pin '+p.n+': '+p.text}><span>{p.n}</span></span>)}
   </div>
   {!natural&&!failed&&<p className="tsd-sv-state" role="status">Loading the full image…</p>}
   {failed&&<p className="tsd-sv-state" role="alert">The full image could not load. Close and use Reload file on the review page.</p>}
  </div>
  <p className="tsd-sv-hint">Pinch, scroll or double-tap to zoom. Drag to move. Esc closes.</p>
 </div>;
 return typeof document==='undefined'?null:createPortal(body,document.body);
}
