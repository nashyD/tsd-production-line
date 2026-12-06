import {unsafeText} from './evidence';
// A shot card is what a session sends before it buys a still: what is said and done in the shot, how it is framed, what is hidden and why, who is in frame, the exact
// prompt, and how many stills it wants with their quote. A card is words. It is free, it approves no step and ticks no criterion, and only the owner decides on one.
// Everything in this file reads what it is given. Nothing here records a decision.
// What a session writes is shown as plain words. Markup is refused where it is written, so the tool, the relay and the server agree.
export const MARKUP=/<[\/!?]?[A-Za-z][^<>]{0,400}>|<!--|&#x?[0-9a-f]{1,7};|&(?:lt|gt|quot|amp|apos);/i;
// Characters that draw nothing or change how the text around them is drawn: controls of both ranges, format and direction marks, line separators and half pairs.
const UNPRINTABLE=/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
export const unprintable=(v:string)=>UNPRINTABLE.test(v);
// The one rule for a string a session wrote: min to max characters on one line with no space at either end, no URL, local path or credential shape, and no markup.
// Null when the string passes, and otherwise what to do about it. With lines, line breaks are allowed inside it, as in the prompt of a shot card.
export function sessionText(v:unknown,max:number,min=1,lines=false):string|null{
 if(typeof v!=='string'||v.length<min||v.length>max||v!==v.trim()||unprintable(lines?v.replace(/\n/g,' '):v))return `use ${min} to ${max} characters${lines?'':' on one line'}, with no space at either end${lines?' and no tab or other control character (line breaks are allowed)':''}`;
 if(v.length&&unsafeText(v,max))return 'use plain words without URLs, local paths or access credentials';
 return MARKUP.test(v)?'use plain words with no markup':null;
}
export const CARD_FORMAT='tsdpl-card.v1';
export const CARD_LIMITS={bytes:16000,produced_by:60,says:600,does:400,framing:160,camera_words:160,lens:80,hidden:4,hidden_what:160,hidden_why:240,then:240,people:4,person:60,risks:6,risk:200,model:120,prompt:4000,stills:3,answers:24,how:100,changed:300,addresses:20,questions:4,question:300,versions:8,decisions:40,lines:6,line:400,by:60} as const;
export const CAMERA_SIDES=['front','subject_left','subject_right','behind','over_left_shoulder','over_right_shoulder','top_down','low_angle','other'] as const;
export type CameraSide=typeof CAMERA_SIDES[number];
// The camera side is one of a fixed list, so it is always drawn as the same word.
export const CAMERA_SIDE_WORDS:Record<CameraSide,string>={front:'Front',subject_left:'Subject\'s left',subject_right:'Subject\'s right',behind:'Behind',over_left_shoulder:'Over the left shoulder',over_right_shoulder:'Over the right shoulder',top_down:'Top down',low_angle:'Low angle',other:'Other'};
// The rows a card is drawn in, in order, on the desk and on the phone alike. The owner names one of these keys when he sends a card back with a line about a row.
export const CARD_ROWS=[{key:'says',label:'SAYS'},{key:'does',label:'DOES'},{key:'camera',label:'CAMERA'},{key:'hidden',label:'HIDDEN'},{key:'then',label:'THEN'},{key:'who',label:'WHO'},{key:'risks',label:'RISKS'},{key:'lessons',label:'LESSONS'}] as const;
export type CardRowKey=typeof CARD_ROWS[number]['key'];
export type CardAmount={amount_minor:number;scale:number;unit:string};
// The session's answers to the owner's lessons, by lesson number. A number appears once across the lists.
export type CardAnswers={followed:{n:number;how:string}[];not_followed:{n:number;how:string}[];na:number[]};
export type CardBody={produced_by:string;says:string;does:string;framing:string;camera:{side:CameraSide;words:string};lens:string;hidden:{what:string;why:string}[];then:string;people:string[];risks:string[];prompt:{model:string;text:string};stills:number;quote:CardAmount|null;lessons:CardAnswers;revises:{sha256:string;changed:string;addresses_note_ids:string[]}|null;questions:string[];gate_seen:{line_revision:number;plan_version:number;checked_at:string}|null};
// What the commercial's record keeps of a card: never its words. The words are one row of their own, found by the card's id and held to its hash.
export type CardVersion={id:string;number:number;sha256:string;placed_at:string;by:string;stills:number;quote:CardAmount|null;people:string[]};
// The owner's word on one exact card. stills is there when he approved fewer stills than the card asked for. lines are his own, one per thing to change, each
// with the row it is about when he tapped one. A take-back is "withdrawn".
export type CardDecision={id:string;card_id:string;sha256:string;decision:'approved'|'changes_requested'|'withdrawn';stills?:number;lines?:{row?:CardRowKey;text:string}[];actor:string;created_at:string};
export type CardEntry={versions:CardVersion[];decisions:CardDecision[]};
export type CardRegistry=Record<string,CardEntry>;
export type CardStateName='none'|'waiting'|'changes_requested'|'approved';
// current is the newest card of the shot. stills and quote are what stands open: what he approved when the card reads approved, and what the card asks for otherwise.
export type CardState={current:CardVersion|null;state:CardStateName;approved_at:string|null;stills:number;quote:CardAmount|null;lines:{row?:CardRowKey;text:string}[]};

