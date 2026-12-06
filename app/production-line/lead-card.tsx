'use client';
import {useState} from 'react';
import {Glyph} from './stage-rail';

// THE LEAD. The owner's own tap makes a person he lists the lead of this commercial, or takes it back. A lead approves, sends back and spends
// here under his own name; the owner keeps every right. Shown to the owner only.
type Lead={person_id:string;name:string}|null;
export function leadWords(lead:Lead):string{
 return lead?lead.name+' leads this commercial. He approves, sends back and spends here under his own name, and you keep every right.':'You lead this commercial.';
}
export function LeadCard({lead,people,blocked,onSet}:{lead:Lead;people:readonly {id:string;name:string}[];blocked:boolean;onSet:(personId:string|null)=>Promise<string>}){
 const [busy,setBusy]=useState(false),[said,setSaid]=useState('');
 if(!people.length)return null;
 const choose=async(id:string|null)=>{setBusy(true);setSaid('');try{setSaid(await onSet(id));}finally{setBusy(false);}};
 const current=lead?.person_id??null;
 return <section className="lg-card lg-rv-keep" aria-label="Lead"><p className="lg-card-k"><Glyph name="check"/>Lead</p>
  <p className="lg-sub">{leadWords(lead)}</p>
  <ul className="lg-rv-keep-list">{[{id:null as string|null,name:'You'},...people].map(p=><li key={p.id||'someone'}><button type="button" className="lg-btn lg-btn--sm" disabled={blocked||busy||p.id===current} onClick={()=>{void choose(p.id);}}><span className="lg-btn-t"><span>{p.id===current?p.name+(p.id?' leads it':' lead it'):p.id?'Make '+p.name+' the lead':'Lead it yourself'}</span></span></button></li>)}</ul>
  {said&&<p className="lg-sub" role="status">{said}</p>}</section>;
}
