'use client';
import {useMemo} from 'react';
import {plainText} from '../../lib/production-line/gate';
// CONTRACT E. Take 3s part provides the pure function. At the merge the next line becomes: import {reportedContext as fromRules} from '../../lib/production-line/reported';
import {reportedContext as fromRules} from '../../lib/production-line/reported';

// What was recorded with the imported evidence, shown beside the file it was about: reported decisions and notes, each under who was reported to have said it.
// The card cannot tell whether a named speaker is the signed-in owner, so nothing here is headed as his own words. Quotation marks are drawn only around
// words a record holds: a decision recorded with no words is given as what it was recorded for, and says so. Display only: nothing here ticks a criterion,
// presets a control or reaches the decision bar, and the application's own status rule never reads it.
// Whatever the function's own types are, the card hands it the snapshot and the version as they are and reads the answer field by field.
export const reportedContext=fromRules as unknown as ((snapshot:unknown,version:unknown)=>unknown)|undefined;

// by: who was reported to have said it; null when no speaker is on record, which for a note means the signed-in account wrote it here.
// verbatim: the text is that person's own words. When it is not, the text is a sentence the rules built from what the decision was recorded for.
// exclusions: what a reported decision was recorded as leaving out. scopes: the criteria it named, so the card can say how many of the step's it covers.
export type Said={kind:string;text:string;said_at:string|null;about:{title:string;sha256:string};by:string|null;verbatim:boolean;scopes?:string[];exclusions?:string};
export type Reported={exact:Said[];related:Said[]};
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{},list=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const SHOWN=6,QUOTE=600,LEFT_OUT=300;
function readSaid(raw:unknown):Said|null{
 const s=obj(raw),about=obj(s.about),text=typeof s.text==='string'?plainText(s.text,4000).trim():'',title=typeof about.title==='string'?plainText(about.title,160).trim():'';
 if(!text||!title||typeof about.sha256!=='string'||!/^[a-f0-9]{64}$/.test(about.sha256))return null;
 const at=typeof s.said_at==='string'&&Number.isFinite(Date.parse(s.said_at))?s.said_at:null,scopes=Array.isArray(s.scopes)?s.scopes.filter((x):x is string=>typeof x==='string'&&x.length<=60).slice(0,20):undefined;
 const by=typeof s.by==='string'?plainText(s.by,160).trim()||null:null,exclusions=typeof s.exclusions==='string'?plainText(s.exclusions,2000).trim():'';
 return {kind:typeof s.kind==='string'?plainText(s.kind,60).trim():'',text,said_at:at,about:{title,sha256:about.sha256},by,verbatim:s.verbatim===true,...(scopes?{scopes}:{}),...(exclusions?{exclusions}:{})};
}
// Read field by field. Anything that is not his words about a named file is passed over, and nothing here throws.
export function readReported(raw:unknown):Reported|null{
 const r=obj(raw),exact=list(r.exact).map(readSaid).filter((s):s is Said=>!!s),related=list(r.related).map(readSaid).filter((s):s is Said=>!!s);
 return exact.length||related.length?{exact,related}:null;
}
export function reportedFor(snapshot:unknown,version:unknown):Reported|null{
 if(!reportedContext||!snapshot||!version)return null;
 try{return readReported(reportedContext(snapshot,version));}catch{return null;}
}
const KINDS:Record<string,string>={reported_decision:'reported decision',source_note:'note on the source file',claim:'reported decision',note:'note on the source file'};
export const kindWords=(kind:string)=>KINDS[kind]||kind.replaceAll('_',' ');
export const saidDay=(iso:string|null)=>iso&&Number.isFinite(Date.parse(iso))?new Date(Date.parse(iso)).toLocaleDateString('en-GB',{timeZone:'America/New_York',day:'numeric',month:'short',year:'numeric'}).replace(/\s/g,' '):'date not on record';
// Who each item is laid to. A note with no speaker on record was typed here by the signed-in account; a decision with none is said to have none.
export const saidBy=(s:Pick<Said,'by'|'kind'>):string=>s.by?'Reported as said by '+s.by:s.kind==='source_note'||s.kind==='note'?'You wrote this note here':'Speaker not on record';
// What the card says under the records about this exact file. They were made somewhere else, so they decide nothing here:
// Approve stays one tap for every criterion of the step, and stays his own.
export function recordWords(exact:Said[],criteria:readonly string[]):string{
 const known=exact.some(s=>s.scopes),named=new Set(exact.flatMap(s=>s.scopes||[]).filter(scope=>criteria.includes(scope))).size;
 if(known&&named>=criteria.length)return 'Shown as a record. Nothing is ticked for you.';
 return 'This is a record made elsewhere.'+(known&&criteria.length?' It names '+named+' of the '+criteria.length+' things this step checks.':'')+' Nothing is ticked for you, and Approve here is your own decision on this step.';
}
const cut=(text:string,max:number)=>text.length>max?text.slice(0,max).trimEnd()+'…':text;
const quote=(s:Said,i:number,different:boolean)=><div className="lg-rv-said" key={i}><p className="lg-rv-saidby">{saidBy(s)}</p>
 {s.verbatim?<blockquote>“{cut(s.text,QUOTE)}”</blockquote>:<p className="lg-rv-saidplain">{cut(s.text,QUOTE)} · no words on record</p>}
 {s.exclusions&&<p className="lg-rv-saidnot">Did not cover: {cut(s.exclusions,LEFT_OUT)}{s.exclusions.length>LEFT_OUT&&' The rest is under Source evidence in Tools.'}</p>}
 <p className="lg-quote-n">{[saidDay(s.said_at),s.kind?kindWords(s.kind):'','about '+s.about.title,different?'a different file':'this exact file'].filter(Boolean).join(' · ')}</p></div>;
const more=(count:number)=>count>SHOWN?<p className="lg-quote-n">And {count-SHOWN} more, listed under Source evidence in Tools.</p>:null;
export default function ReportedCard({reported,criteria}:{reported:Reported|null;criteria:readonly string[]}){
 // Whatever it is handed is read again field by field, so the card can only ever draw lines of plain words.
 const read=readReported(reported);if(!read)return null;const {exact,related}=read;
 return <>
  {exact.length>0&&<figure className="lg-card lg-quote" aria-label="On record about this exact file"><figcaption className="lg-card-k">On record · about this exact file</figcaption>{exact.slice(0,SHOWN).map((s,i)=>quote(s,i,false))}{more(exact.length)}<p className="lg-quote-n lg-rv-saidrule">{recordWords(exact,criteria)}</p></figure>}
  {related.length>0&&<figure className="lg-card lg-quote lg-rv-saidother" aria-label="On record about a different file"><figcaption className="lg-card-k">On record · about a different file</figcaption>{related.slice(0,SHOWN).map((s,i)=>quote(s,i,true))}{more(related.length)}<p className="lg-quote-n lg-rv-saidrule">These records are about other files. They are here to read and decide nothing.</p></figure>}
 </>;
}
// The page hands over the snapshot it holds and the version on screen; the words are worked out here.
export function ReportedWords({snapshot,version,criteria}:{snapshot:unknown;version:unknown;criteria:readonly string[]}){
 const reported=useMemo(()=>reportedFor(snapshot,version),[snapshot,version]);
 return <ReportedCard reported={reported} criteria={criteria}/>;
}