type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const has=(o:Obj,key:string)=>Object.prototype.hasOwnProperty.call(o,key);
const SHA=/^[a-f0-9]{64}$/,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,UNIT=/^[A-Z][A-Z0-9_]{1,19}$/;
const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const isStamp=(v:unknown):v is string=>typeof v==='string'&&ISO.test(v)&&Number.isFinite(Date.parse(v));
const BODY_KEYS=['produced_by','says','does','framing','camera','lens','hidden','then','people','risks','prompt','stills','quote','lessons','revises','questions','gate_seen'];

// The session's answers to lessons, in one shape wherever they are written. `extra` names a fourth list a candidate may carry: the lessons its approved card already answers.
export function readAnswers(raw:unknown,path:string,bad:(path:string,why:string)=>void,extra:'card'|null=null):CardAnswers&{card?:number[]}{
 const empty={followed:[],not_followed:[],na:[]},keys=['followed','not_followed','na',...(extra?[extra]:[])];
 if(!isObj(raw)){bad(path,'use an object');return empty;}
 const unknown=Object.keys(raw).filter(k=>!keys.includes(k)),missing=keys.filter(k=>!has(raw,k));
 if(unknown.length||missing.length){bad(path,unknown.length?'name only '+keys.join(', '):'missing '+missing.join(', '));return empty;}
 const seen=new Set<number>(),number=(v:unknown,at:string):number=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<1||v>999999){bad(at,'use the number of a lesson');return 0;}if(seen.has(v))bad(at,'answer each lesson once');seen.add(v);return v;};
 const list=(v:unknown,at:string):unknown[]=>{if(!Array.isArray(v)){bad(at,'use a list');return [];}return v;};
 const said=(key:'followed'|'not_followed')=>list(raw[key],path+'.'+key).map((item,i)=>{const at=`${path}.${key}.${i}`;if(!isObj(item)||Object.keys(item).length!==2||!has(item,'n')||!has(item,'how')){bad(at,'use the lesson number and how, in a few words');return {n:0,how:''};}const why=sessionText(item.how,CARD_LIMITS.how);if(why)bad(at+'.how',why);return {n:number(item.n,at+'.n'),how:why?'':item.how as string};});
 const followed=said('followed'),not_followed=said('not_followed'),na=list(raw.na,path+'.na').map((n,i)=>number(n,`${path}.na.${i}`)),card=extra?list(raw[extra],path+'.'+extra).map((n,i)=>number(n,`${path}.${extra}.${i}`)):undefined;
 if(seen.size>CARD_LIMITS.answers)bad(path,'answer at most '+CARD_LIMITS.answers+' lessons');
 return {followed,not_followed,na,...(card?{card}:{})};
}

