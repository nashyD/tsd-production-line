'use client';
// A thumbnail on the strip is the private file itself, read from this Site's own file route.
/* eslint-disable @next/next/no-img-element */
import {useEffect,useRef,useState} from 'react';
import {plainText,type RailLook} from '../../lib/production-line/gate';
import {frameRows,type FrameRow} from '../../lib/production-line/frames';
import {LOOK,MarkArt,Glyph,Refusal} from './stage-rail';

// THE FRAMES STRIP. On a commercial moved to Frames, every shot as one row in edit order: its 3D frame on the left and its still on
// the right, and a wide and a portrait of one moment in one row with a W / P switch. A tap on either picture opens that step. A + between two rows adds a
// shot there under the name he types, and a row's menu takes one off. Both are saved at once and undone with one tap. Nothing here approves anything.
export type FrameTile={step_id:string;look:string;words:string;version_id:string|null;asset_id:string|null};
type Shot={id:string;title:string};
type Props={open:boolean;onClose:()=>void;shots:readonly Shot[];frames:Record<string,FrameTile>;stills:Record<string,FrameTile>;fileUrl:(assetId:string)=>string|null|undefined;
 onOpen:(stepId:string,versionId:string|null)=>void;onAdd?:(after:string|null,title:string)=>Promise<boolean>;onRemove?:(shotId:string)=>void;blocked:boolean;counts:string;refusal?:string};
const lookOf=(look:string):RailLook=>Object.prototype.hasOwnProperty.call(LOOK,look)?look as RailLook:'locked';
const own=(url:unknown):url is string=>typeof url==='string'&&/^\/[^/\\]/.test(url);
export default function FramesBoard({open,onClose,shots,frames,stills,fileUrl,onOpen,onAdd,onRemove,blocked,counts,refusal}:Props){
 const sheet=useRef<HTMLDialogElement|null>(null),[aspect,setAspect]=useState<Record<string,string>>({}),[adding,setAdding]=useState<string|null>(null),[name,setName]=useState(''),[menu,setMenu]=useState<string|null>(null);
 useEffect(()=>{const el=sheet.current;if(!el)return;if(open&&!el.open){try{el.showModal();}catch{el.setAttribute('open','');}}else if(!open&&el.open)el.close();},[open]);
 const rows:FrameRow[]=frameRows(shots),number=new Map(shots.map((s,i)=>[s.id,i+1]));
 const picture=(tile:FrameTile|undefined,what:string,title:string)=>{
  const src=tile?.asset_id?fileUrl(tile.asset_id):null,look=lookOf(tile?.look||'locked');
  return <button type="button" className={'lg-fb-pic '+LOOK[look].mark} disabled={!tile} aria-label={what+' of '+title+': '+(tile?.words||'Not made')} onClick={()=>{if(tile){onClose();onOpen(tile.step_id,tile.version_id);}}}>
   <span className={'lg-fb-img'+(own(src)?'':' is-none')}>{own(src)&&<img src={src} alt="" loading="lazy" decoding="async" draggable={false}/>}<span className="lg-tile-m" aria-hidden="true"><MarkArt look={look}/></span></span>
   <span className="lg-fb-w"><b>{what}</b> {tile?.words||'Not made'}</span>
  </button>;
 };
 const add=async(after:string|null)=>{const title=name.trim();if(!title||!onAdd)return;if(await onAdd(after,title)){setAdding(null);setName('');}};
 const plus=(after:string|null,key:string)=>onAdd?adding===key?<form className="lg-fb-add" onSubmit={e=>{e.preventDefault();void add(after);}}><input autoFocus aria-label="Name of the new shot" value={name} maxLength={160} placeholder="Name the new shot" onChange={e=>setName(e.target.value)}/><button type="submit" className="lg-btn lg-btn--sm" disabled={blocked||!name.trim()}><span className="lg-btn-t"><span>Add</span></span></button><button type="button" className="lg-btn lg-btn--quiet lg-btn--sm" onClick={()=>{setAdding(null);setName('');}}><span className="lg-btn-t"><span>Cancel</span></span></button></form>
  :<button type="button" className="lg-fb-plus" disabled={blocked} aria-label={after?'Add a shot after '+plainText(shots.find(s=>s.id===after)?.title||after,80):'Add a shot first'} onClick={()=>{setAdding(key);setName('');setMenu(null);}}><Glyph name="plus" size={14}/><span>Add a shot here</span></button>:null;
 return <dialog ref={sheet} className="lg-sheet lg-glass lg-glass--sheet lg-fb" aria-label="Frames: 3D beside each still" onClose={onClose} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div className="lg-sheet-head"><h2 className="lg-sheet-title">Frames</h2><span className="lg-fb-count">{counts}</span></div>
  <div className="lg-sheet-body">
   <Refusal said={refusal||''}/>
   <div className="lg-fb-k" aria-hidden="true"><span/><span>3D</span><span>Still</span></div>
   {plus(null,'^')}
   {rows.map(row=>{
    const picked=aspect[row.key]&&row.shots.some(s=>s.aspect===aspect[row.key])?aspect[row.key]:row.shots[0].aspect,shot=row.shots.find(s=>s.aspect===picked)||row.shots[0],title=plainText(row.title,120),n=number.get(shot.shot_id)||0,last=row.shots.at(-1)!.shot_id;
    return <div key={row.key} className="lg-fb-group"><div className="lg-fb-row">
     <span className="lg-fb-no">{n}</span>
     <div className="lg-fb-pair">{picture(frames[shot.shot_id],'3D',title)}{picture(stills[shot.shot_id],'Still',title)}</div>
     <div className="lg-fb-side"><span className="lg-fb-t">{title}</span>
      {row.shots.length>1&&<span className="lg-fb-wp" role="group" aria-label="Wide or portrait">{row.shots.map(s=><button type="button" key={s.shot_id} className={'lg-chip'+(s.shot_id===shot.shot_id?' is-on':'')} aria-pressed={s.shot_id===shot.shot_id} onClick={()=>setAspect(was=>({...was,[row.key]:s.aspect||''}))}>{s.aspect}</button>)}</span>}
      {onRemove&&<span className="lg-fb-menu"><button type="button" className="lg-ibtn" aria-label={'More for '+title} aria-expanded={menu===row.key} onClick={()=>setMenu(menu===row.key?null:row.key)}>•••</button>{menu===row.key&&<span className="lg-fb-menulist">{row.shots.map(s=><button type="button" key={s.shot_id} className="lg-btn lg-btn--quiet lg-btn--sm" disabled={blocked} onClick={()=>{setMenu(null);onRemove(s.shot_id);}}><span className="lg-btn-t"><span>Remove this shot{row.shots.length>1?' ('+s.aspect+')':''}</span></span></button>)}</span>}</span>}
     </div>
    </div>{plus(last,row.key)}</div>;
   })}
   <p className="lg-fb-note">Each still is bought only once its own 3D frame is approved. Removing a shot keeps its files in history, and Undo puts it back.</p>
  </div>
  <div className="lg-sheet-foot"><button type="button" className="lg-btn" onClick={onClose}>Close</button></div>
 </dialog>;
}

