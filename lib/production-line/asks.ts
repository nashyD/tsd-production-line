import {sessionText} from './cards';
import {STEP_ID_SHAPE} from './evidence';
// An ask is one question from a session with two or three plain choices, and the owner's one tap that answers it. It is never an approval of a file. It opens no
// step, moves no stage, mark, hold or cap, and gives no spending authority the gate does not already give. Everything here reads what it is given.
export const ASK_FORMAT='tsdpl-ask.v1';
// open: the most asks a commercial holds unanswered at once. settled_ms: how long an answered or dismissed ask stays in the gate and on the page.
export const ASK_LIMITS={question:300,label:80,note:120,choices_min:2,choices_max:3,session:60,open:3,per_step:1,settled_ms:86400000,listed:40} as const;
export const ASK_KEYS=['a','b','c'] as const;
export type AskKey=typeof ASK_KEYS[number];
export type AskChoice={key:AskKey;label:string;note:string};
// The file a session's tool writes into tsdpl/asks/, and what the relay carries field by field.
export type Ask={format:typeof ASK_FORMAT;ask_id:string;project_id:string;step:string|null;question:string;choices:AskChoice[];recommended:AskKey|null;created_at:string;session:string};
// What the page reads. answer is his tap: the key, the label of the choice as it was asked, and when.
export type AskView={ask_id:string;step:string|null;question:string;choices:AskChoice[];recommended:AskKey|null;session:string;created_at:string;answer:{key:AskKey;label:string;at:string}|null;dismissed_at:string|null};
// What the gate carries: enough for the session's tool to print his answer, and none of the question's own words.
export type GateAsk={ask_id:string;step:string|null;answer:{key:AskKey;label:string;at:string}|null;dismissed:boolean};
export type AskState='open'|'answered'|'dismissed'|'aged';

type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const has=(o:Obj,key:string)=>Object.prototype.hasOwnProperty.call(o,key);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const isStamp=(v:unknown):v is string=>typeof v==='string'&&ISO.test(v)&&Number.isFinite(Date.parse(v));
const isKey=(v:unknown):v is AskKey=>v==='a'||v==='b'||v==='c';
const FILE_KEYS=['format','ask_id','project_id','step','question','choices','recommended','created_at','session'];

