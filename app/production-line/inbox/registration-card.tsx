'use client';
import {useState} from 'react';
import {Glyph} from '../stage-rail';
import {plainText} from '../../../lib/production-line/gate';
import {REGISTRATION_LIMITS,UUID} from '../../../lib/production-line/registrations';

// A NEW COMMERCIAL: a session drafted it on his words, and it goes on the line only on his own tap here. Approve opens it in review on one
// Animatic with its shot list, and lets the Mac that drafted it link to it. Request changes sends his lines back to that session. Everything a session wrote
// reaches the screen as plain text in a text node.
export type InboxRegistration={project_id:string;version:number;title:string;owner:string;speech_required:boolean;shots:{id:string;title:string}[];his_words:string;said_at:string;via:string;via_title:string;drafted_by:string;drafted_at:string};
const isObj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const words=(v:unknown,max:number)=>typeof v==='string'?plainText(v,max).trim():'';
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/,ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
// The drafts that wait on him, read field by field from the overview. One that cannot be read is left out whole.
export function readRegistrations(raw:unknown):InboxRegistration[]{
 if(!Array.isArray(raw))return [];
 return raw.slice(0,20).flatMap((item):InboxRegistration[]=>{
  if(!isObj(item)||typeof item.project_id!=='string'||!UUID.test(item.project_id)||typeof item.via!=='string'||!ID.test(item.via))return [];
  const d=isObj(item.draft)?item.draft:{},version=item.version;
  if(typeof version!=='number'||!Number.isSafeInteger(version)||version<1||item.state!=='draft'||typeof d.speech_required!=='boolean'||!Array.isArray(d.shots))return [];
  const shots=d.shots.slice(0,REGISTRATION_LIMITS.shots).flatMap(s=>isObj(s)&&typeof s.id==='string'?[{id:words(s.id,REGISTRATION_LIMITS.shot_id),title:words(s.title,REGISTRATION_LIMITS.shot_title)}]:[]);
  const title=words(d.title,REGISTRATION_LIMITS.title);if(!title||!shots.length)return [];
  return [{project_id:item.project_id,version,title,owner:words(d.owner,REGISTRATION_LIMITS.owner),speech_required:d.speech_required,shots,his_words:words(item.his_words,500),said_at:typeof item.said_at==='string'&&ISO.test(item.said_at)?item.said_at:'',via:item.via,via_title:words(item.via_title,200)||item.via,drafted_by:words(item.drafted_by,120)||'a session',drafted_at:typeof item.drafted_at==='string'&&ISO.test(item.drafted_at)?item.drafted_at:''}];
 });
}
const when=(iso:string)=>{const at=Date.parse(iso);return Number.isFinite(at)?new Date(at).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' ET':'';};
export function RegistrationCard({r,blocked,busy,onDecide}:{r:InboxRegistration;blocked:boolean;busy:boolean;onDecide:(decision:'approved'|'changes_requested',lines?:string[])=>void}){
 const [asking,setAsking]=useState(false),[text,setText]=useState(''),line=text.trim().slice(0,REGISTRATION_LIMITS.line);
 const spoken=r.his_words?<>On your words &ldquo;{r.his_words}&rdquo;{r.said_at?' ('+when(r.said_at)+')':''}. </>:null;
 return <section className="lg-card inbox-keep" aria-label={'New commercial · '+r.title}>
  <p className="lg-card-k"><Glyph name="layers"/>New commercial · {r.title}</p>
  <p className="lg-sub">{spoken}Drafted by {r.drafted_by} through {r.via_title}. Owner {r.owner}, {r.speech_required?'with speech':'no speech'}, {r.shots.length===1?'1 shot':r.shots.length+' shots'}.</p>
  <ol className="inbox-line" aria-label="Shot list">{r.shots.map(shot=><li key={shot.id}><b>{shot.id}</b> · {shot.title}</li>)}</ol>
  <p className="lg-sub">Approve puts it on the line in review, on one Animatic with this shot list, and lets {r.drafted_by} link to it.</p>
  {asking?<div className="inbox-keep-row">
   <label className="lg-field"><span className="lg-sr">What should change</span><input className="lg-input" type="text" maxLength={REGISTRATION_LIMITS.line} value={text} placeholder="What should change?" disabled={blocked||busy} onChange={e=>setText(e.currentTarget.value)} onKeyDown={e=>{if(e.key==='Escape'){setAsking(false);setText('');}}}/></label>
   <button type="button" className="lg-btn lg-btn--sm" disabled={blocked||busy} onClick={()=>{setAsking(false);setText('');}}><span className="lg-btn-t"><span>Cancel</span></span></button>
   <button type="button" className="lg-btn lg-btn--primary lg-btn--sm" disabled={blocked||busy||!line} onClick={()=>onDecide('changes_requested',[line])}><span className="lg-btn-t"><span>{busy?'Sending…':'Send'}</span></span></button>
  </div>:<div className="inbox-keep-row">
   <button type="button" className="lg-btn lg-btn--sm" disabled={blocked||busy} onClick={()=>setAsking(true)}><span className="lg-btn-t"><span>Request changes</span></span></button>
   <button type="button" className="lg-btn lg-btn--primary lg-btn--sm" disabled={blocked||busy} onClick={()=>onDecide('approved')}><span className="lg-btn-t"><span>{busy?'Saving…':'Approve'}</span></span></button>
  </div>}
 </section>;
}
