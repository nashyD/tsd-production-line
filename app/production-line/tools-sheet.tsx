'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {Glyph} from './stage-rail';

// Tools as the design system's sheet: one real dialog opened with showModal(), so focus stays inside it, Escape closes it, the page behind is inert
// and focus goes back to what opened it. On a desk it is a drawer at the right; on a phone it rises in the bar's place. It stays mounted, so its rise
// plays once per open. What it holds is the page's own panels, unchanged; this file knows nothing about them.
export type ToolTab={id:string;label:string};
type SheetProps={open:boolean;title:string;tabs:ToolTab[];current:string;onTab:(id:string)=>void;onClose:()=>void;notices?:ReactNode;children?:ReactNode};
export default function ToolsSheet({open,title,tabs,current,onTab,onClose,notices,children}:SheetProps){
 const sheet=useRef<HTMLDialogElement|null>(null),body=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{
  const el=sheet.current;if(!el)return;
  if(!open){if(el.open)el.close();return;}
  if(!el.open){try{el.showModal();}catch{el.setAttribute('open','');}}
  // The page behind a list page can scroll, so it is held still while the sheet is open.
  const was=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=was;};
 },[open]);
 // Each panel opens at its top.
 useEffect(()=>{if(open&&body.current)body.current.scrollTop=0;},[open,current]);
 return <dialog ref={sheet} className="lg-sheet lg-glass lg-glass--sheet lg-rv-tools" aria-label="Production tools" onClose={onClose} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div className="lg-sheet-head"><h2 className="lg-sheet-title">{title}</h2><button type="button" className="lg-ibtn lg-ibtn--ring" aria-label="Close" onClick={onClose}><Glyph name="close" size={20}/></button></div>
  {tabs.length>0&&<nav className="lg-rv-toolnav" aria-label="Tools">{tabs.map(tab=><button type="button" key={tab.id} className={'lg-chip'+(tab.id===current?' is-current':'')} aria-current={tab.id===current?'page':undefined} onClick={()=>onTab(tab.id)}>{tab.label}</button>)}</nav>}
  <div className="lg-sheet-body" ref={body}>{open&&<>{notices&&<div className="lg-rv-toolnotices">{notices}</div>}<div className="line-drawer lg-rv-toolbody">{children}</div></>}</div>
 </dialog>;
}