// THE MOVE, on a commercial that has not moved yet: one tap of his. Scene and Animatic become one 3D frame per shot, each brought in from a render the
// commercial already stores. Every still keeps its state, and a frame his approved still was checked against comes in approved.
export function MoveToFrames({blocked,onMove,refusal}:{blocked:boolean;onMove:()=>void;refusal?:string}){
 return <section className="lg-card lg-rv-framesmove" aria-label="Move to Frames"><p className="lg-card-k"><Glyph name="layers"/>Frames</p>
  <p className="lg-sub">Scene and Animatic become one 3D frame per shot, beside each still. Every still keeps its state and every approval stays. A 3D frame your approved still was checked against comes in approved.</p>
  <button type="button" className="lg-btn lg-btn--sm" disabled={blocked} onClick={onMove}><span className="lg-btn-t"><span>Move to Frames</span></span></button><Refusal said={refusal||''}/></section>;
}
// The Scene and Animatic files of a commercial moved to Frames, kept from before the move. Read only: they hold nothing back any more.
type Old={id:string;node_id:string;number:number;name:string;asset_id:string};
export function RetiredVideos({versions,fileUrl}:{versions:readonly Old[];fileUrl:(assetId:string)=>string|null|undefined}){
 if(!versions.length)return null;
 return <details className="line-plan"><summary>Scene and Animatic, kept from before Frames</summary>
  <ul className="lg-fb-old">{versions.map(v=>{const url=fileUrl(v.asset_id);return <li key={v.id}><span>{(v.node_id==='scene'?'Scene':'Animatic')+' v'+v.number+' · '+plainText(v.name,120)}</span>{own(url)&&<a className="lg-link" href={url} target="_blank" rel="noreferrer">Open</a>}</li>;})}</ul>
  <p className="lg-sub">Read only. They no longer hold anything back.</p></details>;
}
