import {voiceOperationSchema,voiceOwnerRequestSchema,VOICE_BATCH_LIMITS} from '../../../lib/production-line/voice-batch';
import {readSources} from '../../../lib/production-line/sources';
import {stampGate,plainText,unprintable,railFor,STEP_ID,GATE_FORMAT,TAKE_BACK_MS,type GateFile} from '../../../lib/production-line/gate';
import {validateCandidate,MARKUP,type Candidate} from '../../../lib/production-line/candidates';
import {sourceMime,unsafeText} from '../../../lib/production-line/evidence';
import {parseReadingFile,formatCredits,type Reading} from '../../../lib/production-line/accounts';
import {wordsProblem,readReopenSaved,REOPEN_LIMITS,REOPEN_FORMAT,REOPEN_ANSWER_FORMAT,type ReopenSaved} from '../../../lib/production-line/reopen';
import {readPlanOps,PLAN_FORMAT,PLAN_ANSWER_FORMAT,PLAN_LIMITS,type PlanOp} from '../../../lib/production-line/plan-change';
import {readSuperseded,readRelayedRequest,supersedeEventId,restoreEventId,RELAYED_ANSWER_FORMAT,type SupersedeRequest,type RestoreRequest} from '../../../lib/production-line/relayed-records';
import {readActFile,actFaults,actEventId,type ActRequest} from '../../../lib/production-line/acts';
import {DATABASE_BLOCKED,DATABASE_BLOCKED_CODE} from '../../../lib/production-line/database-words';
import {stillOpen} from '../../../lib/production-line/registrations';
// The relay carries files between one session's tsdpl folder and the Site, under the owner's signed-in browser.
// PURE: no DOM and no network of its own. It is handed an adapter for the folder and a transport for the Site.
// It can place a candidate, withdraw one the session asked to withdraw, carry an account reading and write the gate file. It also tells the
// Site two things about delivery: which revision of the line the gate in the folder holds, and which of the owner's decisions the session's
// tool has printed. And it carries one thing a session asks for on the owner's word: a reopen, which sends the steps his words in that session's chat
// touch back, in those words, and is recorded as relayed by the session. It cannot approve anything and cannot record a decision of any other kind: no
// builder for one exists in this file, and every request leaves through one function that checks it against the closed list below. Everything read
// from the folder is untrusted text.
// It also carries session-authored shot cards and questions, and reports the Claude Code guard word. None conveys an owner decision.

// Times in milliseconds. A verified read is taken well inside the reader's 330 s limit, so a slow background tab still keeps the gate usable.
// probe_ms: the cheap check is asked on every turn of the window, so what the owner does reaches the folder within one turn. confirm_ms:
// while nothing moves, the same gate is written again with a newer confirmation this often, and no more often than that.
// folders_per_cycle and requests_per_cycle count only what still needs work on this turn; folders_seen is the most packet folders one turn looks at.
// between_ms: in a long turn the gate is confirmed again between files once the last check is this old. wait_ms: how long a read or a save
// may take before it is cut off; bytes get bytes_wait_ms and one more millisecond for every bytes_per_ms bytes.
// seen_per_cycle: how many acknowledgement files one turn opens. seen_ids: how many decisions one request names at most.
// beat_ms: while one turn is busy for long, as with the bytes of a large file, the plain check is sent this often so the Site goes on hearing from the relay.
// reopens_per_cycle: how many reopen requests one turn carries. reopen_stale_ms: a reopen request that waited longer than this for the relay is answered as
// too old and never sent, so words he said a while ago are not acted on after he may have moved on. reopen_ahead_ms: how far ahead of this Mac's clock one may be dated.
// Either is said only once the Site has answered that it holds nothing under the request's ID: one it already saved is answered from what it saved.
// card_bytes: the most a shot card's body may take in its canonical form. guard_fresh_ms: a spend guard that ran this recently is running.
// ask_reread_ms: while a question in the folder's gate has no answer and the Site's check does not say when questions move, the gate is read again this often.
// pulse_ms: while the bytes of a file are on their way the Site is asked the cheap check this often, and after pulse_misses of those in a row
// with no answer the upload is ended and tried again later. stall_ms and restart_limit belong to the watch on the relay itself, below.
export const RELAY={registrations_ms:60000,registrations_watch_ms:600000,probe_ms:5000,confirm_ms:15000,beat_ms:20000,reread_ms:240000,settle_ms:TAKE_BACK_MS,retry_ms:15000,give_up_ms:600000,give_up_tries:8,conflict_tries:3,conflict_limit:12,between_ms:60000,wait_ms:30000,bytes_wait_ms:60000,bytes_per_ms:50,file_bytes:100*1024*1024,packet_json_bytes:65536,request_bytes:4096,reading_bytes:8000,packets_per_cycle:6,folders_per_cycle:400,folders_seen:4000,requests_per_cycle:40,seen_bytes:2000,seen_per_cycle:60,seen_ids:50,reopens_per_cycle:4,reopen_stale_ms:600000,reopen_ahead_ms:60000,events:60,
 card_bytes:16000,cards_per_cycle:6,guard_bytes:4000,guard_fresh_ms:300000,ask_bytes:4000,asks_per_cycle:12,ask_reread_ms:15000,pulse_ms:10000,pulse_misses:2,stall_ms:45000,restart_limit:3,healed_ms:600000} as const;
// Free text a session wrote is refused when it holds markup. Take 3 is the one the tool and the server apply, handed on here under its own name:
// validateCandidate tests a candidate's words with it, and this file tests the two things a candidate does not cover, a file's name and the reason of a withdraw request.
export {MARKUP};

// THE FOLDER. Every name handed to an adapter has already passed one of the patterns below; an adapter refuses any other name itself.
export type FolderItem={name:string;kind:'file'|'folder'|'other'};
// bytes is null when the file is larger than the limit asked for; size is always the size found.
export type FolderFile={size:number;bytes:Uint8Array|null};
export type ReplyName='RECEIPT.json'|'REFUSAL.json';
export interface RelayFolder{
 // The step folders under outbox, or the packet folders under one of them. A missing folder is an empty list.
 listOutbox(stepFolder?:string):Promise<FolderItem[]>;
 listPacket(stepFolder:string,packetFolder:string):Promise<FolderItem[]>;
 // One file of a packet as bytes with its size: CANDIDATE.json, CARD.json, RECEIPT.json, REFUSAL.json or the stored file. Null when there is no regular file by that name.
 openPacketFile(stepFolder:string,packetFolder:string,name:string,limit:number):Promise<FolderFile|null>;
 // GATE.json, replaced whole, atomically where the platform allows.
 writeGate(text:string):Promise<void>;
 // sources.json, replaced whole beside the gate. An adapter from before this release has no such method, and its relay writes no sources file.
 writeSources?(text:string):Promise<void>;
 // registrations.json, replaced whole beside the gate: the new commercials drafted through this one, and his word on each. Optional,
 // like sources.json: an adapter from before has none, and its relay writes no such file.
 writeRegistrations?(text:string):Promise<void>;
 writeReply(stepFolder:string,packetFolder:string,name:ReplyName,text:string):Promise<void>;
 listRequests():Promise<FolderItem[]>;
 openRequest(name:string,limit:number):Promise<FolderFile|null>;
 removeRequest(name:string):Promise<void>;
 // The answer to one reopen request, written whole beside it under the request's own name: reopen-<its id>.answer.json.
 writeAnswer(name:string,text:string):Promise<void>;
 listReadings():Promise<FolderItem[]>;
 openReading(name:string,limit:number):Promise<FolderFile|null>;
 // The acknowledgement files the session's tool leaves under seen. A missing folder is an empty list. Nothing is ever written there.
 listSeen():Promise<FolderItem[]>;
 openSeen(name:string,limit:number):Promise<FolderFile|null>;
 // guard/STATE.json, the small file the spend guard's hook keeps. Null when there is none. Nothing else under guard is ever opened, and nothing is written there.
 openGuardState(limit:number):Promise<FolderFile|null>;
 // The questions the session's tool leaves under asks, one file each. A missing folder is an empty list. Nothing is ever written there.
 listAsks():Promise<FolderItem[]>;
 openAsk(name:string,limit:number):Promise<FolderFile|null>;
}
const SHA=/^[a-f0-9]{64}$/,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,UUID4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/,VERSION_ID=/^[A-Za-z0-9-]{1,120}$/,PROJECT_ID=/^[a-z0-9][a-z0-9-]{0,99}$/;
export const NAMES={step_folder:/^(?:script|scene|voice|animatic|music|endcard|draft_cut|final|[A-Za-z0-9-]{1,100}_(?:frame|reference|clip))$/,packet_folder:/^[a-f0-9]{12}$/,stored:/^[a-f0-9]{64}\.[a-z0-9]{1,5}$/,request:/^(fresh|withdraw|reopen|plan|voicebatch|voiceauthorize|supersede|restore|act)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/,answer:/^(?:reopen|plan|voicebatch|voiceauthorize|supersede|restore|act)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.answer\.json$/,reading:/^[a-z0-9][a-z0-9_-]{1,39}\.json$/,seen:/^[A-Za-z0-9][A-Za-z0-9_-]{0,159}\.json$/,ask:/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/,shot:/^[A-Za-z0-9-]{1,100}$/,plain:/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/} as const;
// A folder name a reply may be written under: plain characters only, so it can never step out of the outbox.
export const plainName=(name:unknown):name is string=>typeof name==='string'&&NAMES.plain.test(name)&&!name.includes('..');
const folderOf=(step:string)=>step.replace(':','_');
// A decision's id as the Site gives it. The acknowledgement for it is a file named for it, with every character a browser will not take in
// a file name written as an underscore: a colon above all, which is in the id of every commercial but the pilot.
const DECISION_ID=/^[A-Za-z0-9][A-Za-z0-9:._-]{0,159}$/;
export const seenName=(decisionId:string)=>decisionId.replace(/[^A-Za-z0-9-]/g,'_')+'.json';

