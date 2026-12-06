import {CARD_ROWS,CAMERA_SIDE_WORDS,type CardBody,type CardAmount,type CardRowKey} from './cards';
import {shownScore,fineFigure,type Rules} from './rules';
import {reportedFigures} from './candidates';
import {plainText} from './gate';
import {shownAmount,microOf} from './spend';
// What the review page draws beside a card and a file, worked out from what it already holds. Pure and for reading only: nothing here records or changes a
// decision, and everything a session wrote comes out as plain text for the page to draw as text.
// One row of a shot card. lines are drawn one under another, and empty is what the row says when the card gives it nothing. changed is true on a revised card
// where the row differs from the card before it. tinted marks the one row drawn in a tint.
export type CardRow={key:CardRowKey;label:string;lines:string[];empty:string;changed:boolean;tinted?:true};
// The likeness panel of one file, as the session reported it. state is passed, under (for anyone) or none (the session says nobody real is in frame).
// mean and each score are written to one decimal, cut down and never rounded up, and with both decimals where his figure is not a whole tenth, so a take that
// failed never reads as the figure it failed. gate is his figure: the one the take was held on, or the rule's while it is on.
export type LikenessWords={state:'passed'|'under'|'none';line:string;gate:string|null;worst:{name:string;mean:string}|null;people:{name:string;mean:string;scores:string[];passed:boolean}[];held_back:boolean};
// The spend guard as the Site last heard of it from the relay. short goes on the relay line and phone is the same written out.
export type GuardWords={state:'on'|'watching'|'none'|'quiet';short:string;phone:string;card:string};
// The guard's record beside one file, as the session's tool attached it.
export type GuardRecordWords={line:string;prompt:{words:string;caution:boolean}|null;caution:boolean};
export type Photo={source_id:string;name:string;kind:'original_photo'|'appearance_reference';mime:string;url:string};
// A word from the relay about the guard is taken as current for this long, as the relay line takes the relay itself.
export const GUARD_FRESH_MS=180000;

type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const obj=(v:unknown):Obj=>isObj(v)?v:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown):string=>typeof v==='string'?v:'';
const EMPTY:Record<CardRowKey,string>={says:'Nothing is said in this shot',does:'',camera:'',hidden:'Nothing is hidden',then:'Nothing given',who:'Nobody real is in frame',risks:'None named',lessons:'No lesson answered'};

// The rows of one card, in the order they are drawn. With the card it replaces, the rows that differ are marked.
export function cardRows(body:CardBody,before?:CardBody|null):CardRow[]{
 const from=(card:CardBody):Record<CardRowKey,string[]>=>({
  says:card.says?[card.says]:[],does:[card.does],
  camera:[CAMERA_SIDE_WORDS[card.camera.side]+(card.camera.words?' · '+card.camera.words:''),card.framing,card.lens].filter(Boolean),
  hidden:card.hidden.map(item=>item.what+': '+item.why),then:card.then?[card.then]:[],who:[...card.people],risks:[...card.risks],
  lessons:[...card.lessons.followed.map(a=>({n:a.n,words:`Lesson ${a.n} · followed · ${a.how}`})),...card.lessons.not_followed.map(a=>({n:a.n,words:`Lesson ${a.n} · not followed · ${a.how}`})),...card.lessons.na.map(n=>({n,words:`Lesson ${n} · does not apply`}))].sort((a,b)=>a.n-b.n).map(a=>a.words)
 });
 const now=from(body),was=before?from(before):null;
 return CARD_ROWS.map(row=>({key:row.key,label:row.label,lines:now[row.key],empty:EMPTY[row.key],changed:!!was&&JSON.stringify(was[row.key])!==JSON.stringify(now[row.key]),...(row.key==='hidden'?{tinted:true as const}:{})}));
}
// Shot S2a the prompt is folded under, and whether a revised card changed the prompt or its model.
export function cardPromptLine(body:CardBody,before?:CardBody|null):{line:string;changed:boolean}{
 return {line:`The prompt that will be sent · ${body.prompt.text.length} character${body.prompt.text.length===1?'':'s'} · ${body.prompt.model}`,changed:!!before&&(before.prompt.text!==body.prompt.text||before.prompt.model!==body.prompt.model)};
}
// "2 stills · 5.5 HF": what approving a card opens. The quote is the session's own, and a card with none says so: a figure that is not known is never a zero.
export function cardOpens(stills:number,quote:CardAmount|null):string{
 return (stills===1?'1 still':stills+' stills')+' · '+(quote&&microOf(quote)!==null?shownAmount(quote)+' '+quote.unit:'no quote given');
}