// Strict shape, bounded text, rebuilt field by field. Every string passes the rule a candidate's words pass. The choices are keyed a, b and c in that order.
export function validateAsk(raw:unknown):{ask:Ask|null;errors:string[]}{
 const errors:string[]=[],bad=(path:string,why:string)=>{if(errors.length<40)errors.push(path+': '+why);};
 if(!isObj(raw)){bad('ask','use an object');return {ask:null,errors};}
 const extra=Object.keys(raw).filter(k=>!FILE_KEYS.includes(k)),missing=FILE_KEYS.filter(k=>!has(raw,k));
 if(extra.length)bad('ask',extra.length===1?'one field is not part of an ask':extra.length+' fields are not part of an ask');if(missing.length)bad('ask','missing '+missing.join(', '));
 if(extra.length||missing.length)return {ask:null,errors};
 const words=(v:unknown,path:string,max:number,min=1):string=>{const why=sessionText(v,max,min);if(why){bad(path,why);return '';}return v as string;};
 if(raw.format!==ASK_FORMAT)bad('format','use '+ASK_FORMAT);
 if(typeof raw.ask_id!=='string'||!UUID.test(raw.ask_id))bad('ask_id','use a lowercase UUID');
 if(typeof raw.project_id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(raw.project_id))bad('project_id','use the id of the commercial');
 if(!(raw.step===null||(typeof raw.step==='string'&&STEP_ID_SHAPE.test(raw.step))))bad('step','use a step id, or null for the whole commercial');
 if(!isStamp(raw.created_at))bad('created_at','use an ISO time with its zone');
 const listed=Array.isArray(raw.choices)?raw.choices:null,choices:AskChoice[]=[];
 if(!listed||listed.length<ASK_LIMITS.choices_min||listed.length>ASK_LIMITS.choices_max)bad('choices','give two or three choices');
 else listed.forEach((item,i)=>{
  const path=`choices.${i}`;if(!isObj(item)||Object.keys(item).length!==3||!has(item,'key')||!has(item,'label')||!has(item,'note')){bad(path,'use a key, a label and a note');return;}
  if(item.key!==ASK_KEYS[i])bad(path+'.key','key the choices a, b and c in that order');
  choices.push({key:ASK_KEYS[i],label:words(item.label,path+'.label',ASK_LIMITS.label),note:words(item.note,path+'.note',ASK_LIMITS.note,0)});
 });
 if(new Set(choices.map(choice=>choice.label.toLowerCase())).size!==choices.length)bad('choices','give each choice its own label');
 if(!(raw.recommended===null||(isKey(raw.recommended)&&choices.some(choice=>choice.key===raw.recommended))))bad('recommended','name one of the choices, or null');
 const question=words(raw.question,'question',ASK_LIMITS.question),session=words(raw.session,'session',ASK_LIMITS.session);
 return errors.length?{ask:null,errors}:{ask:{format:ASK_FORMAT,ask_id:raw.ask_id as string,project_id:raw.project_id as string,step:raw.step as string|null,question,choices,recommended:raw.recommended as AskKey|null,created_at:raw.created_at as string,session},errors};
}
const choicesOf=(v:unknown):AskChoice[]|null=>{
 let list:unknown=v;if(typeof v==='string'){try{list=JSON.parse(v);}catch{return null;}}
 if(!Array.isArray(list)||list.length<ASK_LIMITS.choices_min||list.length>ASK_LIMITS.choices_max)return null;const out:AskChoice[]=[];
 for(const [i,item] of list.entries()){if(!isObj(item)||item.key!==ASK_KEYS[i]||typeof item.label!=='string'||!item.label||item.label.length>ASK_LIMITS.label||typeof item.note!=='string'||item.note.length>ASK_LIMITS.note)return null;out.push({key:ASK_KEYS[i],label:item.label,note:item.note});}
 return out;
};
// One ask as the page reads it, from a row of the asks table (id, step, question, choices as JSON text, recommended, session, created_at, answered_at, answer_key,
// dismissed_at) or from the snapshot's own form of it. Null when it cannot be read. An ask that reads both answered and dismissed is taken as answered: his answer stands.
export function askView(row:unknown):AskView|null{
 if(!isObj(row))return null;const ask_id=typeof row.ask_id==='string'?row.ask_id:row.id,choices=choicesOf(row.choices),step=row.step===undefined?null:row.step;
 if(typeof ask_id!=='string'||!UUID.test(ask_id)||!choices||!(step===null||(typeof step==='string'&&STEP_ID_SHAPE.test(step)))||typeof row.question!=='string'||!row.question||row.question.length>ASK_LIMITS.question||!isStamp(row.created_at))return null;
 const given=isObj(row.answer)?{key:row.answer.key,at:row.answer.at}:{key:row.answer_key,at:row.answered_at},choice=choices.find(c=>c.key===given.key);
 if((given.key!==null&&given.key!==undefined&&!choice)||(choice&&!isStamp(given.at)))return null;
 const dismissed=row.dismissed_at;if(!(dismissed===null||dismissed===undefined||isStamp(dismissed)))return null;
 return {ask_id,step,question:row.question,choices,recommended:isKey(row.recommended)&&choices.some(c=>c.key===row.recommended)?row.recommended:null,session:typeof row.session==='string'?row.session.slice(0,ASK_LIMITS.session):'',created_at:row.created_at,answer:choice?{key:choice.key,label:choice.label,at:given.at as string}:null,dismissed_at:choice?null:isStamp(dismissed)?dismissed:null};
}
const ms=(v:unknown)=>typeof v==='number'?v:v instanceof Date?v.getTime():isStamp(v)?Date.parse(v):NaN;
// How one ask stands at a moment: open, answered or dismissed within the last 24 hours, or aged once it was settled longer ago than that. Null when it cannot be read.
export function askState(row:unknown,now:number|string|Date):AskState|null{
 const view=askView(row),at=ms(now);if(!view||!Number.isFinite(at))return null;
 const settled=view.answer?Date.parse(view.answer.at):view.dismissed_at?Date.parse(view.dismissed_at):NaN;
 return Number.isNaN(settled)?'open':at-settled>ASK_LIMITS.settled_ms?'aged':view.answer?'answered':'dismissed';
}
// The asks the page shows for a commercial: the open ones and those settled in the last 24 hours, oldest first. An ask is listed once, and where it is met twice
// the reading with his answer stands. An open ask is never pushed off the list by settled ones: the open ones are kept first and the newest settled fill the room left.
export function askViews(rows:unknown,now:number|string|Date):AskView[]{
 const one=new Map<string,AskView>(),rank=(view:AskView)=>view.answer?2:view.dismissed_at?1:0,by=(a:AskView,b:AskView)=>Date.parse(a.created_at)-Date.parse(b.created_at);
 for(const row of Array.isArray(rows)?rows:[]){const state=askState(row,now),view=state&&state!=='aged'?askView(row):null,had=view?one.get(view.ask_id):undefined;if(view&&(!had||rank(view)>rank(had)))one.set(view.ask_id,view);}
 const open=[...one.values()].filter(view=>rank(view)===0).sort(by).slice(0,ASK_LIMITS.listed),settled=[...one.values()].filter(view=>rank(view)>0).sort(by),room=ASK_LIMITS.listed-open.length;
 return [...open,...(room>0?settled.slice(-room):[])].sort(by);
}
// What the gate carries of them: the id, the step, and his answer or that he dismissed it. The key is in a gate only while the commercial has such an ask.
export function gateAsks(rows:unknown,now:number|string|Date):GateAsk[]{
 return askViews(rows,now).map(view=>({ask_id:view.ask_id,step:view.step,answer:view.answer,dismissed:!!view.dismissed_at}));
}
// Why a new ask is not taken while others are open, in the words the tool and the Site both use, or null when it may be asked.
export function askRefusal(open:{step:string|null}[],step:string|null):string|null{
 if(open.length>=ASK_LIMITS.open)return 'Three questions for this commercial are still open. Wait for an answer before asking another.';
 return step!==null&&open.some(ask=>ask.step===step)?'A question at this step is still open. Ask one thing at a time.':null;
}