// Strict shape, bounded text, rebuilt field by field so nothing the caller added rides along. Every text is plain and on one line except the prompt, which may hold line breaks.
export function validateCard(raw:unknown):{card:CardBody|null;errors:string[]}{
 const errors:string[]=[],bad=(path:string,why:string)=>{if(errors.length<40)errors.push(path+': '+why);};
 const shape=(v:unknown,path:string,keys:string[]):Obj|null=>{
  if(!isObj(v)){bad(path,'use an object');return null;}
  const extra=Object.keys(v).filter(k=>!keys.includes(k)),missing=keys.filter(k=>!has(v,k));
  if(extra.length)bad(path,extra.length===1?'one field is not part of a card':extra.length+' fields are not part of a card');if(missing.length)bad(path,'missing '+missing.join(', '));
  return extra.length||missing.length?null:v;
 };
 const words=(v:unknown,path:string,max:number,min=1,lines=false):string=>{const why=sessionText(v,max,min,lines);if(why){bad(path,why);return '';}return v as string;};
 const list=(v:unknown,path:string,max:number):unknown[]=>{if(!Array.isArray(v)){bad(path,'use a list');return [];}if(v.length>max){bad(path,'list at most '+max);return [];}return v;};
 const whole=(v:unknown,path:string,min:number,max:number):number=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max){bad(path,`use a whole number from ${min} to ${max}`);return min;}return v;};
 const amount=(v:unknown,path:string):CardAmount=>{const a=shape(v,path,['amount_minor','scale','unit']);if(!a)return {amount_minor:0,scale:0,unit:''};if(typeof a.unit!=='string'||!UNIT.test(a.unit))bad(path+'.unit','use a unit such as HF');return {amount_minor:whole(a.amount_minor,path+'.amount_minor',0,1e12),scale:whole(a.scale,path+'.scale',0,6),unit:typeof a.unit==='string'?a.unit:''};};
 const c=shape(raw,'card',BODY_KEYS);if(!c)return {card:null,errors};
 const camera=shape(c.camera,'camera',['side','words']),side=camera&&(CAMERA_SIDES as readonly unknown[]).includes(camera.side)?camera.side as CameraSide:null;
 if(camera&&!side)bad('camera.side','use one of '+CAMERA_SIDES.join(', '));
 const hidden=list(c.hidden,'hidden',CARD_LIMITS.hidden).map((item,i)=>{const h=shape(item,`hidden.${i}`,['what','why']);return h?{what:words(h.what,`hidden.${i}.what`,CARD_LIMITS.hidden_what),why:words(h.why,`hidden.${i}.why`,CARD_LIMITS.hidden_why)}:{what:'',why:''};});
 const people=list(c.people,'people',CARD_LIMITS.people).map((name,i)=>words(name,`people.${i}`,CARD_LIMITS.person));
 if(new Set(people.map(name=>name.toLowerCase())).size!==people.length)bad('people','name each person once');
 const risks=list(c.risks,'risks',CARD_LIMITS.risks).map((risk,i)=>words(risk,`risks.${i}`,CARD_LIMITS.risk));
 const prompt=shape(c.prompt,'prompt',['model','text']);
 let revises:CardBody['revises']=null;
 if(c.revises!==null){const r=shape(c.revises,'revises',['sha256','changed','addresses_note_ids']);if(r){if(typeof r.sha256!=='string'||!SHA.test(r.sha256))bad('revises.sha256','use the SHA-256 of the card this one replaces');const ids=list(r.addresses_note_ids,'revises.addresses_note_ids',CARD_LIMITS.addresses).map((id,i)=>{if(typeof id!=='string'||!UUID.test(id)){bad(`revises.addresses_note_ids.${i}`,'use the id of a decision or a note from the gate file');return '';}return id;});if(new Set(ids).size!==ids.length)bad('revises.addresses_note_ids','name each once');revises={sha256:typeof r.sha256==='string'?r.sha256:'',changed:words(r.changed,'revises.changed',CARD_LIMITS.changed),addresses_note_ids:ids};}}
 let gate_seen:CardBody['gate_seen']=null;
 if(c.gate_seen!==null){const g=shape(c.gate_seen,'gate_seen',['line_revision','plan_version','checked_at']);if(g){if(!isStamp(g.checked_at))bad('gate_seen.checked_at','use an ISO time with its zone');gate_seen={line_revision:whole(g.line_revision,'gate_seen.line_revision',0,Number.MAX_SAFE_INTEGER),plan_version:whole(g.plan_version,'gate_seen.plan_version',0,Number.MAX_SAFE_INTEGER),checked_at:isStamp(g.checked_at)?g.checked_at:''};}}
 const card:CardBody={
  produced_by:words(c.produced_by,'produced_by',CARD_LIMITS.produced_by),says:words(c.says,'says',CARD_LIMITS.says,0),does:words(c.does,'does',CARD_LIMITS.does),framing:words(c.framing,'framing',CARD_LIMITS.framing),
  camera:{side:side||'other',words:camera?words(camera.words,'camera.words',CARD_LIMITS.camera_words,0):''},lens:words(c.lens,'lens',CARD_LIMITS.lens,0),hidden,then:words(c.then,'then',CARD_LIMITS.then,0),people,risks,
  prompt:{model:prompt?words(prompt.model,'prompt.model',CARD_LIMITS.model):'',text:prompt?words(prompt.text,'prompt.text',CARD_LIMITS.prompt,1,true):''},
  stills:whole(c.stills,'stills',1,CARD_LIMITS.stills),quote:c.quote===null?null:amount(c.quote,'quote'),lessons:readAnswers(c.lessons,'lessons',bad),revises,
  questions:list(c.questions,'questions',CARD_LIMITS.questions).map((q,i)=>words(q,`questions.${i}`,CARD_LIMITS.question)),gate_seen
 };
 if(!errors.length&&new TextEncoder().encode(canonicalCard(card)).byteLength>CARD_LIMITS.bytes)bad('card','keep the whole card under '+CARD_LIMITS.bytes+' bytes');
 return errors.length?{card:null,errors}:{card,errors};
}
// One form for one card: keys sorted at every depth, no space, UTF-8. The hash of a card is the SHA-256 of this text, so the tool, the relay, the Site and the page agree on it.
const sorted=(v:unknown):unknown=>Array.isArray(v)?v.map(sorted):isObj(v)?Object.fromEntries(Object.keys(v).sort().map(key=>[key,sorted(v[key])])):v;
export const canonicalCard=(card:CardBody):string=>JSON.stringify(sorted(card));
// WebCrypto, which Node, the Worker and the browser all have.
export async function cardHash(card:CardBody):Promise<string>{
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonicalCard(card)));
 return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}

