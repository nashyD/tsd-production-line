// ACTS ON HIS WORD. The producer should do nothing on the production line except review and approve.
// The split: approve, take back an approval and pairing a new computer stay his. Every other act of his page is the producing session's, done on
// his words in its own chat. The session's link carries one request, relay_act, holding the act's own body, his exact words and when he said them. The Site
// unwraps it into that very act, holds it to every rule the act has, and records it under the session with his words beside it. Read by this one rule in the
// session's tool, the relay and the Site, so the three never disagree. Import-free, so suites load it as it is.
export const ACT_FORMAT='tsdpl-request.v1',ACT_ANSWER_FORMAT='tsdpl-relayed-answer.v1';
export const ACT_LIMITS={words_min:5,words_max:500,body_bytes:16000,per_hour:30,undo_hours:72} as const;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const isObj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
type Body=Record<string,unknown>;
// What an act touches: the commercial's record (its revision moves), its stage, its lead, a question, a lesson, or a staged hand-off his word lets the
// session's link import, or a new commercial drafted for his approval. The last six keep their own tables.
export type ActHome='line'|'rollout'|'lead'|'ask'|'lesson'|'import'|'registration';
// undo: the act that puts it back, worked out from the act's own body, what it answered, and what stood before it. Null where nothing can put it back, and
// then the page says so: a cap is never raised, an answer and a placed file stay on record, approvals kept are his to take back.
export type ActRule={label:string;home:ActHome;undo?:(body:Body,result:Body,before:Body)=>{act:string;body:Body}|null};
const undoWords='Undone on the owner\'s word';
export const ACTS:Readonly<Record<string,ActRule>>=Object.freeze({
 set_hold:{label:'A hold',home:'line',undo:(_b,r)=>typeof r.hold_id==='string'?{act:'lift_hold',body:{hold_id:r.hold_id,reason:undoWords}}:null},
 lift_hold:{label:'A hold lifted',home:'line',undo:(_b,_r,before)=>isObj(before.hold)&&before.hold.steps!==undefined&&typeof before.hold.reason==='string'?{act:'set_hold',body:{steps:before.hold.steps,reason:before.hold.reason}}:null},
 set_allocation:{label:'A spending cap',home:'line',undo:(_b,r)=>typeof r.allocation_id==='string'?{act:'end_allocation',body:{allocation_id:r.allocation_id,reason:undoWords}}:null},
 end_allocation:{label:'A spending cap ended',home:'line'},
 skip_step:{label:'A step marked as not reviewed here',home:'line',undo:(b,r)=>typeof r.skip_id==='string'?{act:'withdraw_skip',body:{skip_id:r.skip_id,reason:typeof b.reason==='string'?b.reason:undoWords}}:null},
 withdraw_skip:{label:'A mark withdrawn',home:'line',undo:(_b,_r,before)=>isObj(before.skip)&&typeof before.skip.node_id==='string'&&typeof before.skip.reason==='string'?{act:'skip_step',body:{node_id:before.skip.node_id,reason:before.skip.reason}}:null},
 set_rules:{label:'The standing rules',home:'line'},
 keep_approvals:{label:'Approvals kept across a new voice or scene',home:'line'},
 place_existing:{label:'A stored file put up at a step',home:'line'},
 move_to_frames:{label:'The commercial moved to Frames',home:'line'},
 resolve_note:{label:'A note resolved',home:'line',undo:b=>typeof b.note_id==='string'?{act:'reopen_note',body:{note_id:b.note_id,explanation:undoWords}}:null},
 reopen_note:{label:'A note reopened',home:'line',undo:b=>typeof b.note_id==='string'?{act:'resolve_note',body:{note_id:b.note_id,explanation:undoWords}}:null},
 private_release:{label:'A private release record',home:'line',undo:(_b,r)=>typeof r.release_id==='string'?{act:'revoke_release',body:{release_id:r.release_id,reason:undoWords}}:null},
 revoke_release:{label:'A private release revoked',home:'line'},
 set_rollout:{label:'The commercial\'s stage',home:'rollout',undo:(_b,_r,before)=>typeof before.stage==='string'?{act:'set_rollout',body:{stage:before.stage,reason:undoWords}}:null},
 set_lead:{label:'The commercial\'s lead',home:'lead',undo:(_b,_r,before)=>before.lead===null||typeof before.lead==='string'?{act:'set_lead',body:{person_id:before.lead}}:null},
 answer_ask:{label:'An answer to a session\'s question',home:'ask'},
 dismiss_ask:{label:'A session\'s question set aside',home:'ask'},
 add_lesson:{label:'A lesson kept',home:'lesson',undo:(_b,r)=>typeof r.lesson_id==='string'?{act:'retire_lesson',body:{lesson_id:r.lesson_id}}:null},
 revise_lesson:{label:'A lesson changed',home:'lesson'},
 retire_lesson:{label:'A lesson retired',home:'lesson'},
 // A hand-off that carries a person's words, a receipt or provider figures, staged on the Site by the session's link, imported by that link on his word
 // in place of his Import tap. What it records is evidence and stays on record, so it has no Undo.
 commit_import:{label:'A hand-off imported',home:'import'},
 // A new commercial drafted on his words. It opens nothing: it waits on his own Approve on his page, which no act can stand in for.
 // Undo withdraws a draft he has not decided.
 draft_registration:{label:'A new commercial drafted',home:'registration',undo:(_b,r)=>typeof r.registration_id==='string'&&r.state==='draft'?{act:'withdraw_registration',body:{registration_id:r.registration_id}}:null},
 withdraw_registration:{label:'A drafted commercial withdrawn',home:'registration'},
});
export const isAct=(name:unknown):name is string=>typeof name==='string'&&Object.prototype.hasOwnProperty.call(ACTS,name);
// What only an approval is, and what the line sets itself: never a field of an act's body. A private release names the bound final it releases
// (final_binding), which the Site holds to an approved, bound export; it decides nothing about the file.
const NEVER=['project_id','mode','action','event_id','expected_revision','decision','scopes','watched_entire','heard_audio','pick','reply'];
// The request ID one act is saved under: the commercial, the relay's mark t, and the request's own id.
export const actEventId=(projectId:string,requestId:string)=>projectId+':r:t'+requestId;
export const isTime=(v:unknown):v is string=>typeof v==='string'&&ISO.test(v)&&Number.isFinite(Date.parse(v));