// What a session reported of the likeness panel for one file, from the record beside its version. Null when the record carries no likeness block.
export function likenessWords(record:unknown,rules:Rules|null):LikenessWords|null{
 const r=obj(record),claim=obj(r.claims).likeness;if(!isObj(claim))return null;
 const held=obj(r.held),figure=typeof held.min_hundredths==='number'?held.min_hundredths:rules?.likeness?.min_hundredths??null,fine=figure!==null&&fineFigure(figure),gate=figure===null?null:shownScore(figure,fine),yours=gate?' Your gate is '+gate+'.':'';
 if(typeof claim.none==='string')return {state:'none',line:'The session says no real person is in this frame: '+plainText(claim.none,160),gate,worst:null,people:[],held_back:false};
 const people=arr(claim.people).flatMap(raw=>{const p=obj(raw),scores=arr(p.scores);if(!str(p.name)||scores.length!==3||scores.some(s=>typeof s!=='number'||!Number.isInteger(s)||s<0||s>1000))return [];const sum=(scores as number[]).reduce((a,b)=>a+b,0);return [{name:plainText(str(p.name),60),sum,mean:shownScore(Math.floor(sum/3),fine),scores:(scores as number[]).map(score=>shownScore(score,fine)),passed:figure===null||sum>=3*figure}];});
 if(!people.length)return null;
 const lowest=[...people].sort((a,b)=>a.sum-b.sum)[0],worst={name:lowest.name,mean:lowest.mean},under=people.some(p=>!p.passed),held_back=r.beside==='held_back',cost=reportedFigures(r).cost;
 const panel=people.length===1?`${people[0].mean} (${people[0].scores.join(' · ')})`:people.map(p=>`${p.name} ${p.mean} (${p.scores.join(' · ')})`).join(', ');
 const line=held_back?`Held back by your likeness gate. The session reports ${worst.mean} for ${worst.name}.${yours} It is kept as evidence${cost?' and its '+cost+' is counted':''}.`:`Likeness panel, as the session reports: ${panel}.${yours}`;
 return {state:under?'under':'passed',line,gate,worst,people:people.map(({name,mean,scores,passed})=>({name,mean,scores,passed})),held_back};
}

const ago=(ms:number):string=>{const s=Math.max(0,Math.round(ms/1000));return s<90?s+' s':s<5400?Math.round(s/60)+' min':s<129600?Math.round(s/3600)+' h':Math.round(s/86400)+' d';};
// The guard's word as the Site last heard it. The relay sends one of four words with each check, and the Site keeps the last one with its time. A word is
// current only while the relay itself was heard from lately. One that is older, and the word for a guard that has not run lately, reads quiet.
export function guardWords(guard:unknown,relay:unknown,serverTime:string):GuardWords{
 const none:GuardWords={state:'none',short:'no guard',phone:'No guard',card:'No Claude Code hook reported. Codex provider calls have no supported guard.'};
 const g=obj(guard),now=Date.parse(serverTime),seen=Date.parse(str(g.seen_at)),heard=Date.parse(str(obj(relay).last_seen));if(!isObj(guard)||g.state==='none'||!['on','watch','idle'].includes(str(g.state))||!Number.isFinite(seen))return none;
 const current=Number.isFinite(now)&&now-seen<=GUARD_FRESH_MS&&Number.isFinite(heard)&&now-heard<=GUARD_FRESH_MS,since=Number.isFinite(now)?ago(now-seen):'';
 if(current&&g.state==='on')return {state:'on',short:'Claude hook on',phone:'Claude hook on',card:`The Claude Code hook was reported on ${since} ago.`};
 if(current&&g.state==='watch')return {state:'watching',short:'Claude hook watching',phone:'Claude hook watching',card:'The Claude Code hook is watching and refuses nothing.'};
 // "idle" is the relay's word for a guard that is installed and has not run lately. When it last ran is not sent, so no time is given for it.
 if(current&&g.state==='idle')return {state:'quiet',short:'no guard',phone:'No guard',card:'The guard is installed and has not run lately. The session may be closed.'};
 return {state:'quiet',short:'no guard',phone:'No guard',card:since?`The guard was last reported ${since} ago. The session may be closed.`:'The guard has not been reported lately. The session may be closed.'};
}
// What the session's tool attached of the guard's record for the call that made a file. With the rule on and no record, that is said. Null when there is nothing to say.
export function guardRecordWords(record:unknown,rules:Rules|null,cardNumber?:number|null):GuardRecordWords|null{
 const r=obj(record),claim=obj(r.claims).guard;
 if(!isObj(claim))return r.no_guard_record===true&&rules?.guard?{line:'No guard record.',prompt:null,caution:true}:null;
 const quote=obj(claim.quote),amount=microOf(quote)!==null&&/^[A-Z][A-Z0-9_]{1,19}$/.test(str(quote.unit))?shownAmount(quote)+' '+str(quote.unit):null,card=typeof cardNumber==='number'?'card v'+cardNumber:'the shot card';
 const prompt=claim.prompt_matched===true?{words:'The prompt sent was the prompt on '+card,caution:false}:claim.prompt_matched===false?{words:'The prompt sent was not the prompt on '+card,caution:true}:null;
 return {line:'Claude Code hook, as the session reports: allowed under a pass'+(amount?' for '+amount:''),prompt,caution:false};
}
// The real photos of a commercial, for looking at beside a still or a clip: up to four of its own source files recorded as an original photograph or a likeness
// reference, originals first, and only those whose bytes are stored.
export function photosOf(snapshot:unknown):Photo[]{
 const s=obj(snapshot),stored=new Map(arr(s.source_assets).map(obj).filter(a=>a.available===true&&str(a.id)&&str(a.url)).map(a=>[str(a.id),str(a.url)] as [string,string]));
 const records=arr(obj(obj(s.line).evidence).records).map(obj).filter(x=>(x.kind==='original_photo'||x.kind==='appearance_reference')&&/^image\/(png|jpeg|webp)$/.test(str(x.mime))&&stored.has(str(x.id)));
 return [...records.filter(x=>x.kind==='original_photo'),...records.filter(x=>x.kind==='appearance_reference')].slice(0,4).map(x=>({source_id:str(x.id),name:plainText(str(x.name),240),kind:x.kind as Photo['kind'],mime:str(x.mime),url:stored.get(str(x.id)) as string}));
}
