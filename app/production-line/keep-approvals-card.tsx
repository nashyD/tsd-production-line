'use client';
import {useState} from 'react';
import type {Keepable} from '../../lib/production-line/keep-approvals';
import {Glyph,Refusal} from './stage-rail';

// KEEP APPROVALS: after he approves a new voice, the clips whose files he already approved, listed on one card. One tap of his keeps each
// approval he leaves ticked, as he gave it. A clip he unticks stays open for his own look, as every clip does today.
const still=(k:Keepable)=>k.step.endsWith(':reference');
const tierWord=(k:Keepable)=>k.tier==='draft'?'480p draft':k.tier==='final'?'1080p final':still(k)?'still':'file';
const lineOf=(k:Keepable)=>(k.placed&&k.from_version_id===k.version_id?k.title+' · v'+k.from_number+', the '+tierWord(k)+' you approved':k.title+' · v'+k.number+', the same file as v'+k.from_number+' you approved')+(k.draft?', with its 480p draft v'+k.draft.from_number:'');
// What re-opened them, said for what is on the card: the voice beneath clips, the scene or animatic above stills, or both. On one
// Animatic the animatic carries the voice, so clips it re-opened are said as the animatic's.
export function keepWords(items:readonly {step:string;changed?:readonly string[]}[]):{what:string;lead:string;why:string;untick:string}{
 const stills=items.filter(k=>k.step.endsWith(':reference')).length,n=items.length,animatic=items.some(k=>k.changed?.includes('animatic'))&&!items.some(k=>k.changed?.includes('voice'));
 if(!stills&&animatic)return {what:n===1?'this clip':'these '+n+' clips',lead:'The re-approved animatic re-opened',why:'Each file is the one you approved, and the animatic beneath it, with its voice, is the only thing that changed.',untick:'Untick a clip if its spoken words should match the new animatic, and it stays open for you.'};
 if(!stills)return {what:n===1?'this clip':'these '+n+' clips',lead:'The new voice re-opened',why:'Each file is the one you approved, and the voice is the only thing beneath it that changed.',untick:'Untick a clip if its spoken words should match the new voice, and it stays open for you.'};
 if(stills===n)return {what:n===1?'this still':'these '+n+' stills',lead:'The re-approved scene or animatic re-opened',why:'Each still is the one you approved, and the scene or animatic above it is the only thing that changed.',untick:'Untick a still if it should follow the new layout, and it stays open for you.'};
 return {what:'these '+n+' files',lead:'A re-approved voice, scene or animatic re-opened',why:'Each file is the one you approved, and only a voice, scene or animatic it stands on changed.',untick:'Untick any that should follow what changed, and it stays open for you.'};
}
export function KeepApprovals({items,blocked,onKeep,refusal}:{items:readonly Keepable[];blocked:boolean;onKeep:(steps:{step:string;version_id:string}[])=>void;refusal?:string}){
 const [off,setOff]=useState<ReadonlySet<string>>(()=>new Set());
 const chosen=items.filter(k=>!off.has(k.step)),said=keepWords(items);
 const toggle=(step:string,on:boolean)=>setOff(was=>{const next=new Set(was);if(on)next.delete(step);else next.add(step);return next;});
 return <section className="lg-card lg-rv-keep" aria-label="Keep approvals"><p className="lg-card-k"><Glyph name="check"/>Keep approvals</p>
  <p className="lg-sub">{said.lead} {said.what}. {said.why} One tap keeps each approval as you gave it. {said.untick}</p>
  <ul className="lg-rv-keep-list">{items.map(k=><li key={k.step}><label><input type="checkbox" checked={!off.has(k.step)} disabled={blocked} onChange={event=>toggle(k.step,event.target.checked)}/><span>{lineOf(k)}</span></label></li>)}</ul>
  <button type="button" className="lg-btn lg-btn--sm" disabled={blocked||!chosen.length} onClick={()=>onKeep(chosen.map(k=>({step:k.step,version_id:k.version_id})))}><span className="lg-btn-t"><span>{chosen.length===1?'Keep 1 approval':'Keep '+chosen.length+' approvals'}</span></span></button><Refusal said={refusal||''}/></section>;
}
