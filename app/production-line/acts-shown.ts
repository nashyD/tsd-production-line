import {plainText} from '../../lib/production-line/gate';
import {ACTS,ACT_LIMITS} from '../../lib/production-line/acts';

// DONE ON YOUR WORD: what the page reads of the acts a session did on his words, field by field, and what it says of each.
// Kept apart from the card so suites read it as it is.
export type ActShown={request_id:string;act:string;summary:string;words:string;said_at:string|null;done_at:string;undone_at:string|null;undo:'yes'|'none'|'late'|'done'};
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{};
const time=(v:unknown):string|null=>typeof v==='string'&&Number.isFinite(Date.parse(v))?v:null;
// Read field by field from what the Site sent. An act the page does not know is shown by its name and offers no Undo.
export function actsShown(raw:unknown,now:number):ActShown[]{
 if(!Array.isArray(raw))return [];
 return raw.slice(0,40).flatMap(item=>{
  const x=obj(item),done=time(x.done_at);
  if(typeof x.request_id!=='string'||!x.request_id||x.request_id.length>80||typeof x.act!=='string'||!done)return [];
  const rule=Object.prototype.hasOwnProperty.call(ACTS,x.act)?ACTS[x.act]:null,undone=time(x.undone_at);
  const back=rule?.undo?rule.undo(obj(x.body),obj(x.result),obj(x.before)):null;
  const undo=undone?'done':!back?'none':now-Date.parse(done)>ACT_LIMITS.undo_hours*3600000?'late':'yes';
  return [{request_id:x.request_id,act:x.act,summary:plainText(String(x.summary||rule?.label||x.act.replace(/_/g,' ')),200).trim(),words:plainText(String(x.his_words||''),500).trim(),said_at:time(x.said_at),done_at:done,undone_at:undone,undo}];
 });
}
export const undoActRequest=(requestId:string):Record<string,unknown>=>({action:'undo_act',request_id:requestId});
export const actsTitle=(commercial:string)=>'Done on your word in chat · relayed by the '+(plainText(commercial,120).trim()||'commercial’s')+' session';
export const ACT_UNDONE='Undone. It reads as it did before.';
// Said in place of the button: why this act offers no Undo here.
export const noUndoWords=(a:Pick<ActShown,'undo'>)=>a.undo==='done'?'Undone.':a.undo==='late'?'Older than '+ACT_LIMITS.undo_hours+' hours, so Undo is no longer offered. Ask the session to change it on your word.':'This one has no Undo here. Ask the session to change it on your word.';
