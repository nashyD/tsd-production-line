'use client';
import {Fragment,useEffect,useId,useMemo,useRef,useState,type ReactNode} from 'react';
import {AlertCircle,FileText,LoaderCircle,RotateCcw} from 'lucide-react';
import {readScript,isMarkdown,type Inline,type Block} from '../../lib/production-line/script-markdown';

// A script version is read where it is decided: the exact stored file, checked against its SHA-256 and drawn as text with its line breaks kept.
// Nothing in the file is ever treated as markup, whoever wrote it. A PDF, a text file too large to read comfortably, or a file that is not UTF-8 text keeps "Open private script".
export const SCRIPT_TEXT_LIMIT=256000;
export const readsInPlace=(mime:string,size:number)=>(mime==='text/plain'||mime==='text/markdown')&&size>0&&size<=SCRIPT_TEXT_LIMIT;
// Characters that draw nothing or reorder the words around them: controls other than a line break and a tab, and direction marks.
// Each is shown as a visible mark, so what he reads is in the order the file holds it.
const HIDDEN=/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
// Null when the bytes are not UTF-8 text. A file saved in another encoding (Windows-1252 from Word, UTF-16) would otherwise be drawn with its
// quotation marks, dashes and currency signs silently replaced, and he would approve words he had not read. UTF-16 with no mark of its own still
// decodes, with an empty character beside every letter, so text that is one part in eight empty characters is taken as that.
export function scriptText(bytes:ArrayBuffer|Uint8Array):{text:string;hidden:number}|null{
 let raw:string;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return null;}
 let hidden=0,empty=0;const text=raw.replace(/\r\n?/g,'\n').replace(/[\u2028\u2029]/g,'\n').replace(HIDDEN,found=>{hidden++;if(found==='\u0000')empty++;return '\uFFFD';});
 return empty>=4&&empty*8>=text.length?null:{text,hidden};
}
export const hiddenWords=(count:number)=>count+' character'+(count===1?'':'s')+' in this file that draw'+(count===1?'s':'')+' nothing or reorder'+(count===1?'s':'')+' text '+(count===1?'is':'are')+' shown as \uFFFD.';
export type ScriptFile={hash:string;size:number;name:string};
// What the view has to say about the file it holds: still being read, read and drawn as text, stored and not UTF-8 text, or not read because a check failed.
export type ScriptState='reading'|'text'|'not_text'|'failed';
// Whether the line under the script offers the stored file as well. Where the file is not UTF-8 text the card's own link is the one way to open it, because that
// link is what releases Approve: a second one that releases nothing would leave him with a file he has read and a bar that still says it is loading.
export const opensUnder=(state:ScriptState|null)=>state!=='not_text';
// One read of the stored script: its size and its SHA-256 against the version's own, then its text, or 'not_text' when the bytes are not UTF-8 text.
// A check that fails is thrown in words. Null when he has moved to another step or version while the file was being checked: nothing is reported then,
// so a read that finishes late can never mark what is on screen by then as loaded.
export async function readStoredScript(get:()=>Promise<ArrayBuffer>,file:ScriptFile,signal:{readonly aborted:boolean},digest:(bytes:ArrayBuffer)=>Promise<ArrayBuffer>=bytes=>crypto.subtle.digest('SHA-256',bytes)):Promise<{text:string;hidden:number}|'not_text'|null>{
 const bytes=await get();if(signal.aborted)return null;if(bytes.byteLength!==file.size)throw new Error('The stored script is not the size this version records.');
 const hash=Array.from(new Uint8Array(await digest(bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(signal.aborted)return null;
 if(hash!==file.hash)throw new Error('The stored script is not the exact file of this version.');
 return scriptText(bytes)||'not_text';
}
// The text itself, once it has been read and checked. Kept apart so it can be drawn from a fixture.
export function ScriptText({text,hidden,label='The script, read in place'}:{text:string;hidden:number;label?:string}){
 return <div className="lg-rv-read" role="region" aria-label={label} tabIndex={0}><article className="lg-script">{text}</article>{hidden>0&&<p className="lg-rv-readnote" role="note">{hiddenWords(hidden)}</p>}</div>;
}
// A script written in Markdown, read as a page: headings, lists, tables and spoken lines drawn from plain text, a jump to each section on
// a phone, and "Show the file as written" for the exact characters, as ScriptText draws them. Nothing in the file is drawn as markup or opened as a link.
function Words({parts}:{parts:Inline[]}):ReactNode{
 return parts.map((p,i)=>p.t==='text'?<Fragment key={i}>{p.v}</Fragment>:p.t==='strong'?<strong key={i}><Words parts={p.c}/></strong>:p.t==='em'?<em key={i}><Words parts={p.c}/></em>:p.t==='code'?<code key={i}>{p.v}</code>
  :p.t==='link'?<span key={i} className="lg-sc-link"><Words parts={p.c}/> <span className="lg-sc-url">({p.to})</span></span>:p.t==='said'?<span key={i} className="lg-sc-said">{p.v}</span>:p.t==='screen'?<span key={i} className="lg-sc-screen">{p.v}</span>
  :<span key={i} className="lg-sc-who">{p.name}{p.how&&<span className="lg-sc-how"> ({p.how})</span>}</span>);
}
const Lines=({lines}:{lines:Inline[][]})=>lines.map((line,i)=><Fragment key={i}>{i>0&&<br/>}<Words parts={line}/></Fragment>);
function Section({block}:{block:Block}){
 switch(block.t){
  case 'heading':{const H=('h'+Math.min(4,block.level+1)) as 'h2'|'h3'|'h4';return <H id={block.id||undefined} className={'lg-sc-h'+block.level+(block.caps?' is-caps':'')}><Words parts={block.c}/></H>;}
  case 'para':return <p><Lines lines={block.lines}/></p>;
  case 'list':return <ul className="lg-sc-list">{block.items.map((item,i)=><li key={i} style={item.depth?{marginLeft:item.depth*1.25+'em'}:undefined}><span className="lg-sc-mark" aria-hidden={item.mark?undefined:true}>{item.mark||'•'}</span><span><Lines lines={item.lines}/></span></li>)}</ul>;
  case 'quote':return <blockquote><Lines lines={block.lines}/></blockquote>;
  case 'rule':return <hr/>;
  case 'table':return <div className="lg-sc-tablewrap"><table className={'lg-sc-table'+(/^(time|timing|when)$/i.test(block.labels[0]||'')?' is-timed':'')}><thead><tr>{block.head.map((cell,i)=><th key={i} scope="col"><Words parts={cell}/></th>)}</tr></thead><tbody>{block.rows.map((row,r)=><tr key={r}>{row.map((cell,i)=><td key={i} data-label={block.labels[i]||''}><Words parts={cell}/></td>)}</tr>)}</tbody></table></div>;
  // A script's plain-text structure. Rows are a label and its text; a beat is a card with its number, its time and what it is made with.
  case 'rows':return <dl className="lg-sc-rows">{block.rows.map((row,i)=><div key={i} className={'lg-sc-row'+(row.c.some(p=>p.t==='said')?' is-said':row.c.some(p=>p.t==='screen')?' is-screen':'')}><dt><span className="lg-sc-label">{row.label}</span>{row.how&&<span className="lg-sc-how"> · {row.how}</span>}</dt><dd><Words parts={row.c}/></dd></div>)}</dl>;
  case 'beat':return <section className="lg-sc-beat" aria-labelledby={block.id}><h3 id={block.id} className="lg-sc-beat-h">{block.head.map((part,i)=><span key={i} className={i===0?'lg-sc-beat-n':/^\d{1,2}:\d{2}/.test(part)?'lg-sc-beat-t':'lg-sc-beat-tag'}>{part}</span>)}</h3>{block.body.map((inner,i)=><Section key={i} block={inner}/>)}</section>;
  case 'said':return <ol className="lg-sc-saidlist">{block.lines.map((line,i)=><li key={i}><Words parts={line}/></li>)}</ol>;
  case 'code':return <div className={block.spoken?'lg-sc-lines':'lg-sc-pre'}>{block.info&&<p className="lg-sc-info">{block.info}</p>}{block.lines.map((line,i)=>line.who?<p key={i} className="lg-sc-line"><span className="lg-sc-who">{line.who}{line.how&&<span className="lg-sc-how"> ({line.how})</span>}</span><span className="lg-sc-say">{line.say}</span></p>:<p key={i} className="lg-sc-plain">{line.say||'\u00a0'}</p>)}</div>;
 }
}
// A jump moves only the box the script scrolls in (the page on a phone, the script's own card on a desk), so nothing around it shifts. The section lands
// just under the bar of jumps, which stays at the top.
function jumpTo(id:string){
 const el=document.getElementById(id);if(!el)return;
 let box=el.parentElement;while(box&&!/(auto|scroll)/.test(getComputedStyle(box).overflowY))box=box.parentElement;
 const bar=el.closest('.lg-rv-read')?.querySelector<HTMLElement>('.lg-sc-bar'),above=(bar?.offsetHeight||0)+12;
 if(!box){window.scrollTo({top:window.scrollY+el.getBoundingClientRect().top-above});return;}
 box.scrollTo({top:box.scrollTop+el.getBoundingClientRect().top-box.getBoundingClientRect().top-above});
}
// The spot at a glance: its beats to scale along its running time, the older models faint and the newest full, each a jump to its beat.
// Drawn only when two beats or more name their times, and kept outside the script itself, which holds the file's words alone.
type Span={id:string;n:string;tag:string;from:number;to:number;at:string;end:string};
const clock=(t:string)=>{const m=/^(\d{1,2}):(\d{2}(?:\.\d+)?)$/.exec(t.trim());return m?Number(m[1])*60+Number(m[2]):NaN;};
export function spansOf(blocks:Block[]):Span[]{
 const out:Span[]=[];
 for(const b of blocks){if(b.t!=='beat')continue;const range=b.head.find(part=>/^\d{1,2}:\d{2}(?:\.\d+)?\s*[-–]\s*\d{1,2}:\d{2}(?:\.\d+)?$/.test(part));if(!range)continue;
  const [at,end]=range.split(/\s*[-–]\s*/),from=clock(at),to=clock(end);if(!(to>from))continue;
  out.push({id:b.id,n:b.head[0].replace(/^\D+/,'')||b.head[0],tag:b.head.filter(part=>part!==range&&part!==b.head[0]).join(' · '),from,to,at,end});}
 return out.length>=2?out:[];
}
// It sits under the title, inside the script, so its own words are drawn from attributes and never join the file's words in the page's text.
function Timeline({spans}:{spans:Span[]}){
 if(!spans.length)return null;
 return <nav className="lg-sc-tl" aria-label="The spot, beat by beat">{spans.map((s,i)=><button type="button" key={s.id} className="lg-sc-tlseg" style={{flexGrow:s.to-s.from,['--tl-step' as string]:String((i+1)/spans.length)}} aria-label={'Beat '+s.n+(s.tag?', '+s.tag:'')+', '+s.at+' to '+s.end} title={'Beat '+s.n+(s.tag?' · '+s.tag:'')+' · '+s.at+' to '+s.end} onClick={()=>jumpTo(s.id)}>
  <span className="lg-sc-tlbar" aria-hidden="true"/><span className="lg-sc-tlat" data-v={s.at} aria-hidden="true"/><span className="lg-sc-tln" data-v={s.n} aria-hidden="true"/><span className="lg-sc-tltag" data-v={s.tag} aria-hidden="true"/>{i===spans.length-1&&<span className="lg-sc-tlend" data-v={s.end} aria-hidden="true"/>}</button>)}</nav>;
}
// Where the timeline goes: after the title and its notes, before the first section or beat.
const timelineAt=(blocks:Block[])=>{const i=blocks.findIndex(b=>(b.t==='heading'&&b.level>=2)||b.t==='beat');return i<0?blocks.length:i;};
export function ScriptPage({text,hidden}:{text:string;hidden:number}){
 const base=useId(),[raw,setRaw]=useState(false),read=useMemo(()=>readScript(text,'sc'+base.replace(/[^a-zA-Z0-9]/g,'')),[text,base]);
 return <div className="lg-rv-read" role="region" aria-label="The script, read in place" tabIndex={0}>
  <div className="lg-sc-bar">
   {!raw&&read.sections.length>1&&<nav className="lg-sc-jump" aria-label="Sections of the script">{read.sections.map(s=><button type="button" key={s.id} title={s.title} onClick={()=>jumpTo(s.id)}>{s.title.replace(/\s*\([^()]*\)\s*$/,'')||s.title}</button>)}</nav>}
   <button type="button" className="lg-link lg-sc-raw" aria-pressed={raw} onClick={()=>setRaw(was=>!was)}>{raw?'Show it formatted':'Show the file as written'}</button>
  </div>
  {raw?<article className="lg-script">{text}</article>:<article className="lg-sc">{read.blocks.map((block,i)=><Fragment key={i}>{i===timelineAt(read.blocks)&&<Timeline spans={spansOf(read.blocks)}/>}<Section block={block}/></Fragment>)}</article>}
  {hidden>0&&<p className="lg-rv-readnote" role="note">{hiddenWords(hidden)}</p>}
 </div>;
}
// The exact file is stored and checked, and it is not UTF-8 text. No text is drawn. He opens the stored file, and that is what releases Approve, as for a PDF.
export function ScriptNotText({url,onOpen}:{url:string;onOpen:()=>void}){
 return <div className="lg-card lg-rv-empty"><span className="lg-rv-emptyicon"><FileText size={28} aria-hidden="true"/></span><h2 className="lg-title">Read the exact script</h2><p className="lg-sub">This script is not UTF-8 text. Open the stored file to read it.</p><a className="lg-btn lg-btn--sm" href={url} target="_blank" rel="noreferrer" onClick={onOpen}><span className="lg-btn-t"><span>Open private script</span></span></a></div>;
}
export default function ScriptView({url,file,onReady,onState}:{url:string;file:ScriptFile;onReady?:(ready:boolean)=>void;onState?:(state:ScriptState)=>void}){
 const [read,setRead]=useState<{key:string;text:string;hidden:number}|null>(null),[failed,setFailed]=useState<{key:string;why:string}|null>(null),[plain,setPlain]=useState(''),[attempt,setAttempt]=useState(0);
 const ready=useRef(onReady),said=useRef(onState);useEffect(()=>{ready.current=onReady;said.current=onState;});
 const key=file.hash+':'+attempt;
 useEffect(()=>{
  const abort=new AbortController();
  void(async()=>{try{
   said.current?.('reading');
   const out=await readStoredScript(async()=>{const r=await fetch(url+(attempt?(url.includes('?')?'&':'?')+'read_retry='+attempt:''),{signal:abort.signal,cache:'no-store'});if(!r.ok)throw new Error('The stored script could not be opened.');return r.arrayBuffer();},{hash:file.hash,size:file.size,name:''},abort.signal);
   if(out===null||abort.signal.aborted)return;
   if(out==='not_text'){setPlain(key);ready.current?.(false);said.current?.('not_text');return;}
   setRead({key,...out});ready.current?.(true);said.current?.('text');
  }catch(e){if(!abort.signal.aborted){setFailed({key,why:(e as Error).message||'The stored script could not be opened.'});ready.current?.(false);said.current?.('failed');}}})();
  return()=>abort.abort();
 },[url,file.hash,file.size,attempt,key]);
 if(failed?.key===key)return <div className="lg-card lg-rv-empty" role="alert"><span className="lg-rv-emptyicon"><AlertCircle size={28} aria-hidden="true"/></span><h2 className="lg-title">This script could not be read here</h2><p className="lg-sub">{failed.why} The saved version is unchanged.</p><button type="button" className="lg-btn lg-btn--sm" onClick={()=>setAttempt(n=>n+1)}><RotateCcw size={15} aria-hidden="true"/><span className="lg-btn-t"><span>Try again</span></span></button><a className="lg-link" href={url} target="_blank" rel="noreferrer">Open private script</a></div>;
 if(plain===key)return <ScriptNotText url={url} onOpen={()=>ready.current?.(true)}/>;
 if(read?.key!==key)return <div className="lg-card lg-rv-empty" role="status"><LoaderCircle size={22} className="review-spin" aria-hidden="true"/><p className="lg-sub">Reading the exact script…</p></div>;
 return isMarkdown(file.name)?<ScriptPage text={read.text} hidden={read.hidden}/>:<ScriptText text={read.text} hidden={read.hidden}/>;
}
