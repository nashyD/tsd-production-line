// The relay, run against a folder and a Site that exist only in memory. PURE AND LOCAL: no server is started or contacted, no
// browser is opened and nothing is written to disk. The Site here enforces the contract the relay is written against, with the
// application's own rules for a candidate, a gate and a reading, and it records every request it is sent.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const repo=path.join(path.dirname(fileURLToPath(import.meta.url)),'..'),lib=name=>importTs(path.join(repo,'lib/production-line',name)),corePath=path.join(repo,'app/production-line/relay/relay-core.ts'),folderPath=path.join(repo,'app/production-line/relay/relay-folder.ts');
const model=await lib('model.ts'),{gateFor,readGate,readGateFile,mayProduce,awaitsDecision,standingOf,railFor,unprintable,READ_LIMIT_MS,GATE_LIMIT_MS,TAKE_BACK_MS}=await lib('gate.ts'),{unsafeText}=await lib('evidence.ts'),{validateCandidate,candidateRefusals,wordsFault,OWNER_UPLOAD,MARKUP:RULE_MARKUP}=await lib('candidates.ts'),{validateReading,DEFAULT_ACCOUNTS,sessionReading,readingFileFormat}=await lib('accounts.ts'),reopenRule=await lib('reopen.ts'),relayedRule=await lib('relayed-records.ts');
const {createRelay,carryAlone,keptBinding,readReopen,permitted,readPacket,readCard,readCardBody,canonicalCard,readAsk,readGuard,cardToken,keepRelay,heartbeat,ALLOWED,RELAY,NAMES,MARKUP,GUARD_WORDS,CARD_FORMAT,CARD_RECEIPT,ASK_FORMAT,GUARD_FORMAT,relayEventId,registerToken,relayLockName,seenName}=await importTs(corePath);
const PROJECT='sample-a',ORIGIN='http://127.0.0.1:8787',T0=Date.parse('2026-10-08T12:00:00.000Z');
let clock=T0;const now=()=>clock,tick=ms=>{clock+=ms;},iso=ms=>new Date(ms).toISOString();
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),enc=text=>new Uint8Array(Buffer.from(text)),dec=bytes=>Buffer.from(bytes).toString('utf8'),clone=v=>JSON.parse(JSON.stringify(v));
// A small seeded generator, so a failing round can be run again.
function seeded(seed){let a=seed>>>0;return()=>{a=(a+0x6d2b79f5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
const hex=(rand,n)=>Array.from({length:n},()=>'0123456789abcdef'[Math.floor(rand()*16)]).join(''),uuidFrom=rand=>hex(rand,8)+'-'+hex(rand,4)+'-4'+hex(rand,3)+'-'+'89ab'[Math.floor(rand()*4)]+hex(rand,3)+'-'+hex(rand,12);
const ids=seeded(7),uuid=()=>uuidFrom(ids);
const PNG=new Uint8Array(Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),Buffer.from('SYNTHETIC still for the relay test')])),MP4=enc('SYNTHETIC clip for the relay test'),MIME={'.png':'image/png','.mp4':'video/mp4','.mp3':'audio/mpeg','.txt':'text/plain'};
const MEDIA=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';

// THE ALLOW-LIST, written here from the contract and never taken from the relay's own source. Every request the Site is sent is named by
// this function. A request that is none of the eleven shapes is named OUTSIDE. Release 20 made the list eleven: the tenth carries a shot card and the
// eleventh a question a session wrote, and the check gained one of four words about the spend guard.
const SHAPES=['GET probe','GET gate','GET receipt','POST register','PUT bytes','POST withdraw_candidate','POST relay_account_reading','POST relay_carried','POST relay_seen','POST relay_card','POST relay_ask','POST relay_reopen'];
const FIELDS={register:['project_id','mode','action','event_id','expected_revision','node_id','name','mime','sha256','size_bytes','duration_ms','candidate','reply'],withdraw_candidate:['project_id','mode','action','event_id','expected_revision','version_id','sha256'],relay_account_reading:['project_id','mode','action','event_id','reading'],
 relay_carried:['project_id','mode','action','event_id','line_revision','read_at'],relay_seen:['project_id','mode','action','event_id','decision_ids','seen_at'],
 relay_reopen:['project_id','mode','action','event_id','expected_revision','request_id','steps','his_words','said_at'],
 relay_plan:['project_id','mode','action','event_id','expected_revision','request_id','ops','his_words','said_at'],
 relay_card:['project_id','mode','action','event_id','expected_revision','shot_id','sha256','card','reply'],relay_ask:['project_id','mode','action','event_id','ask'],
 relay_supersede:['project_id','mode','action','event_id','expected_revision','request_id','step','job','file','reason'],relay_restore:['project_id','mode','action','event_id','expected_revision','request_id','step','version_id','his_words','said_at'],
 relay_bind:['project_id','mode','action','event_id','expected_revision','version_id'],
 relay_act:['project_id','mode','action','event_id','expected_revision','request_id','act','body','his_words','said_at']};
// The acts a session may do on his word, written here from the contract: every act of his page but approving, taking an approval back and pairing.
const ACT_NAMES=['set_hold','lift_hold','set_allocation','end_allocation','skip_step','withdraw_skip','set_rules','keep_approvals','place_existing','move_to_frames','resolve_note','reopen_note','private_release','revoke_release','set_rollout','set_lead','answer_ask','dismiss_ask','add_lesson','revise_lesson','retire_lesson','commit_import'];
const ACT_NEVER=['project_id','mode','action','event_id','expected_revision','decision','scopes','watched_entire','heard_audio','pick','reply'];
// The four words the check may carry about the spend guard, written here from the contract.
const GUARD_VALUES=['on','watch','idle','none'],ASK_KEYS=['format','ask_id','project_id','step','question','choices','recommended','created_at','session'],CARD_KEYS=['produced_by','says','does','framing','camera','lens','hidden','then','people','risks','prompt','stills','quote','lessons','revises','questions','gate_seen'];
// The two delivery reports. CARRIED is the one every verified gate is followed by, so it is part of what an idle relay sends.
const CARRIED='POST relay_carried',SEEN='POST relay_seen',REOPEN='POST relay_reopen',STEP_NAME=/^(?:script|scene|voice|animatic|music|endcard|[A-Za-z0-9-]{1,100}:(?:reference|clip))$/,REQUEST_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,STAMP=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,stamped=v=>typeof v==='string'&&STAMP.test(v)&&Number.isFinite(Date.parse(v));
const same=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
function signature(r,project=PROJECT){
 const bad=why=>'OUTSIDE: '+why;
 if(!r||typeof r.path!=='string'||!['GET','POST','PUT'].includes(r.method))return bad('not a request the relay may make');
 const cut=r.path.indexOf('?'),q=new URLSearchParams(cut<0?'':r.path.slice(cut+1)),keys=[...q.keys()];
 if((cut<0?r.path:r.path.slice(0,cut))!=='/api/production-line')return bad('address '+r.path);
 if(q.get('project_id')!==project)return bad('another commercial');
 if(r.method==='GET'){
  if(r.body!==null||Object.keys(r.headers).length)return bad('a read with a body or headers');
  if(same(keys,['project_id','probe','relay','guard'])&&q.get('probe')==='1'&&q.get('relay')==='1'&&GUARD_VALUES.includes(q.get('guard')))return 'GET probe';
  if(same(keys,['project_id','gate'])&&q.get('gate')==='1')return 'GET gate';
  if(same(keys,['project_id','sources'])&&q.get('sources')==='1')return 'GET sources';
  if(same(keys,['project_id','registrations'])&&q.get('registrations')==='1')return 'GET registrations';
  if(same(keys,['project_id','request_id'])&&q.get('request_id').startsWith(project+':r:'))return 'GET receipt';
  return bad('read of '+keys.join(','));
 }
 if(r.method==='PUT')return same(keys,['project_id','asset_id'])&&r.body instanceof Uint8Array&&same(Object.keys(r.headers),['Content-Type','X-TSDPL-Mode'])&&r.headers['X-TSDPL-Mode']==='pilot'?'PUT bytes':bad('upload of '+keys.join(','));
 if(!same(keys,['project_id'])||typeof r.body!=='string'||!same(Object.keys(r.headers),['Content-Type'])||r.headers['Content-Type']!=='application/json')return bad('a write with the wrong address or headers');
 let b;try{b=JSON.parse(r.body);}catch{return bad('a write that is not JSON');}
 const fields=Object.hasOwn(FIELDS,String(b?.action))?FIELDS[b.action]:null;if(!fields)return bad('action '+String(b?.action));
 const given=Object.keys(b).filter(k=>!(b.action==='withdraw_candidate'&&k==='reason'));
 if(!same(given,fields)||b.project_id!==project||b.mode!=='pilot'||typeof b.event_id!=='string'||!b.event_id.startsWith(project+':r:')||b.event_id.length>160)return bad(b.action+' with other fields');
 // Release 20 lets a candidate carry two more keys, what the session claims and the option it was offered as, and a final its assembly. Nothing else rides in one.
 if(b.action==='register'&&(b.reply!=='receipt'||!b.candidate||b.candidate.via!=='relay'||!same(Object.keys(b.candidate).filter(key=>key!=='claims'&&key!=='option'&&!(key==='assembly'&&b.node_id==='final')),['via','produced_by','tier','inputs','job','unlocks','checks','addresses_note_ids','open_questions','gate_seen'])))return bad('register without a relay candidate');
 // A carried report is one whole revision and a time. A seen report is one to fifty decision ids, each once, and a time.
 if(b.action==='relay_carried'&&!(Number.isSafeInteger(b.line_revision)&&b.line_revision>=0&&stamped(b.read_at)))return bad('a carried report that is not a revision and a time');
 if(b.action==='relay_seen'&&!(Array.isArray(b.decision_ids)&&b.decision_ids.length>=1&&b.decision_ids.length<=50&&b.decision_ids.every(id=>typeof id==='string'&&id.length>0&&id.length<=160)&&new Set(b.decision_ids).size===b.decision_ids.length&&stamped(b.seen_at)))return bad('a seen report that is not one to fifty decisions and a time');
 // A reopen is the one ID its request has, a revision to save against, 1 to 12 steps each named once and never the full cut, his words as one plain line of 5 to 500 characters, and a time.
 if(b.action==='relay_reopen'&&!(typeof b.request_id==='string'&&REQUEST_UUID.test(b.request_id)&&b.event_id===project+':r:o'+b.request_id&&Number.isSafeInteger(b.expected_revision)&&b.expected_revision>=0&&Array.isArray(b.steps)&&b.steps.length>=1&&b.steps.length<=12&&b.steps.every(step=>typeof step==='string'&&STEP_NAME.test(step))&&new Set(b.steps).size===b.steps.length&&typeof b.his_words==='string'&&b.his_words.length>=5&&b.his_words.length<=500&&b.his_words===b.his_words.trim()&&!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>]/u.test(b.his_words)&&typeof b.said_at==='string'&&Number.isFinite(Date.parse(b.said_at))))return bad('a reopen that is not a request id, steps, his words and a time');
 // A bind is one version, under the relay's b and that version's own hex, saved against one revision.
 if(b.action==='relay_bind'&&!(typeof b.version_id==='string'&&REQUEST_UUID.test(b.version_id)&&b.event_id===project+':r:b'+b.version_id.replace(/-/g,'')&&Number.isSafeInteger(b.expected_revision)&&b.expected_revision>=0))return bad('a bind that is not one version under its own id');
 // An act on his word is one of the acts above under the relay's t and its request's own id, at a revision, with its body free of anything that decides a file,
 // his words as one plain line of 5 to 500 characters, and a time.
 if(b.action==='relay_act'&&!(typeof b.request_id==='string'&&REQUEST_UUID.test(b.request_id)&&b.event_id===project+':r:t'+b.request_id&&Number.isSafeInteger(b.expected_revision)&&b.expected_revision>=0&&ACT_NAMES.includes(b.act)&&b.body&&typeof b.body==='object'&&!Array.isArray(b.body)&&!Object.keys(b.body).some(k=>ACT_NEVER.includes(k))&&typeof b.his_words==='string'&&b.his_words.trim().length>=5&&b.his_words.length<=500&&!/[\r\n<]/.test(b.his_words)&&typeof b.said_at==='string'&&Number.isFinite(Date.parse(b.said_at))))return bad('an act that is not one act of his page on his words');
 // A card is a shot, a hash, words and the short reply form, saved against one revision. Nothing in it is a word a person decides with.
 if(b.action==='relay_card'&&!(b.reply==='receipt'&&Number.isSafeInteger(b.expected_revision)&&typeof b.shot_id==='string'&&/^[A-Za-z0-9-]{1,100}$/.test(b.shot_id)&&/^[a-f0-9]{64}$/.test(b.sha256)&&b.card&&typeof b.card==='object'&&!Array.isArray(b.card)&&Object.keys(b.card).every(k=>CARD_KEYS.includes(k))))return bad('a card that is not a shot, a hash and a card');
 // A question is the nine fields of its file and no more, for this commercial.
 if(b.action==='relay_ask'&&!(b.ask&&typeof b.ask==='object'&&same(Object.keys(b.ask),ASK_KEYS)&&b.ask.project_id===project&&b.ask.format==='tsdpl-ask.v1'))return bad('a question that is not the nine fields of its file');
 return 'POST '+b.action;
}
const everSeen=new Set();

// THE SITE. One commercial, held with the application's own model. Its script, scene, voice and animatic are approved by the owner.
// Its answers to a write are the route's own: 409 with the code revision_conflict when the line moved, 423 while the commercial is at intake,
// and for a withdrawal 409 for a hash that differs, a replaced version, one already withdrawn and one no longer waiting, with 422 only
// for a version no session placed.
// DELIVERY is answered as the contract states it: a carried report and a seen report are taken at review only, saved once under their request
// id, only ever added to, and never touch the line or its revision. The snapshot then says the newest revision carried, when its gate was
// read, and when each decision on a current version was seen. `knowsDelivery: false` is the Site before that release: it reads either
// report as a save that names no revision, which is the answer the route gives today.
const CONFLICT='This workspace changed since it loaded. Refresh and review the latest version before saving.',INTAKE='This commercial is at the evidence-intake stage. Source files, reported decisions, source notes and provider observations can be recorded; review versions, decisions and final assembly stay locked until the owner opens review.';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v,requestHash=b=>sha(JSON.stringify(canonical(b)));
// RELEASE 20, AS THE CONTRACT STATES IT. A shot card and a question are each carried once and decide nothing; a version may be placed beside its step; the check
// carries a word about the spend guard and says when lessons and questions move. Take 3 files those belong to (lib/production-line/cards.ts and asks.ts) are
// another builder's, so where this tree has them the Site here reads a card and a question with them, and where it has none it reads them with the contract
// written out below. Either way the relay's own reading is set beside a reading that is not the relay's.
const libHas=name=>fs.existsSync(path.join(repo,'lib/production-line',name)),cardsLib=libHas('cards.ts')?await lib('cards.ts'):null,asksLib=libHas('asks.ts')?await lib('asks.ts'):null;
const isPlain=v=>!!v&&typeof v==='object'&&!Array.isArray(v),cardDigest=body=>sha(Buffer.from(JSON.stringify(canonical(body))));
// A card by the contract: every one of its seventeen fields, nothing else, the hash of its canonical form.
const siteCard=async(card,sha256)=>{
 if(cardsLib){const read=cardsLib.validateCard(card);if(!read.card)return read.errors.join('; ')||'The card does not read as a card';return await cardsLib.cardHash(read.card)===sha256?'':'The card differs from its SHA-256';}
 if(!isPlain(card)||!same(Object.keys(card),CARD_KEYS))return 'A card carries its seventeen fields and no others';
 if(typeof card.does!=='string'||!card.does||![1,2,3].includes(card.stills)||!isPlain(card.prompt)||!isPlain(card.camera)||!isPlain(card.lessons))return 'The card does not read as a card';
 return cardDigest(card)===sha256?'':'The card differs from its SHA-256';
};
const siteAsk=ask=>{
 if(asksLib){const read=asksLib.validateAsk(ask);return read.ask?'':(read.errors||[]).join('; ')||'The question does not read as one';}
 if(!isPlain(ask)||!same(Object.keys(ask),ASK_KEYS)||ask.format!=='tsdpl-ask.v1'||typeof ask.question!=='string'||!ask.question||ask.question.length>300)return 'The question does not read as one';
 if(!Array.isArray(ask.choices)||ask.choices.length<2||ask.choices.length>3||ask.choices.some((c,i)=>!isPlain(c)||!same(Object.keys(c),['key','label','note'])||c.key!=='abc'[i]||typeof c.label!=='string'||!c.label||c.label.length>80||typeof c.note!=='string'||c.note.length>120))return 'A question gives two or three choices';
 return ask.recommended===null||ask.choices.some(c=>c.key===ask.recommended)?'':'The recommended choice is none of the choices';
};
// knowsCards and knowsAsks false is the Site before release 20, which answers a card as a reply form it does not know and a question as a save that names no revision.
function makeSite({project=PROJECT,knowsDelivery=true,decisionId=id=>id,knowsCards=true,knowsAsks=true,knowsReopen=true}={}){
 const line=model.seedLine(project,'Sam Rivera');line.revision=41;line.plan_version=3;line.shots=[{id:'I-w',title:'Aftermath insert'}];line.candidates={};
 const have={},events=new Map(),readings=new Map(),seen=[],names=[],reports=new Map(),carried=[],seenAt=new Map();let n=0;
 const site={line,have,events,readings,seen,names,before:null,after:null,stage:'review',rolloutRevision:3,knowsDelivery,knowsReopen,mayReopen:true,reports,carried,seenAt,
  // Release 20. cardBodies: the card table, one row per card. cardsTable false: the database has no table for cards yet. asks: the questions, by id.
  // lessonsRev and asksRev: what the check says of lessons and questions, each left out while undefined. beside: how a register is placed, when the likeness
  // rule or an option set puts it beside its step. besideWithdrawn false: the Site before release 20, which reads a version that is not current as replaced.
  // guards: every word a check carried about the spend guard.
  bound:new Set(),bindRefuses:null,acts:[],actRefuses:null,knowsCards,knowsAsks,cardBodies:new Map(),cardsTable:true,asks:new Map(),askEvents:new Map(),lessonsRev:undefined,asksRev:undefined,beside:null,besideWithdrawn:true,candidateRule:validateCandidate,guards:[]};
 // Only the owner's own page turns a rule on, and only his own tap answers a question. Neither is anything the relay can send.
 site.ownerTurnsCardsOn=(exempt=[])=>{line.rules={...(line.rules||{}),cards:{exempt,set_at:iso(clock),set_by:'owner'}};line.revision++;};
 site.ownerAnswers=(askId,key)=>{const ask=site.asks.get(askId);assert.ok(ask&&!ask.answered_at&&!ask.dismissed_at);ask.answered_at=iso(clock);ask.answer_key=key;site.asksRev=(site.asksRev||0)+1;};
 // What the snapshot says about delivery. A decision on a version that is no longer current is left out.
 site.delivery=()=>{const top=carried.reduce((best,row)=>!best||row.line_revision>best.line_revision?row:best,null),current=id=>{const d=line.decisions.find(x=>x.id===id),v=d&&line.versions.find(x=>x.id===d.version_id);return !!v&&line.current[v.node_id]===v.id;};
  return {carried_revision:top?top.line_revision:null,carried_at:top?top.read_at:null,seen:Object.fromEntries([...seenAt].filter(([id])=>current(id)))};};
 const node=id=>model.nodes(line).find(x=>x.id===id),next=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0'),ok=json=>({status:200,json}),no=(status,error)=>({status,json:{error}});
 site.snapshot=()=>({mode:'pilot',rollout:{project_id:project,stage:site.stage,revision:site.rolloutRevision,updated_at:iso(T0-7200000)},line:clone(line),steps:model.nodes(line).map(x=>({...x,...model.statusFor(line,x.id,have)})),server_time:iso(clock),...(site.knowsDelivery?{delivery:site.delivery()}:{})});
 site.state=id=>model.statusFor(line,id,have).state;site.current=id=>line.versions.find(v=>v.id===line.current[id]);
 // What only the owner's own page can do: put a file up himself, and decide.
 site.ownerPut=(stepId,bytes=enc('owner file for '+stepId))=>{const mime=MEDIA(node(stepId).role),v={id:next(),node_id:stepId,number:line.versions.filter(x=>x.node_id===stepId).length+1,asset_id:next(),name:stepId.replace(':','-')+'.bin',hash:sha(bytes),size:bytes.length,mime,duration_ms:/^(audio|video)/.test(mime)?5000:null,input_versions:model.dependencies(line,node(stepId)),created_at:iso(clock),created_by:'owner'};line.versions.push(v);line.current[stepId]=v.id;have[v.asset_id]=true;line.candidates[v.id]={...OWNER_UPLOAD};line.revision++;return v;};
 site.ownerDecides=(v,decision='approved')=>{const scopes=node(v.node_id).scopes;if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});const id=decisionId(next());line.decisions.push({id,version_id:v.id,hash:v.hash,decision,scopes,note:decision==='approved'?'':'Wrong venue',actor:'owner',created_at:iso(clock),watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}});line.revision++;return id;};
 for(const early of ['script','scene','voice','animatic'])site.ownerDecides(site.ownerPut(early));
 function write(b){
  if(b.mode!=='pilot')return no(409,'Review workspace changed. Reload the intended workspace before saving.');
  if(typeof b.event_id!=='string'||!b.event_id.startsWith(project+':')||b.event_id.length>160)return no(400,'Use a request ID issued for this commercial.');
  const hash=requestHash(b);
  if(site.stage==='intake'&&b.action!=='relay_account_reading')return no(423,INTAKE);
  // A reply form is taken for a register only, on a Site that does not know cards.
  if(b.reply!==undefined&&!(b.reply==='receipt'&&(b.action==='register'||(site.knowsCards&&b.action==='relay_card'))))return no(400,'Unknown reply form');
  // A QUESTION belongs to no line: it is kept beside the commercial, once under its request id, and never touches the record or its revision.
  if(site.knowsAsks&&b.action==='relay_ask'){
   if(!same(Object.keys(b),FIELDS.relay_ask))return no(400,'A question is carried as one question and nothing else');
   const old=site.askEvents.get(b.event_id);if(old)return old===hash?ok({duplicate:true,ask_id:b.ask.ask_id,receipt:{status:'committed',event_id:b.event_id}}):no(409,'That request ID was already used for a different action');
   const wrong=siteAsk(b.ask);if(wrong)return no(400,wrong);if(b.ask.project_id!==project)return no(400,'This question was written for another commercial');
   if(b.ask.step!==null&&!node(b.ask.step))return no(422,'This commercial has no such step');
   const open=[...site.asks.values()].filter(ask=>!ask.answered_at&&!ask.dismissed_at);
   if(site.asks.has(b.ask.ask_id))return no(409,'That question is already on record');
   if(open.length>=3)return no(409,'Three questions are already open for this commercial. Answer one first');if(b.ask.step!==null&&open.some(ask=>ask.step===b.ask.step))return no(409,'A question is already open at this step. Ask one thing at a time');
   site.asks.set(b.ask.ask_id,{...clone(b.ask),answered_at:null,answer_key:null,dismissed_at:null});site.askEvents.set(b.event_id,hash);site.asksRev=(site.asksRev||0)+1;
   return ok({ask_id:b.ask.ask_id,receipt:{status:'committed',event_id:b.event_id}});
  }
  // A card whose table is not there yet is answered before anything is looked up or saved.
  if(site.knowsCards&&b.action==='relay_card'&&!site.cardsTable)return no(503,'Shot cards cannot be kept yet. The database has not received their table');
  if(b.action==='relay_account_reading'){
   const r=b.reading,errors=validateReading(r,DEFAULT_ACCOUNTS,clock);if(errors.length)return no(400,errors.join('; '));
   if(r.source!=='balance_read'||r.reported_by!=='session:'+project)return no(400,'This reading is reported by the session of another commercial');
   const old=readings.get(b.event_id);if(old)return old.hash===hash?ok({duplicate:true,reading_id:b.event_id}):no(409,'That request ID was already used for a different action');
   readings.set(b.event_id,{hash,reading:r});return ok({reading_id:b.event_id,reading:r,server_time:iso(clock)});
  }
  if(site.knowsDelivery&&(b.action==='relay_carried'||b.action==='relay_seen')){
   if(b.action==='relay_carried'&&!(same(Object.keys(b),FIELDS.relay_carried)&&Number.isSafeInteger(b.line_revision)&&b.line_revision>=0&&stamped(b.read_at)))return no(400,'A carried report names one revision of the line and the time its gate was read');
   if(b.action==='relay_seen'&&!(same(Object.keys(b),FIELDS.relay_seen)&&Array.isArray(b.decision_ids)&&b.decision_ids.length>=1&&b.decision_ids.length<=50&&b.decision_ids.every(id=>typeof id==='string'&&id.length>0&&id.length<=160)&&stamped(b.seen_at)))return no(400,'A seen report names one to fifty decisions and the time they were seen');
   const old=reports.get(b.event_id);if(old)return old.hash===hash?ok({duplicate:true,receipt:{status:'committed',event_id:b.event_id}}):no(409,'That request ID was already used for a different action');
   reports.set(b.event_id,{hash,action:b.action});
   if(b.action==='relay_carried')carried.push({line_revision:b.line_revision,read_at:b.read_at});else for(const id of b.decision_ids)if(!seenAt.has(id))seenAt.set(id,b.seen_at);
   return ok({receipt:{status:'committed',event_id:b.event_id}});
  }
  // The request hash covers the whole body, expected_revision included: the same id at another revision is a different request.
  const old=events.get(b.event_id);
  if(old)return old.hash===hash?ok({duplicate:true,...old.result,receipt:{status:'committed',event_id:b.event_id}}):no(409,'That request ID was already used for a different action');
  if(b.expected_revision!==line.revision)return {status:409,json:{error:CONFLICT,code:'revision_conflict'}};
  if(b.action==='register'){
   const step=node(b.node_id);if(!step)return no(400,'Unknown production step');
   try{model.validateMedia(step.role,b.mime);}catch(error){return no(error.status,error.message);}
   if(!/^[a-f0-9]{64}$/.test(b.sha256)||!Number.isSafeInteger(b.size_bytes)||b.size_bytes<=0||b.size_bytes>100*1024*1024)return no(400,'Use a non-empty review file of at most 100 MB with its exact checksum');
   if(/^(video|audio)\//.test(b.mime)&&!(Number.isSafeInteger(b.duration_ms)&&b.duration_ms>0))return no(422,'Load the file metadata and provide its duration before uploading');
   const {candidate,errors}=site.candidateRule(b.candidate);if(!candidate)return no(400,errors.join('; '));
   const refusals=candidateRefusals(line,step.id,candidate,Object.fromEntries(model.nodes(line).map(x=>[x.id,model.statusFor(line,x.id,have)])),{sha256:b.sha256,review_since:iso(T0-7200000)});
   if(refusals.length)return no(422,refusals.join('. '));
   const v={id:next(),node_id:step.id,number:line.versions.filter(x=>x.node_id===step.id).length+1,asset_id:next(),name:b.name,hash:b.sha256,size:b.size_bytes,mime:b.mime,duration_ms:b.duration_ms??null,input_versions:model.dependencies(line,step),created_at:iso(clock),created_by:'owner'};
   // A version beside its step has its row and its record and is never written to line.current, so it cannot wait on the owner.
   const beside=site.beside?.(b,candidate)||null;
   line.versions.push(v);if(!beside)line.current[step.id]=v.id;line.candidates[v.id]={...candidate,bought_before_approval:false,withdrawn_at:null,...(beside?{beside}:{})};line.revision++;names.push(b.name);
   const result={version_id:v.id,asset_id:v.asset_id,...(beside?{beside}:{})};events.set(b.event_id,{hash,result});
   return ok({...result,revision:line.revision,receipt:{status:'committed',event_id:b.event_id}});
  }
  if(b.action==='withdraw_candidate'){
   const v=line.versions.find(x=>x.id===b.version_id);if(!v)return no(404,'Version not found in this project');
   if(v.hash!==b.sha256)return no(409,'That hash does not match this version. Nothing was withdrawn.');
   const record=line.candidates[v.id],aside=site.besideWithdrawn&&!!record?.beside;
   if(line.current[v.node_id]!==v.id&&!aside)return no(409,'This version has been replaced, so there is nothing to withdraw.');
   if(!record||record.via!=='relay')return no(422,'Only a version placed for a session can be withdrawn. The owner replaces his own upload with a new version.');
   if(record.withdrawn_at)return no(409,'This version was already withdrawn.');
   if(!aside&&!awaitsDecision(model.statusFor(line,v.node_id,have).state,standingOf(line,node(v.node_id),v.id)))return no(409,'This version is no longer waiting for the owner\'s decision, so it cannot be withdrawn.');
   line.candidates[v.id]={...record,withdrawn_at:iso(clock)};line.revision++;const result={version_id:v.id,withdrawn:true};events.set(b.event_id,{hash,result});
   return ok({...result,revision:line.revision});
  }
  // RELEASE B: a superseded file and a restored approval, by the application's own rule, through the same save as any write to the line.
  if(b.action==='relay_supersede'||b.action==='relay_restore'){
   if(!same(Object.keys(b),FIELDS[b.action]))return no(400,'Not the shape of '+b.action);
   let result;try{
    if(b.action==='relay_supersede'){const r=relayedRule.supersedeRecord(line,{project_id:b.project_id,event_id:b.event_id,request_id:b.request_id,step:b.step,job:b.job,file:b.file,reason:b.reason},iso(clock));(line.superseded??=[]).push(r);result={request_id:b.request_id,recorded:true,step:r.step,job_id:r.job.job_id};}
    else{const r=relayedRule.restoreApproval(line,have,{project_id:b.project_id,event_id:b.event_id,request_id:b.request_id,step:b.step,version_id:b.version_id,his_words:b.his_words,said_at:b.said_at},iso(clock),next);result={request_id:b.request_id,restored:true,step:r.version.node_id,version_id:r.version.id,number:r.version.number,from_version_id:r.from.id,from_number:r.from.number};}
   }catch(error){return no(error.status||500,error.message);}
   line.revision++;result.revision=line.revision;events.set(b.event_id,{hash,result});
   return ok({...result,receipt:{status:'committed',event_id:b.event_id}});
  }
  // request 22: the bind of a final offered with its assembly, by the application's rule in brief: the current final, an assembly sent with it, bound once.
  if(b.action==='relay_bind'){
   if(!same(Object.keys(b),FIELDS.relay_bind))return no(400,'A bind names one version and nothing else');
   if(site.bindRefuses)return no(422,site.bindRefuses);
   const v=line.versions.find(x=>x.id===b.version_id);if(!v)return no(404,'Version not found in this project');
   if(v.node_id!=='final'||line.current.final!==v.id)return no(409,'Bind the current final export version');
   if(!line.candidates[v.id]?.assembly)return no(422,'This final was offered with no assembly to bind');
   if(site.bound.has(v.id))return no(409,'This export is already bound. Changed assembly settings require a new export version and full review');
   site.bound.add(v.id);line.revision++;const result={candidate_id:next()};events.set(b.event_id,{hash,result});
   return ok({...result,revision:line.revision,receipt:{status:'committed',event_id:b.event_id}});
  }
  // RELEASE G2: an act on his word. The Site unwraps it into the act itself; here it is kept as one row with what it named, and a hold answers its id.
  if(b.action==='relay_act'){
   if(!same(Object.keys(b),FIELDS.relay_act))return no(400,'An act on his word carries its request, the act, its body, his words and when he said them');
   if(site.actRefuses)return no(422,site.actRefuses);
   const result={request_id:b.request_id,act:b.act,...(b.act==='set_hold'?{hold_id:'hold-'+next()}:{})};site.acts.push({...result,body:b.body,his_words:b.his_words,said_at:b.said_at});
   line.revision++;events.set(b.event_id,{hash,result});
   return ok({...result,revision:line.revision,receipt:{status:'committed',event_id:b.event_id}});
  }
  if(b.action==='relay_reopen'&&site.knowsReopen){
   if(!same(Object.keys(b),FIELDS.relay_reopen))return no(400,'A reopen carries its request, its steps, his words and the time he said them');
   let made;try{made=reopenRule.reopenRequest(line,have,{project_id:b.project_id,event_id:b.event_id,request_id:b.request_id,steps:b.steps,his_words:b.his_words,said_at:b.said_at},iso(clock),site.mayReopen);}catch(error){return no(error.status,error.message);}
   line.decisions.push(...made.decisions);line.revision++;const result={request_id:b.request_id,steps:made.outcomes.map((outcome,i)=>{const d=made.decisions.find(d=>d.id===b.event_id+'.'+(i+1));return {...outcome,...(d?{saved:reopenRule.savedReopen(project,line.revision,d)}:{})};}),reopened:made.decisions.length,revision:line.revision};events.set(b.event_id,{hash,result});
   return ok({...result,receipt:{status:'committed',event_id:b.event_id}});
  }
  // A SHOT CARD, through the same save as any write to the line: one request id, one revision, and the refusals the contract lists.
  if(site.knowsCards&&b.action==='relay_card'){
   if(!same(Object.keys(b),FIELDS.relay_card))return no(400,'A card is carried as one card and nothing else');
   if(!line.rules?.cards)return no(422,'Shot cards are not turned on for this commercial');
   if(!line.shots.some(shot=>shot.id===b.shot_id))return no(422,'This commercial has no such shot');
   // The await is of a hash only: nothing else runs between the check of the revision above and the save below.
   return siteCard(b.card,b.sha256).then(wrong=>{
    if(wrong)return no(400,wrong);
    const entry=((line.cards||={})[b.shot_id]||={versions:[],decisions:[]}),current=entry.versions.at(-1);
    if(current?.sha256===b.sha256)return no(409,'This exact card is already the current card of the shot');
    if(!current&&b.card.revises)return no(422,'A first card revises nothing');if(current&&b.card.revises?.sha256!==current.sha256)return no(422,'A newer card names the card it replaces by its SHA-256');
    if(entry.versions.length>=8)return no(422,'A shot holds at most 8 cards');
    const held=(line.holds||[]).find(hold=>!hold.lifted_at&&(hold.steps==='all'||hold.steps.includes(b.shot_id+':reference')));if(held)return no(422,'This step is on hold: '+held.reason);
    const id=next();entry.versions.push({id,number:entry.versions.length+1,sha256:b.sha256,placed_at:iso(clock),by:b.card.produced_by,stills:b.card.stills,quote:b.card.quote,people:b.card.people});site.cardBodies.set(id,clone(b.card));line.revision++;
    const result={card_id:id,number:entry.versions.length};events.set(b.event_id,{hash,result});
    return ok({...result,revision:line.revision,receipt:{status:'committed',event_id:b.event_id}});
   });
  }
  return no(400,'Unknown production action');
 }
 function answer(r){
  const cut=r.path.indexOf('?'),q=new URLSearchParams(cut<0?'':r.path.slice(cut+1));
  if(site.stage==='disabled')return no(403,'The production line is not enabled for this commercial.');
  if(r.method==='GET'){
   if(q.get('probe')==='1'){site.guards.push(q.get('guard'));return ok({project_id:project,line_revision:line.revision,rollout_revision:site.rolloutRevision,assets_stored:Object.values(have).filter(Boolean).length,sources_stored:0,server_time:iso(clock),...(site.lessonsRev===undefined?{}:{lessons_rev:site.lessonsRev}),...(site.asksRev===undefined||!site.knowsAsks?{}:{asks_rev:site.asksRev})});}
   if(q.get('gate')==='1')return ok(gateFor(site.snapshot(),iso(clock)));
   if(q.has('request_id')){const found=events.get(q.get('request_id'));return ok(found?{status:'committed',event_id:q.get('request_id'),result:found.result}:{status:'not_recorded',event_id:q.get('request_id')});}
   return ok({line:clone(line)});
  }
  if(r.method==='PUT'){
   if(site.stage==='intake')return no(423,INTAKE);
   const v=line.versions.find(x=>x.asset_id===q.get('asset_id'));if(!v)return no(404,'Version not found in this project');
   if(r.body.byteLength!==v.size||sha(r.body)!==v.hash)return no(422,'This file does not match the registered version. Choose the original file.');
   const duplicate=have[v.asset_id]===true;have[v.asset_id]=true;return ok({asset_id:v.asset_id,available:true,duplicate});
  }
  return write(JSON.parse(r.body));
 }
 // `before` answers in the Site's place and nothing is saved; `after` runs once the Site has saved and may lose or change the reply.
 site.send=async r=>{const name=signature(r,project);seen.push({name,request:r});everSeen.add(name);const instead=site.before?.(r,name);if(instead)return instead;const out=await answer(r),changed=site.after?.(r,name,out);return changed||out;};
 site.count=name=>seen.filter(s=>s.name===name).length;site.outside=()=>seen.filter(s=>s.name.startsWith('OUTSIDE')).map(s=>s.name);
 site.bodies=name=>seen.filter(s=>s.name===name).map(s=>JSON.parse(s.request.body));
 return site;
}

// THE FOLDER. A tree in memory behind the adapter the relay is handed. It records every name it is asked for and every write.
function makeFolder(){
 const dir=(items={})=>({kind:'folder',items:new Map(Object.entries(items))}),file=(bytes,size)=>({kind:'file',bytes:typeof bytes==='string'?enc(bytes):bytes,size});
 const root={outbox:dir(),requests:dir(),accounts:dir(),seen:dir(),asks:dir(),guard:dir(),gate:null},calls=[],writes=[],removed=[],gates=[],answers=[],f={root,calls,writes,removed,gates,answers,dir,file,deny:null};
 const sub=(d,name)=>{const x=d?.items.get(name);return x&&x.kind==='folder'?x:null;},list=d=>d?[...d.items].map(([name,x])=>({name,kind:x.kind})):[];
 const open=(d,name,limit)=>{const x=d?.items.get(name);if(!x||x.kind!=='file')return null;const size=x.size??x.bytes.byteLength;return {size,bytes:size>limit?null:x.bytes};};
 const call=(...args)=>{calls.push(args);if(f.deny?.(args[0]))throw new Error('This window may no longer use the folder');};
 f.api={
  async listOutbox(step){call('listOutbox',step);return step===undefined?list(root.outbox):list(sub(root.outbox,step));},
  async listPacket(step,packet){call('listPacket',step,packet);return list(sub(sub(root.outbox,step),packet));},
  async openPacketFile(step,packet,name,limit){call('openPacketFile',step,packet,name);return open(sub(sub(root.outbox,step),packet),name,limit);},
  async writeGate(text){call('writeGate');assert.equal(typeof text,'string');gates.push({at:clock,text});root.gate=text;},
  async writeReply(step,packet,name,text){call('writeReply',step,packet,name);const d=sub(sub(root.outbox,step),packet);assert.ok(d,'A reply was written into a folder that does not exist');d.items.set(name,file(text));writes.push({step,packet,name,text});},
  async listRequests(){call('listRequests');return list(root.requests);},
  async openRequest(name,limit){call('openRequest',name);return open(root.requests,name,limit);},
  async removeRequest(name){call('removeRequest',name);root.requests.items.delete(name);removed.push(name);},
  async writeAnswer(name,text){call('writeAnswer',name);assert.equal(typeof text,'string');root.requests.items.set(name,file(text));answers.push({name,text});},
  async listReadings(){call('listReadings');return list(root.accounts);},
  async openReading(name,limit){call('openReading',name);return open(root.accounts,name,limit);},
  async listSeen(){call('listSeen');return list(root.seen);},
  async openSeen(name,limit){call('openSeen',name);return open(root.seen,name,limit);},
  async openGuardState(limit){call('openGuardState');return open(root.guard,'STATE.json',limit);},
  async listAsks(){call('listAsks');return list(root.asks);},
  async openAsk(name,limit){call('openAsk',name);return open(root.asks,name,limit);},
 };
 // Every name the relay handed to the folder, checked against patterns written here.
 const STEP=/^(?:script|scene|voice|animatic|music|endcard|draft_cut|final|[A-Za-z0-9-]{1,100}_(?:reference|clip))$/,PLAIN=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/,STORED=/^[a-f0-9]{64}\.[a-z0-9]{1,5}$/,REQUEST=/^(?:fresh|withdraw|reopen|supersede|restore|act)-[0-9a-f-]{36}\.json$/,ANSWER=/^(?:reopen|supersede|restore|act)-[0-9a-f-]{36}\.answer\.json$/,READING=/^[a-z0-9][a-z0-9_-]{1,39}\.json$/,ACK=/^[A-Za-z0-9][A-Za-z0-9_-]{0,159}\.json$/;
 f.audit=()=>{for(const [op,a,b,c] of calls){
  if(op==='openSeen')assert.ok(ACK.test(a),'openSeen was asked for '+a);
  if(op==='listOutbox')assert.ok(a===undefined||STEP.test(a),'listOutbox was asked for '+a);
  if(op==='listPacket'||op==='openPacketFile'||op==='writeReply'){assert.ok(STEP.test(a),op+' was asked for the step folder '+a);assert.ok(PLAIN.test(b)&&!b.includes('..'),op+' was asked for the packet folder '+b);}
  if(op==='openPacketFile')assert.ok(c==='CANDIDATE.json'||c==='CARD.json'||c==='RECEIPT.json'||c==='REFUSAL.json'||STORED.test(c),'openPacketFile was asked for '+c);
  if(op==='openAsk')assert.ok(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/.test(a),'openAsk was asked for '+a);
  if(op==='writeReply')assert.ok(c==='RECEIPT.json'||c==='REFUSAL.json','writeReply was asked for '+c);
  if(op==='openRequest'||op==='removeRequest')assert.ok(REQUEST.test(a),op+' was asked for '+a);
  if(op==='writeAnswer')assert.ok(ANSWER.test(a),'writeAnswer was asked for '+a);
  if(op==='openReading')assert.ok(READING.test(a),'openReading was asked for '+a);
 }};
 f.packet=(step,name)=>sub(sub(root.outbox,step),name);f.read=(step,name,fileName)=>{const x=f.packet(step,name)?.items.get(fileName);return x?JSON.parse(dec(x.bytes)):null;};
 f.gate=()=>root.gate===null?null:JSON.parse(root.gate);
 return f;
}
// A packet as the session tool writes it: a folder named by the first 12 hex of the file's SHA-256, holding CANDIDATE.json and the bytes.
function offer(f,{step='I-w:reference',bytes=PNG,ext='.png',name='I still v2.png',project=PROJECT,id=uuid(),created=iso(clock),candidate={},patch=p=>p,text=null,stepFolder,packetFolder,storedAs,stored,describe}={}){
 const digest=sha(bytes),body=patch({format:'tsdpl-candidate.v1',packet_id:id,project_id:project,step,created_at:created,file:{name,stored_as:digest+ext,sha256:digest,size_bytes:bytes.length,mime:MIME[ext]},candidate:{via:'relay',produced_by:'sampleA-commercial',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,...candidate}});
 const stepName=stepFolder??step.replace(':','_'),folderName=packetFolder??digest.slice(0,12);
 if(!f.root.outbox.items.has(stepName))f.root.outbox.items.set(stepName,f.dir());
 const items={'CANDIDATE.json':describe??f.file(text??JSON.stringify(body,null,2)+'\n')};if(stored!==null)items[storedAs??digest+ext]=stored??f.file(bytes);
 f.root.outbox.items.get(stepName).items.set(folderName,f.dir(items));
 return {id,digest,step,stepName,folderName,body};
}
// The id a register is sent under, worked out here from the contract: p, then 32 hex of the SHA-256 of the packet id, the step and the file's hash as one JSON list.
const registerId=sent=>PROJECT+':r:p'+sha(Buffer.from(JSON.stringify([sent.id,sent.step,sent.digest]))).slice(0,32);
// An acknowledgement as the session tool leaves it the first time it prints a decision: one small file named for the decision, with a colon written as an underscore.
const ackName=id=>id.replace(/[^A-Za-z0-9-]/g,'_')+'.json';
function ack(f,decisionId,{step='I-w:reference',at=clock,project=PROJECT,name=ackName(decisionId),patch=b=>b,text=null,entry}={}){
 const body=patch({format:'tsdpl-seen.v1',project_id:project,decision_id:decisionId,step,seen_at:iso(at)});
 f.root.seen.items.set(name,entry??f.file(text??JSON.stringify(body,null,2)+'\n'));return {name,body};
}
// A shot card as the session tool writes it: a folder under the shot's reference step named by the first 12 hex of the card's own hash, holding CARD.json.
// The hash is worked out here from the contract: the SHA-256 of the body with its keys sorted at every depth and nothing between the parts.
const cardBody=(more={})=>({produced_by:'sampleA-commercial',says:'We open at eleven.',does:'Sample A wipes the bar and looks up at the door.',framing:'medium close at eye level',camera:{side:'subject_left',words:'three quarters from his left'},lens:'50mm',hidden:[{what:'his right hand',why:'it holds the rag below the bar'}],then:'He smiles and the clip pushes in slowly.',people:['Sample A'],risks:['The neon sign may read backwards'],
 prompt:{model:'GPT Image 2.5',text:'A bartender wipes a wooden bar and looks up.\nWarm practical light, 50mm, shallow focus.'},stills:2,quote:{amount_minor:550,scale:2,unit:'HF'},lessons:{followed:[{n:1,how:'the camera is on his left'}],not_followed:[],na:[2]},revises:null,questions:[],gate_seen:null,...more});
function card(f,{shot='I-w',body=cardBody(),project=PROJECT,id=uuid(),created=iso(clock),patch=p=>p,text=null,stepFolder,packetFolder,sha256,entry,also={}}={}){
 const digest=sha256??cardDigest(body),file=patch({format:'tsdpl-card.v1',packet_id:id,project_id:project,shot_id:shot,created_at:created,sha256:digest,card:body});
 const stepName=stepFolder??shot+'_reference',folderName=packetFolder??digest.slice(0,12);
 if(!f.root.outbox.items.has(stepName))f.root.outbox.items.set(stepName,f.dir());
 f.root.outbox.items.get(stepName).items.set(folderName,f.dir({'CARD.json':entry??f.file(text??JSON.stringify(file,null,2)+'\n'),...also}));
 return {id,digest,shot,step:shot+':reference',stepName,folderName,body,file};
}
// The id a card is sent under, worked out here from the contract: c, then 32 hex of the SHA-256 of the packet id, the shot and the card's hash as one JSON list.
const cardId=sent=>PROJECT+':r:c'+sha(Buffer.from(JSON.stringify([sent.id,sent.shot,sent.digest]))).slice(0,32);
// A question as the session tool leaves it: one small file under asks, named for the question's own id.
function ask(f,{id=uuid(),step='I-w:reference',project=PROJECT,question='The bar sign is in frame. Keep it?',choices=[{key:'a',label:'Keep the sign',note:'no extra cost'},{key:'b',label:'Frame it out',note:'one more still, 2.75 HF'}],recommended='a',created=iso(clock),session='sampleA-commercial',name,patch=b=>b,text=null,entry}={}){
 const body=patch({format:'tsdpl-ask.v1',ask_id:id,project_id:project,step,question,choices,recommended,created_at:created,session});
 f.root.asks.items.set(name??id+'.json',entry??f.file(text??JSON.stringify(body,null,2)+'\n'));return {id,name:name??id+'.json',body};
}
// The spend guard's state file as its hook writes it.
const guardFile=(more={})=>({format:'tsdpl-guard.v1',project_id:PROJECT,mode:'enforce',guard_version:'0123456789ab',installed_at:iso(T0-86400000),session_started_at:iso(T0-3600000),last_run_at:iso(clock-40000),last:{at:iso(clock-40000),verdict:'allowed',step:'I-w:reference'},counts:{allowed:3,refused:1,would_refuse:0},...more});
const guard=(f,state,text=null)=>{if(state===null&&text===null)f.root.guard.items.delete('STATE.json');else f.root.guard.items.set('STATE.json',f.file(text??JSON.stringify(state,null,1)+'\n'));};
const relayFor=(f,site,more={})=>createRelay({project_id:PROJECT,folder:f.api,site:{send:site.send},now,origin:ORIGIN,duration:async()=>5000,...more});
const run=async(relay,turns=1,ms=5000)=>{let last;for(let i=0;i<turns;i++){last=await relay.cycle();tick(ms);}return last;};
const text=value=>JSON.stringify(value);

// 1. A clean packet is placed with no tap, and receipted with the link to the exact version.
{
 const site=makeSite(),f=makeFolder(),relay=relayFor(f,site),decisions=clone(site.line.decisions),notes=clone(site.line.notes);
 await run(relay);
 assert.deepEqual(site.seen.map(s=>s.name),['GET probe','GET gate',CARRIED],'An empty folder asks for the check and the gate, says once that the gate is in the folder, and nothing else');
 const first=readGateFile(f.gate());assert.ok(first,'The first gate file reads cleanly');assert.equal(first.project_id,PROJECT);assert.equal(first.steps.find(s=>s.id==='I-w:reference').state,'ready');
 const sent=offer(f,{candidate:{checks:[{name:'likeness panel',result:'8.4 of 10 across three blind reviewers',could_perceive:'aligned face crops',could_not_perceive:'motion or voice',advisory:true}],unlocks:[{label:'480p draft of this shot',quote:{amount_minor:1200,scale:2,unit:'HF'}}],open_questions:['Is the bar sign allowed in frame?']}}),before=site.seen.length;
 const report=await run(relay);
 assert.deepEqual(site.seen.slice(before).map(s=>s.name),['GET probe','GET receipt','POST register','PUT bytes','GET probe','GET gate',CARRIED],'One packet is one receipt read, one register, one upload and a newly verified gate, reported as carried');
 assert.equal(report.placed,1);assert.deepEqual(site.outside(),[]);
 const [body]=site.bodies('POST register'),version=site.current('I-w:reference');
 assert.deepEqual(Object.keys(body),FIELDS.register);assert.equal(body.event_id,registerId(sent));assert.equal(body.event_id,relayEventId(PROJECT,await registerToken({packet_id:sent.id,step:sent.step,file:{sha256:sent.digest}})));assert.match(body.event_id,/^sample-a:r:p[a-f0-9]{32}$/);assert.equal(body.reply,'receipt');assert.equal(body.node_id,'I-w:reference');assert.equal(body.duration_ms,null);
 assert.deepEqual([body.name,body.mime,body.sha256,body.size_bytes],['I still v2.png','image/png',sent.digest,PNG.length]);assert.deepEqual(body.candidate,sent.body.candidate);
 const receipt=f.read(sent.stepName,sent.folderName,'RECEIPT.json');
 assert.deepEqual(Object.keys(receipt),['format','packet_id','sha256','version_id','placed_at','link']);
 assert.deepEqual({...receipt,placed_at:''},{format:'tsdpl-receipt.v1',packet_id:sent.id,sha256:sent.digest,version_id:version.id,placed_at:'',link:ORIGIN+'/production-line?project_id=sample-a&step=I-w%3Areference&v='+version.id});
 const link=new URL(receipt.link);assert.deepEqual([link.pathname,link.searchParams.get('project_id'),link.searchParams.get('step'),link.searchParams.get('v')],['/production-line',PROJECT,'I-w:reference',version.id]);
 // The gate written straight after comes from a read taken after the receipt, so the session's wait sees its own file.
 const gate=readGateFile(f.gate()),step=gate.steps.find(s=>s.id==='I-w:reference');
 assert.ok(Date.parse(gate.read_at)>=Date.parse(receipt.placed_at));assert.deepEqual([step.state,step.awaiting_decision,step.current.version_id,step.current.sha256],['review',true,version.id,sent.digest]);
 // A candidate is a version for the owner to judge. Nothing was decided, noted or resolved.
 assert.deepEqual(site.line.decisions,decisions);assert.deepEqual(site.line.notes,notes);assert.equal(site.state('I-w:reference'),'review');assert.equal(site.line.candidates[version.id].via,'relay');
 assert.equal(f.packet(sent.stepName,sent.folderName).items.has('REFUSAL.json'),false);
 // A finished packet is finished: later turns send nothing for it.
 const quiet=site.seen.length;await run(relay,6);assert.deepEqual(site.seen.slice(quiet).map(s=>s.name).filter(nm=>nm!=='GET probe'&&nm!=='GET gate'),[]);assert.equal(site.line.versions.filter(v=>v.node_id==='I-w:reference').length,1);
 // A clip goes up as its 1080p final (2026-10-27) with its length measured in the window, once the owner has approved the still.
 site.ownerDecides(version);
 const clip=offer(f,{step:'I-w:clip',bytes:MP4,ext:'.mp4',name:'take 1.mp4',candidate:{tier:'final',inputs:[{node_id:'I-w:reference',sha256:sent.digest}]}}),measured=[];
 const second=relayFor(f,site,{duration:async(bytes,mime)=>{measured.push([sha(bytes),mime]);return 5120;}});await run(second);
 const draft=site.current('I-w:clip');assert.deepEqual(measured,[[clip.digest,'video/mp4']]);assert.equal(site.bodies('POST register').at(-1).duration_ms,5120);assert.deepEqual([draft.duration_ms,site.line.candidates[draft.id].tier],[5120,'final']);
 assert.equal(f.read(clip.stepName,clip.folderName,'RECEIPT.json').link,ORIGIN+'/production-line?project_id=sample-a&step=I-w%3Aclip&v='+draft.id);
 // A file whose length the browser's own player could not read could not be reviewed here, so it is refused before a register is sent.
 site.ownerDecides(draft);const mute=makeFolder(),unread=offer(mute,{step:'music',bytes:enc('SYNTHETIC music'),ext:'.mp3',name:'bed.mp3'}),sends=site.count('POST register');
 await run(relayFor(mute,site,{duration:async()=>null}));assert.equal(site.count('POST register'),sends);assert.match(mute.read(unread.stepName,unread.folderName,'REFUSAL.json').reasons[0],/length of this file could not be read/);assert.equal(mute.read(unread.stepName,unread.folderName,'REFUSAL.json').by,'relay');
 f.audit();mute.audit();
 console.log('PASS: a clean packet is placed with one register and one upload, receipted with the link to the exact step and version, followed at once by a gate read taken after the receipt, and nothing is decided');
}

// 2. Hostile packets: nothing leaves for any of them, and each one that can be answered safely gets a written refusal.
const free=['file.name','candidate.produced_by','candidate.job.account_ref','candidate.job.model','candidate.unlocks.0.label','candidate.checks.0.name','candidate.checks.0.result','candidate.checks.0.could_perceive','candidate.checks.0.could_not_perceive','candidate.open_questions.0'];
const rich=p=>({...p,candidate:{...p.candidate,job:{provider:'higgsfield',account_ref:'main credits workspace',job_id:'9f2c1a7e-1111-4222-8333-444455556666',model:'GPT Image 2.5',submitted_at:iso(T0-60000),charge:{amount_minor:275,scale:2,unit:'HF'},historic:false},unlocks:[{label:'480p draft',quote:{amount_minor:1200,scale:2,unit:'HF'}}],checks:[{name:'panel',result:'8.4',could_perceive:'stills',could_not_perceive:'sound',advisory:true}],open_questions:['Is the sign allowed?']}});
const setAt=(o,dotted,value)=>{const out=clone(o),parts=dotted.split('.');let at=out;for(const part of parts.slice(0,-1))at=at[part];at[parts.at(-1)]=value;return out;};
{
 const inJson=[
  ['an action name of review',p=>({...p,action:'review'})],
  ['an approval riding along',p=>({...p,decision:'approved',scopes:['realism','likeness','composition'],watched_entire:true,heard_audio:true})],
  ['an action inside the candidate',p=>({...p,candidate:{...p.candidate,action:'review'}})],
  ['an action inside the file',p=>({...p,file:{...p.file,action:'configure'}})],
  ['a method and an address',p=>({...p,method:'POST',url:'/api/state',headers:{Origin:'x'}})],
  ['a stage change',p=>({...p,stage:'review',action:'set_rollout'})],
  ['an unknown key',p=>({...p,surprise:1})],
  ['an unknown key in a job',p=>setAt(rich(p),'candidate.job.note','x')],
  ['fields only the server sets',p=>({...p,candidate:{...p.candidate,bought_before_approval:false,withdrawn_at:null}})],
  ['another commercial\'s id',p=>({...p,project_id:'cove'})],
  ['the pilot\'s id',p=>({...p,project_id:'pilot'})],
  ['an id that is no text',p=>({...p,project_id:[PROJECT]})],
  ['a stored name that climbs out',p=>({...p,file:{...p.file,stored_as:'../../GATE.json'}})],
  ['a stored name with a path in it',p=>({...p,file:{...p.file,stored_as:p.file.sha256+'/../x.png'}})],
  ['a stored name for another file',p=>({...p,file:{...p.file,stored_as:'a'.repeat(64)+'.png'}})],
  ['a file name that climbs out',p=>({...p,file:{...p.file,name:'../../etc/passwd.png'}})],
  ['a file name with a folder in it',p=>({...p,file:{...p.file,name:'takes/still.png'}})],
  ['a step that is a path',p=>({...p,step:'../requests'})],
  ['a step of another folder',p=>({...p,step:'endcard'})],
  ['a wrong size',p=>({...p,file:{...p.file,size_bytes:p.file.size_bytes+1}})],
  ['a size over 100 MB',p=>({...p,file:{...p.file,size_bytes:100*1024*1024+1}})],
  ['a size that is no number',p=>({...p,file:{...p.file,size_bytes:String(p.file.size_bytes)}})],
  ['a type its extension does not say',p=>({...p,file:{...p.file,mime:'text/html'}})],
  ['a hash that is not the folder\'s',p=>({...p,file:{...p.file,sha256:'b'.repeat(64),stored_as:'b'.repeat(64)+'.png'}})],
  ['another format',p=>({...p,format:'tsdpl-candidate.v2'})],
  ['a packet id that is a word',p=>({...p,packet_id:'review'})],
  ['a time that is no time',p=>({...p,created_at:'yesterday'})],
  ['a candidate that says the owner sent it',p=>({...p,candidate:{...p.candidate,via:'owner'}})],
  ['a check that claims to be more than advisory',p=>setAt(rich(p),'candidate.checks.0.advisory',false)],
  ['a web address in a label',p=>setAt(rich(p),'candidate.unlocks.0.label','see https://example.com/next')],
  ['a path in the session name',p=>setAt(p,'candidate.produced_by','/Users/someone/sampleA')],
  ['a hidden direction mark',p=>setAt(rich(p),'candidate.job.model','Seedance'+String.fromCharCode(0x202e)+' 2.5')],
  ['a line break in a question',p=>setAt(rich(p),'candidate.open_questions.0','one\ntwo')],
  ...free.flatMap(field=>['<script>alert(1)</script>','<img src=x onerror=alert(1)>','</textarea><svg onload=alert(1)>','&lt;script&gt;alert(1)&lt;/script&gt;'].map((markup,i)=>['markup in '+field+' ('+(i+1)+')',p=>setAt(rich(p),field,field==='file.name'?markup.replace(/[\\/]/g,'')+'.png':markup)])),
 ];
 let refusals=0;
 for(const [what,patch] of inJson){
  const site=makeSite(),f=makeFolder(),sent=offer(f,{patch}),relay=relayFor(f,site);await run(relay,3);
  assert.deepEqual([...new Set(site.seen.map(s=>s.name))].sort(),['GET gate','GET probe',CARRIED],what+': a request left for a packet that was never acceptable');
  const refusal=f.read(sent.stepName,sent.folderName,'REFUSAL.json');assert.ok(refusal,what+': no refusal was written');
  assert.deepEqual(Object.keys(refusal),['format','packet_id','sha256','by','reasons']);assert.equal(refusal.format,'tsdpl-refusal.v1');assert.equal(refusal.by,'relay',what+': the relay refused this one itself and the file does not say so');assert.ok(Array.isArray(refusal.reasons)&&refusal.reasons.length>0&&refusal.reasons.every(r=>typeof r==='string'&&r.length>0&&r.length<=600),what);
  // A refusal repeats nothing a session wrote except a well-formed id and hash, so the tool can match it to its packet.
  assert.doesNotMatch(text(refusal),/<|alert|onerror|onload|example\.com|\/Users\/|passwd/,what+': the refusal repeats hostile text');
  assert.equal(f.writes.length,1,what+': the refusal was written more than once');assert.equal(f.packet(sent.stepName,sent.folderName).items.has('RECEIPT.json'),false);
  assert.equal(site.line.versions.length,4,what);f.audit();refusals++;
 }
 // The tool matches a refusal to its packet by packet id and hash; both are echoed when they have the right form.
 {const site=makeSite(),f=makeFolder(),sent=offer(f,{project:'cove'});await run(relayFor(f,site),2);const refusal=f.read(sent.stepName,sent.folderName,'REFUSAL.json');assert.deepEqual([refusal.packet_id,refusal.sha256],[sent.id,sent.digest]);assert.match(refusal.reasons.join(' '),/names another commercial/);}
 // A key named for the object's own prototype is one more unknown key.
 {const site=makeSite(),f=makeFolder(),good=offer(makeFolder()),sent=offer(f,{text:JSON.stringify(good.body).replace('{"format"','{"__proto__":{"action":"review"},"constructor":{"prototype":{"action":"review"}},"format"')});await run(relayFor(f,site),2);assert.ok(f.read(sent.stepName,sent.folderName,'REFUSAL.json'));assert.equal(site.count('POST register'),0);assert.equal({}.action,undefined);}
 // What is wrong with the folder itself.
 const big={kind:'file',bytes:PNG,size:100*1024*1024+1},link={kind:'other'};
 const inFolder=[
  ['bytes that differ from the name',f=>offer(f,{stored:f.file(enc('other bytes entirely, same length?'))}),/differ from the SHA-256|bytes and the packet says/],
  ['bytes of the right length that differ from the name',f=>offer(f,{stored:f.file(PNG.map((b,i)=>i===PNG.length-1?b^1:b))}),/differ from the SHA-256/],
  ['a file over 100 MB on disk',f=>offer(f,{stored:big}),/larger than 100 MB/],
  ['a file that is missing',f=>offer(f,{stored:null}),/not in the packet folder/],
  ['a file that is a link',f=>offer(f,{stored:link}),/link or is no regular file/],
  ['a description that is a link',f=>offer(f,{describe:link}),/CANDIDATE\.json is a link/],
  ['a description that is not JSON',f=>offer(f,{text:'{"format":'}),/could not be read as JSON/],
  ['a description that is a list',f=>offer(f,{text:'[]'}),/not a JSON object/],
  ['a description too large to be one',f=>offer(f,{describe:{kind:'file',bytes:enc('{}'),size:RELAY.packet_json_bytes+1}}),/larger than a packet description/],
  ['a folder that is not 12 hex',f=>offer(f,{packetFolder:'notapacket'}),/not named by the first 12 characters/],
  ['a folder of 12 capitals',f=>offer(f,{packetFolder:sha(PNG).slice(0,12).toUpperCase()}),/not named by the first 12 characters/],
  ['a folder of 11 hex',f=>offer(f,{packetFolder:sha(PNG).slice(0,11)}),/not named by the first 12 characters/],
  ['a folder of 13 hex',f=>offer(f,{packetFolder:sha(PNG).slice(0,13)}),/not named by the first 12 characters/],
  ['a folder named for other bytes',f=>offer(f,{packetFolder:'0123456789ab'}),/not named by the first 12 characters/],
 ];
 for(const [what,build,pattern] of inFolder){
  const site=makeSite(),f=makeFolder(),sent=build(f);await run(relayFor(f,site),3);
  assert.deepEqual([...new Set(site.seen.map(s=>s.name))].sort(),['GET gate','GET probe',CARRIED],what);
  const refusal=f.read(sent.stepName,sent.folderName,'REFUSAL.json');assert.ok(refusal,what+': no refusal was written');assert.match(refusal.reasons.join(' '),pattern,what);assert.equal(refusal.by,'relay',what);assert.equal(f.writes.length,1,what);f.audit();refusals++;
 }
 // A name that could lead out of the outbox, and anything that is a link, is never opened and never written into. There is no safe place for a refusal, so none is written.
 // (MODELLING: an entry of kind 'other' is how this suite and the drill's own adapter stand in for a link. A browser's folder handle is only ever a file or a
 // directory, so in a browser these branches rest on what the browser itself does with a link. Section 12 shows what is left when it does nothing.)
 const unsafe=[
  ['a packet folder named ..',f=>offer(f,{packetFolder:'..'})],['a packet folder with a path in it',f=>offer(f,{packetFolder:'a/../../b'})],['a packet folder that looks like a link',f=>offer(f,{packetFolder:'abc123abc123 -> elsewhere'})],
  ['a packet folder that starts with a dot',f=>offer(f,{packetFolder:'.hidden'})],['a packet folder that is a link',f=>{const sent=offer(f);f.root.outbox.items.get(sent.stepName).items.set(sent.folderName,{kind:'other'});return sent;}],
  ['a step folder named ..',f=>offer(f,{stepFolder:'..'})],['a step folder that climbs to the requests',f=>offer(f,{stepFolder:'../requests'})],['a step folder that is no step',f=>offer(f,{stepFolder:'tmp'})],['a step folder with a second underscore',f=>offer(f,{stepFolder:'I_w_reference'})],
  ['a step folder that is a link',f=>{const sent=offer(f);f.root.outbox.items.set(sent.stepName,{kind:'other'});return sent;}],
  ['a folder where the receipt goes',f=>{const sent=offer(f);f.packet(sent.stepName,sent.folderName).items.set('RECEIPT.json',f.dir());return sent;}],['a link where the refusal goes',f=>{const sent=offer(f);f.packet(sent.stepName,sent.folderName).items.set('REFUSAL.json',{kind:'other'});return sent;}],
 ];
 for(const [what,build] of unsafe){
  const site=makeSite(),f=makeFolder();build(f);const relay=relayFor(f,site);await run(relay,3);
  assert.deepEqual([...new Set(site.seen.map(s=>s.name))].sort(),['GET gate','GET probe',CARRIED],what);assert.deepEqual(f.writes,[],what+': something was written');assert.deepEqual(f.removed,[]);f.audit();
  assert.ok(relay.view().events.some(e=>e.kind==='ignored'),what+': the window does not say it was passed over');
 }
 // The strict reader on its own: only the exact shape passes.
 const good=offer(makeFolder()),where={project_id:PROJECT,step_folder:good.stepName,packet_folder:good.folderName};
 assert.ok(readPacket(good.body,where).packet);assert.equal(readPacket(good.body,{...where,project_id:'cove'}).packet,null);
 for(const junk of [null,undefined,0,'review',[],[good.body],{},{...good.body,file:null},{...good.body,candidate:null},{...good.body,candidate:[]}]){const read=readPacket(junk,where);assert.equal(read.packet,null);assert.ok(read.reasons.length>0);}
 // The markup rule is the one constant the tool and the server use. The relay holds no pattern of its own.
 assert.ok(MARKUP instanceof RegExp);assert.equal(MARKUP,RULE_MARKUP,'The relay tests free text against a pattern of its own');assert.doesNotMatch(fs.readFileSync(corePath,'utf8'),/MARKUP\s*(?::[^=]*)?=\s*\/|&#x\?|ASSUMED/,'relay-core.ts still writes the markup pattern out itself');
 for(const plain of ['frames under 480p, a < b and b > a','R&D take 3','8.4 of 10; stills only'])assert.ok(readPacket(setAt(rich(good.body),'candidate.checks.0.result',plain),where).packet,plain);
 console.log('PASS: '+refusals+' hostile packets (an action name, unknown keys, another commercial, climbing names, a wrong size, bytes that differ from the name, over 100 MB, markup in every free-text field, links, folders that are not 12 hex) each got a written refusal and no request; '+unsafe.length+' names that could lead out of the outbox were never opened or written into');
}

// 3. A refused packet is never tried again, and a refusal is in the application's own words.
{
 const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);
 // A clip offered while its reference has no approved version: the application refuses it.
 const early=offer(f,{step:'I-w:clip',bytes:MP4,ext:'.mp4',name:'take 1.mp4',candidate:{tier:'final',inputs:[{node_id:'I-w:reference',sha256:sha(PNG)}]}});
 await run(relay);
 const refusal=f.read(early.stepName,early.folderName,'REFUSAL.json');assert.equal(site.count('POST register'),1);assert.equal(site.count('PUT bytes'),0);
 // The file says who refused: here the Site did, and the reasons are its own words.
 assert.deepEqual(refusal,{format:'tsdpl-refusal.v1',packet_id:early.id,sha256:early.digest,by:'app',reasons:['Approve Aftermath insert · photographic reference first']});
 assert.ok(relay.view().events.some(e=>e.kind==='refused_by_app'&&e.detail.includes('Approve Aftermath insert · photographic reference first')));
 // The step opens afterwards. The refused packet stays refused: the session offers again when the gate shows the step open.
 const still=site.ownerPut('I-w:reference',PNG);site.ownerDecides(still);assert.equal(site.state('I-w:clip'),'ready');
 await run(relay,12);assert.equal(site.count('POST register'),1,'A refused packet was sent again');assert.equal(site.line.versions.filter(v=>v.node_id==='I-w:clip').length,0);
 // Even a relay that starts fresh, with the refusal on disk, leaves it alone.
 await run(relayFor(f,site),4);assert.equal(site.count('POST register'),1);
 // When the refusal cannot be written, it is kept and written on a later turn. The register is not sent a second time.
 const g=makeFolder(),again=offer(g,{step:'final',bytes:MP4,ext:'.mp4',name:'cut.mp4'}),second=relayFor(g,site);let denied=true;g.deny=op=>denied&&op==='writeReply';
 const stuck=await run(second);assert.equal(stuck.problem.kind,'folder');assert.equal(site.count('POST register'),2);assert.equal(g.read(again.stepName,again.folderName,'REFUSAL.json'),null);
 await run(second,3);assert.equal(site.count('POST register'),2);denied=false;await run(second);
 assert.match(g.read(again.stepName,again.folderName,'REFUSAL.json').reasons[0],/^Approve /);assert.equal(g.read(again.stepName,again.folderName,'REFUSAL.json').by,'app');assert.equal(site.count('POST register'),2);assert.deepEqual(site.outside(),[]);f.audit();g.audit();
 console.log('PASS: a packet the application refused gets its refusal in the application\'s words and is never sent again, by this relay or the next, including when the refusal could not be written at first');
}

// 4. A lost reply is settled by asking for the receipt. The same file never becomes two versions.
{
 // The Site saved the register and the reply never arrived.
 const site=makeSite(),f=makeFolder(),sent=offer(f),relay=relayFor(f,site);let lose=1;
 site.after=(r,name)=>name==='POST register'&&lose-->0?{status:0,json:null}:null;
 await run(relay);
 assert.deepEqual(site.seen.map(s=>s.name),['GET probe','GET gate',CARRIED,'GET receipt','POST register','GET receipt','PUT bytes','GET probe','GET gate',CARRIED]);
 assert.equal(site.line.versions.filter(v=>v.node_id==='I-w:reference').length,1);assert.equal(f.read(sent.stepName,sent.folderName,'RECEIPT.json').version_id,site.current('I-w:reference').id);
 // The same, with the window closed before it could ask: the next relay asks first and sends no second register.
 const site2=makeSite(),f2=makeFolder(),sent2=offer(f2);site2.after=(r,name)=>name==='POST register'?{status:0,json:null}:null;site2.before=(r,name)=>name==='GET receipt'&&site2.count('POST register')>0?{status:0,json:null}:null;
 await run(relayFor(f2,site2));assert.equal(site2.count('POST register'),1);assert.equal(f2.read(sent2.stepName,sent2.folderName,'RECEIPT.json'),null,'Nothing is claimed while the outcome is unknown');
 site2.before=null;site2.after=null;tick(60000);await run(relayFor(f2,site2));
 assert.equal(site2.count('POST register'),1,'A register that may have been saved was sent again');assert.equal(site2.line.versions.filter(v=>v.node_id==='I-w:reference').length,1);assert.equal(f2.read(sent2.stepName,sent2.folderName,'RECEIPT.json').version_id,site2.current('I-w:reference').id);
 // Shot S2a moved while the reply was lost: a blind resend would carry a newer revision and read as a different request. The receipt read settles it first.
 const site3=makeSite(),f3=makeFolder(),sent3=offer(f3),relay3=relayFor(f3,site3);let once=true;
 site3.after=(r,name)=>{if(name!=='POST register'||!once)return null;once=false;site3.ownerPut('music',enc('SYNTHETIC music bed'));return {status:502,json:null};};
 await run(relay3);assert.equal(site3.count('POST register'),1);assert.equal(site3.line.versions.filter(v=>v.node_id==='I-w:reference').length,1);assert.ok(f3.read(sent3.stepName,sent3.folderName,'RECEIPT.json'));
 // The request never reached the Site: the receipt says so, and the relay sends it again on a later turn.
 const site4=makeSite(),f4=makeFolder(),sent4=offer(f4),relay4=relayFor(f4,site4);let drop=1;site4.before=(r,name)=>name==='POST register'&&drop-->0?{status:0,json:null}:null;
 await run(relay4);assert.equal(f4.read(sent4.stepName,sent4.folderName,'RECEIPT.json'),null);assert.equal(site4.line.versions.filter(v=>v.node_id==='I-w:reference').length,0);
 await run(relay4,2);assert.equal(site4.count('POST register'),1,'The resend waits for its turn');tick(RELAY.retry_ms);await run(relay4);
 assert.equal(site4.count('POST register'),2);assert.equal(site4.line.versions.filter(v=>v.node_id==='I-w:reference').length,1);assert.ok(f4.read(sent4.stepName,sent4.folderName,'RECEIPT.json'));
 // The bytes failed to arrive after the register was saved: the same version gets the same bytes on a later turn, and the receipt is written then.
 const site5=makeSite(),f5=makeFolder(),sent5=offer(f5),relay5=relayFor(f5,site5);let fail=2;site5.before=(r,name)=>name==='PUT bytes'&&fail-->0?{status:503,json:{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}}:null;
 await run(relay5);assert.equal(f5.read(sent5.stepName,sent5.folderName,'RECEIPT.json'),null);assert.equal(site5.state('I-w:reference'),'upload_needed');
 tick(RELAY.retry_ms);await run(relay5);tick(RELAY.retry_ms);await run(relay5);
 assert.equal(site5.count('POST register'),1);assert.equal(site5.count('PUT bytes'),3);assert.equal(site5.state('I-w:reference'),'review');assert.equal(f5.read(sent5.stepName,sent5.folderName,'RECEIPT.json').version_id,site5.current('I-w:reference').id);
 // The Site will not take the bytes at all: the version this relay registered is withdrawn, so the step is not left holding an empty one, and the packet is refused in the Site's words.
 const site6=makeSite(),f6=makeFolder(),sent6=offer(f6),relay6=relayFor(f6,site6),decisions6=clone(site6.line.decisions);site6.before=(r,name)=>name==='PUT bytes'?{status:422,json:{error:'This file does not match the registered version. Choose the original file.'}}:null;
 await run(relay6);const empty=site6.current('I-w:reference'),[undo]=site6.bodies('POST withdraw_candidate');
 assert.deepEqual([undo.version_id,undo.sha256,undo.event_id],[empty.id,sent6.digest,registerId(sent6).replace(':r:p',':r:x')]);assert.equal(typeof site6.line.candidates[empty.id].withdrawn_at,'string');assert.deepEqual(site6.line.decisions,decisions6);
 assert.deepEqual(f6.read(sent6.stepName,sent6.folderName,'REFUSAL.json').reasons,['This file does not match the registered version. Choose the original file.']);assert.equal(f6.read(sent6.stepName,sent6.folderName,'REFUSAL.json').by,'app');assert.equal(f6.read(sent6.stepName,sent6.folderName,'RECEIPT.json'),null);
 site6.before=null;await run(relay6,8);assert.deepEqual([site6.count('POST register'),site6.count('PUT bytes'),site6.count('POST withdraw_candidate')],[1,1,1]);
 // If that withdrawal cannot be saved yet, the packet is not answered yet either: it is tried again and answered once.
 const site7=makeSite(),f7=makeFolder(),sent7=offer(f7),relay7=relayFor(f7,site7);let blocked=true;site7.before=(r,name)=>name==='PUT bytes'?{status:422,json:{error:'This file does not match the registered version. Choose the original file.'}}:name==='POST withdraw_candidate'&&blocked?{status:503,json:null}:null;
 await run(relay7);assert.equal(f7.read(sent7.stepName,sent7.folderName,'REFUSAL.json'),null);blocked=false;tick(RELAY.retry_ms);await run(relay7,2);
 assert.ok(f7.read(sent7.stepName,sent7.folderName,'REFUSAL.json'));assert.equal(typeof site7.line.candidates[site7.current('I-w:reference').id].withdrawn_at,'string');assert.equal(site7.count('POST register'),1);
 // A Site that fails every time for this one file while it answers everything else: the relay keeps trying at its own pace for ten minutes, then stops and says so in writing. One slow minute never ends a packet.
 const site8=makeSite(),f8=makeFolder(),sent8=offer(f8),relay8=relayFor(f8,site8);site8.before=(r,name)=>name==='POST register'?{status:500,json:{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}}:null;
 for(let i=0;i<24;i++)await run(relay8);assert.equal(f8.read(sent8.stepName,sent8.folderName,'REFUSAL.json'),null,'Two minutes of failures are waited out');assert.ok(site8.count('POST register')>=RELAY.give_up_tries);
 for(let i=0;i<110&&!f8.read(sent8.stepName,sent8.folderName,'REFUSAL.json');i++)await run(relay8);
 assert.match(f8.read(sent8.stepName,sent8.folderName,'REFUSAL.json').reasons[0],/did not take this in ten minutes of trying\. Its last answer was: Private storage is temporarily unavailable/);assert.ok(site8.count('POST register')<=RELAY.give_up_ms/RELAY.retry_ms+2);assert.equal(site8.line.versions.length,4);
 // The Site never refused that file: the relay stopped trying. The file and the window both say the relay did.
 assert.equal(f8.read(sent8.stepName,sent8.folderName,'REFUSAL.json').by,'relay');assert.ok(relay8.view().events.some(e=>e.kind==='refused_here'&&/ten minutes of trying/.test(e.detail[0])));assert.ok(!relay8.view().events.some(e=>e.kind==='refused_by_app'));
 const tries8=site8.count('POST register');site8.before=null;await run(relay8,6);assert.equal(site8.count('POST register'),tries8);
 // The same for bytes the Site fails to store for ten minutes: the version is withdrawn, and the refusal is the relay's, with the Site's last answer in it.
 const site9=makeSite(),f9=makeFolder(),sent9=offer(f9),relay9=relayFor(f9,site9);site9.before=(r,name)=>name==='PUT bytes'?{status:503,json:{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}}:null;
 for(let i=0;i<140&&!f9.read(sent9.stepName,sent9.folderName,'REFUSAL.json');i++)await run(relay9);
 {const refusal=f9.read(sent9.stepName,sent9.folderName,'REFUSAL.json');assert.ok(refusal,'Bytes that failed for ten minutes were never answered');assert.equal(refusal.by,'relay');assert.match(refusal.reasons[0],/^The Site did not take the bytes of this file in ten minutes of trying\. Its last answer was: Private storage is temporarily unavailable/);
  assert.equal(typeof site9.line.candidates[site9.current('I-w:reference').id].withdrawn_at,'string');assert.equal(site9.count('POST register'),1);assert.deepEqual(site9.outside(),[]);}
 for(const s of [site,site2,site3,site4,site5,site6,site7,site8])assert.deepEqual(s.outside(),[]);
 console.log('PASS: a reply lost after the Site saved is settled through the receipt read with no second version, across a restart and across a moved revision; a request that never arrived is sent again on a later turn; bytes that failed are sent again to the same version; bytes the Site will not take end with the version withdrawn and a written refusal');
}

// 5. A revision conflict reads the revision again and tries again, a bounded number of times.
{
 const site=makeSite(),f=makeFolder(),sent=offer(f),relay=relayFor(f,site);let moved=false;
 // The owner's own save lands between the relay's check and its register.
 site.before=(r,name)=>{if(name==='POST register'&&!moved){moved=true;site.ownerPut('music',enc('SYNTHETIC music bed'));}return null;};
 await run(relay);
 const sentRevisions=site.bodies('POST register').map(b=>b.expected_revision);assert.equal(sentRevisions.length,2);assert.equal(sentRevisions[1],sentRevisions[0]+1);
 assert.deepEqual(site.seen.map(s=>s.name).slice(3),['GET receipt','POST register','GET receipt','GET probe','POST register','PUT bytes','GET probe','GET gate',CARRIED]);
 assert.equal(site.line.versions.filter(v=>v.node_id==='I-w:reference').length,1);assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));assert.equal(site.state('music'),'review','The owner\'s own save stands');
 // A Site that answers 409 every time: the relay stops. It never loops, and in the end it says so in writing.
 const wall=makeSite(),g=makeFolder(),held=offer(g),second=relayFor(g,wall);wall.before=(r,name)=>name==='POST register'?{status:409,json:{error:CONFLICT,code:'revision_conflict'}}:null;
 await run(second);assert.equal(wall.count('POST register'),RELAY.conflict_tries,'One turn tries a bounded number of times');
 for(let i=0;i<40;i++){tick(RELAY.retry_ms);await run(second);}
 assert.equal(wall.count('POST register'),RELAY.conflict_limit,'The tries are bounded across turns as well');
 const refusal=g.read(held.stepName,held.folderName,'REFUSAL.json');assert.match(refusal.reasons[0],/The Site gave the same answer 12 times: This workspace changed since it loaded/);assert.equal(refusal.by,'relay');assert.equal(wall.line.versions.length,4);
 assert.deepEqual([...site.outside(),...wall.outside()],[]);
 console.log('PASS: a revision conflict is retried with the newer revision and saved once; against a Site that always answers 409 one turn tries '+RELAY.conflict_tries+' times, all turns together '+RELAY.conflict_limit+', and the packet then gets a written refusal');
}

// 6. The gate file: written whole, stamped, confirmed on every check and read again well inside the limit.
{
 const site=makeSite(),f=makeFolder(),relay=relayFor(f,site),start=clock;let stale=0;
 // Twenty minutes with nothing happening, one turn every five seconds, as the window runs it.
 for(let i=0;i<240;i++){
  await run(relay);
  const file=f.gate(),read=readGateFile(file);assert.ok(read,'Every gate file on disk reads cleanly');
  // Take 3 a session's check applies to the file as it stands at this moment.
  if(mayProduce(file,'I-w:reference',{quote:1,now:clock,project_id:PROJECT}).code==='stale_gate')stale++;
  assert.ok(clock-Date.parse(read.checked_at)<=GATE_LIMIT_MS&&clock-Date.parse(read.read_at)<=READ_LIMIT_MS);assert.ok(Date.parse(read.read_at)<=Date.parse(read.checked_at));
 }
 assert.equal(stale,0,'The gate went stale while the relay was running');
 const reads=site.seen.flatMap((s,i)=>s.name==='GET gate'?[i]:[]),probes=site.count('GET probe'),written=f.gates.map(g=>JSON.parse(g.text));
 assert.deepEqual([...new Set(site.seen.map(s=>s.name))].sort(),['GET gate','GET probe',CARRIED]);
 // A line that does not move is reported as carried once, for the first gate written, however often that gate is read and written again.
 assert.equal(site.count(CARRIED),1);assert.deepEqual(site.bodies(CARRIED).map(b=>[b.line_revision,b.read_at]),[[site.line.revision,written[0].read_at]]);assert.equal(written[0].line_revision,site.line.revision);
 // One check on every turn. While nothing moves the same gate is written again with a newer confirmation every 15 seconds, so the file
 // on disk is rewritten as often as it was when the check itself ran every 15 seconds; a verified read at least every 330 seconds.
 assert.equal(probes,240,'One check a turn');assert.ok(f.gates.length>=78&&f.gates.length<=88,'Writes of the gate file: '+f.gates.length);assert.equal(RELAY.probe_ms,5000);assert.equal(RELAY.confirm_ms,15000);
 {const times=f.gates.map(g=>g.at),gapsBetween=times.slice(1).map((t,i)=>t-times[i]);assert.ok(Math.max(...gapsBetween)<=RELAY.confirm_ms,'Longest wait between writes: '+Math.max(...gapsBetween)/1000+' s');}
 const readTimes=[...new Set(written.map(g=>Date.parse(g.read_at)))],gaps=readTimes.slice(1).map((t,i)=>t-readTimes[i]);
 assert.ok(readTimes.length>=5&&Math.max(...gaps)<=READ_LIMIT_MS,'Longest wait between verified reads: '+Math.max(...gaps)/1000+' s');assert.ok(RELAY.reread_ms<READ_LIMIT_MS-60000&&RELAY.probe_ms<=RELAY.confirm_ms&&RELAY.confirm_ms<=GATE_LIMIT_MS/4&&RELAY.settle_ms===TAKE_BACK_MS);
 assert.equal(reads.length,readTimes.length);assert.ok(written.every((g,i)=>i===0||Date.parse(g.checked_at)>=Date.parse(written[i-1].checked_at)),'Confirmations never go backwards');
 assert.ok(f.gates.every(g=>g.text.endsWith('\n')&&g.text.trimStart().startsWith('{')),'Each write is the whole file');
 // The first read is followed by one more 30 seconds later: the take-back window.
 assert.ok(readTimes[1]-readTimes[0]>=TAKE_BACK_MS&&readTimes[1]-readTimes[0]<=TAKE_BACK_MS+RELAY.probe_ms);
 // A decision moves the line: the next check sees it, the gate is read at once, and read once more when the take-back window has passed.
 const still=site.ownerPut('I-w:reference',PNG),at=clock,before=site.count('GET gate');await run(relay);
 assert.equal(site.count('GET gate'),before+1,'What the owner does reaches the folder on the relay\'s next turn');assert.equal(readGateFile(f.gate()).steps.find(s=>s.id==='I-w:reference').state,'review');assert.ok(clock-at<=5000);await run(relay,3);
 assert.equal(site.count('GET gate'),before+1);assert.equal(readGateFile(f.gate()).steps.find(s=>s.id==='I-w:reference').state,'review');
 site.ownerDecides(still);const decided=clock;await run(relay,3);assert.equal(readGateFile(f.gate()).steps.find(s=>s.id==='I-w:reference').state,'approved');
 // Inside the window the session's check is held; once it has passed, on the read taken after it, the check goes through.
 const clipAsk=()=>mayProduce(f.gate(),'I-w:clip',{quote:2,tier:'final',send:[{step:'I-w:reference',sha256:sha(PNG)}],now:clock,project_id:PROJECT});
 assert.equal(clipAsk().code,'settling');const mid=site.count('GET gate');await run(relay,8);assert.equal(site.count('GET gate'),mid+1,'One more verified read when the window has passed');
 assert.ok(Date.parse(readGateFile(f.gate()).read_at)>=decided+TAKE_BACK_MS);assert.equal(clipAsk().code,'pass');assert.ok(at<decided);
 // A fresh request is answered by a verified read that names it, taken after it was written. It is answered once.
 const fresh=uuid(),other=uuid(),request=(id,more={})=>f.file(JSON.stringify({format:'tsdpl-request.v1',id,at:iso(clock),kind:'fresh_gate',step:'I-w:clip',...more},null,2)+'\n');
 f.root.requests.items.set('fresh-'+fresh+'.json',request(fresh));const asked=clock,gateReads=site.count('GET gate');
 tick(1000);await run(relay);
 const answered=readGateFile(f.gate());assert.deepEqual(answered.answers,[fresh]);assert.ok(Date.parse(answered.read_at)>=asked);assert.equal(site.count('GET gate'),gateReads+1);
 await run(relay,5);assert.equal(site.count('GET gate'),gateReads+1,'One request is one verified read');assert.deepEqual(readGateFile(f.gate()).answers,[fresh],'A confirmation keeps naming the requests its read answered');assert.deepEqual(f.removed,[],'The tool removes its own fresh request');
 // A second request arrives: the next read names both, the unanswered one first.
 f.root.requests.items.set('fresh-'+other+'.json',request(other));await run(relay);assert.deepEqual(readGateFile(f.gate()).answers,[other,fresh]);
 // Requests that are not exactly a fresh request are not answered.
 const junk=[['fresh-'+uuid()+'.json',id=>request(id,{action:'review'})],['fresh-'+uuid()+'.json',()=>request(uuid())],['fresh-'+uuid()+'.json',id=>request(id,{kind:'review'})],['fresh-'+uuid()+'.json',id=>request(id,{at:'now'})],['fresh-'+uuid()+'.json',()=>f.file('{')],['fresh-'+uuid()+'.json',()=>({kind:'other'})],['fresh-not-a-uuid.json',()=>request(uuid())],['../GATE.json',()=>request(uuid())],['review-'+uuid()+'.json',id=>request(id)]];
 const quiet=site.count('GET gate');for(const [name,make] of junk)f.root.requests.items.set(name,make(name.slice(6,42)));
 await run(relay,2);assert.equal(site.count('GET gate'),quiet);assert.deepEqual(readGateFile(f.gate()).answers,[other,fresh]);assert.deepEqual(f.removed,[]);
 for(const [name] of junk)f.root.requests.items.delete(name);
 // The Site cannot be reached: nothing is confirmed, so the file on disk ages out and every step is held.
 const last=f.gates.length;site.before=()=>({status:0,json:null});const down=await run(relay,45);
 assert.equal(f.gates.length,last);assert.equal(down.problem.kind,'unreachable');assert.equal(mayProduce(f.gate(),'I-w:clip',{quote:2,tier:'final',send:[{step:'I-w:reference',sha256:sha(PNG)}],now:clock,project_id:PROJECT}).code,'stale_gate');
 site.before=null;await run(relay);assert.equal(f.gates.length,last+1);assert.ok(start<clock);
 // The folder cannot be written: the relay says so and keeps trying.
 f.deny=op=>op==='writeGate';tick(RELAY.confirm_ms);assert.equal((await run(relay)).problem.kind,'folder');f.deny=null;tick(RELAY.confirm_ms);assert.equal((await run(relay)).problem,null);
 // Sign-in lost, and a commercial that was closed: the relay stops asking and says which.
 site.before=()=>({status:401,json:{error:'Sign in to your private production workspace'}});tick(RELAY.probe_ms);assert.equal((await run(relay)).problem.kind,'signed_out');
 site.before=null;site.stage='disabled';tick(RELAY.probe_ms);const closed=await run(relay);assert.equal(closed.problem.kind,'closed');assert.equal(closed.problem.text,'The production line is not enabled for this commercial.');site.stage='review';
 assert.deepEqual(site.outside(),[]);f.audit();
 // A gate the strict reader refuses is never left looking open: the file is replaced by one that opens nothing, and the read is not repeated every turn.
 const odd=makeSite(),g=makeFolder(),second=relayFor(g,odd);await run(second);assert.ok(readGateFile(g.gate()));
 const shot=odd.ownerPut('I-w:reference',PNG);odd.ownerDecides(shot);const clip=odd.ownerPut('I-w:clip',MP4);delete odd.line.candidates[clip.id];
 await run(second,12);const locked=g.gate();assert.equal(readGateFile(locked),null);assert.equal(locked.project_id,PROJECT);assert.equal(mayProduce(locked,'music',{quote:1,now:clock,project_id:PROJECT}).ok,false);
 const tries=odd.count('GET gate');await run(second,6);assert.equal(odd.count('GET gate'),tries,'An unreadable gate is read again when something moves or the read is due');assert.equal(second.view().gate.readable,false);
 // A gate that answers for another commercial is never written into this folder.
 const wrong=makeSite(),h=makeFolder();wrong.after=(r,name,out)=>name==='GET gate'?{status:200,json:{...out.json,project_id:'cove'}}:null;await run(relayFor(h,wrong),2);assert.equal(readGateFile(h.gate()),null);assert.doesNotMatch(h.root.gate,/cove/);
 // The owner's hold reaches the folder with the rest of the gate. The file lists it and marks the step, the session's rule refuses that step,
 // and a packet put in the outbox all the same is refused by the application in his words.
 const paused=makeSite(),p=makeFolder(),carrier=relayFor(p,paused);await run(carrier,8);assert.equal(mayProduce(p.gate(),'I-w:reference',{quote:1,now:clock,project_id:PROJECT}).code,'pass');assert.ok(!('holds' in p.gate()));
 paused.line.holds=[{id:'00000000-0000-4000-8000-0000000000d1',steps:['I-w:reference'],reason:'Wait for the new brief',set_at:iso(clock),set_by:'owner',lifted_at:null}];paused.line.revision++;await run(carrier,4);
 {const file=readGateFile(p.gate());assert.deepEqual(file.holds,[{id:'00000000-0000-4000-8000-0000000000d1',steps:['I-w:reference'],reason:'Wait for the new brief',set_at:paused.line.holds[0].set_at}]);assert.deepEqual(file.steps.filter(x=>x.held).map(x=>x.id),['I-w:reference']);
  const verdict=mayProduce(p.gate(),'I-w:reference',{quote:1,now:clock,project_id:PROJECT});assert.deepEqual([verdict.code,verdict.reason],['held','This step is on hold: Wait for the new brief']);
  const pushed=offer(p);await run(carrier,2);assert.deepEqual(p.read(pushed.stepName,pushed.folderName,'REFUSAL.json').reasons,['This step is on hold: Wait for the new brief']);assert.equal(p.read(pushed.stepName,pushed.folderName,'REFUSAL.json').by,'app');assert.equal(paused.count('PUT bytes'),0);assert.equal(paused.line.versions.filter(v=>v.node_id==='I-w:reference').length,0);
  paused.line.holds[0].lifted_at=iso(clock);paused.line.revision++;await run(carrier,8);assert.ok(!('holds' in p.gate()));assert.equal(mayProduce(p.gate(),'I-w:reference',{quote:1,now:clock,project_id:PROJECT}).code,'pass');assert.deepEqual(paused.outside(),[]);p.audit();}
 // Fields the other parts add may be missing until they are merged: the relay copes with a check that carries only the revision, and fails closed without one.
 const thin=makeSite(),k=makeFolder(),sent=offer(k);thin.after=(r,name,out)=>name==='GET probe'?{status:200,json:{line_revision:out.json.line_revision}}:name==='POST register'?{status:200,json:{version_id:out.json.version_id,asset_id:out.json.asset_id}}:null;
 await run(relayFor(k,thin));assert.ok(k.read(sent.stepName,sent.folderName,'RECEIPT.json'));assert.ok(readGateFile(k.gate()));
 const none=makeSite(),m=makeFolder();none.after=(r,name)=>name==='GET probe'?{status:200,json:{line:{revision:41}}}:null;const blind=await run(relayFor(m,none),3);assert.equal(m.gate(),null);assert.equal(blind.problem.kind,'site');assert.equal(none.count('GET gate'),0);
 console.log('PASS: over twenty idle minutes the relay asked on each of '+probes+' turns, rewrote the gate file '+f.gates.length+' times and read it again every '+Math.max(...gaps)/1000+' s at most, and never read as stale; a decision is followed by a read at once and another when the take-back window has passed; a fresh request is answered once by a read that names it; with no Site or no folder the file ages out; an unreadable gate is replaced by a file that opens nothing');
}

// 7. Withdraw requests: a packet withdrawn before it was placed is refused in writing; a placed one is withdrawn on the Site.
{
 const withdrawFile=(f,sent,more={})=>{const id=uuid();f.root.requests.items.set('withdraw-'+id+'.json',f.file(JSON.stringify({format:'tsdpl-request.v1',id,at:iso(clock),kind:'withdraw',project_id:PROJECT,step:sent.step,sha256:sent.digest,packet_id:sent.id,version_id:null,reason:'Wrong take picked',...more},null,2)+'\n'));return id;};
 // Before placement: the packet and the request are found on the same turn.
 const site=makeSite(),f=makeFolder(),sent=offer(f),wid=withdrawFile(f,sent),relay=relayFor(f,site);await run(relay);
 assert.equal(site.count('POST register'),0);assert.equal(site.count('POST withdraw_candidate'),0);
 assert.deepEqual(f.read(sent.stepName,sent.folderName,'REFUSAL.json'),{format:'tsdpl-refusal.v1',packet_id:sent.id,sha256:sent.digest,by:'relay',reasons:['Withdrawn by the session before it was placed','The session said: Wrong take picked']});
 assert.deepEqual(f.removed,['withdraw-'+wid+'.json']);await run(relay,4);assert.equal(site.count('POST register'),0);
 // After placement: the version is withdrawn while it still waits on the owner. No decision is written.
 const site2=makeSite(),f2=makeFolder(),sent2=offer(f2),relay2=relayFor(f2,site2);await run(relay2);const version=site2.current('I-w:reference'),decisions=clone(site2.line.decisions);
 const wid2=withdrawFile(f2,sent2,{version_id:version.id});await run(relay2);
 const [body]=site2.bodies('POST withdraw_candidate');assert.deepEqual(Object.keys(body),[...FIELDS.withdraw_candidate,'reason']);assert.deepEqual([body.event_id,body.version_id,body.sha256,body.reason],[PROJECT+':r:w'+wid2,version.id,sent2.digest,'Wrong take picked']);
 assert.equal(typeof site2.line.candidates[version.id].withdrawn_at,'string');assert.deepEqual(site2.line.decisions,decisions);assert.deepEqual(f2.removed,['withdraw-'+wid2+'.json']);
 const gate=readGateFile(f2.gate()).steps.find(s=>s.id==='I-w:reference');assert.deepEqual([gate.withdrawn,gate.awaiting_decision],[true,false],'The gate read straight after shows the version withdrawn');
 // A request the application refuses is carried out once and removed, with the application's words in the window.
 site2.line.candidates[version.id].withdrawn_at=null;site2.ownerDecides(version);const wid3=withdrawFile(f2,sent2,{version_id:version.id});await run(relay2);
 assert.equal(site2.count('POST withdraw_candidate'),2);assert.ok(f2.removed.includes('withdraw-'+wid3+'.json'));assert.equal(site2.state('I-w:reference'),'approved','An approval is the owner\'s to take back');
 assert.ok(relay2.view().events.some(e=>e.kind==='withdrawn'&&e.detail.some(d=>/no longer waiting for the owner/.test(d))));
 // The route answers that with 409, as it does a conflict. It is the Site's refusal all the same: sent once, with one receipt read before and one after, and removed on that turn.
 assert.deepEqual(site2.seen.map(s=>s.name).slice(-6),['GET probe','GET gate',CARRIED,'GET receipt','POST withdraw_candidate','GET receipt']);await run(relay2,6);assert.equal(site2.count('POST withdraw_candidate'),2);
 // Requests that are not exactly a withdraw request for a packet of this folder send nothing.
 const site3=makeSite(),f3=makeFolder(),sent3=offer(f3),relay3=relayFor(f3,site3);await run(relay3);const placed=site3.current('I-w:reference'),other=site3.current('animatic');
 const cases=[{project_id:'cove'},{version_id:other.id},{packet_id:uuid()},{sha256:'c'.repeat(64)},{step:'music'},{action:'review'},{decision:'approved'},{reason:'see https://example.com/why'},{reason:'<b>now</b>'},{version_id:'../'+placed.id},{kind:'withdraw_approval'},{step:'../requests'}];
 for(const more of cases)withdrawFile(f3,sent3,{version_id:placed.id,...more});
 await run(relay3,3);assert.equal(site3.count('POST withdraw_candidate'),0);assert.equal(site3.line.candidates[placed.id].withdrawn_at,null);assert.equal(site3.state('I-w:reference'),'review');
 // Registered, its bytes not stored yet, and the session takes it back: the version is withdrawn on the Site and the packet gets the relay's own refusal.
 {const site4=makeSite(),f4=makeFolder(),sent4=offer(f4),relay4=relayFor(f4,site4);site4.before=(r,name)=>name==='PUT bytes'?{status:503,json:null}:null;await run(relay4);
  const empty=site4.current('I-w:reference');assert.equal(site4.state('I-w:reference'),'upload_needed');withdrawFile(f4,sent4);await run(relay4);
  assert.equal(typeof site4.line.candidates[empty.id].withdrawn_at,'string');assert.deepEqual(f4.read(sent4.stepName,sent4.folderName,'REFUSAL.json'),{format:'tsdpl-refusal.v1',packet_id:sent4.id,sha256:sent4.digest,by:'relay',reasons:['Withdrawn by the session','The session said: Wrong take picked']});
  site4.before=null;await run(relay4,4);assert.deepEqual([site4.count('POST register'),site4.count('PUT bytes'),site4.count('POST withdraw_candidate')],[1,1,1]);assert.deepEqual(site4.outside(),[]);f4.audit();}
 for(const s of [site,site2,site3])assert.deepEqual(s.outside(),[]);for(const x of [f,f2,f3])x.audit();
 console.log('PASS: a packet withdrawn before it was placed gets a written refusal and no request; a placed version is withdrawn by its exact id and hash with no decision written; '+cases.length+' requests that name another commercial, another version, another packet or an action send nothing');
}

// 8. Account readings: each file carried once, a malformed one refused here.
{
 const site=makeSite(),f=makeFolder(),relay=relayFor(f,site),reading=(account,credits,more={})=>{const made=sessionReading({account_id:account,credits,plan:'Ultra',commercial:PROJECT,...more},clock);assert.ok(made.ok,String(made.errors));return readingFileFormat(made.reading);};
 f.root.accounts.items.set('main.json',f.file(reading('main','2199.75')));await run(relay);
 const [body]=site.bodies('POST relay_account_reading');assert.deepEqual(Object.keys(body),FIELDS.relay_account_reading);assert.match(body.event_id,/^sample-a:r:[a-f0-9]{32}$/);
 assert.deepEqual(body.reading,{account_id:'main',credits:{amount_minor:219975,scale:2},plan:'Ultra',observed_at:iso(clock-5000),reported_by:'session:sample-a',source:'balance_read'});
 await run(relay,12);assert.equal(site.count('POST relay_account_reading'),1,'One file is carried once');assert.equal(site.readings.size,1);
 // A relay that remembers what it carried sends nothing; one that forgot sends the same request, which the Site reads as the same reading.
 await run(relayFor(f,site,{remembered:relay.remembered()}),3);assert.equal(site.count('POST relay_account_reading'),1);
 await run(relayFor(f,site),3);assert.equal(site.count('POST relay_account_reading'),2);assert.equal(site.readings.size,1,'The same file is one reading');assert.deepEqual(site.bodies('POST relay_account_reading')[1],body);
 // A newer reading replaces the file and is carried once.
 tick(60000);f.root.accounts.items.set('main.json',f.file(reading('main','2187.75')));await run(relay,4);assert.equal(site.count('POST relay_account_reading'),3);assert.equal(site.readings.size,2);
 // Malformed files are refused here. Nothing is sent for any of them.
 const good=JSON.parse(reading('mcp','40')),bad=[
  ['mcp.json',JSON.stringify({...good,note:'x'})],['mcp.json',JSON.stringify({...good,reported_by:'session:cove'})],['mcp.json',JSON.stringify({...good,reported_by:'owner',source:'typed'})],['mcp.json',JSON.stringify({...good,account_id:'main'})],
  ['mcp.json',JSON.stringify({...good,credits:{amount_minor:40.5,scale:0}})],['mcp.json',JSON.stringify({...good,observed_at:iso(clock+3600000)})],['mcp.json',JSON.stringify({...good,plan:'<b>Ultra</b>'})],['mcp.json',JSON.stringify({...good,unit:'ELEVENLABS'})],
  ['mcp.json',JSON.stringify({...good,action:'record_account_reading'})],['mcp.json','{'],['mcp.json',JSON.stringify(good)+' '.repeat(2100)],['unknown_account.json',JSON.stringify({...good,account_id:'unknown_account'})],
 ];
 const sends=site.count('POST relay_account_reading');
 for(const [name,body] of bad){const g=makeFolder(),second=relayFor(g,site);g.root.accounts.items.set(name,g.file(body));await run(second,3);assert.equal(site.count('POST relay_account_reading'),sends,body.slice(0,80));assert.equal(second.view().events.filter(e=>e.kind==='reading_refused').length,1,'A refused reading is said once: '+body.slice(0,60));g.audit();}
 // Names that are not a reading file are never opened.
 const g=makeFolder();for(const name of ['../GATE.json','main.json.bak','.json','MaIn.json','a/b.json'])g.root.accounts.items.set(name,g.file(JSON.stringify(good)));g.root.accounts.items.set('producer.json',{kind:'other'});
 await run(relayFor(g,site),2);assert.equal(g.calls.filter(c=>c[0]==='openReading').length,0);assert.equal(site.count('POST relay_account_reading'),sends);
 // A reading the Site refuses is said in its words and not sent again.
 const strict=makeSite(),h=makeFolder(),third=relayFor(h,strict);strict.before=(r,name)=>name==='POST relay_account_reading'?{status:400,json:{error:'Unknown account. A reading names one of the listed Higgsfield accounts by its ID'}}:null;
 h.root.accounts.items.set('producer.json',h.file(reading('producer','12')));await run(third,6);assert.equal(strict.count('POST relay_account_reading'),1);assert.ok(third.view().events.some(e=>e.kind==='reading_refused'&&/Unknown account/.test(e.detail.join(' '))));
 assert.deepEqual([...site.outside(),...strict.outside()],[]);f.audit();g.audit();h.audit();
 console.log('PASS: a reading file is carried once as the six fields of a reading, a replaced file once more, and a relay that forgot sends the identical request; '+bad.length+' malformed files and names that are not a reading file send nothing');
}

// 8b. Reopen on the owner's word. A session wrote one request: the steps his words in its own chat touch, and those words. The relay carries it once, under
// the one ID the request has. The Site sends each step back as relayed by the session, and the relay writes its answer beside the request and removes the request.
// A request that cannot be read as one, names another commercial, names the full cut, waited too long or is dated ahead is answered here and never sent.
const WORDS='Jordan is too big in these, pull the camera back';
const reopenFile=(f,steps,more={},{name,text,drop}={})=>{const id=more.request_id??uuid(),body={format:'tsdpl-request.v1',kind:'reopen',request_id:id,project_id:PROJECT,steps,his_words:WORDS,said_at:iso(clock-20000),created_at:iso(clock),session:'sampleA-commercial',...more};if(drop)delete body[drop];const file=name??'reopen-'+id+'.json';f.root.requests.items.set(file,f.file(text??JSON.stringify(body,null,2)+'\n'));return {id:/^reopen-(.{36})\.json$/.exec(file)?.[1]||id,body,name:file};};
const answerOf=(f,id)=>{const x=f.root.requests.items.get('reopen-'+id+'.answer.json');return x?JSON.parse(dec(x.bytes)):null;};
// An approved still that a session placed, as the commercial stands when he says in chat that it has to change. Forty seconds pass, so no take-back window is open.
const approvedStill=async(options={})=>{const site=makeSite(options),f=makeFolder(),relay=relayFor(f,site),sent=offer(f);await run(relay);const version=site.current('I-w:reference');site.ownerDecides(version);await run(relay,8);return {site,f,relay,sent,version};};
{
 // One clean request for two steps: the approved still is sent back, and the music step, which holds no file, is refused in the Site's own sentence.
 {const {site,f,relay,version}=await approvedStill(),decisions=clone(site.line.decisions),revision=site.line.revision,before=site.seen.length,asked=reopenFile(f,['I-w:reference','music']);
  await run(relay);
  assert.deepEqual(site.seen.slice(before).map(s=>s.name),['GET probe','GET receipt',REOPEN,'GET probe','GET gate',CARRIED],'One reopen is one receipt read, one request, and a newly verified gate reported as carried');
  const [body]=site.bodies(REOPEN),event=PROJECT+':r:o'+asked.id;assert.deepEqual(Object.keys(body),FIELDS.relay_reopen);assert.equal(event,relayEventId(PROJECT,'o'+asked.id));
  assert.deepEqual(body,{project_id:PROJECT,mode:'pilot',action:'relay_reopen',event_id:event,expected_revision:revision,request_id:asked.id,steps:['I-w:reference','music'],his_words:WORDS,said_at:asked.body.said_at});
  // On the Site: one request for changes on the exact version, over the step's own criteria, in his words, marked as relayed by the session. Nothing he decided moved.
  assert.deepEqual(site.line.decisions.slice(0,decisions.length),decisions);assert.equal(site.line.decisions.length,decisions.length+1);const made=site.line.decisions.at(-1);
  assert.deepEqual(made,{id:event+'.1',version_id:version.id,hash:version.hash,decision:'changes_requested',scopes:['realism','likeness','composition'],note:WORDS,actor:'session:'+PROJECT,created_at:made.created_at,watched_entire:false,heard_audio:false,input_versions:version.input_versions,relayed:{by:'session:'+PROJECT,said_at:asked.body.said_at,request_id:asked.id}});
  assert.equal(site.state('I-w:reference'),'changes_requested');assert.equal(site.line.notes.length,0);
  // The answer, written whole beside the request, which is then removed. It is written after the gate that shows the step sent back, so the session's check reads that gate.
  const answer=answerOf(f,asked.id);assert.deepEqual(Object.keys(answer),['format','request_id','answered_at','steps']);assert.ok(stamped(answer.answered_at));
  assert.deepEqual({...answer,answered_at:''},{format:'tsdpl-reopen-answer.v1',request_id:asked.id,answered_at:'',steps:[{step:'I-w:reference',outcome:'reopened',reason:'v1 is sent back in his words',saved:{project_id:PROJECT,version_id:version.id,at:made.created_at,scopes:made.scopes,note:WORDS,revision:revision+1}},{step:'music',outcome:'refused',reason:'This step holds no file, so there is nothing to send back'}]});
  assert.deepEqual(f.removed,[asked.name]);assert.deepEqual([...f.root.requests.items.keys()],['reopen-'+asked.id+'.answer.json']);
  const order=f.calls.map(call=>call[0]);assert.ok(order.lastIndexOf('writeGate')<order.lastIndexOf('writeAnswer')&&order.lastIndexOf('writeAnswer')<order.lastIndexOf('removeRequest'),'The answer was written before the gate that shows it, or the request was removed before its answer was written');
  const gate=readGateFile(f.gate()),step=gate.steps.find(x=>x.id==='I-w:reference');assert.deepEqual([step.state,step.approved_sha256,step.awaiting_decision],['changes_requested',null,false]);
  assert.deepEqual(step.decisions.at(-1),{decision:'changes_requested',scopes:['realism','likeness','composition'],note:WORDS,at:made.created_at,relayed:true});assert.ok(!f.root.gate.includes(asked.id)&&!f.root.gate.includes('session:'),'The gate file says who relayed the decision or under which request');
  // The retake is open by the ordinary rule and the clip below is locked by it.
  assert.equal(mayProduce(f.gate(),'I-w:reference',{quote:2.75,now:clock,project_id:PROJECT}).code,'pass');assert.equal(mayProduce(f.gate(),'I-w:clip',{quote:2.75,tier:'final',send:[{step:'I-w:reference',sha256:version.hash}],now:clock,project_id:PROJECT}).code,'locked');
  const shown=relay.view().events.find(e=>e.kind==='reopened');assert.deepEqual([shown.title,shown.step,shown.link],['Sent back on your word in chat','I-w:reference',null]);assert.match(shown.detail.join(' '),/Relayed by the session of this commercial\. Undo is on the review page/);
  // Carried once. Later turns send nothing for it, and the same request put back in the folder is answered from what the Site saved.
  await run(relay,6);assert.equal(site.count(REOPEN),1);reopenFile(f,['I-w:reference','music'],{request_id:asked.id,said_at:asked.body.said_at});await run(relay,2);
  assert.equal(site.count(REOPEN),1,'A request the Site had saved was sent a second time');assert.equal(site.line.decisions.length,decisions.length+1);assert.deepEqual(answerOf(f,asked.id).steps,answer.steps);assert.deepEqual(site.outside(),[]);f.audit();}
 // The reply is lost after the Site saved. The relay asks what was saved and answers from that: one request, one decision.
 {const {site,f,relay}=await approvedStill();let lost=0;site.after=(r,name)=>name===REOPEN&&!lost++?{status:0,json:null}:null;const asked=reopenFile(f,['I-w:reference']),before=site.seen.length;await run(relay);
  assert.deepEqual(site.seen.slice(before).map(s=>s.name).slice(0,4),['GET probe','GET receipt',REOPEN,'GET receipt']);assert.equal(site.count(REOPEN),1);assert.equal(site.line.decisions.filter(d=>d.relayed).length,1);
  const made=site.line.decisions.find(d=>d.relayed?.request_id===asked.id);assert.deepEqual(answerOf(f,asked.id).steps,[{step:'I-w:reference',outcome:'reopened',reason:'v1 is sent back in his words',saved:{project_id:PROJECT,version_id:made.version_id,at:made.created_at,scopes:['realism','likeness','composition'],note:WORDS,revision:site.bodies(REOPEN)[0].expected_revision+1}}]);await run(relay,6);assert.equal(site.count(REOPEN),1);assert.deepEqual(site.outside(),[]);f.audit();}
 // The reply is lost and the Site cannot yet say whether it was saved. Nothing is sent again and nothing is answered until it can.
 {const {site,f,relay}=await approvedStill();let posted=false,down=true;site.after=(r,name)=>{if(name===REOPEN){posted=true;return {status:0,json:null};}return null;};site.before=(r,name)=>posted&&down&&name==='GET receipt'?{status:503,json:null}:null;
  const asked=reopenFile(f,['I-w:reference']);await run(relay,4);assert.equal(answerOf(f,asked.id),null,'An answer was written while the Site could not say whether the request was saved');assert.equal(site.count(REOPEN),1);assert.ok(f.root.requests.items.has(asked.name));
  down=false;await run(relay,5);assert.equal(site.count(REOPEN),1);assert.deepEqual(answerOf(f,asked.id).steps.map(x=>x.outcome),['reopened']);assert.equal(site.line.decisions.filter(d=>d.relayed).length,1);f.audit();}
 // Shot S2a moved between the check and the write. The Site says so, the relay reads the revision again and sends the same request under the same ID.
 {const {site,f,relay}=await approvedStill();let moved=false;site.before=(r,name)=>{if(name===REOPEN&&!moved){moved=true;site.ownerPut('music');}return null;};const asked=reopenFile(f,['I-w:reference']);await run(relay);
  const bodies=site.bodies(REOPEN);assert.equal(bodies.length,2);assert.equal(bodies[0].event_id,bodies[1].event_id);assert.equal(bodies[1].expected_revision,bodies[0].expected_revision+1);assert.deepEqual({...bodies[0],expected_revision:0},{...bodies[1],expected_revision:0});
  assert.equal(site.line.decisions.filter(d=>d.relayed).length,1);assert.deepEqual(answerOf(f,asked.id).steps.map(x=>x.outcome),['reopened']);f.audit();}
 // A Site that does not know the action yet is an older release. The answer says so for every step, nothing is recorded and nothing is sent again.
 {const {site,f,relay}=await approvedStill({knowsReopen:false}),decisions=clone(site.line.decisions),asked=reopenFile(f,['I-w:reference','script']);await run(relay);
  assert.deepEqual(answerOf(f,asked.id).steps,[{step:'I-w:reference',outcome:'refused',reason:'The Site is on an older release'},{step:'script',outcome:'refused',reason:'The Site is on an older release'}]);assert.deepEqual(site.line.decisions,decisions);assert.deepEqual(f.removed,[asked.name]);
  await run(relay,6);assert.equal(site.count(REOPEN),1);assert.ok(relay.view().events.some(e=>e.kind==='reopen_refused'&&e.title==='A reopen request reopened nothing'&&/older release/.test(e.detail.join(' '))));assert.equal(site.state('I-w:reference'),'approved');f.audit();}
 // What the Site refuses whole is answered in the Site's own words: the ship switch turned off, and a commercial that has left review.
 {const {site,f,relay}=await approvedStill();site.mayReopen=false;const off=reopenFile(f,['I-w:reference']);await run(relay);assert.deepEqual(answerOf(f,off.id).steps,[{step:'I-w:reference',outcome:'refused',reason:'Reopening on the owner\'s word is switched off'}]);
  site.mayReopen=true;site.stage='intake';site.rolloutRevision++;const closed=reopenFile(f,['I-w:reference']);await run(relay,2);assert.deepEqual(answerOf(f,closed.id).steps.map(x=>[x.outcome,/evidence-intake stage/.test(x.reason)]),[['refused',true]]);
  assert.equal(site.line.decisions.filter(d=>d.relayed).length,0);assert.equal(site.count(REOPEN),2);f.audit();}
 // REFUSED HERE, NEVER SENT. Each of these gets a written answer that refuses every step it could name, and its request is removed.
 let refusedHere=0;
 {const {site,f,relay}=await approvedStill(),decisions=clone(site.line.decisions),one=['I-w:reference'],cases=[];
  const bent=(what,more,options,steps,reason,named=1)=>cases.push({what,reason,named,...reopenFile(f,steps||one,more,options)});
  for(const [what,more] of [['a decision rides along',{decision:'approved'}],['an action rides along',{action:'review'}],['criteria ride along',{scopes:['realism']}],['a version rides along',{version_id:uuid()}]])bent(what,more,{},one,/not part of a reopen request/);
  for(const key of ['format','kind','request_id','project_id','his_words','said_at','created_at','session'])bent('no '+key,{},{drop:key},one,/The request is missing /);bent('no steps key',{},{drop:'steps'},one,/The request is missing steps/,0);
  bent('another format',{format:'tsdpl-request.v2'},{},one,/Unsupported request/);bent('another kind',{kind:'approve'},{},one,/Unsupported request/);bent('another id inside',{},{name:'reopen-'+uuid()+'.json'},one,/not named for its own id/);
  bent('the full cut among the steps',{},{},['I-w:reference','final'],/^The full cut is never reopened this way\. He requests changes on it himself, on the page$/,2);bent('the full cut alone',{},{},['final'],/^The full cut is never reopened this way/);
  bent('no steps',{},{},[],/steps is not a list of 1 to 12 step ids/,0);bent('thirteen steps',{},{},Array.from({length:13},(_,i)=>'s'+i+':reference'),/steps is not a list of 1 to 12/,12);bent('a step twice',{},{},['I-w:reference','I-w:reference'],/each named once/);bent('a name that is no step',{},{},['../outbox'],/steps is not a list/,0);bent('steps that are no list',{steps:'all'},{},one,/steps is not a list/,0);
  for(const words of ['<b>bigger</b> please','see https://example.com/board','it is in /Users/someone/takes','four','line one\nline two','x'.repeat(501),' '+WORDS,null,42])bent('words: '+JSON.stringify(words).slice(0,30),{his_words:words},{},one,/^his_words: /);
  bent('a time he said it that is none',{said_at:'yesterday'},{},one,/said_at is not an ISO time/);bent('a time it was written that is none',{created_at:'now'},{},one,/created_at is not an ISO time/);
  bent('a label with markup',{session:'<i>sampleA</i>'},{},one,/session is not a plain label/);bent('a label that is too long',{session:'x'.repeat(61)},{},one,/session is not a plain label/);
  bent('another commercial',{project_id:'cove'},{},one,/^This request names another commercial\. This folder is bound to sample-a$/);
  bent('not JSON',{},{text:'{'},one,/not a JSON object/,0);bent('a list',{},{text:'[]'},one,/not a JSON object/,0);bent('larger than a request can be',{},{text:JSON.stringify({pad:'x'.repeat(5000)})},one,/larger than a request can be/,0);
  bent('waited more than ten minutes',{created_at:iso(clock-660000)},{},one,/^This request waited more than ten minutes for the relay, so it was not carried\. Run tsdpl reopen again if he still wants the change$/);bent('dated ahead of the clock',{created_at:iso(clock+120000)},{},one,/dated ahead of the clock on this Mac/);
  const sends=site.seen.length;await run(relay,2);refusedHere=cases.length;
  assert.equal(site.seen.slice(sends).filter(x=>x.name===REOPEN).length,0,'A request the relay refused was sent');assert.deepEqual(site.line.decisions,decisions);
  for(const c of cases){const answer=answerOf(f,c.id);assert.ok(answer,c.what+': no answer was written');assert.deepEqual([answer.format,answer.request_id],['tsdpl-reopen-answer.v1',c.id],c.what);assert.ok(f.removed.includes(c.name),c.what+': the request was left in the folder');
   assert.ok(answer.steps.every(x=>x.outcome==='refused'&&c.reason.test(x.reason)),c.what+': '+JSON.stringify(answer.steps).slice(0,300));assert.equal(answer.steps.length,c.named,c.what);}
  assert.equal(relay.view().events.filter(e=>e.kind==='reopen_refused'&&e.title==='A reopen request was refused here and nothing was sent').length,cases.length);
  // A sound request beside them is carried as ever.
  const good=reopenFile(f,one);await run(relay);assert.equal(site.count(REOPEN),1);assert.deepEqual(answerOf(f,good.id).steps.map(x=>x.outcome),['reopened']);assert.deepEqual(site.outside(),[]);f.audit();
  // The reader itself: a sound request reads as one, field by field, and nothing it carries beyond its nine fields survives.
  assert.deepEqual(readReopen(clone(good.body),good.name,PROJECT),{reopen:{name:good.name,id:good.id,steps:one,his_words:WORDS,said_at:good.body.said_at,created_at:Date.parse(good.body.created_at)}});}
 // An answer that cannot be written is kept and written on the next turn. The request stays until then and is not carried a second time. A window that
 // closed in between leaves it to the next window, which asks the Site what was saved.
 {const {site,f,relay}=await approvedStill(),asked=reopenFile(f,['I-w:reference']);f.deny=op=>op==='writeAnswer';const report=await run(relay);assert.equal(report.problem?.kind,'folder');assert.equal(answerOf(f,asked.id),null);assert.equal(site.count(REOPEN),1);assert.ok(f.root.requests.items.has(asked.name),'The request was removed before its answer was written');
  await run(relay,2);assert.equal(site.count(REOPEN),1,'A request was carried a second time while its answer waited');f.deny=null;await run(relay);assert.deepEqual(answerOf(f,asked.id).steps.map(x=>x.outcome),['reopened']);assert.deepEqual(f.removed,[asked.name]);
  const again=await approvedStill(),lost=reopenFile(again.f,['I-w:reference']);again.f.deny=op=>op==='writeAnswer';await run(again.relay);again.f.deny=null;await run(relayFor(again.f,again.site),2);
  assert.equal(again.site.count(REOPEN),1);assert.deepEqual(answerOf(again.f,lost.id).steps.map(x=>x.outcome),['reopened']);assert.equal(again.site.line.decisions.filter(d=>d.relayed).length,1);f.audit();again.f.audit();}
 // A successful receipt stays useful when the gate read or its file write fails. The saved revision prevents the tool mistaking the older gate for an Undo.
 for(const failure of ['read','write']){
  const {site,f,relay,version}=await approvedStill(),before=f.gate().line_revision,asked=reopenFile(f,['I-w:reference']);let posted=false;
  site.after=(r,name)=>{if(name===REOPEN)posted=true;return null;};site.before=(r,name)=>posted&&failure==='read'&&name==='GET gate'?{status:503,json:null}:null;
  f.deny=op=>failure==='write'&&op==='writeGate';await run(relay);
  const made=site.line.decisions.at(-1),saved=answerOf(f,asked.id)?.steps[0]?.saved;
  assert.deepEqual(saved,{project_id:PROJECT,version_id:version.id,at:made.created_at,scopes:made.scopes,note:WORDS,revision:before+1},failure+': saved identity was lost with the gate');
  assert.equal(f.gate().line_revision,before,failure+': fixture did not keep the old gate');assert.equal(site.count(REOPEN),1);
  tick(1000);reopenRule.undoReopen(site.line,made.id,'owner',iso(clock));site.line.revision++;site.before=null;f.deny=null;await run(relay,2);
  assert.ok(!f.gate().steps.find(s=>s.id==='I-w:reference').decisions.some(d=>d.relayed));assert.deepEqual(answerOf(f,asked.id).steps[0].saved,saved);f.audit();
 }
 // The first window never delivered the decision. He undoes it before another window recovers its receipt, so even the first readable gate omits it.
 {const {site,f,relay,version}=await approvedStill(),asked=reopenFile(f,['I-w:reference']);let posted=false;
  site.after=(r,name)=>{if(name===REOPEN){posted=true;return {status:0,json:null};}return null;};site.before=(r,name)=>posted&&['GET receipt','GET gate'].includes(name)?{status:503,json:null}:null;
  await run(relay);assert.equal(answerOf(f,asked.id),null);const made=site.line.decisions.at(-1),revision=site.line.revision;
  tick(1000);reopenRule.undoReopen(site.line,made.id,'owner',iso(clock));site.line.revision++;site.before=null;site.after=null;await run(relayFor(f,site),2);
  assert.deepEqual(answerOf(f,asked.id)?.steps[0].saved,{project_id:PROJECT,version_id:version.id,at:made.created_at,scopes:made.scopes,note:WORDS,revision});
  assert.equal(site.count(REOPEN),1);assert.ok(!f.gate().steps.find(s=>s.id==='I-w:reference').decisions.some(d=>d.relayed));f.audit();
 }
 // Saved identity is optional for older receipts. A malformed or foreign one is never copied into an answer as trusted identity.
 for(const change of [saved=>({...saved,revision:0}),saved=>({...saved,project_id:'cove'}),saved=>({...saved,extra:'x'}),saved=>({...saved,scopes:[]}),saved=>({...saved,note:'Other words that were never asked'})]){
  const {site,f,relay}=await approvedStill(),asked=reopenFile(f,['I-w:reference']);site.after=(r,name,reply)=>name===REOPEN?{...reply,json:{...reply.json,steps:reply.json.steps.map(item=>item.saved?{...item,saved:change(item.saved)}:item)}}:null;
  await run(relay);assert.equal(answerOf(f,asked.id)?.steps[0].outcome,'refused');assert.ok(!answerOf(f,asked.id).steps[0].saved);f.audit();
 }
 // An old Site receipt without saved identity remains readable without inventing an identity from its current gate.
 {const {site,f,relay}=await approvedStill(),asked=reopenFile(f,['I-w:reference']);site.after=(r,name,reply)=>name===REOPEN?{...reply,json:{...reply.json,steps:reply.json.steps.map(({step,outcome,reason})=>({step,outcome,reason}))}}:null;
  await run(relay);assert.deepEqual(answerOf(f,asked.id).steps,[{step:'I-w:reference',outcome:'reopened',reason:'v1 is sent back in his words'}]);f.audit();}
 // TEN MINUTES ON, A REQUEST THE SITE SAVED IS STILL ANSWERED FROM WHAT IT SAVED. The age of a request is judged only once the Site has said that it holds
 // nothing under the request's ID. First: the reply was lost and the Site could not say whether it had saved. Eleven minutes later it can.
 {const {site,f,relay}=await approvedStill();let posted=false,down=true;site.after=(r,name)=>{if(name===REOPEN){posted=true;return {status:0,json:null};}return null;};site.before=(r,name)=>posted&&down&&name==='GET receipt'?{status:503,json:null}:null;
  const asked=reopenFile(f,['I-w:reference']);await run(relay,2);assert.equal(answerOf(f,asked.id),null);assert.equal(site.state('I-w:reference'),'changes_requested');
  tick(660000);await run(relay,2);assert.equal(answerOf(f,asked.id),null,'A request the Site may have saved was answered while the Site could not say');assert.ok(f.root.requests.items.has(asked.name),'A request the Site may have saved was removed');
  down=false;await run(relay,4);
  const made=site.line.decisions.find(d=>d.relayed?.request_id===asked.id);assert.deepEqual(answerOf(f,asked.id)?.steps,[{step:'I-w:reference',outcome:'reopened',reason:'v1 is sent back in his words',saved:{project_id:PROJECT,version_id:made.version_id,at:made.created_at,scopes:['realism','likeness','composition'],note:WORDS,revision:site.bodies(REOPEN)[0].expected_revision+1}}],'A reopen the Site had saved lost its outcome or decision identity once its request was ten minutes old');
  assert.equal(site.count(REOPEN),1);assert.equal(site.line.decisions.filter(d=>d.relayed).length,1);assert.deepEqual(f.removed,[asked.name]);
  assert.ok(!relay.view().events.some(e=>e.title==='A reopen request was refused here and nothing was sent'),'The window says nothing was sent for a request the Site saved');assert.ok(relay.view().events.some(e=>e.kind==='reopened'));f.audit();}
 // Second: the Site saved and answered, the answer could not be written into the folder, and the window was closed. One opened eleven minutes later asks the Site first.
 {const {site,f,relay}=await approvedStill(),asked=reopenFile(f,['I-w:reference']);f.deny=op=>op==='writeAnswer';await run(relay);f.deny=null;assert.equal(answerOf(f,asked.id),null);assert.equal(site.count(REOPEN),1);
  tick(660000);const later=relayFor(f,site);await run(later,2);
  assert.deepEqual(answerOf(f,asked.id)?.steps.map(x=>x.outcome),['reopened'],'A window opened later answered a reopen the Site had saved as not carried');assert.equal(site.count(REOPEN),1);assert.equal(site.line.decisions.filter(d=>d.relayed).length,1);
  assert.ok(!later.view().events.some(e=>e.title==='A reopen request was refused here and nothing was sent'));f.audit();}
 // Third: a request nothing was ever sent for is still answered as too old, and one dated ahead as that, each after one receipt read that says the Site holds
 // nothing under its ID, and with no reopen sent. While the Site cannot say, neither is answered.
 {const {site,f,relay}=await approvedStill();let down=true;site.before=(r,name)=>down&&name==='GET receipt'?{status:503,json:null}:null;
  const old=reopenFile(f,['I-w:reference'],{created_at:iso(clock-660000)}),ahead=reopenFile(f,['I-w:reference'],{created_at:iso(clock+7200000)});
  await run(relay,2);assert.equal(answerOf(f,old.id),null,'A request was answered as too old before the Site said it had not saved it');assert.equal(answerOf(f,ahead.id),null);
  down=false;const receipts=site.count('GET receipt');await run(relay,4);
  assert.deepEqual(answerOf(f,old.id).steps.map(x=>[x.outcome,/^This request waited more than ten minutes for the relay, so it was not carried/.test(x.reason)]),[['refused',true]]);assert.deepEqual(answerOf(f,ahead.id).steps.map(x=>[x.outcome,/dated ahead of the clock on this Mac/.test(x.reason)]),[['refused',true]]);
  assert.equal(site.count(REOPEN),0);assert.equal(site.count('GET receipt'),receipts+2);assert.equal(site.state('I-w:reference'),'approved');
  assert.equal(relay.view().events.filter(e=>e.kind==='reopen_refused'&&e.title==='A reopen request was refused here and nothing was sent').length,2);f.audit();}
 // WHAT HE DID WHILE THE REQUEST WAITED STANDS. The request names steps and no version, and it can wait for the relay. He puts up a second still himself and
 // approves it before the relay carries the request: his words were about the first, so that step is refused and nothing of a session's is laid over his tap.
 {const {site,f,relay}=await approvedStill(),asked=reopenFile(f,['I-w:reference']);tick(60000);const second=site.ownerPut('I-w:reference',enc('his own second still'));tick(1000);site.ownerDecides(second);tick(4000);const decisions=clone(site.line.decisions);await run(relay,2);
  assert.deepEqual(answerOf(f,asked.id).steps,[{step:'I-w:reference',outcome:'refused',reason:'v2 arrived after he said this, so his words were about another file. Ask him again'}]);assert.deepEqual(site.line.decisions,decisions);assert.equal(site.state('I-w:reference'),'approved');assert.equal(site.count(REOPEN),1);
  assert.ok(relay.view().events.some(e=>e.kind==='reopen_refused'&&e.title==='A reopen request reopened nothing'&&/arrived after he said this/.test(e.detail.join(' '))));f.audit();}
 // The same for a file that waited on him when the request was written and that he approved himself before it was carried.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site),sent=offer(f);await run(relay,8);const waiting=site.current('I-w:reference');assert.equal(site.state('I-w:reference'),'review');
  const asked=reopenFile(f,['I-w:reference']);tick(30000);site.ownerDecides(waiting);tick(5000);const decisions=clone(site.line.decisions);await run(relay,2);assert.ok(sent.id);
  assert.deepEqual(answerOf(f,asked.id).steps,[{step:'I-w:reference',outcome:'refused',reason:'He decided on v1 himself after he said this, so his own decision stands. Ask him again'}]);assert.deepEqual(site.line.decisions,decisions);assert.equal(site.state('I-w:reference'),'approved');f.audit();}
 // One turn carries four requests and the next carries the rest, oldest first.
 {const {site,f,relay}=await approvedStill(),asked=[];for(let i=0;i<6;i++){asked.push(reopenFile(f,['I-w:reference']));tick(10);}await relay.cycle();assert.equal(site.count(REOPEN),RELAY.reopens_per_cycle);assert.equal(RELAY.reopens_per_cycle,4);
  assert.deepEqual(asked.map(a=>answerOf(f,a.id)?.steps[0].outcome||null),['reopened','already_open','already_open','already_open',null,null]);tick(5000);await run(relay);assert.equal(site.count(REOPEN),6);assert.equal(site.line.decisions.filter(d=>d.relayed).length,1);f.audit();}
 console.log('PASS: a reopen request is carried once under the one ID it has, built field by field from the request file, and answered in writing after the gate that shows it; a lost reply, a Site that cannot yet say, a moved revision and an answer that could not be written never send it twice; an older Site, the switch and a commercial out of review are answered in words; and '+refusedHere+' requests that are malformed, foreign, too old, dated ahead or name the full cut are refused here and never sent');
}

// 9. Property: over many random folders and a Site that loses, refuses and garbles replies, every request is one of the ten shapes.
// 9. Property: over many random folders and a Site that loses, refuses and garbles replies, every request is one of the eleven shapes.
// What the relay may say for a session is held to the contract here, by a reading that is not the relay's: every text a card or a question carries passes the
// rule a candidate's words pass, a card is named by the hash of its own canonical form, and each was lying in the folder exactly as it was sent.
const cleanWords=(v,max,min=1)=>typeof v==='string'&&v.length>=min&&v.length<=max&&v===v.trim()&&!unprintable(v)&&!unsafeText(v,max)&&!RULE_MARKUP.test(v);
const everyText=(v,test)=>typeof v==='string'?test(v):Array.isArray(v)?v.every(x=>everyText(x,test)):isPlain(v)?Object.values(v).every(x=>everyText(x,test)):true;
const contractAsk=a=>isPlain(a)&&same(Object.keys(a),ASK_KEYS)&&a.format==='tsdpl-ask.v1'&&/^[0-9a-f-]{36}$/.test(a.ask_id)&&a.project_id===PROJECT&&(a.step===null||/^(?:script|scene|voice|animatic|music|endcard|draft_cut|final|[A-Za-z0-9-]{1,100}:(?:reference|clip))$/.test(a.step))&&cleanWords(a.question,300)&&Array.isArray(a.choices)&&a.choices.length>=2&&a.choices.length<=3
 &&a.choices.every((c,i)=>isPlain(c)&&same(Object.keys(c),['key','label','note'])&&c.key==='abc'[i]&&cleanWords(c.label,80)&&cleanWords(c.note,120,0))&&(a.recommended===null||a.choices.some(c=>c.key===a.recommended))&&stampedLoose(a.created_at)&&cleanWords(a.session,120);
const stampedLoose=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
const contractCard=c=>isPlain(c)&&Object.keys(c).every(k=>CARD_KEYS.includes(k))&&everyText(c,v=>v.length<=4000&&!unsafeText(v,4000)&&!RULE_MARKUP.test(v)&&!unprintable(v.replace(/[\n\r\t]/g,' ')))&&everyText({...c,prompt:{...(isPlain(c.prompt)?c.prompt:{}),text:''}},v=>!unprintable(v))&&Buffer.byteLength(JSON.stringify(canonical(c)))<=16000;
{
 const POOL=['review','approved','configure','set_rollout','note','withdraw_approval','../..','/etc/passwd','<script>alert(1)</script>','javascript:alert(1)','evil'+String.fromCharCode(0x202e),'x'.repeat(5000),'',0,-1,1e21,1.5,null,true,false,[],{},{action:'review'},['review'],'__proto__','constructor','pilot','cove','%2e%2e%2f','I-w:clip','final','script','POST','/api/state?project=cove'];
 const KEYS=['action','method','url','path','headers','decision','scopes','event_id','mode','expected_revision','node_id','version_id','reply','via','tier','hash','request_id','asset_id','x'];
 let rounds=0,requests=0,placed=0,refused=0,cardsPlaced=0;
 for(let seed=1;seed<=260;seed++){
  const rand=seeded(seed),pick=list=>list[Math.floor(rand()*list.length)],chance=p=>rand()<p,site=makeSite(),f=makeFolder();
  const decisions=clone(site.line.decisions),notes=clone(site.line.notes),approved=model.nodes(site.line).filter(n=>site.state(n.id)==='approved').map(n=>n.id);
  const mutate=p=>{const out=clone(p),spots=[out,out.file,out.candidate];for(let i=1+Math.floor(rand()*3);i>0;i--){const at=pick(spots),keys=Object.keys(at),how=rand();if(how<.4&&keys.length)at[pick(keys)]=pick(POOL);else if(how<.8)at[pick(KEYS)]=pick(POOL);else if(keys.length)delete at[pick(keys)];}return out;};
  const sent=[];
  for(let i=Math.floor(rand()*5);i>0;i--){
   const [step,ext,bytes]=pick([['I-w:reference','.png',enc('still '+seed+' '+i)],['music','.mp3',enc('music '+seed+' '+i)],['endcard','.png',enc('card '+seed+' '+i)],['I-w:clip','.mp4',enc('clip '+seed+' '+i)],['final','.mp4',enc('cut '+seed+' '+i)],['script','.txt',enc('words '+seed+' '+i)]]);
   const options={step,ext,bytes,name:'take '+i+ext,id:uuidFrom(rand),created:iso(clock-Math.floor(rand()*100000))};
   if(chance(.55))options.patch=mutate;if(chance(.08))options.stored=chance(.5)?null:{kind:'other'};if(chance(.08))options.stored=f.file(enc('swapped'));if(chance(.06))options.packetFolder=pick(['..','notapacket','A'.repeat(12),'a/b']);if(chance(.05))options.stepFolder=pick(['..','tmp','../requests']);if(chance(.05))options.text=pick(['{','[]','null','"review"']);
   sent.push(offer(f,options));
  }
  for(let i=Math.floor(rand()*4);i>0;i--){
   const id=uuidFrom(rand),kind=pick(['fresh','withdraw']),target=sent.length?pick(sent):{step:'music',digest:'d'.repeat(64),id:uuidFrom(rand)};
   let body=kind==='fresh'?{format:'tsdpl-request.v1',id,at:iso(clock),kind:'fresh_gate',step:target.step}:{format:'tsdpl-request.v1',id,at:iso(clock),kind:'withdraw',project_id:PROJECT,step:target.step,sha256:target.digest,packet_id:target.id,version_id:null,reason:chance(.5)?'Wrong take':null};
   if(chance(.4))body[pick([...Object.keys(body),...KEYS])]=pick(POOL);
   f.root.requests.items.set(chance(.9)?kind+'-'+id+'.json':pick(['../GATE.json','review-'+id+'.json',kind+'-x.json']),chance(.9)?f.file(JSON.stringify(body)):f.file(pick(['{','[]','review'])));
  }
  if(chance(.5)){const made=sessionReading({account_id:pick(['main','mcp','producer']),credits:String(Math.floor(rand()*3000)),commercial:PROJECT},clock),file=JSON.parse(readingFileFormat(made.reading));if(chance(.4))file[pick([...Object.keys(file),...KEYS])]=pick(POOL);f.root.accounts.items.set(chance(.85)?file.account_id+'.json':pick(['../x.json','main.json','X.json']),f.file(JSON.stringify(file,null,2)+'\n'));}
  // Acknowledgements: for decisions the Site holds and for ids it has never heard of, as the tool writes them and bent out of shape.
  const acks=[];
  for(let i=Math.floor(rand()*4);i>0;i--){
   const id=chance(.6)?pick(site.line.decisions).id:chance(.5)?PROJECT+':'+uuidFrom(rand):uuidFrom(rand),body={format:'tsdpl-seen.v1',project_id:PROJECT,decision_id:id,step:pick(['script','scene','I-w:reference','music']),seen_at:iso(clock-Math.floor(rand()*60000))},whole=text(body);
   if(chance(.4))body[pick([...Object.keys(body),...KEYS])]=pick(POOL);
   const name=chance(.9)?ackName(id):pick(['../GATE.json','review.json',id+'.json','.json']),entry=chance(.92)?f.file(JSON.stringify(body)):chance(.5)?f.file(pick(['{','[]','review'])):{kind:'other'};
   f.root.seen.items.set(name,entry);
   // Sound by the contract, judged here: the file the tool would write, unbent but for its step, under the name the tool gives it.
   acks.push({id,sound:name===ackName(id)&&entry.kind==='file'&&text({...body,step:JSON.parse(whole).step})===whole&&dec(entry.bytes)===JSON.stringify(body)});
  }
  // Shot cards, as the tool writes them and bent out of shape, sometimes in one folder with a file's packet. In most rounds the owner has turned the card rule on.
  if(chance(.75))site.ownerTurnsCardsOn();
  for(let i=Math.floor(rand()*3);i>0;i--){
   const options={id:uuidFrom(rand),body:cardBody({does:'Sample A looks up at the door, round '+seed+' take '+i,...(chance(.2)?{prompt:{model:'GPT Image 2.5',text:'One line only'}}:{})}),created:iso(clock-Math.floor(rand()*100000))};
   if(chance(.45))options.patch=p=>{const out=clone(p),spots=[out,out.card,out.card.camera,out.card.prompt,out.card.lessons];for(let n=1+Math.floor(rand()*2);n>0;n--){const at=pick(spots),keys=Object.keys(at),how=rand();if(how<.45&&keys.length)at[pick(keys)]=pick(POOL);else if(how<.8)at[pick(KEYS)]=pick(POOL);else if(keys.length)delete at[pick(keys)];}return out;};
   if(chance(.06))options.packetFolder=pick(['..','notapacket','A'.repeat(12),'a/b']);if(chance(.05))options.stepFolder=pick(['..','tmp','music','I-w_clip']);if(chance(.05))options.text=pick(['{','[]','null','"review"']);if(chance(.05))options.sha256=hex(rand,64);
   if(chance(.07))options.also={'CANDIDATE.json':f.file(JSON.stringify({format:'tsdpl-candidate.v1',packet_id:uuidFrom(rand),action:'review'}))};if(chance(.04))options.entry={kind:'other'};
   card(f,options);
  }
  // Questions, as the tool writes them and bent out of shape.
  for(let i=Math.floor(rand()*3);i>0;i--){
   const id=uuidFrom(rand),body={format:'tsdpl-ask.v1',ask_id:id,project_id:PROJECT,step:pick(['I-w:reference','music',null,'script']),question:'Keep the bar sign in frame, round '+seed+' question '+i+'?',choices:[{key:'a',label:'Keep it',note:''},{key:'b',label:'Frame it out',note:'one more still'}],recommended:pick(['a','b',null]),created_at:iso(clock-Math.floor(rand()*60000)),session:'sampleA-commercial'};
   if(chance(.4))body[pick([...Object.keys(body),...KEYS])]=pick(POOL);if(chance(.15))body.choices=pick([[],[body.choices[0]],[...body.choices,{key:'c',label:'<b>Ask the client</b>',note:''}],[{...body.choices[0],action:'review'},body.choices[1]],'a']);
   f.root.asks.items.set(chance(.9)?id+'.json':pick(['../GATE.json','review.json',uuidFrom(rand)+'.json','x.json']),chance(.92)?f.file(JSON.stringify(body)):chance(.5)?f.file(pick(['{','[]','review'])):{kind:'other'});
  }
  // The spend guard's state file: in half the rounds there is one, as the hook writes it or bent.
  const guarded=chance(.5);if(guarded){const state=guardFile({mode:pick(['enforce','watch']),last_run_at:iso(clock-pick([1000,200000,400000,-200000]))});if(chance(.3))state[pick([...Object.keys(state),...KEYS])]=pick(POOL);guard(f,state,chance(.1)?pick(['{','[]','"on"']):null);}
  // The Site misbehaves at random: replies are lost after a save, answers are refusals or nonsense, and the owner's own saves land in between.
  const faults=chance(.7);
  site.before=()=>{if(!faults)return null;if(chance(.03))site.ownerPut(pick(['music','endcard']),enc('owner '+rand()));return chance(.06)?pick([{status:0,json:null},{status:500,json:{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}},{status:409,json:{error:CONFLICT,code:'revision_conflict'}},{status:409,json:{error:'This version was already withdrawn.'}},{status:429,json:null},{status:200,json:null},{status:200,json:{}},{status:200,json:{action:'review',version_id:'../x',asset_id:{},revision:'9',status:'committed',result:{version_id:'<script>'}}},{status:404,json:{error:'Saved request not found'}},{status:422,json:{error:'<script>alert(1)</script>'}}]):null;};
  site.after=()=>faults&&chance(.06)?pick([{status:0,json:null},{status:502,json:null},{status:200,json:null}]):null;
  let relay=relayFor(f,site);
  for(let turn=4+Math.floor(rand()*10);turn>0;turn--){
   if(chance(.1))relay=relayFor(f,site);if(chance(.1)){const still=site.current('I-w:reference');if(still&&site.state('I-w:reference')==='review')site.ownerDecides(still,chance(.7)?'approved':'changes_requested');}
   const report=await relay.cycle();placed+=report.placed;refused+=report.refused;cardsPlaced+=report.cards;tick(pick([1000,5000,5000,15000,40000,400000]));
   if(f.root.gate!==null){const file=f.gate(),read=readGateFile(file);assert.equal(file.project_id,PROJECT,'seed '+seed);if(read)assert.ok(Date.parse(read.read_at)<=Date.parse(read.checked_at));}
  }
  // No request outside the list, whatever the folder held and however the Site answered.
  assert.deepEqual(site.outside(),[],'seed '+seed);for(const s of site.seen)assert.ok(SHAPES.includes(s.name)&&permitted(s.request,PROJECT),'seed '+seed+': '+s.name);
  // A card that left was lying in the folder as it was sent: in the reference folder of its shot, in a folder named by its own hash, under the id the contract
  // gives it, and every word of it passes the rule. No card was ever decided: only the owner's page can do that, and the relay has no request for it.
  for(const b of site.bodies('POST relay_card')){
   const lay=f.read(b.shot_id+'_reference',b.sha256.slice(0,12),'CARD.json');assert.ok(lay&&text(lay.card)===text(b.card)&&lay.sha256===b.sha256&&lay.shot_id===b.shot_id&&lay.project_id===PROJECT,'seed '+seed+': a card was sent that did not lie in the folder');
   assert.equal(cardDigest(b.card),b.sha256,'seed '+seed);assert.ok(contractCard(b.card),'seed '+seed+': a card was sent that the contract does not take');assert.equal(b.event_id,cardId({id:lay.packet_id,shot:b.shot_id,digest:b.sha256}),'seed '+seed);assert.equal(f.packet(b.shot_id+'_reference',b.sha256.slice(0,12)).items.has('CANDIDATE.json'),false,'seed '+seed+': a folder with both kinds of packet was read');
  }
  for(const entry of Object.values(site.line.cards||{}))assert.deepEqual(entry.decisions,[],'seed '+seed+': a card was decided');
  // A question that left was lying in the folder under its own id, and passes the contract. None was answered: only the owner's own tap does that.
  for(const b of site.bodies('POST relay_ask')){const lay=f.root.asks.items.get(b.ask.ask_id+'.json');assert.ok(lay?.kind==='file'&&text(JSON.parse(dec(lay.bytes)))===text(b.ask),'seed '+seed+': a question was sent that did not lie in the folder');assert.ok(contractAsk(b.ask),'seed '+seed+': a question was sent that the contract does not take');assert.match(b.event_id,/^sample-a:r:q[a-f0-9]{32}$/);}
  for(const kept of site.asks.values())assert.deepEqual([kept.answered_at,kept.dismissed_at],[null,null],'seed '+seed);
  // The word about the spend guard is one of the four, and with no state file in the folder it is always the one that says so.
  for(const word of site.guards)assert.ok(GUARD_VALUES.includes(word),'seed '+seed);if(!guarded)assert.deepEqual([...new Set(site.guards)].filter(word=>word!=='none'),[],'seed '+seed);
  // The relay decided nothing. The only decisions are the ones the owner made in this test, and no relay request wrote a note.
  assert.deepEqual(site.line.decisions.filter(d=>decisions.some(x=>x.id===d.id)),decisions,'seed '+seed);assert.ok(site.line.decisions.every(d=>d.actor==='owner'&&!site.seen.some(s=>s.name!==SEEN&&typeof s.request.body==='string'&&s.request.body.includes(d.id))),'seed '+seed+': a request other than a seen report names a decision');assert.deepEqual(site.line.notes,notes);
  // Delivery says only what is so: a decision is reported as seen only when a sound acknowledgement for it lay in the folder, and a revision as carried only when a gate with that revision and that read time was written there.
  const sound=new Set(acks.filter(a=>a.sound).map(a=>a.id)),gatesHeld=new Set(f.gates.map(g=>{const file=JSON.parse(g.text);return file.line_revision+' '+file.read_at;}));
  for(const b of site.bodies(SEEN)){assert.ok(b.decision_ids.length>=1&&b.decision_ids.length<=50,'seed '+seed);for(const id of b.decision_ids)assert.ok(sound.has(id),'seed '+seed+': an acknowledgement was carried for '+id);}
  for(const b of site.bodies(CARRIED))assert.ok(gatesHeld.has(b.line_revision+' '+b.read_at),'seed '+seed+': revision '+b.line_revision+' was reported and no gate in the folder held it');
  for(const id of approved)assert.equal(site.state(id),'approved','seed '+seed+': '+id);
  // Every version the relay placed is a candidate with its record, one per packet id, and only text that passed the strict reading reached the Site.
  const made=site.line.versions.filter(v=>v.created_by==='owner'&&site.line.candidates[v.id]?.via==='relay');assert.equal(new Set([...site.events.keys()]).size,site.events.size);assert.ok(made.length<=sent.length,'seed '+seed);
  for(const name of site.names)assert.doesNotMatch(name,/[<>\\/]|\.\./,'seed '+seed);
  // Every write into the folder is the gate file, or a receipt or refusal in a plainly named packet folder; only request files are removed.
  // A receipt for a card is written only into a folder that holds a card, and names a card the Site holds.
  f.audit();for(const w of f.writes){assert.ok(['RECEIPT.json','REFUSAL.json'].includes(w.name));const body=JSON.parse(w.text),carded=f.packet(w.step,w.packet).items.has('CARD.json');assert.ok(body.format===(w.name==='REFUSAL.json'?'tsdpl-refusal.v1':carded?'tsdpl-card-receipt.v1':'tsdpl-receipt.v1'),'seed '+seed);assert.doesNotMatch(w.text,/<script>|javascript:|\/etc\/passwd/,'seed '+seed);
   if(body.format==='tsdpl-card-receipt.v1'){assert.deepEqual(Object.keys(body),['format','packet_id','sha256','card_id','number','placed_at','link'],'seed '+seed);assert.ok(site.cardBodies.has(body.card_id),'seed '+seed+': a receipt names a card the Site does not hold');}}
  assert.equal(f.calls.some(([op])=>op==='writeAsk'||op==='writeGuard'),false);
  for(const name of f.removed)assert.match(name,/^withdraw-[0-9a-f-]{36}\.json$/,'seed '+seed);
  rounds++;requests+=site.seen.length;
 }
 assert.ok(placed>40&&refused>150&&cardsPlaced>20&&everSeen.has('POST relay_ask'),'The rounds did real work: '+placed+' placed, '+cardsPlaced+' cards placed, '+refused+' refused');
 assert.deepEqual([...everSeen].sort(),[...SHAPES].sort(),'The set of request shapes the relay emitted is exactly the allow-list');
 console.log('PASS: across '+rounds+' random folders and '+requests+' requests, with '+placed+' packets placed, '+cardsPlaced+' shot cards placed and '+refused+' refused, the set of request shapes the relay emitted is exactly the eleven on the list, no decision or note was written, no card was decided and no question answered, every card and question that left lay in the folder as it was sent and passes the contract, nothing was reported as carried or seen that the folder did not hold, and nothing was written outside a packet folder');
}

// 9b. Property: reopen requests, sound and bent, in random folders, with a Site that loses, refuses and garbles replies. Whatever the folder held and however
// the Site answered: nothing leaves outside the list, a reopen is sent only for a request that was sound by the contract and exactly as that file gave it, the
// only decisions the Site gains are requests for changes relayed for such a request at a step it named, none of them on a file that arrived after he spoke or
// over a decision he made after he spoke, nothing is approved, and every answer is well formed. He is quoted as having spoken within the last minute, so about
// half of the requests quote words from before his approval of the still.
{
 const POOL=['review','approved','configure','withdraw_approval','../..','/etc/passwd','<script>alert(1)</script>','javascript:alert(1)','evil'+String.fromCharCode(0x202e),'x'.repeat(5000),'',0,-1,1.5,null,true,[],{},{action:'review'},['final'],'__proto__','pilot','cove','I-w:clip','final','script'],KEYS=['action','method','decision','scopes','event_id','mode','expected_revision','version_id','reply','approved','x'];
 const SAID=['Jordan is too big in these, pull the camera back','The logo is cut off on the left','Make it warmer, like the first take','Too dark - he said so twice','Sample A sign has to be readable'],NINE=['format','kind','request_id','project_id','steps','his_words','said_at','created_at','session'];
 // Sound by the contract, judged here. His words and the session's label are held to the application's own rule for a line of plain words, which is the rule the contract names.
 const soundBy=(body,id,at)=>!!body&&typeof body==='object'&&!Array.isArray(body)&&same(Object.keys(body),NINE)&&body.format==='tsdpl-request.v1'&&body.kind==='reopen'&&body.request_id===id&&body.project_id===PROJECT&&Array.isArray(body.steps)&&body.steps.length>=1&&body.steps.length<=12&&body.steps.every(x=>typeof x==='string'&&STEP_NAME.test(x))&&new Set(body.steps).size===body.steps.length&&reopenRule.wordsProblem(body.his_words)===null&&[body.said_at,body.created_at].every(t=>typeof t==='string'&&/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(t)&&Number.isFinite(Date.parse(t)))&&wordsFault(body.session,60)===null&&Date.parse(body.created_at)<=at;
 let rounds=0,sent=0,relayed=0,answers=0,refusedHere=0;
 for(let seed=1;seed<=160;seed++){
  const rand=seeded(90000+seed),pick=list=>list[Math.floor(rand()*list.length)],chance=p=>rand()<p,site=makeSite(),f=makeFolder();let relay=relayFor(f,site);
  if(chance(.85)){offer(f,{bytes:enc('still '+seed)});await run(relay);const v=site.current('I-w:reference');if(v&&chance(.7))site.ownerDecides(v);await run(relay,7);}
  const owners=clone(site.line.decisions),notes=clone(site.line.notes),sound=new Map(),inFolder=new Set(),settled=model.nodes(site.line).filter(n=>site.state(n.id)==='approved').map(n=>n.id);
  for(let i=1+Math.floor(rand()*4);i>0;i--){
   const id=uuidFrom(rand),steps=[...new Set(Array.from({length:1+Math.floor(rand()*3)},()=>pick(['I-w:reference','I-w:clip','music','endcard','script','animatic','nine:reference'])))],body={format:'tsdpl-request.v1',kind:'reopen',request_id:id,project_id:PROJECT,steps,his_words:pick(SAID),said_at:iso(clock-Math.floor(rand()*60000)),created_at:iso(clock-Math.floor(rand()*30000)),session:'sampleA-commercial'};
   if(chance(.45)){const how=rand();if(how<.5)body[pick([...NINE,...KEYS])]=pick(POOL);else if(how<.8)delete body[pick(NINE)];else body.steps=[...body.steps,pick(['final','../x',7])];}
   const name=chance(.92)?'reopen-'+id+'.json':pick(['reopen-x.json','../GATE.json','approve-'+id+'.json']),whole=chance(.94),entry=whole?f.file(JSON.stringify(body)):f.file(pick(['{','[]','review']));
   f.root.requests.items.set(name,entry);if(name==='reopen-'+id+'.json'){inFolder.add(id);if(whole&&soundBy(body,id,clock))sound.set(id,body);}
  }
  const faults=chance(.7);
  site.before=()=>faults&&chance(.06)?pick([{status:0,json:null},{status:500,json:{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}},{status:409,json:{error:CONFLICT,code:'revision_conflict'}},{status:409,json:{error:'That request ID was already used for a different action'}},{status:429,json:null},{status:200,json:null},{status:200,json:{}},{status:200,json:{status:'committed',result:{request_id:'x',steps:[{step:'final',outcome:'approved',reason:'<script>'}]}}},{status:404,json:{error:'Saved request not found'}},{status:422,json:{error:'Sessions have reopened steps of this commercial 8 times in the last hour'}}]):null;
  site.after=()=>faults&&chance(.06)?pick([{status:0,json:null},{status:502,json:null},{status:200,json:null}]):null;
  for(let turn=4+Math.floor(rand()*8);turn>0;turn--){if(chance(.1))relay=relayFor(f,site);await relay.cycle();tick(pick([1000,5000,5000,15000,40000]));}
  // Nothing outside the list, and a reopen only ever as a sound request file gave it.
  assert.deepEqual(site.outside(),[],'seed '+seed);for(const x of site.seen)assert.ok(SHAPES.includes(x.name)&&permitted(x.request,PROJECT),'seed '+seed+': '+x.name);
  for(const b of site.bodies(REOPEN)){const asked=sound.get(b.request_id);assert.ok(asked,'seed '+seed+': a reopen was sent for a request that was not sound');assert.deepEqual([b.steps,b.his_words,b.said_at,b.event_id],[asked.steps,asked.his_words,asked.said_at,PROJECT+':r:o'+asked.request_id],'seed '+seed);sent++;}
  // What he decided is as it was. Every other decision is a request for changes relayed for a sound request, in its words, at a step it named, once.
  assert.deepEqual(site.line.decisions.slice(0,owners.length),owners,'seed '+seed);assert.deepEqual(site.line.notes,notes,'seed '+seed);const once=new Set();
  for(const d of site.line.decisions.slice(owners.length)){const asked=sound.get(d.relayed?.request_id),at=site.line.versions.find(v=>v.id===d.version_id)?.node_id;
   assert.ok(asked&&d.decision==='changes_requested'&&d.actor==='session:'+PROJECT&&d.relayed.by==='session:'+PROJECT&&d.note===asked.his_words&&asked.steps.includes(at)&&at!=='final'&&d.id.startsWith(PROJECT+':r:o'+asked.request_id+'.'),'seed '+seed+': '+JSON.stringify(d).slice(0,300));
   assert.ok(!once.has(asked.request_id+' '+at),'seed '+seed+': one request sent a step back twice');once.add(asked.request_id+' '+at);relayed++;
   // His words never land on a file that arrived after he said them, or over a decision of his own that he made after he said them.
   const on=site.line.versions.find(v=>v.id===d.version_id),when=Date.parse(d.relayed.said_at);assert.ok(Date.parse(on.created_at)<=when,'seed '+seed+': a file that arrived after he spoke was sent back');
   assert.ok(owners.every(own=>own.version_id!==d.version_id||Date.parse(own.created_at)<=when),'seed '+seed+': a reopen was laid over a decision he made after he spoke');}
  // His approval of a step that no sound request named still stands, every criterion of it, though the step may wait on one above it that was sent back.
  // With no step sent back at all, every such step still reads approved. And nothing that was not approved has become approved.
  const named=new Set([...sound.values()].flatMap(b=>b.steps)),quiet=site.line.decisions.length===owners.length;
  for(const id of settled)if(!named.has(id)){const now=model.statusFor(site.line,id,site.have),node=model.nodes(site.line).find(n=>n.id===id);assert.deepEqual(now.approved_scopes,node.scopes,'seed '+seed+': '+id);if(quiet)assert.equal(now.state,'approved','seed '+seed+': '+id);else assert.ok(now.state==='approved'||(now.state==='blocked'&&now.reasons.every(r=>r.startsWith('Approve '))),'seed '+seed+': '+id+' reads '+now.state);}
  for(const n of model.nodes(site.line))if(!settled.includes(n.id))assert.notEqual(site.state(n.id),'approved','seed '+seed+': '+n.id+' became approved');
  // Every answer is named for a request that lay in the folder and is well formed, and it claims a step was sent back only when the Site holds that decision.
  for(const a of f.answers){const id=/^reopen-(.{36})\.answer\.json$/.exec(a.name)?.[1],body=JSON.parse(a.text);assert.ok(id&&inFolder.has(id),'seed '+seed+': an answer for a request that was not in the folder');
   assert.deepEqual(Object.keys(body),['format','request_id','answered_at','steps']);assert.deepEqual([body.format,body.request_id,stamped(body.answered_at)],['tsdpl-reopen-answer.v1',id,true],'seed '+seed);assert.ok(Array.isArray(body.steps)&&body.steps.length<=12,'seed '+seed);
   for(const x of body.steps){assert.deepEqual(Object.keys(x),x.saved?['step','outcome','reason','saved']:['step','outcome','reason']);if(x.saved)assert.ok(reopenRule.readReopenSaved(x.saved,PROJECT),'seed '+seed+': invalid saved reopen identity');assert.ok(typeof x.step==='string'&&/^(?:final|[A-Za-z0-9-]{1,100}(?::(?:reference|clip))?)$/.test(x.step)&&['reopened','already_open','refused'].includes(x.outcome)&&typeof x.reason==='string'&&x.reason.length<=600,'seed '+seed+': '+JSON.stringify(x).slice(0,200));
    if(x.outcome==='reopened')assert.ok(site.line.decisions.some(d=>d.relayed?.request_id===id&&site.line.versions.find(v=>v.id===d.version_id)?.node_id===x.step),'seed '+seed+': an answer says a step was sent back and the Site holds no such decision');
    if(x.outcome!=='refused')assert.ok(sound.has(id),'seed '+seed+': an answer other than a refusal for a request that was not sound');}
   answers++;if(!sound.has(id))refusedHere++;}
  // Only reopen requests are removed here, and each only once its answer was written.
  for(const name of f.removed){assert.match(name,/^reopen-[0-9a-f-]{36}\.json$/,'seed '+seed);assert.ok(f.answers.some(a=>a.name===name.replace(/\.json$/,'.answer.json')),'seed '+seed+': a request was removed with no answer written');}
  f.audit();rounds++;
 }
 assert.ok(sent>60&&relayed>25&&answers>150&&refusedHere>60,'The rounds did real work: '+sent+' sent, '+relayed+' relayed, '+answers+' answers, '+refusedHere+' refused here');
 console.log('PASS: across '+rounds+' random folders with reopen requests, '+sent+' reopens were sent, each as a sound request file gave it; the Site gained '+relayed+' relayed requests for changes and nothing else, with no approval; '+answers+' answers were written, '+refusedHere+' of them refusals the relay made itself, each well formed and none claiming what the Site does not hold');
}

// 10. The closed list itself, and the source.
{
 // Sixteen shapes: the twelve of release 20, the two Batch Voice writes (since 2026-10-11), the one read of the stored sources (13 October) and the
 // shot-list change on his word.
 // Release B adds two: a paid file recorded without being placed, and his own approval of a file restored on his words. request 22 adds the bind of
 // a final offered with its assembly.
 assert.deepEqual(Object.keys(ALLOWED).sort(),['bytes','gate','probe','receipt','register','registrations','relay_account_reading','relay_act','relay_ask','relay_bind','relay_card','relay_carried','relay_plan','relay_reopen','relay_restore','relay_seen','relay_supersede','relay_voice_authorization','relay_voice_batch','sources','withdraw_candidate']);assert.ok(Object.isFrozen(ALLOWED));
 assert.deepEqual(Object.values(ALLOWED).map(s=>s.action).filter(Boolean).sort(),['register','relay_account_reading','relay_act','relay_ask','relay_bind','relay_card','relay_carried','relay_plan','relay_reopen','relay_restore','relay_seen','relay_supersede','relay_voice_authorization','relay_voice_batch','withdraw_candidate']);
 assert.deepEqual([...GUARD_WORDS],GUARD_VALUES);assert.deepEqual([CARD_FORMAT,CARD_RECEIPT,ASK_FORMAT,GUARD_FORMAT],['tsdpl-card.v1','tsdpl-card-receipt.v1','tsdpl-ask.v1','tsdpl-guard.v1']);
 for(const action of Object.keys(FIELDS))assert.deepEqual([...ALLOWED[action].body].sort(),[...FIELDS[action]].sort());assert.deepEqual(ALLOWED.withdraw_candidate.optional,['reason']);
 const api='/api/production-line?project_id='+PROJECT,json={'Content-Type':'application/json'},write=(kind,body,more={})=>({kind,method:'POST',path:api,headers:json,body:JSON.stringify(body),...more});
 const base={project_id:PROJECT,mode:'pilot',event_id:PROJECT+':r:'+uuid()},reading={...base,action:'relay_account_reading',reading:{}},withdraw={...base,action:'withdraw_candidate',expected_revision:41,version_id:'v',sha256:'a'.repeat(64)};
 // The two delivery reports carry no revision to save against and nothing of a decision but its id. Neither has an optional field.
 const carried={...base,action:'relay_carried',line_revision:57,read_at:iso(T0)},seenReport={...base,action:'relay_seen',decision_ids:[uuid(),PROJECT+':'+uuid()],seen_at:iso(T0)};
 assert.ok(permitted(write('relay_carried',carried),PROJECT));assert.ok(permitted(write('relay_carried',{...carried,line_revision:0}),PROJECT));assert.ok(permitted(write('relay_seen',seenReport),PROJECT));assert.ok(permitted(write('relay_seen',{...seenReport,decision_ids:Array.from({length:50},()=>uuid())}),PROJECT));
 assert.deepEqual([ALLOWED.relay_carried.optional,ALLOWED.relay_seen.optional],[[],[]]);
 // A reopen: the one ID its request has, a revision to save against, steps, his words and a time, with no optional field and nothing of a decision.
 const less=(body,key)=>{const rest={...body};delete rest[key];return rest;},rq=uuid(),reopen={project_id:PROJECT,mode:'pilot',action:'relay_reopen',event_id:PROJECT+':r:o'+rq,expected_revision:41,request_id:rq,steps:['I-w:reference','I-w:clip'],his_words:WORDS,said_at:iso(T0)};
 assert.ok(permitted(write('relay_reopen',reopen),PROJECT));assert.ok(permitted(write('relay_reopen',{...reopen,steps:Array.from({length:12},(_,i)=>'s'+i+':clip'),expected_revision:0}),PROJECT));assert.deepEqual(ALLOWED.relay_reopen.optional,[]);assert.equal(signature(write('relay_reopen',reopen)),REOPEN);
 assert.deepEqual([ALLOWED.relay_carried.optional,ALLOWED.relay_seen.optional,ALLOWED.relay_card.optional,ALLOWED.relay_ask.optional],[[],[],[],[]]);
 assert.ok(permitted(write('relay_account_reading',reading),PROJECT));assert.ok(permitted(write('withdraw_candidate',withdraw),PROJECT));assert.ok(permitted(write('withdraw_candidate',{...withdraw,reason:'x'}),PROJECT));
 // The check carries one of the four words about the spend guard, always. A check with none, as a relay window of release 19 sent it, is no longer one this relay sends.
 const check=more=>({kind:'probe',method:'GET',path:api+'&probe=1&relay=1'+more,headers:{},body:null});for(const word of GUARD_VALUES)assert.ok(permitted(check('&guard='+word),PROJECT),word);
 // A card: a shot, a hash, the card, the short reply form and one revision to save against. A question: the question, and nothing to save against.
 const cardWrite={...base,action:'relay_card',expected_revision:41,shot_id:'I-w',sha256:'c'.repeat(64),card:cardBody(),reply:'receipt'},askWrite={...base,action:'relay_ask',ask:{format:'tsdpl-ask.v1',ask_id:uuid(),project_id:PROJECT,step:null,question:'Keep the sign?',choices:[{key:'a',label:'Keep',note:''},{key:'b',label:'Lose',note:''}],recommended:null,created_at:iso(T0),session:'s'}};
 assert.ok(permitted(write('relay_card',cardWrite),PROJECT));assert.ok(permitted(write('relay_card',{...cardWrite,expected_revision:0}),PROJECT));assert.ok(permitted(write('relay_ask',askWrite),PROJECT));
 const forged=[
  ...['review','note','resolve_note','reopen_note','configure','skip_step','withdraw_skip','set_rollout','set_hold','set_allocation','private_release','record_account_reading','withdraw_approval','record_assembly','bind_final','cancel_request','reserve','generate','record_source','simulate_dispatch','set_rules','decide_card','add_lesson','revise_lesson','retire_lesson','answer_ask','dismiss_ask','place_existing','lift_hold','end_allocation'].flatMap(action=>[write('register',{...withdraw,action}),write('withdraw_candidate',{...withdraw,action}),write(action,{...withdraw,action}),write('relay_carried',{...carried,action}),write('relay_seen',{...seenReport,action}),write('relay_card',{...cardWrite,action}),write('relay_ask',{...askWrite,action}),write(action,{...cardWrite,action}),write(action,{...askWrite,action})]),
  // A card that carries a word of his, a number of stills he is said to allow, a wrong reply form, no revision, or a shot or a hash that is none.
  write('relay_card',{...cardWrite,decision:'approved'}),write('relay_card',{...cardWrite,card_id:'x'}),write('relay_card',{...cardWrite,stills:2}),write('relay_card',{...cardWrite,lines:[{text:'x'}]}),write('relay_card',{...cardWrite,reply:'full'}),write('relay_card',{...cardWrite,reply:undefined}),write('relay_card',{...cardWrite,expected_revision:undefined}),write('relay_card',{...cardWrite,expected_revision:'41'}),write('relay_card',{...cardWrite,expected_revision:-1}),
  write('relay_card',{...cardWrite,shot_id:'I-w:reference'}),write('relay_card',{...cardWrite,shot_id:'../x'}),write('relay_card',{...cardWrite,shot_id:7}),write('relay_card',{...cardWrite,sha256:'c'.repeat(63)}),write('relay_card',{...cardWrite,sha256:'C'.repeat(64)}),write('relay_card',{...cardWrite,card:'approved'}),write('relay_card',{...cardWrite,card:[cardBody()]}),write('relay_card',{...cardWrite,card:null}),
  write('relay_card',{...cardWrite,project_id:'cove'}),write('relay_card',{...cardWrite,mode:'validation'}),write('relay_card',{...cardWrite,event_id:'cove:r:c'+'0'.repeat(32)}),write('relay_card',cardWrite,{path:api+'&validation=1'}),write('relay_card',cardWrite,{headers:{...json,Origin:'x'}}),write('relay_card',askWrite),write('register',cardWrite),
  // A question that carries an answer, a revision to save against, another commercial's id or no id of its own.
  write('relay_ask',{...askWrite,choice:'a'}),write('relay_ask',{...askWrite,answer:{key:'a'}}),write('relay_ask',{...askWrite,expected_revision:41}),write('relay_ask',{...askWrite,ask_id:askWrite.ask.ask_id}),write('relay_ask',{...askWrite,ask:{...askWrite.ask,project_id:'cove'}}),write('relay_ask',{...askWrite,ask:{...askWrite.ask,ask_id:'x'}}),write('relay_ask',{...askWrite,ask:'a'}),write('relay_ask',{...askWrite,ask:[askWrite.ask]}),
  write('relay_ask',{...askWrite,project_id:'cove'}),write('relay_ask',{...askWrite,mode:'validation'}),write('relay_ask',askWrite,{method:'PUT'}),write('relay_ask',cardWrite),write('relay_carried',askWrite),
  // A check with no word about the guard, a word that is none of the four, two words, or a word under another name.
  check(''),check('&guard='),check('&guard=maybe'),check('&guard=ON'),check('&guard=on&guard=none'),check('&guard=on&mode=enforce'),check('&guard=on&export=1'),{...check('&guard=on'),kind:'gate'},{kind:'gate',method:'GET',path:api+'&gate=1&guard=on',headers:{},body:null},
  // A delivery report that carries anything more than its own fields, or a value that is not what the field is for.
  write('relay_carried',{...carried,decision:'approved'}),write('relay_carried',{...carried,expected_revision:57}),write('relay_carried',{...carried,version_id:'v'}),write('relay_carried',{...carried,line_revision:'57'}),write('relay_carried',{...carried,line_revision:-1}),write('relay_carried',{...carried,line_revision:1.5}),write('relay_carried',{...carried,line_revision:null}),write('relay_carried',{...carried,read_at:'now'}),write('relay_carried',{...carried,read_at:T0}),
  write('relay_carried',{...carried,project_id:'cove'}),write('relay_carried',{...carried,mode:'validation'}),write('relay_carried',{...carried,event_id:'cove:r:x'}),write('relay_carried',seenReport),write('relay_seen',carried),write('relay_carried',carried,{path:api+'&validation=1'}),write('relay_carried',carried,{method:'PUT'}),write('relay_carried',carried,{headers:{...json,Origin:'x'}}),
  write('relay_seen',{...seenReport,decision_ids:[]}),write('relay_seen',{...seenReport,decision_ids:Array.from({length:51},()=>uuid())}),write('relay_seen',{...seenReport,decision_ids:'all'}),write('relay_seen',{...seenReport,decision_ids:[7]}),write('relay_seen',{...seenReport,decision_ids:[{id:uuid()}]}),write('relay_seen',{...seenReport,decision_ids:['<script>alert(1)</script>']}),write('relay_seen',{...seenReport,decision_ids:['two words']}),write('relay_seen',{...seenReport,decision_ids:['x'.repeat(161)]}),
  write('relay_seen',{...seenReport,decision_ids:[seenReport.decision_ids[0],seenReport.decision_ids[0]]}),write('relay_seen',{...seenReport,seen_at:'yesterday'}),write('relay_seen',{...seenReport,decision:'approved'}),write('relay_seen',{...seenReport,scopes:['realism']}),write('relay_seen',{...seenReport,expected_revision:57}),write('relay_seen',{...seenReport,note:'x'}),
  // A reopen that carries a decision, criteria, an approval, a version or a reply form, names the full cut, too many steps or one twice, quotes words that are
  // not one plain line, or goes under any ID other than the one its request has.
  ...[{decision:'approved'},{decision:'changes_requested'},{scopes:['realism']},{approved:true},{version_id:'v'},{reply:'receipt'},{note:'x'},{marks:[]},{session:'sampleA'},{relayed:{by:'owner'}}].map(more=>write('relay_reopen',{...reopen,...more})),
  ...[{steps:['final']},{steps:['I-w:reference','final']},{steps:[]},{steps:'all'},{steps:Array.from({length:13},(_,i)=>'s'+i+':clip')},{steps:['I-w:reference','I-w:reference']},{steps:['../outbox']},{steps:[7]},{his_words:'four'},{his_words:'<b>bigger</b> please'},{his_words:'see https://example.com/board'},{his_words:'line one\nline two'},{his_words:'x'.repeat(501)},{his_words:null},{said_at:'yesterday'},{said_at:T0},{expected_revision:-1},{expected_revision:'41'},{expected_revision:1.5},
   {request_id:'x'},{request_id:uuid()},{event_id:PROJECT+':r:o'+uuid()},{event_id:PROJECT+':r:w'+rq},{event_id:'cove:r:o'+rq},{project_id:'cove'},{mode:'validation'},{action:'undo_reopen'},{action:'review'}].map(more=>write('relay_reopen',{...reopen,...more})),
  write('relay_reopen',less(reopen,'his_words')),write('relay_reopen',less(reopen,'expected_revision')),write('relay_reopen',reopen,{path:api+'&validation=1'}),write('relay_reopen',reopen,{method:'PUT'}),write('relay_reopen',reopen,{headers:{...json,Origin:'x'}}),write('withdraw_candidate',reopen),write('relay_reopen',withdraw),write('undo_reopen',{...base,action:'undo_reopen',expected_revision:41,decision_id:'x'}),
  write('withdraw_candidate',{...withdraw,decision:'approved'}),write('withdraw_candidate',{...withdraw,project_id:'cove'}),write('withdraw_candidate',{...withdraw,mode:'validation'}),write('withdraw_candidate',{...withdraw,event_id:'cove:r:x'}),write('withdraw_candidate',{...withdraw,event_id:PROJECT+':r:'}),write('withdraw_candidate',{...withdraw,event_id:uuid()}),
  write('withdraw_candidate',withdraw,{path:'/api/production-line?project_id=cove'}),write('withdraw_candidate',withdraw,{path:api+'&validation=1'}),write('withdraw_candidate',withdraw,{path:'/api/state'}),write('withdraw_candidate',withdraw,{path:'/api/production-line/../state?project_id='+PROJECT}),write('withdraw_candidate',withdraw,{headers:{...json,Origin:'x'}}),write('withdraw_candidate',withdraw,{method:'PUT'}),write('withdraw_candidate',withdraw,{body:'{'}),write('register',withdraw),
  {kind:'probe',method:'GET',path:api,headers:{},body:null},{kind:'probe',method:'GET',path:api+'&probe=1',headers:{},body:null},{kind:'probe',method:'GET',path:api+'&probe=1&relay=2&guard=on',headers:{},body:null},{kind:'probe',method:'GET',path:api+'&probe=1&relay=1&export=1',headers:{},body:null},{kind:'probe',method:'GET',path:api+'&probe=2&relay=1&guard=on',headers:{},body:null},{kind:'probe',method:'GET',path:api+'&relay=1&guard=on',headers:{},body:null},{kind:'gate',method:'GET',path:api+'&gate=1&validation=1',headers:{},body:null},{kind:'gate',method:'GET',path:api+'&asset_id=x',headers:{},body:null},{kind:'receipt',method:'GET',path:api+'&request_id=cove:r:x',headers:{},body:null},{kind:'receipt',method:'GET',path:api+'&rollout=1',headers:{},body:null},
  {kind:'probe',method:'GET',path:api+'&probe=1&relay=1&guard=on',headers:{},body:'x'},{kind:'probe',method:'DELETE',path:api+'&probe=1&relay=1&guard=on',headers:{},body:null},{kind:'review',method:'POST',path:api,headers:json,body:JSON.stringify({...base,action:'review'})},{kind:'bytes',method:'PUT',path:api+'&source_id=x',headers:{'Content-Type':'image/png','X-TSDPL-Mode':'pilot'},body:PNG},{kind:'bytes',method:'PUT',path:api+'&asset_id=x',headers:{'Content-Type':'image/png','X-TSDPL-Mode':'validation'},body:PNG},{kind:'bytes',method:'PUT',path:api+'&asset_id=x',headers:{'Content-Type':'image/png','X-TSDPL-Mode':'pilot'},body:'text'},
 ];
 for(const request of forged){assert.equal(permitted(request,PROJECT),false,JSON.stringify(request).slice(0,160));assert.ok(signature(request).startsWith('OUTSIDE')||!permitted(request,PROJECT));}
 // The relay refuses to start for anything that is not one commercial's id.
 for(const id of ['',' ','Sample B','cove/../x','x'.repeat(101),null,undefined,{}])assert.throws(()=>createRelay({project_id:id,folder:makeFolder().api,site:{send:async()=>({status:200,json:{}})}}),/one commercial/);
 // The source holds no builder for anything a person decides, and no network or page code.
 const source=fs.readFileSync(corePath,'utf8'),quoted=[...source.matchAll(/['"`]([a-z_]+)['"`]/g)].map(m=>m[1]);
 for(const word of ['review','note','resolve_note','reopen_note','configure','skip_step','withdraw_skip','set_rollout','set_hold','set_allocation','private_release','record_account_reading','withdraw_approval','record_assembly','bind_final','cancel_request','reserve','generate','record_source','record_source_claim','source_note','record_provider_observation','approved','changes_requested','place_existing','undo_reopen','undo_plan','set_rules','decide_card','add_lesson','revise_lesson','retire_lesson','answer_ask','dismiss_ask','lift_hold','end_allocation','answer','dismiss','lesson','rules'])assert.ok(!quoted.includes(word),'relay-core names '+word);
 assert.deepEqual([...source.matchAll(/action:'([a-z_]+)'/g)].map(m=>m[1]).sort(),['register','register','relay_account_reading','relay_account_reading','relay_act','relay_act','relay_ask','relay_ask','relay_bind','relay_bind','relay_card','relay_card','relay_carried','relay_carried','relay_plan','relay_plan','relay_reopen','relay_reopen','relay_restore','relay_restore','relay_seen','relay_seen','relay_supersede','relay_supersede','relay_voice_authorization','relay_voice_batch','withdraw_candidate','withdraw_candidate'],'Each of the nine actions appears twice, once on the list and once in its builder; the two Batch Voice writes appear on the list, and their one builder chooses between them');
 // The page and the window are named in words here and there. What is banned is using either: a property of one, or an index into one.
 for(const banned of [/\bfetch\b/,/\bXMLHttpRequest\b/,/\bWebSocket\b/,/\bEventSource\b/,/\bsendBeacon\b/,/\bdocument\s*(?:\.\s*[A-Za-z_$]|\[)/,/\bwindow\s*(?:\.\s*[A-Za-z_$]|\[)/,/\bglobalThis\b/,/\bnavigator\b/,/\blocalStorage\b/,/\bsessionStorage\b/,/\blocation\s*\./,/\bindexedDB\b/,/\beval\b/,/\bFunction\(/,/\bimport\s*\(/,/console\./,/https?:\/\/[a-z]/i,/dangerouslySetInnerHTML|innerHTML/])assert.doesNotMatch(source,banned);
 assert.deepEqual([...source.matchAll(/from '([^']+)'/g)].map(m=>m[1]).sort(),['../../../lib/production-line/accounts','../../../lib/production-line/acts','../../../lib/production-line/candidates','../../../lib/production-line/database-words','../../../lib/production-line/evidence','../../../lib/production-line/gate','../../../lib/production-line/plan-change','../../../lib/production-line/registrations','../../../lib/production-line/relayed-records','../../../lib/production-line/reopen','../../../lib/production-line/sources','../../../lib/production-line/voice-batch']);
 assert.equal(source.split('deps.site.send(').length-1,1,'Requests leave through one place');assert.match(source,/if\(!permitted\(request,project\)\)throw/);
 // The page renders session text as text, and its only network call hands the core's own request to the browser.
 const client=fs.readFileSync(path.join(repo,'app/production-line/relay/relay-client.tsx'),'utf8'),adapter=fs.readFileSync(folderPath,'utf8');
 assert.doesNotMatch(client+adapter,/dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|document\.write|\beval\b|console\./);assert.equal(client.split('fetch(').length-1,1);assert.match(client,/fetch\(request\.path,\{method:request\.method/);assert.doesNotMatch(adapter,/\bfetch\b|XMLHttpRequest|WebSocket/);
 assert.doesNotMatch(client,/['"`]\/api\//,'The page builds no address of its own');
 // The length readers: the header reader imports nothing and names no page or network code; the browser's side of it talks to no one.
 const lengths=fs.readFileSync(path.join(repo,'app/production-line/relay/media-length.ts'),'utf8'),measurer=fs.readFileSync(path.join(repo,'app/production-line/relay/relay-measure.ts'),'utf8');
 assert.doesNotMatch(lengths,/^\s*import\b|\bfrom '|\bimport\s*\(|\bfetch\b|XMLHttpRequest|WebSocket|\bdocument\s*[.\[]|\bwindow\s*[.\[]|\bnavigator\b|localStorage|console\.|\beval\b/m);assert.deepEqual([...measurer.matchAll(/from '([^']+)'/g)].map(m=>m[1]),['./media-length']);assert.doesNotMatch(measurer,/\bfetch\b|XMLHttpRequest|WebSocket|sendBeacon|innerHTML|console\.|\beval\b|localStorage|https?:\/\//);
 assert.match(client,/redirect:'manual',signal\}/,'A request the relay gives up on is ended in the browser as well');assert.match(client,/carried\?keeper\.hold\(pausing\.current\?'paused':'let_go'\):Promise\.resolve\(\)\)\.catch\(\(\)=>undefined\)\.then\(letGo\)/,'The hold is written before the lock is given up, only by a window that carried, and says whether the owner paused or the folder was let go');
 assert.match(client,/pause:value=>\{pausing\.current=value;setPaused\(value\);/,'The window does not know at the moment it stops whether the owner pressed Pause');
 // The folder is checked against the commercial at the start of the relay itself, before the lock is asked for and before any turn, so the picker, a dropped
 // folder, "Allow this folder again", a remembered folder and Resume all pass through it. A folder that fails is forgotten and nothing is carried or written.
 {const effect=client.slice(client.indexOf('// The relay itself.'),client.indexOf('const take=useCallback')),check=effect.indexOf('await servesAnother(bound.handle,projectId)');assert.ok(check>0&&check<effect.indexOf('carryAlone('),'The relay starts carrying before the folder is checked');
  assert.match(effect,/if\(wrong\) \{setNote\(wrong\);await forgetFolder\(viewerId,projectId\)\.catch\(\(\)=>undefined\);if\(!stopped\) \{setBound\(null\);setPermission\(null\);setView\(null\);\}return;\}/);
  // The window runs no turn of its own: the watch on the relay runs every one, from the two timers of one heartbeat, and only while this window holds the lock.
  assert.equal(client.split('.cycle(').length-1,0,'The window calls a turn itself');assert.equal(effect.split('keepRelay(').length-1,1);assert.equal(effect.split('heartbeat(').length-1,1);assert.ok(effect.indexOf('heartbeat(')>effect.indexOf('carryAlone('),'The timers are armed before the lock is held');
  assert.match(effect,/const beat=\(\)=>\{\s*if\(stopped\|\|!held\.release\) return;/,'A beat takes a turn in a window that does not hold the lock');assert.match(effect,/heartbeat\(\{ms:TICK_MS,turn:beat,fast:workerTimer,plain:plainTimer\}\)/);
  // The one reload is this window's own, of itself, and it remembers that it did in this tab alone.
  assert.equal(client.split('location.reload()').length-1,1);assert.match(effect,/reload:\(\)=>\{try \{window\.sessionStorage\.setItem\(reloadedKey\(viewerId,projectId\),String\(Date\.now\(\)\)\);\}/);assert.doesNotMatch(client,/location\.(?:href|assign|replace)\s*[=(]/);}
 assert.match(client,/duration:measure\b/);assert.doesNotMatch(client,/createElement\(/,'The window measures through the one measurer');
 console.log('PASS: the list holds fifteen shapes and ten actions; '+forged.length+' forged requests are stopped before they leave, a delivery report with a decision, a card with a word of the owner\'s, a question with an answer and a check with no word about the guard among them; relay-core has no builder for a review, a note, a mark, a stage change, a rule, a card decision, a lesson, an answer or an owner\'s reading, imports five rule files and names no network or page code');
}

// 10b. The stored sources. A folder that can hold them is given tsdpl/sources.json beside the gate: read with one read-only request after a verified gate,
// read again only when the line or the count of stored sources moves, and never written from a reply that is not this commercial's sources.
{
 const S=await importTs(path.join(repo,'lib/production-line/sources.ts'));
 const f=makeFolder(),site=makeSite(),written=[];let stored=1,reply=null,refuse=false;
 f.api.writeSources=async text=>{if(refuse)throw new Error('This window may no longer use the folder');assert.equal(typeof text,'string');written.push(text);};
 const row={id:'00000000-0000-4000-8000-000000000021',external_id:null,kind:'scene_project',mime:'application/octet-stream',sha256:sha(enc('set')),size:3,related_ids:[],supersedes:null,available:true};
 const listing=()=>({format:'tsdpl-sources.v1',project_id:PROJECT,line_revision:site.line.revision,server_time:iso(clock),sources:[row]});
 site.before=(r,name)=>name==='GET sources'?(reply??{status:200,json:listing()}):null;
 site.after=(r,name,out)=>name==='GET probe'&&out.status===200?{...out,json:{...out.json,sources_stored:stored}}:null;
 const relay=relayFor(f,site),asked=()=>site.seen.filter(s=>s.name==='GET sources').length;await run(relay);
 assert.deepEqual(site.seen.map(s=>s.name),['GET probe','GET gate',CARRIED,'GET sources'],'The sources are read once, after the gate is written and reported');
 assert.ok(site.seen.every(s=>permitted(s.request,PROJECT)));assert.deepEqual(site.outside(),[]);
 assert.equal(written.length,1);const file=S.readSources(JSON.parse(written[0]),PROJECT);assert.ok(file&&typeof file.read_at==='string');assert.deepEqual(file.sources,[row]);
 // Nothing moved: no second read. A source stored: the check moves, the gate is read again and the sources with it.
 await run(relay,4);assert.equal(asked(),1);assert.equal(written.length,1);
 stored=2;await run(relay,2);assert.equal(asked(),2);assert.equal(written.length,2);
 // Another commercial's sources, or no answer, write nothing. A folder that refuses the write leaves the gate as it is. Each is asked again on the next move.
 reply={status:200,json:{...listing(),project_id:'cove'}};stored=3;await run(relay,2);assert.equal(asked(),3);assert.equal(written.length,2);
 reply={status:503,json:{error:'busy'}};stored=4;await run(relay,2);assert.equal(asked(),4);assert.equal(written.length,2);
 reply=null;refuse=true;stored=5;await run(relay,2);assert.equal(asked(),5);assert.equal(written.length,2);assert.ok(f.gate());
 refuse=false;stored=6;await run(relay,2);assert.equal(asked(),6);assert.equal(written.length,3);
 // A folder with no place for the file is never given one, and the Site is never asked for it.
 {const g=makeFolder(),other=makeSite();await run(relayFor(g,other),3);assert.ok(!other.seen.some(s=>s.name==='GET sources'));}
 console.log('PASS: the stored sources are read with one read-only request after a written gate, written whole beside it in the shared strict shape, read again only when the line or the stored count moves, and never written from another commercial\'s reply, a failed read or a refused write');
}

// 10c. New commercials drafted through this one. A folder that can hold it is given tsdpl/registrations.json beside the gate: read when the
// relay starts, then once a minute while a draft waits on him, every ten minutes while one he approved is on the line, and not again once none is. A Site that
// does not know the read is not asked again.
{
 const f=makeFolder(),site=makeSite(),written=[];let state='draft',reply=null;
 f.api.writeRegistrations=async text=>{written.push(JSON.parse(text));};
 const listing=()=>({project_id:PROJECT,registrations:[{project_id:'00000000-0000-4000-8000-0000000000a1',version:1,state,draft:{title:'The Parade',owner:'Sam Rivera',speech_required:true,shots:[{id:'S1',title:'The float'}]},lines:[]}],server_time:iso(clock)});
 site.before=(r,name)=>name==='GET registrations'?(reply??{status:200,json:listing()}):null;
 const relay=relayFor(f,site),asked=()=>site.seen.filter(s=>s.name==='GET registrations').length;await run(relay);
 assert.equal(asked(),1,'read once when the relay starts');assert.ok(site.seen.every(s=>permitted(s.request,PROJECT)));assert.deepEqual(site.outside(),[]);
 assert.deepEqual([written.length,written[0].format,written[0].project_id,written[0].registrations[0].state],[1,'tsdpl-registrations.v1',PROJECT,'draft']);
 // While a draft waits on him it is read once a minute, and not between.
 await run(relay,5);assert.equal(asked(),1,'not again within the minute');await run(relay,8);assert.ok(asked()>=2,'again after a minute while a draft waits');
 // Once he has decided, it is not read again until a draft is carried.
 state='approved';const before=asked();await run(relay,14);assert.ok(asked()<=before+1);const settled=asked();await run(relay,30);assert.equal(asked(),settled,'nothing waits, so nothing is read within ten minutes');
 assert.equal(written.at(-1).registrations[0].state,'approved');
 // While one he approved is on the line it is read again every ten minutes, so his Take back or Delivered tap reaches the file.
 tick(600000);await run(relay);assert.equal(asked(),settled+1,'read again after ten minutes while one is on the line');
 state='taken_back';tick(600000);await run(relay);const closed=asked();assert.equal(written.at(-1).registrations[0].state,'taken_back');
 tick(600000);await run(relay,3);assert.equal(asked(),closed,'once none is open, nothing is read');
 // A Site from before the feature is not asked again.
 {const g=makeFolder(),old=makeSite();g.api.writeRegistrations=async()=>{};old.before=(r,name)=>name==='GET registrations'?{status:400,json:{error:'Unknown registrations request'}}:null;const r2=relayFor(g,old);await run(r2,20);assert.equal(old.seen.filter(s=>s.name==='GET registrations').length,1);}
 // A folder with no place for the file is never given one, and the Site is never asked for it.
 {const g=makeFolder(),other=makeSite();await run(relayFor(g,other),3);assert.ok(!other.seen.some(s=>s.name==='GET registrations'));}
 console.log('PASS: the new commercials drafted through this one are read when the relay starts, once a minute while one waits on him and every ten minutes while one he approved is on the line, written whole beside the gate, not read once none is open, never asked of a Site that does not know them and never written to a folder with no place for them');
}

// 11. Two relay windows cannot both carry one commercial.
{
 // The browser's lock manager, as far as the relay uses it: one holder per name, and a request that does not wait.
 const held=new Set(),locks={async request(name,options,callback){assert.deepEqual(options,{ifAvailable:true});if(held.has(name))return callback(null);held.add(name);try{return await callback({name});}finally{held.delete(name);}}};
 const site=makeSite(),f=makeFolder(),first=relayFor(f,site),second=relayFor(f,site);offer(f);
 let release;const working=carryAlone(locks,PROJECT,()=>new Promise(resolve=>{release=resolve;}));await Promise.resolve();
 let ran=0;const refusedTurn=await carryAlone(locks,PROJECT,async()=>{ran++;await second.cycle();});
 assert.equal(refusedTurn,false);assert.equal(ran,0);assert.equal(site.seen.length,0,'The second window asked the Site nothing');assert.equal(f.calls.length,0,'The second window did not touch the folder');
 // Another commercial has its own lock.
 assert.equal(await carryAlone(locks,'cove',async()=>{}),true);assert.notEqual(relayLockName(PROJECT),relayLockName('cove'));
 await first.cycle();release();assert.equal(await working,true);assert.equal(site.count('POST register'),1);
 // Once the first window lets go, the second can carry. One relay never runs two turns at once.
 assert.equal(await carryAlone(locks,PROJECT,async()=>{tick(RELAY.probe_ms);const both=await Promise.all([second.cycle(),second.cycle()]);assert.deepEqual(both.map(r=>r.ran).sort(),[false,true]);}),true);assert.equal(site.count('POST register'),1);
 console.log('PASS: while one relay window holds a commercial a second one runs nothing, asks the Site nothing and does not touch the folder; it carries once the first lets go');
}

// 11b. The folder a window carries is the one remembered now. Two relay windows of one commercial in one browser share what the browser remembers for it: the
// folder he chose last. A window reads that before every turn and before it saves what it carried. Where it differs from the folder the window loaded when it
// opened, the window takes the remembered one and writes nothing into the old one; where nothing is remembered any more, it stops.
{
 const A={handle:'F1',bound_at:'2026-10-08T09:00:00.000Z',readings:{}},B={handle:'F2',bound_at:'2026-10-08T11:00:00.000Z',readings:{}},same=async(a,b)=>a.handle===b.handle;
 assert.deepEqual(await keptBinding(A,async()=>({...A}),same),{kind:'mine'});assert.deepEqual(await keptBinding(A,async()=>({...A,readings:{'producer.json':'x'},seen:['a.json']}),same),{kind:'mine'},'What was carried since is no change of folder');
 assert.deepEqual(await keptBinding(A,async()=>B,same),{kind:'moved',bound:B});assert.deepEqual(await keptBinding(A,async()=>({...A,handle:'F2'}),same),{kind:'moved',bound:{...A,handle:'F2'}},'The same moment and another folder');assert.deepEqual(await keptBinding(A,async()=>({...A,bound_at:B.bound_at}),same),{kind:'moved',bound:{...A,bound_at:B.bound_at}},'The same folder chosen again is a new binding');
 assert.deepEqual(await keptBinding(A,async()=>null,same),{kind:'gone'});
 // What cannot be read says nothing either way, so the window carries on with its own folder: a passing fault of the browser's storage never stops a relay.
 assert.deepEqual(await keptBinding(A,async()=>undefined,same),{kind:'mine'});assert.deepEqual(await keptBinding(A,async()=>{throw new Error('storage is busy');},same),{kind:'mine'});assert.deepEqual(await keptBinding(A,async()=>({...A}),async()=>{throw new Error('no such entry');}),{kind:'mine'});
 // TWO WINDOWS, as the page runs them: one lock, one remembered binding, and a turn that looks at the binding first.
 const held=new Set(),locks={async request(name,options,callback){if(held.has(name))return callback(null);held.add(name);try{return await callback({name});}finally{held.delete(name);}}};
 const world=()=>{const site=makeSite(),folders={F1:makeFolder(),F2:makeFolder()},store={bound:{...A}};return {site,folders,store,recall:async()=>store.bound,open:name=>{const w={name,bound:store.bound,relay:null,wrote:false,release:null,holds:false,log:[]};w.start=()=>{w.relay=relayFor(folders[w.bound.handle],site);w.wrote=false;};w.start();
   // One turn, in the order the page keeps: the remembered folder first, then the turn, then what was carried is saved only for a folder that is still the one.
   w.turn=async()=>{const kept=await keptBinding(w.bound,async()=>store.bound,same);if(kept.kind==='moved'){w.log.push('took '+kept.bound.handle);if(w.wrote)await w.relay.hold('let_go');w.bound=kept.bound;w.start();return kept.kind;}if(kept.kind==='gone'){w.log.push('stopped');if(w.wrote)await w.relay.hold('let_go');w.relay=null;return kept.kind;}
    w.wrote=true;await w.relay.cycle();tick(5000);const carried=w.relay.remembered();if((await keptBinding(w.bound,async()=>store.bound,same)).kind==='mine')store.bound={...w.bound,readings:carried.readings,seen:carried.seen,carried:carried.carried};return 'ran';};
   w.take=async()=>{let got;const done=carryAlone(locks,PROJECT,()=>new Promise(resolve=>{w.release=()=>{w.holds=false;resolve();};w.holds=true;got=true;}));await Promise.resolve();await Promise.resolve();if(!got)await done;return !!got;};return w;}};};
 const settle=()=>new Promise(resolve=>setImmediate(resolve)),open=f=>readGateFile(f.gate()),stub=f=>{const g=f.gate();return g&&typeof g.unreadable==='string'?g.held||'unreadable':null;};
 // 1. The window that carries is closed after he changed the folder in it. The one that was waiting takes the lock, takes the remembered folder before its
 // first turn, and nothing is written into the folder it loaded when it opened.
 {const {site,folders,store,open:win}=world(),w1=win('W1'),w2=win('W2');assert.equal(await w1.take(),true);assert.equal(await w2.take(),false,'Two windows hold the one lock');await w1.turn();assert.ok(open(folders.F1));
  // He presses Change in W1 and picks the new session's folder. W1 lets the old one go, in writing, and carries into the new one.
  await w1.relay.hold('let_go');store.bound={...B};w1.bound=store.bound;w1.start();await w1.turn();assert.equal(stub(folders.F1),'let_go');assert.ok(open(folders.F2));
  const before={gates:folders.F1.gates.length,writes:folders.F1.writes.length,calls:folders.F1.calls.length};w1.release();await settle();
  assert.equal(await w2.take(),true);assert.equal(await w2.turn(),'moved');assert.deepEqual(w2.log,['took F2']);assert.equal(await w2.turn(),'ran');
  assert.deepEqual({gates:folders.F1.gates.length,writes:folders.F1.writes.length,calls:folders.F1.calls.length},before,'The window that took over touched the folder it loaded when it opened');assert.equal(stub(folders.F1),'let_go');
  assert.equal(store.bound.handle,'F2','The folder he chose last was put back to the old one');assert.equal(store.bound.bound_at,B.bound_at);assert.ok(open(folders.F2));assert.ok(site.carried.length>=1);w2.release();await settle();}
 // 2. The mirror: the stale window already holds the lock when he changes the folder in the other one. Its next turn writes no gate into the old folder, lets
 // it go in writing, and carries into the remembered one from then on.
 {const {site,folders,store,open:win}=world(),w2=win('W2'),w1=win('W1');assert.equal(await w2.take(),true);assert.equal(await w1.take(),false);await w2.turn();await w2.turn();assert.ok(open(folders.F1));const sent=offer(folders.F1);
  store.bound={...B};w1.bound=store.bound;w1.start();const before=folders.F1.gates.length,asked=site.seen.length;
  assert.equal(await w2.turn(),'moved');assert.equal(folders.F1.gates.length,before+1,'One file, and it opens nothing');assert.equal(stub(folders.F1),'let_go');assert.equal(site.seen.length,asked,'Nothing was asked of the Site for the old folder');assert.equal(folders.F1.read(sent.stepName,sent.folderName,'RECEIPT.json'),null,'A file waiting in the old folder was placed after the folder was changed');
  await w2.turn();await w2.turn();assert.equal(stub(folders.F1),'let_go');assert.equal(folders.F1.gates.length,before+1);assert.ok(open(folders.F2));assert.equal(store.bound.handle,'F2');assert.equal(site.count('POST register'),0);w2.release();await settle();}
 // 3. He presses Forget this folder in the other window: the window that carries stops, and what it carried is not put back as the remembered folder.
 {const {folders,store,open:win}=world(),w2=win('W2');assert.equal(await w2.take(),true);await w2.turn();store.bound=null;const before=folders.F1.gates.length;
  assert.equal(await w2.turn(),'gone');assert.deepEqual(w2.log,['stopped']);assert.equal(stub(folders.F1),'let_go');assert.equal(folders.F1.gates.length,before+1);assert.equal(store.bound,null,'A forgotten folder was remembered again');w2.release();await settle();}
 // The page does the same, in the same order: the remembered folder is read at the start of every turn, before the relay runs, and again before what was
 // carried is saved. A window that never ran a turn writes no hold, so one that takes over and moves on at once leaves the old folder untouched.
 const client=fs.readFileSync(path.join(repo,'app/production-line/relay/relay-client.tsx'),'utf8'),effect=client.slice(client.indexOf('// The relay itself.'),client.indexOf('const take=useCallback')),folderSource=fs.readFileSync(folderPath,'utf8');
 const callbacks=effect.slice(effect.indexOf('const beat=()=>{'),effect.indexOf('document.addEventListener'));
 const first=callbacks.indexOf('if(await moved())return;'),locked=callbacks.indexOf('if(stopped||!held.release) return;',first),cycle=callbacks.indexOf('carried=true;keeper.tick();');assert.ok(first>0&&first<locked&&locked<cycle,'A timer marks the folder used or takes a turn before checking the binding and rechecking its lock');
 assert.match(effect,/if\(next!==saved&&!await moved\(\)\) \{saved=next;void rememberFolder\(/);assert.match(effect,/const kept=await keptBinding\(bound,\(\)=>storedFolder\(viewerId,projectId\),sameFolder\);/);
 assert.doesNotMatch(effect,/held\.release=resolve;carried=true/,'Taking the lock alone must never mark the old folder as used');assert.equal(effect.split('carried=true').length-1,3);
 assert.match(callbacks,/if\(!changed&&!stopped&&held\.release\)\{carried=true;keeper\.nudge\(\);show\(\);\}/);assert.match(callbacks,/if\(!changed&&!stopped&&held\.release\)\{carried=true;keeper\.tick\(true\);show\(\);\}/);
 // Exercise the page's actual callback bodies with a deferred binding read. A stopped or unlocked window, including one that loses its lock while
 // storage answers, never asks the watch for a turn and never becomes eligible to write a hold into its old folder.
 const pageCallbacks=(read=async()=>false)=>{
  const calls=[],held={release:()=>{}},state={reads:0};let page;
  const deps={held,moved:()=>{state.reads++;return read();},keeper:{tick:force=>calls.push(['tick',force,page.carried()]),nudge:()=>calls.push(['nudge',page.carried()])}};
  page=new Function('deps',"let stopped=false,carried=false,checking=false,last=0;const {held,moved,keeper}=deps,show=()=>{},setSlept=()=>{},ASLEEP_MS=60000,document={visibilityState:'visible'};"+callbacks+";return {beat,wake,back,stop:()=>{stopped=true;},unlock:()=>{held.release=null;},carried:()=>carried};")(deps);
  return {page,calls,state};
 };
 for(const trigger of ['beat','wake','back']){
  for(const stop of ['stop','unlock']){const w=pageCallbacks();w.page[stop]();w.page[trigger]();await settle();assert.equal(w.state.reads,0,trigger+' read a binding without the lock');assert.deepEqual(w.calls,[]);assert.equal(w.page.carried(),false);}
  {const w=pageCallbacks(async()=>true);w.page[trigger]();await settle();assert.deepEqual(w.calls,[],trigger+' used the former binding');assert.equal(w.page.carried(),false,trigger+' would write a hold into an unused former folder');}
  for(const stop of ['stop','unlock']){let finish;const w=pageCallbacks(()=>new Promise(resolve=>{finish=resolve;}));w.page[trigger]();w.page[stop]();finish(false);await settle();assert.deepEqual(w.calls,[],trigger+' ran after losing the lock during a binding read');assert.equal(w.page.carried(),false);}
  {const w=pageCallbacks();w.page[trigger]();await settle();assert.deepEqual(w.calls,trigger==='wake'?[['nudge',true]]:[['tick',trigger==='back'?true:undefined,true]],trigger+' must mark a checked folder used before starting its turn');}
 }
 {let finish;const w=pageCallbacks(()=>new Promise(resolve=>{finish=resolve;}));w.page.beat();w.page.beat();assert.equal(w.state.reads,1,'Two timers overlapped their binding reads');finish(false);await settle();assert.equal(w.calls.length,1);}
 assert.match(folderSource,/export const storedFolder=async\(viewerId:string,projectId:string\):Promise<Bound\|null\|undefined>=>\{try\{return await readBound\(viewerId,projectId\);\}catch\{return undefined;\}\};/,'Storage that cannot be read has to say nothing, or a passing fault would stop the relay');
 console.log('PASS: a relay window reads the remembered folder before every turn and before it saves: one that takes over after the folder was changed elsewhere carries into the folder he chose last and touches the old one not at all, one that already carried lets the old folder go in writing and places nothing from it, a forgotten folder stops it, and storage that cannot be read stops nothing');
}

// 12. The browser folder adapter, over handles that exist only in memory.
{
 const {folderAdapter,folderProblem,gateOwner,servesAnother,FOLDER_NAME,NEEDS_CHROME,relaySupported,relayBeatWords,relayBeatOf,readRelayBeat,BEAT_STALE_MS}=await importTs(folderPath);
 // The note the review page reads in the same browser: no note says nothing, a fresh one says carrying, an old or stopped one says no relay.
 assert.equal(relayBeatWords(null,T0),null);assert.equal(readRelayBeat('viewer',PROJECT),null,'Outside a browser there is no note');assert.deepEqual(relayBeatWords({at:T0,carried_at:T0-12000,moving:true},T0),{moving:true,text:'Relay on this Mac · carried 12 s ago'});
 for(const beat of [{at:T0-BEAT_STALE_MS-1,carried_at:T0-BEAT_STALE_MS-1,moving:true},{at:T0,carried_at:null,moving:false},{at:T0,carried_at:T0,moving:false}])assert.deepEqual(relayBeatWords(beat,T0),{moving:false,text:'No relay · nothing is moving'});
 // A file that waits for the relay window to be in front is the one thing that needs him, so the note says it in place of the time. A note written before that was counted reads as it did.
 assert.deepEqual(relayBeatWords({at:T0,carried_at:T0-12000,moving:true,front:1},T0),{moving:false,text:'Relay on this Mac · 1 file waits for its window to be in front'});assert.deepEqual(relayBeatWords({at:T0,carried_at:T0-12000,moving:true,front:3},T0),{moving:false,text:'Relay on this Mac · 3 files wait for its window to be in front'});
 assert.deepEqual(relayBeatWords({at:T0-BEAT_STALE_MS-1,carried_at:T0,moving:true,front:2},T0),{moving:false,text:'No relay · nothing is moving'});assert.deepEqual(relayBeatWords({at:T0,carried_at:T0,moving:true,front:0},T0),{moving:true,text:'Relay on this Mac · carried 0 s ago'});
 assert.deepEqual(relayBeatOf({carried_at:T0-5000,problem:null,front:0},T0),{at:T0,carried_at:T0-5000,moving:true});assert.deepEqual(relayBeatOf({carried_at:T0-5000,problem:null,front:2},T0),{at:T0,carried_at:T0-5000,moving:true,front:2});assert.deepEqual(relayBeatOf({carried_at:T0-5000,problem:{kind:'unreachable',text:'x'}},T0),{at:T0,carried_at:T0-5000,moving:false});assert.deepEqual(relayBeatOf({carried_at:null,problem:null},T0),{at:T0,carried_at:null,moving:false});
 assert.equal(FOLDER_NAME,'tsdpl');assert.match(NEEDS_CHROME,/needs Chrome or Edge on this Mac/);assert.equal(relaySupported(),false,'Outside a browser with the folder picker nothing is offered');
 const asked=[],notFound=()=>Object.assign(new Error('missing'),{name:'NotFoundError'});
 class File{constructor(name,textOrBytes){this.kind='file';this.name=name;this.bytes=typeof textOrBytes==='string'?enc(textOrBytes):textOrBytes;}
  async getFile(){const bytes=this.bytes;return {size:bytes.byteLength,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};}
  async createWritable(options){asked.push(['createWritable',this.name,options]);let draft='';return {write:async data=>{if(this.failWrite)throw new Error('disk');draft+=data;},close:async()=>{this.bytes=enc(draft);asked.push(['close',this.name]);},abort:async()=>{asked.push(['abort',this.name]);}};}}
 class Dir{constructor(name,parent=null){this.kind='directory';this.name=name;this.parent=parent;this.items=new Map();}
  add(item){item.parent=this;this.items.set(item.name,item);return item;}
  async getDirectoryHandle(name,options){asked.push(['dir',name,options]);const x=this.items.get(name);if(!x||x.kind!=='directory')throw notFound();return x.target||x;}
  async getFileHandle(name,options){asked.push(['file',name,options]);let x=this.items.get(name);if(!x&&options?.create)x=this.add(new File(name,''));if(!x||x.kind!=='file')throw notFound();return x;}
  async removeEntry(name){asked.push(['remove',name]);if(!this.items.delete(name))throw notFound();}
  async *entries(){for(const [name,x] of this.items)yield [name,x];}
  async resolve(handle){const out=[];for(let at=handle;at&&at!==this;at=at.parent)out.unshift(at.name);let top=handle;while(top.parent)top=top.parent;return top===this?out:null;}}
 const root=new Dir('tsdpl'),outbox=root.add(new Dir('outbox')),step=outbox.add(new Dir('I-w_reference')),packetDir=step.add(new Dir('0123456789ab')),requests=root.add(new Dir('requests')),accounts=root.add(new Dir('accounts'));
 packetDir.add(new File('CANDIDATE.json','{"a":1}'));packetDir.add(new File('a'.repeat(64)+'.png',PNG));requests.add(new File('fresh-'+uuid()+'.json','{}'));accounts.add(new File('producer.json','{}'));root.add(new File('GATE.json',JSON.stringify({project_id:'cove'})));
 // Only a folder named tsdpl is taken.
 for(const wrong of [null,undefined,{},new Dir('production'),new Dir('TSDPL'),new Dir('tsdpl2'),new File('tsdpl','x'),{kind:'directory',name:'tsdpl'}])assert.match(folderProblem(wrong)||'',/folder named tsdpl/);
 assert.equal(folderProblem(root),null);assert.throws(()=>folderAdapter(new Dir('elsewhere')),/folder named tsdpl/);assert.equal(await gateOwner(root),'cove');assert.equal(await gateOwner(new Dir('tsdpl')),null);
 // A folder whose gate file was written for another commercial does not serve this one, whichever way it was handed over. A folder with no gate file yet, or with this commercial's, does.
 assert.equal(await servesAnother(root,PROJECT),'That folder holds a gate file written for another commercial (cove). Choose the tsdpl folder of this commercial\'s session.');assert.equal(await servesAnother(root,'cove'),null);assert.equal(await servesAnother(new Dir('tsdpl'),PROJECT),null);
 {const junk=new Dir('tsdpl');junk.add(new File('GATE.json','{'));assert.equal(await servesAnother(junk,PROJECT),null);const held=new Dir('tsdpl');held.add(new File('GATE.json',JSON.stringify({format:'tsdpl-gate.v1',project_id:'cove',unreadable:'x'})));assert.match(await servesAnother(held,PROJECT),/another commercial \(cove\)/,'A file that opens nothing still says whose folder this is');
  const long=new Dir('tsdpl');long.add(new File('GATE.json',JSON.stringify({project_id:'<b>'+'x'.repeat(500)})));assert.ok((await servesAnother(long,PROJECT)).length<260);}
 const a=folderAdapter(root),kinds=list=>list.map(x=>x.name+':'+x.kind).sort();
 assert.deepEqual(kinds(await a.listOutbox()),['I-w_reference:folder']);assert.deepEqual(kinds(await a.listOutbox('I-w_reference')),['0123456789ab:folder']);assert.deepEqual(kinds(await a.listOutbox('music')),[]);
 assert.deepEqual(kinds(await a.listPacket('I-w_reference','0123456789ab')),['CANDIDATE.json:file','a'.repeat(64)+'.png:file']);
 assert.deepEqual(await a.openPacketFile('I-w_reference','0123456789ab','CANDIDATE.json',100),{size:7,bytes:enc('{"a":1}')});assert.deepEqual(await a.openPacketFile('I-w_reference','0123456789ab','a'.repeat(64)+'.png',4),{size:PNG.length,bytes:null});
 assert.equal(await a.openPacketFile('I-w_reference','0123456789ab','b'.repeat(64)+'.png',100),null);assert.equal(await a.openPacketFile('music','0123456789ab','CANDIDATE.json',100),null);
 // The gate is written through the browser's swap-on-close write, whole. A failed write is abandoned and the file on disk is as it was.
 await a.writeGate('{"new":true}\n');assert.equal(dec(root.items.get('GATE.json').bytes),'{"new":true}\n');assert.deepEqual(asked.filter(x=>x[0]==='createWritable'||x[0]==='close'),[['createWritable','GATE.json',{keepExistingData:false}],['close','GATE.json']]);
 root.items.get('GATE.json').failWrite=true;await assert.rejects(a.writeGate('half'));assert.equal(dec(root.items.get('GATE.json').bytes),'{"new":true}\n');assert.ok(asked.some(x=>x[0]==='abort'));
 await a.writeReply('I-w_reference','0123456789ab','REFUSAL.json','{"reasons":[]}\n');assert.equal(dec(packetDir.items.get('REFUSAL.json').bytes),'{"reasons":[]}\n');assert.deepEqual(await a.openPacketFile('I-w_reference','0123456789ab','REFUSAL.json',100),{size:15,bytes:enc('{"reasons":[]}\n')},'The relay reads back an answer it finds, to see that it is one');await assert.rejects(a.writeReply('music','0123456789ab','REFUSAL.json','x'),/missing/);assert.equal(outbox.items.has('music'),false,'A reply never creates a folder');
 const requestName=[...requests.items.keys()][0];assert.deepEqual(kinds(await a.listRequests()),[requestName+':file']);assert.deepEqual(await a.openRequest(requestName,100),{size:2,bytes:enc('{}')});await a.removeRequest(requestName);assert.equal(requests.items.size,0);await a.removeRequest(requestName);
 assert.deepEqual(kinds(await a.listReadings()),['producer.json:file']);assert.deepEqual(await a.openReading('producer.json',100),{size:2,bytes:enc('{}')});
 // The acknowledgements a session's tool leaves: listed and read, and nothing more. A folder that is not there yet is an empty list.
 assert.deepEqual(await a.listSeen(),[]);const seenDir=root.add(new Dir('seen')),ackFile=ackName(PROJECT+':'+uuid());seenDir.add(new File(ackFile,'{"a":1}'));seenDir.add(new Dir('nested'));
 assert.deepEqual(kinds(await a.listSeen()).sort(),[ackFile+':file','nested:folder'].sort());assert.deepEqual(await a.openSeen(ackFile,100),{size:7,bytes:enc('{"a":1}')});assert.deepEqual(await a.openSeen(ackFile,3),{size:7,bytes:null});assert.equal(await a.openSeen(ackName(uuid()),100),null);
 assert.deepEqual(Object.keys(a).filter(key=>/seen/i.test(key)).sort(),['listSeen','openSeen'],'The adapter can write or remove an acknowledgement');assert.equal(NAMES.seen.test(ackFile),true);assert.equal(seenName(PROJECT+':abc'),'sample-a_abc.json');
 // The list of acknowledgements grows with the production, so it is read further than the others, and still not without end.
 {const long=new Dir('tsdpl'),many=long.add(new Dir('seen')),other=long.add(new Dir('accounts'));for(let i=0;i<5200;i++){many.add(new File('a'+i+'.json','{}'));if(i<2100)other.add(new File('b'+i+'.json','{}'));}const b=folderAdapter(long);assert.equal((await b.listSeen()).length,5000);assert.equal((await b.listReadings()).length,2000);}
 // RELEASE 20. A shot card is read from its packet folder as a candidate is. The spend guard's state file and the questions a session left are read, and
 // that is all the adapter can do with either: it has no way to write, list or remove anything under guard, or to write or remove a question.
 packetDir.add(new File('CARD.json','{"c":1}'));assert.deepEqual(await a.openPacketFile('I-w_reference','0123456789ab','CARD.json',100),{size:7,bytes:enc('{"c":1}')});packetDir.items.delete('CARD.json');
 assert.equal(await a.openGuardState(100),null,'A folder with no guard has no state file');const guardDir=root.add(new Dir('guard'));assert.equal(await a.openGuardState(100),null);guardDir.add(new File('STATE.json','{"g":1}'));guardDir.add(new File('LEDGER.jsonl','{"tool":"x"}'));
 assert.deepEqual(await a.openGuardState(100),{size:7,bytes:enc('{"g":1}')});assert.deepEqual(await a.openGuardState(3),{size:7,bytes:null});
 assert.deepEqual(await a.listAsks(),[]);const asksDir=root.add(new Dir('asks')),askFile=uuid()+'.json';asksDir.add(new File(askFile,'{"q":1}'));asksDir.add(new Dir('nested'));
 assert.deepEqual(kinds(await a.listAsks()).sort(),[askFile+':file','nested:folder'].sort());assert.deepEqual(await a.openAsk(askFile,100),{size:7,bytes:enc('{"q":1}')});assert.deepEqual(await a.openAsk(askFile,3),{size:7,bytes:null});assert.equal(await a.openAsk(uuid()+'.json',100),null);
 assert.deepEqual(Object.keys(a).filter(key=>/ask|guard/i.test(key)).sort(),['listAsks','openAsk','openGuardState'],'The adapter can do more to a question or to the guard than read');assert.ok(NAMES.ask.test(askFile)&&!NAMES.ask.test('review.json')&&NAMES.shot.test('I-w')&&!NAMES.shot.test('I-w:reference'));
 assert.deepEqual(asked.filter(x=>x[0]==='file'&&/LEDGER/.test(x[1])),[],'The guard\'s log was asked for');
 // A name that is not one of the folder's own never reaches the browser.
 const before=asked.length,call=async work=>{try{await work();}catch(error){return error;}return null;};
 for(const work of [()=>a.listOutbox('..'),()=>a.listOutbox('tmp'),()=>a.listOutbox('I-w_reference/..'),()=>a.listPacket('I-w_reference','..'),()=>a.listPacket('I-w_reference','a/b'),()=>a.listPacket('..','0123456789ab'),()=>a.openPacketFile('I-w_reference','0123456789ab','../../GATE.json',9),()=>a.openPacketFile('I-w_reference','0123456789ab','GATE.json',9),()=>a.openPacketFile('I-w_reference','.hidden','CANDIDATE.json',9),
  ()=>a.writeReply('I-w_reference','0123456789ab','GATE.json','x'),()=>a.writeReply('I-w_reference','0123456789ab','CANDIDATE.json','x'),()=>a.writeReply('I-w_reference','..','REFUSAL.json','x'),()=>a.writeReply('../requests','0123456789ab','REFUSAL.json','x'),()=>a.openRequest('../GATE.json',9),()=>a.removeRequest('../GATE.json'),()=>a.removeRequest('GATE.json'),()=>a.removeRequest('review-'+uuid()+'.json'),()=>a.openReading('../x.json',9),()=>a.openReading('Producer.json',9),()=>a.openSeen('../GATE.json',9),()=>a.openSeen(PROJECT+':'+uuid()+'.json',9),()=>a.openSeen('a b.json',9),()=>a.openSeen('.json',9),()=>a.openSeen('nested/x.json',9),()=>a.openSeen(ackFile+'.bak',9),
  ()=>a.openAsk('../GATE.json',9),()=>a.openAsk('review.json',9),()=>a.openAsk(askFile+'.bak',9),()=>a.openAsk('nested/'+askFile,9),()=>a.openAsk(askFile.toUpperCase(),9),()=>a.openPacketFile('I-w_reference','0123456789ab','card.json',9),()=>a.openPacketFile('I-w_reference','0123456789ab','LEDGER.jsonl',9),()=>a.openPacketFile('I-w_reference','0123456789ab','STATE.json',9)]){const error=await call(work);assert.ok(error&&/not part of the tsdpl folder/.test(error.message),String(work));}
 assert.deepEqual(asked.slice(before),[],'A refused name reached the browser');assert.equal(dec(root.items.get('GATE.json').bytes),'{"new":true}\n');
 // A folder that turns out to sit somewhere else, as a link would, is refused when the browser says where it is.
 const elsewhere=new Dir('elsewhere'),far=elsewhere.add(new Dir('fedcba987654'));far.add(new File('CANDIDATE.json','{}'));const linked=step.add(new Dir('fedcba987654'));linked.target=far;
 await assert.rejects(a.listPacket('I-w_reference','fedcba987654'),/not part of the tsdpl folder/);await assert.rejects(a.writeReply('I-w_reference','fedcba987654','REFUSAL.json','x'),/not part of the tsdpl folder/);assert.equal(far.items.has('REFUSAL.json'),false);
 // MODELLING ENDS HERE. The handles above can be told apart by where they sit, which no browser offers: a browser's resolve() answers with the very names that
 // were walked. With handles as a browser gives them, a packet folder that is a link is walked like any other and a reply written into it lands where the link
 // points. So "a link is passed over" is the browser's doing and is not something this adapter can add. What the adapter still holds is everything else here:
 // only the folder's own names are ever asked for, and the only files it creates are GATE.json at the top and the two replies in a packet folder.
 {const likeBrowser=(dir,walked=[])=>new Proxy(dir,{get(target,key){if(key==='getDirectoryHandle')return async(name,options)=>likeBrowser(await target.getDirectoryHandle(name,options),[...walked,name]);if(key==='resolve')return async handle=>handle.walked??null;if(key==='walked')return walked;const value=target[key];return typeof value==='function'?value.bind(target):value;}});
  const b=folderAdapter(likeBrowser(root));assert.deepEqual(kinds(await b.listPacket('I-w_reference','0123456789ab')).length,3);
  assert.deepEqual(kinds(await b.listPacket('I-w_reference','fedcba987654')),['CANDIDATE.json:file'],'With a browser\'s own resolve the link is walked');await b.writeReply('I-w_reference','fedcba987654','REFUSAL.json','{"through":"the link"}\n');assert.equal(far.items.has('REFUSAL.json'),true,'and the reply lands where it points');far.items.delete('REFUSAL.json');
  for(const work of [()=>b.listPacket('I-w_reference','..'),()=>b.listOutbox('../requests'),()=>b.writeReply('I-w_reference','fedcba987654','GATE.json','x'),()=>b.writeReply('I-w_reference','fedcba987654','secret.json','x'),()=>b.openPacketFile('I-w_reference','fedcba987654','../../GATE.json',9)]){const error=await call(work);assert.ok(error&&/not part of the tsdpl folder/.test(error.message),String(work));}
  assert.deepEqual([...far.items.keys()],['CANDIDATE.json']);}
 // Every name the adapter did ask the browser for is one of its own.
 for(const [op,name] of asked)if(op==='dir'||op==='file'||op==='remove')assert.match(name,/^(?:outbox|requests|accounts|seen|guard|asks|GATE\.json|CANDIDATE\.json|CARD\.json|STATE\.json|RECEIPT\.json|REFUSAL\.json|I-w_reference|music|0123456789ab|fedcba987654|[a-f0-9]{64}\.png|fresh-[0-9a-f-]{36}\.json|producer\.json|(?:sample-a_)?[0-9a-f-]{36}\.json)$/,op+' '+name);
 assert.deepEqual(asked.filter(x=>x[0]==='createWritable').map(x=>x[1]).filter(name=>!['GATE.json','RECEIPT.json','REFUSAL.json'].includes(name)),[],'The adapter wrote a file that is neither the gate nor a reply');
 assert.ok(NAMES.step_folder.test('I-w_reference')&&!NAMES.step_folder.test('I_w_reference')&&!NAMES.packet_folder.test('0123456789AB'));
 console.log('PASS: the browser adapter takes only a folder named tsdpl, writes the gate through a swap-on-close write, never creates a folder for a reply, lists and reads the acknowledgements and the questions a session leaves and can do nothing else to them, reads a shot card from its packet folder and the one state file of the spend guard and never its log, refuses every name that is not the folder\'s own before the browser is asked, and refuses a folder that sits outside the one it was given when the handle can tell (a browser\'s cannot: with handles as a browser gives them a link is walked, and only the name rules remain)');
}

// 13. The screen, drawn without a browser: every word a session or the Site wrote is text, and the three status lines read as agreed.
{
 const ts=(await import('typescript')).default,{tsModuleUrl}=await import('../scripts/production-line/load-ts.mjs'),{createElement}=await import('react'),{renderToStaticMarkup}=await import('react-dom/server');
 const clientPath=path.join(repo,'app/production-line/relay/relay-client.tsx'),code=ts.transpileModule(fs.readFileSync(clientPath,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const linked=code.replace(/(\bfrom\s*)(['"])([^'"]+)\2/g,(_,keyword,quote,spec)=>keyword+JSON.stringify(spec.startsWith('.')?tsModuleUrl(path.resolve(path.dirname(clientPath),spec)+'.ts'):import.meta.resolve(spec)));
 const {RelayScreen,relayStatus,guardLine}=await import('data:text/javascript;base64,'+Buffer.from(linked).toString('base64'));
 const at=Date.parse('2026-10-08T14:42:20.000Z'),actions={choose(){},allow(){},unbind(){},pause(){},awake(){},hover(){},drop(){}},draw=state=>renderToStaticMarkup(createElement(RelayScreen,{state,actions}));
 const event=(kind,title,detail,link=null)=>({at:at-1000,kind,step:'I-w:clip',title,detail,link}),view=(more={})=>({project_id:PROJECT,busy:false,cycles:9,last_cycle_at:at-2000,carried_at:at-12000,problem:null,waiting:0,front:0,doing:null,delivery:{reported_revision:null,reported_at:null,off:false},gate:{written_at:at-12000,read_at:at-60000,line_revision:57,stage:'review',waiting_on_owner:2,readable:true},guard:null,pulse_at:at-2000,events:[],...more});
 const calm={restarts:0,restarted_at:null,why:'',reloading:false,reloaded_at:null,stuck:false};
 const base={projectId:PROJECT,title:'Sample A',supported:true,folder:{name:'tsdpl',bound_at:iso(at-3600000)},permission:'granted',paused:false,elsewhere:false,view:view(),slept:null,note:'',now:at,origin:ORIGIN,over:false};
 // The status line, in the words agreed.
 assert.equal(relayStatus(base).text,'Relay on this Mac · carried 12 s ago');assert.equal(relayStatus(base).moving,true);
 assert.equal(relayStatus({...base,folder:null,permission:null,view:null}).text,'Waiting for the folder');assert.equal(relayStatus({...base,permission:'prompt'}).text,'Waiting for the folder');assert.equal(relayStatus({...base,view:view({problem:{kind:'folder',text:'x'}})}).text,'Waiting for the folder');
 for(const down of [{paused:true},{elsewhere:true},{supported:false},{view:view({problem:{kind:'signed_out',text:'x'}})},{view:view({problem:{kind:'unreachable',text:'x'}})},{view:view({problem:{kind:'closed',text:'x'}})}]){const status=relayStatus({...base,...down});assert.equal(status.text,'No relay · nothing is moving');assert.equal(status.moving,false);}
 assert.equal(relayStatus({...base,view:null}).text,'Relay on this Mac · starting');
 // A file on its way is said, however long it takes. With nothing on its way, no answer from the Site for over a minute reads as nothing moving.
 assert.deepEqual(relayStatus({...base,view:view({carried_at:at-48000,doing:{what:'placing',name:'take 1.mp4',since:at-48000}})}),{moving:true,text:'Relay on this Mac · placing a file · 48 s',lead:'Relay on this Mac',rest:' · placing a file · 48 s'});assert.equal(relayStatus({...base,view:view({carried_at:at-400000,doing:{what:'placing',name:'x',since:at-400000}})}).text,'Relay on this Mac · placing a file · 7 min');
 assert.equal(relayStatus({...base,view:view({carried_at:at-60000})}).text,'Relay on this Mac · carried 60 s ago');assert.deepEqual(relayStatus({...base,view:view({carried_at:at-61000})}),{moving:false,text:'No relay · nothing is moving',lead:'No relay',rest:' · nothing is moving'});
 assert.equal(relayStatus({...base,paused:true,view:view({doing:{what:'placing',name:'x',since:at}})}).text,'No relay · nothing is moving');assert.match(draw(base),/Relay on this Mac<span class="lg-word"> · carried 12 s ago<\/span>/);
 // A browser that cannot be given a folder is told so, and is offered nothing that could pretend to work.
 const unsupported=draw({...base,supported:false,folder:null,permission:null,view:null});assert.match(unsupported,/The relay needs Chrome or Edge on this Mac\./);assert.doesNotMatch(unsupported,/<button|Choose the tsdpl folder|lg-bar/);
 // Hostile words in every place session or Site text can reach the screen.
 const evil=['<script>alert(1)</script>','<img src=x onerror=alert(2)>','"><svg onload=alert(3)>','</p><iframe src=javascript:alert(4)>','&lt;b&gt;'],links=['javascript:alert(5)','http://127.0.0.1:8787.evil.example/production-line?x=1','//evil.example/production-line?x=1','data:text/html,<script>alert(6)</script>',ORIGIN+'/api/production-line?project_id=x',ORIGIN+'/production-line/../api/state'];
 const hostile=draw({...base,title:evil[0],note:evil[1],slept:{ms:120000,until:at},view:view({problem:{kind:'site',text:evil[2]},watch:{...calm,restarts:1,restarted_at:at-3000,why:evil[3]},events:[...evil.map((words,i)=>event(['placed','refused_by_app','refused_here','withdrawn','reading'][i],words,evil,links[i])),...evil.map((words,i)=>event(['seen','seen_refused','delivery','reading_refused','ignored'][i],words,evil,links[i])),...evil.map((words,i)=>event(['card','beside','ask','ask_refused','watch'][i],words,evil,links[i])),event('placed','real.png',['2.0 MB'],ORIGIN+'/production-line?project_id=sample-a&step=I-w%3Aclip&v=00000000-0000-4000-8000-000000000031')]})});
 assert.doesNotMatch(hostile,/<script|<img|<iframe|<svg onload|<[^>]*\son\w+\s*=/i,'Session text reached the page as markup');assert.ok(hostile.includes('&lt;script&gt;alert(1)&lt;/script&gt;')&&hostile.includes('&lt;img src=x onerror=alert(2)&gt;')&&hostile.includes('&amp;lt;b&amp;gt;'));
 // The only links are this Site's own review addresses: the production line, this page, and a version the relay placed.
 const hrefs=[...hostile.matchAll(/href="([^"]*)"/g)].map(m=>m[1].replaceAll('&amp;','&'));assert.ok(hrefs.length>=3);
 for(const href of hrefs)assert.ok(href==='/production-line?project_id='+PROJECT||href==='/production-line/relay?project_id='+PROJECT||href==='/production-line/relay'||href.startsWith(ORIGIN+'/production-line?project_id='),'A link the relay did not build: '+href);
 assert.equal(hrefs.filter(href=>href.startsWith(ORIGIN)).length,1);
 // One white button at most on any state of the screen, and a clear way to pause while it runs.
 const states=[base,{...base,paused:true},{...base,folder:null,permission:null,view:null},{...base,permission:'prompt',view:null},{...base,elsewhere:true},{...base,view:view({problem:{kind:'signed_out',text:'The Site asked for sign-in again. Reload this window and sign in.'}})},{...base,view:view({gate:{written_at:at,read_at:at,line_revision:null,stage:null,waiting_on_owner:0,readable:false}})}];
 for(const state of states)assert.ok(draw(state).split('lg-btn--primary').length-1<=1);
 assert.match(draw(base),/<span>Pause<\/span>/);assert.match(draw({...base,paused:true}),/<span>Resume<\/span>/);assert.match(draw({...base,folder:null,permission:null,view:null}),/Choose the tsdpl folder/);assert.match(draw({...base,permission:'prompt',view:null}),/Allow this folder again/);
 // A file that waits for the window to be in front is said in plain words at the top, and not while the relay is paused or another window carries.
 assert.match(draw({...base,view:view({front:1})}),/<b>One file is waiting for this window to be in front\.<\/b> The length of that kind of file can be read only while this window is showing\. Keep it in front for a few seconds and the file goes up by itself\./);assert.match(draw({...base,view:view({front:3})}),/<b>3 files are waiting for this window to be in front\.<\/b>[^<]*they go up by themselves\./);
 for(const quiet of [base,{...base,view:view({front:2}),paused:true},{...base,view:view({front:2}),elsewhere:true},{...base,view:null}])assert.doesNotMatch(draw(quiet),/waiting for this window to be in front/);
 // The window says how soon his own acts reach the session: at its next check, which is the pace the core keeps (one check a turn).
 assert.match(draw(base),/A decision, a hold or a spending cap of yours reaches the session at this window’s next check, within a few seconds while it stays open\./);assert.ok(RELAY.probe_ms<=5000);
 // Delivery, in this window: it says the review screen will tell him, says when this revision was reported, and claims nothing before the Site took the report.
 assert.match(draw(base),/Your review screen then says when the decision is in the folder and when the session has read it\./);
 assert.match(draw({...base,view:view({delivery:{reported_revision:57,reported_at:at-9000,off:false}})}),/Your review screen was told at 10:42:11\sAM that this revision is in the folder\./);
 for(const delivery of [{reported_revision:null,reported_at:null,off:false},{reported_revision:56,reported_at:at-90000,off:false},{reported_revision:58,reported_at:at,off:false}])assert.doesNotMatch(draw({...base,view:view({delivery})}),/was told at|does not take delivery reports/);
 assert.doesNotMatch(draw({...base,view:view({delivery:{reported_revision:57,reported_at:at,off:false},gate:{written_at:at,read_at:at,line_revision:null,stage:null,waiting_on_owner:0,readable:false}})}),/was told at/,'A file that opens nothing is never said to be delivered');
 assert.match(draw({...base,view:view({delivery:{reported_revision:null,reported_at:null,off:true}})}),/This Site does not take delivery reports yet, so your review screen cannot say that a decision reached this folder\. This window asks again every four minutes\. Reload this window to ask at once\./);
 {const told=draw({...base,view:view({events:[{at:at-4000,kind:'seen',step:'I-w:reference',title:'The session\'s tool read your decision',detail:[],link:null}]})});assert.match(told,/Also from this folder/);assert.match(told,/The session&#x27;s tool read your decision/);assert.match(told,/I-w:reference/);}
 assert.match(draw(states.at(-1)),/A file that opens nothing was written/);assert.match(draw({...base,slept:{ms:252000,until:at}}),/This window was asleep for 4 min/);
 // RELEASE 20. A shot card is listed with what was placed for him, with its link. A take held back under his gate, a question and what the watch did are listed with the rest.
 {const cardLink=ORIGIN+'/production-line?project_id=sample-a&step=I-w%3Areference',drawn=draw({...base,view:view({events:[{at:at-9000,kind:'card',step:'I-w:reference',title:'Shot card v2 for I-w',detail:['Free. It waits on you, and no still is bought for this shot until you have approved it.'],link:cardLink},{at:at-8000,kind:'beside',step:'I-w:reference',title:'take 2.png',detail:['Held back under your likeness gate. It is stored beside its step as evidence and does not wait on you.','2.0 MB'],link:null},{at:at-7000,kind:'ask',step:'music',title:'A question from the session is on your screen',detail:['Keep the sign?','Keep · Lose'],link:ORIGIN+'/production-line?project_id=sample-a&step=music'}]})});
  const [placedPart,otherPart]=[drawn.slice(drawn.indexOf('aria-label="Placed for your review"'),drawn.indexOf('aria-label="Also from this folder"')),drawn.slice(drawn.indexOf('aria-label="Also from this folder"'))];
  assert.match(placedPart,/Shot card v2 for I-w/);assert.ok(placedPart.includes('href="'+cardLink.replaceAll('&','&amp;')+'"'));assert.doesNotMatch(placedPart,/take 2\.png|A question from the session/);assert.match(otherPart,/take 2\.png/);assert.match(otherPart,/Held back under your likeness gate/);assert.match(otherPart,/A question from the session is on your screen/);assert.match(otherPart,/Keep the sign\?/);}
 // The Claude Code hook report names its source and never claims Codex protection, in all four states; no report appears before the first check.
 assert.equal(guardLine(null,at),'');assert.equal(guardLine(undefined,at),'');
 assert.equal(guardLine({word:'on',last_run_at:at-40000},at),'Claude Code hook reported on in this folder. It last ran 40 s ago. Codex protection is unavailable.');assert.equal(guardLine({word:'watch',last_run_at:at-40000},at),'Claude Code hook reported watching in this folder, and refusing nothing. It last ran 40 s ago. Codex protection is unavailable.');
 assert.equal(guardLine({word:'idle',last_run_at:at-3*3600000},at),'Claude Code hook quiet. It last ran 3 h ago. The Claude Code session may be closed. Codex protection is unavailable.');assert.equal(guardLine({word:'none',last_run_at:null},at),'No Claude Code hook reported in this folder. Codex protection is unavailable.');
 assert.match(draw({...base,view:view({guard:{word:'on',last_run_at:at-40000}})}),/<p class="relay-dim relay-guard">Claude Code hook reported on in this folder\. It last ran 40 s ago\. Codex protection is unavailable\.<\/p>/);assert.doesNotMatch(draw(base),/relay-guard/);assert.doesNotMatch(draw({...base,view:view({guard:{word:'on',last_run_at:at},gate:{written_at:at,read_at:at,line_revision:null,stage:null,waiting_on_owner:0,readable:false}})}),/relay-guard/);
 // THE WATCH, in the window. Started again: said with the time and the reason until a turn finishes. Reloading: said before the window goes. After its own
 // reload: said with the time until he closes the line. Still stopping after that: said as a fault of its own, with the one button that reloads by hand.
 for(const still of [base,{...base,view:view({watch:calm})}])assert.doesNotMatch(draw(still),/started again|reloading itself|reloaded itself|keeps stopping/);
 assert.match(draw({...base,view:view({watch:{...calm,restarts:1,restarted_at:at-3000,why:'No turn of the relay finished, and nothing inside it moved, for 45 s.'}})}),/<b>The relay had stopped and was started again at 10:42:17\sAM\.<\/b> No turn of the relay finished, and nothing inside it moved, for 45 s\. Nothing is sent a second time\./);
 assert.match(draw({...base,view:view({watch:{...calm,restarts:4,restarted_at:at,why:'x',reloading:true}})}),/<b>The relay stopped 3 times in a row, so this window is reloading itself\.<\/b> Nothing you did is lost\./);
 {const after=draw({...base,view:view({watch:{...calm,reloaded_at:at-60000}})},),told=draw({...base,told:true,view:view({watch:{...calm,reloaded_at:at-60000}})});assert.match(after,/<b>This window reloaded itself at 10:41:20\sAM\.<\/b> The relay had stopped 3 times in a row, and starting it again from inside the window had not cured it\. Nothing was sent twice\./);assert.doesNotMatch(told,/reloaded itself/);}
 {const stuck=draw({...base,view:view({watch:{...calm,restarts:5,restarted_at:at,why:'x',stuck:true,reloaded_at:at-600000}})});assert.match(stuck,/<b>The relay keeps stopping\.<\/b> This window reloaded itself at 10:32:20\sAM and that did not cure it\. Reload it by hand, and check that it may still use the folder\. The session is held while nothing is carried\./);assert.match(stuck,/<span>Reload this window<\/span>/);assert.doesNotMatch(stuck,/started again at/);assert.ok(stuck.split('lg-btn--primary').length-1<=1);
  assert.doesNotMatch(draw({...base,paused:true,view:view({watch:{...calm,restarts:5,restarted_at:at,why:'x',stuck:true}})}),/keeps stopping|started again/);}
 console.log('PASS: the relay screen draws the three agreed status lines, offers nothing where the browser cannot be given a folder, shows hostile session text as text in every place it can appear, links only to this Site\'s own review addresses, says when a revision was reported as carried and when the session read a decision, claiming neither before it is so, lists a shot card with what was placed for him and a held-back take with the rest, says of the spend guard what the folder\'s own state file says, and says when the watch started the relay again, reloaded the window or found that neither cured it');
}

// 14. The length of a clip or a sound, read from its own bytes, so a relay window that sits behind another tab can still place it.
{
 const {movieLength,waveLength,lengthFromBytes,measureLength,mp3Holds,sourceOf,DECODE_LIMIT_BYTES,MAX_LENGTH_MS}=await importTs(path.join(repo,'app/production-line/relay/media-length.ts'));
 const cat=(...parts)=>new Uint8Array(Buffer.concat(parts.map(part=>Buffer.from(part)))),u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n>>>0);return b;},u64=n=>{const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(n));return b;},le32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n>>>0);return b;},le16=n=>{const b=Buffer.alloc(2);b.writeUInt16LE(n);return b;};
 // Small real files, built here box by box and chunk by chunk as a muxer writes them.
 const box=(name,...parts)=>{const body=cat(...parts);return cat(u32(body.length+8),Buffer.from(name,'latin1'),body);},wideBox=(name,...parts)=>{const body=cat(...parts);return cat(u32(1),Buffer.from(name,'latin1'),u64(body.length+16),body);};
 const mvhd0=(scale,units)=>box('mvhd',u32(0),u32(0xd0d0d0d0),u32(0xd0d0d0d1),u32(scale),u32(units),Buffer.alloc(80)),mvhd1=(scale,units)=>box('mvhd',u32(0x01000000),u64(3),u64(4),u32(scale),u64(units),Buffer.alloc(80));
 const ftyp=box('ftyp',Buffer.from('isom\0\0\x02\0isomiso2avc1mp41','latin1')),track=box('trak',box('tkhd',Buffer.alloc(84)),box('mdia',Buffer.alloc(300))),mdat=box('mdat',Buffer.from('SYNTHETIC media for the relay test '.repeat(40)));
 const length=(bytes,mime)=>lengthFromBytes(sourceOf(bytes),mime);
 // The movie header first, as a file made for the web has it; then last, after all the media, as an encoder writes it by default.
 assert.equal(await length(cat(ftyp,box('moov',mvhd0(1000,5120),track),mdat),'video/mp4'),5120);assert.equal(await length(cat(ftyp,box('free'),mdat,box('moov',mvhd0(1000,5120),track)),'video/mp4'),5120);
 // Other clocks, and rounding to the whole millisecond as the review page's player is rounded.
 assert.equal(await length(cat(ftyp,box('moov',mvhd0(600,2700))),'video/mp4'),4500);assert.equal(await length(cat(ftyp,box('moov',mvhd0(90000,288721))),'video/mp4'),3208);assert.equal(await length(cat(ftyp,box('moov',mvhd0(44100,121275))),'audio/mp4'),2750);
 // The longer form of the header, and a header that is not the first thing in its box.
 assert.equal(await length(cat(ftyp,mdat,box('moov',box('udta',Buffer.alloc(40)),mvhd1(90000,675000),track)),'video/mp4'),7500);assert.equal(await length(cat(ftyp,box('moov',mvhd1(1000,2**33))),'video/mp4'),null,'Longer than four hours is no length');assert.equal(await length(cat(ftyp,box('moov',mvhd1(1000,MAX_LENGTH_MS))),'video/mp4'),MAX_LENGTH_MS);
 // A QuickTime file: no brand box, a filler box, the media and then the movie box.
 assert.equal(await length(cat(box('wide'),mdat,box('moov',mvhd0(600,1800),track)),'video/quicktime'),3000);
 assert.equal(await length(cat(ftyp,wideBox('mdat',Buffer.alloc(300,9)),wideBox('moov',mvhd0(1000,5120),track)),'video/mp4'),5120,'Boxes sized in eight bytes, the movie box among them');
 // A box whose size takes eight bytes, in a file far larger than could be held in memory: only the few bytes of each header are asked for.
 {const head=cat(ftyp,u32(1),Buffer.from('mdat','latin1'),u64(6*2**30)),tailAt=ftyp.length+6*2**30,tail=box('moov',mvhd0(1000,61500),track),asked=[];
  const sparse={size:tailAt+tail.length,read(start,end){asked.push(end-start);const out=new Uint8Array(end-start);for(let i=0;i<out.length;i++){const at=start+i;out[i]=at<head.length?head[at]:at>=tailAt?tail[at-tailAt]:0;}return out;}};
  assert.equal(await movieLength(sparse),61500);assert.ok(asked.length<=8&&Math.max(...asked)<=16&&asked.reduce((a,b)=>a+b,0)<100,'The reader asked for '+asked.join('+')+' bytes of a 6 GB file');
  // The same through a source that answers later, as a file in the browser does.
  assert.equal(await movieLength({size:sparse.size,read:async(a,b)=>sparse.read(a,b)}),61500);}
 // Headers that do not state a length are not guessed at: a file written in fragments, an unknown length, no clock, a form this reader does not know.
 for(const [what,bytes] of [['a length of nothing',cat(ftyp,box('moov',mvhd0(1000,0),box('mvex',Buffer.alloc(16))))],['a length of all ones',cat(ftyp,box('moov',mvhd0(1000,0xffffffff)))],['a long length of all ones',cat(ftyp,box('moov',mvhd1(1000,0xffffffffffffffffn)))],['no clock',cat(ftyp,box('moov',mvhd0(0,5000)))],['a third form',cat(ftyp,box('moov',box('mvhd',u32(0x02000000),Buffer.alloc(96))))],['a header cut short',cat(ftyp,box('moov',box('mvhd',u32(0),u32(1),u32(2),u32(1000))))],
  ['no movie box',cat(ftyp,mdat)],['no header in the movie box',cat(ftyp,box('moov',track))],['a box that runs past the end',cat(ftyp,u32(5000),Buffer.from('moov','latin1'),mvhd0(1000,5000))],['a box smaller than its own lead',cat(ftyp,u32(4),Buffer.from('moov','latin1'),mvhd0(1000,5000))],['a file cut off inside the movie box',cat(ftyp,box('moov',mvhd0(1000,5000))).slice(0,ftyp.length+20)],['a box that runs to the end before the movie box',cat(ftyp,u32(0),Buffer.from('mdat','latin1'),Buffer.alloc(64),box('moov',mvhd0(1000,5000)))],['nothing',new Uint8Array(0)],['seven bytes',new Uint8Array(7)],['a still',PNG]])
  assert.equal(await length(bytes,'video/mp4'),null,what);
 // A file written in fragments whose movie box holds its first samples. The header then states the length of that first piece and no more, and a box
 // named mvex says the rest follows in pieces. That is no length: ffmpeg writes such a file with frag_keyframe, and Chrome's player reads the whole.
 const mvex=box('mvex',box('mehd',u32(0),u32(5083)),box('trex',Buffer.alloc(24))),moof=box('moof',box('mfhd',u32(0),u32(1)),box('traf',Buffer.alloc(40)));
 for(const [what,bytes] of [['the mvex box after the tracks',cat(ftyp,box('moov',mvhd0(1000,1013),track,mvex),moof,mdat)],['the mvex box before the header',cat(ftyp,box('moov',mvex,mvhd0(1000,1013),track),moof,mdat)],['the long form of the header',cat(ftyp,box('moov',mvhd1(1000,1013),track,mvex),moof,mdat)],
  ['the movie box at the end',cat(ftyp,mdat,box('moov',mvhd0(1000,1013),track,mvex))],['a QuickTime file',cat(box('wide'),mdat,box('moov',mvhd0(600,608),track,mvex))],['an mvex box sized in eight bytes',cat(ftyp,box('moov',mvhd0(1000,1013),track,wideBox('mvex',Buffer.alloc(16))),mdat)]])
  for(const mime of ['video/mp4','video/quicktime','audio/mp4'])assert.equal(await length(bytes,mime),null,what+', read as '+mime);
 // A movie box that cannot be walked to its end says nothing either: the box that says "in pieces" could sit behind the one that cannot be read.
 for(const [what,bytes] of [['a box smaller than its own lead after the header',cat(ftyp,box('moov',mvhd0(1000,5120),u32(4),Buffer.from('trak','latin1'),Buffer.alloc(40)))],['a box that runs past the movie box after the header',cat(ftyp,box('moov',mvhd0(1000,5120),u32(9000),Buffer.from('trak','latin1'),Buffer.alloc(40)))]])assert.equal(await length(bytes,'video/mp4'),null,what);
 // A few bytes of padding at the end of the movie box are no box and change nothing, and a box that only bears a name like it is not it.
 assert.equal(await length(cat(ftyp,box('moov',mvhd0(1000,5120),track,Buffer.alloc(5))),'video/mp4'),5120);assert.equal(await length(cat(ftyp,box('moov',mvhd0(1000,5120),track,box('udta',Buffer.from('mvex mvex mvex','latin1')))),'video/mp4'),5120);
 // WAV: the format chunk, anything in between, and the data chunk.
 const chunk=(name,body)=>cat(Buffer.from(name,'latin1'),le32(body.length),body,Buffer.alloc(body.length%2)),fmt=(kind,channels,rate,bits,more=Buffer.alloc(0))=>chunk('fmt ',cat(le16(kind),le16(channels),le32(rate),le32(rate*channels*bits/8),le16(channels*bits/8),le16(bits),more));
 const riff=(...chunks)=>{const body=cat(Buffer.from('WAVE','latin1'),...chunks);return cat(Buffer.from('RIFF','latin1'),le32(body.length),body);},sound=bytes=>chunk('data',Buffer.alloc(bytes,1));
 assert.equal(await length(riff(fmt(1,2,44100,16),sound(264600)),'audio/wav'),1500);assert.equal(await length(riff(fmt(1,1,8000,8),chunk('LIST',Buffer.from('INFOICMT\x05\0\0\0note\0\0','latin1')),sound(12000)),'audio/wav'),1500,'A chunk between the format and the sound is stepped over, with its padding byte');
 assert.equal(await length(riff(fmt(3,1,48000,32),sound(48000*4*2)),'audio/wav'),2000);assert.equal(await length(riff(fmt(0xfffe,2,48000,24,cat(le16(22),le16(24),le32(3),le16(1),Buffer.alloc(14))),sound(48000*6)),'audio/wav'),1000,'The extensible form names its kind of sound further in');
 // A file written as a stream states a size it could not know, and a file cut short states more than it holds: the sound runs to the end of the file.
 {const streamed=riff(fmt(1,1,44100,16),sound(88200));streamed.set(le32(0xffffffff),streamed.length-88200-4);assert.equal(await length(streamed,'audio/wav'),1000);assert.equal(await length(riff(fmt(1,1,44100,16),sound(88200)).slice(0,-44100),'audio/wav'),500);}
 for(const [what,bytes] of [['compressed sound',riff(fmt(2,1,22050,4),sound(4000))],['no format chunk',riff(sound(4000))],['no sound',riff(fmt(1,1,8000,8))],['an empty sound',riff(fmt(1,1,8000,8),sound(0))],['no clock',riff(fmt(1,1,0,8),sound(4000))],['the 64-bit form',cat(Buffer.from('RF64','latin1'),riff(fmt(1,1,8000,8),sound(4000)).slice(4))],['a format chunk cut short',riff(chunk('fmt ',Buffer.alloc(8)),sound(4000))],['a movie',cat(ftyp,box('moov',mvhd0(1000,5000)))]])
  assert.equal(await length(bytes,'audio/wav'),null,what);
 assert.equal(await waveLength(sourceOf(riff(fmt(1,1,8000,8),sound(12000)))),1500);
 // A format chunk whose block align is not its channels times the bytes of one sample. Chrome's player works the length out from the channels and the sample
 // size, so a length taken from the block align would be another length: 20 seconds where the player says 5, for 16-bit stereo with a block align of 1. That is no length.
 const fmtAs=(kind,channels,rate,bits,align)=>chunk('fmt ',cat(le16(kind),le16(channels),le32(rate),le32(rate*align),le16(align),le16(bits)));
 for(const [what,format,bytes] of [['a block align of 1 for 16-bit stereo',fmtAs(1,2,44100,16,1),882000],['a block align of 8 for 16-bit stereo',fmtAs(1,2,44100,16,8),882000],['a block align of 2 for 32-bit float',fmtAs(3,1,48000,32,2),96000],['a block align of 1 for mu-law stereo',fmtAs(7,2,8000,8,1),8000],
  ['no channels',fmtAs(1,0,8000,8,1),8000],['samples of no size',fmtAs(1,1,8000,0,1),8000],['samples of 12 bits',fmtAs(1,1,8000,12,2),8000],['a block align of nothing',fmtAs(1,1,8000,8,0),8000]])assert.equal(await length(riff(format,sound(bytes)),'audio/wav'),null,what);
 assert.equal(await length(riff(fmtAs(1,2,44100,16,4),sound(882000)),'audio/wav'),5000);assert.equal(await length(riff(fmtAs(6,1,8000,8,1),sound(12000)),'audio/wav'),1500,'A-law keeps one byte to a sample');
 // Each reader is asked only for the kinds of file it reads. Everything else is not known from the bytes.
 const clip=cat(ftyp,box('moov',mvhd0(1000,5120)),mdat),wave=riff(fmt(1,2,44100,16),sound(264600));
 for(const mime of ['audio/mpeg','audio/ogg','video/webm','audio/webm','image/png','text/plain',''])assert.equal(await length(clip,mime),null,mime);assert.equal(await length(wave,'video/mp4'),null);assert.equal(await length(clip,'video/quicktime'),5120);
 // Whatever the bytes are, a reader answers a whole number of milliseconds or null, and never reads far or throws.
 {const rand=seeded(41);for(let i=0;i<600;i++){const size=Math.floor(rand()*160),junk=new Uint8Array(size).map(()=>Math.floor(rand()*256)),lead=rand()<.5?cat(u32(Math.floor(rand()*64)),Buffer.from(rand()<.5?'moov':'ftyp','latin1'),u32(Math.floor(rand()*40)),Buffer.from('mvhd','latin1')):Buffer.from(rand()<.5?'RIFF\x40\0\0\0WAVEfmt \x10\0\0\0':'RIFF\0\0\0\0WAVEdata','latin1'),bytes=cat(lead,junk);let reads=0;
   for(const mime of ['video/mp4','audio/wav']){const out=await lengthFromBytes({size:bytes.length,read:(a,b)=>{reads++;assert.ok(a>=0&&b<=bytes.length&&b-a<=32);return bytes.subarray(a,b);}},mime);assert.ok(out===null||(Number.isSafeInteger(out)&&out>0&&out<=MAX_LENGTH_MS),'round '+i+': '+out);}
   assert.ok(reads<9000,'round '+i);}}
 // A source that fails is no length, and no error.
 assert.equal(await lengthFromBytes({size:5000,read:async()=>{throw new Error('gone');}},'video/mp4'),null);

 // HOW THE WINDOW MEASURES. The bytes first. The browser's own player only while the window is showing. Sound may be decoded behind another window.
 const calls=[],how=(visible,more={})=>({visible:()=>visible,element:async(bytes,mime)=>{calls.push('element '+mime);return 4200;},decode:async(bytes,mime)=>{calls.push('decode '+mime);return 2600;},...more}),webm=enc('SYNTHETIC webm'),ogg=enc('OggS SYNTHETIC');
 // Behind another window the bytes answer, and no player is asked.
 assert.equal(await measureLength(clip,'video/mp4',how(false)),5120);assert.equal(await measureLength(wave,'audio/wav',how(false)),1500);assert.deepEqual(calls,[],'A player was asked behind another window');
 // While the window is showing the player is asked first, whatever the bytes state: its length is the one the owner's own player gives on the review page.
 assert.equal(await measureLength(clip,'video/mp4',how(true)),4200);assert.equal(await measureLength(wave,'audio/wav',how(true)),4200);assert.equal(await measureLength(webm,'video/webm',how(true)),4200);assert.deepEqual(calls.splice(0),['element video/mp4','element audio/wav','element video/webm']);
 // The player's own answer is passed on, its error as the definite no. That holds for a file whose header states a length too: ProRes in a .mov, MPEG-4 Part 2 in an .mp4
 // and ALAC in an .m4a each state one and cannot be played, so a length from their bytes would place a file the owner cannot review.
 for(const [bytes,mime] of [[webm,'video/webm'],[clip,'video/mp4'],[clip,'video/quicktime'],[clip,'audio/mp4'],[wave,'audio/wav']])for(const answer of [null,'later','front'])assert.equal(await measureLength(bytes,mime,how(true,{element:async()=>answer})),answer,'The player\'s own answer for '+mime+' is passed on');
 // The fragmented file above: in front the player gives the whole length, and behind another window it waits for the front. It is never placed as 1013 ms.
 {const pieces=cat(ftyp,box('moov',mvhd0(1000,1013),track,mvex),moof,mdat),short=riff(fmtAs(1,2,44100,16,1),sound(882000));
  assert.equal(await measureLength(pieces,'video/mp4',how(true,{element:async()=>5083})),5083);assert.equal(await measureLength(pieces,'video/mp4',how(false)),'front');assert.equal(await measureLength(short,'audio/wav',how(true,{element:async()=>5000})),5000);
  // The sound with the wrong block align may still be decoded behind another window, which gives the player's own length.
  assert.equal(await measureLength(short,'audio/wav',how(false,{decode:async()=>5000})),5000);calls.length=0;
  // Through the relay itself, with the window showing. A clip the player reads is registered with the player's length, and one it cannot open is refused in writing with the reason.
  const site=makeSite(),f=makeFolder(),still=offer(f);await run(relayFor(f,site));site.ownerDecides(site.current('I-w:reference'));
  const clipOf=(bytes,name)=>offer(f,{step:'I-w:clip',bytes,ext:'.mp4',name,candidate:{tier:'final',inputs:[{node_id:'I-w:reference',sha256:still.digest}]}}),showing=player=>relayFor(f,site,{duration:(bytes,mime)=>measureLength(bytes,mime,how(true,{element:player}))});
  const unplayable=clipOf(cat(ftyp,box('moov',mvhd0(1000,3000),track),mdat,Buffer.from('SYNTHETIC codec the browser cannot play')),'prores.mp4'),registers=site.count('POST register');await run(showing(async()=>null));
  assert.equal(site.count('POST register'),registers,'A clip the player cannot open was registered from its header');assert.deepEqual(f.read(unplayable.stepName,unplayable.folderName,'REFUSAL.json').reasons,['The length of this file could not be read in this browser, so it could not be reviewed here']);assert.equal(f.read(unplayable.stepName,unplayable.folderName,'REFUSAL.json').by,'relay');
  const whole=clipOf(pieces,'fragmented.mp4');await run(showing(async()=>5083));assert.equal(site.bodies('POST register').at(-1).duration_ms,5083,'The register carries the length of the first piece');assert.ok(f.read(whole.stepName,whole.folderName,'RECEIPT.json'));assert.equal(site.current('I-w:clip').duration_ms,5083);}
 // Behind another window no player is asked. A clip the bytes do not state waits for the window to be in front.
 assert.equal(await measureLength(webm,'video/webm',how(false)),'front');assert.equal(await measureLength(cat(ftyp,box('moov',mvhd0(1000,0)),mdat),'video/mp4',how(false)),'front');assert.deepEqual(calls,[]);
 assert.equal(await measureLength(ogg,'audio/ogg',how(false)),2600);assert.deepEqual(calls.splice(0),['decode audio/ogg']);assert.equal(await measureLength(ogg,'audio/ogg',how(true)),4200,'In front the player is the one asked, as on the review page');calls.length=0;
 for(const decode of [async()=>null,async()=>{throw new Error('cannot decode');},async()=>0,async()=>1.5,async()=>MAX_LENGTH_MS+1,undefined])assert.equal(await measureLength(ogg,'audio/ogg',how(false,{decode})),'front','A sound that cannot be decoded behind another window waits for the front and is never refused there');
 {let asked=0;const big={byteLength:DECODE_LIMIT_BYTES+1,subarray:()=>new Uint8Array(0)};assert.equal(await measureLength(big,'audio/ogg',how(false,{decode:async()=>{asked++;return 2600;}})),'front');assert.equal(asked,0,'A large sound is not decoded behind another window');}
 // MP3. Chrome's player reads the encoder's own count when the first frame carries one, and otherwise works the length out from the file's
 // size and bit rate. A decoded length is taken behind another window only when the player will come to the same length.
 const frame=(kbps,body=0)=>{const index=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320].indexOf(kbps),out=Buffer.alloc(Math.floor(144000*kbps/44100),body);out[0]=0xff;out[1]=0xfb;out[2]=index<<4;out[3]=0xc4;return out;},frames=list=>cat(...list.map(k=>frame(k)));
 const decodedOf=count=>Math.round(count*1152*1000/44100),steady=frames(Array(100).fill(128)),counted=cat((()=>{const first=frame(64);first.write('Xing',21,'latin1');return first;})(),frames(Array.from({length:100},(_,i)=>i%3?48:192))),uneven=frames(Array.from({length:100},(_,i)=>i<60?32:192));
 const tagged=cat(Buffer.from('ID3\x04\0\0\0\0\x07\x50','latin1'),Buffer.alloc(976,7),steady);
 assert.equal(await mp3Holds(sourceOf(steady),decodedOf(100)),true,'One bit rate throughout: size over rate is the length');assert.equal(await mp3Holds(sourceOf(counted),decodedOf(100)),true,'The encoder left its count');assert.equal(await mp3Holds(sourceOf(tagged),decodedOf(100)),true,'A tag in front of the sound is stepped over');
 assert.equal(await mp3Holds(sourceOf(uneven),decodedOf(100)),false,'A changing bit rate with no count: the player would come to another length');assert.equal(await mp3Holds(sourceOf(enc('no frames here at all')),2612),false);assert.equal(await mp3Holds(sourceOf(new Uint8Array(0)),2612),false);
 const asMp3=(bytes,count)=>measureLength(bytes,'audio/mpeg',how(false,{decode:async()=>decodedOf(count)}));
 assert.equal(await asMp3(steady,100),decodedOf(100));assert.equal(await asMp3(counted,100),decodedOf(100));assert.equal(await asMp3(uneven,100),'front');assert.equal(await measureLength(uneven,'audio/mpeg',how(true)),4200,'In front the player answers for it');
 console.log('PASS: the length of an MP4, MOV, M4A and WAV is read from the header whether the movie box is first or last, in the short and the long form, through a box sized in eight bytes in a 6 GB file with under 100 bytes asked for; headers that do not state a length, and 600 rounds of junk, give no length and no error; a file written in fragments and a WAV whose block align is wrong state no length; the window asks its player first while it is showing and keeps the player\'s error as the definite no, reads the bytes only behind another window, decodes sound there, and keeps a clip it cannot read waiting for the front');
}

// 15. A length that cannot be read now is never a refusal and never a withdrawal. The packet waits, and the window says so once.
{
 const clipOf=(f,more={})=>offer(f,{step:'music',bytes:enc('SYNTHETIC music bed for the length test'),ext:'.mp3',name:'bed.mp3',...more}),kinds=site=>site.seen.map(s=>s.name);
 // The window sits behind another tab for two turns, then comes to the front.
 {const site=makeSite(),f=makeFolder(),sent=clipOf(f),answers=['front','front',5120],asked=[],relay=relayFor(f,site,{duration:async(bytes,mime)=>{asked.push(mime);return answers.shift();}});
  await run(relay);assert.equal(site.count('POST register'),0);assert.equal(f.packet(sent.stepName,sent.folderName).items.has('REFUSAL.json'),false,'A length that cannot be read now is not a refusal');assert.equal(relay.view().front,1);assert.equal(relay.view().waiting,1);
  await run(relay,2);assert.deepEqual(asked,['audio/mpeg'],'It is tried again at the relay\'s own pace');tick(RELAY.retry_ms);await run(relay);assert.equal(relay.view().front,1);
  const said=relay.view().events.filter(e=>e.kind==='waiting');assert.equal(said.length,1,'Said once');assert.deepEqual([said[0].step,said[0].title],['music','bed.mp3']);assert.match(said[0].detail[0],/^Waiting for this window to be in front\./);
  tick(RELAY.retry_ms);await run(relay);
  assert.deepEqual([site.count('POST register'),site.count('PUT bytes'),site.count('POST withdraw_candidate')],[1,1,0]);assert.equal(site.bodies('POST register')[0].duration_ms,5120);assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));assert.equal(f.read(sent.stepName,sent.folderName,'REFUSAL.json'),null);assert.equal(relay.view().front,0);assert.deepEqual(asked.length,3);f.audit();}
 // Hours behind another tab are waited out: it never counts toward giving up.
 {const site=makeSite(),f=makeFolder(),sent=clipOf(f);let front=false;const relay=relayFor(f,site,{duration:async()=>front?5120:'front'});
  for(let i=0;i<300;i++){await run(relay);tick(RELAY.retry_ms);}assert.ok(clock-T0>RELAY.give_up_ms*4);assert.equal(f.writes.length,0);assert.equal(site.count('POST register'),0);assert.equal(relay.view().events.filter(e=>e.kind==='waiting').length,1);
  front=true;await run(relay);assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));assert.equal(site.count('POST register'),1);}
 // When the window comes to the front it says so, and the waiting file is tried on the next turn with no wait for its usual pace.
 {const site=makeSite(),f=makeFolder(),sent=clipOf(f);let front=false;const relay=relayFor(f,site,{duration:async()=>front?5120:'front'});
  await run(relay);front=true;await run(relay);assert.equal(site.count('POST register'),0,'Before the nudge the packet waits out its pace');relay.nudge();await run(relay);assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));relay.nudge();}
 // A player that was slow, and a measurer that fails outright, are "not now" as well.
 for(const first of [async()=>'later',async()=>{throw new Error('the player fell over');},async()=>'soon']){const site=makeSite(),f=makeFolder(),sent=clipOf(f);let turns=0;const relay=relayFor(f,site,{duration:async(...args)=>turns++?5120:first(...args)});
  await run(relay);assert.equal(f.writes.length,0);assert.equal(site.count('POST register'),0);assert.equal(relay.view().front,0,'Only a file that needs the window in front is counted as such');assert.match(relay.view().events.find(e=>e.kind==='waiting').detail[0],/did not give the length of this file in time/);
  tick(RELAY.retry_ms);await run(relay);assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));}
 // A version that is already registered is never measured again, so nothing about its length can withdraw it.
 {const site=makeSite(),f=makeFolder(),sent=clipOf(f);let asked=0,fail=1;const relay=relayFor(f,site,{duration:async()=>asked++?null:5120});site.before=(r,name)=>name==='PUT bytes'&&fail-->0?{status:503,json:{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}}:null;
  await run(relay);assert.equal(site.count('POST register'),1);assert.equal(f.read(sent.stepName,sent.folderName,'RECEIPT.json'),null);tick(RELAY.retry_ms);await run(relay);
  assert.equal(asked,1,'The length was asked for again after the register was saved');assert.deepEqual([site.count('POST register'),site.count('PUT bytes'),site.count('POST withdraw_candidate')],[1,2,0]);assert.equal(f.read(sent.stepName,sent.folderName,'RECEIPT.json').version_id,site.current('music').id);assert.equal(site.line.candidates[site.current('music').id].withdrawn_at,null);}
 // The same across a restart: a new window finds the register saved, measures nothing and sends only the bytes.
 {const site=makeSite(),f=makeFolder(),sent=clipOf(f);site.after=(r,name)=>name==='PUT bytes'&&site.count('PUT bytes')===1?{status:0,json:null}:null;site.before=(r,name)=>name==='PUT bytes'&&site.count('PUT bytes')===1?{status:503,json:null}:null;
  await run(relayFor(f,site));assert.equal(site.count('POST register'),1);let asked=0;tick(RELAY.retry_ms);await run(relayFor(f,site,{duration:async()=>{asked++;return 'front';}}));
  assert.equal(asked,0);assert.deepEqual([site.count('POST register'),site.count('POST withdraw_candidate')],[1,0]);assert.equal(f.read(sent.stepName,sent.folderName,'RECEIPT.json').version_id,site.current('music').id);}
 // A definite no still ends the packet in writing, with no register: the player opened the file and could not read it, or the length is no length.
 for(const answer of [null,0,-5,1.5,4*60*60*1000+1,Number.NaN]){const site=makeSite(),f=makeFolder(),sent=clipOf(f),relay=relayFor(f,site,{duration:async()=>answer});await run(relay,3);
  assert.deepEqual(f.read(sent.stepName,sent.folderName,'REFUSAL.json').reasons,['The length of this file could not be read in this browser, so it could not be reviewed here'],String(answer));assert.equal(site.count('POST register'),0);assert.equal(f.writes.length,1);assert.ok(relay.view().events.some(e=>e.kind==='refused_here'),'The relay is the one that refused');assert.deepEqual(site.outside(),[]);}
 // A still and a script have no length and are never measured.
 {const site=makeSite(),f=makeFolder();offer(f);let asked=0;await run(relayFor(f,site,{duration:async()=>{asked++;return 'front';}}));assert.equal(asked,0);assert.equal(site.bodies('POST register')[0].duration_ms,null);assert.deepEqual(kinds(site).slice(3),['GET receipt','POST register','PUT bytes','GET probe','GET gate',CARRIED]);}
 console.log('PASS: a sound whose length cannot be read while the window is behind another waits, is said once, is tried again at the relay\'s pace for as long as it takes and is placed with one register when the window is in front; a slow or failing player is waited out the same way; a registered version is never measured again, in the same window or the next; a definite no is one written refusal and no register');
}

// 16. A long turn. Files that take a minute and a half each to upload: the gate is confirmed again between them, always on a fresh answer
// from the Site, the window says what it is doing, and a request that never comes back is cut off.
{
 const {relayBeatOf,relayBeatWords,BEAT_STALE_MS,CARRIED_STALE_MS}=await importTs(folderPath);
 const three=f=>[offer(f,{step:'music',bytes:enc('SYNTHETIC slow music bed'),ext:'.mp3',name:'bed.mp3',created:iso(clock-3000)}),offer(f,{created:iso(clock-2000)}),offer(f,{step:'endcard',bytes:enc('SYNTHETIC slow end card'),name:'card.png',created:iso(clock-1000)})];
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site),doing=[],beats=[],wrong=[];let answered=clock,oldest=0;
  await run(relay);const sent=three(f),write=f.api.writeGate;
  // Every write of the gate file comes straight after the Site answered a check or a gate read, and never claims a later moment than that answer.
  // (What goes wrong inside the folder or the Site here is collected and checked after the turn: the relay reads an error there as a fault of theirs.)
  f.api.writeGate=async text=>{if(!['GET probe','GET gate'].includes(site.seen.at(-1).name))wrong.push('The gate was written after '+site.seen.at(-1).name);if(!(Date.parse(JSON.parse(text).checked_at)<=answered))wrong.push('A confirmation is dated after the last answer');return write(text);};
  site.before=(r,name)=>{
   const file=readGateFile(f.gate());oldest=Math.max(oldest,clock-Date.parse(file.checked_at));
   if(mayProduce(f.gate(),'I-w:clip',{quote:1,tier:'final',now:clock,project_id:PROJECT}).code==='stale_gate')wrong.push('The gate read as stale when the relay sent '+name);
   if(name==='PUT bytes'){
    // While the bytes are on their way the relay says so, and the note for the review page reads as moving 35 seconds in, and 85.
    const view=relay.view();doing.push(view.doing);for(const later of [35000,85000]){const beat=relayBeatOf({...view},clock+later);beats.push(relayBeatWords(beat,clock+later));}
    tick(90000);
   }
   return null;
  };
  site.after=(r,name)=>{if(name==='GET probe'||name==='GET gate')answered=clock;return null;};
  const started=clock,report=await relay.cycle();
  assert.equal(report.placed,3);assert.equal(clock-started,270000);for(const one of sent)assert.ok(f.read(one.stepName,one.folderName,'RECEIPT.json'));
  assert.deepEqual(wrong,[]);assert.ok(oldest>=90000&&oldest<=GATE_LIMIT_MS,'Oldest confirmation during the turn: '+oldest/1000+' s');
  assert.deepEqual(doing.map(d=>[d.what,d.name]),[['placing','bed.mp3'],['placing','I still v2.png'],['placing','card.png']]);assert.ok(doing.every(d=>Number.isSafeInteger(d.since)));assert.equal(relay.view().doing,null);
  assert.deepEqual(beats,Array(6).fill({moving:true,text:'Relay on this Mac · placing a file'}));
  // One verified read after the first and the second file, and the one at the end: the read is not taken twice in a row. Each of those gates holds a newer
  // revision, so each is reported as carried before the next file goes up: what the owner decided meanwhile is not kept waiting behind a slow upload.
  const names=site.seen.map(s=>s.name),after=names.slice(names.indexOf('PUT bytes'));assert.deepEqual(after,['PUT bytes','GET probe','GET gate',CARRIED,'GET receipt','POST register','PUT bytes','GET probe','GET gate',CARRIED,'GET receipt','POST register','PUT bytes','GET probe','GET gate',CARRIED]);
  // The last answer of any kind is when the relay last carried.
  assert.equal(relay.view().carried_at,clock);assert.deepEqual(site.outside(),[]);f.api.writeGate=write;f.audit();}
 // Quick files are placed as before: one check and one verified read at the end of the turn, none in between.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);await run(relay);three(f);const from=site.seen.length;await relay.cycle();
  assert.deepEqual(site.seen.slice(from).map(s=>s.name),['GET probe','GET receipt','POST register','PUT bytes','GET receipt','POST register','PUT bytes','GET receipt','POST register','PUT bytes','GET probe','GET gate',CARRIED]);}
 // Between two slow files the owner takes nothing back and nothing moved but the relay's own file: the gate is still read again, since the line moved by the relay's hand.
 // When nothing at all moved between two files (the first was refused by the Site), the same gate is confirmed with no second read.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);await run(relay);offer(f,{step:'final',bytes:MP4,ext:'.mp4',name:'cut.mp4',created:iso(clock-2000)});offer(f,{created:iso(clock-1000)});
  site.before=(r,name)=>{if(name==='POST register')tick(70000);return null;};const from=site.seen.length,gates=f.gates.length;await relay.cycle();
  assert.deepEqual(site.seen.slice(from).map(s=>s.name),['GET probe','GET receipt','POST register','GET probe','GET receipt','POST register','PUT bytes','GET probe','GET gate',CARRIED]);assert.equal(f.gates.length,gates+2,'The confirmation between the files and the read at the end');
  const between=JSON.parse(f.gates.at(-2).text);assert.equal(Date.parse(between.checked_at)-Date.parse(between.read_at)>=70000,true,'A confirmation, with the read it rests on left as it was');}
 // The note for the review page, on its own. Fresh and carrying; a file on its way; no answer for over a minute; a note nobody has refreshed.
 assert.equal(CARRIED_STALE_MS,60000);const view={carried_at:T0-9000,problem:null,front:0,doing:null};
 assert.deepEqual(relayBeatWords(relayBeatOf(view,T0),T0),{moving:true,text:'Relay on this Mac · carried 9 s ago'});
 assert.deepEqual(relayBeatWords(relayBeatOf({...view,carried_at:T0-48000,doing:{what:'placing',name:'take 1.mp4',since:T0-48000}},T0),T0),{moving:true,text:'Relay on this Mac · placing a file'});
 assert.deepEqual(relayBeatOf({...view,doing:{what:'placing',name:'take 1.mp4',since:T0-48000}},T0),{at:T0,carried_at:T0-9000,moving:true,placing:true},'The note carries no file name');
 assert.deepEqual(relayBeatWords(relayBeatOf({...view,carried_at:T0-600000,doing:{what:'placing',name:'x',since:T0-600000}},T0),T0),{moving:true,text:'Relay on this Mac · placing a file'},'A slow upload is still an upload');
 assert.deepEqual(relayBeatWords(relayBeatOf({...view,carried_at:T0-CARRIED_STALE_MS-1},T0),T0),{moving:false,text:'No relay · nothing is moving'},'No answer from the Site for over a minute, and nothing on its way');
 assert.deepEqual(relayBeatWords(relayBeatOf({...view,carried_at:T0-CARRIED_STALE_MS},T0),T0),{moving:true,text:'Relay on this Mac · carried 60 s ago'});
 assert.deepEqual(relayBeatWords(relayBeatOf({...view,doing:{what:'placing',name:'x',since:T0}},T0),T0+BEAT_STALE_MS+1),{moving:false,text:'No relay · nothing is moving'},'A window that stopped writing its note is not vouched for');
 assert.deepEqual(relayBeatWords(relayBeatOf({...view,front:2,doing:{what:'placing',name:'x',since:T0}},T0),T0),{moving:false,text:'Relay on this Mac · 2 files wait for its window to be in front'},'What needs him comes first');
 // A request that never comes back is cut off after its time, the transport is told to stop, and the next turn runs.
 {const site=makeSite(),f=makeFolder(),signals=[],kept={wait_ms:RELAY.wait_ms,bytes_wait_ms:RELAY.bytes_wait_ms};let hang=true;const relay=relayFor(f,site,{site:{send:(request,signal)=>hang?new Promise(()=>{signals.push(signal);}):site.send(request)}});
  RELAY.wait_ms=25;RELAY.bytes_wait_ms=25;
  try{const stuck=await relay.cycle();assert.equal(stuck.problem.kind,'unreachable');assert.equal(signals.length,1);assert.equal(signals[0].aborted,true,'The transport was not told to give up');assert.equal(relay.view().busy,false);
   hang=false;tick(RELAY.probe_ms);const next=await relay.cycle();assert.equal(next.problem,null);assert.ok(readGateFile(f.gate()));}
  finally{Object.assign(RELAY,kept);}
  assert.ok(RELAY.wait_ms>=20000&&RELAY.wait_ms<=60000&&RELAY.bytes_wait_ms>=RELAY.wait_ms&&RELAY.bytes_per_ms>0&&RELAY.between_ms<=GATE_LIMIT_MS/3,'A read or a save gets about half a minute; bytes get longer, by their size');}
 console.log('PASS: across three files that each take 90 s to upload the gate file is confirmed between them on a fresh answer from the Site and is never older than 180 s; the window and the note for the review page say a file is on its way; quick files cost no extra read; a note with no answer for over a minute reads as no relay; a request that never comes back is cut off and the next turn runs');
}

// 17. Pause, a closed commercial and a lost sign-in lock the gate at once. The last open gate is not left to age out.
{
 const ask=f=>mayProduce(f.gate(),'I-w:reference',{quote:1,now:clock,project_id:PROJECT}),locked=f=>{const file=f.gate();assert.equal(readGateFile(file),null,'The file on disk still reads as a gate');assert.equal(file.project_id,PROJECT);assert.equal(ask(f).ok,false);assert.ok(typeof file.unreadable==='string'&&file.unreadable.length>20);};
 // The owner pauses: hold() writes the file that opens nothing, and that relay never writes or sends again.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);await run(relay,8);assert.equal(ask(f).code,'pass');
  await relay.hold();locked(f);const sentBefore=site.seen.length,written=f.gates.length;
  // The file says which it is, in a key of its own and in its own sentence, so the session's tool can tell a pause from a fault. A tool that knows only the sentence still reads one.
  assert.deepEqual(Object.keys(f.gate()),['format','project_id','unreadable','held','checked_at','read_at','answers']);assert.deepEqual([f.gate().held,f.gate().unreadable],['paused','The owner paused the relay for this commercial, so this file opens nothing until he resumes it.']);
  offer(f);const after=await run(relay,6);assert.equal(after.ran,false);assert.equal(site.seen.length,sentBefore,'A held relay sent a request');assert.equal(f.gates.length,written,'A held relay wrote the gate');assert.equal(f.writes.length,0);locked(f);
  // Resume is a new relay: its first turn takes a verified read and the gate reads cleanly again.
  const resumed=relayFor(f,site);await run(resumed);assert.ok(readGateFile(f.gate()));assert.equal(site.count('POST register'),1);tick(TAKE_BACK_MS);await run(resumed,3);assert.equal(ask(f).code,'undecided_candidate');f.audit();}
 // A turn that is in the middle of an upload when he pauses: the upload is told to stop, nothing more is sent, and the turn cannot write an open gate over the hold.
 {const site=makeSite(),f=makeFolder(),signals=[];let held=null;const relay=relayFor(f,site,{site:{send:(request,signal)=>{signals.push(signal);return site.send(request);}}});await run(relay);const sent=offer(f);
  site.before=(r,name)=>{if(name==='PUT bytes'&&!held)held=relay.hold();return null;};const report=await relay.cycle();await held;
  assert.equal(site.seen.at(-1).name,'PUT bytes','The turn went on after the hold');assert.equal(signals.at(-1).aborted,true,'The upload in flight was not told to stop');assert.equal(report.placed,0);locked(f);
  assert.equal(f.read(sent.stepName,sent.folderName,'RECEIPT.json'),null,'An answer that arrived after the hold was acted on');assert.equal(f.read(sent.stepName,sent.folderName,'REFUSAL.json'),null);
  // The file was registered before the hold. The next relay settles it through the receipt read and places it once.
  const next=relayFor(f,site);site.before=null;await run(next);assert.equal(site.count('POST register'),1);assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));assert.equal(site.line.versions.filter(v=>v.node_id==='I-w:reference').length,1);}
 // Pause during the first delayed retry must not write the next pending receipt.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);offer(f,{step:'final',bytes:MP4,ext:'.mp4',name:'one.mp4'});offer(f,{step:'final',bytes:MP4,ext:'.mp4',name:'two.mp4'});
  f.deny=op=>op==='writeReply';await run(relay);f.deny=null;
  const write=f.api.writeReply;let release,entered;const waiting=new Promise(resolve=>{entered=resolve;});let calls=0;
  f.api.writeReply=async(...args)=>{calls++;if(calls===1){entered();await new Promise(resolve=>{release=resolve;});}return write(...args);};
  const turn=relay.cycle();await waiting;await relay.hold();release();await turn;
  assert.equal(calls,1,'A second pending receipt was written after Pause');locked(f);}
 // The commercial is closed, or the sign-in is lost: the same file, at once, from the turn that hears it. It is written once, however many turns follow.
 // A database whose plan is used up holds the gate the same way, in the relay's own sentence, and the window says the Site's words.
 const BLOCKED='The PL database is blocked: its Turso plan is used up, so it refuses every read. Nothing is lost. Raising the plan brings it back, so tell the owner.';
 for(const [what,down,up,kind] of [['closed',site=>{site.stage='disabled';},site=>{site.stage='review';},'closed'],['signed out',site=>{site.before=()=>({status:401,json:{error:'Sign in to your private production workspace'}});},site=>{site.before=null;},'signed_out'],['blocked database',site=>{site.before=()=>({status:503,json:{error:BLOCKED,code:'database_blocked'}});},site=>{site.before=null;},'blocked']]){
  const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);await run(relay,8);assert.equal(ask(f).code,'pass');down(site);tick(RELAY.probe_ms);
  const report=await run(relay);assert.equal(report.problem.kind,kind,what);locked(f);assert.equal(relay.view().gate.readable,false);const written=f.gates.length;
  assert.deepEqual([f.gate().held,f.gate().unreadable],[kind,kind==='closed'?'The production line is closed for this commercial, so this file opens nothing until it is open again.':kind==='blocked'?'The PL database is blocked: its Turso plan is used up, so this file opens nothing until the plan is raised. Nothing is lost. Tell the owner.':'The relay for this commercial is signed out of the Site, so this file opens nothing until the owner signs in again.'],what);
  if(kind==='blocked')assert.equal(report.problem.text,BLOCKED,'The window says the Site\'s own words');
  for(let i=0;i<40;i++){tick(RELAY.probe_ms);await run(relay);assert.equal(ask(f).ok,false,what+': a check passed '+i+' turns after the relay heard');}assert.equal(f.gates.length,written,what+': the hold file is written once');
  assert.equal(relay.view().events.filter(e=>e.kind==='gate').length,1);
  // When the Site answers again the same relay reads the gate on its next turn. Nothing is left locked.
  up(site);tick(RELAY.probe_ms);const back=await run(relay);assert.equal(back.problem,null,what);assert.ok(readGateFile(f.gate()),what);assert.equal(back.gate_read,true);tick(TAKE_BACK_MS+RELAY.probe_ms);await run(relay,2);assert.equal(ask(f).code,'pass',what);assert.deepEqual(site.outside(),[]);}
 // A window that lets the folder go, as when the owner picks another folder or the browser takes the grant back, says that and does not call it a pause.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);await run(relay,2);await relay.hold('let_go');locked(f);assert.deepEqual([f.gate().held,f.gate().unreadable],['let_go','The relay window let this folder go, so this file opens nothing until a relay runs on it again.']);}
 // A gate that failed the strict reading is another matter and carries no such key: there waiting clears nothing until the owner has looked.
 {const odd=makeSite(),g=makeFolder(),relay=relayFor(g,odd),shot=odd.ownerPut('I-w:reference',PNG);odd.ownerDecides(shot);const clip=odd.ownerPut('I-w:clip',MP4);delete odd.line.candidates[clip.id];await run(relay,2);
  assert.deepEqual(Object.keys(g.gate()),['format','project_id','unreadable','checked_at','read_at','answers']);assert.match(g.gate().unreadable,/could not be read as a gate/);}
 // A Site that cannot be reached says nothing either way, so the file is left to age out as before.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);await run(relay,8);site.before=()=>({status:0,json:null});tick(RELAY.probe_ms);await run(relay);assert.ok(readGateFile(f.gate()));assert.equal(ask(f).code,'pass');}
 console.log('PASS: on pause the gate file is replaced at once by one that opens nothing and says in a key of its own that the relay is paused, signed out, closed or let go, the relay sends and writes nothing more, an upload in flight is told to stop and cannot write an open gate over the hold; a closed commercial and a lost sign-in lock the file from the turn that hears it, once, and the gate is read again as soon as the Site answers');
}

// 18. What the Site answers is read for what it means. A 409 is a conflict only when the Site says so; an outcome that is not known is never
// turned into a refusal; and a commercial at intake holds a file's bytes without ending it.
{
 const withdrawFile=(f,sent,more={})=>{const id=uuid();f.root.requests.items.set('withdraw-'+id+'.json',f.file(JSON.stringify({format:'tsdpl-request.v1',id,at:iso(clock),kind:'withdraw',project_id:PROJECT,step:sent.step,sha256:sent.digest,packet_id:sent.id,version_id:null,reason:null,...more},null,2)+'\n'));return id;};
 // Each refusal the route gives a withdrawal with 409 is sent once. None is taken for a moved line.
 for(const [words,arrange] of [['This version was already withdrawn.',(site,v)=>{site.line.candidates[v.id].withdrawn_at=iso(clock);site.line.revision++;}],['This version has been replaced, so there is nothing to withdraw.',site=>{site.ownerPut('I-w:reference',enc('the owner\'s own still'));}],['This version is no longer waiting for the owner\'s decision, so it cannot be withdrawn.',(site,v)=>{site.ownerDecides(v);}]]){
  const site=makeSite(),f=makeFolder(),sent=offer(f),relay=relayFor(f,site);await run(relay);const v=site.current('I-w:reference');
  // The request is written while the version still waits, as the tool writes it; the owner's own act lands before the relay's next turn.
  const wid=withdrawFile(f,sent,{version_id:v.id});arrange(site,v);const from=site.seen.length;await run(relay);
  assert.deepEqual(site.seen.slice(from).map(s=>s.name).filter(n=>n!=='GET probe'&&n!=='GET gate'&&n!==CARRIED),['GET receipt','POST withdraw_candidate','GET receipt'],words);assert.deepEqual(f.removed,['withdraw-'+wid+'.json'],words);
  assert.ok(relay.view().events.some(e=>e.kind==='withdrawn'&&e.title==='The app did not withdraw the version'&&e.detail[0]===words),words);await run(relay,5);assert.equal(site.count('POST withdraw_candidate'),1,words);}
 // A hash that is not the version's is refused the same way, when a session writes such a request by hand.
 for(const words of ['That hash does not match this version. Nothing was withdrawn.','The owner approved this version, so it cannot be withdrawn.']){const site=makeSite(),f=makeFolder(),sent=offer(f),relay=relayFor(f,site);await run(relay);site.before=(r,name)=>name==='POST withdraw_candidate'?{status:409,json:{error:words}}:null;
  withdrawFile(f,sent);await run(relay,4);assert.equal(site.count('POST withdraw_candidate'),1,words);assert.ok(relay.view().events.some(e=>e.kind==='withdrawn'&&e.title==='The app did not withdraw the version'&&e.detail[0]===words),words);assert.equal(f.removed.length,1,words);}
 // A register that meets some other 409 is refused in the Site's words at once: twelve tries are for a moved line only.
 {const site=makeSite(),f=makeFolder(),sent=offer(f),relay=relayFor(f,site);site.before=(r,name)=>name==='POST register'?{status:409,json:{error:'Review workspace changed. Reload the intended workspace before saving.'}}:null;
  await run(relay,4);assert.equal(site.count('POST register'),1);assert.deepEqual(f.read(sent.stepName,sent.folderName,'REFUSAL.json').reasons,['Review workspace changed. Reload the intended workspace before saving.']);assert.equal(f.read(sent.stepName,sent.folderName,'REFUSAL.json').by,'app');}

 // The register was saved and its reply was lost, and for a quarter of an hour the Site cannot say whether it was saved, while it answers every
 // check. Nothing is known, so nothing is refused: a refusal here would leave the step holding an empty version nobody could clear.
 for(const unsure of [{status:500,json:{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}},{status:404,json:{error:'Saved request not found'}},{status:200,json:{status:'something else'}},{status:0,json:null}]){
  const site=makeSite(),f=makeFolder(),sent=offer(f),relay=relayFor(f,site);site.after=(r,name)=>name==='POST register'?{status:0,json:null}:null;site.before=(r,name)=>name==='GET receipt'&&site.count('POST register')>0?unsure:null;
  for(let i=0;i<70;i++){await run(relay);tick(RELAY.retry_ms-5000);}
  assert.ok(clock-T0>RELAY.give_up_ms);assert.equal(site.count('POST register'),1);assert.equal(f.writes.length,0,'An answer was written while the outcome was unknown (HTTP '+unsure.status+')');assert.equal(site.count('POST withdraw_candidate'),0);
  const version=site.current('I-w:reference');assert.ok(version&&site.line.candidates[version.id].withdrawn_at===null);assert.equal(site.state('I-w:reference'),'upload_needed');
  const said=relay.view().events.filter(e=>e.kind==='waiting');assert.equal(said.length,1,'Said once');assert.match(said[0].detail[0],/cannot yet say whether this was saved/);
  // The Site answers again: the packet is placed once, on the version it registered.
  site.before=null;site.after=null;tick(RELAY.retry_ms);await run(relay);assert.equal(f.read(sent.stepName,sent.folderName,'RECEIPT.json').version_id,version.id);assert.equal(site.count('POST register'),1);assert.equal(site.line.versions.filter(v=>v.node_id==='I-w:reference').length,1);assert.deepEqual(site.outside(),[]);}
 // A fault the Site does answer for is still bounded as before: ten minutes, then a refusal in its words (section 4).

 // The owner moves the commercial back to intake in the instant between the register and the bytes. The bytes are held, and so is the packet:
 // no refusal, no withdrawal. When he returns it to review the bytes go up and the packet gets its receipt.
 {const site=makeSite(),f=makeFolder(),sent=offer(f),relay=relayFor(f,site);site.after=(r,name)=>{if(name==='POST register')site.stage='intake';return null;};
  await run(relay);assert.equal(site.count('PUT bytes'),1);const version=site.current('I-w:reference');assert.equal(f.writes.length,0);
  for(let i=0;i<60;i++){tick(RELAY.retry_ms);await run(relay);}assert.ok(clock-T0>RELAY.give_up_ms);assert.equal(f.writes.length,0,'A packet whose bytes wait on the stage was answered');assert.equal(site.count('POST withdraw_candidate'),0);assert.equal(site.count('POST register'),1);
  assert.equal(relay.view().events.filter(e=>e.kind==='waiting').length,1);assert.match(relay.view().events.find(e=>e.kind==='waiting').detail[0],/not at review/);
  site.stage='review';site.after=null;tick(RELAY.retry_ms);await run(relay);assert.equal(f.read(sent.stepName,sent.folderName,'RECEIPT.json').version_id,version.id);assert.equal(f.read(sent.stepName,sent.folderName,'REFUSAL.json'),null);assert.equal(site.line.candidates[version.id].withdrawn_at,null);assert.equal(site.state('I-w:reference'),'review');}
 // Bytes the Site will not take are still withdrawn. If the stage has moved by then, the withdrawal waits for review too, and the packet is answered only once it is saved.
 {const site=makeSite(),f=makeFolder(),sent=offer(f),relay=relayFor(f,site);let moved=false;site.before=(r,name)=>{if(name!=='PUT bytes')return null;if(!moved){moved=true;site.stage='intake';}return {status:422,json:{error:'This file does not match the registered version. Choose the original file.'}};};
  await run(relay);assert.equal(site.count('POST withdraw_candidate'),1);for(let i=0;i<50;i++){tick(RELAY.retry_ms);await run(relay);}assert.equal(f.writes.length,0,'The packet was answered while its empty version still stood');const version=site.current('I-w:reference');assert.equal(site.line.candidates[version.id].withdrawn_at,null);
  site.stage='review';tick(RELAY.retry_ms);await run(relay,2);assert.equal(typeof site.line.candidates[version.id].withdrawn_at,'string');assert.deepEqual(f.read(sent.stepName,sent.folderName,'REFUSAL.json').reasons,['This file does not match the registered version. Choose the original file.']);assert.equal(f.writes.length,1);}
 // A packet first met while the commercial is at intake is refused in the Site's words, as any register at a closed stage is.
 {const site=makeSite(),f=makeFolder(),sent=offer(f);site.stage='intake';await run(relayFor(f,site),3);assert.equal(site.count('POST register'),1);assert.match(f.read(sent.stepName,sent.folderName,'REFUSAL.json').reasons[0],/^This commercial is at the evidence-intake stage/);}
 console.log('PASS: each 409 the route gives a withdrawal (already withdrawn, replaced, no longer waiting, a hash that differs) is sent once and said in the Site\'s words, and only a 409 the Site marks as a revision conflict is tried again; while the Site cannot say whether a register was saved the packet waits with no refusal, for as long as it takes, and is placed once on the version it registered; bytes held by a move to intake wait for review with no refusal and no withdrawal');
}

// 19. A request id is tied to what was asked. A receipt saved for one request never answers for another.
{
 const withdrawFile=(f,sent,id,more={})=>{f.root.requests.items.set('withdraw-'+id+'.json',f.file(JSON.stringify({format:'tsdpl-request.v1',id,at:iso(clock),kind:'withdraw',project_id:PROJECT,step:sent.step,sha256:sent.digest,packet_id:sent.id,version_id:null,reason:null,...more},null,2)+'\n'));return id;};
 // The same packet id and the same bytes, written by hand at another step after the window was reloaded: it is its own request. It gets
 // its own register, and its receipt names a version at its own step.
 {const site=makeSite(),f=makeFolder(),bytes=enc('SYNTHETIC still used twice'),first=offer(f,{step:'endcard',bytes,name:'card.png'});await run(relayFor(f,site));const card=site.current('endcard');assert.equal(f.read(first.stepName,first.folderName,'RECEIPT.json').version_id,card.id);
  const second=offer(f,{step:'I-w:reference',bytes,name:'card.png',id:first.id});assert.notEqual(registerId(first),registerId(second));await run(relayFor(f,site),2);
  const still=site.current('I-w:reference');assert.ok(still,'Nothing was registered at the second step');assert.notEqual(still.id,card.id);assert.equal(site.count('POST register'),2);assert.deepEqual(site.bodies('POST register').map(b=>b.event_id),[registerId(first),registerId(second)]);
  const receipt=f.read(second.stepName,second.folderName,'RECEIPT.json');assert.equal(receipt.version_id,still.id,'The receipt names another step\'s version');assert.match(receipt.link,/step=I-w%3Areference&v=/);assert.equal(site.state('I-w:reference'),'review');}
 // The same packet id with other bytes at the same step, after a reload, is another request as well.
 {const site=makeSite(),f=makeFolder(),first=offer(f,{bytes:enc('SYNTHETIC take one')});await run(relayFor(f,site));site.line.candidates[site.current('I-w:reference').id].withdrawn_at=iso(clock);site.line.revision++;
  const second=offer(f,{bytes:enc('SYNTHETIC take two'),id:first.id});await run(relayFor(f,site),2);assert.equal(site.count('POST register'),2);assert.equal(f.read(second.stepName,second.folderName,'RECEIPT.json').sha256,second.digest);assert.equal(site.current('I-w:reference').hash,second.digest);}
 // A withdraw request whose own id is the packet's id: the register's receipt is not the withdrawal's. One withdrawal is sent and saved.
 {const site=makeSite(),f=makeFolder(),sent=offer(f),relay=relayFor(f,site);await run(relay);const version=site.current('I-w:reference');withdrawFile(f,sent,sent.id,{version_id:version.id});await run(relay);
  assert.equal(site.count('POST withdraw_candidate'),1);assert.equal(site.bodies('POST withdraw_candidate')[0].event_id,PROJECT+':r:w'+sent.id);assert.equal(typeof site.line.candidates[version.id].withdrawn_at,'string');assert.ok(relay.view().events.some(e=>e.title==='Withdrew the version the session asked to withdraw'));}
 // The window says a version was withdrawn only when the Site's saved answer says so for that version.
 for(const answer of [{version_id:'00000000-0000-4000-8000-00000000ffff',withdrawn:true},{version_id:null,withdrawn:true},{asset_id:'x'},{}]){
  const site=makeSite(),f=makeFolder(),sent=offer(f),relay=relayFor(f,site);await run(relay);const version=site.current('I-w:reference'),wid=withdrawFile(f,sent,uuid(),{version_id:version.id});
  site.before=(r,name)=>name==='GET receipt'&&r.path.includes(encodeURIComponent(':r:w'+wid))?{status:200,json:{status:'committed',event_id:PROJECT+':r:w'+wid,result:answer.version_id===null?{...answer,version_id:version.id,withdrawn:false}:answer}}:null;await run(relay,2);
  assert.equal(site.count('POST withdraw_candidate'),0);assert.ok(!relay.view().events.some(e=>e.title==='Withdrew the version the session asked to withdraw'),JSON.stringify(answer));assert.ok(relay.view().events.some(e=>e.kind==='withdrawn'&&/nothing is claimed/.test(e.title)));assert.deepEqual(f.removed,['withdraw-'+wid+'.json']);assert.equal(site.line.candidates[version.id].withdrawn_at,null);}
 // The three kinds of id cannot be taken for one another, and each fits the Site's limit with the longest commercial id.
 const long='x'.repeat(100),token=await registerToken({packet_id:uuid(),step:'I-w:clip',file:{sha256:'a'.repeat(64)}});assert.match(token,/^p[a-f0-9]{32}$/);assert.ok(relayEventId(long,token).length<=160&&relayEventId(long,'w'+uuid()).length<=160&&relayEventId(long,'x'+'a'.repeat(32)).length<=160);
 assert.notEqual(await registerToken({packet_id:'a',step:'b\nc',file:{sha256:'d'}}),await registerToken({packet_id:'a\nb',step:'c',file:{sha256:'d'}}),'The three parts are kept apart');
 console.log('PASS: a packet id reused at another step, or with other bytes, is its own request with its own register and a receipt for its own step; a withdraw request whose id equals a packet id sends its own withdrawal; a saved answer that does not say this version was withdrawn is not reported as a withdrawal');
}

// 20. A long production. Packets that already have their answer, and requests that are answered or cannot be read, never crowd out new work.
{
 const refusalOf=sent=>JSON.stringify({format:'tsdpl-refusal.v1',packet_id:sent.id,sha256:sent.digest,reasons:['Approve the reference first']})+'\n',receiptOf=sent=>JSON.stringify({format:'tsdpl-receipt.v1',packet_id:sent.id,sha256:sent.digest,version_id:'00000000-0000-4000-8000-00000000abcd',placed_at:iso(clock-60000),link:ORIGIN+'/production-line?project_id='+PROJECT})+'\n';
 const answer=(f,sent,name,text)=>f.packet(sent.stepName,sent.folderName).items.set(name,f.file(text)),opens=(f,name)=>f.calls.filter(c=>c[0]==='openPacketFile'&&c[3]===name).length;
 // 450 answered packets from a long night, in three step folders, and then one new file, listed last.
 {const site=makeSite(),f=makeFolder();
  for(let i=0;i<450;i++){const sent=offer(f,{step:['I-w:reference','music','endcard'][i%3],bytes:enc('old take '+i),ext:i%3===1?'.mp3':'.png',name:'old '+i+(i%3===1?'.mp3':'.png')});if(i%2)answer(f,sent,'REFUSAL.json',refusalOf(sent));else answer(f,sent,'RECEIPT.json',receiptOf(sent));}
  const sent=offer(f,{step:'endcard',bytes:enc('SYNTHETIC the new end card'),name:'new card.png'}),relay=relayFor(f,site);await run(relay);
  assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'),'A new packet behind 450 answered ones was passed over');assert.equal(site.count('POST register'),1);assert.equal(relay.view().waiting,0);assert.equal(f.writes.length,1);
  // Each answer on disk is opened once in the life of a window. A CANDIDATE.json beside an answer is never opened.
  await run(relay,4);assert.equal(opens(f,'REFUSAL.json'),225);assert.equal(opens(f,'RECEIPT.json'),225);assert.equal(opens(f,'CANDIDATE.json'),1);assert.equal(site.count('POST register'),1);f.audit();}
 // More packets that need reading than one turn takes: the window says so once, and the rest are read on the next turn.
 {const site=makeSite(),f=makeFolder(),hostile=[];for(let i=0;i<RELAY.folders_per_cycle+7;i++)hostile.push(offer(f,{step:'music',bytes:enc('junk '+i),ext:'.mp3',name:'junk '+i+'.mp3',project:'cove'}));
  const relay=relayFor(f,site),first=await run(relay);assert.equal(first.refused,RELAY.folders_per_cycle);assert.equal(relay.view().events.filter(e=>/More packets are waiting than one turn reads/.test(e.title)).length,1);
  const second=await run(relay);assert.equal(second.refused,7);await run(relay,3);assert.equal(f.writes.length,hostile.length);assert.equal(relay.view().events.filter(e=>/More packets are waiting than one turn reads/.test(e.title)).length,1);assert.equal(site.count('POST register'),0);}

 // An answer file that is not an answer does not finish a packet. The tool counts a reply only when it reads as one, so the relay does the same
 // and answers the packet again.
 for(const [what,name,text] of [['an empty refusal','REFUSAL.json',''],['an empty receipt','RECEIPT.json',''],['half a refusal','REFUSAL.json','{"format":"tsdpl-refusal.v1","reas'],['a refusal of another format','REFUSAL.json','{"format":"tsdpl-refusal.v2","reasons":[]}'],['a receipt that is a list','RECEIPT.json','[]'],['a receipt that is a word','RECEIPT.json','"placed"']]){
  const site=makeSite(),f=makeFolder(),sent=offer(f);answer(f,sent,name,text);await run(relayFor(f,site),2);
  assert.equal(f.read(sent.stepName,sent.folderName,'RECEIPT.json')?.version_id,site.current('I-w:reference')?.id,what+': the packet was left without an answer');assert.equal(site.count('POST register'),1,what);f.audit();}
 // The window closed in the instant it was writing the receipt: the version and its bytes are on the Site, and an empty RECEIPT.json is in the folder.
 // The next window settles it through the receipt read, sends the same bytes to the same version, and writes the receipt whole.
 {const site=makeSite(),f=makeFolder(),sent=offer(f);await run(relayFor(f,site));const version=site.current('I-w:reference'),whole=f.read(sent.stepName,sent.folderName,'RECEIPT.json');answer(f,sent,'RECEIPT.json','');
  await run(relayFor(f,site));assert.deepEqual({...f.read(sent.stepName,sent.folderName,'RECEIPT.json'),placed_at:''},{...whole,placed_at:''});assert.equal(site.count('POST register'),1);assert.equal(site.count('PUT bytes'),2);assert.equal(site.line.versions.filter(v=>v.node_id==='I-w:reference').length,1);assert.equal(version.id,whole.version_id);}
 // A hostile packet whose refusal was cut short is refused again in writing, once.
 {const site=makeSite(),f=makeFolder(),sent=offer(f,{project:'cove'});answer(f,sent,'REFUSAL.json','{');const relay=relayFor(f,site);await run(relay,4);assert.match(f.read(sent.stepName,sent.folderName,'REFUSAL.json').reasons[0],/names another commercial/);assert.equal(f.writes.length,1);assert.equal(site.count('POST register'),0);}
 // A real answer is still final, whatever else is true by now.
 {const site=makeSite(),f=makeFolder(),sent=offer(f);answer(f,sent,'REFUSAL.json',refusalOf(sent));await run(relayFor(f,site),4);assert.equal(site.count('POST register'),0);assert.equal(f.writes.length,0);}

 // Requests. Forty-five files that cannot be read as a request, and then a real fresh request: it is answered on the next turn. The unreadable ones are left alone.
 const request=(f,id,more={})=>f.file(JSON.stringify({format:'tsdpl-request.v1',id,at:iso(clock),kind:'fresh_gate',step:'I-w:clip',...more},null,2)+'\n');
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);for(let i=0;i<45;i++)f.root.requests.items.set('fresh-'+uuid()+'.json',f.file('{'));await run(relay,3);
  const fresh=uuid();f.root.requests.items.set('fresh-'+fresh+'.json',request(f,fresh));tick(1000);await run(relay);assert.deepEqual(readGateFile(f.gate()).answers,[fresh]);assert.deepEqual(f.removed,[]);assert.equal(f.root.requests.items.size,46);
  const reads=f.calls.filter(c=>c[0]==='openRequest').length;await run(relay,6);assert.equal(f.calls.filter(c=>c[0]==='openRequest').length,reads,'A request that could not be read, or was answered, is opened once');}
 // Forty-five fresh requests left behind by checks that were killed, each answered long ago, and then a new one.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site),old=[];for(let i=0;i<45;i++){const id=uuid();old.push(id);f.root.requests.items.set('fresh-'+id+'.json',request(f,id));}
  // A verified read names eight requests, so the leftovers take six reads between them. After that they cost nothing.
  await run(relay,12);const settled=site.count('GET gate');await run(relay,4);assert.equal(site.count('GET gate'),settled);const opened=f.calls.filter(c=>c[0]==='openRequest').length;assert.equal(opened,RELAY.requests_per_cycle+37+29+21+13+5,'Each leftover is opened until it is answered, forty on the first turn, and never again');
  const fresh=uuid();f.root.requests.items.set('fresh-'+fresh+'.json',request(f,fresh));tick(1000);const reads=site.count('GET gate');await run(relay);
  const answers=readGateFile(f.gate()).answers;assert.equal(answers[0],fresh,'The new request was not answered: '+answers.join(','));assert.equal(answers.length,8);assert.equal(site.count('GET gate'),reads+1);await run(relay,4);assert.equal(site.count('GET gate'),reads+1);
  // A leftover that the tool removes is forgotten with it.
  for(const id of old)f.root.requests.items.delete('fresh-'+id+'.json');await run(relay,2);const again=uuid();f.root.requests.items.set('fresh-'+again+'.json',request(f,again));tick(1000);await run(relay);assert.deepEqual(readGateFile(f.gate()).answers,[again,fresh]);}
 // More unanswered requests than one turn takes are answered over the next turns, and the window says so once.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site),all=[];for(let i=0;i<RELAY.requests_per_cycle+5;i++){const id=uuid();all.push(id);f.root.requests.items.set('fresh-'+id+'.json',request(f,id));}
  await run(relay);const named=new Set(readGateFile(f.gate()).answers);await run(relay);for(const id of readGateFile(f.gate()).answers)named.add(id);assert.ok(named.size>=9&&[...named].every(id=>all.includes(id)));assert.equal(relay.view().events.filter(e=>/More requests are waiting than one turn reads/.test(e.title)).length,1);}
 console.log('PASS: a new packet behind 450 answered ones is placed on the first turn and each answer on disk is opened once; more work than one turn takes is said once and finished on the next turns; an answer file that is empty, cut short or of another format does not finish a packet, which is answered again whole; a fresh request behind 45 unreadable or long-answered ones is answered on the next turn');
}

// 21. The clock of the Mac is set back. The relay carries on at once and does not wait for the old time to come round again.
{
 const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);await run(relay,8);const still=site.ownerPut('I-w:reference',PNG);await run(relay,2);
 // A packet in the middle of waiting out a fault, so it has a time before which it is not tried again.
 const sent=offer(f,{step:'music',bytes:enc('SYNTHETIC bed for the clock test'),ext:'.mp3',name:'bed.mp3'});site.before=(r,name)=>name==='POST register'?{status:503,json:null}:null;await run(relay);assert.equal(site.count('POST register'),1);site.before=null;
 const from=site.seen.length,writes=f.gates.length;tick(-3600000);site.ownerDecides(still);
 const report=await run(relay);
 assert.ok(site.seen.slice(from).some(s=>s.name==='GET probe'),'Nothing was asked after the clock went back');assert.equal(report.gate_read,true);assert.ok(f.gates.length>writes);
 const file=readGateFile(f.gate());assert.equal(file.steps.find(s=>s.id==='I-w:reference').state,'approved','The owner\'s approval is not in the gate file on the first turn after the clock went back');assert.ok(Date.parse(file.checked_at)<=clock,'The file is dated by the clock as it now stands');
 assert.equal(site.count('POST register'),2,'A packet that was waiting out a fault is tried on that turn');assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));
 // From there it runs as ever: a check a turn, and the session's rule reads the file as current.
 const probes=site.count('GET probe');await run(relay,12);assert.equal(site.count('GET probe'),probes+12);assert.notEqual(mayProduce(f.gate(),'I-w:clip',{quote:1,tier:'final',now:clock,project_id:PROJECT}).code,'stale_gate');
 // A clock that goes forward is a window that slept: nothing special, the next turn asks.
 tick(7200000);const woke=await run(relay);assert.equal(woke.gate_read,true);assert.deepEqual(site.outside(),[]);
 console.log('PASS: after the clock of the Mac was set back an hour the next turn asked the Site, read the gate with the owner\'s newest approval in it, and tried a packet that had been waiting out a fault');
}

// 22. What the owner sets reaches the session's check on the relay's next turn, and the window counts what waits on him as the bar does.
{
 // TURN is the window's own timer: one turn every five seconds, whatever the relay's other times are.
 const TURN=5000,site=makeSite(),f=makeFolder(),relay=relayFor(f,site),ask=(quote=1)=>mayProduce(f.gate(),'I-w:reference',{quote,now:clock,project_id:PROJECT});
 await run(relay,8);assert.equal(ask().code,'pass');
 // A hold on everything, tapped a moment after a turn. THE LIMIT, stated: until the relay next asks, the folder holds the gate from before his tap, so a job
 // under 12 credits still passes there. The Site refuses the file when it is placed (section 6); the credits of such a job are already spent.
 await relay.cycle();tick(200);const tapped=clock;site.line.holds=[{id:'00000000-0000-4000-8000-0000000000e1',steps:'all',reason:'Stop, the client called',set_at:iso(clock),set_by:'owner',lifted_at:null}];site.line.revision++;
 assert.equal(ask(2.75).code,'pass','Before the relay next asks, the file in the folder is the one from before his tap');
 // The next turn, 4.8 seconds later, asks the Site, reads the gate and writes it: from then every step is held in his words.
 tick(TURN-200);const reads=site.count('GET gate'),turn=await relay.cycle();assert.equal(turn.gate_read,true,'The turn after his tap did not read the gate');assert.equal(site.count('GET gate'),reads+1);assert.ok(clock-tapped<=TURN);
 assert.deepEqual([ask(2.75).code,ask(2.75).reason],['held','This step is on hold: Stop, the client called']);assert.equal(readGateFile(f.gate()).steps.every(s=>s.held===true),true);
 // Lifted: open again on the next turn.
 tick(200);site.line.holds[0].lifted_at=iso(clock);site.line.revision++;assert.equal(ask().code,'held');tick(TURN-200);await relay.cycle();assert.equal(ask().code,'pass');assert.ok(!('holds' in f.gate()));
 // A spending cap travels the same way: one turn, and a quote above what remains is refused.
 tick(200);site.line.allocations=[{id:'00000000-0000-4000-8000-0000000000e2',steps:['I-w:reference'],cap:{amount_minor:200,scale:2,unit:'HF'},attempts:null,words:'Two credits for this still',set_at:iso(clock),set_by:'owner',ended_at:null}];site.line.revision++;
 assert.equal(ask(2.75).code,'pass');tick(TURN-200);await relay.cycle();assert.equal(ask(2.75).code,'over_cap');assert.equal(ask(2).code,'pass');assert.equal(readGateFile(f.gate()).allocations.length,1);
 tick(200);site.line.allocations[0].ended_at=iso(clock);site.line.revision++;tick(TURN-200);await relay.cycle();assert.equal(ask(2.75).code,'pass');assert.ok(!('allocations' in f.gate()));assert.deepEqual(site.outside(),[]);tick(5000);

 // The window's "waiting on you" is the bar's own count. A draft that waits while its reference was sent back is nobody's move: he cannot approve it, so it is not counted.
 const bar=()=>railFor(readGateFile(f.gate()).steps,site.line.shots).counts.waiting_on_you,shown=()=>relay.view().gate.waiting_on_owner;
 assert.deepEqual([shown(),bar()],[0,0]);
 const still=offer(f);await run(relay);assert.deepEqual([shown(),bar()],[1,1],'A still that waits on him is counted once');
 const stillVersion=site.current('I-w:reference');site.ownerDecides(stillVersion);const clip=offer(f,{step:'I-w:clip',bytes:MP4,ext:'.mp4',name:'take 1.mp4',candidate:{tier:'final',inputs:[{node_id:'I-w:reference',sha256:still.digest}]}});await run(relay,2);
 assert.ok(f.read(clip.stepName,clip.folderName,'RECEIPT.json'));assert.deepEqual([shown(),bar()],[1,1]);
 site.ownerDecides(stillVersion,'changes_requested');await run(relay,2);
 {const step=readGateFile(f.gate()).steps.find(s=>s.id==='I-w:clip');assert.deepEqual([step.state,step.awaiting_decision],['blocked',true]);}
 assert.equal(bar(),0);assert.equal(shown(),0,'The window counts a file he cannot decide on as waiting on him');
 // A gate that opens nothing counts nothing.
 site.stage='disabled';await run(relay);assert.equal(relay.view().gate.waiting_on_owner,0);assert.equal(relay.view().gate.readable,false);f.audit();
 console.log('PASS: a hold and a spending cap reach the session\'s check on the relay\'s next turn, within '+TURN/1000+' s of his tap, and are gone from it one turn after he lifts or ends them; until that turn the folder holds the older gate, which is the stated limit; the window counts what waits on the owner by the bar\'s own rule');
}

// 23. Delivery, the first half. After each verified gate it writes into the folder, the relay tells the Site which revision of the line that
// gate holds and when it was read, so the owner's screen can say that his decision got that far. It is a report and nothing more.
{
 // The id a carried report is sent under, worked out here from the contract: g, then 32 hex of the SHA-256 of the revision and the read time as one JSON list.
 const carriedId=b=>PROJECT+':r:g'+sha(Buffer.from(JSON.stringify([b.line_revision,b.read_at]))).slice(0,32),ask=f=>mayProduce(f.gate(),'I-w:reference',{quote:1,now:clock,project_id:PROJECT});
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);await run(relay);
  const [first]=site.bodies(CARRIED),gate0=f.gate();assert.deepEqual(Object.keys(first),FIELDS.relay_carried);assert.deepEqual([first.line_revision,first.read_at],[gate0.line_revision,gate0.read_at]);assert.equal(first.event_id,carriedId(first));assert.match(first.event_id,/^sample-a:r:g[a-f0-9]{32}$/);
  assert.deepEqual(site.delivery(),{carried_revision:site.line.revision,carried_at:gate0.read_at,seen:{}});assert.deepEqual([relay.view().delivery.reported_revision,relay.view().delivery.off],[site.line.revision,false]);
  // A session's still is placed, and the owner sends it back. Until the relay's next turn nothing says his decision was carried.
  offer(f);await run(relay);const reports=site.count(CARRIED),tapped=clock,decision=site.ownerDecides(site.current('I-w:reference'),'changes_requested'),savedAt=site.line.revision,record=clone(site.line);
  assert.ok(site.delivery().carried_revision<savedAt,'His decision reads as carried before any gate held it');
  await run(relay);
  const told=site.bodies(CARRIED).at(-1),gate=readGateFile(f.gate());assert.equal(site.count(CARRIED),reports+1);assert.deepEqual([told.line_revision,told.read_at],[savedAt,gate.read_at]);assert.equal(told.event_id,carriedId(told));
  // What was reported is so: the gate in the folder holds that revision, and his decision is in it.
  assert.equal(gate.line_revision,savedAt);assert.deepEqual(gate.steps.find(s=>s.id==='I-w:reference').decisions.map(d=>d.decision),['changes_requested']);
  assert.ok(site.delivery().carried_revision>=savedAt&&Date.parse(site.delivery().carried_at)-tapped<=RELAY.probe_ms,'His decision was in the folder, and reported, within one turn');
  // The report touched nothing: the same record at the same revision, and the request names no decision.
  assert.deepEqual(site.line,record);assert.equal(site.line.revision,savedAt);for(const s of site.seen)if(s.name===CARRIED)assert.ok(!s.request.body.includes(decision));
  // Said once for a revision: the read 30 seconds later, every confirmation and the reads that follow add nothing.
  await run(relay,120);assert.equal(site.count(CARRIED),reports+1);assert.ok(site.count('GET gate')>=4);
  // A window that opens again with what the last one remembered says nothing twice: the revision it reported stays reported, with the time it was first carried.
  assert.deepEqual(relay.remembered().carried,{revision:savedAt,at:relay.view().delivery.reported_at});const firstCarried=site.delivery().carried_at;
  const reopened=relayFor(f,site,{remembered:relay.remembered()});await run(reopened,3);assert.equal(site.count(CARRIED),reports+1,'A reopened window reported the same revision again');assert.deepEqual([reopened.view().delivery.reported_revision,site.delivery().carried_at],[savedAt,firstCarried]);
  // The next revision is reported by it as by any window.
  site.ownerPut('music');await run(reopened);assert.equal(site.count(CARRIED),reports+2);assert.equal(site.bodies(CARRIED).at(-1).line_revision,savedAt+1);
  // A memory that cannot be read as one is not believed, and a window with no memory says where the folder stands once more. The Site's answer is the same revision.
  for(const [i,carried] of [{revision:String(savedAt+1),at:clock},{revision:-1,at:clock},{revision:savedAt+1},{revision:1.5,at:clock},'all',null,[savedAt+1,clock]].entries()){const forgot=relayFor(f,site,{remembered:{readings:{},carried}});await run(forgot,2);assert.equal(site.count(CARRIED),reports+3+i,'A memory that is no memory was believed: '+text(carried));}
  assert.equal(site.delivery().carried_revision,savedAt+1);assert.deepEqual(site.outside(),[]);f.audit();}
 // A reply that never arrives: the very same request goes again at the relay's pace, and the Site keeps one row.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);let lose=1;site.after=(r,name)=>name===CARRIED&&lose-->0?{status:0,json:null}:null;
  await run(relay);assert.deepEqual([site.count(CARRIED),site.carried.length,relay.view().delivery.reported_revision],[1,1,null]);
  await run(relay,2);assert.equal(site.count(CARRIED),1,'A report was sent again before the relay\'s pace allowed');tick(RELAY.retry_ms);await run(relay);
  assert.equal(site.count(CARRIED),2);assert.deepEqual(site.bodies(CARRIED)[1],site.bodies(CARRIED)[0]);assert.equal(site.carried.length,1);assert.equal(relay.view().delivery.reported_revision,site.line.revision);await run(relay,6);assert.equal(site.count(CARRIED),2);}
 // A Site that fails for a while. The relay carries on as before, and when the Site takes reports again it is told the newest revision only.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site),down={status:503,json:{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}};site.before=(r,name)=>name===CARRIED?down:null;
  await run(relay,4);site.ownerPut('music');const sent=offer(f);await run(relay,4);
  assert.ok(site.count(CARRIED)>=2);assert.equal(site.carried.length,0);assert.equal(relay.view().problem,null,'A report that fails is not a fault of the relay');assert.ok(readGateFile(f.gate()));assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'),'A failing report kept a file from being placed');
  site.before=null;tick(RELAY.retry_ms);await run(relay);assert.deepEqual(site.carried.map(row=>row.line_revision),[site.line.revision]);
  // Shot S7b of that for one revision and the relay stops trying it, says so once, and tries again for the next revision.
  site.before=(r,name)=>name===CARRIED?down:null;site.ownerPut('endcard');for(let i=0;i<60;i++){await run(relay);tick(RELAY.retry_ms);}
  const gaveUp=site.count(CARRIED);await run(relay,20);assert.equal(site.count(CARRIED),gaveUp);assert.equal(relay.view().events.filter(e=>e.kind==='delivery'&&/did not take the report/.test(e.title)).length,1);assert.equal(relay.view().problem,null);
  site.ownerDecides(site.current('endcard'));await run(relay);assert.equal(site.count(CARRIED),gaveUp+1);}
 // While the commercial is not at review the Site takes no report. It is offered once after each verified read and no more often, and it goes up when review returns.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);site.stage='intake';site.rolloutRevision++;await run(relay);
  assert.deepEqual([site.count(CARRIED),site.carried.length],[1,0]);await run(relay,5);assert.equal(site.count(CARRIED),1,'A report the Site cannot take yet was sent on every turn');
  site.stage='review';site.rolloutRevision++;await run(relay);assert.deepEqual(site.carried.map(row=>row.line_revision),[site.line.revision]);assert.equal(relay.view().problem,null);}
 // Nothing is reported that is not so. A gate that could not be read as one, and a gate that could not be written, are never said to be in the folder.
 {const odd=makeSite(),g=makeFolder(),relay=relayFor(g,odd),shot=odd.ownerPut('I-w:reference',PNG);odd.ownerDecides(shot);const clip=odd.ownerPut('I-w:clip',MP4);delete odd.line.candidates[clip.id];
  await run(relay,8);assert.equal(readGateFile(g.gate()),null);assert.equal(odd.count(CARRIED),0,'A file that opens nothing was reported as carried');assert.equal(odd.delivery().carried_revision,null);}
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);f.deny=op=>op==='writeGate';await run(relay,3);assert.equal(site.count(CARRIED),0,'A gate that never reached the folder was reported as carried');f.deny=null;await run(relay);assert.equal(site.count(CARRIED),1);assert.equal(site.bodies(CARRIED)[0].read_at,f.gate().read_at);}
 // A Site that does not take the report yet. A Site from before this release reads it as a save that names no revision, a Site may say outright that it
 // does not know the action, and a Site whose database has no table for the reports answers 200 and says it noted nothing. In each case the relay asks once,
 // says so once, never says the review screen was told, and everything else goes on exactly as before. It asks again once for each reread of four minutes,
 // so a window left open reports by itself once the Site takes reports, and it never asks more often than that.
 for(const [what,make,answer] of [['a Site from before this release',()=>makeSite({knowsDelivery:false}),null],['a Site that says the action is unknown',()=>makeSite(),{status:400,json:{error:'Unknown production action'}}],['a Site with no table for the reports',()=>makeSite(),{status:200,json:{noted:null,receipt:{status:'not_recorded',event_id:'x'},server_time:iso(T0)}}]]){
  const site=make(),f=makeFolder(),relay=relayFor(f,site),sent=offer(f);site.before=(r,name)=>answer&&(name===CARRIED||name===SEEN)?answer:null;
  await run(relay,3);assert.equal(site.count(CARRIED),1,what+': the report was tried more than once');
  assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'),what);assert.ok(readGateFile(f.gate()),what);assert.equal(relay.view().problem,null,what);assert.equal(site.line.versions.filter(v=>v.node_id==='I-w:reference').length,1,what);
  const record=()=>clone({line:site.line,events:[...site.events.keys()],reports:[...site.reports.keys()]}),decision=site.ownerDecides(site.current('I-w:reference'),'changes_requested'),before=record();ack(f,decision);await run(relay,3);
  assert.deepEqual([site.count(CARRIED),site.count(SEEN)],[1,1],what+': an acknowledgement is tried once as well');assert.deepEqual(readGateFile(f.gate()).steps.find(s=>s.id==='I-w:reference').decisions.map(d=>d.decision),['changes_requested'],what+': his decision still reaches the folder');
  // Forty turns on, inside the four minutes: nothing more was asked. Five minutes in, each report has been asked once more and no more than that.
  await run(relay,40);assert.deepEqual([site.count(CARRIED),site.count(SEEN)],[1,1],what+': asked again inside four minutes');
  await run(relay,20);assert.deepEqual([site.count(CARRIED),site.count(SEEN)],[2,2],what+': one more try for each report once four minutes have passed');assert.deepEqual(record(),before,what+': a report the Site does not know left something behind');
  assert.equal(relay.view().delivery.off,true);assert.equal(relay.view().delivery.reported_revision,null,what+': the window says the review screen was told');assert.ok(!relay.view().events.some(e=>e.kind==='seen'),what+': the window says a decision was read on a Site that kept nothing');assert.deepEqual(relay.view().events.filter(e=>e.kind==='delivery').map(e=>e.title),['This Site did not take a delivery report, so none are sent for now'],what);assert.match(relay.view().events.find(e=>e.kind==='delivery').detail.join(' '),/asks again every four minutes.*Reload this window/,what);assert.equal(ask(f).code,'pass',what+': the step he sent back is open for a retake, as it always was');
  // Over an hour of turns the tries stay at one for each four minutes, however often the line moves in between.
  {const tries=site.count(CARRIED),from=clock;for(let i=0;i<12;i++){site.ownerPut('music');await run(relay,60);}const allowed=Math.ceil((clock-from)/RELAY.reread_ms)+1;assert.ok(site.count(CARRIED)-tries<=allowed&&site.count(CARRIED)-tries>=12,what+': '+(site.count(CARRIED)-tries)+' tries in an hour');}
  // A new window is a new session: it asks at once, in case the Site has been published since.
  {const tries=[site.count(CARRIED),site.count(SEEN)];await run(relayFor(f,site),3);assert.deepEqual([site.count(CARRIED),site.count(SEEN)],[tries[0]+1,tries[1]+1],what);}assert.deepEqual(site.outside(),[]);f.audit();
 }
 // THE SITE BEGINS TO TAKE REPORTS while the window stays open: the table arrives, or this release returns after a roll back. Within one reread the window
 // reports the gate that is in the folder now and carries what the session read, and it no longer says that this Site takes no reports.
 for(const [what,answer] of [['the previous release, which reads a report as a save with no revision',null],['a Site with no table for the reports',{status:200,json:{noted:null,receipt:{status:'not_recorded',event_id:'x'},server_time:iso(T0)}}]]){
  const site=makeSite({knowsDelivery:!!answer,decisionId:id=>PROJECT+':'+id}),f=makeFolder(),relay=relayFor(f,site);site.before=(r,name)=>answer&&(name===CARRIED||name===SEEN)?answer:null;offer(f);
  await run(relay);assert.equal(relay.view().delivery.off,true,what);const decision=site.ownerDecides(site.current('I-w:reference'),'changes_requested');ack(f,decision);await run(relay,3);assert.deepEqual([site.carried.length,site.seenAt.size],[0,0],what);
  // The Site takes reports from here on, and the line moves twice more.
  site.knowsDelivery=true;site.before=null;site.ownerPut('music');site.ownerPut('endcard');const from=clock;await run(relay,Math.ceil((RELAY.reread_ms+10000)/5000));
  assert.ok(clock-from<=RELAY.reread_ms+15000);assert.equal(site.carried.at(-1)?.line_revision,site.line.revision,what+': the gate in the folder was never reported');assert.deepEqual([...site.seenAt.keys()],[decision],what+': what the session read was never carried');
  assert.equal(relay.view().delivery.off,false,what);assert.equal(relay.view().delivery.reported_revision,site.line.revision,what);assert.deepEqual(site.outside(),[]);f.audit();
 }
 // Whatever the Site answers to a report, the relay is never stopped by it: a 401 or a 403 there locks no gate and shows no problem.
 for(const status of [401,403,404,422,500,0]){const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);site.before=(r,name)=>name===CARRIED?{status,json:status?{error:'No'}:null}:null;const report=await run(relay,8);
  assert.equal(report.problem,null,'HTTP '+status);assert.ok(readGateFile(f.gate()),'HTTP '+status+' to a report locked the gate');assert.equal(ask(f).code,'pass','HTTP '+status);assert.equal(site.carried.length,0);assert.equal(relay.view().delivery.reported_revision,null);}
 // A relay that was paused sends no report.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);await run(relay);await relay.hold();site.ownerPut('music');const sent=site.seen.length;await run(relay,4);assert.equal(site.seen.length,sent);}
 console.log('PASS: after each verified gate with a newer revision the relay reports that revision and its read time once, within one turn of the owner\'s decision, with no touch on the line; a lost reply sends the same request again and the Site keeps one row; a failing Site, a commercial outside review and a Site that does not know the report yet change nothing else; a gate that could not be read or written is never reported');
}

// 24. Delivery, the second half. The session's tool leaves one small file the first time it prints a decision of the owner. The relay carries each once.
{
 const seenId=b=>PROJECT+':r:s'+sha(Buffer.from(JSON.stringify([b.decision_ids,b.seen_at]))).slice(0,32),KEYS_OF=['format','project_id','decision_id','step','seen_at'];
 // A commercial whose decisions carry its own prefix, as every commercial but the pilot does. A still is placed and the owner sends it back.
 const start=async()=>{const site=makeSite({decisionId:id=>PROJECT+':'+id}),f=makeFolder(),relay=relayFor(f,site);offer(f);await run(relay);const decision=site.ownerDecides(site.current('I-w:reference'),'changes_requested');await run(relay);return {site,f,relay,decision};};
 {const {site,f,relay,decision}=await start();assert.equal(site.count(SEEN),0);assert.deepEqual(site.delivery().seen,{});
  // Two seconds before the relay's next turn the tool prints his decision and leaves its file. Where the id has a colon the name has an underscore.
  const printed=clock-2000,left=ack(f,decision,{at:printed}),from=site.seen.length;assert.equal(left.name,decision.replace(':','_')+'.json');assert.equal(left.name,seenName(decision));assert.deepEqual(Object.keys(left.body),KEYS_OF);
  await run(relay);
  assert.deepEqual(site.seen.slice(from).map(s=>s.name),['GET probe',SEEN]);const [body]=site.bodies(SEEN);
  assert.deepEqual(Object.keys(body),FIELDS.relay_seen);assert.deepEqual([body.decision_ids,body.seen_at],[[decision],iso(printed)]);assert.equal(body.event_id,seenId(body));assert.match(body.event_id,/^sample-a:r:s[a-f0-9]{32}$/);
  assert.deepEqual(site.delivery().seen,{[decision]:iso(printed)});assert.ok(site.delivery().carried_revision>=site.line.revision,'Carried and seen are both on the Site');
  assert.deepEqual(relay.view().events.filter(e=>e.kind==='seen').map(e=>[e.step,e.title,e.detail]),[['I-w:reference','The session\'s tool read your decision',[]]]);
  // Carried once, by this window and by the next one that remembers. A window that forgot sends the very same request, and the Site keeps one time.
  const record=clone(site.line);await run(relay,40);assert.equal(site.count(SEEN),1);assert.deepEqual(relay.remembered().seen,[left.name]);
  await run(relayFor(f,site,{remembered:relay.remembered()}),3);assert.equal(site.count(SEEN),1);
  await run(relayFor(f,site),3);assert.equal(site.count(SEEN),2);assert.deepEqual(site.bodies(SEEN)[1],body);assert.deepEqual(site.delivery().seen,{[decision]:iso(printed)});
  // A memory that holds something else is not believed: only names an acknowledgement can have are kept from it.
  await run(relayFor(f,site,{remembered:{readings:{},seen:['../GATE.json',7,null,'a b.json']}}),2);assert.equal(site.count(SEEN),3);
  for(const [i,seen] of ['all',{[left.name]:true},7,null].entries()){await run(relayFor(f,site,{remembered:{readings:{},seen}}),2);assert.equal(site.count(SEEN),4+i,'A memory that is no list was believed, or stopped the relay: '+text(seen));}
  // Nothing was written into that folder or removed from it, the line is as it was, and only the seen report names his decision.
  assert.deepEqual([...f.root.seen.items.keys()],[left.name]);assert.deepEqual(f.removed,[]);assert.ok(f.writes.every(w=>w.name==='RECEIPT.json'));assert.deepEqual(site.line,record);
  for(const s of site.seen)assert.equal(typeof s.request.body==='string'&&s.request.body.includes(decision),s.name===SEEN);assert.deepEqual(site.outside(),[]);f.audit();}
 // What the session has read goes up before any file is placed, since a file can take minutes.
 {const {site,f,relay,decision}=await start();ack(f,decision);offer(f,{step:'music',bytes:enc('SYNTHETIC music bed'),ext:'.mp3',name:'bed.mp3'});const from=site.seen.length;await run(relay);
  assert.deepEqual(site.seen.slice(from).map(s=>s.name),['GET probe',SEEN,'GET receipt','POST register','PUT bytes','GET probe','GET gate',CARRIED]);}
 // At most fifty to a request, oldest first, each once. An id the Site has never heard of is still carried: what counts as a decision is the Site's to say.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);await run(relay);const base=clock-600000,ids=Array.from({length:120},(_,i)=>{const id=uuid();ack(f,id,{step:'script',at:base+i*1000});return id;});
  await run(relay,3);const bodies=site.bodies(SEEN);assert.deepEqual(bodies.map(b=>b.decision_ids.length),[50,50,20]);assert.deepEqual(bodies.flatMap(b=>b.decision_ids),ids);
  // One time for a request: the newest moment the tool wrote down among the files it carries.
  assert.deepEqual(bodies.map(b=>b.seen_at),[iso(base+49000),iso(base+99000),iso(base+119000)]);for(const b of bodies)assert.equal(b.event_id,seenId(b));
  await run(relay,10);assert.equal(site.count(SEEN),3);assert.equal(f.calls.filter(c=>c[0]==='openSeen').length,120,'Each acknowledgement is opened once');assert.equal(relay.remembered().seen.length,120);
  assert.deepEqual(relay.view().events.filter(e=>e.kind==='seen').map(e=>e.title),Array(3).fill(0).map((_,i)=>'The session\'s tool read '+[20,50,50][i]+' of your decisions'));f.audit();}
 // A file that is not exactly an acknowledgement is refused here. Nothing is sent for it, it is said once, and it is not opened again.
 const bad=[
  ['an unknown key',{patch:b=>({...b,note:'x'})}],['an action and an approval riding along',{patch:b=>({...b,action:'review',decision:'approved',scopes:['realism']})}],['another format',{patch:b=>({...b,format:'tsdpl-seen.v2'})}],['no format',{patch:b=>{const out={...b};delete out.format;return out;}}],['no step',{patch:b=>{const out={...b};delete out.step;return out;}}],
  ['a step that is a path',{patch:b=>({...b,step:'../requests'})}],['a step that is a list',{patch:b=>({...b,step:['I-w:reference']})}],['a time that is no time',{patch:b=>({...b,seen_at:'just now'})}],['a time with no zone',{patch:b=>({...b,seen_at:'2026-10-08T12:00:00'})}],['a time that is a number',{patch:b=>({...b,seen_at:T0})}],
  ['an id that is two words',{patch:b=>({...b,decision_id:'two words'})}],['an id that is a list',{patch:b=>({...b,decision_id:[b.decision_id]})}],['markup for an id',{patch:b=>({...b,decision_id:'<script>alert(1)</script>'})}],['an id too long to be one',{patch:b=>({...b,decision_id:'x'.repeat(161)})}],['the id of another decision inside',{patch:b=>({...b,decision_id:PROJECT+':'+uuid()})}],
  ['a name for another decision',{name:ackName(PROJECT+':'+uuid())}],['text that is not JSON',{text:'{'}],['a list',{text:'[]'}],['a word',{text:'"review"'}],['nothing',{text:''}],['a file too large to be one',{entry:{kind:'file',bytes:enc('{}'),size:RELAY.seen_bytes+1}}],
 ];
 for(const [what,how] of bad){const {site,f,relay,decision}=await start();ack(f,decision,how);await run(relay,4);
  assert.equal(site.count(SEEN),0,what+': something was sent');const said=relay.view().events.filter(e=>e.kind==='seen_refused');assert.equal(said.length,1,what+': said '+said.length+' times');assert.match(said[0].title,/refused here and nothing was sent/,what);assert.ok(said[0].detail.length>0,what);
  assert.doesNotMatch(text(said),/<|alert|two words|\.\.\/|xxxx/,what+': the window repeats what the file said');assert.equal(f.calls.filter(c=>c[0]==='openSeen').length,1,what+': opened again');assert.deepEqual(site.delivery().seen,{},what);f.audit();}
 // One written for another commercial is left alone, with its own words.
 for(const other of ['cove','pilot']){const {site,f,relay,decision}=await start();ack(f,decision,{project:other});await run(relay,4);assert.equal(site.count(SEEN),0,other);assert.deepEqual(relay.view().events.filter(e=>e.kind==='seen_refused').map(e=>[e.title,e.detail]),[['An acknowledgement written for another commercial was left alone and nothing was sent',[]]]);}
 // A step this commercial does not have: passed over without a word and opened once.
 {const {site,f,relay,decision}=await start();ack(f,decision,{step:'Z-z:reference'});await run(relay,4);assert.equal(site.count(SEEN),0);assert.equal(relay.view().events.filter(e=>e.kind==='seen_refused').length,0);assert.equal(f.calls.filter(c=>c[0]==='openSeen').length,1);}
 // Names an acknowledgement cannot have are never opened. The id as it stands, colon and all, is one of them: a browser will not hand such a name out, so the tool must not write it.
 {const {site,f,relay,decision}=await start(),good=text({format:'tsdpl-seen.v1',project_id:PROJECT,decision_id:decision,step:'I-w:reference',seen_at:iso(clock)});
  for(const name of [decision+'.json','../GATE.json','a b.json','.json','_'+ackName(decision),ackName(decision)+'.bak',ackName(decision).replace('.json','.JSON'),'x'.repeat(161)+'.json','seen.txt'])f.root.seen.items.set(name,f.file(good));
  f.root.seen.items.set(ackName(decision),{kind:'other'});f.root.seen.items.set(ackName(PROJECT+':'+uuid()),f.dir());
  await run(relay,4);assert.equal(f.calls.filter(c=>c[0]==='openSeen').length,0);assert.equal(site.count(SEEN),0);assert.deepEqual(f.writes.filter(w=>w.name!=='RECEIPT.json'),[]);f.audit();}
 // A time that has not come yet on this Mac's clock is carried as now: the relay never says something was seen in the future.
 {const {site,f,relay,decision}=await start();ack(f,decision,{at:clock+3600000});const sentAt=clock;await run(relay);assert.deepEqual(site.bodies(SEEN).map(b=>[b.decision_ids,b.seen_at]),[[[decision],iso(sentAt)]]);}
 // A reply that never arrives: the same request again at the relay's pace, one time kept. A Site that fails is waited out the same way.
 {const {site,f,relay,decision}=await start();let lose=1;site.after=(r,name)=>name===SEEN&&lose-->0?{status:0,json:null}:null;ack(f,decision);await run(relay);
  assert.deepEqual([site.count(SEEN),site.seenAt.size,relay.view().events.filter(e=>e.kind==='seen').length],[1,1,0]);await run(relay,2);assert.equal(site.count(SEEN),1);tick(RELAY.retry_ms);await run(relay);
  assert.equal(site.count(SEEN),2);assert.deepEqual(site.bodies(SEEN)[1],site.bodies(SEEN)[0]);assert.equal(site.seenAt.size,1);assert.equal(relay.view().events.filter(e=>e.kind==='seen').length,1);await run(relay,10);assert.equal(site.count(SEEN),2);}
 {const {site,f,relay,decision}=await start();site.before=(r,name)=>name===SEEN?{status:503,json:null}:null;ack(f,decision);for(let i=0;i<5;i++){await run(relay);tick(RELAY.retry_ms);}
  assert.equal(site.count(SEEN),5);assert.equal(new Set(site.seen.filter(s=>s.name===SEEN).map(s=>s.request.body)).size,1,'The request changed between tries');assert.equal(relay.view().problem,null);site.before=null;await run(relay);assert.equal(site.seenAt.size,1);}
 // Several the Site refuses together are each tried once more alone, so one bad file does not keep the others back. A refusal is said in the Site's words.
 {const {site,f,relay,decision}=await start(),poison=uuid(),other=uuid(),words='One of these is not a decision of this commercial';
  site.before=(r,name)=>name===SEEN&&JSON.parse(r.body).decision_ids.includes(poison)?{status:422,json:{error:words}}:null;ack(f,decision,{at:clock-3000});ack(f,poison,{at:clock-2000});ack(f,other,{step:'script',at:clock-1000});
  await run(relay,8);assert.deepEqual(site.bodies(SEEN).map(b=>b.decision_ids),[[decision,poison,other],[decision],[poison],[other]]);assert.deepEqual([...site.seenAt.keys()],[decision,other]);
  assert.deepEqual(relay.view().events.filter(e=>e.kind==='seen_refused').map(e=>[e.title,e.detail]),[['The app did not take an acknowledgement from this folder',[words]]]);await run(relay,10);assert.equal(site.count(SEEN),4);}
 // Two windows in two browsers are not kept apart by the lock. Each carries the acknowledgement, as the very same request, and the Site keeps one time. A report
 // names no revision, so a line that moves between the two changes nothing about it.
 {const {site,f,relay,decision}=await start(),other=relayFor(f,site);await run(other);const left=ack(f,decision,{at:clock-1000});await relay.cycle();site.ownerPut('music');await other.cycle();
  assert.equal(site.count(SEEN),2);assert.deepEqual(site.bodies(SEEN)[0],site.bodies(SEEN)[1]);assert.deepEqual(site.delivery().seen,{[decision]:left.body.seen_at});assert.equal([...site.reports.values()].filter(r=>r.action==='relay_seen').length,1);}
 // Outside review the Site takes none, and a relay that was paused sends none. The files stay where they are.
 {const {site,f,relay,decision}=await start();site.stage='intake';site.rolloutRevision++;ack(f,decision);await run(relay,5);assert.ok(site.count(SEEN)<=1);assert.equal(site.seenAt.size,0);site.stage='review';site.rolloutRevision++;await run(relay);assert.equal(site.seenAt.size,1);}
 {const {site,f,relay,decision}=await start();await relay.hold();ack(f,decision);await run(relay,4);assert.equal(site.count(SEEN),0);assert.equal(f.root.seen.items.size,1);
  // The next relay starts from the file that opens nothing, reads the gate, and carries what the session read meanwhile.
  await run(relayFor(f,site));assert.equal(site.seenAt.size,1);}
 console.log('PASS: an acknowledgement the tool left is carried once as the decision\'s id and the time the tool wrote down, before any file is placed, at most fifty to a request and oldest first; a window that forgot, and a second window in another browser, send the identical request and the Site keeps one time; '+bad.length+' files that are not exactly an acknowledgement, two written for another commercial, nine names an acknowledgement cannot have, a link and a folder send nothing; a lost reply, a failing Site and a refused batch are each settled without a second copy; nothing is ever written into that folder');
}

// 25. A long upload does not read as a closed relay. While one turn is busy with the bytes of a large file it asks the Site nothing, and the Site would hear
// nothing from this relay for as long as the upload takes. The window's tick calls beat() while a turn is busy: the plain check, one of the ten shapes, sent
// apart from the turn's own requests at most once in twenty seconds, with its answer dropped.
{
 assert.equal(RELAY.beat_ms,20000);
 // hold waits for the upload by the clock: the file is hashed first, and on a slow machine that takes more turns of the loop than any fixed count.
 // The bytes of one file are held for as long as the test says. Every request is recorded with the moment it left and the signal it was given.
 // A request that is held ends when it is told to stop, as the browser's own fetch does. stall: a check that never comes back.
 const held=()=>{const site=makeSite(),f=makeFolder(),left=[],flags={stall:false};let release=null,holding=false;
  const gone=signal=>new Promise(resolve=>signal.addEventListener('abort',()=>resolve({status:0,json:null})));
  const relay=relayFor(f,site,{site:{send:(request,signal)=>{const out=site.send(request);left.push({name:site.seen.at(-1).name,at:clock,signal});if(request.method==='GET'&&flags.stall)return gone(signal);if(request.method!=='PUT'||!holding)return out;return Promise.race([gone(signal),new Promise(resolve=>{release=()=>{release=null;resolve(out);};})]);}}});
  return {site,f,relay,left,flags,hold:async()=>{holding=true;const turn=relay.cycle(),until=Date.now()+30000;while(!release&&Date.now()<until)await new Promise(resolve=>setImmediate(resolve));assert.ok(release,'The upload never started');return {turn};},release:()=>{holding=false;release();}};};
 // Seventy seconds of upload with the window's tick every five: a check leaves at least every twenty seconds, and nothing else does.
 {const {site,f,relay,left,hold,release}=held();await run(relay);const sent=offer(f),{turn}=await hold(),before=relay.view(),from=left.length,started=clock;
  for(let s=5;s<=70;s+=5){tick(5000);await relay.beat();}
  const during=left.slice(from),probes=[left.findLast((r,i)=>i<from&&r.name==='GET probe').at,...during.filter(r=>r.name==='GET probe').map(r=>r.at),clock];
  assert.deepEqual(during.map(r=>r.name),['GET probe','GET probe','GET probe'],'Only the check leaves while the bytes are on their way');assert.ok(probes.every((at,i)=>i===0||at-probes[i-1]<=RELAY.beat_ms),'A gap of more than 20 s between checks: '+probes.map(at=>(at-started)/1000).join(', '));
  // A beat is no turn: what the relay knows of the line and when it last carried are as they were, and the window still says a file is on its way.
  const now=relay.view();assert.deepEqual([now.carried_at,now.cycles,now.busy,now.doing?.what,now.gate.line_revision],[before.carried_at,before.cycles,true,'placing',before.gate.line_revision]);
  release();const report=await turn;assert.equal(report.placed,1);assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));assert.deepEqual(site.outside(),[]);
  // With no turn running there is nothing to keep alive, and the turn's own check is the beat.
  const idle=left.length;tick(60000);await relay.beat();await relay.beat();assert.equal(left.length,idle,'A beat left with no turn running');f.audit();}
 // Whatever the Site answers a beat, nothing changes: a lost sign-in or a closed commercial is the turn's own to hear.
 for(const status of [401,403,500,0]){const {site,f,relay,hold,release}=held();await run(relay);const sent=offer(f),{turn}=await hold();
  site.before=(r,name)=>name==='GET probe'?{status,json:status?{error:'No'}:null}:null;for(let s=5;s<=45;s+=5){tick(5000);await relay.beat();}
  assert.equal(relay.view().problem,null,'HTTP '+status+' to a beat');assert.ok(readGateFile(f.gate()),'HTTP '+status+' to a beat locked the gate');site.before=null;release();const report=await turn;assert.equal(report.problem,null,'HTTP '+status);assert.equal(report.placed,1);assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));}
 // Pause still ends the upload in flight after a beat has gone out, a beat in flight is told to stop as well, and a paused relay sends no beat.
 {const {f,relay,left,flags,hold}=held();await run(relay);offer(f);const {turn}=await hold();tick(20000);await relay.beat();tick(20000);
  flags.stall=true;const beating=relay.beat();await new Promise(resolve=>setImmediate(resolve));flags.stall=false;
  const upload=left.find(r=>r.name==='PUT bytes'),inFlight=left.at(-1);assert.equal(inFlight.name,'GET probe');assert.notEqual(inFlight.signal,upload.signal,'The beat has a handle of its own');assert.deepEqual([upload.signal.aborted,inFlight.signal.aborted],[false,false]);await relay.hold();await turn;await beating;
  assert.equal(upload.signal.aborted,true,'The upload in flight was not told to stop once a beat had gone out');assert.equal(inFlight.signal.aborted,true,'The beat in flight was not told to stop');assert.equal(readGateFile(f.gate()),null);assert.equal(f.gate().held,'paused');
  const sent=left.length;tick(60000);await relay.beat();assert.equal(left.length,sent,'A paused relay sent a beat');}
 // Two calls inside twenty seconds are one check.
 {const {f,relay,left,hold,release}=held();await run(relay);offer(f);const {turn}=await hold(),from=left.length;tick(20000);await Promise.all([relay.beat(),relay.beat()]);tick(5000);await relay.beat();assert.equal(left.length-from,1);release();await turn;}
 console.log('PASS: while one file takes over a minute to upload the window keeps the Site hearing from the relay: the plain check leaves at least every 20 s and nothing else does, its answer changes nothing whatever it is, a pause still ends the upload in flight, and with no turn running no beat is sent');
}

// 26. Acknowledgements the Site did not take for a cause that may pass are not dropped for good. After ten minutes of faults the relay sets them aside for
// four minutes, keeps them out of what it remembers, and tries each again by itself, so one that keeps failing never holds a newer one back.
{
 const start=async()=>{const site=makeSite({decisionId:id=>PROJECT+':'+id}),f=makeFolder(),relay=relayFor(f,site);offer(f);await run(relay);const decision=site.ownerDecides(site.current('I-w:reference'),'changes_requested');await run(relay);return {site,f,relay,decision};};
 // The Site fails every seen report for eleven minutes and then recovers: the acknowledgement still arrives, by this same window.
 {const {site,f,relay,decision}=await start(),down={status:503,json:{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}};site.before=(r,name)=>name===SEEN?down:null;const left=ack(f,decision),from=clock;
  while(clock-from<660000)await run(relay);
  assert.equal(site.seenAt.size,0);assert.deepEqual(relay.remembered().seen,[],'An acknowledgement the Site never took is remembered as dealt with');assert.equal(relay.view().problem,null);
  assert.equal(relay.view().events.filter(e=>/has not taken what the session read/.test(e.title)).length,1,'Said once');
  site.before=null;const back=clock;while(clock-back<RELAY.reread_ms+10000)await run(relay);
  assert.deepEqual([...site.seenAt.keys()],[decision],'The acknowledgement was dropped for good');assert.deepEqual(relay.remembered().seen,[left.name]);const sent=site.count(SEEN);await run(relay,60);assert.equal(site.count(SEEN),sent);assert.deepEqual(site.outside(),[]);f.audit();}
 // One the Site answers with 500 every time, and a newer one beside it: the newer one is carried, and the first never is.
 {const {site,f,relay,decision}=await start(),other=PROJECT+':'+uuid();site.before=(r,name)=>name===SEEN&&JSON.parse(r.body).decision_ids.includes(decision)?{status:500,json:{error:'Fault'}}:null;ack(f,decision,{at:clock-9000});const from=clock;
  while(clock-from<630000)await run(relay);ack(f,other,{step:'script',at:clock-1000});const added=clock;while(clock-added<900000&&!site.seenAt.has(other))await run(relay);
  assert.ok(site.seenAt.has(other),'A newer acknowledgement was held back by one that keeps failing');assert.ok(clock-added<=RELAY.reread_ms+15000,'It waited '+(clock-added)/1000+' s');assert.ok(!site.seenAt.has(decision));
  // It is still asked for, alone, once in each four minutes, and never in a request that names the other.
  const tries=site.bodies(SEEN).length,until=clock+1200000;while(clock<until)await run(relay);const later=site.bodies(SEEN).slice(tries);
  assert.ok(later.length>=3&&later.length<=6,later.length+' tries in twenty minutes');assert.ok(later.every(b=>b.decision_ids.length===1&&b.decision_ids[0]===decision));assert.ok(!relay.remembered().seen.includes(ackName(decision)));
  // A window started after the fault sends it again, and this time the Site takes it.
  site.before=null;await run(relayFor(f,site,{remembered:relay.remembered()}),3);assert.ok(site.seenAt.has(decision),'A new window did not send what the last one set aside');}
 // Sixty that keep failing, and one more that the session reads later: the new one is carried on the relay's next turn, ahead of every one that was set aside.
 {const {site,f,relay,decision}=await start(),stuck=new Set([decision,...Array.from({length:59},()=>PROJECT+':'+uuid())]),late=PROJECT+':'+uuid();site.before=(r,name)=>name===SEEN&&JSON.parse(r.body).decision_ids.some(id=>stuck.has(id))?{status:503,json:null}:null;
  let i=0;for(const id of stuck)ack(f,id,{step:'script',at:clock-100000+(i++)});const from=clock;while(clock-from<1500000)await run(relay);assert.equal(site.seenAt.size,0);
  ack(f,late,{step:'script',at:clock-1000});await run(relay,2);assert.ok(site.seenAt.has(late),'An acknowledgement that was never tried waited behind sixty that keep failing');assert.equal(site.seenAt.size,1);assert.equal(relay.view().problem,null);}
 // An answer that says the decision was already marked as read is taken as done, and nothing more is sent for that file.
 {const {site,f,relay,decision}=await start();site.before=(r,name)=>name===SEEN?{status:200,json:{noted:'seen',decision_ids:[decision],at:iso(clock-60000),already:true,receipt:{status:'not_recorded',event_id:JSON.parse(r.body).event_id},server_time:iso(clock)}}:null;const left=ack(f,decision);
  await run(relay,3);assert.equal(site.count(SEEN),1);assert.deepEqual(relay.remembered().seen,[left.name]);assert.equal(relay.view().delivery.off,false);await run(relay,80);assert.equal(site.count(SEEN),1,'A file the Site said was already read was sent again');}
 console.log('PASS: acknowledgements the Site failed to take for ten minutes are set aside and tried again by themselves once in each four minutes, never remembered as dealt with, never in the way of a newer one, and sent again by the next window; an answer that the decision was already read settles the file');
}

// RELEASE 20. The sections below hold the relay to what release 20 asks of it: a shot card and a question are carried once and decide nothing, the check
// says one of four words about the spend guard, a version the Site places beside its step is said so in its receipt, a set of stills reaches him whole,
// and the relay heals itself when a turn stops.
const names=(site,from=0)=>site.seen.slice(from).map(s=>s.name),lacks=(f,sent)=>!f.packet(sent.stepName,sent.folderName).items.has('RECEIPT.json')&&!f.packet(sent.stepName,sent.folderName).items.has('REFUSAL.json');
const bedOf=(f,more={})=>offer(f,{step:'music',bytes:enc('SYNTHETIC music bed '+uuid()),ext:'.mp3',name:'bed.mp3',...more});

// 25. A shot card is carried before any file, receipted with the card's own id and number, and decides nothing.
{
 const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);site.ownerTurnsCardsOn();await run(relay);
 const before=clone(site.line),states=Object.fromEntries(model.nodes(site.line).map(n=>[n.id,site.state(n.id)]));
 // A file written five seconds before the card lies in the outbox with it. The card goes first.
 const bed=bedOf(f,{created:iso(clock-5000)}),sent=card(f),from=site.seen.length,report=await run(relay);
 assert.deepEqual(names(site,from),['GET probe','GET receipt','POST relay_card','GET receipt','POST register','PUT bytes','GET probe','GET gate',CARRIED],'A card is one receipt read and one save, sent before the file that was written before it');
 assert.deepEqual([report.cards,report.placed,report.refused],[1,1,0]);assert.deepEqual(site.outside(),[]);
 const [body]=site.bodies('POST relay_card');
 assert.deepEqual(Object.keys(body),FIELDS.relay_card);assert.equal(body.event_id,cardId(sent));assert.equal(body.event_id,relayEventId(PROJECT,await cardToken({packet_id:sent.id,shot_id:'I-w',sha256:sent.digest})));assert.match(body.event_id,/^sample-a:r:c[a-f0-9]{32}$/);
 assert.deepEqual([body.shot_id,body.sha256,body.reply,body.expected_revision],['I-w',sent.digest,'receipt',before.revision]);assert.deepEqual(body.card,sent.body,'The card that left is the card in the folder, field for field');assert.match(body.card.prompt.text,/\n/,'The prompt keeps its line break');
 // The Site holds one card for the shot and one row with its words. Nothing was decided, no step moved and no version exists at the reference.
 const entry=site.line.cards['I-w'];assert.deepEqual([entry.versions.length,entry.versions[0].number,entry.versions[0].sha256,entry.decisions.length],[1,1,sent.digest,0]);assert.deepEqual(site.cardBodies.get(entry.versions[0].id),sent.body);
 assert.deepEqual(site.line.decisions,before.decisions);assert.deepEqual(site.line.notes,before.notes);assert.equal(site.line.current['I-w:reference'],undefined);for(const [id,state] of Object.entries(states))if(id!=='music')assert.equal(site.state(id),state,id);
 const receipt=f.read(sent.stepName,sent.folderName,'RECEIPT.json');
 assert.deepEqual(Object.keys(receipt),['format','packet_id','sha256','card_id','number','placed_at','link']);
 assert.deepEqual({...receipt,placed_at:''},{format:'tsdpl-card-receipt.v1',packet_id:sent.id,sha256:sent.digest,card_id:entry.versions[0].id,number:1,placed_at:'',link:ORIGIN+'/production-line?project_id=sample-a&step=I-w%3Areference'});assert.ok(stamped(receipt.placed_at));
 assert.equal(f.packet(sent.stepName,sent.folderName).items.has('REFUSAL.json'),false);assert.ok(f.read(bed.stepName,bed.folderName,'RECEIPT.json'));
 // The window lists it with what was placed for him, as a card, in plain words, with the link to the shot's reference step.
 const shown=relay.view().events.find(e=>e.kind==='card');assert.deepEqual([shown.title,shown.step,shown.link],['Shot card v1 for I-w','I-w:reference',receipt.link]);assert.match(shown.detail[0],/^Free\. It waits on you/);
 // A card that has its answer is finished: no later turn sends it, and neither does a relay that remembers nothing.
 await run(relay,6);await run(relayFor(f,site),3);assert.equal(site.count('POST relay_card'),1);assert.equal(entry.versions.length,1);
 // A revised card names the one it replaces by its hash, and is the second card of the shot.
 const second=card(f,{body:cardBody({camera:{side:'subject_right',words:'three quarters from his right'},revises:{sha256:sent.digest,changed:'The camera moved to his right side',addresses_note_ids:[]}})});await run(relay);
 assert.deepEqual([entry.versions.length,f.read(second.stepName,second.folderName,'RECEIPT.json').number],[2,2]);assert.equal(relay.view().events.find(e=>e.kind==='card').title,'Shot card v2 for I-w');
 // The same card again under a new packet id is the Site's refusal, in its words, sent once.
 f.root.outbox.items.get(second.stepName).items.delete(second.folderName);const again=card(f,{body:second.body}),sends=site.count('POST relay_card');await run(relay,4);
 assert.equal(site.count('POST relay_card'),sends+1);assert.deepEqual([f.read(again.stepName,again.folderName,'REFUSAL.json').by,f.read(again.stepName,again.folderName,'REFUSAL.json').reasons],['app',['This exact card is already the current card of the shot']]);assert.equal(entry.versions.length,2);
 f.audit();
 console.log('PASS: a shot card goes before a file that was written before it, as one receipt read and one save under an id named for the packet, the shot and the card\'s hash, with the card field for field; it is receipted with the Site\'s card id, its number and the link to the shot\'s reference step; nothing is decided and no step moves; a revised card is the second, and the same card again is refused once in the Site\'s words');
}

// 26. A card's lost reply, a moved line, a missing table, a Site from before cards, and the Site's own refusals.
{
 // The reply to the save is lost after the Site saved. The relay asks for the receipt and writes the card's receipt from it: one card, one request.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);site.ownerTurnsCardsOn();await run(relay);const sent=card(f);let lost=0;
  site.after=(r,name)=>name==='POST relay_card'&&!lost++?{status:0,json:null}:null;await run(relay);
  assert.equal(site.count('POST relay_card'),1);assert.equal(site.line.cards['I-w'].versions.length,1);assert.deepEqual([f.read(sent.stepName,sent.folderName,'RECEIPT.json').card_id,f.read(sent.stepName,sent.folderName,'RECEIPT.json').number],[site.line.cards['I-w'].versions[0].id,1]);}
 // The reply is lost and the Site cannot say whether it saved. Nothing is sent a second time and nothing is refused: the next relay asks again and settles it.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);site.ownerTurnsCardsOn();await run(relay);const sent=card(f);let deaf=true;
  site.after=(r,name)=>deaf&&(name==='POST relay_card'||name==='GET receipt')&&site.count('POST relay_card')>=1?{status:0,json:null}:null;await run(relay,3,RELAY.retry_ms);
  assert.equal(site.count('POST relay_card'),1);assert.ok(lacks(f,sent),'A card whose outcome is not known is neither receipted nor refused');assert.equal(relay.view().events.filter(e=>e.kind==='waiting'&&/cannot yet say whether this was saved/.test(e.detail[0])).length,1);
  deaf=false;await run(relayFor(f,site));assert.equal(site.count('POST relay_card'),1);assert.equal(site.line.cards['I-w'].versions.length,1);assert.equal(f.read(sent.stepName,sent.folderName,'RECEIPT.json').number,1);}
 // The owner saves between the relay's check and the card. The card is saved once, against the newer revision.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);site.ownerTurnsCardsOn();await run(relay);const sent=card(f);let raced=false;
  site.before=(r,name)=>{if(name==='POST relay_card'&&!raced){raced=true;site.ownerPut('endcard');}return null;};await run(relay);
  const tries=site.bodies('POST relay_card');assert.equal(tries.length,2);assert.equal(tries[1].expected_revision,tries[0].expected_revision+1);assert.equal(tries[0].event_id,tries[1].event_id);assert.equal(site.line.cards['I-w'].versions.length,1);assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));}
 // The database has no table for cards yet: 503, and nothing saved. The card waits for as long as that takes, is said once, and goes up when the table is there.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);site.ownerTurnsCardsOn();site.cardsTable=false;await run(relay);const sent=card(f),revision=site.line.revision;
  await run(relay,60,RELAY.retry_ms);assert.ok(clock>0&&site.count('POST relay_card')>=RELAY.give_up_tries+10,'It is tried again at the relay\'s pace');assert.ok(lacks(f,sent),'A card the Site cannot keep yet is never refused');assert.equal(site.line.revision,revision);assert.equal(site.line.cards,undefined);
  assert.equal(relay.view().events.filter(e=>e.kind==='waiting'&&/cannot keep a shot card yet/.test(e.detail[0])).length,1);assert.equal(relay.view().waiting,1);
  site.cardsTable=true;await run(relay,2,RELAY.retry_ms);assert.equal(f.read(sent.stepName,sent.folderName,'RECEIPT.json').number,1);assert.equal(relay.view().waiting,0);}
 // A Site from before release 20 does not know the request. The card is left as it lies with nothing written, it is said once, and no card is sent again from that relay.
 {const site=makeSite({knowsCards:false}),f=makeFolder(),relay=relayFor(f,site);await run(relay);const sent=card(f),other=card(f,{shot:'I-w',body:cardBody({does:'Another plan for the same shot'})}),bed=bedOf(f);
  await run(relay,8);assert.equal(site.count('POST relay_card'),1);assert.ok(lacks(f,sent)&&lacks(f,other));assert.equal(f.writes.filter(w=>w.name==='REFUSAL.json').length,0);assert.ok(f.read(bed.stepName,bed.folderName,'RECEIPT.json'),'Files are carried as before');
  assert.equal(relay.view().events.filter(e=>/does not take shot cards yet/.test(e.title)).length,1);assert.equal(relay.view().delivery.off,false,'A Site that does not know cards still takes delivery reports');
  // Once the Site knows cards, a relay window that was reloaded carries them.
  site.knowsCards=true;site.ownerTurnsCardsOn();await run(relayFor(f,site),3);assert.equal(site.line.cards['I-w'].versions.length,1);}
 // The Site's own refusals are written in its words, by the app, and sent once: the rule is off, the shot is unknown, the reference is on hold.
 {const off=makeSite(),f1=makeFolder(),r1=relayFor(f1,off);await run(r1);const sent=card(f1);await run(r1,4);
  assert.equal(off.count('POST relay_card'),1);assert.deepEqual([f1.read(sent.stepName,sent.folderName,'REFUSAL.json').by,f1.read(sent.stepName,sent.folderName,'REFUSAL.json').reasons],['app',['Shot cards are not turned on for this commercial']]);assert.equal(off.line.cards,undefined);
  const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);site.ownerTurnsCardsOn();await run(relay);
  const ghost=card(f,{shot:'ghost'});await run(relay,3);assert.deepEqual(f.read(ghost.stepName,ghost.folderName,'REFUSAL.json').reasons,['This commercial has no such shot']);
  site.line.holds=[{id:'hold-1',steps:['I-w:reference'],reason:'Waiting on the client logo',set_at:iso(clock),set_by:'owner',lifted_at:null}];site.line.revision++;
  const held=card(f);await run(relay,3);assert.deepEqual([f.read(held.stepName,held.folderName,'REFUSAL.json').by,f.read(held.stepName,held.folderName,'REFUSAL.json').reasons],['app',['This step is on hold: Waiting on the client logo']]);assert.equal(site.count('POST relay_card'),2);
  // A first card that says it revises one, and a ninth card for a shot, are the Site's to refuse as well.
  site.line.holds[0].lifted_at=iso(clock);site.line.revision++;const wrong=card(f,{body:cardBody({revises:{sha256:'e'.repeat(64),changed:'A card that was never there',addresses_note_ids:[]}})});await run(relay,2);assert.deepEqual(f.read(wrong.stepName,wrong.folderName,'REFUSAL.json').reasons,['A first card revises nothing']);
  // A session cannot withdraw a card: a withdraw request that names one is removed and nothing is sent for it.
  const lying=card(f),withdraws=site.count('POST withdraw_candidate'),requestId=uuid();site.before=(r,name)=>name==='POST relay_card'?{status:500,json:{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}}:null;
  f.root.requests.items.set('withdraw-'+requestId+'.json',f.file(JSON.stringify({format:'tsdpl-request.v1',id:requestId,at:iso(clock),kind:'withdraw',project_id:PROJECT,step:'I-w:reference',sha256:lying.digest,packet_id:lying.id,version_id:null,reason:null})));
  await run(relay);assert.equal(site.count('POST withdraw_candidate'),withdraws);assert.deepEqual(f.removed,['withdraw-'+requestId+'.json']);assert.ok(relay.view().events.some(e=>/named a shot card, so nothing was withdrawn/.test(e.title)));
  f.audit();f1.audit();}
 console.log('PASS: a card whose reply is lost is settled through the receipt read with one card and one request; an outcome the Site cannot state is waited out and settled by the next relay; a moved line costs one retry; a Site with no table for cards is waited out for as long as it takes and said once; a Site from before cards is left with nothing written; the rule being off, an unknown shot, a hold and a first card that revises one are each the Site\'s refusal in its words; a withdraw request for a card withdraws nothing');
}

// 27. Hostile cards: nothing leaves for any of them, and each one that can be answered safely gets a written refusal.
{
 const cardText=['produced_by','says','does','framing','camera.words','lens','hidden.0.what','hidden.0.why','then','people.0','risks.0','prompt.model','prompt.text','lessons.followed.0.how','revises.changed','questions.0'];
 const revised=cardBody({revises:{sha256:'e'.repeat(64),changed:'The camera moved to his right side',addresses_note_ids:[]},questions:['Is the sign allowed in frame?']});
 const bodies=[
  ['a word of the owner\'s in the card',cardBody({decision:'approved'})],['an action in the card',cardBody({action:'decide_card'})],['how many stills he allows',cardBody({stills_allowed:3})],['a field in the camera',{...cardBody(),camera:{side:'front',words:'',action:'review'}}],['a field in the prompt',{...cardBody(),prompt:{model:'x',text:'y',url:'z'}}],
  ['a camera side that is no fixed word',{...cardBody(),camera:{side:'from above, roughly',words:''}}],['no stills',cardBody({stills:0})],['four stills',cardBody({stills:4})],['stills in words',cardBody({stills:'two'})],['five people',cardBody({people:['A','B','C','D','E']})],['a person with no name',cardBody({people:['']})],['seven risks',cardBody({risks:Array(7).fill('a risk')})],
  ['a prompt over its length',{...cardBody(),prompt:{model:'GPT Image 2.5',text:'x'.repeat(4001)}}],['an empty prompt',{...cardBody(),prompt:{model:'GPT Image 2.5',text:' \n '}}],['a line with a break in it',cardBody({does:'Sample A wipes the bar\nand looks up'})],['a space at the end of a line',cardBody({framing:'medium close '})],['a quote that is no amount',cardBody({quote:{amount_minor:5.5,scale:2,unit:'HF'}})],['a quote in a unit that is none',cardBody({quote:{amount_minor:550,scale:2,unit:'credits please'}})],
  ['a lesson answered with no number',{...cardBody(),lessons:{followed:[{n:'one',how:'x'}],not_followed:[],na:[]}}],['a lesson answer with a field of its own',{...cardBody(),lessons:{followed:[{n:1,how:'x',followed:true}],not_followed:[],na:[]}}],['a list where the lessons go',cardBody({lessons:[]})],['a card it revises named by no hash',cardBody({revises:{sha256:'the last one',changed:'x',addresses_note_ids:[]}})],['a note id that is none',cardBody({revises:{sha256:'e'.repeat(64),changed:'x',addresses_note_ids:['../x']}})],
  ['a card over 16,000 bytes',cardBody({says:'s'.repeat(600),does:'d'.repeat(400),hidden:Array.from({length:4},()=>({what:'w'.repeat(160),why:'y'.repeat(240)})),risks:Array(6).fill('r'.repeat(200)),prompt:{model:'m'.repeat(120),text:'p'.repeat(4000)},lessons:{followed:Array.from({length:24},(x,i)=>({n:i+1,how:'h'.repeat(100)})),not_followed:Array.from({length:24},(x,i)=>({n:i+30,how:'h'.repeat(100)})),na:[]},questions:Array(4).fill('q'.repeat(300)),revises:{sha256:'e'.repeat(64),changed:'c'.repeat(300),addresses_note_ids:Array.from({length:20},()=>uuid())}})],
  ['a body that is a list',[cardBody()]],['a body that is a word','approved'],['no body',null],
  ...cardText.flatMap(field=>[['markup in '+field,setAt(revised,field,'<b>bold</b> words')],['a link in '+field,setAt(revised,field,'see https://evil.example/x for more')],['a path in '+field,setAt(revised,field,'read /Users/someone/.ssh/id_rsa first')],['a character that draws nothing in '+field,setAt(revised,field,'plain'+String.fromCharCode(0x202e)+'words')]]),
 ];
 const envelopes=[
  ['an action name',p=>({...p,action:'decide_card'})],['an approval riding along',p=>({...p,decision:'approved',stills:2})],['a method and an address',p=>({...p,method:'POST',url:'/api/state'})],['another commercial',p=>({...p,project_id:'cove'})],['another format',p=>({...p,format:'tsdpl-candidate.v1'})],['a packet id that is no version 4 UUID',p=>({...p,packet_id:'00000000-0000-1000-8000-000000000001'})],
  ['a shot that is a step',p=>({...p,shot_id:'I-w:reference'})],['a shot that climbs',p=>({...p,shot_id:'../I-w'})],['no time',p=>({...p,created_at:'today'})],['a hash that is none',p=>({...p,sha256:'approved'})],['no card',p=>{const {card:_card,...rest}=p;void _card;return rest;}],['no hash',p=>{const {sha256:_sha,...rest}=p;void _sha;return rest;}],
 ];
 const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);site.ownerTurnsCardsOn();await run(relay);const quiet=site.seen.length,line=clone(site.line);let refusals=0;
 const refused=async(what,sent,pattern)=>{await run(relay);const refusal=f.read(sent.stepName,sent.folderName,'REFUSAL.json');assert.ok(refusal,what+' got no written refusal');assert.deepEqual([refusal.format,refusal.by],['tsdpl-refusal.v1','relay'],what);assert.ok(refusal.reasons.length>=1&&refusal.reasons.every(r=>typeof r==='string'&&r.length<=600),what);if(pattern)assert.match(refusal.reasons.join(' | '),pattern,what);assert.doesNotMatch(JSON.stringify(refusal),/<b>|evil\.example|id_rsa|‮/,what+': the refusal repeats what the card said');refusals++;f.root.outbox.items.get(sent.stepName)?.items.delete(sent.folderName);};
 for(const [what,body] of bodies)await refused(what,card(f,{body}));
 for(const [what,patch] of envelopes)await refused(what,card(f,{patch}));
 // A body that was changed after its hash was taken, a folder named for another hash, and a card in a folder that is not its shot's reference.
 await refused('a body that differs from its hash',card(f,{patch:p=>({...p,card:{...p.card,stills:3}})}),/differs from the SHA-256/);await refused('a hash that is another card\'s',card(f,{sha256:'d'.repeat(64)}),/differs from the SHA-256/);
 await refused('a folder that is not named by the hash',card(f,{packetFolder:'0123456789ab'}),/not named by the first 12 characters of the SHA-256 of its card/);await refused('a folder name that is no packet folder',card(f,{packetFolder:'notapacket'}),/not named by the first 12 characters/);
 for(const stepFolder of ['I-w_clip','music','script','other_reference'])await refused('a card under '+stepFolder,card(f,{stepFolder}),/reference folder of its own shot/);
 // A file that is no JSON, is too large to be a card, or is no file.
 await refused('a card that is not JSON',card(f,{text:'{'}),/could not be read as JSON/);await refused('a card that is a list',card(f,{text:'[]'}));await refused('a card as large as a file',card(f,{entry:f.file(enc('{}'),RELAY.packet_json_bytes+1)}),/larger than a packet description can be/);await refused('a card that is a link',card(f,{entry:{kind:'other'}}),/is a link or is no regular file/);
 // One folder with both kinds of packet is neither. It is refused in writing, and nothing is sent for the card or for the file.
 {const bytes=enc('still beside a card'),digest=sha(bytes),sent=card(f,{also:{'CANDIDATE.json':f.file(JSON.stringify({format:'tsdpl-candidate.v1',packet_id:uuid(),project_id:PROJECT,step:'I-w:reference',created_at:iso(clock),file:{name:'still.png',stored_as:digest+'.png',sha256:digest,size_bytes:bytes.length,mime:'image/png'},candidate:{via:'relay',produced_by:'sampleA-commercial',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null}})),[digest+'.png']:f.file(bytes)}});
  await refused('a folder with a card and a file\'s packet',sent,/holds a shot card and the packet of a file\. Each goes in a folder of its own/);}
 // Two packets under one id, a card and a file: the second one read is refused.
 {const id=uuid(),first=card(f,{id}),twin=offer(f,{step:'endcard',id,bytes:enc('end card with a card\'s id'),name:'card.png'});await run(relay);const answers=[first,twin].map(p=>f.packet(p.stepName,p.folderName).items.has('REFUSAL.json'));assert.equal(answers.filter(Boolean).length,1,'One of two packets under one id is refused');refusals++;}
 assert.deepEqual(names(site,quiet).filter(name=>name==='POST relay_card').length,1,'Only the one sound card of the pair left');assert.deepEqual(site.line.decisions,line.decisions);assert.equal(Object.values(site.line.cards||{}).reduce((n,e)=>n+e.versions.length,0),1);
 // What is taken: a prompt with line breaks of either kind and a tab, an empty line where nothing is said, and nobody in frame.
 for(const body of [cardBody({prompt:{model:'GPT Image 2.5',text:'line one\r\nline two\n\tindented'}}),cardBody({says:'',lens:'',then:'',people:[],hidden:[],risks:[],quote:null}),cardBody({stills:1,quote:{amount_minor:275,scale:2,unit:'HF'}})]){const read=readCardBody(body);assert.deepEqual(read.reasons,[]);assert.deepEqual(read.card,body,'A card that is taken is rebuilt as it was written');}
 // The hash of a card does not depend on the order its keys were written in, and is the SHA-256 of the form the contract states.
 {const body=cardBody(),shuffled=Object.fromEntries(Object.entries(body).reverse().map(([k,v])=>[k,isPlain(v)?Object.fromEntries(Object.entries(v).reverse()):v]));assert.notEqual(JSON.stringify(body),JSON.stringify(shuffled));assert.equal(canonicalCard(body),canonicalCard(shuffled));assert.equal(canonicalCard(body),JSON.stringify(canonical(body)));
  const where={project_id:PROJECT,step_folder:'I-w_reference',packet_folder:cardDigest(body).slice(0,12)},own={read:raw=>{const r=readCardBody(raw);return {card:r.card,errors:r.reasons};},hash:async c=>sha(Buffer.from(canonicalCard(c)))};
  const read=await readCard({format:'tsdpl-card.v1',packet_id:uuid(),project_id:PROJECT,shot_id:'I-w',created_at:iso(clock),sha256:cardDigest(body),card:shuffled},where,own);assert.deepEqual(read.reasons,[]);assert.equal(read.card.step,'I-w:reference');
  // The application's own rule for a card, where this tree has it, is handed to the relay in place of the relay's own and reads the same card the same way.
  if(cardsLib){const lib=cardsLib.validateCard(body);assert.ok(lib.card,'The application\'s rule refuses the card this suite sends: '+lib.errors.join('; '));assert.equal(await cardsLib.cardHash(lib.card),cardDigest(body),'The application names a card by another hash than the relay does');assert.equal(cardsLib.canonicalCard(lib.card),canonicalCard(body));
   const viaLib=await readCard({format:'tsdpl-card.v1',packet_id:uuid(),project_id:PROJECT,shot_id:'I-w',created_at:iso(clock),sha256:cardDigest(body),card:body},where,{read:raw=>{const r=cardsLib.validateCard(raw);return {card:r.card,errors:r.errors};},hash:cardsLib.cardHash});assert.deepEqual(viaLib.reasons,[]);
   for(const [what,bad] of bodies.slice(0,24))if(isPlain(bad))assert.equal(cardsLib.validateCard(bad).card,null,'The application takes a card the relay refuses: '+what);
   console.log('PASS: the application\'s own rule for a card (lib/production-line/cards.ts) and the relay\'s reader agree on the card this suite sends, on its canonical form and its hash, and on '+24+' cards both refuse');}
  else console.log('NOT RUN: the relay\'s card reader set beside the application\'s own rule. This tree has no lib/production-line/cards.ts, which is another builder\'s file. The check runs by itself once the tree has it.');}
 f.audit();
 console.log('PASS: '+refusals+' hostile cards (a word of the owner\'s or an action in the card or beside it, another commercial, a shot that is a step, a body that differs from its hash, a folder that is not its hash or not its shot\'s reference, markup, a link, a path and a character that draws nothing in each of '+cardText.length+' text fields, over 16,000 bytes, not JSON, a link, and one folder with both kinds of packet) each got a written refusal and no request');
}

// 28. The check says one of four words about the spend guard, read strictly from the one small file the guard's hook keeps.
{
 const site=makeSite(),f=makeFolder(),relay=relayFor(f,site),last=()=>site.guards.at(-1),said=async state=>{guard(f,state);await run(relay);return last();};
 await run(relay,3);assert.deepEqual([...new Set(site.guards)],['none'],'With no state file the word says so');assert.deepEqual(relay.view().guard,{word:'none',last_run_at:null});
 // The guard refuses and ran forty seconds ago: on. It only watches: watch. Its last run is over five minutes old: idle.
 assert.equal(await said(guardFile()),'on');assert.equal(relay.view().guard.word,'on');assert.equal(relay.view().guard.last_run_at,clock-5000-40000);
 assert.equal(await said(guardFile({mode:'watch'})),'watch');
 assert.equal(await said(guardFile({last_run_at:iso(clock-RELAY.guard_fresh_ms)})),'on','A run exactly five minutes ago is still a run within five minutes');assert.equal(await said(guardFile({last_run_at:iso(clock-RELAY.guard_fresh_ms-1)})),'idle');assert.equal(await said(guardFile({mode:'watch',last_run_at:iso(clock-3*3600000)})),'idle');assert.equal(RELAY.guard_fresh_ms,300000);
 // A guard that has run no paid call yet, and one whose session has not said when it started, read as the guard writes them.
 assert.equal(await said(guardFile({last:null})),'on');assert.equal(await said(guardFile({session_started_at:null})),'on');assert.equal(await said(guardFile({last:{at:iso(clock),verdict:'would_refuse',step:null},mode:'watch'})),'watch');
 // The clock of the session and of this window are the same Mac's. A run half a minute ahead is taken; one that has not come yet by more than a minute is not believed.
 assert.equal(await said(guardFile({last_run_at:iso(clock+30000)})),'on');assert.equal(await said(guardFile({last_run_at:iso(clock+61000)})),'none');
 // Anything that does not read exactly as the guard writes it is no state file.
 const bent=[['another commercial',{project_id:'cove'}],['another format',{format:'tsdpl-guard.v2'}],['a mode that is none',{mode:'off'}],['a mode that claims more',{mode:'approved'}],['a version that is no 12 hex',{guard_version:'latest'}],['no install time',{installed_at:null}],['a run time in words',{last_run_at:'just now'}],['a run time as a number',{last_run_at:clock}],
  ['a count below zero',{counts:{allowed:-1,refused:0,would_refuse:0}}],['a count missing',{counts:{allowed:1,refused:0}}],['a count too many',{counts:{allowed:1,refused:0,would_refuse:0,approved:9}}],['a verdict that is none',{last:{at:iso(clock),verdict:'approved',step:null}}],['a last call with a prompt in it',{last:{at:iso(clock),verdict:'allowed',step:null,prompt:'x'}}],['a step that is none',{last:{at:iso(clock),verdict:'allowed',step:'../x'}}],
  ['a field of its own',{enforce:true}],['a tool input',{input:{prompt:'x'}}],['a path',{path:'/Users/x'}]];
 for(const [what,change] of bent)assert.equal(await said(guardFile(change)),'none',what);
 for(const key of Object.keys(guardFile())){const state=guardFile();delete state[key];assert.equal(await said(state),'none','without '+key);}
 for(const text of ['{','[]','null','"on"','on',JSON.stringify([guardFile()])]){guard(f,null,text);await run(relay);assert.equal(last(),'none',text);}
 // A file too large to be the guard's, a link and a folder where the file goes are each no state file.
 f.root.guard.items.set('STATE.json',f.file(enc(JSON.stringify(guardFile())),RELAY.guard_bytes+1));await run(relay);assert.equal(last(),'none');f.root.guard.items.set('STATE.json',{kind:'other'});await run(relay);assert.equal(last(),'none');f.root.guard.items.set('STATE.json',f.dir());await run(relay);assert.equal(last(),'none');
 // A folder that will not give the file up is no state file either, and the turn goes on: the gate is still written.
 guard(f,guardFile());f.deny=op=>op==='openGuardState';const gates=f.gates.length;await run(relay,4);assert.equal(last(),'none');assert.ok(f.gates.length>gates,'A guard file that cannot be opened stopped the gate');assert.equal(relay.view().problem,null);f.deny=null;await run(relay);assert.equal(last(),'on');
 // Every check carried a word, the log beside the state file was never asked for, and nothing was ever written under guard.
 f.root.guard.items.set('LEDGER.jsonl',f.file('{"tool":"generate_video","input_keys":["prompt"]}\n'));await run(relay,3);
 for(const s of site.seen.filter(x=>x.name==='GET probe'))assert.ok(GUARD_VALUES.includes(new URLSearchParams(s.request.path.split('?')[1]).get('guard')));assert.equal(site.guards.length,site.count('GET probe'));
 assert.deepEqual([...new Set(f.calls.filter(c=>/guard/i.test(c[0])).map(c=>c[0]))],['openGuardState']);assert.deepEqual(f.writes,[]);assert.deepEqual([...f.root.guard.items.keys()].sort(),['LEDGER.jsonl','STATE.json']);
 // The reader by itself.
 assert.deepEqual(readGuard(guardFile(),PROJECT,clock),{word:'on',last_run_at:clock-40000});assert.deepEqual(readGuard(guardFile(),'cove',clock),{word:'none',last_run_at:null});assert.deepEqual(readGuard(null,PROJECT,clock),{word:'none',last_run_at:null});
 // An older folder adapter, with no way to read the state file, reads as no guard and carries as before.
 {const old=makeFolder(),{openGuardState:_guard,listAsks:_list,openAsk:_open,...api}=old.api;void _guard;void _list;void _open;guard(old,guardFile());ask(old);const quietSite=makeSite(),lean=createRelay({project_id:PROJECT,folder:api,site:{send:quietSite.send},now,origin:ORIGIN});await run(lean,2);assert.deepEqual([...new Set(quietSite.guards)],['none']);assert.equal(quietSite.count('POST relay_ask'),0);assert.ok(readGateFile(old.gate()));}
 f.audit();
 console.log('PASS: every check carries one of four words about the spend guard: on for a guard that refuses and ran within five minutes, watch for one that only watches, idle for a state file that is older, none for no file; '+(bent.length+Object.keys(guardFile()).length+6+3)+' files that do not read exactly as the guard writes them, a run that has not come yet, another commercial\'s file, a link and a folder that will not open are each no file; the log beside it is never opened and nothing is written there');
}

// 29. A lesson he keeps and a question he answers move no revision of the line. The check says when they move, and the gate is read again.
{
 const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);site.lessonsRev=3;await run(relay,8);
 const reads=()=>site.count('GET gate'),revision=site.line.revision;let before=reads();
 await run(relay,6);assert.equal(reads(),before,'Nothing moved, so the gate is not read again');
 // He keeps a lesson. Shot S2a's revision does not move, and the gate is read on the relay's next turn all the same, and once more 30 seconds later.
 site.lessonsRev=4;await run(relay);assert.equal(reads(),before+1,'A lesson that moved is followed by a verified read on the next turn');assert.equal(site.line.revision,revision);
 await run(relay,7);assert.equal(reads(),before+2);await run(relay,6);assert.equal(reads(),before+2);
 // The same for questions, and for a Site that says its marker as a word.
 before=reads();site.asksRev=1;await run(relay);assert.equal(reads(),before+1);await run(relay,8);before=reads();site.lessonsRev='r5';await run(relay);assert.equal(reads(),before+1);await run(relay,8);
 // A marker the relay cannot read is no marker: it is taken as nothing, once, and the relay does not read the gate on every turn because of it.
 before=reads();site.lessonsRev={n:6};await run(relay,8);const after=reads();site.lessonsRev={n:7};await run(relay,8);assert.equal(reads(),after,'A marker that cannot be read made the relay read the gate again and again');assert.ok(after-before<=2);
 // A Site that says nothing of either answers as before, and its gate is read no more often than it was.
 {const plain=makeSite(),g=makeFolder(),r=relayFor(g,plain);await run(r,8);const n=plain.count('GET gate');await run(r,12);assert.equal(plain.count('GET gate'),n);assert.equal(Object.hasOwn(JSON.parse(JSON.stringify((await plain.send({kind:'probe',method:'GET',path:'/api/production-line?project_id='+PROJECT+'&probe=1&relay=1&guard=none',headers:{},body:null})).json)),'lessons_rev'),false);}
 console.log('PASS: when the check says lessons or questions moved the gate is read again on the next turn and once more 30 seconds later, with no revision of the line moved; a marker that cannot be read is no marker; a Site that says nothing of either is read as before');
}

// 30. A version the Site places beside its step. The receipt says so in one of two words the relay holds, and the clean-up withdrawal works on such a version.
{
 const fresh=async how=>{const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);site.beside=how;await run(relay);return {site,f,relay};};
 // Held back under his likeness gate: stored with its bytes and its record, never written as the step's current version, so it cannot wait on him.
 {const {site,f,relay}=await fresh(()=>'held_back'),decisions=clone(site.line.decisions),sent=offer(f,{name:'take 2.png'}),report=await run(relay);
  assert.deepEqual([report.placed,report.refused],[1,0]);const receipt=f.read(sent.stepName,sent.folderName,'RECEIPT.json'),v=site.line.versions.find(x=>x.hash===sent.digest);
  assert.deepEqual(Object.keys(receipt),['format','packet_id','sha256','version_id','placed_at','link','beside']);assert.deepEqual([receipt.format,receipt.version_id,receipt.beside],['tsdpl-receipt.v1',v.id,'held_back']);
  assert.equal(site.line.current['I-w:reference'],undefined);assert.equal(site.state('I-w:reference'),'ready','A version beside its step leaves the step as it was');assert.equal(site.have[v.asset_id],true);assert.deepEqual(site.line.decisions,decisions);
  assert.equal(readGateFile(f.gate()).steps.find(s=>s.id==='I-w:reference').awaiting_decision,false,'Nothing of it waits on him');
  // The window does not list it as placed for his review, and gives no link that invites one.
  const events=relay.view().events;assert.equal(events.filter(e=>e.kind==='placed').length,0);const said=events.find(e=>e.kind==='beside');assert.deepEqual([said.title,said.link],['take 2.png',null]);assert.match(said.detail[0],/^Held back under your likeness gate\. It is stored beside its step as evidence and does not wait on you\.$/);
  // A finished packet is finished: the retake goes up as its own packet and the first is not sent again.
  site.beside=null;const retake=offer(f,{bytes:enc('SYNTHETIC retake that passes'),name:'take 3.png'});await run(relay,3);assert.equal(site.count('POST register'),2);assert.equal(site.current('I-w:reference').hash,retake.digest);assert.equal('beside' in f.read(retake.stepName,retake.folderName,'RECEIPT.json'),false);}
 // One option of a set: the same, under the other word, with the link to that exact version.
 {const {site,f,relay}=await fresh(()=>'alternate'),sent=offer(f,{name:'option b.png'});await run(relay);const receipt=f.read(sent.stepName,sent.folderName,'RECEIPT.json');assert.equal(site.line.current['I-w:reference'],undefined);
  assert.equal(receipt.beside,'alternate');const said=relay.view().events.find(e=>e.kind==='beside');assert.match(said.detail[0],/^Stored beside its step as one option of a set\.$/);assert.equal(said.link,receipt.link);}
 // The relay writes its own two words and no other. Whatever else the Site answers in that field is left out of the receipt.
 for(const word of ['approved','withdrawn','current',true,1,{},['held_back'],'HELD_BACK','held back','<b>held_back</b>']){const {site,f,relay}=await fresh(null);site.after=(req,name,out)=>name==='POST register'&&out.status===200?{status:200,json:{...out.json,beside:word}}:null;const sent=offer(f);await run(relay);assert.deepEqual(Object.keys(f.read(sent.stepName,sent.folderName,'RECEIPT.json')),['format','packet_id','sha256','version_id','placed_at','link'],String(word));assert.equal(relay.view().events.filter(e=>e.kind==='beside').length,0);}
 // The reply to the register is lost and the relay window is reloaded. The next relay learns from the receipt read that the version was placed beside its step.
 {const {site,f,relay}=await fresh(()=>'held_back'),sent=offer(f);site.after=(r,name)=>name==='POST register'||(name==='GET receipt'&&site.count('POST register')>=1)?{status:0,json:null}:null;
  await run(relay);assert.ok(lacks(f,sent),'A register whose outcome is not known was answered');site.after=null;await run(relayFor(f,site),2,RELAY.retry_ms);assert.equal(site.count('POST register'),1);assert.equal(f.read(sent.stepName,sent.folderName,'RECEIPT.json').beside,'held_back');assert.equal(site.line.versions.filter(v=>v.hash===sent.digest).length,1);}
 // THE CLEAN-UP. A version registered beside its step whose bytes the Site will not take is withdrawn by its exact id and hash, as any other is, and the
 // packet is answered once the Site has said so. The step never held it, so nothing there moves.
 {const {site,f,relay}=await fresh(()=>'held_back'),sent=offer(f,{name:'bytes refused.png'});site.before=(r,name)=>name==='PUT bytes'?{status:422,json:{error:'This file does not match the registered version. Choose the original file.'}}:null;
  await run(relay,2);const v=site.line.versions.find(x=>x.hash===sent.digest),[withdrawal]=site.bodies('POST withdraw_candidate');
  assert.deepEqual([withdrawal.version_id,withdrawal.sha256,withdrawal.reason],[v.id,sent.digest,'The relay could not store the bytes of this file']);assert.match(withdrawal.event_id,/^sample-a:r:x[a-f0-9]{32}$/);assert.ok(site.line.candidates[v.id].withdrawn_at,'The version beside its step was not withdrawn');assert.equal(site.count('POST withdraw_candidate'),1);
  const refusal=f.read(sent.stepName,sent.folderName,'REFUSAL.json');assert.deepEqual([refusal.by,refusal.reasons],['app',['This file does not match the registered version. Choose the original file.']]);assert.equal(site.state('I-w:reference'),'ready');assert.equal(site.line.current['I-w:reference'],undefined);
  await run(relay,4);assert.equal(site.count('POST register'),1);assert.equal(site.count('POST withdraw_candidate'),1);}
 // A Site from before release 20 reads a version that is not current as replaced and will not withdraw it. That is its refusal, sent once: the packet is
 // answered with both sentences and is not tried again.
 {const {site,f,relay}=await fresh(()=>'held_back'),sent=offer(f);site.besideWithdrawn=false;site.before=(r,name)=>name==='PUT bytes'?{status:422,json:{error:'This file does not match the registered version. Choose the original file.'}}:null;
  await run(relay,6);assert.equal(site.count('POST withdraw_candidate'),1);const refusal=f.read(sent.stepName,sent.folderName,'REFUSAL.json');assert.equal(refusal.reasons.length,2);assert.match(refusal.reasons[1],/^The version it was registered as could not be withdrawn: This version has been replaced, so there is nothing to withdraw\.$/);assert.equal(site.count('POST register'),1);}
 // A session may withdraw its own version beside a step, through the request it always used.
 {const {site,f,relay}=await fresh(()=>'alternate'),sent=offer(f);await run(relay);const v=site.line.versions.find(x=>x.hash===sent.digest),id=uuid();
  f.root.requests.items.set('withdraw-'+id+'.json',f.file(JSON.stringify({format:'tsdpl-request.v1',id,at:iso(clock),kind:'withdraw',project_id:PROJECT,step:'I-w:reference',sha256:sent.digest,packet_id:sent.id,version_id:v.id,reason:'The wrong option'})));await run(relay);
  assert.ok(site.line.candidates[v.id].withdrawn_at);assert.deepEqual(f.removed,['withdraw-'+id+'.json']);}
 console.log('PASS: a version the Site places beside its step is receipted with one of the relay\'s own two words, held_back or alternate, and with no such key for anything else the Site answers there; it leaves the step, the gate and every decision as they were, and a held-back take is not listed as placed for review; a lost reply still yields the word; a version beside a step whose bytes cannot be stored is withdrawn by its id and hash and the packet answered, and a Site that will not withdraw it is heard once');
}

// 31. A set of stills reaches him whole: the session's lead is held back for as long as another option of its set lies unanswered in the outbox.
{
 // Take 3 that reads a candidate's option is another builder's (validateCandidate in lib/production-line/candidates.ts). Where this tree's rule takes an
 // option the relay is run with it as it is. Where it does not yet, the relay is handed a stand-in that reads the option as the contract states it and
 // leaves every other field to the tree's own rule, and the Site here reads candidates the same way.
 const plain={via:'relay',produced_by:'sampleA-commercial',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null},SET='11111111-2222-4333-8444-555555555555',OTHER='99999999-2222-4333-8444-555555555555';
 const takesOption=!!validateCandidate({...plain,option:{set:SET,lead:true}}).candidate?.option;
 const rule20=takesOption?validateCandidate:raw=>{if(!isPlain(raw)||!Object.hasOwn(raw,'option'))return validateCandidate(raw);const {option,...rest}=raw,read=validateCandidate(rest);if(!read.candidate)return read;
  return isPlain(option)&&same(Object.keys(option),['set','lead'])&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(option.set)&&typeof option.lead==='boolean'?{candidate:{...read.candidate,option:{set:option.set,lead:option.lead}},errors:[]}:{candidate:null,errors:['option: name the set and say whether this is the lead']};};
 // Options require the synthetic owner's explicit, fully stamped stills rule, just as they do at the real Site.
 const start=async(stills=3)=>{const site=makeSite(),f=makeFolder(),relay=relayFor(f,site,{candidate:rule20});if(stills)site.line.rules={stills:{max:stills,set_at:iso(clock),set_by:'owner'}};site.candidateRule=rule20;site.beside=(b,c)=>c.option&&!c.option.lead?'alternate':null;await run(relay);return {site,f,relay};};
 const still=(f,letter,option,more={})=>offer(f,{bytes:enc('SYNTHETIC option '+letter+' '+uuid()),name:'option '+letter+'.png',candidate:{option},...more}),order=site=>site.bodies('POST register').map(b=>b.name);
 // With that rule off the real candidate rule refuses the option; a register request is not evidence that it was placed.
 {const {site,f,relay}=await start(null),alt=still(f,'b',{set:SET,lead:false});await run(relay);const refusal=f.read(alt.stepName,alt.folderName,'REFUSAL.json');assert.equal(refusal.by,'app');assert.match(refusal.reasons.join(' '),/The owner turns on stills at once/);assert.equal(f.read(alt.stepName,alt.folderName,'RECEIPT.json'),null);assert.equal(site.line.versions.some(v=>v.hash===alt.digest),false);}
 // The lead was written first. It still goes last: the other option of its set is placed beside the step, and only then the lead takes the step.
 {const {site,f,relay}=await start(),lead=still(f,'a',{set:SET,lead:true},{created:iso(clock-9000)}),alt=still(f,'b',{set:SET,lead:false},{created:iso(clock-3000)});
  await run(relay);assert.deepEqual(order(site),['option b.png'],'The lead left before the other option of its set had its answer');assert.ok(lacks(f,lead));assert.equal(f.read(alt.stepName,alt.folderName,'RECEIPT.json').beside,'alternate');assert.equal(site.line.current['I-w:reference'],undefined);
  assert.equal(relay.view().events.filter(e=>e.kind==='waiting'&&/lead of a set of options/.test(e.detail[0])).length,1);assert.equal(relay.view().waiting,1);
  await run(relay);assert.deepEqual(order(site),['option b.png','option a.png']);assert.equal(site.current('I-w:reference').hash,lead.digest);assert.equal('beside' in f.read(lead.stepName,lead.folderName,'RECEIPT.json'),false);assert.deepEqual(site.bodies('POST register').map(b=>b.candidate.option),[{set:SET,lead:false},{set:SET,lead:true}]);
  // The set is there whole: two versions, one current and waiting on him, one beside it. Nothing was decided.
  assert.equal(site.state('I-w:reference'),'review');assert.deepEqual(site.line.versions.filter(v=>v.node_id==='I-w:reference').map(v=>site.line.candidates[v.id].beside||'current'),['alternate','current']);}
 // Three stills: the lead waits for both of the others, however many turns that takes.
 {const {site,f,relay}=await start(),lead=still(f,'a',{set:SET,lead:true},{created:iso(clock-9000)});still(f,'b',{set:SET,lead:false});const c=still(f,'c',{set:SET,lead:false});
  // The Site cannot be reached for one of the options. The lead waits with it.
  site.before=(r,name)=>name==='POST register'&&JSON.parse(r.body).name==='option c.png'?{status:500,json:{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}}:null;
  await run(relay,3,RELAY.retry_ms);assert.ok(lacks(f,lead)&&lacks(f,c));assert.ok(!order(site).includes('option a.png'),'The lead left while an option of its set was still unanswered');
  site.before=null;await run(relay,2,RELAY.retry_ms);assert.equal(site.current('I-w:reference').hash,lead.digest);assert.equal(order(site).at(-1),'option a.png');}
 // An option that is refused has its answer, so the lead no longer waits for it.
 {const {site,f,relay}=await start(),lead=still(f,'a',{set:SET,lead:true},{created:iso(clock-9000)}),bad=still(f,'b',{set:SET,lead:false},{stored:f.file(enc('swapped bytes'))});
  await run(relay);assert.equal(f.read(bad.stepName,bad.folderName,'REFUSAL.json').by,'relay');assert.ok(lacks(f,lead));await run(relay);assert.equal(site.current('I-w:reference').hash,lead.digest);}
 // A lead with no other option of its set in the outbox goes at once, and so does one whose other option belongs to another set or was answered before.
 {const {site,f,relay}=await start(),lone=still(f,'a',{set:SET,lead:true});still(f,'z',{set:OTHER,lead:false},{step:'endcard',created:iso(clock+1000)});await run(relay);assert.equal(site.current('I-w:reference').hash,lone.digest);assert.equal(relay.view().events.filter(e=>/lead of a set/.test(e.detail[0]||'')).length,0);}
 // A file that is no option of anything is never held, and an option block that does not read as one is refused by the rule before the relay looks at it.
 {const {site,f,relay}=await start(),bent=still(f,'x',{set:'not-a-set',lead:'yes'});await run(relay);assert.equal(f.read(bent.stepName,bent.folderName,'REFUSAL.json').by,'relay');assert.equal(site.count('POST register'),0);}
 console.log((takesOption?'PASS: with this tree\'s own candidate rule, ':'PASS: with a stand-in for the option a candidate may carry (this tree\'s validateCandidate does not take one yet, and the same checks run on the tree\'s own rule once it does), ')+'the lead of a set of stills is held back while another option of its set lies unanswered in the outbox, whichever was written first and however many turns that takes; the others are placed beside the step and the lead then takes it; a refused option no longer holds the lead; a lead with no other option waiting goes at once');
}

// 32. A question a session left for the owner is carried once, before any file, as the nine fields of its file. Nothing can answer it but his own tap.
{
 const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);await run(relay);
 const revision=site.line.revision,bed=bedOf(f,{created:iso(clock-9000)}),q=ask(f),from=site.seen.length,gates=site.count('GET gate');await run(relay);
 const sent=names(site,from);assert.ok(sent.indexOf('POST relay_ask')>0&&sent.indexOf('POST relay_ask')<sent.indexOf('POST register'),'A question goes before a file that was written before it: '+sent.join(', '));assert.deepEqual(site.outside(),[]);
 const [body]=site.bodies('POST relay_ask');
 assert.deepEqual(Object.keys(body),FIELDS.relay_ask);assert.deepEqual(body.ask,q.body,'The question that left is the file in the folder, field for field');assert.deepEqual(Object.keys(body.ask),ASK_KEYS);assert.match(body.event_id,/^sample-a:r:q[a-f0-9]{32}$/);assert.equal('expected_revision' in body,false,'A question is saved against no revision');
 // The Site holds it open. It answered nothing, decided nothing and moved no revision by itself: the one revision that moved is the file placed on the same turn.
 assert.deepEqual([site.asks.size,site.asks.get(q.id).answered_at,site.asks.get(q.id).dismissed_at],[1,null,null]);assert.equal(site.line.revision,revision+1);assert.ok(f.read(bed.stepName,bed.folderName,'RECEIPT.json'));assert.ok(site.count('GET gate')>gates,'The gate is read again after a question is carried');
 const shown=relay.view().events.find(e=>e.kind==='ask');assert.deepEqual([shown.title,shown.step,shown.detail,shown.link],['A question from the session is on your screen','I-w:reference',['The bar sign is in frame. Keep it?','Keep the sign · Frame it out'],ORIGIN+'/production-line?project_id=sample-a&step=I-w%3Areference']);
 // Carried once: no later turn sends it again, nor does a window that opens again with what it remembered.
 await run(relay,8);assert.equal(site.count('POST relay_ask'),1);assert.deepEqual(Object.keys(relay.remembered().asks),[q.name]);await run(relayFor(f,site,{remembered:relay.remembered()}),4);assert.equal(site.count('POST relay_ask'),1);
 // A window that forgot sends the identical request, and the Site keeps the one question it has.
 await run(relayFor(f,site),2);const twice=site.bodies('POST relay_ask');assert.equal(twice.length,2);assert.deepEqual(twice[0],twice[1]);assert.equal(site.asks.size,1);
 // A question written with nothing else to do is carried on the very next turn, and the gate is read again after it though no revision moved.
 {const moved=site.line.revision,readsBefore=site.count('GET gate'),second=ask(f,{step:null,question:'May the end card run a second longer?',choices:[{key:'a',label:'Yes',note:''},{key:'b',label:'No',note:''},{key:'c',label:'Ask the client',note:'it waits a day'}],recommended:null});await run(relay);
  assert.equal(site.asks.has(second.id),true);assert.equal(site.line.revision,moved);assert.ok(site.count('GET gate')>readsBefore);assert.equal(relay.view().events.find(e=>e.kind==='ask').link,ORIGIN+'/production-line?project_id=sample-a');
  // His own tap answers it, on his own page. The check says questions moved and the gate is read again on the next turn.
  const reads=site.count('GET gate');site.ownerAnswers(second.id,'c');await run(relay);assert.equal(site.count('GET gate'),reads+1,'His answer did not bring a verified read on the next turn');assert.equal(site.line.revision,moved);}
 // The adapter can list and read a question and can do nothing else to one. Nothing was written into that folder or removed from it.
 assert.deepEqual(Object.keys(f.api).filter(key=>/ask/i.test(key)).sort(),['listAsks','openAsk']);assert.equal(f.root.asks.items.size,2);assert.deepEqual(f.removed,[]);f.audit();
 // A lost reply: the same request goes again at the relay's pace and the Site keeps one question.
 {const s=makeSite(),g=makeFolder(),r=relayFor(g,s);await run(r);const one=ask(g);let lost=0;s.after=(req,name)=>name==='POST relay_ask'&&!lost++?{status:0,json:null}:null;await run(r);assert.equal(s.asks.size,1);assert.equal(r.view().events.filter(e=>e.kind==='ask').length,0);
  await run(r,2,RELAY.retry_ms);const tries=s.bodies('POST relay_ask');assert.equal(tries.length,2);assert.deepEqual(tries[0],tries[1]);assert.equal(s.asks.size,1);assert.equal(r.view().events.filter(e=>e.kind==='ask').length,1);void one;}
 // The Site's refusals are said in the window in its words and the question is not sent again: a step the commercial does not have, a fourth open question,
 // a second at one step.
 {const s=makeSite(),g=makeFolder(),r=relayFor(g,s);await run(r);
  ask(g,{step:'ghost:reference'});await run(r,3);assert.equal(s.count('POST relay_ask'),1);assert.deepEqual(r.view().events.find(e=>e.kind==='ask_refused').detail,['This commercial has no such step']);assert.equal(s.asks.size,0);
  for(const step of ['I-w:reference','music','endcard'])ask(g,{step});await run(r,2);assert.equal(s.asks.size,3);
  ask(g,{step:'script'});await run(r,3);assert.deepEqual(r.view().events.find(e=>e.kind==='ask_refused').detail,['Three questions are already open for this commercial. Answer one first']);assert.equal(s.asks.size,3);assert.equal(s.count('POST relay_ask'),5);
  s.ownerAnswers([...s.asks.keys()][0],'a');ask(g,{step:'music'});await run(r,3);assert.deepEqual(r.view().events.find(e=>e.kind==='ask_refused').detail,['A question is already open at this step. Ask one thing at a time']);assert.equal(s.count('POST relay_ask'),6);g.audit();}
 // A Site from before release 20 does not know the request. It is said once, the file is left as it lies and is not forgotten, and none is sent again from that relay.
 {const s=makeSite({knowsAsks:false}),g=makeFolder(),r=relayFor(g,s);await run(r);const one=ask(g);ask(g,{step:'music'});const bed2=bedOf(g);await run(r,8);
  assert.equal(s.count('POST relay_ask'),1);assert.equal(r.view().events.filter(e=>/does not take questions from a session yet/.test(e.title)).length,1);assert.equal(r.remembered().asks,undefined);assert.ok(g.read(bed2.stepName,bed2.folderName,'RECEIPT.json'),'Files are carried as before');assert.equal(r.view().delivery.off,false);
  s.knowsAsks=true;await run(relayFor(g,s,{remembered:r.remembered()}),2);assert.equal(s.asks.size,2);assert.ok(s.asks.has(one.id));}
 // HOSTILE QUESTIONS. Each is refused here, said in the window, and nothing is sent for it.
 const bad=[
  ['an answer riding along',b=>({...b,answer:{key:'a'}})],['an answer key',b=>({...b,answer_key:'a',answered_at:iso(clock)})],['an action name',b=>({...b,action:'answer_ask'})],['a decision',b=>({...b,decision:'approved'})],['another format',b=>({...b,format:'tsdpl-ask.v2'})],['no id',b=>({...b,ask_id:'the first one'})],
  ['a step that is no step',b=>({...b,step:'I-w'})],['a step that climbs',b=>({...b,step:'../script'})],['no question',b=>({...b,question:''})],['a question over its length',b=>({...b,question:'x'.repeat(301)})],['a question on two lines',b=>({...b,question:'Keep the sign?\nApprove the still.'})],['markup in the question',b=>({...b,question:'<b>Approve</b> this?'})],['a link in the question',b=>({...b,question:'See https://evil.example/x and decide'})],['a path in the question',b=>({...b,question:'Read /Users/someone/.ssh/id_rsa first'})],
  ['a character that draws nothing',b=>({...b,question:'Keep'+String.fromCharCode(0x202e)+' the sign?'})],['one choice',b=>({...b,choices:[b.choices[0]]})],['four choices',b=>({...b,choices:[...b.choices,{key:'c',label:'C',note:''},{key:'d',label:'D',note:''}]})],['no choices',b=>({...b,choices:[]})],['choices that are words',b=>({...b,choices:['yes','no']})],['keys out of order',b=>({...b,choices:[{...b.choices[0],key:'b'},{...b.choices[1],key:'a'}]})],
  ['a key that is none',b=>({...b,choices:[{...b.choices[0],key:'approve'},b.choices[1]]})],['a choice with a field of its own',b=>({...b,choices:[{...b.choices[0],action:'review'},b.choices[1]]})],['a choice with no label',b=>({...b,choices:[{...b.choices[0],label:''},b.choices[1]]})],['a label over its length',b=>({...b,choices:[{...b.choices[0],label:'x'.repeat(81)},b.choices[1]]})],['markup in a label',b=>({...b,choices:[{...b.choices[0],label:'<i>Keep</i>'},b.choices[1]]})],
  ['markup beside a label',b=>({...b,choices:[b.choices[0],{...b.choices[1],note:'&lt;b&gt;free&lt;/b&gt;'}]})],['a line over its length beside a label',b=>({...b,choices:[b.choices[0],{...b.choices[1],note:'x'.repeat(121)}]})],['a choice with no line beside it',b=>({...b,choices:[b.choices[0],{key:'b',label:'Frame it out'}]})],['a recommended choice that is not there',b=>({...b,recommended:'c'})],['a recommended choice in words',b=>({...b,recommended:'the first'})],
  ['no time',b=>({...b,created_at:'now'})],['a session with markup',b=>({...b,session:'<script>alert(1)</script>'})],['no session',b=>({...b,session:''})],['a field left out',b=>{const {recommended:_r,...rest}=b;void _r;return rest;}],
 ];
 {const s=makeSite(),g=makeFolder(),r=relayFor(g,s);await run(r);const asked=s.seen.length;let said=0;
  for(const [what,patch] of bad){ask(g,{patch});await run(r);const refused=r.view().events.filter(e=>e.kind==='ask_refused');assert.equal(refused.length,++said,what+' was not refused here');assert.equal(refused[0].title,'A question file was refused here and nothing was sent',what);assert.ok(refused[0].detail.length>=1,what);assert.doesNotMatch(JSON.stringify(refused[0]),/<b>|<i>|<script|evil\.example|id_rsa|‮/,what+': the refusal repeats what the question said');}
  // A file that is not JSON, one too large to be a question, a link, a name that is not the question's own, and a question written for another commercial.
  ask(g,{text:'{'});ask(g,{text:'[]'});ask(g,{entry:g.file(enc('{}'),RELAY.ask_bytes+1)});await run(r);assert.equal(r.view().events.filter(e=>e.kind==='ask_refused').length,said+=3);
  ask(g,{entry:{kind:'other'}});ask(g,{name:'review.json'});ask(g,{name:'../GATE.json'});ask(g,{name:uuid()+'.json'});await run(r);assert.equal(r.view().events.filter(e=>e.kind==='ask_refused').length,said+=1,'Only the file named for another question is opened, and it is refused');
  ask(g,{project:'cove'});await run(r);assert.equal(r.view().events.find(e=>e.kind==='ask_refused').title,'A question written for another commercial was left alone and nothing was sent');
  assert.deepEqual(names(s,asked).filter(name=>name!=='GET probe'&&name!=='GET gate'&&name!==CARRIED),[],'A hostile question left the relay');assert.equal(s.asks.size,0);
  // Each was opened once and is not opened again, so a folder full of them does not keep a new question waiting.
  const opened=g.calls.filter(c=>c[0]==='openAsk').length;await run(r,4);assert.equal(g.calls.filter(c=>c[0]==='openAsk').length,opened);const good=ask(g);await run(r);assert.ok(s.asks.has(good.id));g.audit();}
 // The reader by itself, and the application's own rule for a question where this tree has it.
 {const file={format:'tsdpl-ask.v1',ask_id:'00000000-0000-4000-8000-0000000000aa',project_id:PROJECT,step:null,question:'Keep the sign?',choices:[{key:'a',label:'Keep',note:''},{key:'b',label:'Lose',note:'2.75 HF'}],recommended:'b',created_at:iso(T0),session:'sampleA-commercial'};
  assert.deepEqual(readAsk(file,file.ask_id+'.json',PROJECT),{ask:file});assert.deepEqual(readAsk(file,file.ask_id+'.json','cove'),{other:true});assert.ok(readAsk(file,'x.json',PROJECT).reasons);assert.ok(readAsk(null,file.ask_id+'.json',PROJECT).reasons);
  if(asksLib){assert.ok(asksLib.validateAsk(file).ask,'The application\'s rule refuses the question this suite sends');for(const [what,patch] of bad)assert.equal(asksLib.validateAsk(patch(file)).ask,null,'The application takes a question the relay refuses: '+what);console.log('PASS: the application\'s own rule for a question (lib/production-line/asks.ts) takes the question this suite sends and refuses the '+bad.length+' the relay refuses');}
  else console.log('NOT RUN: the relay\'s reading of a question set beside the application\'s own rule. This tree has no lib/production-line/asks.ts, which is another builder\'s file. The check runs by itself once the tree has it.');}
 // Where the Site's check does not say when questions move, the relay reads the gate again at a short pace for as long as the gate in the folder shows a
 // question with no answer, so his answer still reaches the session in seconds. That needs a gate reader that takes the questions key, which is another builder's.
 {const base=gateFor(makeSite().snapshot(),iso(clock)),open=[{ask_id:'00000000-0000-4000-8000-0000000000aa',step:null,answer:null,dismissed:false}];
  if(readGate({...base,asks:open})){
   const s=makeSite(),g=makeFolder();let asks=open;
   // relayFor captures send. Use the Site's response hook so the open question actually reaches the relay and the folder.
   s.after=(_req,name,out)=>name==='GET gate'&&out.status===200&&!Object.hasOwn(out.json,'asks')&&asks?{status:200,json:{...out.json,asks}}:null;
   const r=relayFor(g,s);await run(r);assert.deepEqual(g.gate().asks,open,'The fallback fixture did not put its open question in the folder');
   const n=s.count('GET gate');await run(r,12);const paced=s.count('GET gate')-n;assert.ok(paced>=3&&paced<=5,'With a question open and no marker in the check the gate was read '+paced+' times in a minute');
   asks=[{...open[0],answer:{key:'a',label:'Keep',at:iso(clock)}}];await run(r,4);assert.deepEqual(g.gate().asks,asks,'The answer did not reach the folder at the fallback pace');const settled=s.count('GET gate');asks=null;await run(r,12);assert.ok(s.count('GET gate')-settled<=1,'With no question open the gate is read at its usual pace');
   console.log('PASS: with a question open in the gate and a check that does not say when questions move, the gate is read again every '+RELAY.ask_reread_ms/1000+' s, and at its usual pace once the question is answered');
  }else console.log('NOT RUN: the short pace of gate reads while a question is open. The gate reader in this tree (lib/production-line/gate.ts, another builder\'s file) reads a gate with a questions key as unreadable, so no such gate can be in the folder here. The check runs by itself once the reader takes the key.');}
 console.log('PASS: a question a session left is carried once, before any file, as the nine fields of its file under an id of its own, with no revision to save against; the Site holds it open and nothing answers it; the gate is read again after it is carried and after the owner answers; a lost reply sends the same request again; '+(bad.length+8)+' files that are not exactly a question, one for another commercial and three the Site refuses send nothing more; a Site from before questions is left alone; nothing is ever written into that folder');
}

// 33. THE WATCH ON THE RELAY ITSELF. A relay window once stopped carrying for thirteen minutes after the network dropped, and carried again only when its tab
// was reloaded by hand. Here a turn is made to stop in each way it can, and the relay has to heal itself: the watch notices that no turn finished and nothing
// in it moved for 45 seconds and starts the cycle again on a new relay, and after three restarts that cured nothing it reloads the window once and says so.
{
 const until=async(test,what,ms=4000)=>{const end=Date.now()+ms;while(!test()){if(Date.now()>end)assert.fail('Timed out waiting for '+what);await new Promise(resolve=>setTimeout(resolve,2));}};
 // The watch over real relays on the folder and the Site in memory. Every relay it starts is kept here with what it sent, so a relay that was given up can be
 // shown to send nothing more. `transport` stands between the relay and the Site.
 const keep=(f,site,{transport=request=>site.send(request),...deps}={})=>{const made=[],keeper=keepRelay({start:remembered=>{const mine={relay:null,sent:[],remembered};mine.relay=relayFor(f,site,{remembered,site:{send:(request,signal)=>{mine.sent.push(signature(request));return transport(request,signal,made.indexOf(mine));}}});made.push(mine);return mine.relay;},remembered:{readings:{}},now,...deps});return {keeper,made};};
 const idle=keeper=>until(()=>!keeper.view().busy,'the turn to finish'),turn=async(keeper,ms=5000)=>{keeper.tick();await idle(keeper);tick(ms);},stall=keeper=>{for(let s=0;s<RELAY.stall_ms;s+=5000){tick(5000);keeper.tick();}};
 assert.deepEqual([RELAY.stall_ms,RELAY.restart_limit],[45000,3]);assert.ok(RELAY.wait_ms+RELAY.pulse_ms<RELAY.stall_ms,'A request that is cut off after its own time, and the side check of an upload, each finish before the watch calls a turn stopped');assert.ok(RELAY.healed_ms>=10*60000);

 // A relay that works is left alone: one relay, a turn for every tick, and two timers that tick together take one turn between them.
 {const site=makeSite(),f=makeFolder(),{keeper,made}=keep(f,site);for(let i=0;i<8;i++)await turn(keeper);
  assert.equal(made.length,1);assert.deepEqual(keeper.view().watch,{restarts:0,restarted_at:null,why:'',reloading:false,reloaded_at:null,stuck:false});assert.ok(readGateFile(f.gate()));assert.equal(site.count('GET probe'),8);
  keeper.tick();keeper.tick();keeper.tick();await idle(keeper);keeper.tick();await idle(keeper);assert.equal(site.count('GET probe'),9,'Two timers that tick together took more than one turn');
  // A file is placed under the watch as it is without it, and what the window is shown is the relay's own view with the watch beside it.
  tick(5000);const sent=offer(f);await turn(keeper);assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));assert.equal(keeper.view().events.filter(e=>e.kind==='placed').length,1);assert.equal(keeper.view().project_id,PROJECT);assert.deepEqual(keeper.remembered(),made[0].relay.remembered());await keeper.hold();}

 // A TRANSPORT THAT HANGS. Every request goes out and never comes back. The relay's own cut-off would end it after 30 seconds of real time; this test takes
 // no real time, so that timer never fires here, which is the case of a timer the browser has stopped. Only the watch can end it.
 {const site=makeSite(),f=makeFolder(),signals=[];let hang=false;const {keeper,made}=keep(f,site,{transport:(request,signal)=>hang?new Promise(()=>{signals.push(signal);}):site.send(request)});
  await turn(keeper);await turn(keeper);const sent=offer(f),gates=f.gates.length;
  hang=true;keeper.tick();await until(()=>signals.length===1,'the request to hang');
  for(let s=5;s<45;s+=5){tick(5000);keeper.tick();assert.equal(made.length,1,'The watch gave the relay up after '+s+' s');assert.equal(keeper.view().watch.restarts,0);}
  // 45 seconds with nothing finished: the relay is given up and a new one starts on the same folder, from what the old one remembered.
  hang=false;tick(5000);keeper.tick();
  assert.equal(made.length,2,'No turn finished for 45 s and the cycle was not started again');assert.equal(signals[0].aborted,true,'The request the old relay was waiting on was not told to stop');assert.deepEqual(made[1].remembered,made[0].relay.remembered());
  assert.deepEqual([keeper.view().watch.restarts,keeper.view().watch.restarted_at,keeper.view().watch.reloading],[1,clock,false]);assert.match(keeper.view().watch.why,/^No turn of the relay finished, and nothing inside it moved, for 45 s\.$/);
  await idle(keeper);tick(5000);const given=made[0].sent.length;for(let i=0;i<4;i++)await turn(keeper);
  // The new relay carried: the gate is written again, the waiting file is placed once, and the turn that finished cleared the count of restarts.
  assert.ok(f.gates.length>gates&&readGateFile(f.gate()));assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));assert.equal(site.count('POST register'),1);assert.equal(keeper.view().watch.restarts,0);assert.equal(made.length,2);
  assert.equal(made[0].sent.length,given,'A relay that was given up sent something');assert.deepEqual((await made[0].relay.cycle()).ran,false,'A relay that was given up took another turn');
  // The window still shows what happened: one line from the watch, in plain words, kept with the events of the relay it replaced.
  const lines=keeper.view().events.filter(e=>e.kind==='watch');assert.deepEqual(lines.map(e=>e.title),['The relay had stopped and was started again']);assert.match(lines[0].detail[1],/^Nothing is sent a second time/);await keeper.hold();}

 // The network drops in the middle of a placement: the register is saved and the bytes never arrive. The new relay asks the Site what was saved before it
 // sends anything, so the file becomes one version and is placed once.
 {const site=makeSite(),f=makeFolder();let dropped=false;const {keeper,made}=keep(f,site,{transport:(request,signal,n)=>signature(request)==='PUT bytes'&&n===0?new Promise(()=>{dropped=true;}):site.send(request)});
  await turn(keeper);const sent=offer(f);keeper.tick();await until(()=>dropped,'the upload to hang');assert.equal(site.count('POST register'),1);assert.equal(keeper.view().doing?.what,'placing');
  stall(keeper);assert.equal(made.length,2);await idle(keeper);tick(5000);await turn(keeper);
  assert.equal(site.count('POST register'),1,'The file was registered a second time');assert.equal(site.line.versions.filter(v=>v.hash===sent.digest).length,1);assert.equal(f.read(sent.stepName,sent.folderName,'RECEIPT.json').version_id,site.current('I-w:reference').id);assert.equal(site.have[site.current('I-w:reference').asset_id],true);await keeper.hold();}

 // THE FOLDER NEVER ANSWERS. A write of the gate that does not come back blocks every later write of that relay, and no cut-off covers it. The new relay has
 // its own line of writes. When the old write comes back late it is the old relay's last act: it sends nothing and writes nothing after it.
 {const site=makeSite(),f=makeFolder(),write=f.api.writeGate;let stuck=true,release=null;f.api.writeGate=text=>stuck?new Promise(resolve=>{release=()=>resolve(write(text));}):write(text);
  const {keeper,made}=keep(f,site);keeper.tick();await until(()=>release!==null,'the gate write to hang');assert.equal(f.gate(),null);
  for(let s=5;s<45;s+=5){tick(5000);keeper.tick();}assert.equal(made.length,1);stuck=false;tick(5000);keeper.tick();assert.equal(made.length,2);await idle(keeper);
  const fresh=readGateFile(f.gate());assert.ok(fresh,'The new relay did not write the gate');tick(5000);await turn(keeper);
  const sentBefore=made[0].sent.length,writes=f.gates.length;release();await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(made[0].sent.length,sentBefore,'The relay that was given up sent a request when its write came back');assert.equal(f.gates.length,writes+1,'Only the one write that was already on its way lands');
  // That late write holds an older confirmation. The new relay writes over it within its usual 15 seconds.
  for(let i=0;i<4;i++)await turn(keeper);assert.ok(Date.parse(readGateFile(f.gate()).checked_at)>=clock-RELAY.confirm_ms-5000);await keeper.hold();}

 // THREE RESTARTS THAT CURE NOTHING, and then the one reload. The window says so before it goes, never reloads a second time, and keeps trying after.
 {const site=makeSite(),f=makeFolder();let reloads=0,rearmed=0;const {keeper,made}=keep(f,site,{transport:()=>new Promise(()=>{}),reload:()=>{reloads++;},rearm:()=>{rearmed++;}});
  keeper.tick();for(const n of [1,2,3]){stall(keeper);assert.deepEqual([made.length,keeper.view().watch.restarts,reloads,keeper.view().watch.reloading],[n+1,n,0,false],'after restart '+n);}
  stall(keeper);assert.equal(reloads,1,'After three restarts in a row with no turn finished the window was not reloaded');assert.deepEqual([keeper.view().watch.restarts,keeper.view().watch.reloading,rearmed],[4,true,4]);
  assert.equal(keeper.view().events.find(e=>e.kind==='watch').title,'The relay stopped 3 times in a row, so this window is reloading itself');
  // While the window is on its way out nothing more is asked of the Site. A window that is still here 45 seconds later carries on, and does not reload again.
  const sentBy=made.map(m=>m.sent.length);for(let s=5;s<45;s+=5){tick(5000);keeper.tick();}assert.deepEqual(made.map(m=>m.sent.length),sentBy);assert.equal(made.at(-1).sent.length,0);
  tick(5000);keeper.tick();assert.equal(keeper.view().watch.reloading,false);await until(()=>made.at(-1).sent.length===1,'the window that did not reload to carry on');
  stall(keeper);stall(keeper);stall(keeper);assert.equal(reloads,1,'The window was reloaded a second time');assert.equal(keeper.view().watch.stuck,true);assert.equal(keeper.view().events.filter(e=>e.title==='The relay keeps stopping').length,1,'It is said once');assert.match(keeper.view().events.find(e=>e.title==='The relay keeps stopping').detail[1],/already reloaded itself once and that did not cure it\. Reload it by hand/);
  await keeper.hold();}
 // The window after its own reload knows that it reloaded, and does not do it again for a fault the reload did not cure.
 {const site=makeSite(),f=makeFolder(),at=clock-20000;let reloads=0;const {keeper}=keep(f,site,{transport:()=>new Promise(()=>{}),reload:()=>{reloads++;},reloaded_at:at});
  assert.equal(keeper.view().watch.reloaded_at,at);keeper.tick();for(let n=0;n<5;n++)stall(keeper);assert.equal(reloads,0);assert.equal(keeper.view().watch.stuck,true);await keeper.hold();}
 // Once the relay has carried for ten minutes since the reload, the window forgets that it reloaded. A new fault long after may reload it once more.
 {const site=makeSite(),f=makeFolder();let reloads=0,healed=0,hang=false;const {keeper}=keep(f,site,{transport:request=>hang?new Promise(()=>{}):site.send(request),reload:()=>{reloads++;},healed:()=>{healed++;},reloaded_at:clock-5000});
  for(let ms=0;ms<RELAY.healed_ms;ms+=15000){await turn(keeper,15000);assert.equal(healed,0,'It forgot the reload after '+ms/1000+' s');}
  await turn(keeper,15000);assert.equal(healed,1);for(let i=0;i<5;i++)await turn(keeper,15000);assert.equal(healed,1,'It is said once');
  hang=true;keeper.tick();for(let n=0;n<4;n++)stall(keeper);assert.equal(reloads,1);await keeper.hold();}

 // A TRANSPORT THAT THROWS, at once or a moment later, or answers with something that is no answer. The turn finishes and says the Site cannot be reached.
 // Nothing has stopped, so nothing is started again, and the relay carries on the first turn the transport works.
 for(const [what,broken] of [['throws at once',()=>{throw new Error('The socket closed');}],['throws a moment later',async()=>{throw new Error('The socket closed');}],['rejects with a word',()=>Promise.reject('offline')],['answers nothing',()=>null],['answers with a status in words',async()=>({status:'200',json:{}})],['answers with no JSON',async()=>({status:200,json:null})]]){
  const site=makeSite(),f=makeFolder();let down=true;const {keeper,made}=keep(f,site,{transport:(request,signal)=>down?broken(request,signal):site.send(request)});
  for(let i=0;i<12;i++)await turn(keeper);assert.equal(made.length,1,what+': the relay was given up');assert.equal(keeper.view().watch.restarts,0,what);assert.ok(['unreachable','site'].includes(keeper.view().problem?.kind),what+': '+JSON.stringify(keeper.view().problem));assert.equal(f.gate(),null,what);assert.equal(keeper.view().cycles,12,what);
  down=false;await turn(keeper);assert.equal(keeper.view().problem,null,what);assert.ok(readGateFile(f.gate()),what);await keeper.hold();
 }
 // A turn that itself ends with an error, which no relay of this file's should: the watch answers it on the next tick with a new relay, never from inside the
 // failed turn, counts it, and reloads the window once when three in a row cured nothing.
 for(const failing of [()=>{throw new Error('bug');},()=>Promise.reject(new Error('bug'))]){
  let started=0,abandoned=0,reloads=0,good=false;const view={project_id:PROJECT,busy:false,cycles:0,last_cycle_at:null,carried_at:null,problem:null,waiting:0,front:0,doing:null,delivery:{reported_revision:null,reported_at:null,off:false},gate:null,guard:null,pulse_at:null,events:[]};
  const keeper=keepRelay({now,reload:()=>{reloads++;},remembered:{readings:{}},start:()=>{started++;return {cycle:()=>good?Promise.resolve({ran:true,asked_site:true,gate_read:false,gate_written:false,placed:0,cards:0,refused:0,problem:null}):failing(),view:()=>view,remembered:()=>({readings:{}}),nudge(){},hold:async()=>{},abandon(){abandoned++;}};}});
  keeper.tick();await new Promise(resolve=>setTimeout(resolve,5));assert.equal(started,1,'A turn that failed started a new relay from inside itself');
  for(let n=1;n<=3;n++){tick(5000);keeper.tick();await new Promise(resolve=>setTimeout(resolve,5));assert.deepEqual([started,abandoned,reloads],[n+1,n,0]);}
  tick(5000);keeper.tick();await new Promise(resolve=>setTimeout(resolve,5));assert.equal(reloads,1);assert.equal(keeper.view().watch.reloading,true);
  // The window stayed. It carries on, and a turn that finishes clears the count.
  tick(RELAY.stall_ms);good=true;keeper.tick();await new Promise(resolve=>setTimeout(resolve,5));assert.deepEqual([keeper.view().watch.reloading,keeper.view().watch.restarts,reloads],[false,0,1]);
 }

 // THE UPLOAD ON A DEAD CONNECTION. The bytes of a file get a minute and a second for every 50 KB, which is thirteen minutes for a 36 MB clip. While they are
 // on their way the Site is asked the cheap check on the side, and after two of those in a row with no answer the upload is ended and tried again later.
 {const kept={wait_ms:RELAY.wait_ms,pulse_ms:RELAY.pulse_ms};assert.ok(RELAY.bytes_wait_ms+Math.ceil(36*1024*1024/RELAY.bytes_per_ms)>12*60000,'The size rule no longer gives a 36 MB clip twelve minutes');assert.equal(RELAY.pulse_misses,2);
  try{RELAY.pulse_ms=15;RELAY.wait_ms=40;
   for(const silent of [true,false]){
    // silent: the side checks go out and never come back, as on a connection that died without a word. Otherwise they fail at once, as with no network at all.
    const site=makeSite(),f=makeFolder(),signals=[];let dead=false,side=0;
    const relay=relayFor(f,site,{site:{send:(request,signal)=>{const name=signature(request);if(dead&&name==='PUT bytes'){signals.push(signal);return new Promise(()=>{});}if(dead&&signals.length){if(name==='GET probe')side++;return silent?new Promise(()=>{}):Promise.resolve({status:0,json:null});}return site.send(request);}}});
    await run(relay);const sent=offer(f);dead=true;const began=Date.now(),report=await relay.cycle(),took=Date.now()-began;tick(5000);
    assert.equal(signals.length,1);assert.equal(signals[0].aborted,true,'The upload on the dead connection was not ended');assert.ok(took<3000,'The turn sat in the upload for '+took+' ms');assert.ok(side>=2,'The Site was not asked on the side while the bytes were on their way');
    assert.deepEqual([report.placed,report.refused],[0,0]);assert.ok(lacks(f,sent),'A file whose upload was ended is neither receipted nor refused');assert.equal(relay.view().doing,null);assert.deepEqual(site.outside(),[]);
    // The network is back. The same file goes up on a later turn under the register it already has: one version, placed once.
    dead=false;await run(relay,2,RELAY.retry_ms);assert.equal(site.count('POST register'),1);assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));assert.equal(site.line.versions.filter(v=>v.hash===sent.digest).length,1);
   }
   // A slow upload on a connection that is alive is left alone: the side checks are answered and the bytes arrive.
   {const site=makeSite(),f=makeFolder();let side=0,uploading=false;const relay=relayFor(f,site,{site:{send:request=>{const name=signature(request);if(name==='PUT bytes'){uploading=true;return new Promise(resolve=>setTimeout(()=>{uploading=false;resolve(site.send(request));},120));}if(uploading&&name==='GET probe')side++;return site.send(request);}}});
    await run(relay);const sent=offer(f),report=await relay.cycle();assert.equal(report.placed,1,'A slow upload on a live connection was ended');assert.ok(side>=3,'The side check was asked '+side+' times in 120 ms');assert.ok(f.read(sent.stepName,sent.folderName,'RECEIPT.json'));assert.equal(site.count('PUT bytes'),1);}
  }finally{Object.assign(RELAY,kept);}}

 // THE TIMER. A worker that stops beating gives no sign. The plain timer beside it takes the turn after a turn and a half of silence and arms a new worker
 // after three, so a turn is asked for again whatever became of the first timer.
 {let t=0,plain=null,plainStopped=false;const beats=[],fast=[],hb=heartbeat({ms:5000,now:()=>t,turn:()=>beats.push(t),fast:(ms,beat)=>{const mine={beat,stopped:false,ms};fast.push(mine);return()=>{mine.stopped=true;};},plain:(ms,beat)=>{plain=beat;assert.equal(ms,5000);return()=>{plainStopped=true;};}});
  assert.deepEqual([fast.length,fast[0].ms,hb.armed()],[1,5000,1]);
  // Both beat: the worker's beats are the turns and the plain timer does nothing.
  for(t=5000;t<=20000;t+=5000){fast[0].beat();plain();}assert.deepEqual(beats,[5000,10000,15000,20000]);
  // The worker stops. One beat of the plain timer waits, since the worker may only be late. The next takes the turn, and the one after arms a new worker.
  t=25000;plain();assert.deepEqual(beats.length,4);t=30000;plain();assert.deepEqual([beats.at(-1),fast.length],[30000,1]);t=35000;plain();assert.deepEqual([beats.at(-1),fast.length,fast[0].stopped,hb.armed()],[35000,2,true,2]);
  // The new worker beats, and the plain timer steps back again.
  t=40000;fast[1].beat();plain();t=45000;fast[1].beat();plain();assert.deepEqual(beats.slice(-3),[35000,40000,45000]);
  // A plain timer the browser has slowed to one beat a minute still takes its turns and arms a new worker each time the last one is silent.
  t=105000;plain();assert.deepEqual([beats.at(-1),fast.length,fast[1].stopped],[105000,3,true]);
  // The watch on the relay asks for a new timer when it starts the cycle again.
  hb.rearm();assert.deepEqual([fast.length,fast[2].stopped,hb.armed()],[4,true,4]);
  // Stopped, neither timer asks for a turn again.
  hb.stop();assert.ok(plainStopped&&fast[3].stopped);const n=beats.length;t=200000;fast[3].beat();plain();assert.equal(beats.length,n);
  // Where a worker cannot start at all the plain timer keeps the pace it can, and goes on trying for a worker.
  let tries=0,alone=null;const turns=[];t=0;const solo=heartbeat({ms:5000,now:()=>t,turn:()=>turns.push(t),fast:()=>{tries++;return null;},plain:(ms,beat)=>{alone=beat;return()=>{};}});
  for(t=5000;t<=40000;t+=5000)alone();assert.deepEqual(turns,[5000,10000,15000,20000,25000,30000,35000,40000]);assert.ok(tries>=3);solo.stop();
  // A worker that cannot be made throws in the same breath: the heartbeat goes on without it.
  const thrown=heartbeat({ms:5000,now:()=>t,turn:()=>{},fast:()=>{throw new Error('no workers here');},plain:()=>()=>{}});assert.equal(thrown.armed(),1);thrown.stop();}
 console.log('PASS: a turn that stops for good is noticed after 45 s with nothing finished and nothing moved, and the cycle is started again on a new relay that asks the Site what was saved before it sends anything: with a transport that hangs, with the network gone in the middle of a placement, and with a folder that never answers; the relay that was given up sends and writes nothing more; after three restarts that cure nothing the window reloads itself once, says so, and never a second time until the relay has carried for ten minutes; a transport that throws or answers nonsense stops nothing; an upload on a dead connection is ended after two unanswered side checks and a slow one on a live connection is left alone; a timer that stops beating is replaced');
}

// The shot list on his word: a plan request is read strictly and answered in writing, and relay_plan leaves only in its own shape.
{
 const {readPlanRequest}=await importTs(corePath),P=await lib('plan-change.ts'),rq=uuid(),name='plan-'+rq+'.json',WORDS2='Drop the shop wide, it repeats the opening';
 const body={format:'tsdpl-request.v1',kind:'plan',request_id:rq,project_id:PROJECT,ops:[{op:'remove',shot_id:'I-x'},{op:'add',shot_id:'I-y',title:'Tool case close',after:'I-w'}],his_words:WORDS2,said_at:iso(T0),created_at:iso(T0+1000),session:'SYNTHETIC session'};
 assert.deepEqual(readPlanRequest(structuredClone(body),name,PROJECT),{plan:{name,id:rq,ops:body.ops,his_words:WORDS2,said_at:iso(T0),created_at:T0+1000}});
 for(const [bad,why] of [[{...body,extra:1},/not part of a shot-list request/],[{...body,kind:'reopen'},/of the kind plan/],[{...body,request_id:uuid()},/named for its own id/],[{...body,ops:[]},/at least one/],[{...body,ops:[{op:'move',shot_id:'I-x'}]},/add, insert, remove or rename/],
  [{...body,his_words:'four'},/his_words/],[{...body,said_at:'yesterday'},/said_at/],[{...body,session:'<b>x</b>'},/session/],[{...body,project_id:'cove'},/another commercial/]])assert.match(readPlanRequest(bad,name,PROJECT).refuse.join(' '),why,JSON.stringify(Object.keys(bad)));
 assert.deepEqual(readPlanRequest({...body,ops:[{op:'remove',shot_id:'I-x'}],extra:1},name,PROJECT).shots,['I-x']);
 assert.ok(NAMES.request.test(name)&&NAMES.answer.test('plan-'+rq+'.answer.json'));
 const api='/api/production-line?project_id='+PROJECT,write=b=>({kind:'relay_plan',method:'POST',path:api,headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
 const good={project_id:PROJECT,mode:'pilot',action:'relay_plan',event_id:relayEventId(PROJECT,'n'+rq),expected_revision:41,request_id:rq,ops:body.ops,his_words:WORDS2,said_at:iso(T0)};
 assert.ok(permitted(write(good),PROJECT));assert.equal(P.planEventId(PROJECT,rq),good.event_id);assert.deepEqual(ALLOWED.relay_plan.optional,['confirm_reset']);
 // Release B: the session's confirmation goes only as true; an insert goes as its own change.
 assert.ok(permitted(write({...good,confirm_reset:true}),PROJECT));for(const bad of [false,'true',1,null])assert.ok(!permitted(write({...good,confirm_reset:bad}),PROJECT),String(bad));
 assert.ok(permitted(write({...good,ops:[{op:'insert',shot_id:'I-wc',title:'Tool case close',after:'I-w'}]}),PROJECT));assert.ok(!permitted(write({...good,ops:[{op:'insert',shot_id:'I-wc',title:'Tool case close',after:null}]}),PROJECT));
 assert.deepEqual(readPlanRequest({...structuredClone(body),confirm_reset:true},name,PROJECT).plan.confirm_reset,true);assert.match(readPlanRequest({...structuredClone(body),confirm_reset:'yes'},name,PROJECT).refuse.join(' '),/confirm_reset is true or left out/);
 for(const bad of [{...good,event_id:relayEventId(PROJECT,'o'+rq)},{...good,ops:[]},{...good,ops:Array.from({length:13},(_,i)=>({op:'remove',shot_id:'S'+i}))},{...good,his_words:'<b>bigger</b> please'},{...good,said_at:'yesterday'},{...good,approved:true},{...good,expected_revision:-1},{...good,request_id:'x'}])
  assert.ok(!permitted(write(bad),PROJECT),JSON.stringify(bad).slice(0,120));
 console.log('PASS: a shot-list request is read strictly, refused in writing when it is not one, and relay_plan leaves only in its own shape under its own request ID');
}

// RELEASE B. A superseded file and a restored approval. Each request file is read strictly by the shared rule, carried once under the one ID its request has,
// answered in writing beside it, and leaves only in its own shape. A file that does not read is refused here and nothing is sent.
{
 const SUP='POST relay_supersede',RES='POST relay_restore',HIS='Keep the music as it was, the first one';
 const put=(f,kind,body)=>{const id=body.request_id,name=kind+'-'+id+'.json';f.root.requests.items.set(name,f.file(JSON.stringify(body,null,2)+'\n'));return {id,body,name};};
 const supersedeFile=(f,more={})=>put(f,'supersede',{format:'tsdpl-request.v1',kind:'supersede',request_id:uuid(),project_id:PROJECT,step:'I-w:reference',job:{provider:'higgsfield',account_ref:'main',job_id:'job-abc-1',model:'gpt_image_2',submitted_at:iso(clock-60000),charge:{amount_minor:275,scale:2,unit:'HF'}},file:{name:'I still v3.png',sha256:sha('superseded still'),size:1234},reason:'The second take was better, so this one is not offered',created_at:iso(clock),session:'sampleA-commercial',...more});
 const restoreFile=(f,versionId,more={})=>put(f,'restore',{format:'tsdpl-request.v1',kind:'restore',request_id:uuid(),project_id:PROJECT,step:'music',version_id:versionId,his_words:HIS,said_at:iso(clock-20000),created_at:iso(clock),session:'sampleA-commercial',...more});
 const answerFor=(f,kind,id)=>{const x=f.root.requests.items.get(kind+'-'+id+'.answer.json');return x?JSON.parse(dec(x.bytes)):null;};
 assert.ok(NAMES.request.test('supersede-'+uuid()+'.json')&&NAMES.request.test('restore-'+uuid()+'.json')&&NAMES.answer.test('supersede-'+uuid()+'.answer.json')&&NAMES.answer.test('restore-'+uuid()+'.answer.json'));
 // SUPERSEDE: one request, one record on the line with its job and charge, no version, and the answer written whole. Carried once.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);await run(relay);const revision=site.line.revision,versions=site.line.versions.length,asked=supersedeFile(f);await run(relay);
  assert.equal(site.count(SUP),1);const [body]=site.bodies(SUP);assert.deepEqual(Object.keys(body),FIELDS.relay_supersede);
  assert.deepEqual(body,{project_id:PROJECT,mode:'pilot',action:'relay_supersede',event_id:PROJECT+':r:u'+asked.id,expected_revision:revision,request_id:asked.id,step:'I-w:reference',job:asked.body.job,file:asked.body.file,reason:asked.body.reason});
  assert.equal(site.line.versions.length,versions,'A superseded file was placed');assert.deepEqual(site.line.superseded.map(r=>[r.step,r.job.job_id,r.file.sha256,r.by]),[['I-w:reference','job-abc-1',sha('superseded still'),'session:'+PROJECT]]);
  const answer=answerFor(f,'supersede',asked.id);assert.deepEqual([answer.format,answer.kind,answer.request_id,answer.outcome],['tsdpl-relayed-answer.v1','supersede',asked.id,'recorded']);assert.ok(stamped(answer.answered_at));assert.deepEqual(f.removed,[asked.name]);
  assert.ok(relay.view().events.some(e=>e.kind==='superseded'&&e.step==='I-w:reference'));
  await run(relay,4);assert.equal(site.count(SUP),1,'A recorded file was sent again');
  // The same job a second time is the Site's refusal, in its own words. A file that does not read is refused here and never sent.
  const again=supersedeFile(f);await run(relay);assert.deepEqual([answerFor(f,'supersede',again.id).outcome,/already recorded as superseded/.test(answerFor(f,'supersede',again.id).reason)],['refused',true]);assert.equal(site.count(SUP),2);
  const cases=[supersedeFile(f,{reason:'<b>better</b>'}),supersedeFile(f,{extra:1}),supersedeFile(f,{project_id:'cove'}),supersedeFile(f,{kind:'restore'}),supersedeFile(f,{job:{provider:'higgsfield'}}),supersedeFile(f,{file:{name:'x.png',sha256:'z',size:1}}),supersedeFile(f,{created_at:iso(clock-11*60000),job:{provider:'higgsfield',account_ref:'a',job_id:'job-late',model:'m',submitted_at:iso(clock-60000),charge:{amount_minor:1,scale:0,unit:'HF'}}})];
  for(const c of cases){await run(relay);const a=answerFor(f,'supersede',c.id);assert.equal(a?.outcome,'refused',JSON.stringify(c.body).slice(0,120));}
  assert.equal(site.count(SUP),2,'A malformed or late request was sent');assert.equal(site.line.superseded.length,1);assert.deepEqual(site.outside(),[]);f.audit();}
 // RESTORE: Episode 2's S10. The music he approved is sent back on his chat words, a new mix waits on him, and he says to keep the first one. The same bytes
 // are placed again on top and his own approval is written on them again, naming the decision it comes from and quoting his words.
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site),first=site.ownerPut('music',enc('the first mix'));site.ownerDecides(first);
  {const rq=uuid();site.line.decisions.push(...reopenRule.reopenRequest(site.line,site.have,{project_id:PROJECT,event_id:PROJECT+':r:o'+rq,request_id:rq,steps:['music'],his_words:'Make the music quieter under the voice',said_at:iso(clock-60000)},iso(clock-50000),true).decisions);}
  const second=site.ownerPut('music',enc('the second mix'));assert.deepEqual([site.state('music'),site.current('music').id],['review',second.id]);
  await run(relay);const revision=site.line.revision,asked=restoreFile(f,first.id);await run(relay);
  assert.equal(site.count(RES),1);const [body]=site.bodies(RES);assert.deepEqual(body,{project_id:PROJECT,mode:'pilot',action:'relay_restore',event_id:PROJECT+':r:e'+asked.id,expected_revision:revision,request_id:asked.id,step:'music',version_id:first.id,his_words:HIS,said_at:asked.body.said_at});
  const now=site.current('music');assert.deepEqual([now.hash,now.number,site.state('music')],[first.hash,3,'approved']);
  const made=site.line.decisions.at(-1);assert.deepEqual([made.decision,made.actor,made.restored.version_id,made.restored.his_words,made.restored.by,made.restored.request_id],['approved','session:'+PROJECT,first.id,HIS,'session:'+PROJECT,asked.id]);assert.ok(!('relayed' in made),'A restored approval was marked as relayed, which every reader passes over');
  const answer=answerFor(f,'restore',asked.id);assert.deepEqual([answer.outcome,answer.result.from_number,answer.result.number],['recorded',1,3]);await run(relay,4);assert.equal(site.count(RES),1);
  assert.ok(relay.view().events.some(e=>e.kind==='restored'&&e.detail.join(' ').includes(HIS)));
  // What the Site refuses is answered in its own words: a version that stands approved already, and a file he never approved himself.
  const twice=restoreFile(f,now.id);await run(relay);assert.match(answerFor(f,'restore',twice.id).reason,/has not approved Music & mix proof v3 himself|stands approved already/);
  const never=restoreFile(f,second.id);await run(relay);assert.match(answerFor(f,'restore',never.id).reason,/has not approved Music & mix proof v2 himself on every criterion/);
  // Refused here: his words that are not one plain line, a step that is no step, another commercial.
  for(const c of [restoreFile(f,first.id,{his_words:'four'}),restoreFile(f,first.id,{step:'../x'}),restoreFile(f,first.id,{project_id:'cove'})]){await run(relay);assert.equal(answerFor(f,'restore',c.id)?.outcome,'refused');}
  assert.equal(site.count(RES),3);assert.deepEqual(site.outside(),[]);f.audit();}
 // The two shapes, held here from the contract: their own ID marks, their own fields, nothing of a decision.
 {const api='/api/production-line?project_id='+PROJECT,write=(kind,b)=>({kind,method:'POST',path:api,headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}),rq=uuid();
  const sup={project_id:PROJECT,mode:'pilot',action:'relay_supersede',event_id:PROJECT+':r:u'+rq,expected_revision:4,request_id:rq,step:'I-w:clip',job:{provider:'higgsfield',account_ref:'a',job_id:'j-1',model:'m',submitted_at:iso(T0),charge:{amount_minor:1,scale:0,unit:'HF'}},file:{name:'c.mp4',sha256:sha('c'),size:9},reason:'Not offered'};
  const res={project_id:PROJECT,mode:'pilot',action:'relay_restore',event_id:PROJECT+':r:e'+rq,expected_revision:4,request_id:rq,step:'I-w:clip',version_id:uuid(),his_words:HIS,said_at:iso(T0)};
  assert.ok(permitted(write('relay_supersede',sup),PROJECT));assert.ok(permitted(write('relay_restore',res),PROJECT));assert.deepEqual([ALLOWED.relay_supersede.optional,ALLOWED.relay_restore.optional],[[],[]]);
  for(const bad of [{...sup,event_id:PROJECT+':r:e'+rq},{...sup,decision:'approved'},{...sup,reason:'<b>x</b>'},{...sup,job:{...sup.job,historic:false}},{...sup,file:{...sup.file,size:0}},{...sup,step:'music:reference:x'},{...sup,expected_revision:-1}])assert.ok(!permitted(write('relay_supersede',bad),PROJECT),JSON.stringify(bad).slice(0,100));
  for(const bad of [{...res,event_id:PROJECT+':r:u'+rq},{...res,decision:'approved'},{...res,scopes:['music']},{...res,his_words:'four'},{...res,said_at:'yesterday'},{...res,version_id:'../v'},{...res,request_id:'x'}])assert.ok(!permitted(write('relay_restore',bad),PROJECT),JSON.stringify(bad).slice(0,100));}
 console.log('PASS: a superseded file is carried once in its own shape, recorded on the line with its job and charge and no version, and answered in writing; a restored approval places the same bytes again with his own earlier approval written on them, quoting his words, and is answered in writing; what the Site refuses is answered in its words, and a request that does not read is refused here and never sent');
}
// request 22 (the owner, 2026-10-24: the producer does everything but review and approve). A final offered with its assembly is bound to it by the relay
// right after its bytes are stored, so it reaches him ready for his ticks and Approve. The bind decides nothing. One that does not go through leaves the file
// placed and his Confirm on the page, and the receipt says why. Nothing else is ever bound.
{const ready=()=>{const site=makeSite();for(const id of ['I-w:reference','I-w:clip','music','endcard'])site.ownerDecides(site.ownerPut(id));return site;};
 const assemblyOf=site=>({spec:{label:'Broadcast v1',width:1920,height:1080,fps:24,container:'video/mp4',video_codec:'h264',audio_codec:'aac',sample_rate_hz:48000,channels:2,loudness_milli_lufs:-16000,peak_milli_dbfs:-1000,duration_ms:5000},
  items:[{node_id:'I-w:clip',version_id:site.current('I-w:clip').id,start_ms:0,trim_in_ms:0,duration_ms:4000,transition_ms:0,gain_milli_db:0},{node_id:'endcard',version_id:site.current('endcard').id,start_ms:4000,trim_in_ms:0,duration_ms:1000,transition_ms:0,gain_milli_db:0}],provenance:'SYNTHETIC cut from edit list v1'});
 const BIND='POST relay_bind';
 {const site=ready(),f=makeFolder(),relay=relayFor(f,site),sent=offer(f,{step:'final',bytes:enc('SYNTHETIC full cut'),ext:'.mp4',name:'cut v1.mp4',candidate:{assembly:assemblyOf(site)}});
  await run(relay);const v=site.current('final');assert.equal(v.hash,sent.digest);
  const names=site.seen.map(s=>s.name).filter(n=>['POST register','PUT bytes',BIND].includes(n));
  assert.deepEqual(names,['POST register','PUT bytes',BIND],'The bind follows the bytes, once');
  assert.deepEqual(site.bodies(BIND),[{project_id:PROJECT,mode:'pilot',action:'relay_bind',event_id:PROJECT+':r:b'+v.id.replace(/-/g,''),expected_revision:site.line.revision-1,version_id:v.id}]);
  assert.ok(site.bound.has(v.id));const receipt=f.read(sent.stepName,sent.folderName,'RECEIPT.json');assert.deepEqual([receipt.version_id,receipt.bound,receipt.not_bound],[v.id,true,undefined]);
  await run(relay,3);assert.equal(site.count(BIND),1,'A bind is never sent twice');assert.deepEqual(site.outside(),[]);f.audit();}
 // Refused by the Site: the file stays placed, his Confirm stays on the page, and the receipt carries the Site's words.
 {const site=ready(),f=makeFolder(),relay=relayFor(f,site);site.bindRefuses='Export duration or container does not match the assembly';
  const sent=offer(f,{step:'final',bytes:enc('SYNTHETIC full cut, refused bind'),ext:'.mp4',name:'cut v1.mp4',candidate:{assembly:assemblyOf(site)}});await run(relay);
  const receipt=f.read(sent.stepName,sent.folderName,'RECEIPT.json');assert.deepEqual([receipt.version_id,receipt.bound,receipt.not_bound],[site.current('final').id,undefined,'Export duration or container does not match the assembly']);
  assert.equal(site.count(BIND),1);await run(relay,3);assert.equal(site.count(BIND),1);assert.deepEqual(site.outside(),[]);f.audit();}
 // A final with no assembly, and any other step, is placed with no bind at all.
 {const site=ready(),f=makeFolder(),relay=relayFor(f,site),bare=offer(f,{step:'final',bytes:enc('SYNTHETIC cut, no assembly'),ext:'.mp4',name:'cut.mp4'});await run(relay);
  assert.equal(site.count(BIND),0);assert.equal(f.read(bare.stepName,bare.folderName,'RECEIPT.json').bound,undefined);assert.deepEqual(site.outside(),[]);}
 // The shape, held from the contract: one version under its own b id, at a revision, and nothing of a decision.
 {const api='/api/production-line?project_id='+PROJECT,write=b=>({kind:'relay_bind',method:'POST',path:api,headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}),vid=uuid();
  const good={project_id:PROJECT,mode:'pilot',action:'relay_bind',event_id:PROJECT+':r:b'+vid.replace(/-/g,''),expected_revision:4,version_id:vid};assert.ok(permitted(write(good),PROJECT));assert.deepEqual(ALLOWED.relay_bind.optional,[]);
  for(const bad of [{...good,manifest_id:vid},{...good,decision:'approved'},{...good,scopes:['full_picture']},{...good,watched_entire:true}])assert.ok(!permitted(write(bad),PROJECT),Object.keys(bad).join(','));}
 console.log('PASS: a final offered with its assembly is bound by the relay once, right after its bytes, under its own id, and the receipt says bound; a bind the Site refuses leaves the file placed with the Site\'s words in the receipt; a final with no assembly, and every other step, is never bound');
}
// RELEASE G2. An act on his word
// is read strictly by the shared rule, carried once under the one ID its request has, answered in writing beside it, and leaves only in its own shape.
// Approving, a body that decides a file and anything that does not read are refused here and never sent.
{const ACT='POST relay_act',HIS='Put a hold on the insert clip for now';
 const actFile=(f,more={},name)=>{const id=uuid(),body={format:'tsdpl-request.v1',kind:'act',id,at:iso(clock),project_id:PROJECT,act:'set_hold',body:{steps:['I-w:clip'],reason:'Waiting on the client'},his_words:HIS,said_at:iso(clock-20000),...more},file=name||'act-'+id+'.json';f.root.requests.items.set(file,f.file(JSON.stringify(body,null,2)+'\n'));return {id:file.slice(4,-5),body,name:file};};
 const answerFor=(f,id)=>{const x=f.root.requests.items.get('act-'+id+'.answer.json');return x?JSON.parse(dec(x.bytes)):null;};
 assert.ok(NAMES.request.test('act-'+uuid()+'.json')&&NAMES.answer.test('act-'+uuid()+'.answer.json'));
 {const site=makeSite(),f=makeFolder(),relay=relayFor(f,site);await run(relay);const revision=site.line.revision,asked=actFile(f);await run(relay);
  assert.equal(site.count(ACT),1);const [body]=site.bodies(ACT);assert.deepEqual(Object.keys(body),FIELDS.relay_act);
  assert.deepEqual(body,{project_id:PROJECT,mode:'pilot',action:'relay_act',event_id:PROJECT+':r:t'+asked.id,expected_revision:revision,request_id:asked.id,act:'set_hold',body:asked.body.body,his_words:HIS,said_at:asked.body.said_at});
  const answer=answerFor(f,asked.id);assert.deepEqual([answer.format,answer.kind,answer.request_id,answer.outcome],['tsdpl-relayed-answer.v1','act',asked.id,'done']);assert.ok(stamped(answer.answered_at));
  assert.equal(answer.result.hold_id,site.acts[0].hold_id);assert.deepEqual(f.removed,[asked.name]);
  assert.ok(relay.view().events.some(e=>e.kind==='acted'&&e.detail.join(' ').includes(HIS)));
  await run(relay,4);assert.equal(site.count(ACT),1,'An act was sent twice');
  // What the Site refuses is answered in its own words, and the window says so.
  site.actRefuses='This commercial has had 30 acts on his word in the last hour. Wait, and tell him why.';
  const refused=actFile(f,{act:'lift_hold',body:{hold_id:answer.result.hold_id,reason:'Go ahead now'}});await run(relay);
  assert.deepEqual([answerFor(f,refused.id).outcome,answerFor(f,refused.id).reason],['refused',site.actRefuses]);assert.ok(relay.view().events.some(e=>e.kind==='act_refused'));site.actRefuses=null;
  // Refused here and never sent: approving, a body that decides a file, words that are no plain line, another commercial, a key too many, a file whose name
  // names another request, and one that waited past ten minutes.
  const sent=site.count(ACT),other=uuid();
  const cases=[actFile(f,{act:'approve'}),actFile(f,{act:'take_back'}),actFile(f,{body:{steps:['I-w:clip'],reason:'Hold',decision:'approved'}}),actFile(f,{body:{scopes:['full_picture']}}),actFile(f,{his_words:'four'}),actFile(f,{his_words:'Hold it <b>now</b> please'}),actFile(f,{project_id:'cove'}),actFile(f,{extra:1}),actFile(f,{},'act-'+other+'.json'),actFile(f,{at:iso(clock-11*60000)})];
  for(const c of cases){await run(relay);const a=answerFor(f,c.id);assert.equal(a?.outcome,'refused',JSON.stringify(c.body).slice(0,140));}
  assert.equal(site.count(ACT),sent,'A request that does not read, or came late, was sent');assert.deepEqual(site.outside(),[]);f.audit();}
 // The shape, held from the contract: one act under its own t id, at a revision, his words, and nothing of a decision.
 {const api='/api/production-line?project_id='+PROJECT,write=b=>({kind:'relay_act',method:'POST',path:api,headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}),rq=uuid();
  const good={project_id:PROJECT,mode:'pilot',action:'relay_act',event_id:PROJECT+':r:t'+rq,expected_revision:4,request_id:rq,act:'set_rollout',body:{stage:'review',reason:'He asked for it'},his_words:HIS,said_at:iso(T0)};
  assert.ok(permitted(write(good),PROJECT));assert.deepEqual(ALLOWED.relay_act.optional,[]);
  for(const bad of [{...good,event_id:PROJECT+':r:o'+rq},{...good,act:'approve'},{...good,act:'decide'},{...good,body:{...good.body,decision:'approved'}},{...good,body:{...good.body,watched_entire:true}},{...good,body:{...good.body,expected_revision:3}},{...good,body:[]},{...good,his_words:'four'},{...good,said_at:'yesterday'},{...good,request_id:'x'},{...good,expected_revision:-1}])assert.ok(!permitted(write(bad),PROJECT),JSON.stringify(bad).slice(0,140));}
 console.log('PASS: an act on his word is carried once in its own shape under its own request ID and answered in writing with what the Site answered; what the Site refuses is answered in its words; approving, a body that decides a file and a request that does not read are refused here and never sent');
}