// What the record holds for one shot, read field by field. Null when there is nothing there, and 'unread' when what is there cannot be read: a reader never guesses a card's state.
const amountOf=(v:unknown):CardAmount|null=>isObj(v)&&typeof v.amount_minor==='number'&&Number.isSafeInteger(v.amount_minor)&&v.amount_minor>=0&&typeof v.scale==='number'&&Number.isInteger(v.scale)&&v.scale>=0&&v.scale<=6&&typeof v.unit==='string'&&UNIT.test(v.unit)?{amount_minor:v.amount_minor,scale:v.scale,unit:v.unit}:null;
const ROW_KEYS:readonly string[]=CARD_ROWS.map(row=>row.key);
export function readCardEntry(raw:unknown):CardEntry|null|'unread'{
 if(raw===undefined||raw===null)return null;if(!isObj(raw)||!Array.isArray(raw.versions)||!Array.isArray(raw.decisions)||raw.versions.length>CARD_LIMITS.versions||raw.decisions.length>CARD_LIMITS.decisions)return 'unread';
 const versions:CardVersion[]=[],decisions:CardDecision[]=[];
 for(const item of raw.versions){
  if(!isObj(item))return 'unread';const {id,number,sha256,placed_at,by,stills,quote,people}=item;
  if(typeof id!=='string'||!id||id.length>120||typeof number!=='number'||!Number.isInteger(number)||number<1||number>CARD_LIMITS.versions||typeof sha256!=='string'||!SHA.test(sha256)||!isStamp(placed_at)||typeof by!=='string'||by.length>CARD_LIMITS.by)return 'unread';
  if(typeof stills!=='number'||!Number.isInteger(stills)||stills<1||stills>CARD_LIMITS.stills||!(quote===null||amountOf(quote))||!Array.isArray(people)||people.length>CARD_LIMITS.people||people.some(name=>typeof name!=='string'||!name||name.length>CARD_LIMITS.person))return 'unread';
  versions.push({id,number,sha256,placed_at,by,stills,quote:amountOf(quote),people:[...people] as string[]});
 }
 if(new Set(versions.map(v=>v.id)).size!==versions.length||versions.some((v,i)=>i>0&&v.number<=versions[i-1].number))return 'unread';
 for(const item of raw.decisions){
  if(!isObj(item))return 'unread';const {id,card_id,sha256,decision,stills,lines,actor,created_at}=item;
  // A decision is kept under the id of his own request, which the Site takes up to 160 characters.
  if(typeof id!=='string'||!id||id.length>160||typeof card_id!=='string'||typeof sha256!=='string'||!SHA.test(sha256)||!(decision==='approved'||decision==='changes_requested'||decision==='withdrawn')||typeof actor!=='string'||!isStamp(created_at))return 'unread';
  if(!(stills===undefined||(typeof stills==='number'&&Number.isInteger(stills)&&stills>=1&&stills<=CARD_LIMITS.stills)))return 'unread';
  let said:CardDecision['lines'];
  if(lines!==undefined){if(!Array.isArray(lines)||lines.length>CARD_LIMITS.lines)return 'unread';said=[];for(const line of lines){if(!isObj(line)||typeof line.text!=='string'||!line.text||line.text.length>CARD_LIMITS.line||!(line.row===undefined||(typeof line.row==='string'&&ROW_KEYS.includes(line.row))))return 'unread';said.push({...(line.row!==undefined?{row:line.row as CardRowKey}:{}),text:line.text});}}
  decisions.push({id,card_id,sha256,decision,...(stills!==undefined?{stills:stills as number}:{}),...(said?{lines:said}:{}),actor,created_at});
 }
 return versions.length||decisions.length?{versions,decisions}:null;
}
// A quote for fewer stills than the card asked for: the same price a still, rounded up to the next minor unit so the figure he read is never passed.
const scaled=(quote:CardAmount|null,stills:number,asked:number):CardAmount|null=>quote&&stills<asked?{...quote,amount_minor:Math.ceil(quote.amount_minor*stills/asked)}:quote;
// What his approval of a card that waits on him opens: the stills it asks for, and never more than the number he takes at once. The quote is the session's own
// for all the stills the card asks for together, so where fewer are opened it is no figure for them and none is given: what is not known is never a figure.
export function cardOpening(card:{stills:number;quote:CardAmount|null},atOnce:number):{stills:number;asked:number;quote:CardAmount|null}{
 const asked=card.stills,stills=Math.max(1,Math.min(asked,Number.isInteger(atOnce)&&atOnce>=1?atOnce:1));
 return {stills,asked,quote:stills===asked?card.quote:null};
}
// How a card stood once the decisions up to `until` were made, among the cards placed by then. The newest card is the current one and only decisions on that exact card count.
function standing(entry:CardEntry|null|undefined,until:number):CardState{
 const none:CardState={current:null,state:'none',approved_at:null,stills:0,quote:null,lines:[]},read=entry?readCardEntry(entry):null;if(!read||read==='unread')return none;
 const current=read.versions.filter(v=>Date.parse(v.placed_at)<=until).at(-1);if(!current)return none;
 const last=read.decisions.filter(d=>d.card_id===current.id&&d.sha256===current.sha256&&Date.parse(d.created_at)<=until).sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)).at(-1);
 if(last?.decision==='approved'){const stills=Math.min(last.stills??current.stills,current.stills);return {current,state:'approved',approved_at:last.created_at,stills,quote:scaled(current.quote,stills,current.stills),lines:[]};}
 return {current,state:last?.decision==='changes_requested'?'changes_requested':'waiting',approved_at:null,stills:current.stills,quote:current.quote,lines:last?.decision==='changes_requested'?last.lines||[]:[]};
}
// How the shot's card stands now: none, waiting on him, sent back with his lines, or approved. A take-back leaves it waiting again. An entry that cannot be read is no card.
export const cardState=(entry:CardEntry|null|undefined):CardState=>standing(entry,Infinity);
// Whether the shot's card read approved at one moment, such as the moment a job was submitted. A moment that cannot be read is never one.
export function cardApprovedAt(entry:CardEntry|null|undefined,at:string|null):boolean{const moment=isStamp(at)?Date.parse(at):NaN;return Number.isFinite(moment)&&standing(entry,moment).state==='approved';}