// His words as one plain line: 5 to 500 characters, no line break, no markup. The same rule a reopen's words keep (lib/production-line/reopen.ts).
export function wordsFault(words:unknown):string|null{
 if(typeof words!=='string')return 'his_words: quote what he said';
 const t=words.trim();if(t.length<ACT_LIMITS.words_min||t.length>ACT_LIMITS.words_max)return 'his_words: quote what he said, '+ACT_LIMITS.words_min+' to '+ACT_LIMITS.words_max+' characters';
 if(/[\r\n\u2028\u2029]/.test(t))return 'his_words: one line, as he said it';
 if(/<[a-z!/]|\[[^\]]*\]\([^)]*\)/i.test(t))return 'his_words: plain words, with no markup or links';
 return null;
}
export type ActRequest={id:string;act:string;body:Body;his_words:string;said_at:string};
// One request file as the session's tool writes it and the relay reads it: tsdpl-request.v1 of kind act. Refused whole with the reasons, never half read.
export function readActFile(raw:unknown,projectId:string,now:number):{request:ActRequest;at:number}|{refuse:string[]}{
 if(!isObj(raw)||raw.format!==ACT_FORMAT||raw.kind!=='act')return {refuse:['This is not an act request the tool wrote']};
 const keys=['format','kind','id','at','project_id','act','body','his_words','said_at'];
 if(Object.keys(raw).length!==keys.length||!keys.every(k=>Object.prototype.hasOwnProperty.call(raw,k)))return {refuse:['An act request carries '+keys.join(', ')+' and nothing else']};
 if(raw.project_id!==projectId)return {refuse:['This request was written for another commercial']};
 const why=actFaults({request_id:raw.id,act:raw.act,body:raw.body,his_words:raw.his_words,said_at:raw.said_at},now);
 if(!isTime(raw.at))why.push('at: the time the tool wrote the request');
 return why.length?{refuse:why}:{request:{id:raw.id as string,act:raw.act as string,body:raw.body as Body,his_words:(raw.his_words as string).trim(),said_at:raw.said_at as string},at:Date.parse(raw.at as string)};
}
// The parts every act carries, held here once for the tool, the relay and the Site.
export function actFaults(a:{request_id:unknown;act:unknown;body:unknown;his_words:unknown;said_at:unknown},now:number):string[]{
 const out:string[]=[];
 if(typeof a.request_id!=='string'||!UUID.test(a.request_id))out.push('id: name the request by its own id');
 if(!isAct(a.act))out.push('act: '+String(a.act).slice(0,40)+' is no act a session may do on his word. Approving, taking back an approval and pairing a computer are his alone');
 if(!isObj(a.body))out.push('body: the act\'s own fields, as one object');
 else{const bad=Object.keys(a.body).filter(k=>NEVER.includes(k));if(bad.length)out.push('body: leave out '+bad.join(', ')+'; the line sets them, and no act on his word decides a file');if(JSON.stringify(a.body).length>ACT_LIMITS.body_bytes)out.push('body: at most '+ACT_LIMITS.body_bytes+' characters');}
 const words=wordsFault(a.his_words);if(words)out.push(words);
 if(!isTime(a.said_at))out.push('said_at: use an ISO time with its zone');
 else if(Date.parse(a.said_at)>now+120000)out.push('said_at: a time that has not come yet');
 return out;
}
// The relay's answer to one act, as the session's tool reads it back: done, with what the Site answered, or refused with the reason.
export type ActAnswer={kind:'act';request_id:string;answered_at:string;outcome:'done'|'refused';reason:string;result?:Body};
export function readActAnswer(raw:unknown,requestId:string):ActAnswer|null{
 if(!isObj(raw)||raw.format!==ACT_ANSWER_FORMAT||raw.kind!=='act'||raw.request_id!==requestId||!isTime(raw.answered_at)||(raw.outcome!=='done'&&raw.outcome!=='refused')||typeof raw.reason!=='string'||raw.reason.length>800)return null;
 return {kind:'act',request_id:requestId,answered_at:raw.answered_at,outcome:raw.outcome,reason:raw.reason,...(isObj(raw.result)?{result:raw.result}:{})};
}
// The envelope the relay sends: the act's request fields and the line's own. Only the relay's own request id and nothing beyond them.
export const ACT_ENVELOPE=['project_id','mode','action','event_id','expected_revision','request_id','act','body','his_words','said_at'] as const;
export function readEnvelope(b:Record<string,unknown>,now:number):{request:ActRequest}|{problem:string}{
 if(Object.keys(b).length!==ACT_ENVELOPE.length||!ACT_ENVELOPE.every(k=>Object.prototype.hasOwnProperty.call(b,k)))return {problem:'An act on his word carries '+ACT_ENVELOPE.join(', ')+' and nothing else'};
 const why=actFaults({request_id:b.request_id,act:b.act,body:b.body,his_words:b.his_words,said_at:b.said_at},now);if(why.length)return {problem:why.join('. ')};
 if(b.event_id!==actEventId(String(b.project_id),String(b.request_id)))return {problem:'Use the request ID issued for this act of this commercial'};
 return {request:{id:b.request_id as string,act:b.act as string,body:b.body as Body,his_words:(b.his_words as string).trim(),said_at:b.said_at as string}};
}
// The act itself, as his page would send it: its own body, then the line's fields. An act that keeps no line revision is sent without one.
export function innerOf(env:{project_id:string;mode:string;event_id:string;expected_revision:unknown},req:ActRequest):Record<string,unknown>{
 const home=ACTS[req.act].home;
 return {...req.body,project_id:env.project_id,mode:env.mode,event_id:env.event_id,action:req.act,...(home==='line'||home==='ask'||home==='lesson'?{expected_revision:env.expected_revision}:{})};
}
// One short line for the page and the session: the act, and what it named.
export function actSummary(act:string,body:Body):string{
 const rule=ACTS[act];if(!rule)return act;
 const steps=(v:unknown)=>v==='all'?'every step':Array.isArray(v)?v.map(String).join(', '):'';
 const parts=[rule.label];
 if(act==='set_hold'||act==='set_allocation')parts.push('on '+steps(body.steps));
 if(act==='skip_step'&&typeof body.node_id==='string')parts.push('at '+body.node_id);
 if(act==='set_rollout'&&typeof body.stage==='string')parts.push('now '+body.stage);
 if(act==='set_lead')parts.push(body.person_id?'given to '+String(body.person_id).replace(/^tsdpl-person:/,''):'given back to the owner');
 if(act==='place_existing'&&typeof body.node_id==='string')parts.push('at '+body.node_id);
 if(act==='answer_ask'&&typeof body.choice==='string')parts.push('with '+body.choice);
 if(act==='commit_import'&&typeof body.name==='string')parts.push(body.name);
 if(act==='draft_registration'&&body.registration&&typeof body.registration==='object'&&typeof (body.registration as Body).title==='string')parts.push('"'+String((body.registration as Body).title).slice(0,120)+'"');
 return parts.join(' ');
}