// THE SITE. Fifteen request shapes and no others. A packet supplies values for some fields; it never supplies a method, an address, a key or an action.
export type RequestKind='probe'|'gate'|'sources'|'registrations'|'receipt'|'register'|'bytes'|'withdraw_candidate'|'relay_account_reading'|'relay_carried'|'relay_seen'|'relay_card'|'relay_ask'|'relay_reopen'|'relay_plan'|'relay_voice_batch'|'relay_voice_authorization'|'relay_supersede'|'relay_restore'|'relay_bind'|'relay_act';
// What the check says about the spend guard in the folder: one of these four words, written here and nowhere else. on: the guard refuses and ran
// within five minutes. watch: it only watches and ran within five minutes. idle: its state file is older than that. none: no state file that reads as one.
export const GUARD_WORDS=['on','watch','idle','none'] as const;
export type GuardWord=typeof GUARD_WORDS[number];
export type SiteRequest={kind:RequestKind;method:'GET'|'POST'|'PUT';path:string;headers:Record<string,string>;body:string|Uint8Array|null};
// status 0: the Site could not be reached. json null: the answer was not a JSON object.
export type SiteReply={status:number;json:Record<string,unknown>|null};
// The signal is set when the relay stops waiting for this request: its time ran out, or the relay was stopped.
export interface SiteTransport{send(request:SiteRequest,signal?:AbortSignal):Promise<SiteReply>}
type Shape={method:SiteRequest['method'];query:readonly string[];action:string|null;body:readonly string[]|'bytes'|null;optional:readonly string[]};
const API='/api/production-line',WRITE=['project_id','mode','action','event_id'];
export const ALLOWED:Readonly<Record<RequestKind,Shape>>=Object.freeze({
 probe:{method:'GET',query:['project_id','probe','relay','guard'],action:null,body:null,optional:[]},
 gate:{method:'GET',query:['project_id','gate'],action:null,body:null,optional:[]},
 // The stored sources, read only: ids, hashes, kinds and links, written to tsdpl/sources.json beside the gate.
 sources:{method:'GET',query:['project_id','sources'],action:null,body:null,optional:[]},
 // The new commercials drafted through this one and his word on each, read only, written to tsdpl/registrations.json beside the gate.
 registrations:{method:'GET',query:['project_id','registrations'],action:null,body:null,optional:[]},
 receipt:{method:'GET',query:['project_id','request_id'],action:null,body:null,optional:[]},
 register:{method:'POST',query:['project_id'],action:'register',body:[...WRITE,'expected_revision','node_id','name','mime','sha256','size_bytes','duration_ms','candidate','reply'],optional:[]},
 bytes:{method:'PUT',query:['project_id','asset_id'],action:null,body:'bytes',optional:[]},
 withdraw_candidate:{method:'POST',query:['project_id'],action:'withdraw_candidate',body:[...WRITE,'expected_revision','version_id','sha256'],optional:['reason']},
 relay_account_reading:{method:'POST',query:['project_id'],action:'relay_account_reading',body:[...WRITE,'reading'],optional:[]},
 relay_carried:{method:'POST',query:['project_id'],action:'relay_carried',body:[...WRITE,'line_revision','read_at'],optional:[]},
 relay_seen:{method:'POST',query:['project_id'],action:'relay_seen',body:[...WRITE,'decision_ids','seen_at'],optional:[]},
 relay_voice_batch:{method:'POST',query:['project_id'],action:'relay_voice_batch',body:[...WRITE,'expected_revision','payload'],optional:[]},
 relay_voice_authorization:{method:'POST',query:['project_id'],action:'relay_voice_authorization',body:[...WRITE,'expected_revision','payload'],optional:[]},
 relay_reopen:{method:'POST',query:['project_id'],action:'relay_reopen',body:[...WRITE,'expected_revision','request_id','steps','his_words','said_at'],optional:[]},
 // A change to the shot list on the owner's word: the request's one ID, 1 to 12 changes, his words and when he said them.
 relay_plan:{method:'POST',query:['project_id'],action:'relay_plan',body:[...WRITE,'expected_revision','request_id','ops','his_words','said_at'],optional:['confirm_reset']},
 // Release B: a paid file recorded without being placed, and his own approval of a file restored on his words. Each carries its request's one ID.
 relay_supersede:{method:'POST',query:['project_id'],action:'relay_supersede',body:[...WRITE,'expected_revision','request_id','step','job','file','reason'],optional:[]},
 relay_restore:{method:'POST',query:['project_id'],action:'relay_restore',body:[...WRITE,'expected_revision','request_id','step','version_id','his_words','said_at'],optional:[]},
 relay_card:{method:'POST',query:['project_id'],action:'relay_card',body:[...WRITE,'expected_revision','shot_id','sha256','card','reply'],optional:[]},
 relay_ask:{method:'POST',query:['project_id'],action:'relay_ask',body:[...WRITE,'ask'],optional:[]},
 // A final offered with its assembly is bound to it by the relay, right after its bytes are stored. It decides nothing.
 relay_bind:{method:'POST',query:['project_id'],action:'relay_bind',body:[...WRITE,'expected_revision','version_id'],optional:[]},
 // An act of his page on his words in the session's own chat. The relay carries the session's request as it wrote it: the act,
 // its body, his words and when he said them. The Site unwraps it into the act and holds it to that act's rules. No approval is ever one of them.
 relay_act:{method:'POST',query:['project_id'],action:'relay_act',body:[...WRITE,'expected_revision','request_id','act','body','his_words','said_at'],optional:[]},
});
const isObj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const has=(o:object,key:string)=>Object.prototype.hasOwnProperty.call(o,key);
const sameSet=(a:readonly string[],b:readonly string[])=>a.length===b.length&&[...a].sort().join('\n')===[...b].sort().join('\n');
// Request ids the relay mints: the commercial's prefix, then r, then a token that says what is asked. p and 32 hex for a register,
// w and the request's own id for a withdrawal a session asked for, x and 32 hex for the relay's own clean-up, and 32 hex of a reading
// file's hash for a reading, g and 32 hex for a gate reported as carried, s and 32 hex for acknowledgements, c and 32 hex for a shot card
// and q and 32 hex for a question. No two kinds can be taken for one another: a reading's token is 32 characters and a card's is 33.
// Reopen uses o and its request UUID.
export const relayEventId=(projectId:string,token:string)=>projectId+':r:'+token;
const sha256Hex=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes as BufferSource)),b=>b.toString(16).padStart(2,'0')).join('');
// The two ways the Site may place a version beside its step and away from his decision: held back under his likeness gate, or as one option of a set.
export type Beside='held_back'|'alternate';
const besideOf=(v:unknown):Beside|null=>v==='held_back'||v==='alternate'?v:null;
// A register is named for what it places: the packet, the step and the file together. The same packet id at another step, or with other
// bytes, is another request, so a receipt saved for one can never answer for the other.
export const registerToken=async(packet:{packet_id:string;step:string;file:{sha256:string}},hash:(bytes:Uint8Array)=>Promise<string>=sha256Hex)=>'p'+(await hash(new TextEncoder().encode(JSON.stringify([packet.packet_id,packet.step,packet.file.sha256])))).slice(0,32);
// A card is named for the packet, the shot and the card's own hash together, as a register is named for its file.
export const cardToken=async(card:{packet_id:string;shot_id:string;sha256:string},hash:(bytes:Uint8Array)=>Promise<string>=sha256Hex)=>'c'+(await hash(new TextEncoder().encode(JSON.stringify([card.packet_id,card.shot_id,card.sha256])))).slice(0,32);
// The last check before anything leaves: the request must be one of the sixteen shapes, for this commercial, with exactly its own fields.
// The two delivery reports are also held to their values here: one whole revision and a time, or at most fifty decision ids and a time.
// So are the check's guard word, a card's shot, hash and reply form, and a question's own id.
// So is a reopen: the one ID its request has, 1 to 12 steps each named once and never the full cut, his words as one plain line, and the time he said them.
export function permitted(request:SiteRequest,projectId:string):boolean{
 const shape=has(ALLOWED,request.kind)?ALLOWED[request.kind]:null;if(!shape||request.method!==shape.method||typeof request.path!=='string'||!request.path.startsWith(API+'?'))return false;
 const query=new URLSearchParams(request.path.slice(API.length+1)),names=[...query.keys()],own=relayEventId(projectId,'');
 if(!sameSet(names,shape.query)||query.get('project_id')!==projectId)return false;
 if(request.kind==='probe'&&(query.get('probe')!=='1'||query.get('relay')!=='1'||!(GUARD_WORDS as readonly string[]).includes(query.get('guard')||'')))return false;
 if(request.kind==='gate'&&query.get('gate')!=='1')return false;
 if(request.kind==='sources'&&query.get('sources')!=='1')return false;
 if(request.kind==='receipt'&&!(query.get('request_id')||'').startsWith(own))return false;
 if(shape.method==='GET')return request.body===null&&Object.keys(request.headers).length===0;
 if(shape.body==='bytes')return request.body instanceof Uint8Array&&sameSet(Object.keys(request.headers),['Content-Type','X-TSDPL-Mode'])&&request.headers['X-TSDPL-Mode']==='pilot'&&VERSION_ID.test(query.get('asset_id')||'');
 if(typeof request.body!=='string'||!sameSet(Object.keys(request.headers),['Content-Type'])||request.headers['Content-Type']!=='application/json')return false;
 let body:unknown;try{body=JSON.parse(request.body);}catch{return false;}
 if(!isObj(body)||!shape.body)return false;const keys=Object.keys(body),required=shape.body;
 if(!(required.every(k=>keys.includes(k))&&keys.every(k=>required.includes(k)||shape.optional.includes(k))&&body.action===shape.action&&body.mode==='pilot'&&body.project_id===projectId&&typeof body.event_id==='string'&&body.event_id.startsWith(own)&&body.event_id.length>own.length&&body.event_id.length<=160))return false;
 if(request.kind==='relay_carried')return typeof body.line_revision==='number'&&Number.isSafeInteger(body.line_revision)&&body.line_revision>=0&&isTime(body.read_at);
 if(request.kind==='relay_seen'){const ids=body.decision_ids;return Array.isArray(ids)&&ids.length>=1&&ids.length<=RELAY.seen_ids&&ids.every(id=>typeof id==='string'&&DECISION_ID.test(id))&&new Set(ids).size===ids.length&&isTime(body.seen_at);}
 if(request.kind==='relay_voice_batch'||request.kind==='relay_voice_authorization')return typeof body.event_id==='string'&&new RegExp('^'+projectId+':r:'+(request.kind==='relay_voice_batch'?'v':'a')+'[0-9a-f-]{36}$').test(body.event_id)&&Number.isSafeInteger(body.expected_revision)&&(request.kind==='relay_voice_batch'?voiceOperationSchema:voiceOwnerRequestSchema).safeParse(body.payload).success;
 if(request.kind==='relay_reopen'){const steps=body.steps;return typeof body.request_id==='string'&&UUID.test(body.request_id)&&body.event_id===relayEventId(projectId,'o'+body.request_id)&&typeof body.expected_revision==='number'&&Number.isSafeInteger(body.expected_revision)&&body.expected_revision>=0&&reopenSteps(steps)&&wordsProblem(body.his_words)===null&&isTime(body.said_at);}
 if(request.kind==='relay_plan')return (!has(body,'confirm_reset')||body.confirm_reset===true)&&typeof body.request_id==='string'&&UUID.test(body.request_id)&&body.event_id===relayEventId(projectId,'n'+body.request_id)&&typeof body.expected_revision==='number'&&Number.isSafeInteger(body.expected_revision)&&body.expected_revision>=0&&'ops' in readPlanOps(body.ops)&&wordsProblem(body.his_words)===null&&isTime(body.said_at);
 if(request.kind==='relay_supersede')return typeof body.request_id==='string'&&UUID.test(body.request_id)&&body.event_id===supersedeEventId(projectId,body.request_id)&&typeof body.expected_revision==='number'&&Number.isSafeInteger(body.expected_revision)&&body.expected_revision>=0&&'step' in readSuperseded(body.step,body.job,body.file,body.reason);
 if(request.kind==='relay_act')return typeof body.expected_revision==='number'&&Number.isSafeInteger(body.expected_revision)&&body.expected_revision>=0&&body.event_id===actEventId(projectId,String(body.request_id))&&!actFaults({request_id:body.request_id,act:body.act,body:body.body,his_words:body.his_words,said_at:body.said_at},Date.now()).length;
 if(request.kind==='relay_restore')return typeof body.request_id==='string'&&UUID.test(body.request_id)&&body.event_id===restoreEventId(projectId,body.request_id)&&typeof body.expected_revision==='number'&&Number.isSafeInteger(body.expected_revision)&&body.expected_revision>=0&&typeof body.step==='string'&&STEP_ID.test(body.step)&&typeof body.version_id==='string'&&/^[A-Za-z0-9-]{1,120}$/.test(body.version_id)&&wordsProblem(body.his_words)===null&&isTime(body.said_at);
 if(request.kind==='relay_card')return typeof body.expected_revision==='number'&&Number.isSafeInteger(body.expected_revision)&&body.expected_revision>=0&&typeof body.shot_id==='string'&&NAMES.shot.test(body.shot_id)&&typeof body.sha256==='string'&&SHA.test(body.sha256)&&isObj(body.card)&&body.reply==='receipt';
 if(request.kind==='relay_ask')return isObj(body.ask)&&typeof body.ask.ask_id==='string'&&UUID.test(body.ask.ask_id)&&body.ask.project_id===projectId;
 return true;
}
type Stored={name:string;stored_as:string;sha256:string;size_bytes:number;mime:string};
export type Packet={key:string;step_folder:string;packet_folder:string;packet_id:string;step:string;created_at:string;file:Stored;candidate:Candidate};
// A shot card as it lies in the outbox: the folder it is in, the shot it is for, its own hash and its body, rebuilt field by field.
export type CardBody=Record<string,unknown>;
export type CardPacket={key:string;step_folder:string;packet_folder:string;packet_id:string;shot_id:string;step:string;created_at:string;sha256:string;card:CardBody};
// A question as the session's tool wrote it. The file is carried whole, each field rebuilt.
export type AskChoice={key:string;label:string;note:string};
export type AskFile={format:typeof ASK_FORMAT;ask_id:string;project_id:string;step:string|null;question:string;choices:AskChoice[];recommended:string|null;created_at:string;session:string};
type Withdraw={name:string;id:string;step:string;sha256:string;packet_id:string;version_id:string|null;reason:string|null};
// One reopen request a session wrote: its own id, the steps, the owner's words as the session quoted them, when he said them and when the request was written.
type Reopen={name:string;id:string;steps:string[];his_words:string;said_at:string;created_at:number};
type AnswerStep={step:string;outcome:'reopened'|'already_open'|'refused';reason:string;saved?:ReopenSaved};
// One shot-list request a session wrote: its own id, the changes, the owner's words as the session quoted them, and when.
type PlanAsked={name:string;id:string;ops:PlanOp[];his_words:string;said_at:string;created_at:number;confirm_reset?:true};
type PlanAnswerOp={op:string;shot_id:string;outcome:'done'|'refused';reason:string};
// The steps of a reopen: 1 to 12 step ids, each once. The full cut is never among them: the Site refuses it too, and the relay does not carry the ask at all.
const reopenSteps=(v:unknown):v is string[]=>Array.isArray(v)&&v.length>=1&&v.length<=REOPEN_LIMITS.steps&&v.every(step=>typeof step==='string'&&STEP_ID.test(step)&&step!=='final')&&new Set(v).size===v.length;
const at=(projectId:string,query:Record<string,string>)=>API+'?'+new URLSearchParams({project_id:projectId,...query});
const get=(kind:RequestKind,projectId:string,query:Record<string,string>):SiteRequest=>({kind,method:'GET',path:at(projectId,query),headers:{},body:null});
const post=(kind:RequestKind,projectId:string,body:Record<string,unknown>):SiteRequest=>({kind,method:'POST',path:at(projectId,{}),headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
// One builder per shape, each written out field by field. The action is a word written in this file. No value from the folder can become one.
const build={
 probe:(p:string,guard:GuardWord)=>get('probe',p,{probe:'1',relay:'1',guard}),
 gate:(p:string)=>get('gate',p,{gate:'1'}),
 sources:(p:string)=>get('sources',p,{sources:'1'}),
 registrations:(p:string)=>get('registrations',p,{registrations:'1'}),
 receipt:(p:string,requestId:string)=>get('receipt',p,{request_id:requestId}),
 register:(p:string,id:string,packet:Packet,revision:number,duration:number|null)=>post('register',p,{project_id:p,mode:'pilot',action:'register',event_id:id,expected_revision:revision,node_id:packet.step,name:packet.file.name,mime:packet.file.mime,sha256:packet.file.sha256,size_bytes:packet.file.size_bytes,duration_ms:duration,candidate:packet.candidate,reply:'receipt'}),
 bytes:(p:string,assetId:string,mime:string,bytes:Uint8Array):SiteRequest=>({kind:'bytes',method:'PUT',path:at(p,{asset_id:assetId}),headers:{'Content-Type':mime,'X-TSDPL-Mode':'pilot'},body:bytes}),
 act:(p:string,asked:ActRequest,revision:number)=>post('relay_act',p,{project_id:p,mode:'pilot',action:'relay_act',event_id:actEventId(p,asked.id),expected_revision:revision,request_id:asked.id,act:asked.act,body:asked.body,his_words:asked.his_words,said_at:asked.said_at}),
 bind:(p:string,id:string,versionId:string,revision:number)=>post('relay_bind',p,{project_id:p,mode:'pilot',action:'relay_bind',event_id:id,expected_revision:revision,version_id:versionId}),
 withdraw:(p:string,token:string,revision:number,versionId:string,sha256:string,reason:string|null)=>post('withdraw_candidate',p,{project_id:p,mode:'pilot',action:'withdraw_candidate',event_id:relayEventId(p,token),expected_revision:revision,version_id:versionId,sha256,...(reason?{reason}:{})}),
 reading:(p:string,token:string,reading:Reading)=>post('relay_account_reading',p,{project_id:p,mode:'pilot',action:'relay_account_reading',event_id:relayEventId(p,token),reading:{account_id:reading.account_id,credits:{amount_minor:reading.credits.amount_minor,scale:reading.credits.scale},...(reading.plan?{plan:reading.plan}:{}),observed_at:reading.observed_at,reported_by:reading.reported_by,source:reading.source}}),
 carried:(p:string,token:string,revision:number,readAt:string)=>post('relay_carried',p,{project_id:p,mode:'pilot',action:'relay_carried',event_id:relayEventId(p,token),line_revision:revision,read_at:readAt}),
 seen:(p:string,token:string,decisionIds:string[],seenAt:string)=>post('relay_seen',p,{project_id:p,mode:'pilot',action:'relay_seen',event_id:relayEventId(p,token),decision_ids:[...decisionIds],seen_at:seenAt}),
 voicebatch:(p:string,id:string,payload:unknown,revision:number,owner:boolean)=>post(owner?'relay_voice_authorization':'relay_voice_batch',p,{project_id:p,mode:'pilot',action:owner?'relay_voice_authorization':'relay_voice_batch',event_id:relayEventId(p,(owner?'a':'v')+id),expected_revision:revision,payload}),
 plan:(p:string,asked:PlanAsked,revision:number)=>post('relay_plan',p,{project_id:p,mode:'pilot',action:'relay_plan',event_id:relayEventId(p,'n'+asked.id),expected_revision:revision,request_id:asked.id,ops:asked.ops.map(op=>({...op})),his_words:asked.his_words,said_at:asked.said_at,...(asked.confirm_reset?{confirm_reset:true}:{})}),
 reopen:(p:string,asked:Reopen,revision:number)=>post('relay_reopen',p,{project_id:p,mode:'pilot',action:'relay_reopen',event_id:relayEventId(p,'o'+asked.id),expected_revision:revision,request_id:asked.id,steps:[...asked.steps],his_words:asked.his_words,said_at:asked.said_at}),
 supersede:(p:string,asked:SupersedeRequest,revision:number)=>post('relay_supersede',p,{project_id:p,mode:'pilot',action:'relay_supersede',event_id:supersedeEventId(p,asked.request_id),expected_revision:revision,request_id:asked.request_id,step:asked.step,job:{...asked.job,charge:{...asked.job.charge}},file:{...asked.file},reason:asked.reason}),
 restore:(p:string,asked:RestoreRequest,revision:number)=>post('relay_restore',p,{project_id:p,mode:'pilot',action:'relay_restore',event_id:restoreEventId(p,asked.request_id),expected_revision:revision,request_id:asked.request_id,step:asked.step,version_id:asked.version_id,his_words:asked.his_words,said_at:asked.said_at}),
 card:(p:string,id:string,card:CardPacket,revision:number)=>post('relay_card',p,{project_id:p,mode:'pilot',action:'relay_card',event_id:id,expected_revision:revision,shot_id:card.shot_id,sha256:card.sha256,card:card.card,reply:'receipt'}),
 ask:(p:string,token:string,ask:AskFile)=>post('relay_ask',p,{project_id:p,mode:'pilot',action:'relay_ask',event_id:relayEventId(p,token),ask:{format:ASK_FORMAT,ask_id:ask.ask_id,project_id:ask.project_id,step:ask.step,question:ask.question,choices:ask.choices.map(choice=>({key:choice.key,label:choice.label,note:choice.note})),recommended:ask.recommended,created_at:ask.created_at,session:ask.session}}),
};

// PACKETS. Strict reading: exact keys, bounded values, this commercial, this step folder, a name that is its own file's hash.
const shown=(keys:string[])=>keys.map(k=>/^[\w-]{1,40}$/.test(k)?k:'a name that cannot be shown').slice(0,8).join(', ');
function shape(value:unknown,what:string,keys:string[],reasons:string[]):Record<string,unknown>|null{
 if(!isObj(value)){reasons.push(what+' is not a JSON object');return null;}
 const extra=Object.keys(value).filter(k=>!keys.includes(k)),missing=keys.filter(k=>!has(value,k));
 if(extra.length)reasons.push(what+' carries '+(extra.length===1?'a field that is':'fields that are')+' not part of a packet: '+shown(extra));
 if(missing.length)reasons.push(what+' is missing '+missing.join(', '));
 return extra.length||missing.length?null:value;
}
function parseJson(bytes:Uint8Array):unknown{try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{return undefined;}}
const isTime=(v:unknown):v is string=>typeof v==='string'&&ISO.test(v)&&Number.isFinite(Date.parse(v));
const oneLine=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&v===v.trim()&&!unprintable(v)&&!unsafeText(v,max);
// Every free-text field of a packet, with where it sits, for the markup rule.
function freeText(file:Stored,c:Candidate):[string,string][]{
 return [['file.name',file.name],['candidate.produced_by',c.produced_by],...(c.job?[['candidate.job.account_ref',c.job.account_ref],['candidate.job.model',c.job.model]] as [string,string][]:[]),...c.unlocks.map((u,i):[string,string]=>[`candidate.unlocks.${i}.label`,u.label]),...c.checks.flatMap((k,i):[string,string][]=>[[`candidate.checks.${i}.name`,k.name],[`candidate.checks.${i}.result`,k.result],[`candidate.checks.${i}.could_perceive`,k.could_perceive],[`candidate.checks.${i}.could_not_perceive`,k.could_not_perceive]]),...c.open_questions.map((q,i):[string,string]=>[`candidate.open_questions.${i}`,q])];
}
// What a refusal may repeat from a packet it could not accept: only an id and a hash that have the right form.
export type Echo={packet_id:string;sha256:string};
const echoOf=(raw:unknown):Echo=>{const o=isObj(raw)?raw:{},file=isObj(o.file)?o.file:{};return {packet_id:typeof o.packet_id==='string'&&UUID.test(o.packet_id)?o.packet_id:'',sha256:typeof file.sha256==='string'&&SHA.test(file.sha256)?file.sha256:''};};
// Take 3 a candidate is read with is the application's own, validateCandidate. It is handed in so that a test can stand in for it.
export type CandidateRule=(raw:unknown)=>{candidate:Candidate|null;errors:string[]};
export function readPacket(raw:unknown,where:{project_id:string;step_folder:string;packet_folder:string},rule:CandidateRule=validateCandidate):{packet:Packet|null;reasons:string[];echo:Echo}{
 const reasons:string[]=[],echo=echoOf(raw),o=shape(raw,'CANDIDATE.json',['format','packet_id','project_id','step','created_at','file','candidate'],reasons);
 if(!o)return {packet:null,reasons,echo};
 if(o.format!=='tsdpl-candidate.v1')reasons.push('Unsupported packet format. This relay reads tsdpl-candidate.v1');
 if(typeof o.packet_id!=='string'||!UUID4.test(o.packet_id))reasons.push('The packet id is not a version 4 UUID');
 if(o.project_id!==where.project_id)reasons.push('This packet names another commercial. This folder is bound to '+where.project_id);
 if(typeof o.step!=='string'||!STEP_ID.test(o.step))reasons.push('The step is not a step id');
 else if(folderOf(o.step)!==where.step_folder)reasons.push('The packet sits in the folder of another step');
 if(!isTime(o.created_at))reasons.push('created_at is not an ISO time with its zone');
 const f=shape(o.file,'file',['name','stored_as','sha256','size_bytes','mime'],reasons);let file:Stored|null=null;
 if(f){
  const {name,stored_as,sha256,size_bytes,mime}=f,before=reasons.length;
  if(typeof sha256!=='string'||!SHA.test(sha256))reasons.push('file.sha256 is not a SHA-256');
  else if(sha256.slice(0,12)!==where.packet_folder)reasons.push('The packet folder is not named by the first 12 characters of the SHA-256 of its file');
  if(typeof stored_as!=='string'||!NAMES.stored.test(stored_as)||stored_as.slice(0,64)!==sha256)reasons.push('file.stored_as is not the SHA-256 of the file followed by its extension');
  if(typeof size_bytes!=='number'||!Number.isSafeInteger(size_bytes)||size_bytes<1)reasons.push('file.size_bytes is not a whole number of bytes above zero');
  else if(size_bytes>RELAY.file_bytes)reasons.push('The file is larger than 100 MB');
  if(typeof mime!=='string'||typeof stored_as!=='string'||!mime||mime!==sourceMime(stored_as))reasons.push('file.mime is not the type its extension says');
  if(!oneLine(name,240)||/[\\/]/.test(name)||name==='.'||name==='..')reasons.push('file.name is not a plain file name of at most 240 characters');
  if(reasons.length===before)file={name:name as string,stored_as:stored_as as string,sha256:sha256 as string,size_bytes:size_bytes as number,mime:mime as string};
 }
 const checked=rule(o.candidate);
 if(!checked.candidate)reasons.push(...checked.errors.map(e=>e.startsWith('candidate')?e:'candidate.'+e));
 if(file&&checked.candidate)for(const [path,text] of freeText(file,checked.candidate))if(MARKUP.test(text))reasons.push(path+': use plain words with no markup');
 if(reasons.length||!file||!checked.candidate)return {packet:null,reasons:reasons.slice(0,20),echo};
 return {packet:{key:where.step_folder+'/'+where.packet_folder,step_folder:where.step_folder,packet_folder:where.packet_folder,packet_id:o.packet_id as string,step:o.step as string,created_at:o.created_at as string,file,candidate:checked.candidate},reasons:[],echo};
}
// A REOPEN REQUEST. Strict reading: exact keys, its own name, 1 to 12 steps and never the full cut, his words as one plain line, two times and a plain label.
// It is the one request that is always answered in writing. `refuse` gives the reasons, and the steps that could be read so the answer can name them.
const REOPEN_KEYS=['format','kind','request_id','project_id','steps','his_words','said_at','created_at','session'];
export function readReopen(raw:unknown,name:string,projectId:string):{reopen:Reopen}|{refuse:string[];steps:string[]}{
 const id=NAMES.request.exec(name)?.[2]||'',named=(v:unknown)=>Array.isArray(v)?[...new Set(v.filter((step):step is string=>typeof step==='string'&&STEP_ID.test(step)))].slice(0,REOPEN_LIMITS.steps):[];
 if(!isObj(raw))return {refuse:['The request file is not a JSON object'],steps:[]};
 const extra=Object.keys(raw).filter(k=>!REOPEN_KEYS.includes(k)),missing=REOPEN_KEYS.filter(k=>!has(raw,k)),reasons:string[]=[],steps=named(raw.steps);
 if(extra.length)reasons.push('The request carries '+(extra.length===1?'a field that is':'fields that are')+' not part of a reopen request: '+shown(extra));
 if(missing.length)reasons.push('The request is missing '+missing.join(', '));
 if(reasons.length)return {refuse:reasons,steps};
 if(raw.format!==REOPEN_FORMAT||raw.kind!=='reopen')reasons.push('Unsupported request. This relay reads a '+REOPEN_FORMAT+' request of the kind reopen');
 if(raw.request_id!==id||!UUID.test(id))reasons.push('The request is not named for its own id');
 if(Array.isArray(raw.steps)&&raw.steps.includes('final'))reasons.push('The full cut is never reopened this way. He requests changes on it himself, on the page');
 else if(!reopenSteps(raw.steps))reasons.push('steps is not a list of 1 to '+REOPEN_LIMITS.steps+' step ids, each named once');
 const fault=wordsProblem(raw.his_words);if(fault)reasons.push('his_words: '+fault);
 if(!isTime(raw.said_at))reasons.push('said_at is not an ISO time with its zone');
 if(!isTime(raw.created_at))reasons.push('created_at is not an ISO time with its zone');
 if(!oneLine(raw.session,60)||MARKUP.test(raw.session))reasons.push('session is not a plain label of at most 60 characters');
 if(reasons.length)return {refuse:reasons,steps};
 if(raw.project_id!==projectId)return {refuse:['This request names another commercial. This folder is bound to '+projectId],steps};
 return {reopen:{name,id,steps:[...raw.steps as string[]],his_words:raw.his_words as string,said_at:raw.said_at as string,created_at:Date.parse(raw.created_at as string)}};
}
// A SHOT-LIST REQUEST. Strict reading, as for a reopen: exact keys, its own name, 1 to 12 changes read by the shared rule, his words
// as one plain line, two times and a plain label. It is always answered in writing; `refuse` gives the reasons and the shots that could be read.
// confirm_reset may be there, and only as true: the session's word that he wants the change although approvals of his would wait on him again.
const PLAN_KEYS=['format','kind','request_id','project_id','ops','his_words','said_at','created_at','session'],PLAN_OPTIONAL=['confirm_reset'];
export function readPlanRequest(raw:unknown,name:string,projectId:string):{plan:PlanAsked}|{refuse:string[];shots:string[]}{
 const id=NAMES.request.exec(name)?.[2]||'',named=(v:unknown)=>Array.isArray(v)?[...new Set(v.filter(isObj).map(o=>o.shot_id).filter((x):x is string=>typeof x==='string'&&NAMES.shot.test(x)))].slice(0,PLAN_LIMITS.ops):[];
 if(!isObj(raw))return {refuse:['The request file is not a JSON object'],shots:[]};
 const extra=Object.keys(raw).filter(k=>!PLAN_KEYS.includes(k)&&!PLAN_OPTIONAL.includes(k)),missing=PLAN_KEYS.filter(k=>!has(raw,k)),reasons:string[]=[],shots=named(raw.ops);
 if(extra.length)reasons.push('The request carries '+(extra.length===1?'a field that is':'fields that are')+' not part of a shot-list request: '+shown(extra));
 if(missing.length)reasons.push('The request is missing '+missing.join(', '));
 if(reasons.length)return {refuse:reasons,shots};
 if(raw.format!==PLAN_FORMAT||raw.kind!=='plan')reasons.push('Unsupported request. This relay reads a '+PLAN_FORMAT+' request of the kind plan');
 if(raw.request_id!==id||!UUID.test(id))reasons.push('The request is not named for its own id');
 const ops=readPlanOps(raw.ops);if('problem' in ops)reasons.push(ops.problem);
 const fault=wordsProblem(raw.his_words);if(fault)reasons.push('his_words: '+fault);
 if(!isTime(raw.said_at))reasons.push('said_at is not an ISO time with its zone');
 if(!isTime(raw.created_at))reasons.push('created_at is not an ISO time with its zone');
 if(!oneLine(raw.session,60)||MARKUP.test(raw.session))reasons.push('session is not a plain label of at most 60 characters');
 if(has(raw,'confirm_reset')&&raw.confirm_reset!==true)reasons.push('confirm_reset is true or left out');
 if(reasons.length||!('ops' in ops))return {refuse:reasons,shots};
 if(raw.project_id!==projectId)return {refuse:['This request names another commercial. This folder is bound to '+projectId],shots};
 return {plan:{name,id,ops:ops.ops,his_words:raw.his_words as string,said_at:raw.said_at as string,created_at:Date.parse(raw.created_at as string),...(raw.confirm_reset===true?{confirm_reset:true as const}:{})}};
}
// SHOT CARDS. A card is the session's plan for one shot, sent before any still is bought: words and one fixed camera word, never a file. Strict reading
// of CARD.json: exact keys, this commercial, the reference folder of its own shot, and a folder named by the first 12 characters of the card's own hash.
// The body is read here against the written format, key by key, and rebuilt, so nothing a session added can ride along. A key the format does not have,
// a value of the wrong kind, text over its length, markup, a link, a path and a character that draws nothing are refused here and nothing is sent. A key
// that is absent is left for the Site to name: the Site reads the card again with the application's own rule and is the one that says a card is complete.
export const CARD_FORMAT='tsdpl-card.v1',CARD_RECEIPT='tsdpl-card-receipt.v1',ASK_FORMAT='tsdpl-ask.v1',GUARD_FORMAT='tsdpl-guard.v1';
const CAMERA_SIDES=['front','subject_left','subject_right','behind','over_left_shoulder','over_right_shoulder','top_down','low_angle','other'],UNSAFE='use plain words without URLs, local paths or access credentials';
// The canonical form of a card: its keys sorted at every depth, nothing between the parts, as UTF-8. A card's hash is the SHA-256 of that form.
const sorted=(v:unknown):unknown=>Array.isArray(v)?v.map(sorted):isObj(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
export const canonicalCard=(card:CardBody)=>JSON.stringify(sorted(card));
type Reader=(v:unknown,path:string)=>unknown;
export function readCardBody(raw:unknown):{card:CardBody|null;reasons:string[]}{
 const reasons:string[]=[],bad=(path:string,why:string)=>{if(reasons.length<20)reasons.push((path?'card.'+path:'card')+': '+why);};
 const keys=(v:unknown,path:string,allowed:string[]):Record<string,unknown>|null=>{if(!isObj(v)){bad(path,'use an object');return null;}const extra=Object.keys(v).filter(k=>!allowed.includes(k));if(extra.length){bad(path,(extra.length===1?'a field that is':'fields that are')+' not part of a card: '+shown(extra));return null;}return v;};
 const screened=(v:string,path:string,max:number)=>{if(unsafeText(v,max)){bad(path,UNSAFE);return '';}if(MARKUP.test(v)){bad(path,'use plain words with no markup');return '';}return v;};
 const line=(min:number,max:number):Reader=>(v,path)=>{if(typeof v!=='string'||v.length<min||v.length>max||v!==v.trim()||unprintable(v)){bad(path,(min?'use '+min+' to '+max:'use at most '+max)+' characters on one line, with no space at either end');return '';}return screened(v,path,max);};
 // The prompt alone may hold line breaks. Nothing else that draws nothing is taken there either.
 const prose=(max:number):Reader=>(v,path)=>{if(typeof v!=='string'||!v.trim()||v.length>max||unprintable(v.replace(/[\n\r\t]/g,' '))){bad(path,'use 1 to '+max+' characters; line breaks are allowed');return '';}return screened(v,path,max);};
 const num=(min:number,max:number):Reader=>(v,path)=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max){bad(path,'use a whole number, '+min+' to '+max);return min;}return v;};
 const token=(fits:(v:string)=>boolean,what:string):Reader=>(v,path)=>{if(typeof v!=='string'||!fits(v)){bad(path,'use '+what);return '';}return v;};
 const many=(max:number,each:Reader):Reader=>(v,path)=>{if(!Array.isArray(v)){bad(path,'use a list');return [];}if(v.length>max){bad(path,'list at most '+max);return [];}return v.map((item,i)=>each(item,path+'.'+i));};
 const part=(readers:Record<string,Reader>):Reader=>(v,path)=>{const o=keys(v,path,Object.keys(readers)),out:Record<string,unknown>={};if(o)for(const key of Object.keys(readers))if(has(o,key))out[key]=readers[key](o[key],path?path+'.'+key:key);return out;};
 const orNull=(read:Reader):Reader=>(v,path)=>v===null?null:read(v,path),answer=part({n:num(1,1e6),how:line(1,100)});
 const card=part({produced_by:line(1,60),says:line(0,600),does:line(1,400),framing:line(1,160),camera:part({side:token(v=>CAMERA_SIDES.includes(v),'one of the fixed camera sides'),words:line(0,160)}),lens:line(0,80),hidden:many(4,part({what:line(1,160),why:line(1,240)})),then:line(0,240),
  people:many(4,line(1,60)),risks:many(6,line(1,200)),prompt:part({model:line(1,120),text:prose(4000)}),stills:num(1,3),quote:orNull(part({amount_minor:num(0,1e12),scale:num(0,6),unit:token(v=>/^[A-Z][A-Z0-9_]{1,19}$/.test(v),'a unit such as HF')})),
  lessons:part({followed:many(24,answer),not_followed:many(24,answer),na:many(24,num(1,1e6))}),revises:orNull(part({sha256:token(v=>SHA.test(v),'the SHA-256 of the card this one replaces'),changed:line(1,300),addresses_note_ids:many(20,token(v=>UUID.test(v),'a note id from the gate file'))})),
  questions:many(4,line(1,300)),gate_seen:orNull(part({line_revision:num(0,Number.MAX_SAFE_INTEGER),plan_version:num(0,Number.MAX_SAFE_INTEGER),checked_at:token(v=>isTime(v),'an ISO time with its zone')}))})(raw,'') as CardBody;
 if(!reasons.length&&new TextEncoder().encode(canonicalCard(card)).byteLength>RELAY.card_bytes)bad('','the card is larger than '+RELAY.card_bytes+' bytes');
 return reasons.length?{card:null,reasons}:{card,reasons};
}
// Take 3 a card's body is read with and the hash it is named by. The relay's own are above. The application's rule can be handed in their place.
export type CardRule={read(raw:unknown):{card:CardBody|null;errors:string[]};hash(card:CardBody):Promise<string>};
const cardEcho=(raw:unknown):Echo=>{const o=isObj(raw)?raw:{};return {packet_id:typeof o.packet_id==='string'&&UUID.test(o.packet_id)?o.packet_id:'',sha256:typeof o.sha256==='string'&&SHA.test(o.sha256)?o.sha256:''};};
export async function readCard(raw:unknown,where:{project_id:string;step_folder:string;packet_folder:string},rule:CardRule):Promise<{card:CardPacket|null;reasons:string[];echo:Echo}>{
 const reasons:string[]=[],echo=cardEcho(raw),o=shape(raw,'CARD.json',['format','packet_id','project_id','shot_id','created_at','sha256','card'],reasons);
 if(!o)return {card:null,reasons,echo};
 const {format,packet_id,project_id,shot_id,created_at,sha256}=o;
 if(format!==CARD_FORMAT)reasons.push('Unsupported card format. This relay reads '+CARD_FORMAT);
 if(typeof packet_id!=='string'||!UUID4.test(packet_id))reasons.push('The packet id is not a version 4 UUID');
 if(project_id!==where.project_id)reasons.push('This card names another commercial. This folder is bound to '+where.project_id);
 if(typeof shot_id!=='string'||!NAMES.shot.test(shot_id))reasons.push('shot_id is not the id of a shot');
 else if(shot_id+'_reference'!==where.step_folder)reasons.push('A card goes in the reference folder of its own shot, and this one sits in another folder');
 if(!isTime(created_at))reasons.push('created_at is not an ISO time with its zone');
 const named=typeof sha256==='string'&&SHA.test(sha256);
 if(!named)reasons.push('sha256 is not a SHA-256');
 else if(sha256.slice(0,12)!==where.packet_folder)reasons.push('The packet folder is not named by the first 12 characters of the SHA-256 of its card');
 const read=rule.read(o.card);
 if(!read.card)reasons.push(...read.errors.map(e=>e.startsWith('card')?e:'card.'+e));
 else if(named&&await rule.hash(read.card)!==sha256)reasons.push('The card differs from the SHA-256 in its name and in the packet');
 if(reasons.length||!read.card)return {card:null,reasons:reasons.slice(0,20),echo};
 return {card:{key:where.step_folder+'/'+where.packet_folder,step_folder:where.step_folder,packet_folder:where.packet_folder,packet_id:packet_id as string,shot_id:shot_id as string,step:shot_id+':reference',created_at:created_at as string,sha256:sha256 as string,card:read.card},reasons:[],echo};
}
// QUESTIONS. The session's tool leaves one small file for each question it has for the owner: the question, two or three choices and nothing else. Strict
// reading: exact keys, this commercial, a file named for the question's own id, plain words on one line. `other` is a file written for another commercial.
// A question is the session's words and his answer to it is his own tap on his own page: nothing here can answer one.
const CHOICE_KEYS=Object.keys({key:0,label:0,note:0}),plain=(v:unknown,max:number):v is string=>oneLine(v,max)&&!MARKUP.test(v);
export function readAsk(raw:unknown,name:string,projectId:string):{ask:AskFile}|{other:true}|{reasons:string[]}{
 if(!isObj(raw))return {reasons:['The file is not a JSON object']};
 const keys=['format','ask_id','project_id','step','question','choices','recommended','created_at','session'],extra=Object.keys(raw).filter(k=>!keys.includes(k)),missing=keys.filter(k=>!has(raw,k)),reasons:string[]=[];
 if(extra.length)reasons.push('The file carries '+(extra.length===1?'a field that is':'fields that are')+' not part of a question: '+shown(extra));
 if(missing.length)reasons.push('The file is missing '+missing.join(', '));
 if(reasons.length)return {reasons};
 const {format,ask_id,project_id,step,question,choices,recommended,created_at,session}=raw,picked:AskChoice[]=[];
 if(format!==ASK_FORMAT)reasons.push('Unsupported format. This relay reads '+ASK_FORMAT);
 if(typeof ask_id!=='string'||!UUID.test(ask_id))reasons.push('ask_id is not a UUID');
 else if(ask_id+'.json'!==name)reasons.push('The file is not named for the question it holds');
 if(!(step===null||(typeof step==='string'&&STEP_ID.test(step))))reasons.push('The step is not a step id');
 if(!plain(question,300))reasons.push('question: use 1 to 300 characters of plain words on one line');
 if(!Array.isArray(choices)||choices.length<2||choices.length>3)reasons.push('choices: give two or three');
 else choices.forEach((item,i)=>{
  const c=isObj(item)&&sameSet(Object.keys(item),CHOICE_KEYS)?item:null,key='abc'[i];
  if(!c||c.key!==key||!plain(c.label,80)||!(c.note===''||plain(c.note,120)))reasons.push('choices.'+i+': use the key '+key+', a label of 1 to 80 characters and a line of at most 120 beside it, in plain words');
  else picked.push({key,label:c.label,note:c.note as string});
 });
 if(!(recommended===null||(typeof recommended==='string'&&picked.some(c=>c.key===recommended))))reasons.push('recommended names none of the choices');
 if(!isTime(created_at))reasons.push('created_at is not an ISO time with its zone');
 if(!plain(session,120))reasons.push('session: use 1 to 120 characters of plain words on one line');
 if(reasons.length)return {reasons:reasons.slice(0,20)};
 if(project_id!==projectId)return {other:true};
 return {ask:{format:ASK_FORMAT,ask_id:ask_id as string,project_id:projectId,step:step as string|null,question:question as string,choices:picked,recommended:recommended as string|null,created_at:created_at as string,session:session as string}};
}
// THE SPEND GUARD. Take 1 the owner installs in a producing session keeps one small file, guard/STATE.json. It is read strictly, and all the relay ever
// says of it is one of the four words above. A file that does not read exactly as the guard writes it, that names another commercial, or whose last run has
// not come yet on this Mac's clock, is no file. The file is the session's own and proves nothing: the word is a report, like everything else a session says.
export type GuardSeen={word:GuardWord;last_run_at:number|null};
export function readGuard(raw:unknown,projectId:string,now:number):GuardSeen{
 const none:GuardSeen={word:'none',last_run_at:null},count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
 if(!isObj(raw)||!sameSet(Object.keys(raw),['format','project_id','mode','guard_version','installed_at','session_started_at','last_run_at','last','counts']))return none;
 const {format,project_id,mode,guard_version,installed_at,session_started_at,last_run_at,last,counts}=raw;
 if(format!==GUARD_FORMAT||project_id!==projectId||!(mode==='watch'||mode==='enforce')||typeof guard_version!=='string'||!/^[a-f0-9]{12}$/.test(guard_version)||!isTime(installed_at)||!(session_started_at===null||isTime(session_started_at))||!isTime(last_run_at))return none;
 if(!isObj(counts)||!sameSet(Object.keys(counts),['allowed','refused','would_refuse'])||!count(counts.allowed)||!count(counts.refused)||!count(counts.would_refuse))return none;
 if(!(last===null||(isObj(last)&&sameSet(Object.keys(last),['at','verdict','step'])&&isTime(last.at)&&typeof last.verdict==='string'&&['allowed','refused','would_refuse'].includes(last.verdict)&&(last.step===null||(typeof last.step==='string'&&STEP_ID.test(last.step))))))return none;
 const ran=Date.parse(last_run_at);if(ran>now+60000)return none;
 return {word:now-ran<=RELAY.guard_fresh_ms?(mode==='enforce'?'on':'watch'):'idle',last_run_at:ran};
}
// REQUESTS. A fresh request asks for a newly verified gate; a withdraw request names one packet of this folder.
function readRequest(raw:unknown,name:string,projectId:string):{fresh:{id:string;at:number}}|{withdraw:Withdraw}|{other:string}|null{
 const match=NAMES.request.exec(name);if(!match||!isObj(raw)||raw.format!=='tsdpl-request.v1'||raw.id!==match[2]||!isTime(raw.at))return null;
 if(match[1]==='fresh')return sameSet(Object.keys(raw),['format','id','at','kind','step'])&&raw.kind==='fresh_gate'&&typeof raw.step==='string'&&STEP_ID.test(raw.step)?{fresh:{id:match[2],at:Date.parse(raw.at)}}:null;
 if(!sameSet(Object.keys(raw),['format','id','at','kind','project_id','step','sha256','packet_id','version_id','reason'])||raw.kind!=='withdraw')return null;
 const {step,sha256,packet_id,version_id,reason}=raw;
 if(typeof step!=='string'||!STEP_ID.test(step)||typeof sha256!=='string'||!SHA.test(sha256)||typeof packet_id!=='string'||!UUID.test(packet_id))return null;
 if(!(version_id===null||(typeof version_id==='string'&&VERSION_ID.test(version_id)))||!(reason===null||(oneLine(reason,300)&&!MARKUP.test(reason))))return null;
 if(raw.project_id!==projectId)return {other:name};
 return {withdraw:{name,id:match[2],step,sha256,packet_id,version_id,reason}};
}
// ACKNOWLEDGEMENTS. The session's tool leaves one small file the first time it prints a decision of the owner. Strict reading: exact keys,
// this commercial, a name that is the decision's own. `other` is a file written for another commercial.
type Ack={name:string;id:string;step:string;at:number};
function readSeen(raw:unknown,name:string,projectId:string):{ack:Ack}|{other:true}|{reasons:string[]}{
 if(!isObj(raw))return {reasons:['The file is not a JSON object']};
 const keys=['format','project_id','decision_id','step','seen_at'],extra=Object.keys(raw).filter(k=>!keys.includes(k)),missing=keys.filter(k=>!has(raw,k)),reasons:string[]=[];
 if(extra.length)reasons.push('The file carries '+(extra.length===1?'a field that is':'fields that are')+' not part of an acknowledgement: '+shown(extra));
 if(missing.length)reasons.push('The file is missing '+missing.join(', '));
 if(reasons.length)return {reasons};
 const {format,project_id,decision_id,step,seen_at}=raw;
 if(format!=='tsdpl-seen.v1')reasons.push('Unsupported format. This relay reads tsdpl-seen.v1');
 if(typeof decision_id!=='string'||!DECISION_ID.test(decision_id))reasons.push('decision_id is not the id of a decision');
 else if(seenName(decision_id)!==name)reasons.push('The file is not named for the decision it names');
 if(typeof step!=='string'||!STEP_ID.test(step))reasons.push('The step is not a step id');
 if(!isTime(seen_at))reasons.push('seen_at is not an ISO time with its zone');
 if(reasons.length)return {reasons};
 if(project_id!==projectId)return {other:true};
 return {ack:{name,id:decision_id as string,step:step as string,at:Date.parse(seen_at as string)}};
}

// WHAT THE WINDOW SHOWS. Every string here is plain text; the page never renders any of it as markup.
// card: a shot card was placed for him to read. beside: a file was stored beside its step, held back under his likeness gate or as one option of a set.
// ask and ask_refused: a question a session left was carried, or was not. watch: the watch on the relay started it again.
export type RelayEvent={at:number;kind:'placed'|'refused_here'|'refused_by_app'|'withdrawn'|'reading'|'reading_refused'|'seen'|'seen_refused'|'delivery'|'ignored'|'gate'|'waiting'|'card'|'beside'|'ask'|'ask_refused'|'watch'|'reopened'|'reopen_refused'|'planned'|'plan_refused'|'superseded'|'restored'|'acted'|'act_refused';step:string|null;title:string;detail:string[];link:string|null};
export type Problem={kind:'signed_out'|'closed'|'blocked'|'unreachable'|'folder'|'site'|'stopped';text:string};
// front: how many waiting files need this window in front before their length can be read. doing: the file whose bytes are on their way now.
// delivery: the newest revision the Site was told is in the folder and when it took that, and whether this Site takes such reports at all.
// guard: the word the last check carried about the spend guard and when the guard last ran, or null before the first check. pulse_at: the last moment
// anything inside this relay finished, a read of the folder or an answer from the Site, which is what the watch on the relay reads.
export type RelayView={project_id:string;busy:boolean;cycles:number;last_cycle_at:number|null;carried_at:number|null;problem:Problem|null;waiting:number;front:number;doing:{what:'placing';name:string;since:number}|null;delivery:{reported_revision:number|null;reported_at:number|null;off:boolean};gate:{written_at:number;read_at:number;line_revision:number|null;stage:string|null;waiting_on_owner:number;readable:boolean}|null;guard:GuardSeen|null;pulse_at:number|null;events:RelayEvent[]};
// cards: shot cards placed on this turn. They are counted apart from files.
export type CycleReport={ran:boolean;asked_site:boolean;gate_read:boolean;gate_written:boolean;placed:number;cards:number;refused:number;problem:Problem|null};
// readings: each reading file carried, by its hash. seen: the acknowledgement files already dealt with, by name. carried: the newest
// revision the Site took as carried and when it took it, so a window that opens again does not report the same revision a second time
// under a later hour. asks: each question file dealt with, by its hash. A memory saved before delivery existed holds none of the last three.
export type Remembered={readings:Record<string,string>;seen?:string[];carried?:{revision:number;at:number};asks?:Record<string,string>};
export type RelayDeps={project_id:string;folder:RelayFolder;site:SiteTransport;now?:()=>number;origin?:string;
 // The length of an audio or video file in whole milliseconds, within what the review page accepts of its own player. Null is a definite
 // no: the file cannot be played here. 'front' and 'later' mean it cannot be read now: the window has to be in front, or the player
 // was slow. Those two are never a refusal and never count toward giving up.
 duration?:(bytes:Uint8Array,mime:string)=>Promise<number|null|'front'|'later'>;sha256?:(bytes:Uint8Array)=>Promise<string>;remembered?:Remembered;
 // Take 3 a card's body is read with, and the rule a candidate is read with. Left out, the relay's own card reader and the application's validateCandidate are used.
 cards?:CardRule;candidate?:CandidateRule};
// nudge: the window came to the front, so files that waited for that are tried on the next turn.
// hold: the owner paused, or the window let the folder go. The gate file is replaced at once by one that opens nothing and says which of
// the two it was, a request in flight is told to stop, and this relay never sends or writes the gate again. Carrying on is a new relay.
// abandon: the watch on the relay gave this one up because a turn of it stopped. Every request in flight is told to stop and this relay never sends or
// writes again, the gate included: the gate in the folder is left as it is for the relay that takes over, and goes stale by itself if none does.
export type Relay={cycle():Promise<CycleReport>;view():RelayView;remembered():Remembered;nudge():void;hold(why?:'paused'|'let_go'):Promise<void>;abandon():void;beat():Promise<void>};

const sized=(bytes:number)=>bytes<1024?bytes+' B':bytes<1048576?(bytes/1024).toFixed(1)+' KB':(bytes/1048576).toFixed(1)+' MB';
// What the Site said, for the window and for a refusal written into the folder. Words that hold markup are not repeated in either place: they are named by their status alone.
const said=(reply:SiteReply)=>{const words=typeof reply.json?.error==='string'?reply.json.error:'';return plainText(words&&!MARKUP.test(words)?words:reply.status?'The Site answered with HTTP '+reply.status+(words?' in words that hold markup, which are not repeated here':' and no readable message'):'The Site could not be reached',600).trim();};
// Answers that mean the Site refused this one thing for good. Sign-in, a closed commercial, a conflict and a passing fault are handled apart.
const FINAL=[400,404,405,413,415,422,423];
class Halt extends Error{problem:Problem;constructor(problem:Problem){super(problem.text);this.problem=problem;}}
const REFUSED_HERE='A reopen request was refused here and nothing was sent',PLAN_REFUSED_HERE='A shot-list request was refused here and nothing was sent';
const SIGNED_OUT='The Site asked for sign-in again. Reload this window and sign in.',CLOSED='The production line is closed for this commercial, or this account may not open it. Nothing is moving.',STOPPED:Problem={kind:'stopped',text:'This relay was stopped.'};
// Why the relay replaced the gate with a file that opens nothing. The file says which in a key of its own, `held`, and in its own sentence, so
// the session's tool can tell a pause from a fault and say that waiting for the relay to run again is all there is to do.
export type Held='paused'|'let_go'|'signed_out'|'closed'|'blocked';
const HELD:Readonly<Record<Held,string>>={paused:'The owner paused the relay for this commercial, so this file opens nothing until he resumes it.',let_go:'The relay window let this folder go, so this file opens nothing until a relay runs on it again.',signed_out:'The relay for this commercial is signed out of the Site, so this file opens nothing until the owner signs in again.',closed:'The production line is closed for this commercial, so this file opens nothing until it is open again.',blocked:'The PL database is blocked: its Turso plan is used up, so this file opens nothing until the plan is raised. Nothing is lost. Tell the owner.'};

export function createRelay(deps:RelayDeps):Relay{
 const project=deps.project_id,now=deps.now||(()=>Date.now()),hash=deps.sha256||sha256Hex,iso=(ms:number)=>new Date(ms).toISOString();
 if(typeof project!=='string'||!PROJECT_ID.test(project))throw new Error('The relay needs the id of one commercial.');
 // Every call into the folder leaves the moment it finished, so the watch on the relay can tell a turn that works from one that has stopped.
 let pulse:number|null=null;const beat=()=>{pulse=now();};
 // An adapter from before release 20 has no way to read the guard's state or a question: for it there is no state file and no question.
 const folder=Object.fromEntries((['listOutbox','listPacket','openPacketFile','writeGate','writeSources','writeRegistrations','writeReply','listRequests','openRequest','removeRequest','writeAnswer','listReadings','openReading','listSeen','openSeen','openGuardState','listAsks','openAsk'] as const).map(name=>[name,async(...args:unknown[])=>{
  const call=deps.folder[name] as ((...given:unknown[])=>Promise<unknown>)|undefined;
  try{if(typeof call!=='function'&&(name==='writeSources'||name==='writeRegistrations'))return undefined;if(typeof call!=='function'&&(name==='openGuardState'||name==='openAsk'))return null;if(typeof call!=='function'&&name==='listAsks')return [];return await (call as (...given:unknown[])=>Promise<unknown>).apply(deps.folder,args);}finally{beat();}
 }])) as unknown as RelayFolder;
 const cardRule:CardRule=deps.cards||{read:raw=>{const read=readCardBody(raw);return {card:read.card,errors:read.reasons};},hash:card=>hash(new TextEncoder().encode(canonicalCard(card)))},candidateRule:CandidateRule=deps.candidate||validateCandidate;
 const origin=typeof deps.origin==='string'&&/^https?:\/\/[A-Za-z0-9.:\[\]-]{1,255}$/.test(deps.origin)?deps.origin:'';
 type Try={since:number;next:number;conflicts:number;failed:number};
 const state={reg_at:null as number|null,reg_open:false,reg_watch:false,reg_due:true,sources_key:null as string|null,busy:false,cycles:0,last_cycle_at:null as number|null,carried_at:null as number|null,last_probe_at:null as number|null,beat_at:null as number|null,beating:null as AbortController|null,problem:null as Problem|null,waiting:0,stopped:false,cuts:new Set<()=>void>(),doing:null as RelayView['doing'],revision:null as number|null,token:null as string|null,read_at:null as number|null,settle_at:null as number|null,asked:false,
  // guard: what the last look at the spend guard's state file found, and when that look was taken. asks_known: the Site's check says when questions move,
  // so the gate need not be read again on a timer while one is open. questions: each question file dealt with, by its hash.
  guard:null as (GuardSeen&{looked_at:number})|null,asks_known:false,questions:new Map<string,string>(Object.entries(isObj(deps.remembered?.asks)?deps.remembered.asks:{}).filter(([k,v])=>NAMES.ask.test(k)&&typeof v==='string'&&SHA.test(v))),
  // Delivery. reported: the newest revision the Site took as carried. settled: the newest revision whose report needs no further try. report: the
  // one being sent, kept as it first left so that a second try is the very same request. parked: the Site said the commercial takes no report
  // now, so none is sent until the next verified read. unknown: a report this Site does not know.
  reported:null as number|null,reported_at:null as number|null,settled:null as number|null,report:null as {revision:number;read_at:string;token:string}|null,parked:false,unknown:new Set<RequestKind>(),unknown_at:null as number|null,
  acks:new Set<string>((Array.isArray(deps.remembered?.seen)?deps.remembered.seen:[]).filter(name=>typeof name==='string'&&NAMES.seen.test(name))),alone:new Set<string>(),later:new Map<string,number>(),batch:null as {acks:Ack[];seen_at:string;token:string}|null,
  gate:null as {file:GateFile;read_at:number;written_at:number}|null,locked_at:null as number|null,answered:new Set<string>(),registered:new Map<string,{version_id:string;asset_id:string;beside:Beside|null}>(),seen:new Map<string,string>(),tries:new Map<string,Try>(),
  pending:new Map<string,{step_folder:string;packet_folder:string;name:ReplyName;text:string}>(),answers:new Map<string,string>(),readings:new Map<string,string>(Object.entries(deps.remembered?.readings||{}).filter(([k,v])=>NAMES.reading.test(k)&&typeof v==='string'&&SHA.test(v))),noted:new Set<string>(),front:new Map<string,string>(),replied:new Map<string,ReplyName>(),asked_fresh:new Map<string,{id:string;at:number}>(),unread:new Set<string>(),events:[] as RelayEvent[]};
 {const before:unknown=deps.remembered?.carried;if(isObj(before)&&typeof before.revision==='number'&&Number.isSafeInteger(before.revision)&&before.revision>=0&&typeof before.at==='number'&&Number.isFinite(before.at)){state.reported=state.settled=before.revision;state.reported_at=before.at;}}
 const note=(kind:RelayEvent['kind'],step:string|null,title:string,detail:string[]=[],link:string|null=null)=>{state.events.unshift({at:now(),kind,step,title:plainText(title,300),detail:detail.slice(0,20).map(d=>plainText(d,600)),link});state.events.length=Math.min(state.events.length,RELAY.events);};
 // Said once per thing, however many cycles see it.
 const once=(key:string,say:()=>void)=>{if(state.noted.has(key))return;if(state.noted.size>2000)state.noted.clear();state.noted.add(key);say();};
 const tryOf=(id:string):Try=>{let t=state.tries.get(id);if(!t){t={since:now(),next:0,conflicts:0,failed:0};state.tries.set(id,t);}return t;};
 // One more failure that may pass. True once it has failed often enough, over long enough, that the relay stops and says so in writing.
 const spent=(t:Try)=>{t.next=now()+RELAY.retry_ms;return ++t.failed>=RELAY.give_up_tries&&now()-t.since>=RELAY.give_up_ms;};
 // The one door to the Site. Every request passes the closed list here, whoever hands it over: the turn's own, through send(), and the beat.
 const leave=(request:SiteRequest,signal:AbortSignal):Promise<SiteReply>=>{if(!permitted(request,project))throw new Error('The relay stopped a request that is not on its list.');return deps.site.send(request,signal);};
 // The one way out to the Site. Whatever is asked is first held to the closed list, and a request that never comes back is cut off after its time
 // and reads as no answer, so one stalled connection cannot hold the relay.
 // The bytes of a file may rightly take minutes, so their time grows with their size. A connection that died without a word would hold the turn for all of
 // that time: thirteen minutes for a 36 MB clip. So while bytes are on their way the Site is asked the cheap check on the side every pulse_ms, and when
 // that goes unanswered pulse_misses times in a row the upload is ended here. It reads as no answer and is tried again like any other fault.
 async function wire(request:SiteRequest):Promise<SiteReply>{
  if(!permitted(request,project))throw new Error('The relay stopped a request that is not on its list.');
  if(state.stopped)throw new Halt(STOPPED);
  state.asked=true;
  const cut=new AbortController(),bytes=request.body instanceof Uint8Array?request.body.byteLength:null,limit=bytes===null?RELAY.wait_ms:RELAY.bytes_wait_ms+Math.ceil(bytes/RELAY.bytes_per_ms);let timer:ReturnType<typeof setTimeout>|undefined,side:ReturnType<typeof setTimeout>|undefined,reply:SiteReply,over=false,missed=0,gone:()=>void=()=>cut.abort();
  // Ended here, a request reads as no answer at once: the browser is told to stop it, and the turn does not wait for the browser to say that it has.
  const ended=new Promise<SiteReply>(resolve=>{
   gone=()=>{cut.abort();resolve({status:0,json:null});};timer=setTimeout(gone,limit);
   const look=()=>{side=setTimeout(async()=>{if(over)return;let heard=false;try{heard=(await wire(build.probe(project,state.guard?.word||'none'))).status>0;}catch{heard=false;}if(over)return;missed=heard?0:missed+1;if(missed>=RELAY.pulse_misses)gone();else look();},RELAY.pulse_ms);};
   if(bytes!==null)look();
  });
  state.cuts.add(gone);
  try{reply=await Promise.race([leave(request,cut.signal),ended]);}catch{reply={status:0,json:null};}finally{over=true;clearTimeout(timer);clearTimeout(side);state.cuts.delete(gone);beat();}
  return reply;
 }
 // `report` marks a delivery report: an answer to one never stops the relay, whatever it is, because carrying files and writing the gate must not depend on it.
 async function send(request:SiteRequest,report=false):Promise<SiteReply>{
  const reply=await wire(request);
  // An answer that arrives after the relay was stopped is not acted on. The next relay asks the Site what was saved.
  if(state.stopped)throw new Halt(STOPPED);
  const status=Number.isInteger(reply?.status)?reply.status:0,json=isObj(reply?.json)?reply.json:null;
  if(status===200)state.carried_at=now();
  if(status===401&&!report)throw new Halt({kind:'signed_out',text:SIGNED_OUT});
  if(status===403&&!report)throw new Halt({kind:'closed',text:typeof json?.error==='string'?plainText(json.error,300):CLOSED});
  // A database whose plan is used up refuses every read. The window says so in the Site's words, and the gate is held until it reads again.
  if(status===503&&json?.code===DATABASE_BLOCKED_CODE&&!report)throw new Halt({kind:'blocked',text:typeof json.error==='string'?plainText(json.error,300):DATABASE_BLOCKED});
  return {status,json};
 }
 // The word about the spend guard that goes with a check. The state file is looked at afresh once a look is most of a turn old.
 async function guardWord():Promise<GuardWord>{
  const at=now();if(state.guard&&at>=state.guard.looked_at&&at-state.guard.looked_at<RELAY.probe_ms*.8)return state.guard.word;
  let found:GuardSeen={word:'none',last_run_at:null};
  try{const opened=await folder.openGuardState(RELAY.guard_bytes);if(opened?.bytes)found=readGuard(parseJson(opened.bytes),project,at);}catch{/* A state file that cannot be opened is no state file. */}
  state.guard={...found,looked_at:at};return found.word;
 }
 // What the Site's check says of lessons and of questions: a number or a short word that moves when they do, or nothing on a Site that does not say.
 const moves=(v:unknown):number|string|null=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:typeof v==='string'&&v.length>0&&v.length<=80?v:null;
 async function probe():Promise<{token:string;sent_at:number}|null>{
  const guard=await guardWord(),sent_at=now(),reply=await send(build.probe(project,guard)),j=reply.json;
  const count=(v:unknown)=>v===null||v===undefined||(typeof v==='number'&&Number.isSafeInteger(v)&&v>=0);
  if(reply.status!==200||!j||!has(j,'line_revision')||!count(j.line_revision)||!count(j.rollout_revision)||!count(j.assets_stored)||!count(j.sources_stored)||(has(j,'project_id')&&j.project_id!==project)){
   state.problem=reply.status===200?{kind:'site',text:'The Site answered the check in a form this relay cannot read. The gate file is left to go stale, which holds every step.'}:{kind:'unreachable',text:said(reply)};return null;
  }
  state.revision=typeof j.line_revision==='number'?j.line_revision:0;state.carried_at=now();state.last_probe_at=sent_at;state.asks_known=moves(j.asks_rev)!==null;
  // A lesson he keeps or retires, and a question he answers, move no revision of the line. The check says so in a field of its own, and the gate is read again.
  return {token:JSON.stringify([j.line_revision??null,j.rollout_revision??null,j.assets_stored??null,j.sources_stored??null,moves(j.lessons_rev),moves(j.asks_rev)]),sent_at};
 }
 // Writes of the gate file go one after another, and once the relay is stopped only its own hold is written: a turn still in flight
 // can never put an open gate back over it.
 let writing:Promise<unknown>=Promise.resolve();
 async function writeGate(text:string,hold=false):Promise<boolean>{
  const write=writing.then(async()=>{if(state.stopped&&!hold)return false;await folder.writeGate(text);return true;});writing=write.catch(()=>undefined);
  try{return await write;}catch{state.problem={kind:'folder',text:'The gate file could not be written. Check that this window may still use the folder.'};return false;}
 }
 // The file that opens nothing, written when the relay knows the gate on disk may no longer be relied on. What it held is forgotten, so
 // the next good check takes a verified read.
 const unusable=(at:number,why:string,held?:Held)=>JSON.stringify({format:GATE_FORMAT,project_id:project,unreadable:why,...(held?{held}:{}),checked_at:iso(at),read_at:iso(at),answers:[]},null,1)+'\n';
 async function lock(why:Held,hold=false):Promise<void>{
  state.gate=null;state.read_at=null;state.token=null;state.settle_at=null;const at=now();
  if(await writeGate(unusable(at,HELD[why],why),hold))state.locked_at=at;
 }
 const cutAll=()=>{for(const gone of [...state.cuts])gone();};
 async function hold(why:'paused'|'let_go'='paused'):Promise<void>{state.stopped=true;state.beating?.abort();cutAll();await lock(why==='let_go'?'let_go':'paused',true);}
 const giveUp=()=>{state.stopped=true;state.beating?.abort();cutAll();};
 // THE BEAT. One turn can be busy for minutes with the bytes of one large file, and in that time it asks the Site nothing. The Site would then
 // hear nothing from this relay, and a phone would read the relay window as closed while it is uploading. So the window's tick calls this while
 // a turn is running, and once the last check is beat_ms old the plain check is sent again. It is the first of the ten shapes and leaves by
 // the same door, past the same closed list. It does not go through send(): that keeps the one handle by which a pause ends the request in flight,
 // and a second request would take its place. It has a handle of its own, which a pause also ends. Its answer is dropped whatever it is, a lost sign-in included,
 // which is the turn's own to hear, and nothing the relay knows of the line, of its last check or of when it last carried is touched.
 async function reportBeat():Promise<void>{
  const at=now(),last=Math.max(state.beat_at??-Infinity,state.last_probe_at??-Infinity);
  if(state.stopped||!state.busy||state.beating||at-last<RELAY.beat_ms)return;
  const cut=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;state.beat_at=at;state.beating=cut;
  try{await Promise.race([leave(build.probe(project,state.guard?.word||'none'),cut.signal),new Promise<void>(resolve=>{timer=setTimeout(()=>{cut.abort();resolve();},RELAY.wait_ms);})]);}catch{/* Nothing rests on a beat. */}finally{clearTimeout(timer);if(state.beating===cut)state.beating=null;}
 }
 // The verified read: the gate as the Site gives it, stamped on this Mac's clock and written whole. A gate that cannot be read as one is
 // replaced by a file that opens nothing, so a step never stays open on a read this relay knows is out of date.
 async function verifiedRead(seen:{token:string},answers:string[],report:CycleReport):Promise<void>{
  const reply=await send(build.gate(project)),read_at=now();
  if(reply.status!==200||!reply.json){state.problem={kind:reply.status===200?'site':'unreachable',text:reply.status===200?'The Site answered the gate read in a form this relay cannot read.':said(reply)};return;}
  const file=reply.json.project_id===project?stampGate(reply.json,iso(read_at),iso(read_at),answers):null;report.gate_read=true;
  const answered=()=>{for(const id of answers)state.answered.add(id);if(state.answered.size>500)state.answered=new Set(answers);};
  if(state.settle_at!==null&&read_at>=state.settle_at)state.settle_at=null;
  if(!file){
   state.gate=null;state.token=seen.token;state.read_at=read_at;answered();
   if(await writeGate(unusable(read_at,'The gate of this commercial could not be read as a gate, so this file opens nothing. The relay window says why.'))){report.gate_written=true;state.locked_at=read_at;}
   once('gate:unreadable',()=>note('gate',null,'The gate could not be read, so every step is held',['The Site answered, and its gate did not pass the strict reading. A clip version with no record of how it arrived is the usual cause.','A relay window left open across a release reads a gate that carries a newer rule this way too. Reload this window.']));return;
  }
  if(!await writeGate(JSON.stringify(file,null,1)+'\n'))return;
  state.noted.delete('gate:unreadable');state.noted.delete('gate:held');state.locked_at=null;report.gate_written=true;answered();state.gate={file,read_at,written_at:read_at};state.read_at=read_at;state.revision=file.line_revision;
  // The check that came before this read must describe the same line, or the next check is treated as moved.
  state.token=JSON.parse(seen.token)[0]===file.line_revision?seen.token:null;
  // The gate is in the folder. The Site is told which revision it holds, so the owner's screen can say his decision got that far.
  state.parked=false;await reportCarried();
  await carrySources(file.line_revision,seen.token);
  await carryRegistrations();
 }
 // REGISTRATIONS. The new commercials this relay's sessions drafted through this commercial, and his word on each, written whole to
 // tsdpl/registrations.json beside the gate. Read when the relay starts, at once after a draft is carried, and then once a minute while one waits on him.
 // A Site from before the feature does not know the read, and it is not asked again by this relay. The file is a report: the Site holds every rule itself.
 async function carryRegistrations():Promise<void>{
  if(typeof deps.folder.writeRegistrations!=='function'||state.unknown.has('registrations'))return;
  // Once a minute while a draft waits on him; every ten minutes while one he approved is on the line, so his Take back or Delivered tap reaches the file
  //; otherwise only after a draft or a withdrawal is carried.
  const since=state.reg_at===null?Infinity:now()-state.reg_at,due=state.reg_due||(state.reg_open&&since>=RELAY.registrations_ms)||(state.reg_watch&&since>=RELAY.registrations_watch_ms);if(!due)return;
  const reply=await send(build.registrations(project),true);
  if(reply.status===400&&typeof reply.json?.error==='string'&&/^Unknown (?:registrations request|production action)|^Unknown/.test(reply.json.error)){state.unknown.add('registrations');return;}
  if(reply.status!==200||!isObj(reply.json)||!Array.isArray(reply.json.registrations))return;
  const listed=(reply.json.registrations as unknown[]).slice(0,40).filter(isObj);
  try{
   await folder.writeRegistrations!(JSON.stringify({format:'tsdpl-registrations.v1',project_id:project,read_at:iso(now()),registrations:listed},null,1)+'\n');
   state.reg_at=now();state.reg_due=false;state.reg_open=listed.some(r=>r.state==='draft');state.reg_watch=listed.some(r=>stillOpen(r.state));
  }catch{/* Written again on the next turn. */}
 }
 // SOURCES. The stored sources of this commercial, written whole to tsdpl/sources.json beside the gate, so a session can bind its guide and scene by
 // their bytes. They are read again only when the line or the count of stored sources has moved since this relay last wrote the file. A failed read
 // leaves the last file where it is and is asked again on the next move: the file is a hint, and the Site checks every binding again at placement.
 async function carrySources(revision:number,token:string):Promise<void>{
  let stored:unknown=null;try{stored=JSON.parse(token)[3];}catch{/* No count: the read still happens once. */}
  const key=JSON.stringify([revision,stored]);if(state.sources_key===key||typeof deps.folder.writeSources!=='function')return;
  const reply=await send(build.sources(project),true);if(reply.status!==200||!reply.json)return;
  const file=readSources(reply.json,project);if(!file)return;
  try{await folder.writeSources!(JSON.stringify({...file,read_at:iso(now())},null,1)+'\n');state.sources_key=key;}catch{/* Written again on the next move. */}
 }
 // DELIVERY. Two reports, neither of which touches the line: the revision of the gate this relay wrote into the folder, and the decisions
 // the session's tool says it printed. A Site that does not know a report yet answers it as an unknown action, or reads it as a save with
 // no revision, and a Site with nowhere to keep one says it noted nothing; in each case that report is not tried again by this relay, the
 // window never says the review screen was told, and nothing else changes.
 // A Site whose database has no table for the reports answers 200 and says it noted nothing. It kept nothing, so that is no report taken either.
 const unknownTo=(reply:SiteReply)=>(reply.status===400&&typeof reply.json?.error==='string'&&reply.json.error.startsWith('Unknown production action'))||(reply.status===409&&reply.json?.code==='revision_conflict')||(reply.status===200&&reply.json?.noted===null);
 const notKnown=(kind:RequestKind)=>{if(!state.unknown.size)state.unknown_at=now();state.unknown.add(kind);once('delivery:unknown',()=>note('delivery',null,'This Site did not take a delivery report, so none are sent for now',['Files are carried and the gate file is written as before. The review screen cannot say that a decision reached this folder until the Site takes the reports. This window asks again every four minutes. Reload this window to ask at once.']));};
 const digest=async(value:unknown)=>(await hash(new TextEncoder().encode(JSON.stringify(value)))).slice(0,32);
 // Said once per revision, and only for a gate that reads as one and is in the folder now. A report that failed for a cause that may pass
 // is sent again at the relay's pace while that gate is still the one in the folder.
 async function reportCarried():Promise<void>{
  const held=state.gate;if(!held||state.parked||state.unknown.has('relay_carried'))return;
  const revision=held.file.line_revision;if(state.settled!==null&&revision<=state.settled)return;
  // The time reported is that of the first verified read that put this revision in the folder, however often it is read again after.
  if(state.report?.revision!==revision){const read_at=iso(held.read_at);state.report={revision,read_at,token:'g'+await digest([revision,read_at])};state.tries.delete('carried');}
  if((state.tries.get('carried')?.next||0)>now())return;
  const reply=await send(build.carried(project,state.report.token,revision,state.report.read_at),true);
  if(unknownTo(reply)){notKnown('relay_carried');return;}
  if(reply.status===200){state.reported=revision;state.reported_at=now();state.settled=revision;state.tries.delete('carried');return;}
  // The commercial is not at review. The report waits for the next verified read, which comes when the stage moves.
  if(reply.status===423){state.parked=true;return;}
  if(FINAL.includes(reply.status)||reply.status===409||spent(tryOf('carried'))){state.settled=revision;state.tries.delete('carried');once('delivery:refused',()=>note('delivery',null,'The app did not take the report that the gate is in this folder',[said(reply)]));}
 }
 // Acknowledgement files, each carried once and at most fifty to a request. One that does not pass the strict reading, or names another
 // commercial, is refused here and nothing is sent for it. One that names a step this commercial does not have is passed over.
 async function carrySeen():Promise<void>{
  const held=state.gate;if(!held||state.parked||state.unknown.has('relay_seen'))return;
  if(!state.batch){
   const listed=new Set<string>(),fresh:Ack[]=[];let examined=0;
   for(const item of await folder.listSeen()){
    if(item.kind!=='file'||!NAMES.seen.test(item.name))continue;
    // No more are opened on one turn than one request can name, so each file is opened once.
    listed.add(item.name);if(state.acks.has(item.name)||(state.later.get(item.name)||0)>now()||fresh.length>=RELAY.seen_ids||++examined>RELAY.seen_per_cycle)continue;
    const opened=await folder.openSeen(item.name,RELAY.seen_bytes);if(!opened)continue;
    const read=opened.bytes?readSeen(parseJson(opened.bytes),item.name,project):{reasons:['The file is larger than an acknowledgement can be']};
    if('ack' in read){if(held.file.steps.some(step=>step.id===read.ack.step))fresh.push(read.ack);else state.acks.add(item.name);continue;}
    state.acks.add(item.name);once('seen:'+item.name,()=>note('seen_refused',null,'other' in read?'An acknowledgement written for another commercial was left alone and nothing was sent':'An acknowledgement file was refused here and nothing was sent','other' in read?[]:read.reasons));
   }
   for(const name of [...state.acks])if(!listed.has(name))state.acks.delete(name);for(const name of [...state.alone])if(!listed.has(name))state.alone.delete(name);for(const name of [...state.later.keys()])if(!listed.has(name))state.later.delete(name);
   // Oldest first. An acknowledgement that went up in a request the Site refused goes again by itself, so one bad file cannot keep the others back.
   // One that was set aside after ten minutes of faults goes last, by itself, after every newer one: however many of those keep failing, they never
   // stand in the way of an acknowledgement that has not been tried yet.
   fresh.sort((a,b)=>a.at-b.at||(a.name<b.name?-1:1));
   const single=fresh.find(ack=>state.alone.has(ack.name)&&!state.later.has(ack.name)),rest=fresh.filter(ack=>!state.alone.has(ack.name)),aside=fresh.find(ack=>state.later.has(ack.name)),acks=single?[single]:rest.length?rest:aside?[aside]:[];if(!acks.length)return;
   // The moment the session's tool wrote down, and never a moment that has not come yet on this Mac's clock.
   const seen_at=iso(Math.min(now(),Math.max(...acks.map(ack=>ack.at)))),ids=acks.map(ack=>ack.id);
   state.batch={acks,seen_at,token:'s'+await digest([ids,seen_at])};state.tries.delete('seen');
  }
  if((state.tries.get('seen')?.next||0)>now())return;
  const batch=state.batch,reply=await send(build.seen(project,batch.token,batch.acks.map(ack=>ack.id),batch.seen_at),true),done=()=>{for(const ack of batch.acks){state.acks.add(ack.name);state.alone.delete(ack.name);state.later.delete(ack.name);}state.batch=null;state.tries.delete('seen');};
  if(unknownTo(reply)){state.batch=null;notKnown('relay_seen');return;}
  if(reply.status===200){
   done();const steps=[...new Set(batch.acks.map(ack=>ack.step))];
   note('seen',steps.length===1?steps[0]:null,batch.acks.length===1?'The session\'s tool read your decision':'The session\'s tool read '+batch.acks.length+' of your decisions',steps.length===1?[]:[steps.slice(0,8).join(', ')]);return;
  }
  if(reply.status===423){state.parked=true;return;}
  // One that was set aside before gets one try each time its wait is over, so it never holds a newer one back for ten minutes again.
  const refused=FINAL.includes(reply.status)||reply.status===409,aside=batch.acks.length===1&&state.later.has(batch.acks[0].name);if(!refused&&!aside&&!spent(tryOf('seen')))return;
  // Refused for good, or not taken in ten minutes of trying. Several the Site refused together are each tried once more alone.
  if(refused&&batch.acks.length>1){for(const ack of batch.acks)state.alone.add(ack.name);state.batch=null;state.tries.delete('seen');return;}
  // Not taken for a cause that may pass. The session did read these, so they are not marked as dealt with: they wait four minutes, and then each
  // goes by itself. A window opened later reads the files afresh and sends them again.
  if(!refused){
   for(const ack of batch.acks){state.later.set(ack.name,now()+RELAY.reread_ms);state.alone.add(ack.name);}state.batch=null;state.tries.delete('seen');
   once('seen:later',()=>note('delivery',null,'The app has not taken what the session read, after ten minutes of trying',['It is asked again every four minutes. Its last answer was: '+said(reply)]));return;
  }
  done();note('seen_refused',batch.acks.length===1?batch.acks[0].step:null,'The app did not take an acknowledgement from this folder',[said(reply)]);
 }
 // Nothing moved since the verified read: the same gate with a newer confirmation.
 async function confirm(sentAt:number,report:CycleReport):Promise<void>{
  const held=state.gate;if(!held)return;
  const file=stampGate(held.file,iso(Math.max(sentAt,held.read_at)),iso(held.read_at),held.file.answers);
  if(file&&await writeGate(JSON.stringify(file,null,1)+'\n')){report.gate_written=true;state.gate={...held,file,written_at:now()};}
 }
 // Whether a request id was saved, asked before anything is sent a second time.
 async function receiptOf(id:string):Promise<{kind:'saved';result:Record<string,unknown>}|{kind:'cancelled'|'clear'|'unknown'}>{
  const reply=await send(build.receipt(project,id)),j=reply.json;
  if(reply.status!==200||!j)return {kind:'unknown'};
  if(j.status==='committed')return {kind:'saved',result:isObj(j.result)?j.result:{}};
  return {kind:j.status==='cancelled'?'cancelled':j.status==='not_recorded'?'clear':'unknown'};
 }
 // by: who refused. 'app' when the Site said no to this request for good, and the words are its own. 'relay' when the relay refused it itself or
 // stopped trying. status: the Site's own answer, when the refusal is its.
 // unsure: the Site could not say whether an earlier send was saved, so nothing is known and nothing may be sent again yet.
 type By='app'|'relay';
 // waits: the Site said in so many words that it cannot take this yet, and the caller asked for that to be waited out for as long as it takes.
 type Saved={kind:'saved';result:Record<string,unknown>}|{kind:'refused';words:string;by:By;status?:number}|{kind:'later';unsure?:true;waits?:string};
 // One write that moves the line. A request this relay may have sent before is never sent again until the Site says it was not recorded,
 // because the request hash covers expected_revision and a second copy at a newer revision would read as a different request.
 // `ready` runs once the Site has said the request was never recorded, so work that only a first send needs is done only then.
 // `patient` names an answer that is waited out and never counts toward giving up: nothing was saved, and the Site will take the same request later.
 async function save(id:string,make:(revision:number)=>SiteRequest,ready?:()=>Promise<Saved|null>,patient?:(reply:SiteReply)=>boolean):Promise<Saved>{
  const t=tryOf(id),later=(words:string):Saved=>spent(t)?{kind:'refused',by:'relay',words:'The Site did not take this in ten minutes of trying. Its last answer was: '+words}:{kind:'later'};
  // While the Site cannot say whether this was saved, it may have been. That is waited out for as long as it takes and never counts toward
  // giving up: a refusal written now could leave the step holding a version nobody can decide on or clear.
  const unsure=():Saved=>{t.next=now()+RELAY.retry_ms;return {kind:'later',unsure:true};};
  const first=await receiptOf(id);
  if(first.kind==='saved')return first;
  if(first.kind==='cancelled')return {kind:'refused',by:'app',words:'This request was cancelled on the Site'};
  if(first.kind!=='clear')return unsure();
  const stop=ready?await ready():null;if(stop)return stop;
  let words='';
  for(let attempt=0;attempt<RELAY.conflict_tries;attempt++){
   if(attempt>0||state.revision===null){if(!await probe())return later(state.problem?.text||'The Site could not be reached');}
   const reply=await send(make(state.revision||0)),j=reply.json;words=said(reply);
   if(reply.status===200&&j){if(typeof j.revision==='number')state.revision=j.revision;return {kind:'saved',result:j};}
   if(FINAL.includes(reply.status))return {kind:'refused',by:'app',words,status:reply.status};
   const after=await receiptOf(id);
   if(after.kind==='saved')return after;
   if(after.kind==='cancelled')return {kind:'refused',by:'app',words:'This request was cancelled on the Site'};
   if(after.kind!=='clear')return unsure();
   if(patient?.(reply)){t.next=now()+RELAY.retry_ms;return {kind:'later',waits:words};}
   if(reply.status!==409)return later(words);
   // A 409 is a moved line only when the Site says so. Any other 409 is its refusal of this one thing, and is never sent again.
   if(j?.code!=='revision_conflict')return {kind:'refused',by:'app',words,status:409};
   // Shot S2a moved between the check and the write, and nothing was recorded. Read the revision again and try again.
   if(++t.conflicts>=RELAY.conflict_limit)return {kind:'refused',by:'relay',words:'The Site gave the same answer '+t.conflicts+' times: '+words};
  }
  return later(words);
 }
 async function reply(where:{key:string;step_folder:string;packet_folder:string},name:ReplyName,body:Record<string,unknown>):Promise<void>{
  // A relay that was stopped writes no answer. The relay that takes over finds the packet unanswered, asks the Site what was saved and writes it then.
  if(state.stopped)return;
  const text=JSON.stringify(body,null,2)+'\n';
  try{await folder.writeReply(where.step_folder,where.packet_folder,name,text);state.pending.delete(where.key);state.replied.set(where.key,name);}
  catch{state.pending.set(where.key,{step_folder:where.step_folder,packet_folder:where.packet_folder,name,text});state.problem={kind:'folder',text:'An answer could not be written into the folder. Check that this window may still use it.'};}
 }
 // A refusal says who refused, so the session's tool can say it too: the Site, in its own words, or the relay.
 const refusal=(where:{key:string;step_folder:string;packet_folder:string},echo:Echo,by:By,reasons:string[])=>reply(where,'REFUSAL.json',{format:'tsdpl-refusal.v1',packet_id:echo.packet_id,sha256:echo.sha256,by,reasons:reasons.slice(0,20).map(r=>plainText(r,600).trim())});
 const refusedAs=(by:By):RelayEvent['kind']=>by==='app'?'refused_by_app':'refused_here';
 const stepOf=(stepFolder:string)=>{const cut=stepFolder.lastIndexOf('_');return cut<0?stepFolder:stepFolder.slice(0,cut)+':'+stepFolder.slice(cut+1);};

 const registerId=async(packet:Packet)=>relayEventId(project,await registerToken(packet,hash)),withdrawId=(w:Withdraw)=>relayEventId(project,'w'+w.id);
 type Found={state:'waiting';packet:Packet}|{state:'card';card:CardPacket}|{state:'placed'|'refused'|'finishing';step_folder:string;packet_folder:string;key:string};
 // One look at the outbox. A packet the relay cannot accept is refused in writing here, before any request exists for it.
 async function lookOutbox(report:CycleReport):Promise<Map<string,Found>>{
  const found=new Map<string,Found>(),ids=new Map<string,string>();let examined=0,looked=0;
  if(state.replied.size>20000)state.replied.clear();
  all:for(const stepItem of await folder.listOutbox()){
   if(stepItem.kind!=='folder'||!NAMES.step_folder.test(stepItem.name)){if(stepItem.kind!=='file')once('ignored:'+stepItem.name,()=>note('ignored',null,'A folder in the outbox is not the folder of a step, so it is not read',[plainText(String(stepItem.name),120)]));continue;}
   for(const item of await folder.listOutbox(stepItem.name)){
    if(item.kind==='file')continue;
    if(++looked>RELAY.folders_seen){once('cap:seen',()=>note('ignored',null,'The outbox holds more packet folders than one turn looks at, so some are not looked at. Move answered packets out of the outbox.',[]));break all;}
    const where={key:stepItem.name+'/'+item.name,step_folder:stepItem.name,packet_folder:item.name},step=stepOf(stepItem.name);
    // A link, or a name that could lead out of the outbox, is never opened and never written into.
    if(item.kind!=='folder'||!plainName(item.name)){once('ignored:'+where.key,()=>note('ignored',step,'An entry in the outbox is a link or has a name that is not a plain name, so nothing is read from it or written into it',[plainText(String(item.name),120)]));continue;}
    if(state.pending.has(where.key)){found.set(where.key,{state:'finishing',...where});continue;}
    const files=await folder.listPacket(where.step_folder,where.packet_folder),file=(name:string)=>files.find(f=>f.name===name);
    if(['RECEIPT.json','REFUSAL.json'].some(name=>{const f=file(name);return !!f&&f.kind!=='file';})){once('ignored:'+where.key,()=>note('ignored',step,'A packet folder holds something other than a file where its answer goes, so the packet is not read',[item.name]));continue;}
    // A packet is finished by an answer that reads as one, which is how the tool counts it too. An answer file that is empty or cut short,
    // left by a window that closed as it wrote, finishes nothing, and the packet is answered again. Each answer is opened once while the relay runs.
    const answered=async(name:ReplyName,formats:string[]):Promise<boolean>=>{
     if(file(name)?.kind!=='file')return false;
     if(state.replied.get(where.key)===name)return true;
     const kept=await folder.openPacketFile(where.step_folder,where.packet_folder,name,RELAY.packet_json_bytes),body=kept?.bytes?parseJson(kept.bytes):null;
     if(!isObj(body)||typeof body.format!=='string'||!formats.includes(body.format))return false;
     state.replied.set(where.key,name);return true;
    };
    if(await answered('REFUSAL.json',['tsdpl-refusal.v1'])){found.set(where.key,{state:'refused',...where});continue;}
    if(await answered('RECEIPT.json',['tsdpl-receipt.v1',CARD_RECEIPT])){found.set(where.key,{state:'placed',...where});continue;}
    state.replied.delete(where.key);
    // A packet folder holds the description of a file or a shot card. A folder with neither is not a packet and is passed over with nothing written.
    const described=file('CANDIDATE.json'),carded=file('CARD.json');if(!described&&!carded)continue;
    // Only a packet that still needs work counts toward what one turn reads, so answered packets never crowd out a new one.
    if(++examined>RELAY.folders_per_cycle){once('cap:outbox',()=>note('ignored',null,'More packets are waiting than one turn reads. The rest are read on the next turns.',[]));continue;}
    const refuse=async(echo:Echo,reasons:string[])=>{await refusal(where,echo,'relay',reasons);report.refused++;found.set(where.key,{state:'refused',...where});note('refused_here',step,'A packet that could not be read as one',reasons);};
    // A description read whole: its JSON, or why it could not be read. Null when the file went away meanwhile.
    const describe=async(name:string,entry:FolderItem):Promise<{raw:unknown}|{why:string}|null>=>{
     if(entry.kind!=='file')return {why:name+' is a link or is no regular file'};
     const opened=await folder.openPacketFile(where.step_folder,where.packet_folder,name,RELAY.packet_json_bytes);if(!opened)return null;
     if(!opened.bytes)return {why:name+' is larger than a packet description can be'};
     const raw=parseJson(opened.bytes);return raw===undefined?{why:name+' could not be read as JSON'}:{raw};
    };
    if(described&&carded){
     // A folder is one packet. One that holds both is neither, and the session is told so in writing with nothing sent for either.
     const a=await describe('CANDIDATE.json',described),b=await describe('CARD.json',carded),first=a&&'raw' in a?echoOf(a.raw):{packet_id:'',sha256:''};
     await refuse(first.packet_id||!b||!('raw' in b)?first:cardEcho(b.raw),['This folder holds a shot card and the packet of a file. Each goes in a folder of its own, so neither was read']);continue;
    }
    const got=await describe(carded?'CARD.json':'CANDIDATE.json',(carded||described) as FolderItem);if(!got)continue;
    if('why' in got){await refuse({packet_id:'',sha256:''},[got.why]);continue;}
    const raw=got.raw;
    if(!NAMES.packet_folder.test(item.name)){await refuse(carded?cardEcho(raw):echoOf(raw),['This folder is not named by the first 12 characters of the SHA-256 of its '+(carded?'card':'file')+', so it is not read as a packet']);continue;}
    const read=carded?await readCard(raw,{project_id:project,...where},cardRule):null,packet=carded?null:readPacket(raw,{project_id:project,...where},candidateRule),taken=read?.card||packet?.packet||null;
    if(!taken){await refuse((read||packet)!.echo,(read||packet)!.reasons);continue;}
    const twin=ids.get(taken.packet_id)||state.seen.get(taken.packet_id);
    if(twin&&twin!==where.key){await refuse((read||packet)!.echo,['This packet id is already used by another packet in this folder']);continue;}
    ids.set(taken.packet_id,where.key);found.set(where.key,read?.card?{state:'card',card:read.card}:{state:'waiting',packet:packet!.packet as Packet});
   }
  }
  return found;
 }
 // Ordinary producer requests never convey authority. A separate firsthand-owner-chat attestation follows
 // the same authenticated browser boundary as reopen, and is visibly recorded as relayed, never as an owner tap.
 async function carryVoiceBatch(name:string):Promise<void>{
  const owner=name.startsWith('voiceauthorize-'),prefix=owner?'voiceauthorize-':'voicebatch-',id=NAMES.request.exec(name)?.[2]||'',event=relayEventId(project,(owner?'a':'v')+id);
  if((state.tries.get(event)?.next||0)>now())return;
  const file=await folder.openRequest(name,VOICE_BATCH_LIMITS.request_bytes);if(!file)return;
  const raw=file.bytes?parseJson(file.bytes):null;
  const valid=isObj(raw)&&sameSet(Object.keys(raw),['format','request_id','project_id','created_at','payload'])&&raw.format==='tsdpl-voice-batch-request.v1'&&raw.request_id===id&&raw.project_id===project&&isTime(raw.created_at)&&(owner?voiceOwnerRequestSchema:voiceOperationSchema).safeParse(raw.payload).success;
  let response:Record<string,unknown>;
  if(!valid)response={status:'refused',reason:'Malformed Voice request or missing explicit firsthand owner attestation'};
  else {
   const age=now()-Date.parse(raw.created_at as string),late=age>RELAY.reopen_stale_ms||age<-RELAY.reopen_ahead_ms;
   const out=await save(event,revision=>build.voicebatch(project,id,raw.payload,revision,owner),async()=>late?{kind:'refused',by:'relay',words:'The Voice request expired before it was saved; read status before creating another'}:null);
   if(out.kind==='later')return;
   response=out.kind==='refused'?{status:'refused',reason:out.words}:{status:'saved',result:out.result};
  }
  // If writing the answer fails, reconciliation returns dispatch_once:false. No replay can mint another permit.
  await folder.writeAnswer(prefix+id+'.answer.json',JSON.stringify({format:'tsdpl-voice-batch-answer.v1',request_id:id,project_id:project,answered_at:iso(now()),...response})+'\n');
  await folder.removeRequest(name);state.tries.delete(event);
 }
 // A superseded file and a restored approval. Each request is carried once under the one ID it has, like a reopen, and always answered in
 // writing beside it: recorded with what the Site saved, or refused with the reason. A request that waited ten minutes, or is dated ahead of this Mac, is
 // refused here once the Site has said it holds nothing under that ID.
 async function carryRelayed(name:string):Promise<void>{
  const kind=name.startsWith('supersede-')?'supersede' as const:'restore' as const,id=NAMES.request.exec(name)?.[2]||'',event=kind==='supersede'?supersedeEventId(project,id):restoreEventId(project,id);
  if(state.answers.has(name)){await answerRelayed(name,kind,id,null);return;}
  if((state.tries.get(event)?.next||0)>now())return;
  const opened=await folder.openRequest(name,RELAY.request_bytes);if(!opened)return;
  const read=opened.bytes?readRelayedRequest(parseJson(opened.bytes),kind,id,project):{refuse:'The request file is larger than a request can be'};
  let body:Record<string,unknown>;
  if('refuse' in read)body={outcome:'refused',reason:read.refuse};
  else{
   const asked=read.request,age=now()-Date.parse(asked.created_at),late=age>RELAY.reopen_stale_ms?'This request waited more than ten minutes for the relay, so it was not carried. Run the command again if it is still wanted':age<-RELAY.reopen_ahead_ms?'This request is dated ahead of the clock on this Mac, so it was not carried':null;
   const out=await save(event,revision=>asked.kind==='supersede'?build.supersede(project,asked,revision):build.restore(project,asked as RestoreRequest,revision),async()=>late?{kind:'refused',by:'relay',words:late}:null);
   if(out.kind==='later'){if(out.unsure)once('unsure:'+event,()=>note('waiting',null,kind==='supersede'?'A superseded file':'A restored approval',['The Site cannot yet say whether this was saved, so nothing is sent a second time. It is asked again shortly.']));return;}
   body=out.kind==='refused'?{outcome:'refused',reason:out.by==='app'&&out.status===400&&/^Unknown production action/.test(out.words)?'The Site is on an older release':out.words}:{outcome:'recorded',reason:kind==='supersede'?'Recorded with its job and charge. Nothing was placed and nothing waits on him':'His approval of that file is restored on his words, relayed from chat',result:out.result};
   state.tries.delete(event);
   if(body.outcome==='recorded')note(kind==='supersede'?'superseded':'restored',asked.step,kind==='supersede'?'Paid file recorded as superseded':'Approval restored on your word in chat',[asked.step+(asked.kind==='restore'?': "'+plainText(asked.his_words,200)+'"':': '+plainText((asked as SupersedeRequest).reason,200))]);
  }
  await answerRelayed(name,kind,id,body);
 }
 // An act on his word, carried once under the one ID it has and always answered in writing beside it: done, with what
 // the Site answered, or refused with the reason. One that waited ten minutes, or is dated ahead of this Mac, is refused here once the Site holds nothing under it.
 async function carryAct(name:string):Promise<void>{
  const id=NAMES.request.exec(name)?.[2]||'',event=actEventId(project,id);
  if(state.answers.has(name)){await answerRelayed(name,'act',id,null);return;}
  if((state.tries.get(event)?.next||0)>now())return;
  const opened=await folder.openRequest(name,RELAY.request_bytes);if(!opened)return;
  const read=opened.bytes?readActFile(parseJson(opened.bytes),project,now()):{refuse:['The request file is larger than a request can be']};
  let body:Record<string,unknown>;
  if('refuse' in read||read.request.id!==id)body={outcome:'refused',reason:'refuse' in read?read.refuse.join('. '):'The file name and the request inside it name different requests'};
  else{
   const asked=read.request,age=now()-read.at,late=age>RELAY.reopen_stale_ms?'This request waited more than ten minutes for the relay, so it was not carried. Run the command again if it is still wanted':age<-RELAY.reopen_ahead_ms?'This request is dated ahead of the clock on this Mac, so it was not carried':null;
   const out=await save(event,revision=>build.act(project,asked,revision),async()=>late?{kind:'refused',by:'relay',words:late}:null);
   if(out.kind==='later'){if(out.unsure)once('unsure:'+event,()=>note('waiting',null,'An act on his word',['The Site cannot yet say whether this was saved, so nothing is sent a second time. It is asked again shortly.']));return;}
   body=out.kind==='refused'?{outcome:'refused',reason:out.by==='app'&&out.status===400&&/^Unknown production action/.test(out.words)?'The Site is on an older release':out.words}:{outcome:'done',reason:'Done on his word, and recorded with his words',result:out.result};
   state.tries.delete(event);
   if(body.outcome==='done'&&(asked.act==='draft_registration'||asked.act==='withdraw_registration'))state.reg_due=true;
   note(body.outcome==='done'?'acted':'act_refused',null,body.outcome==='done'?'Done on your word in chat':'Not done on your word',[asked.act.replace(/_/g,' ')+': "'+plainText(asked.his_words,200)+'"'+(body.outcome==='done'?'':' · '+plainText(String(body.reason),200))]);
  }
  await answerRelayed(name,'act',id,body);
 }
 async function answerRelayed(name:string,kind:'supersede'|'restore'|'act',id:string,body:Record<string,unknown>|null):Promise<void>{
  if(state.stopped)return;
  const text=state.answers.get(name)||JSON.stringify({format:RELAYED_ANSWER_FORMAT,kind,request_id:id,answered_at:iso(now()),outcome:body?.outcome,reason:plainText(String(body?.reason||''),600).trim(),...(isObj(body?.result)?{result:body!.result}:{})});
  try{await folder.writeAnswer(name.replace(/\.json$/,'.answer.json'),text);state.answers.delete(name);if(state.stopped)return;await folder.removeRequest(name).catch(()=>undefined);}
  catch{state.answers.set(name,text);state.problem={kind:'folder',text:'An answer could not be written into the folder. Check that this window may still use it.'};}
 }
 async function lookRequests():Promise<{fresh:{id:string;at:number}[];withdraws:Withdraw[];reopens:Reopen[];plans:PlanAsked[]}>{
  const fresh:{id:string;at:number}[]=[],withdraws:Withdraw[]=[],reopens:Reopen[]=[],plans:PlanAsked[]=[],listed=new Set<string>();let examined=0;
  for(const item of await folder.listRequests()){
   if(item.kind!=='file'||!NAMES.request.test(item.name))continue;
   listed.add(item.name);
   if(item.name.startsWith('voicebatch-')||item.name.startsWith('voiceauthorize-')){if(++examined<=RELAY.reopens_per_cycle)await carryVoiceBatch(item.name);continue;}
   if(item.name.startsWith('supersede-')||item.name.startsWith('restore-')){if(++examined<=RELAY.reopens_per_cycle)await carryRelayed(item.name);continue;}
   if(item.name.startsWith('act-')){if(++examined<=RELAY.reopens_per_cycle)await carryAct(item.name);continue;}
   // A reopen request is always answered in writing. One that cannot be read as a request of this commercial is answered here, as refused, and nothing is
   // sent for it. One that reads as a request is handed on whatever its age: this relay or an earlier window may already have sent it, so how long it waited
   // is judged in reopen(), and only once the Site has said that it holds nothing under the request's ID.
   if(item.name.startsWith('reopen-')){
    if(state.answers.has(item.name)||reopens.length>=RELAY.reopens_per_cycle)continue;
    const opened=await folder.openRequest(item.name,RELAY.request_bytes);if(!opened)continue;
    const read=opened.bytes?readReopen(parseJson(opened.bytes),item.name,project):{refuse:['The request file is larger than a request can be'],steps:[]};
    if('reopen' in read){reopens.push(read.reopen);continue;}
    await answer(item.name,read.steps.map(step=>({step,outcome:'refused' as const,reason:read.refuse.join('. ')})));note('reopen_refused',read.steps.length===1?read.steps[0]:null,REFUSED_HERE,read.refuse);continue;
   }
   // A shot-list request is read and answered the same way, one per turn at most.
   if(item.name.startsWith('plan-')){
    if(state.answers.has(item.name)||plans.length>=1)continue;
    const opened=await folder.openRequest(item.name,RELAY.request_bytes);if(!opened)continue;
    const read=opened.bytes?readPlanRequest(parseJson(opened.bytes),item.name,project):{refuse:['The request file is larger than a request can be'],shots:[]};
    if('plan' in read){plans.push(read.plan);continue;}
    await answerPlan(item.name,read.shots.map(shot=>({op:'unknown',shot_id:shot,outcome:'refused' as const,reason:read.refuse.join('. ')})),{changed:false});note('plan_refused',null,PLAN_REFUSED_HERE,read.refuse);continue;
   }
   // A request that could not be read is left alone and not opened again. A fresh request that was answered is named by the next read
   // as long as its file stays, and is not opened again either. Neither counts toward what one turn reads.
   if(state.unread.has(item.name))continue;
   const before=state.asked_fresh.get(item.name);if(before&&state.answered.has(before.id)){fresh.push(before);continue;}
   if(++examined>RELAY.requests_per_cycle){once('cap:requests',()=>note('ignored',null,'More requests are waiting than one turn reads. The rest are read on the next turns.',[]));continue;}
   const opened=await folder.openRequest(item.name,RELAY.request_bytes),read=opened?.bytes?readRequest(parseJson(opened.bytes),item.name,project):null;
   if(!opened)continue;
   if(!read){state.unread.add(item.name);once('request:'+item.name,()=>note('ignored',null,'A request in the folder could not be read as a request, so it was left alone',[item.name]));continue;}
   if('fresh' in read){fresh.push(read.fresh);state.asked_fresh.set(item.name,read.fresh);}
   else if('withdraw' in read)withdraws.push(read.withdraw);
   else{await folder.removeRequest(item.name).catch(()=>undefined);once('request:'+item.name,()=>note('ignored',null,'A withdraw request named another commercial and was removed',[item.name]));}
  }
  for(const name of [...state.asked_fresh.keys()])if(!listed.has(name))state.asked_fresh.delete(name);
  for(const name of [...state.unread])if(!listed.has(name))state.unread.delete(name);
  for(const name of [...state.answers.keys()])if(!listed.has(name))state.answers.delete(name);
  return {fresh:fresh.sort((a,b)=>b.at-a.at),withdraws,reopens:reopens.sort((a,b)=>a.created_at-b.created_at||(a.name<b.name?-1:1)),plans};
 }
 // The answer to one reopen request, written whole beside it, and then the request is removed. An answer that could not be written is kept and
 // written first on the next turn, and its request is not carried a second time meanwhile.
 async function answer(name:string,steps:AnswerStep[]):Promise<void>{
  if(state.stopped)return;
  const id=NAMES.request.exec(name)?.[2]||'',text=state.answers.get(name)||JSON.stringify({format:REOPEN_ANSWER_FORMAT,request_id:id,answered_at:iso(now()),steps:steps.slice(0,REOPEN_LIMITS.steps).map(item=>({step:plainText(item.step,120),outcome:item.outcome,reason:plainText(item.reason,600).trim(),...(item.saved?{saved:item.saved}:{})}))},null,2)+'\n';
  try{await folder.writeAnswer('reopen-'+id+'.answer.json',text);state.answers.delete(name);if(state.stopped)return;await folder.removeRequest(name).catch(()=>undefined);}
  catch{state.answers.set(name,text);state.problem={kind:'folder',text:'An answer could not be written into the folder. Check that this window may still use it.'};}
 }
 // REOPEN ON THE OWNER'S WORD. One request a session wrote is carried once, under the one ID its request has, so a reply that never arrived is settled by
 // asking the Site what it saved. The Site answers for each step, and that answer is written into the folder as it stands. A Site that does not know the
 // action is an older release, and the answer says so. The gate is read again before the answer is written. Its saved decision identity is carried even
 // when that read or write fails, so a later Undo is still told. The retake still needs its own check against a usable gate. The one action this builds is
 // a reopen, recorded as relayed by the session; it can approve nothing.
 async function reopen(asked:Reopen,answers:string[],report:CycleReport):Promise<void>{
  const id=relayEventId(project,'o'+asked.id);if((state.tries.get(id)?.next||0)>now())return;
  // A request that waited more than ten minutes for the relay, or is dated ahead of this Mac's clock, is refused here and never sent. That is said only
  // after the Site has answered that nothing is recorded under this ID. A request the Site saved, whose reply or whose answer file was lost on the way, is
  // answered from what the Site saved however old it is, so a session is never told that nothing was carried while the step stands sent back.
  const age=now()-asked.created_at,late=age>RELAY.reopen_stale_ms?'This request waited more than ten minutes for the relay, so it was not carried. Run tsdpl reopen again if he still wants the change':age<-RELAY.reopen_ahead_ms?'This request is dated ahead of the clock on this Mac, so it was not carried':null;let here=false;
  const out=await save(id,revision=>build.reopen(project,asked,revision),async()=>{if(!late)return null;here=true;return {kind:'refused',by:'relay',words:late};});
  if(out.kind==='later'){if(out.unsure)once('unsure:'+id,()=>note('waiting',null,'A reopen request',['The Site cannot yet say whether this was saved, so nothing is sent a second time. It is asked again shortly.']));return;}
  let steps:AnswerStep[];
  if(out.kind==='refused'){
   const words=out.by==='app'&&out.status===400&&/^Unknown production action/.test(out.words)?'The Site is on an older release':out.words;
   steps=asked.steps.map(step=>({step,outcome:'refused',reason:words}));
  }else{
   // The Site's saved answer has to be the answer to this request: its id, and one outcome for each step asked, in order. Anything else under this ID is claimed as nothing.
   const given=out.result.steps,sound=out.result.request_id===asked.id&&Array.isArray(given)&&given.length===asked.steps.length&&given.every((item,i)=>isObj(item)&&item.step===asked.steps[i]&&(item.outcome==='reopened'||item.outcome==='already_open'||item.outcome==='refused')&&typeof item.reason==='string'&&(!Object.prototype.hasOwnProperty.call(item,'saved')||(item.outcome==='reopened'&&readReopenSaved(item.saved,project)?.note===asked.his_words)));
   steps=sound?(given as AnswerStep[]).map(item=>{const saved=readReopenSaved(item.saved,project);return {step:item.step,outcome:item.outcome,reason:item.reason,...(saved?{saved}:{})};}):asked.steps.map(step=>({step,outcome:'refused',reason:'The Site holds another answer under this request, so nothing is claimed'}));
  }
  state.tries.delete(id);
  const sent=steps.filter(item=>item.outcome==='reopened').map(item=>item.step);
  if(sent.length){const again=await probe();if(again)await verifiedRead(again,answers,report);}
  await answer(asked.name,steps);
  if(sent.length)note('reopened',sent.length===1?sent[0]:null,sent.length===1?'Sent back on your word in chat':'Sent back on your word in chat: '+sent.length+' steps',[...(sent.length===1?[]:[sent.slice(0,12).join(', ')]),'Relayed by the session of this commercial. Undo is on the review page, on each step.']);
  else if(here&&late)note('reopen_refused',asked.steps.length===1?asked.steps[0]:null,REFUSED_HERE,[late]);
  else note('reopen_refused',asked.steps.length===1?asked.steps[0]:null,'A reopen request reopened nothing',steps.slice(0,12).map(item=>item.step+': '+item.reason));
 }
 // The answer to one shot-list request, written whole beside it under plan-<its id>.answer.json, and then the request is removed, as for a reopen.
 type PlanSummary={changed:boolean;plan_version?:number;set_aside?:unknown;waits_again?:unknown};
 async function answerPlan(name:string,ops:PlanAnswerOp[],summary:PlanSummary):Promise<void>{
  if(state.stopped)return;
  const id=NAMES.request.exec(name)?.[2]||'',text=state.answers.get(name)||JSON.stringify({format:PLAN_ANSWER_FORMAT,request_id:id,answered_at:iso(now()),changed:summary.changed,ops:ops.slice(0,PLAN_LIMITS.ops).map(item=>({op:plainText(item.op,12),shot_id:plainText(item.shot_id,100),outcome:item.outcome,reason:plainText(item.reason,600).trim()})),...(summary.changed&&typeof summary.plan_version==='number'?{plan_version:summary.plan_version}:{}),...(summary.changed&&Array.isArray(summary.set_aside)?{set_aside:summary.set_aside.slice(0,PLAN_LIMITS.ops)}:{}),...(summary.changed&&Array.isArray(summary.waits_again)?{waits_again:summary.waits_again.filter((w):w is string=>typeof w==='string').slice(0,40).map(w=>plainText(w,200))}:{})},null,2)+'\n';
  try{await folder.writeAnswer('plan-'+id+'.answer.json',text);state.answers.delete(name);if(state.stopped)return;await folder.removeRequest(name).catch(()=>undefined);}
  catch{state.answers.set(name,text);state.problem={kind:'folder',text:'An answer could not be written into the folder. Check that this window may still use it.'};}
 }
 // THE SHOT LIST ON THE OWNER'S WORD. Carried once under the one ID its request has, like a reopen, and answered from what the Site saved. A request that
 // waited more than ten minutes, or is dated ahead of this Mac, is refused here once the Site has said it holds nothing under that ID.
 async function plan(asked:PlanAsked,answers:string[],report:CycleReport):Promise<void>{
  const id=relayEventId(project,'n'+asked.id);if((state.tries.get(id)?.next||0)>now())return;
  const age=now()-asked.created_at,late=age>RELAY.reopen_stale_ms?'This request waited more than ten minutes for the relay, so it was not carried. Run tsdpl plan again if he still wants the change':age<-RELAY.reopen_ahead_ms?'This request is dated ahead of the clock on this Mac, so it was not carried':null;let here=false;
  const out=await save(id,revision=>build.plan(project,asked,revision),async()=>{if(!late)return null;here=true;return {kind:'refused',by:'relay',words:late};});
  if(out.kind==='later'){if(out.unsure)once('unsure:'+id,()=>note('waiting',null,'A shot-list request',['The Site cannot yet say whether this was saved, so nothing is sent a second time. It is asked again shortly.']));return;}
  let ops:PlanAnswerOp[],summary:PlanSummary={changed:false};
  if(out.kind==='refused'){
   const words=out.by==='app'&&out.status===400&&/^Unknown production action/.test(out.words)?'The Site is on an older release':out.words;
   ops=asked.ops.map(op=>({op:op.op,shot_id:op.shot_id,outcome:'refused',reason:words}));
  }else{
   const given=out.result.ops,sound=out.result.request_id===asked.id&&Array.isArray(given)&&given.length===asked.ops.length&&given.every((item,i)=>isObj(item)&&item.shot_id===asked.ops[i].shot_id&&item.op===asked.ops[i].op&&(item.outcome==='done'||item.outcome==='refused')&&typeof item.reason==='string');
   ops=sound?(given as PlanAnswerOp[]).map(item=>({op:item.op,shot_id:item.shot_id,outcome:item.outcome,reason:item.reason})):asked.ops.map(op=>({op:op.op,shot_id:op.shot_id,outcome:'refused',reason:'The Site holds another answer under this request, so nothing is claimed'}));
   if(sound&&out.result.changed===true)summary={changed:true,plan_version:typeof out.result.plan_version==='number'?out.result.plan_version:undefined,set_aside:out.result.set_aside,waits_again:out.result.waits_again};
  }
  state.tries.delete(id);
  if(summary.changed){const again=await probe();if(again)await verifiedRead(again,answers,report);}
  await answerPlan(asked.name,ops,summary);
  if(summary.changed)note('planned',null,'Shot list changed on your word in chat',[ops.map(o=>o.op+' '+o.shot_id).slice(0,12).join(', '),'Relayed by the session of this commercial. Undo is on the review page.']);
  else if(here&&late)note('plan_refused',null,PLAN_REFUSED_HERE,[late]);
  else note('plan_refused',null,'A shot-list request changed nothing',ops.slice(0,12).map(item=>item.shot_id+': '+item.reason));
 }
 // A version this relay registered whose bytes cannot be stored is withdrawn, so the step is not left holding an empty version.
 // The packet gets its refusal once the Site has answered the withdrawal; until then it stays as it is and is tried again.
 async function abandon(packet:Packet,id:string,versionId:string,why:string[],by:By):Promise<boolean>{
  const token='x'+id.slice(-32),out=await save(relayEventId(project,token),revision=>build.withdraw(project,token,revision,versionId,packet.file.sha256,'The relay could not store the bytes of this file'));
  // At intake the Site takes no withdrawal either. It is tried again, and the packet is answered once the owner returns the commercial to review.
  if(out.kind==='later'||(out.kind==='refused'&&out.status===423)){if(out.kind==='refused')tryOf(relayEventId(project,token)).next=now()+RELAY.retry_ms;return false;}
  state.registered.delete(id);const reasons=out.kind==='refused'?[...why,'The version it was registered as could not be withdrawn: '+out.words]:out.result.withdrawn===false||(typeof out.result.version_id==='string'&&out.result.version_id!==versionId)?[...why,'The Site did not say the version it was registered as was withdrawn']:why;
  await refusal(packet,{packet_id:packet.packet_id,sha256:packet.file.sha256},by,reasons);note(refusedAs(by),packet.step,packet.file.name,['It was registered and its bytes could not be stored, so that version was withdrawn',...reasons]);return true;
 }
 // moved: the line changed by this relay's hand. done: the packet has its answer.
 async function place(packet:Packet,id:string,report:CycleReport):Promise<{moved:boolean;done:boolean}>{
  const echo={packet_id:packet.packet_id,sha256:packet.file.sha256},known=state.registered.get(id);
  const refuse=async(reasons:string[],by:By='relay')=>{
   if(known){const done=await abandon(packet,id,known.version_id,reasons,by);if(done)report.refused++;else tryOf(id).next=now()+RELAY.retry_ms;return {moved:done,done};}
   report.refused++;await refusal(packet,echo,by,reasons);note(refusedAs(by),packet.step,packet.file.name,reasons);return {moved:false,done:true};
  };
  const entry=(await folder.listPacket(packet.step_folder,packet.packet_folder)).find(f=>f.name===packet.file.stored_as);
  if(!entry)return refuse(['The file named in the packet is not in the packet folder']);
  if(entry.kind!=='file')return refuse(['The file named in the packet is a link or is no regular file']);
  const opened=await folder.openPacketFile(packet.step_folder,packet.packet_folder,packet.file.stored_as,RELAY.file_bytes);
  if(!opened)return refuse(['The file named in the packet could not be opened']);
  if(opened.size>RELAY.file_bytes)return refuse(['The file is larger than 100 MB']);
  if(opened.size!==packet.file.size_bytes||!opened.bytes||opened.bytes.byteLength!==opened.size)return refuse(['The file is '+opened.size+' bytes and the packet says '+packet.file.size_bytes]);
  const bytes=opened.bytes;
  if(await hash(bytes)!==packet.file.sha256)return refuse(['The bytes of the file differ from the SHA-256 in its name and in the packet']);
  let duration:number|null=null;
  // The length of a clip or a sound goes into the register and nowhere else, so it is read only when a register is about to be sent.
  // A length that cannot be read now leaves the packet waiting: it is said once in the window and tried again, and it is never a refusal.
  const measure=async():Promise<Saved|null>=>{
   if(!/^(?:audio|video)\//.test(packet.file.mime))return null;
   const got=deps.duration?await deps.duration(bytes,packet.file.mime).catch(()=>'later' as const):null;
   if(got==='front'||got==='later'||(got!==null&&typeof got!=='number')){
    tryOf(id).next=now()+RELAY.retry_ms;if(got==='front')state.front.set(packet.key,id);else state.front.delete(packet.key);
    once('length:'+(got==='front'?'front:':'later:')+packet.key,()=>note('waiting',packet.step,packet.file.name,[got==='front'?'Waiting for this window to be in front. The length of this kind of file can be read only while the window is showing.':'The browser did not give the length of this file in time. It is tried again.']));
    return {kind:'later'};
   }
   state.front.delete(packet.key);
   if(got===null||!Number.isSafeInteger(got)||got<=0||got>4*60*60*1000)return {kind:'refused',by:'relay',words:'The length of this file could not be read in this browser, so it could not be reviewed here'};
   duration=got;return null;
  };
  let version=known;
  if(!version){
   const out=await save(id,revision=>build.register(project,id,packet,revision,duration),measure);
   if(out.kind==='later'){if(out.unsure)once('unsure:'+id,()=>note('waiting',packet.step,packet.file.name,['The Site cannot yet say whether this was saved, so nothing is sent a second time. It is asked again shortly.']));return {moved:false,done:false};}
   if(out.kind==='refused')return refuse([out.words],out.by);
   const {version_id,asset_id}=out.result;
   if(typeof version_id!=='string'||!VERSION_ID.test(version_id)||typeof asset_id!=='string'||!VERSION_ID.test(asset_id)){tryOf(id).next=now()+RELAY.retry_ms;return {moved:false,done:false};}
   // The Site alone says that a version was placed beside its step, and the receipt repeats it as one of two words written here.
   version={version_id,asset_id,beside:besideOf(out.result.beside)};state.registered.set(id,version);state.seen.set(packet.packet_id,packet.key);
  }
  // While the bytes are on their way the window says so: one large file can take minutes.
  state.doing={what:'placing',name:plainText(packet.file.name,240),since:now()};
  let stored:SiteReply;try{stored=await send(build.bytes(project,version.asset_id,packet.file.mime,bytes));}finally{state.doing=null;}
  if(stored.status!==200){
   // The owner moved the commercial out of review after the register was saved. The bytes wait for him to return it, however long that
   // is: the version is not withdrawn and the packet is not refused.
   if(stored.status===423){tryOf(id).next=now()+RELAY.retry_ms;once('stage:'+id,()=>note('waiting',packet.step,packet.file.name,['This commercial is not at review, so the bytes of this file wait. They go up when the owner returns it to review.']));return {moved:!known,done:false};}
   const final=FINAL.includes(stored.status);if(!final&&!spent(tryOf(id)))return {moved:!known,done:false};
   // Bytes the Site refused are its refusal, in its words. Bytes it failed to store for ten minutes are the relay giving up, with the Site's last answer.
   const done=await abandon(packet,id,version.version_id,[final?said(stored):'The Site did not take the bytes of this file in ten minutes of trying. Its last answer was: '+said(stored)],final?'app':'relay');if(done)report.refused++;return {moved:true,done};
  }
  const link=origin+'/production-line?project_id='+encodeURIComponent(project)+'&step='+encodeURIComponent(packet.step)+'&v='+encodeURIComponent(version.version_id);
  // A final offered with its assembly is bound to it now, so it reaches him ready for his ticks and Approve. Its request ID is the relay's
  // b and the version's own hex, so a relay that takes over asks the Site for the same bind and never makes a second. A bind that does not go through leaves
  // the file placed and his Confirm on the page, and the receipt says why.
  let bound:true|string|null=null;
  if(packet.step==='final'&&isObj((packet.candidate as {assembly?:unknown}).assembly)&&!version.beside){
   const id=relayEventId(project,'b'+version.version_id.replace(/-/g,'')),versionId=version.version_id,out=await save(id,revision=>build.bind(project,id,versionId,revision));
   bound=out.kind==='saved'?true:out.kind==='refused'?out.words:'The Site could not be asked yet. Confirm assembly stays on the page.';
  }
  await reply(packet,'RECEIPT.json',{format:'tsdpl-receipt.v1',packet_id:packet.packet_id,sha256:packet.file.sha256,version_id:version.version_id,placed_at:iso(now()),link,...(version.beside?{beside:version.beside}:{}),...(bound===true?{bound:true}:bound?{not_bound:bound}:{})});
  const facts=[packet.candidate.tier==='draft'?'480p draft':packet.candidate.tier==='final'?'1080p final':'',sized(packet.file.size_bytes)].filter(Boolean).join(' · ');state.tries.delete(id);report.placed++;
  // A take held back under his likeness gate is kept as evidence and never waits on him, so the window does not list it as placed for his review.
  if(version.beside==='held_back')note('beside',packet.step,packet.file.name,['Held back under your likeness gate. It is stored beside its step as evidence and does not wait on you.',facts]);
  else if(version.beside==='alternate')note('beside',packet.step,packet.file.name,['Stored beside its step as one option of a set.',facts],link);
  else note('placed',packet.step,packet.file.name,[facts],link);
  return {moved:true,done:true};
 }
 // A shot card, carried through the same save as a file: asked for by its request id first, sent once, and answered in writing. It places words for him to
 // read on the shot's reference step and can decide nothing. moved: the line changed by this relay's hand. done: the card has its answer.
 async function placeCard(card:CardPacket,id:string,report:CycleReport):Promise<{moved:boolean;done:boolean}>{
  if(state.unknown.has('relay_card'))return {moved:false,done:false};
  const echo={packet_id:card.packet_id,sha256:card.sha256},title='Shot card for '+card.shot_id;
  // A Site whose database has no table for cards yet answers 503 and saves nothing. The card waits for as long as that takes.
  const out=await save(id,revision=>build.card(project,id,card,revision),undefined,reply=>reply.status===503);
  if(out.kind==='later'){
   if(out.unsure)once('unsure:'+id,()=>note('waiting',card.step,title,['The Site cannot yet say whether this was saved, so nothing is sent a second time. It is asked again shortly.']));
   if(out.waits)once('card:wait:'+id,()=>note('waiting',card.step,title,['The Site cannot keep a shot card yet, so this card waits and is tried again.',out.waits as string]));
   return {moved:false,done:false};
  }
  if(out.kind==='refused'){
   // A Site from before shot cards does not know the request. The card is left as it lies, with nothing written, and no card is sent again from this relay.
   if(out.by==='app'&&out.status===400&&/^Unknown (?:production action|reply form)/.test(out.words)){state.unknown.add('relay_card');once('card:unknown',()=>note('waiting',null,'This Site does not take shot cards yet, so none are sent from here',['The cards stay in the folder as they are. Reload this window once the Site has been updated.']));return {moved:false,done:false};}
   report.refused++;await refusal(card,echo,out.by,[out.words]);note(refusedAs(out.by),card.step,title,[out.words]);state.tries.delete(id);return {moved:false,done:true};
  }
  const {card_id,number}=out.result;
  if(typeof card_id!=='string'||!DECISION_ID.test(card_id)||typeof number!=='number'||!Number.isSafeInteger(number)||number<1||number>99){tryOf(id).next=now()+RELAY.retry_ms;return {moved:false,done:false};}
  state.seen.set(card.packet_id,card.key);
  // The link opens the shot's reference step, where the card stands in the frame the still will later stand in.
  const link=origin+'/production-line?project_id='+encodeURIComponent(project)+'&step='+encodeURIComponent(card.step);
  await reply(card,'RECEIPT.json',{format:CARD_RECEIPT,packet_id:card.packet_id,sha256:card.sha256,card_id,number,placed_at:iso(now()),link});
  state.tries.delete(id);report.cards++;note('card',card.step,'Shot card v'+number+' for '+card.shot_id,['Free. It waits on you, and no still is bought for this shot until you have approved it.'],link);
  return {moved:true,done:true};
 }
 // A withdraw request. A packet that was never placed is refused in writing; a placed one is withdrawn on the Site while it still waits on the owner.
 async function withdraw(w:Withdraw,outbox:Map<string,Found>):Promise<boolean>{
  const key=folderOf(w.step)+'/'+w.sha256.slice(0,12),found=outbox.get(key),id=withdrawId(w),t=state.tries.get(id),where={key,step_folder:folderOf(w.step),packet_folder:w.sha256.slice(0,12)};
  if(t&&t.next>now()||found?.state==='finishing')return false;
  const done=async(title:string,detail:string[]=[])=>{await folder.removeRequest(w.name).catch(()=>undefined);state.tries.delete(id);note('withdrawn',w.step,title,detail);};
  if(!found||found.state==='refused'){await done('A withdraw request named a packet that is not waiting in this folder, so nothing was withdrawn');return false;}
  // A card is never withdrawn by its session: a newer card replaces it, and only the owner takes his word on one back.
  if(found.state==='card'){await done('A withdraw request named a shot card, so nothing was withdrawn. A newer card replaces an older one');return false;}
  const because=w.reason?['The session said: '+w.reason]:[],echo={packet_id:w.packet_id,sha256:w.sha256};
  let versionId:string|null=null;
  if(found.state==='waiting'){
   if(found.packet.packet_id!==w.packet_id||found.packet.file.sha256!==w.sha256){await done('A withdraw request named a packet that is not the one in this folder, so nothing was withdrawn');return false;}
   const placing=await registerId(found.packet),sent=state.registered.get(placing),earlier=sent?null:await receiptOf(placing);
   if(!sent&&earlier?.kind==='clear'){await refusal(where,echo,'relay',['Withdrawn by the session before it was placed',...because]);outbox.set(key,{state:'refused',...where});await done('A packet was withdrawn before it was placed',because);return false;}
   const result=earlier?.kind==='saved'?earlier.result:null;versionId=sent?sent.version_id:typeof result?.version_id==='string'&&VERSION_ID.test(result.version_id)?result.version_id:null;
   if(!versionId){tryOf(id).next=now()+RELAY.retry_ms;return false;}
  }else{
   const opened=await folder.openPacketFile(where.step_folder,where.packet_folder,'RECEIPT.json',RELAY.request_bytes),receipt=opened?.bytes?parseJson(opened.bytes):null;
   if(!isObj(receipt)||receipt.format!=='tsdpl-receipt.v1'||receipt.packet_id!==w.packet_id||receipt.sha256!==w.sha256||typeof receipt.version_id!=='string'||!VERSION_ID.test(receipt.version_id)||(w.version_id!==null&&w.version_id!==receipt.version_id)){await done('A withdraw request did not match the receipt in its packet folder, so nothing was withdrawn');return false;}
   versionId=receipt.version_id;
  }
  const out=await save(id,revision=>build.withdraw(project,'w'+w.id,revision,versionId as string,w.sha256,w.reason));
  if(out.kind==='later')return false;
  if(out.kind==='refused'){await done('The app did not withdraw the version',[out.words]);return false;}
  // The Site's saved answer has to say that this version was withdrawn. Anything else under this id is some other request's.
  if(out.result.withdrawn!==true||out.result.version_id!==versionId){await done('The Site holds another answer under this request, so nothing is claimed and nothing was withdrawn');return false;}
  if(found.state==='waiting'){state.registered.delete(await registerId(found.packet));await refusal(where,echo,'relay',['Withdrawn by the session',...because]);outbox.set(key,{state:'refused',...where});}
  await done('Withdrew the version the session asked to withdraw',because);return true;
 }
 // Reading files, each carried once. One that does not pass the strict reading is refused here and nothing is sent for it.
 async function carryReadings():Promise<void>{
  let examined=0;
  for(const item of await folder.listReadings()){
   if(item.kind!=='file'||!NAMES.reading.test(item.name)||++examined>12)continue;
   const opened=await folder.openReading(item.name,RELAY.reading_bytes);if(!opened)continue;
   const mark=opened.bytes?await hash(opened.bytes):'f'.repeat(64);
   if(state.readings.get(item.name)===mark)continue;
   const account=item.name.slice(0,-5),t=state.tries.get('reading:'+mark);if(t&&t.next>now())continue;
   let text:string|null=null;try{text=opened.bytes?new TextDecoder('utf-8',{fatal:true}).decode(opened.bytes):null;}catch{text=null;}
   const parsed=text===null?{ok:false as const,errors:[opened.bytes?'The reading file is not text':'The reading file is larger than a reading can be']}:parseReadingFile(text,{commercial:project,account_id:account,now:now()});
   if(!parsed.ok){state.readings.set(item.name,mark);note('reading_refused',null,'A reading file for '+account+' was refused here and nothing was sent',parsed.errors);continue;}
   const sent=await send(build.reading(project,mark.slice(0,32),parsed.reading));
   if(sent.status===200){state.readings.set(item.name,mark);state.tries.delete('reading:'+mark);note('reading',null,'Carried the balance a session read for '+account,[formatCredits(parsed.reading.credits)+' HF']);continue;}
   if(FINAL.includes(sent.status)||spent(tryOf('reading:'+mark))){state.readings.set(item.name,mark);state.tries.delete('reading:'+mark);note('reading_refused',null,'The app refused the reading for '+account,[said(sent)]);}
  }
 }
 // Question files, each carried once. One that does not pass the strict reading, or names another commercial, is refused here: it is said in the window
 // and nothing is sent for it. Nothing is ever written under asks. True when a question reached the Site on this turn.
 async function carryAsks():Promise<boolean>{
  if(state.unknown.has('relay_ask'))return false;
  let examined=0,carried=false;const listed=new Set<string>();
  for(const item of await folder.listAsks()){
   if(item.kind!=='file'||!NAMES.ask.test(item.name))continue;
   // A question file is written whole, once, and never changed, so one that was dealt with is known by its name and is not opened again.
   listed.add(item.name);if(state.questions.has(item.name)||++examined>RELAY.asks_per_cycle)continue;
   const opened=await folder.openAsk(item.name,RELAY.ask_bytes);if(!opened)continue;
   const mark=opened.bytes?await hash(opened.bytes):'f'.repeat(64),t=state.tries.get('ask:'+mark);if(t&&t.next>now())continue;
   const read=opened.bytes?readAsk(parseJson(opened.bytes),item.name,project):{reasons:['The file is larger than a question can be']};
   if(!('ask' in read)){state.questions.set(item.name,mark);note('ask_refused',null,'other' in read?'A question written for another commercial was left alone and nothing was sent':'A question file was refused here and nothing was sent','other' in read?[]:read.reasons);continue;}
   const ask=read.ask,sent=await send(build.ask(project,'q'+await digest([ask.ask_id,mark]),ask));
   // A Site from before questions does not know the request. The file is left as it lies and none is sent again from this relay.
   if(unknownTo(sent)){state.unknown.add('relay_ask');once('ask:unknown',()=>note('ask_refused',null,'This Site does not take questions from a session yet, so none are sent from here',['The question stays in the folder as it is. Reload this window once the Site has been updated.']));return carried;}
   if(sent.status===200){state.questions.set(item.name,mark);state.tries.delete('ask:'+mark);carried=true;note('ask',ask.step,'A question from the session is on your screen',[ask.question,ask.choices.map(choice=>choice.label).join(' · ')],origin?origin+'/production-line?project_id='+encodeURIComponent(project)+(ask.step?'&step='+encodeURIComponent(ask.step):''):null);continue;}
   if(FINAL.includes(sent.status)||sent.status===409||spent(tryOf('ask:'+mark))){state.questions.set(item.name,mark);state.tries.delete('ask:'+mark);note('ask_refused',ask.step,'The app did not take a question from this folder',[said(sent)]);}
  }
  for(const name of [...state.questions.keys()])if(!listed.has(name))state.questions.delete(name);
  return carried;
 }
 // The option a still was offered as, when it is one of a set: the set, and whether it is the session's lead. Read from the candidate as the rule rebuilt it.
 const optionOf=(packet:Packet):{set:string;lead:boolean}|null=>{const o=(packet.candidate as {option?:unknown}).option;return isObj(o)&&typeof o.set==='string'&&UUID.test(o.set)&&typeof o.lead==='boolean'?{set:o.set,lead:o.lead}:null;};
 // A question in the folder's gate that has no answer yet and was not dismissed.
 const askOpen=()=>{const asks=(state.gate?.file as {asks?:unknown}|undefined)?.asks;return Array.isArray(asks)&&asks.some(ask=>isObj(ask)&&ask.answer===null&&ask.dismissed!==true);};
 async function cycle():Promise<CycleReport>{
  const report:CycleReport={ran:false,asked_site:false,gate_read:false,gate_written:false,placed:0,cards:0,refused:0,problem:null};
  if(state.busy||state.stopped)return report;state.busy=true;report.ran=true;state.asked=false;state.problem=null;beat();
  const started=now();let failed:Problem|null=null;
  // The clock of this Mac was set back. Every time the relay was waiting for is forgotten, so it asks and reads now and does not sit
  // still until the old time comes round again.
  if(state.last_cycle_at!==null&&started<state.last_cycle_at){state.last_probe_at=null;state.beat_at=null;state.read_at=null;state.settle_at=null;if(state.unknown_at!==null)state.unknown_at=Math.min(state.unknown_at,started);state.later.clear();for(const t of state.tries.values()){t.next=0;t.since=Math.min(t.since,started);}}
  try{
   // Answers that could not be written last time are written first.
   for(const [key,left] of [...state.pending]){if(state.stopped)break;try{await folder.writeReply(left.step_folder,left.packet_folder,left.name,left.text);state.pending.delete(key);state.replied.set(key,left.name);}catch{/* Tried again on the next turn. */}}
   if(state.stopped)return report;
   for(const name of [...state.answers.keys()])await answer(name,[]);
   const outbox=await lookOutbox(report),requests=await lookRequests(),ready=(id:string)=>!((state.tries.get(id)?.next||0)>now());
   const oldest=<T extends {created_at:string;key:string}>(list:T[])=>list.sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||(a.key<b.key?-1:1));
   const waiting=oldest([...outbox.values()].flatMap(f=>f.state==='waiting'?[f.packet]:[])),cards=oldest([...outbox.values()].flatMap(f=>f.state==='card'?[f.card]:[]));
   const ids=new Map<string,string>();for(const packet of waiting)ids.set(packet.key,await registerId(packet));for(const card of cards)ids.set(card.key,relayEventId(project,await cardToken(card,hash)));
   const unanswered=requests.fresh.filter(r=>!state.answered.has(r.id)),due=waiting.filter(p=>ready(ids.get(p.key) as string)),dueCards=state.unknown.has('relay_card')?[]:cards.filter(c=>ready(ids.get(c.key) as string)),asked=requests.withdraws.filter(w=>ready(withdrawId(w))),wanted=requests.reopens.filter(r=>ready(relayEventId(project,'o'+r.id))),plansDue=requests.plans.filter(r=>ready(relayEventId(project,'n'+r.id)));
   // A set of stills reaches him whole: the session's lead is held back for as long as another option of its set lies unanswered in the outbox.
   const answeredNow=new Set<string>(),leadWaits=(packet:Packet)=>{const mine=optionOf(packet);return !!mine&&mine.lead&&waiting.some(other=>{const theirs=optionOf(other);return other.key!==packet.key&&!!theirs&&!theirs.lead&&theirs.set===mine.set&&!answeredNow.has(other.key)&&outbox.get(other.key)?.state==='waiting';});};
   // The requests a verified read answers: those not answered yet first, then those still in the folder.
   const answers=[...unanswered,...requests.fresh.filter(r=>state.answered.has(r.id))].map(r=>r.id).slice(0,8);
   for(const key of [...state.front.keys()])if(outbox.get(key)?.state!=='waiting')state.front.delete(key);
   let left=waiting.length+cards.length;
   // With nothing waiting and a check only just asked, this turn asks the Site nothing about the line. A turn that comes a little early still asks.
   const quiet=!due.length&&!dueCards.length&&!asked.length&&!wanted.length&&!plansDue.length&&!unanswered.length&&state.last_probe_at!==null&&started-state.last_probe_at<RELAY.probe_ms*.8,seen=quiet?null:await probe();
   if(seen){
    const moved=seen.token!==state.token;if(moved)state.settle_at=started+RELAY.settle_ms;
    const settle=state.settle_at!==null&&started>=state.settle_at;
    // His answer to a question moves no revision. Where the Site's check does not say when questions move, the gate is read again at a short pace while one is open.
    const asking=state.read_at!==null&&!state.asks_known&&started-state.read_at>=RELAY.ask_reread_ms&&askOpen();
    if(state.read_at===null||moved||settle||asking||unanswered.length>0||started-state.read_at>=RELAY.reread_ms)await verifiedRead(seen,answers,report);
    else if(state.gate&&seen.sent_at-state.gate.written_at>=RELAY.confirm_ms)await confirm(seen.sent_at,report);
    // A Site that did not take a report is asked once more four minutes on. That it took none may have been true only for a while: its table
    // arrived, or this release came back after a roll back, and a window left open then reports by itself.
    if(state.unknown.size&&state.unknown_at!==null&&started-state.unknown_at>=RELAY.reread_ms){state.unknown.clear();state.unknown_at=null;}
    // Delivery comes before any file is placed, since a large file can take minutes: a report that could not be sent before, then what the session's tool has read.
    await reportCarried();await carrySeen();
    // The new commercials drafted through this one, once a minute while one waits on him.
    if(state.gate)await carryRegistrations();
    // What a session asked for on his word comes next: the steps are sent back before any file is placed, so the retake that follows meets an open step.
    for(const one of wanted)await reopen(one,answers,report);
    // A change to the shot list on his word comes next, before any file is placed, so a file for a shot he removed is refused rather than placed.
    for(const one of plansDue)await plan(one,answers,report);
    let changed=false;
    // A question waits on him and a session waits on the answer, so it goes before any file.
    if(await carryAsks())changed=true;
    // Withdraw requests come first, so a packet withdrawn before it was placed is never placed.
    for(const w of asked)if(await withdraw(w,outbox))changed=true;
    // Cards before files, oldest first: a card is what a still waits for.
    for(const card of dueCards.slice(0,RELAY.cards_per_cycle)){const out=await placeCard(card,ids.get(card.key) as string,report);if(out.moved)changed=true;if(out.done)left--;}
    for(const packet of due.slice(0,RELAY.packets_per_cycle)){
     if(outbox.get(packet.key)?.state!=='waiting'){left--;continue;}
     if(leadWaits(packet)){once('lead:'+packet.key,()=>note('waiting',packet.step,packet.file.name,['This is the lead of a set of options. It goes up once the other options of its set have their answers, so the set reaches you whole.']));continue;}
     // A long turn: before the next file the gate is confirmed again, always on a fresh answer from the Site. A line that moved, by the
     // owner's hand or this relay's, is read again; one that did not is confirmed as it stands.
     if(state.last_probe_at!==null&&now()-state.last_probe_at>=RELAY.between_ms){const again=await probe(),had=state.read_at;if(again){if(again.token!==state.token){await verifiedRead(again,answers,report);if(state.read_at!==had)changed=false;}else await confirm(again.sent_at,report);}}
     const out=await place(packet,ids.get(packet.key) as string,report);if(out.moved)changed=true;if(out.done){left--;answeredNow.add(packet.key);}
    }
    // Shot S2a moved by this relay's own hand: read the gate again now, so the session sees its file placed on a read taken after the receipt.
    if(changed){const again=await probe();if(again)await verifiedRead(again,answers,report);}
   }
   state.waiting=left;
   if(quiet||seen)await carryReadings();
   // On a turn that asked the Site nothing about the line, a question that has just been written still goes up, and the gate is read again after it.
   if(quiet&&await carryAsks()){const again=await probe();if(again)await verifiedRead(again,answers,report);}
  }catch(error){
   failed=error instanceof Halt?error.problem:{kind:'folder',text:'The folder could not be read. Check that this window may still use it.'};
  }finally{state.busy=false;state.cycles++;state.last_cycle_at=now();beat();}
  // The Site said the commercial is closed, the sign-in is gone or its database is blocked. The gate on disk is replaced now, once, by one that opens nothing.
  if(failed&&(failed.kind==='closed'||failed.kind==='signed_out'||failed.kind==='blocked')&&!state.stopped&&(state.gate||state.locked_at===null)){await lock(failed.kind);if(state.locked_at!==null)report.gate_written=true;once('gate:held',()=>note('gate',null,'The gate file was replaced by one that opens nothing',[failed.text]));}
  if(failed)state.problem=failed;report.problem=state.problem;report.asked_site=state.asked;
  return report;
 }
 function view():RelayView{
  const held=state.gate;
  return {project_id:project,busy:state.busy,cycles:state.cycles,last_cycle_at:state.last_cycle_at,carried_at:state.carried_at,problem:state.problem,waiting:Math.max(0,state.waiting),front:state.front.size,doing:state.doing?{...state.doing}:null,delivery:{reported_revision:state.reported,reported_at:state.reported_at,off:state.unknown.has('relay_carried')||state.unknown.has('relay_seen')},guard:state.guard?{word:state.guard.word,last_run_at:state.guard.last_run_at}:null,pulse_at:pulse,
   gate:held?{written_at:held.written_at,read_at:held.read_at,line_revision:held.file.line_revision,stage:held.file.stage,waiting_on_owner:railFor(held.file.steps,[]).counts.waiting_on_you,readable:true}:state.locked_at!==null?{written_at:state.locked_at,read_at:state.locked_at,line_revision:null,stage:null,waiting_on_owner:0,readable:false}:null,events:state.events.map(e=>({...e,detail:[...e.detail]}))};
 }
 return {cycle,view,remembered:()=>({readings:Object.fromEntries(state.readings),seen:[...state.acks].slice(-2000),...(state.reported!==null&&state.reported_at!==null?{carried:{revision:state.reported,at:state.reported_at}}:{}),...(state.questions.size?{asks:Object.fromEntries([...state.questions].slice(-500))}:{})}),nudge:()=>{for(const id of state.front.values()){const t=state.tries.get(id);if(t)t.next=0;}},hold,abandon:giveUp,beat:reportBeat};
}

// THE FOLDER A WINDOW CARRIES IS THE ONE REMEMBERED NOW. The browser remembers one folder for a viewer and a commercial, and every relay window of that
// commercial shares it. A window loads it once, when it opens. Left open while he changes or forgets the folder in another window, it would later take over
// with the folder it loaded, write the gate there, report it as carried and put the old folder back as the remembered one. So a window asks before every turn,
// and before it saves what it carried, whether its folder is still the remembered one. mine: it is. moved: another is remembered now, and that is the one to
// carry. gone: none is remembered. What cannot be read, of the storage or of the two folders, says nothing either way, and the window carries on with its own:
// a passing fault never stops a relay. The storage and the comparison are handed in, so the same rule runs in the page and in a test.
export type Kept<B>={kind:'mine'}|{kind:'moved';bound:B}|{kind:'gone'};
export async function keptBinding<B extends {bound_at:string}>(mine:B,stored:()=>Promise<B|null|undefined>,same:(a:B,b:B)=>Promise<boolean>):Promise<Kept<B>>{
 let now:B|null|undefined;try{now=await stored();}catch{now=undefined;}
 if(now===undefined)return {kind:'mine'};if(now===null)return {kind:'gone'};
 if(now.bound_at!==mine.bound_at)return {kind:'moved',bound:now};
 let one=true;try{one=await same(now,mine);}catch{one=true;}
 return one?{kind:'mine'}:{kind:'moved',bound:now};
}

// ONE WINDOW PER COMMERCIAL. The browser's lock manager is handed in, so the same rule runs in the page and in a test.
export type LockManagerLike={request(name:string,options:{ifAvailable:true},callback:(lock:unknown)=>Promise<unknown>):Promise<unknown>};
export const relayLockName=(projectId:string)=>'tsdpl-relay:'+projectId;
// Runs `work` while holding the one lock for this commercial. When another window holds it, nothing runs and the answer is false.
export async function carryAlone(locks:LockManagerLike,projectId:string,work:()=>Promise<void>):Promise<boolean>{
 let held=false;
 await locks.request(relayLockName(projectId),{ifAvailable:true},async lock=>{if(!lock)return;held=true;await work();});
 return held;
}

// THE WATCH ON THE RELAY ITSELF. A relay window once stopped carrying for thirteen minutes after the network dropped, with its tab open, and carried again
// only when the tab was reloaded by hand. A turn can stop for good in three ways, and each has its answer here or above:
//   a wait with no end: a read or a write of the folder that never comes back, which also blocks every later write of the gate by that relay. The watch
//     below gives that relay up and starts a new one on the same folder;
//   one upload on a connection that died without a word, which held the turn for a minute plus a second for every 50 KB. The side check in wire() ends it;
//   a timer that stops beating with no error, after which nothing ever asks for a turn again. heartbeat() below keeps a second timer and arms the first again.
// The watch is driven by ticks. Each tick starts a turn when none is running. While one is running it asks the relay when anything inside it last
// finished, and when that is stall_ms ago the turn is taken as stopped: that relay is abandoned, which ends its requests and stops it writing, and a new
// relay starts from what the old one remembered. A request the old relay may have sent is never sent blind a second time, since the new relay asks the
// Site what was saved first. After restart_limit restarts in a row with no turn finished between them the window is reloaded, once, and says so. It is not
// reloaded a second time until the relay has carried for healed_ms, so a fault that a reload does not cure cannot turn into a loop of reloads.
export type WatchView={restarts:number;restarted_at:number|null;why:string;reloading:boolean;reloaded_at:number|null;stuck:boolean};
export type KeeperDeps={start:(remembered:Remembered)=>Relay;remembered:Remembered;now?:()=>number;
 // reload: reloads the window, and reloaded_at is when the watch last did that, as the window remembers it across the reload.
 reload?:()=>void;reloaded_at?:number|null;
 // after: a turn finished, with what it reported. rearm: the watch started the cycle again, so the window arms its timer again as well.
 // healed: the relay has carried for healed_ms since the window reloaded itself, so the window may forget that it did.
 after?:(report:CycleReport,relay:Relay)=>void;rearm?:()=>void;healed?:()=>void};
export type Keeper={tick(now?:boolean):void;relay():Relay;view():RelayView&{watch:WatchView};remembered():Remembered;nudge():void;hold(why?:'paused'|'let_go'):Promise<void>};
export function keepRelay(deps:KeeperDeps):Keeper{
 const now=deps.now||(()=>Date.now()),quietly=(work?:()=>void)=>{try{work?.();}catch{/* What the window does with the news is its own affair. */}};
 const reloaded_at=typeof deps.reloaded_at==='number'&&Number.isFinite(deps.reloaded_at)?deps.reloaded_at:null;
 let relay=deps.start(deps.remembered),turn=0,running=false,broke=false,began:number|null=null,restarts=0,restarted_at:number|null=null,why='',reloading=false,stopped=false,stuck=false,mayReload=reloaded_at===null,carrying:number|null=null;
 // What the relays before this one showed, and the watch's own lines, so the window is not emptied by a restart.
 let kept:RelayEvent[]=[];
 const keep=(events:RelayEvent[])=>{kept=[...events,...kept].sort((a,b)=>b.at-a.at).slice(0,RELAY.events);},say=(title:string,detail:string[])=>keep([{at:now(),kind:'watch',step:null,title,detail,link:null}]);
 function run():void{
  const mine=relay,id=++turn;running=true;began=now();
  const done=(report:CycleReport|null)=>{
   // A turn of a relay that was given up. Nothing of it is acted on.
   if(id!==turn||mine!==relay||stopped)return;
   running=false;
   // A turn that ended with an error is answered on the next tick, never from inside itself: a relay that fails the moment it starts cannot spin.
   if(!report){broke=true;return;}
   if(report.ran){
    restarts=0;stuck=false;const at=now();if(carrying===null)carrying=at;
    if(!mayReload&&at-carrying>=RELAY.healed_ms){mayReload=true;quietly(deps.healed);}
   }
   quietly(()=>deps.after?.(report,mine));
  };
  let pending:Promise<CycleReport>;try{pending=mine.cycle();}catch{done(null);return;}
  pending.then(done,()=>done(null));
 }
 function restart(reason:string):void{
  if(stopped||reloading)return;
  const old=relay,memory=old.remembered();keep(old.view().events);old.abandon();
  restarts++;restarted_at=now();why=reason;carrying=null;relay=deps.start(memory);running=false;turn++;quietly(deps.rearm);
  if(restarts>RELAY.restart_limit){
   if(deps.reload&&mayReload){
    // The new relay is there and takes no turn: the window is about to go. Should the window still be here after stall_ms, it carries on with it.
    reloading=true;say('The relay stopped '+RELAY.restart_limit+' times in a row, so this window is reloading itself',[reason]);
    try{deps.reload();return;}catch{reloading=false;mayReload=false;}
   }
   if(!stuck){stuck=true;say('The relay keeps stopping',[reason,(deps.reload?'This window already reloaded itself once and that did not cure it. ':'')+'Reload it by hand, and check that this window may still use the folder.']);}
  }else say('The relay had stopped and was started again',[reason,'Nothing is sent a second time: the new relay asks the Site what was saved before it sends anything.']);
  run();
 }
 function tick(force=false):void{
  if(stopped)return;const at=now();
  if(reloading){if(restarted_at!==null&&at>=restarted_at&&at-restarted_at<RELAY.stall_ms)return;reloading=false;mayReload=false;say('This window was asked to reload itself and is still here, so the relay carries on in it',[]);}
  if(broke){broke=false;restart('A turn of the relay ended with an error.');return;}
  if(running){
   // The clock of this Mac was set back: the turn gets its time again from here.
   if(began!==null&&at<began)began=at;
   const alive=Math.max(began??at,relay.view().pulse_at??0),still=at-Math.min(alive,at);
   if(still>=RELAY.stall_ms)restart('No turn of the relay finished, and nothing inside it moved, for '+Math.round(still/1000)+' s.');
   return;
  }
  // Ticks may come from more than one timer. A turn starts most of a turn's length after the last one began, however many ask for it.
  if(!force&&began!==null&&at>=began&&at-began<RELAY.probe_ms*.8)return;
  run();
 }
 const view=():RelayView&{watch:WatchView}=>{const seen=relay.view();return {...seen,events:[...seen.events,...kept].sort((a,b)=>b.at-a.at).slice(0,RELAY.events),watch:{restarts,restarted_at,why,reloading,reloaded_at,stuck}};};
 return {tick,relay:()=>relay,view,remembered:()=>relay.remembered(),nudge:()=>{relay.nudge();tick(true);},hold:async(reason='paused')=>{stopped=true;await relay.hold(reason);}};
}
// THE TIMER. A timer in a worker keeps its pace while the window is behind another, where a plain interval is slowed to one beat a minute. But a worker
// that stops beating gives no sign, and then nothing asks for a turn again. So there are two: the fast one, and a plain one that watches it. While the
// fast one beats, the plain one does nothing. When the fast one has been silent for a turn and a half the plain one asks for the turn itself, and after
// three turns of silence it stops the fast one and arms a new one. `fast` answers null where a worker cannot start; the plain timer then keeps the pace it can.
export type Timer=(ms:number,beat:()=>void)=>(()=>void)|null;
export function heartbeat(deps:{ms:number;turn:()=>void;fast:Timer;plain:Timer;now?:()=>number}):{stop():void;rearm():void;armed():number}{
 const now=deps.now||(()=>Date.now()),ms=deps.ms;let heard=now(),armed=0,over=false,stopFast:(()=>void)|null=null;
 const arm=()=>{if(over)return;try{stopFast?.();}catch{/* It is gone either way. */}heard=now();armed++;try{stopFast=deps.fast(ms,()=>{if(over)return;heard=now();deps.turn();});}catch{stopFast=null;}};
 arm();
 const stopPlain=deps.plain(ms,()=>{
  if(over)return;const silent=now()-heard;
  if(stopFast&&silent>=0&&silent<ms*1.5)return;
  if(silent>=ms*3||silent<0)arm();
  deps.turn();
 });
 return {stop:()=>{over=true;try{stopFast?.();}catch{/* It is gone either way. */}stopFast=null;try{stopPlain?.();}catch{/* It is gone either way. */}},rearm:arm,armed:()=>armed};
}
