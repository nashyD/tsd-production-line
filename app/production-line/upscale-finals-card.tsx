'use client';
import {useState} from 'react';
import type {Acceptable} from '../../lib/production-line/upscale-finals';
import {shownAmount} from '../../lib/production-line/spend';
import {Glyph,Refusal} from './stage-rail';

// UPSCALED FINALS (release B2): the 1080p finals his waiver covers, each the 480p draft he approved upscaled, listed on one card. One tap of his approves each
// one he leaves ticked. A final he unticks stays open for his own look, as every final is today.
const secs=(ms:number)=>(ms/1000).toFixed(ms%1000?2:0).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')+'s';
const mean=(s:readonly number[])=>(s.reduce((a,b)=>a+b,0)/s.length/100).toFixed(1);
export function upscaleLines(a:Acceptable):{head:string;more:string[]}{
 const head=a.title+' · v'+a.number+', your 480p draft v'+a.draft.number+' upscaled to 1080p';
 const more=['Window '+secs(a.window.start_ms)+' to '+secs(a.window.end_ms)+' of the draft · '+a.job.model+' · '+shownAmount(a.job.charge)+' '+a.job.charge.unit];
 if(a.face)more.push('Face kept to a plain scale of your approved frames · '+(a.face.psnr_milli_db/1000).toFixed(1)+' dB');
 if(a.face&&a.likeness&&'people' in a.likeness)for(const p of a.likeness.people)more.push('Likeness panel · '+p.name+' '+mean(p.scores)+'/10 ('+p.scores.map(s=>(s/100).toFixed(1)).join(', ')+')');
 for(const c of a.checks)more.push(c.name+' · '+c.result);
 return {head,more};
}
export function UpscaledFinals({items,blocked,onAccept,refusal}:{items:readonly Acceptable[];blocked:boolean;onAccept:(finals:{step:string;version_id:string;sha256:string}[])=>void;refusal?:string}){
 const [off,setOff]=useState<ReadonlySet<string>>(()=>new Set());
 const chosen=items.filter(a=>!off.has(a.step)),n=items.length;
 const toggle=(step:string,on:boolean)=>setOff(was=>{const next=new Set(was);if(on)next.delete(step);else next.add(step);return next;});
 return <section className="lg-card lg-rv-keep lg-rv-upscale" aria-label="Upscaled finals"><p className="lg-card-k"><Glyph name="check"/>Upscaled finals</p>
  <p className="lg-sub">Your waiver covers {n===1?'this shot':'these '+n+' shots'}, so {n===1?'its final is':'each final is'} the 480p draft you approved, upscaled, with nothing new in the picture. One tap approves each one you leave ticked. Untick any you want to watch first, and it stays open for you.</p>
  <ul className="lg-rv-keep-list">{items.map(a=>{const said=upscaleLines(a);return <li key={a.step}><label><input type="checkbox" checked={!off.has(a.step)} disabled={blocked} onChange={event=>toggle(a.step,event.target.checked)}/><span>{said.head}{said.more.map((m,i)=><small key={i} className="lg-rv-upscale-more">{m}</small>)}</span></label></li>;})}</ul>
  <button type="button" className="lg-btn lg-btn--sm" disabled={blocked||!chosen.length} onClick={()=>onAccept(chosen.map(a=>({step:a.step,version_id:a.version_id,sha256:a.sha256})))}><span className="lg-btn-t"><span>{chosen.length===1?'Approve 1 final':'Approve '+chosen.length+' finals'}</span></span></button><Refusal said={refusal||''}/></section>;
}
