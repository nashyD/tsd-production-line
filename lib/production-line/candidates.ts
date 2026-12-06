import {readProducerReview,type ProducerReview} from './producer-review';
import {voiceOfferProblem} from './voice-batch';
import {nodes,activeSkip,setAside,cutDraftOf,type Line,type Node,type Version} from './model';
import {MARKUP,readAnswers,readCardEntry,cardState,cardApprovedAt} from './cards';
import type {LessonAnswers} from './lessons';
import {readRules,rulesOf,cardCovers,boundBy,type Beside} from './rules';
import {unsafeText} from './evidence';
import type {DeliverySpec} from './final-cut';
import {shownAmount,microOf} from './spend';
import {gateFor,standingOf,awaitsDecision,approvedDraftOf,approvedDraftVersionOf,holdOn,unprintable,HELD,STATES,STEP_ID,EARLY_STEPS,DRAFT_CUT_INPUTS,JOB_INPUTS,CUT_FIRST,FIRST_TAKE_OWN,NO_DRAFT,type Tier} from './gate';
// What a producing session attaches when it offers one finished file for one step, and the reasons the server will
// refuse to place it. A candidate is a description of work. Nothing in this file writes a decision, resolves a note
// or approves a step; every function here only reads the line it is given.
// bytes is the most one candidate takes as stored, claims and option included. It is above the largest candidate release 19 could take, so no candidate that
// validated before is turned away, and low enough that a file with its version and what the server adds beside it always fits LINE_LIMITS.placement_bytes.
export const CANDIDATE_LIMITS={inputs:12,unlocks:3,checks:6,addresses:20,questions:6,bytes:28390} as const;
// What a session may claim about a file beyond its description. claim_bytes is the most the whole claims block takes as stored.
export const CLAIM_LIMITS={claim_bytes:3000,people:4,name:60,none:160,how:100,answers:24} as const;
export type CandidateAmount={amount_minor:number;scale:number;unit:string};
// A charge is what the session reports. It is never a confirmed charge; only a provider receipt confirms one.
export type CandidateJob={provider:string;account_ref:string;job_id:string;model:string;submitted_at:string;charge:CandidateAmount;historic:boolean};
// An agent check says what it could and could not perceive. It is advisory and can never tick a criterion.
export type CandidateCheck={name:string;result:string;could_perceive:string;could_not_perceive:string;advisory:true};
// The three scores of a likeness panel for each real person in frame, in whole hundredths from 0 to 1000, or the session's word that nobody real is in it.
export type LikenessClaim={people:{name:string;scores:[number,number,number]}[]}|{none:string};
// What the spend guard recorded for the call that made the file: when the pass was given and used, the quote it was for, and whether the prompt sent was the card's.
export type GuardClaim={pass_at:string;used_at:string;quote:CandidateAmount;prompt_matched:boolean|null};
// Claims are the session's word, shown as that. card names the shot card the still was made under, and lessons are its answers to the owner's lessons.
// upscale: a clip's 1080p final made by an upscale job from the approved 480p draft. It names that draft, the window of it that was upscaled, the
// trimmed window, the provider's raw output and the offered final by their SHA-256, and at a face shot the mask the face was kept under and how close that face
// is to a plain Lanczos scale of the same frames, in thousandths of a dB. The figures come from the measuring script (scripts/production-line/measure.mjs).
// audio_only: an end card whose picture is the current end card's, frame for frame, with only the narration new. It names that version and its bytes, the
// offered file, the number of frames and a hash over the frames' own hashes, as the measuring script found them in both files.
export type UpscaleClaim={from_draft_sha256:string;window:{start_ms:number;end_ms:number};window_sha256:string;raw_sha256:string;final_sha256:string;face?:{mask_sha256:string;method:'lanczos';psnr_milli_db:number}};
export type AudioOnlyClaim={target:{version_id:string;sha256:string};now_sha256:string;frames:number;picture_sha256:string};
export type CandidateClaims={card?:{sha256:string};likeness?:LikenessClaim;lessons?:LessonAnswers;guard?:GuardClaim;upscale?:UpscaleClaim;audio_only?:AudioOnlyClaim};
// One still of a set offered together. The lead is the one the session puts forward. The others stand beside the step.
export type CandidateOption={set:string;lead:boolean};
// ONE-TAP ASSEMBLY. The full cut's assembly as the session made it: the export's delivery settings and each clip, music and end card by
// step and exact version, with its place on the timeline. It is a proposal for his one Confirm, which records and binds it through the page's own actions,
// where every rule is checked again in full. assembly_bytes is the most it takes as stored.
export type ProposedAssembly={spec:DeliverySpec;items:{node_id:string;version_id:string;start_ms:number;trim_in_ms:number;duration_ms:number;transition_ms:number;gain_milli_db:number}[];provenance:string};
export const ASSEMBLY_LIMITS={items:160,assembly_bytes:12000} as const;
// claims and option are optional. A candidate without them validates and stores to the bytes it always did.
export type Candidate={via:'relay';produced_by:string;tier:Tier;inputs:{node_id:string;sha256:string}[];job:CandidateJob|null;unlocks:{label:string;quote:CandidateAmount}[];checks:CandidateCheck[];addresses_note_ids:string[];open_questions:string[];gate_seen:{line_revision:number;plan_version:number;checked_at:string}|null;claims?:CandidateClaims;option?:CandidateOption;assembly?:ProposedAssembly;voice_batch?:{batch_id:string;plan_sha256:string};producer_review?:ProducerReview};
// What the server keeps beside a version it placed for a session, keyed by version id. Only the server sets the fields added here.
// beside says the version was never made the current version of its step: a take the likeness gate held back, with held naming the person and the figures,
// or an option that is not the lead. no_guard_record marks a paid file with no record from the spend guard, on a commercial where paid work needs it.
export type StoredCandidate=Candidate&{bought_before_approval:boolean;withdrawn_at:string|null;beside?:Beside;held?:{person:string;mean_hundredths:number;min_hundredths:number};no_guard_record?:true};
// Where the bytes of a version the owner placed came from: a source file or another version this commercial already stores, with the SHA-256 they share.
export type PlacedFrom={source_id:string;sha256:string}|{version_id:string;sha256:string};
// What it keeps beside a version the owner put up himself, uploaded or placed from stored bytes. Every version has one record or the other, written when the
// version is registered, because the tier of a clip is read from here: a clip version with no record reads as unknown, never as a finished clip.
// An upload carries no tier. A clip he places from stored bytes may say whether it is the draft or the final.
export type OwnerUpload={via:'owner';tier:Tier;withdrawn_at:null;placed_from?:PlacedFrom;producer_review?:ProducerReview};
export const OWNER_UPLOAD:Readonly<OwnerUpload>=Object.freeze({via:'owner',tier:null,withdrawn_at:null});
export type CandidateRegistry=Record<string,StoredCandidate|OwnerUpload>;
export type CandidateLine=Line&{candidates?:CandidateRegistry};

type Obj=Record<string,unknown>;
const KEYS=['via','produced_by','tier','inputs','job','unlocks','checks','addresses_note_ids','open_questions','gate_seen'];
const SHA=/^[a-f0-9]{64}$/,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,UUID_V4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const OPTIONAL=['claims','option','voice_batch','producer_review','assembly'],CLAIMS=['card','likeness','lessons','guard','upscale','audio_only'];
const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const has=(o:Obj,key:string)=>Object.prototype.hasOwnProperty.call(o,key);
const UNSAFE='use plain words without URLs, local paths or access credentials';

// Strict shape, bounded text. Every text field passes the same rule as stored evidence descriptions, and the result is
// rebuilt field by field, so nothing the caller added can ride along.
// What a session describes is shown as plain words. Markup is refused where it is written, so the tool, the relay and the server agree.
export {MARKUP};
export {besideOf,heldBackRounds,optionSetAt,pendingOptionsAt} from './rules';
// Take 3 every line of a session's own words passes, in one place: so many characters on one line with no space at either end, nothing shaped like a
// web address, a path or a credential, and no markup. Null when the words pass, or what is wrong with them. The words a session quotes from the owner when
// it relays a reopen pass this same rule.
export function wordsFault(v:unknown,max:number,min=1):string|null{
 if(typeof v!=='string'||v.length<min||v.length>max||v!==v.trim()||/[\r\n\u2028\u2029]/.test(v))return `use ${min} to ${max} characters on one line, with no space at either end`;
 // A character that draws nothing, or that changes how the words around it are drawn, is named as that: the sentence above would send the writer looking for a length or a space.
 if(unprintable(v))return 'take out the character that draws nothing or changes how the words around it are drawn, such as the joiner inside a joined emoji or a direction mark';
 return unsafeText(v,max)?UNSAFE:MARKUP.test(v)?'use plain words with no markup':null;
}
export function validateCandidate(raw:unknown):{candidate:Candidate|null;errors:string[]}{
 const errors:string[]=[],bad=(path:string,why:string)=>{if(errors.length<40)errors.push(path+': '+why);};
 const shape=(v:unknown,path:string,keys:string[],optional:string[]=[]):Obj|null=>{
  if(!isObj(v)){bad(path,'use an object');return null;}
  const extra=Object.keys(v).filter(k=>!keys.includes(k)&&!optional.includes(k)),missing=keys.filter(k=>!has(v,k));
  if(extra.length)bad(path,extra.length===1?'one field is not part of a candidate':extra.length+' fields are not part of a candidate');if(missing.length)bad(path,'missing '+missing.join(', '));
  return extra.length||missing.length?null:v;
 };
 const words=(v:unknown,path:string,max:number):string=>{
  const fault=wordsFault(v,max);if(fault){bad(path,fault);return '';}return v as string;
 };
 const token=(v:unknown,path:string,pattern:RegExp,what:string):string=>{if(typeof v!=='string'||!pattern.test(v)){bad(path,'use '+what);return '';}if(unsafeText(v,v.length)){bad(path,UNSAFE);return '';}return v;};
 const list=(v:unknown,path:string,max:number):unknown[]=>{if(!Array.isArray(v)){bad(path,'use a list');return [];}if(v.length>max){bad(path,'list at most '+max);return [];}return v;};
 const whole=(v:unknown,path:string,max:number):number=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0||v>max){bad(path,'use a whole number from 0 to '+max);return 0;}return v;};
 const time=(v:unknown,path:string):string=>{if(typeof v!=='string'||!ISO.test(v)||!Number.isFinite(Date.parse(v))){bad(path,'use an ISO time with its zone');return '';}return v;};
 const amount=(v:unknown,path:string):CandidateAmount=>{const a=shape(v,path,['amount_minor','scale','unit']);return a?{amount_minor:whole(a.amount_minor,path+'.amount_minor',1e12),scale:whole(a.scale,path+'.scale',6),unit:token(a.unit,path+'.unit',/^[A-Z][A-Z0-9_]{1,19}$/,'a unit such as HF')}:{amount_minor:0,scale:0,unit:''};};
 const c=shape(raw,'candidate',KEYS,OPTIONAL);if(!c)return {candidate:null,errors};
 if(c.via!=='relay')bad('via','use relay');
 if(!(c.tier===null||c.tier==='draft'||c.tier==='final'))bad('tier','use draft, final or null');
 // The shape takes as many inputs as a draft cut names; a job at any other step is held to twelve where its step is known.
 const inputs=list(c.inputs,'inputs',DRAFT_CUT_INPUTS).map((item,i)=>{const input=shape(item,`inputs.${i}`,['node_id','sha256']);return input?{node_id:token(input.node_id,`inputs.${i}.node_id`,STEP_ID,'a step id'),sha256:token(input.sha256,`inputs.${i}.sha256`,SHA,'the SHA-256 of the exact file')}:{node_id:'',sha256:''};});
 if(new Set(inputs.map(i=>i.node_id)).size!==inputs.length)bad('inputs','name each step once');
 let job:CandidateJob|null=null;
 if(c.job!==null){const j=shape(c.job,'job',['provider','account_ref','job_id','model','submitted_at','charge','historic']);if(j){if(typeof j.historic!=='boolean')bad('job.historic','use true or false');job={provider:token(j.provider,'job.provider',/^[a-z0-9][a-z0-9._-]{1,59}$/,'a lowercase provider name'),account_ref:words(j.account_ref,'job.account_ref',160),job_id:token(j.job_id,'job.job_id',/^[A-Za-z0-9._:-]{1,160}$/,'the provider\'s job id'),model:words(j.model,'job.model',120),submitted_at:time(j.submitted_at,'job.submitted_at'),charge:amount(j.charge,'job.charge'),historic:j.historic===true};}}
 const unlocks=list(c.unlocks,'unlocks',CANDIDATE_LIMITS.unlocks).map((item,i)=>{const u=shape(item,`unlocks.${i}`,['label','quote']);return u?{label:words(u.label,`unlocks.${i}.label`,120),quote:amount(u.quote,`unlocks.${i}.quote`)}:{label:'',quote:{amount_minor:0,scale:0,unit:''}};});
 const checks=list(c.checks,'checks',CANDIDATE_LIMITS.checks).map((item,i):CandidateCheck=>{const k=shape(item,`checks.${i}`,['name','result','could_perceive','could_not_perceive','advisory']),path=`checks.${i}`;if(!k)return {name:'',result:'',could_perceive:'',could_not_perceive:'',advisory:true};if(k.advisory!==true)bad(path+'.advisory','a check is always advisory');return {name:words(k.name,path+'.name',80),result:words(k.result,path+'.result',200),could_perceive:words(k.could_perceive,path+'.could_perceive',300),could_not_perceive:words(k.could_not_perceive,path+'.could_not_perceive',300),advisory:true};});
 const addresses_note_ids=list(c.addresses_note_ids,'addresses_note_ids',CANDIDATE_LIMITS.addresses).map((id,i)=>token(id,`addresses_note_ids.${i}`,UUID,'a note id from the gate file'));
 if(new Set(addresses_note_ids).size!==addresses_note_ids.length)bad('addresses_note_ids','name each note once');
 const open_questions=list(c.open_questions,'open_questions',CANDIDATE_LIMITS.questions).map((q,i)=>words(q,`open_questions.${i}`,300));
 let gate_seen:Candidate['gate_seen']=null;
 if(c.gate_seen!==null){const g=shape(c.gate_seen,'gate_seen',['line_revision','plan_version','checked_at']);if(g)gate_seen={line_revision:whole(g.line_revision,'gate_seen.line_revision',Number.MAX_SAFE_INTEGER),plan_version:whole(g.plan_version,'gate_seen.plan_version',Number.MAX_SAFE_INTEGER),checked_at:time(g.checked_at,'gate_seen.checked_at')};}
 const produced_by=words(c.produced_by,'produced_by',60);
 // Claims and the option are optional and rebuilt field by field. A key that is absent stays absent, so a candidate without them is the candidate it always was.
 let claims:CandidateClaims|undefined,option:CandidateOption|undefined;
 if(has(c,'claims')){
  const k=shape(c.claims,'claims',[],CLAIMS);
  if(k){
   claims={};if(!Object.keys(k).length)bad('claims','name at least one claim, or leave claims out');
   if(has(k,'card')){const card=shape(k.card,'claims.card',['sha256']);if(card)claims.card={sha256:token(card.sha256,'claims.card.sha256',SHA,'the SHA-256 of the shot card')};}
   if(has(k,'likeness')){
    const block=isObj(k.likeness)&&has(k.likeness,'none')?shape(k.likeness,'claims.likeness',['none']):shape(k.likeness,'claims.likeness',['people']);
    if(block&&has(block,'none'))claims.likeness={none:words(block.none,'claims.likeness.none',CLAIM_LIMITS.none)};
    else if(block){
     const listed=list(block.people,'claims.likeness.people',CLAIM_LIMITS.people);if(Array.isArray(block.people)&&!block.people.length)bad('claims.likeness.people','name each real person in frame, or use none');
     const people=listed.map((item,i)=>{const at=`claims.likeness.people.${i}`,person=shape(item,at,['name','scores']),scores=person&&Array.isArray(person.scores)&&person.scores.length===3?person.scores.map((score,n)=>whole(score,`${at}.scores.${n}`,1000)):null;if(person&&!scores)bad(at+'.scores','give exactly three scores in whole hundredths, such as 850 for 8.5');return {name:person?words(person.name,at+'.name',CLAIM_LIMITS.name):'',scores:(scores||[0,0,0]) as [number,number,number]};});
     if(new Set(people.map(person=>person.name.toLowerCase())).size!==people.length)bad('claims.likeness.people','name each person once');
     claims.likeness={people};
    }
   }
   if(has(k,'lessons'))claims.lessons=readAnswers(k.lessons,'claims.lessons',bad,'card');
   if(has(k,'guard')){const g=shape(k.guard,'claims.guard',['pass_at','used_at','quote','prompt_matched']);if(g){if(!(g.prompt_matched===null||typeof g.prompt_matched==='boolean'))bad('claims.guard.prompt_matched','use true, false or null');claims.guard={pass_at:time(g.pass_at,'claims.guard.pass_at'),used_at:time(g.used_at,'claims.guard.used_at'),quote:amount(g.quote,'claims.guard.quote'),prompt_matched:g.prompt_matched as boolean|null};}}
   if(has(k,'upscale')){const u=shape(k.upscale,'claims.upscale',['from_draft_sha256','window','window_sha256','raw_sha256','final_sha256'],['face']);if(u){
    const w=shape(u.window,'claims.upscale.window',['start_ms','end_ms']),start=w?whole(w.start_ms,'claims.upscale.window.start_ms',14400000):0,end=w?whole(w.end_ms,'claims.upscale.window.end_ms',14400000):0;if(w&&end<=start)bad('claims.upscale.window','end_ms comes after start_ms');
    const sha=(key:string)=>token(u[key],'claims.upscale.'+key,SHA,'the SHA-256 of the exact file');
    let face:UpscaleClaim['face'];if(has(u,'face')){const f=shape(u.face,'claims.upscale.face',['mask_sha256','method','psnr_milli_db']);if(f){if(f.method!=='lanczos')bad('claims.upscale.face.method','use lanczos');face={mask_sha256:token(f.mask_sha256,'claims.upscale.face.mask_sha256',SHA,'the SHA-256 of the mask'),method:'lanczos',psnr_milli_db:whole(f.psnr_milli_db,'claims.upscale.face.psnr_milli_db',1000000)};}}
    claims.upscale={from_draft_sha256:sha('from_draft_sha256'),window:{start_ms:start,end_ms:end},window_sha256:sha('window_sha256'),raw_sha256:sha('raw_sha256'),final_sha256:sha('final_sha256'),...(face?{face}:{})};}}
   if(has(k,'audio_only')){const a=shape(k.audio_only,'claims.audio_only',['target','now_sha256','frames','picture_sha256']);if(a){const t=shape(a.target,'claims.audio_only.target',['version_id','sha256']);
    claims.audio_only={target:{version_id:t?token(t.version_id,'claims.audio_only.target.version_id',UUID,'the id of the end card version'):'',sha256:t?token(t.sha256,'claims.audio_only.target.sha256',SHA,'its SHA-256'):''},now_sha256:token(a.now_sha256,'claims.audio_only.now_sha256',SHA,'the SHA-256 of the offered file'),frames:whole(a.frames,'claims.audio_only.frames',1000000),picture_sha256:token(a.picture_sha256,'claims.audio_only.picture_sha256',SHA,'the hash over the frames')};
    if(claims.audio_only.frames<1)bad('claims.audio_only.frames','at least one frame');}}
   if(!errors.length&&new TextEncoder().encode(JSON.stringify(claims)).byteLength>CLAIM_LIMITS.claim_bytes)bad('claims','keep the claims under '+CLAIM_LIMITS.claim_bytes+' bytes');
  }
 }
 if(has(c,'option')){const o=shape(c.option,'option',['set','lead']);if(o){if(typeof o.lead!=='boolean')bad('option.lead','use true or false');option={set:token(o.set,'option.set',UUID_V4,'a lowercase version 4 UUID for the set'),lead:o.lead===true};}}
 let voice_batch:Candidate['voice_batch'];if(has(c,'voice_batch')){const b=shape(c.voice_batch,'voice_batch',['batch_id','plan_sha256']);if(b)voice_batch={batch_id:token(b.batch_id,'voice_batch.batch_id',/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/,'the batch ID'),plan_sha256:token(b.plan_sha256,'voice_batch.plan_sha256',SHA,'the authorized plan hash')};}
 let producer_review:ProducerReview|undefined;if(has(c,'producer_review')){const r=readProducerReview(c.producer_review);if(r.review)producer_review=r.review;else r.errors.forEach(e=>bad('producer_review',e));}
 let assembly:ProposedAssembly|undefined;
 if(has(c,'assembly')){const a=shape(c.assembly,'assembly',['spec','items','provenance']);if(a){
  const int=(v:unknown,path:string,min:number,max:number):number=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max){bad(path,'use a whole number from '+min+' to '+max);return min;}return v;};
  const one=<T,>(v:unknown,path:string,allowed:readonly T[]):T=>{if(!allowed.includes(v as T)){bad(path,'use one of '+allowed.join(', '));return allowed[0];}return v as T;};
  const s=shape(a.spec,'assembly.spec',['label','width','height','fps','container','video_codec','audio_codec','sample_rate_hz','channels','loudness_milli_lufs','peak_milli_dbfs','duration_ms']);
  const spec:DeliverySpec|null=s?{label:words(s.label,'assembly.spec.label',120),width:int(s.width,'assembly.spec.width',16,7680),height:int(s.height,'assembly.spec.height',16,7680),fps:one(s.fps,'assembly.spec.fps',[24,25,30,60] as const),container:one(s.container,'assembly.spec.container',['video/mp4','video/webm'] as const),video_codec:one(s.video_codec,'assembly.spec.video_codec',['h264','vp9'] as const),audio_codec:one(s.audio_codec,'assembly.spec.audio_codec',['aac','opus'] as const),sample_rate_hz:one(s.sample_rate_hz,'assembly.spec.sample_rate_hz',[44100,48000] as const),channels:one(s.channels,'assembly.spec.channels',[1,2] as const),loudness_milli_lufs:int(s.loudness_milli_lufs,'assembly.spec.loudness_milli_lufs',-70000,0),peak_milli_dbfs:int(s.peak_milli_dbfs,'assembly.spec.peak_milli_dbfs',-12000,0),duration_ms:int(s.duration_ms,'assembly.spec.duration_ms',1,14400000)}:null;
  if(!Array.isArray(a.items)||a.items.length<1||a.items.length>ASSEMBLY_LIMITS.items)bad('assembly.items','list 1 to '+ASSEMBLY_LIMITS.items+' items');
  const items=(Array.isArray(a.items)?a.items.slice(0,ASSEMBLY_LIMITS.items):[]).map((raw,i)=>{const at='assembly.items.'+i,t=shape(raw,at,['node_id','version_id','start_ms','trim_in_ms','duration_ms','transition_ms','gain_milli_db']);
   return t?{node_id:token(t.node_id,at+'.node_id',STEP_ID,'a step id'),version_id:token(t.version_id,at+'.version_id',UUID,'the exact version id'),start_ms:int(t.start_ms,at+'.start_ms',0,14400000),trim_in_ms:int(t.trim_in_ms,at+'.trim_in_ms',0,14400000),duration_ms:int(t.duration_ms,at+'.duration_ms',1,14400000),transition_ms:int(t.transition_ms,at+'.transition_ms',0,14400000),gain_milli_db:int(t.gain_milli_db,at+'.gain_milli_db',-96000,12000)}:null;});
  const provenance=words(a.provenance,'assembly.provenance',600);
  if(spec&&!items.includes(null))assembly={spec,items:items as ProposedAssembly['items'],provenance};
  if(!errors.length&&assembly&&new TextEncoder().encode(JSON.stringify(assembly)).byteLength>ASSEMBLY_LIMITS.assembly_bytes)bad('assembly','keep the assembly under '+ASSEMBLY_LIMITS.assembly_bytes+' bytes');
 }}
 const candidate:Candidate={via:'relay',produced_by,tier:c.tier as Tier,inputs,job,unlocks,checks,addresses_note_ids,open_questions,gate_seen,...(claims?{claims}:{}),...(option?{option}:{}),...(voice_batch?{voice_batch}:{}),...(producer_review?{producer_review}:{}),...(assembly?{assembly}:{})};
 if(!errors.length&&new TextEncoder().encode(JSON.stringify(candidate)).byteLength>CANDIDATE_LIMITS.bytes)bad('candidate','keep the whole description, with its claims, under '+CANDIDATE_LIMITS.bytes+' bytes');
 return errors.length?{candidate:null,errors}:{candidate,errors};
}

// The likeness gate on one file. A person passes when the three scores add up to at least three times the owner's figure, so 7.7, 7.7 and 7.7 is 2310 against 2400.
// worst is the person with the lowest sum, whose mean is cut down to a whole hundredth and never rounded up. A file with nobody real in it passes with no worst,
// and a file with no likeness block does not pass.
export function likenessVerdict(claim:LikenessClaim|null|undefined,min_hundredths:number):{ok:boolean;worst:{name:string;mean_hundredths:number}|null}{
 const block:unknown=claim;if(!isObj(block)||!Number.isFinite(min_hundredths))return {ok:false,worst:null};
 if(typeof block.none==='string')return {ok:block.none.length>0&&!has(block,'people'),worst:null};
 const people=Array.isArray(block.people)?block.people:[];if(!people.length)return {ok:false,worst:null};
 let ok=true,worst:{name:string;sum:number}|null=null;
 for(const raw of people){
  const person=isObj(raw)?raw:{},scores=Array.isArray(person.scores)?person.scores:[],name=typeof person.name==='string'?person.name:'';
  if(!name||scores.length!==3||scores.some(score=>typeof score!=='number'||!Number.isInteger(score)||score<0||score>1000))return {ok:false,worst:null};
  const sum=(scores as number[]).reduce((a,b)=>a+b,0);if(sum<3*min_hundredths)ok=false;if(!worst||sum<worst.sum)worst={name,sum};
 }
 return {ok,worst:worst?{name:worst.name,mean_hundredths:Math.floor(worst.sum/3)}:null};
}
// The reasons the server refuses to place a candidate at a step, in plain words; an empty list means it may be placed.
// `statuses` is the result of statusFor for every step, worked out by the caller from verified storage. `offered` is what
// the server itself knows of this offer: the SHA-256 of the exact file, and the time this commercial entered review (its
// rollout row's updated_at while the stage is review; null when that is not on record). Placing a candidate creates a
// version for the owner to judge. It never judges one.
export type Offered={sha256:string;review_since:string|null};
type Statuses=Record<string,{state:string;reasons?:string[]}>;
// What a session's candidate and the owner's own placement both stand on: how each step reads, and the reasons this step is locked.
function footing(line:CandidateLine,nodeId:string,statuses:Statuses){
 const all=nodes(line),node=all.find(n=>n.id===nodeId);if(!node)return null;
 const state=(id:string)=>has(statuses,id)&&typeof statuses[id]?.state==='string'?statuses[id].state:'unknown',title=(id:string)=>all.find(n=>n.id===id)?.title||id;
 const versionAt=(id:string):Version|undefined=>has(line.current,id)?line.versions.find(v=>v.id===line.current[id]&&v.node_id===id):undefined;
 const standing=(id:string)=>{const n=all.find(x=>x.id===id),v=versionAt(id);return n&&v?standingOf(line,n,v.id):null;};
 const locked:string[]=[],mine=state(nodeId),settled=(id:string)=>state(id)==='approved'||state(id)==='skipped';
 // A locked step: a prerequisite that is neither approved nor marked, or a clip that is approved as a draft only. The tier of a clip
 // is read from the record beside its version, so a clip with no record is relied on for nothing.
 for(const dep of node.depends_on){
  const clipNode=all.find(n=>n.id===dep&&n.role==='clip'),clip=!!clipNode,at=clip?standing(dep):null;
  // At the draft cut a clip counts by the 480p draft he approved, whatever 1080p final waits above it or stands approved since.
  if(node.role==='draft_cut'&&clipNode){const draft=cutDraftOf(line as Line,clipNode);if(!settled(dep)&&!(draft&&draft.id!==versionAt(dep)?.id))locked.push('Approve the 480p draft of '+title(dep)+' first');continue;}
  if(!settled(dep))locked.push('Approve '+title(dep)+' first');
  else if(state(dep)==='approved'&&clip&&!at?.tagged)locked.push('The tier of '+title(dep)+' is not on record, so it cannot be relied on');
  else if(state(dep)==='approved'&&clip&&at?.tier==='draft')locked.push(title(dep)+' is approved as a 480p draft only, and its 1080p final has to be approved first');
 }
 // A still on a commercial moved to Frames waits on its shot's 3D frame: no still is placed there, by a session or by him, until he approves that frame.
 for(const id of node.opened_by||[])if(!settled(id))locked.push('Approve '+title(id)+' first');
 // The full cut also waits on every early step, each approved here or marked by the owner, whether or not it is a direct prerequisite.
 if(node.role==='final')for(const n of all)if(EARLY_STEPS.includes(n.id)&&!node.depends_on.includes(n.id)&&!settled(n.id))locked.push('Approve '+title(n.id)+' here or mark it as not reviewed here first');
 // The application's own reading of the step is never overruled: a step it reads as locked takes no version, whatever its prerequisites show.
 if(mine==='locked'&&!locked.length){const why=statuses[nodeId].reasons,said=Array.isArray(why)?why.filter(reason=>typeof reason==='string'&&reason.length>0):[];locked.push('This step is locked'+(said.length?': '+said.join('; '):''));}
 return {all,node,state,title,versionAt,mine,now:standing(nodeId),locked};
}
const UNREAD='The state of this step could not be read, so nothing is placed',NO_STEP='This commercial has no step with that id';
export function candidateRefusals(line:CandidateLine,nodeId:string,candidate:Candidate,statuses:Statuses,offered:Offered):string[]{
 const f=footing(line,nodeId,statuses);if(!f)return [NO_STEP];
 const {all,node,state,title,versionAt,mine,now}=f;
 // The owner's hold is the whole answer: nothing a session offers is placed at a held step, whatever else is true of it.
 const hold=holdOn(line,nodeId);if(hold)return [HELD+hold.reason];
 // A step whose own state is missing or unknown is never treated as open.
 if(!STATES.includes(mine))return [UNREAD];
 // Standing rules that cannot be read are never read as no rules.
 const read=readRules(line),rules=read.rules;if(read.unread)return ['The standing rules of this commercial could not be read, so nothing is placed'];
 const out=[...f.locked],batch=candidate.voice_batch;
 if(nodeId==='voice'&&!batch&&line.voice_batches?.some(b=>b.authorization&&b.plan.base_voice_version===(line.current.voice||null)&&!b.combined?.version_id))out.push('This Voice batch must be completely receipted and offered as its bound combined file');
 const batchProblem=batch?(nodeId!=='voice'?'Only Voice accepts a completed Voice batch':candidate.job!==null?'Each batch job has its own ledger receipt; do not attach a synthetic combined provider job':voiceOfferProblem(line,batch.batch_id,batch.plan_sha256,offered.sha256||'')):null;
 if(batchProblem)out.push(batchProblem);
 const batchRevision=!!batch&&!batchProblem;
 // One still of a set of options. An option that is not the lead replaces nothing: it is kept beside the step. So one that arrives late, once the lead of its
 // set is the version at the step, is still taken, whether that lead waits on him or he has decided it.
 const option=candidate.option,at=versionAt(nodeId),beside=at&&line.candidates&&has(line.candidates,at.id)?line.candidates[at.id]:null;
 if(option&&node.role!=='reference')out.push('Only a still is offered as one of a set of options');
 else if(option&&!rules?.stills)out.push('This commercial takes one still at a time. The owner turns on stills at once before a set of options is offered');
 const late=!!option&&!option.lead&&node.role==='reference'&&!!rules?.stills&&beside?.via==='relay'&&beside.option?.set===option.set;
 if(node.role==='clip'&&now&&!now.tagged)out.push('The tier of the version now at this step is not on record, so nothing is placed over it');
 if(candidate.tier&&node.role!=='clip')out.push('Only a clip can be offered as a draft or a final');
 // No 480p draft is placed any more (2026-10-27): a clip arrives as its 1080p final. A draft already on record reads as it did.
 if(candidate.tier==='draft'&&node.role==='clip')out.push(NO_DRAFT);
 if(!candidate.tier&&node.role==='clip'&&!candidate.job?.historic)out.push('Tag a new clip as the 1080p final');
 // "Made before the loop" is the session's own word, so it is held to the server's record of when this commercial entered review.
 const since=typeof offered?.review_since==='string'?Date.parse(offered.review_since):NaN;
 if(candidate.job?.historic&&!(Date.parse(candidate.job.submitted_at)<=since))out.push('Only a job submitted before this commercial entered review is offered as made before the loop');
 // A version placed at a marked step would sit unseen: the step reads as not reviewed here whatever arrives. The mark itself is the test, so this holds
 // for a marked step he sent back too: a session's file there would return it to "not reviewed here" and lift his request with no decision from him.
 if(mine==='skipped'||activeSkip(line,nodeId))out.push('This step is marked as not reviewed here. The owner withdraws the mark before a version is offered for it');
 if(awaitsDecision(mine,now)&&!late&&!batchRevision)out.push('This step already holds a version waiting for the owner\'s decision. Withdraw it before offering another');
 // An approved version is never replaced. The single exception is the 1080p final of a clip over its approved 480p draft, named by that draft's hash.
 const self=candidate.inputs.find(i=>i.node_id===nodeId),draft=approvedDraftOf(line,node,mine);
 if(candidate.tier==='final'&&node.role==='clip'){
  // 1080p first (2026-10-20): with no 480p draft on record the final is the clip's first take, names no draft of its own, and his draft cut rule, which is
  // about the 480p drafts, does not bind it. A clip that has a draft stays on the draft route.
  // On the draft route: the clip's version now is a 480p draft, or a 1080p final stands over the draft he approved. Read exactly as the gate reads it, so the
  // gate never opens a paid job this check would then refuse.
  const drafted=now?.tier==='draft'||!!draft;
  if(mine==='approved'&&now?.tier!=='draft')out.push('This step is approved. A new version would replace an approved one');
  else if(!drafted){if(self)out.push(FIRST_TAKE_OWN);}
  else if(!draft)out.push('A 1080p final needs the 480p draft of this clip approved first');
  else if(self?.sha256!==draft)out.push('Name the approved draft this final was made from, by its exact hash');
  // His draft cut rule binds a final whose job was submitted after he turned it on. One bought before, or made before the loop, is placed as it always was.
  if(drafted&&rules?.draft_cut&&boundBy(rules.draft_cut.set_at,candidate.job)&&state('draft_cut')!=='approved')out.push(CUT_FIRST);
 }else{
  if(mine==='approved'&&!late&&!batchRevision)out.push('This step is approved. A new version would replace an approved one');
  if(self)out.push('A step is named as its own input only when a final names its approved draft');
 }
 // The shot card: a still at a shot the card rule covers, bought after he turned the rule on, is placed only when the shot's card reads approved now or read
 // approved when the job was submitted. So a card he has since sent back never strands a still that was bought under his approval.
 if(node.role==='reference'&&node.shot_id&&rules?.cards&&cardCovers(line,node.shot_id)&&boundBy(rules.cards.set_at,candidate.job)){
  const entry=line.cards===undefined?null:isObj(line.cards)?readCardEntry(has(line.cards,node.shot_id)?line.cards[node.shot_id]:undefined):'unread';
  if(entry==='unread')out.push('The shot card on record for this shot could not be read, so no still is placed');
  else if(!entry||!entry.versions.length)out.push('This shot needs a shot card the owner has approved before a still is placed. Send the card first');
  else if(cardState(entry).state!=='approved'&&!cardApprovedAt(entry,candidate.job?candidate.job.submitted_at:null))out.push('The shot card of this shot is not approved, and was not when the job for this still was submitted. The owner approves the card before a still is bought');
 }
 if(node.role!=='draft_cut'&&candidate.inputs.length>JOB_INPUTS)out.push('A job names at most '+JOB_INPUTS+' input files');
 // The draft cut is put together locally from files already made: it carries no provider job and adds nothing to the meter. Its inputs are its edit list:
 // every clip by the 480p draft he approved, and the voice, music and end card as approved, each named once.
 if(node.role==='draft_cut'){
  if(candidate.job&&!candidate.job.historic)out.push('The draft cut is put together locally and carries no provider job');
  for(const dep of node.depends_on){
   const clip=all.find(n=>n.id===dep&&n.role==='clip'),named=candidate.inputs.find(i=>i.node_id===dep);
   if(state(dep)==='skipped'){if(named)out.push(title(dep)+' is marked as not reviewed here, so it cannot be named as an input');continue;}
   if(!named){out.push('Name every file the draft cut is made from. '+title(dep)+' is missing');continue;}
   const want=clip?cutDraftOf(line as Line,clip)?.hash:versionAt(dep)?.hash;
   if(!want||named.sha256!==want)out.push('The input named for '+title(dep)+(clip?' differs from the 480p draft the owner approved':' differs from the version the owner approved'));
  }
 }
 for(const input of candidate.inputs){
  if(input.node_id===nodeId)continue;
  if(node.role==='draft_cut'&&node.depends_on.includes(input.node_id))continue;
  if(!node.depends_on.includes(input.node_id)){out.push(title(input.node_id)+' is not a prerequisite of this step, so it cannot be named as an input');continue;}
  if(state(input.node_id)==='skipped'){out.push(title(input.node_id)+' is marked as not reviewed here, so it cannot be named as an input');continue;}
  if(state(input.node_id)==='approved'&&versionAt(input.node_id)?.hash!==input.sha256)out.push('The input named for '+title(input.node_id)+' differs from the version the owner approved');
 }
 const reference=node.role==='clip'?node.depends_on.find(id=>all.find(n=>n.id===id)?.role==='reference'):undefined;
 if(reference&&!candidate.inputs.some(i=>i.node_id===reference))out.push('Name the approved reference this clip was made from');
 // A draft and a final are different files, and no input is its own output: the bytes offered are never the bytes they were made from.
 const file=typeof offered?.sha256==='string'&&SHA.test(offered.sha256)?offered.sha256:null;
 if(!file)out.push('Name the SHA-256 of the exact file offered');
 else if(candidate.inputs.some(i=>i.sha256===file)||draft===file)out.push('The file offered is the same file as one of its inputs');
 return out;
}
// The likeness gate applies to a still or a clip, on a commercial where he turned it on, when the rule binds the file.
const likenessOn=(line:CandidateLine,nodeId:string,candidate:Pick<Candidate,'job'>)=>{const rule=rulesOf(line)?.likeness,node=nodes(line).find(n=>n.id===nodeId);return rule&&node&&(node.role==='reference'||node.role==='clip')&&boundBy(rule.set_at,candidate.job)?{rule,node}:null;};
// The reasons a file is refused over its likeness block, in plain words; an empty list means the gate can judge it. A file the rule binds says who is in frame:
// three scores for each real person, or that nobody real is in it. The file is then offered again with the scores, under the same job. Since 2026-11-04 the
// shot card step is off the line, so the people a card named ask for nothing: what the file's own block says is all that is read.
export function likenessRefusals(line:CandidateLine,nodeId:string,candidate:Pick<Candidate,'job'|'claims'>):string[]{
 const on=likenessOn(line,nodeId,candidate);if(!on)return [];const block=candidate.claims?.likeness;
 if(!block)return ['Report the likeness panel for this file: three scores for each real person in frame, or that nobody real is in it. Offer the same file again with the scores'];
 return [];
}
// Where a file that passed every refusal goes: onto its step as the current version, or beside it. A take under his likeness figure for anyone is held back, with
// the person and the figures it was held on. An option that is not the lead stands beside the step as an alternate. Null leaves the file to be the current version.
export function besideFor(line:CandidateLine,nodeId:string,candidate:Pick<Candidate,'job'|'claims'|'option'>):{beside:Beside|null;held:{person:string;mean_hundredths:number;min_hundredths:number}|null}{
 const on=likenessOn(line,nodeId,candidate),verdict=on?likenessVerdict(candidate.claims?.likeness,on.rule.min_hundredths):null;
 if(on&&verdict&&!verdict.ok&&verdict.worst)return {beside:'held_back',held:{person:verdict.worst.name,mean_hundredths:verdict.worst.mean_hundredths,min_hundredths:on.rule.min_hundredths}};
 return {beside:candidate.option&&!candidate.option.lead&&!!rulesOf(line)?.stills&&nodes(line).find(n=>n.id===nodeId)?.role==='reference'?'alternate':null,held:null};
}
// A paid file with no record from the spend guard, on a commercial where paid work needs the guard and the rule binds the file. The Site stamps the record
// beside the version with no_guard_record once, when the file is placed. A charge that cannot be read counts as paid: what is not known is never a zero. A file with
// no job reports nothing bought, and work made before the loop is never bound.
export function guardRecordMissing(line:CandidateLine,candidate:Pick<Candidate,'job'|'claims'>):boolean{
 const rule=rulesOf(line)?.guard,job=candidate.job;if(!rule||!job||job.historic||!boundBy(rule.set_at,job)||candidate.claims?.guard)return false;
 const charge=microOf(job.charge);return charge===null||charge>BigInt(0);
}
// Stamped once, when the file is placed, and never worked out again: the session reported its job as submitted before the owner had approved
// everything this step rests on. The time a step opened is the newest approval or mark above it: every approved step on the way up, and a mark
// wherever one is met. A mark stands on its own, so nothing above it is asked for. A 1080p final also rests on the approval of its draft.
// A direct prerequisite whose time cannot be read counts as early; further up, a time that cannot be read is passed over.
// It reads the approval times that stand today, so an approval given again after an honest job stamps that job too: the stamp errs toward flagging.
// Work made before the loop is counted under its own heading and carries no stamp.
export function boughtBeforeApproval(snapshot:{line:Line;steps:{id:string;state:string}[]},node:Node,candidate:Pick<Candidate,'job'|'tier'>,now:string):boolean{
 const job=candidate.job;if(!job||job.historic)return false;
 const line=snapshot.line,gate=gateFor(snapshot,now),by=new Map(gate.steps.map(s=>[s.id,s])),times:(string|null)[]=[],seen=new Set<string>();
 const climb=(ids:string[],direct:boolean)=>{for(const id of ids){
  if(seen.has(id))continue;seen.add(id);const step=by.get(id);
  if(step?.state==='approved'){if(step.approved_at||direct)times.push(step.approved_at);climb(step.depends_on,false);}
  else if(step?.state==='skipped'){const since=gate.marks.find(m=>m.step===id)?.since||null;if(since||direct)times.push(since);}
  else if(direct)times.push(null);
 }};
 climb(node.depends_on,true);
 // A still at a shot the card rule covers also rests on the approval of its shot card, when the rule binds the job. A card that read approved when the job
 // was submitted was approved in time and adds nothing, whatever he has said of it since: sent back, taken back, approved again or replaced by a revised card.
 // The record keeps every card decision with its time, so this one is answered as it was at that moment and never flags a job that was bought under his approval.
 const cards=rulesOf(line)?.cards;
 if(node.role==='reference'&&node.shot_id&&cards&&cardCovers(line,node.shot_id)&&boundBy(cards.set_at,job)){
  const read=isObj(line.cards)&&has(line.cards,node.shot_id)?readCardEntry(line.cards[node.shot_id]):null,entry=read&&read!=='unread'?read:null;
  if(!(entry&&cardApprovedAt(entry,job.submitted_at))){const card=entry?cardState(entry):null;times.push(card?.state==='approved'?card.approved_at:null);}
 }
 // A final over an approved draft also rests on that draft's approval. Since release R (2026-10-27) a clip has no draft step, so a final with no draft on
 // record rests on the approvals climbed above and on nothing else: an absent draft is no unknown time.
 if(candidate.tier==='final'){const draft=approvedDraftVersionOf(line,node,snapshot.steps.find(s=>s.id===node.id)?.state||'');if(draft)times.push(standingOf(line,node,draft.version_id)?.approved_at??null);}
 const opened=times.map(time=>time?Date.parse(time):NaN);
 return opened.some(time=>!Number.isFinite(time))||Date.parse(job.submitted_at)<Math.max(...opened);
}
// When a version began to wait on the owner: when it was placed, or when he last took his approval of it back if that came later.
export function waitingSince(line:Line,version:Version):string{
 const taken=line.decisions.flatMap(d=>d.version_id===version.id&&d.hash===version.hash&&d.decision==='withdrawn'&&!setAside(d)&&Number.isFinite(Date.parse(d.created_at))?[d.created_at]:[]).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1);
 return taken&&Date.parse(taken)>Date.parse(version.created_at)?taken:version.created_at;
}
// What a session reported about one file it placed, in words for a list: the charge of its job and, when it names exactly one job that approving would
// open, that job's quote. Each is the figure on record with its own unit. Nothing is added up or converted, and a figure that cannot be read is left out.
export function reportedFigures(record:unknown):{cost?:string;opens?:string}{
 if(!isObj(record)||record.via!=='relay')return {};
 const words=(raw:unknown)=>isObj(raw)&&typeof raw.unit==='string'&&/^[A-Z][A-Z0-9_]{1,19}$/.test(raw.unit)&&microOf(raw)!==null?shownAmount(raw)+' '+raw.unit:null;
 const cost=isObj(record.job)?words(record.job.charge):null,unlocks=Array.isArray(record.unlocks)?record.unlocks:[],opens=unlocks.length===1&&isObj(unlocks[0])?words(unlocks[0].quote):null;
 return {...(cost?{cost}:{}),...(opens?{opens}:{})};
}
// The reasons the server refuses to put bytes this commercial already stores at a step for the owner; an empty list means they may be placed.
// He may place over his own upload and over a version he has already decided, as with a file he uploads. A locked step takes nothing, and a
// file a session placed that still waits on him is decided or withdrawn before another replaces it. Placing a file never judges one.
export function placementRefusals(line:CandidateLine,nodeId:string,statuses:Statuses):string[]{
 const f=footing(line,nodeId,statuses);if(!f)return [NO_STEP];
 if(!STATES.includes(f.mine))return [UNREAD];
 const out=[...f.locked],at=f.versionAt(nodeId),record=at&&line.candidates&&has(line.candidates,at.id)?line.candidates[at.id]:null;
 // A version he has approved does not wait on him, also while its stored bytes read as missing: he places over it as he uploads over it.
 if(awaitsDecision(f.mine,f.now)&&!f.now?.approved&&record?.via!=='owner')out.push('A file the session placed at this step is still waiting for your decision. Decide on it, or have it withdrawn, before placing another');
 return out;
}

// UPSCALED FINALS AND NARRATION-ONLY END CARDS. An upscale job is known by its model's name. Its final is
// taken only where his waiver covers the shot, with its claim, the draft it names, the window and the final's own length agreeing, and at a face shot only with
// the face within 40 dB of a plain scale of his approved frames. Every other clip final is a native 1080p take, as the line has asked since 2026-10-16.
export const UPSCALE_MODEL=/upscal|topaz/i,FACE_FLOOR_MILLI_DB=40000,ONE_FRAME_MS=50;
export const isUpscaleJob=(job:{model?:unknown}|null|undefined):boolean=>!!job&&typeof job.model==='string'&&UPSCALE_MODEL.test(job.model);
export function mediaClaimRefusals(line:CandidateLine,nodeId:string,candidate:Pick<Candidate,'job'|'tier'|'inputs'|'claims'>,offered:{sha256:string;duration_ms?:number|null}):string[]{
 const node=nodes(line as Line).find(n=>n.id===nodeId);if(!node)return [];
 const up=candidate.claims?.upscale,ao=candidate.claims?.audio_only,out:string[]=[],upscaled=node.role==='clip'&&candidate.tier==='final'&&isUpscaleJob(candidate.job),title=node.title;
 if(upscaled){
  const rule=rulesOf(line)?.upscale_finals;
  if(!rule||!node.shot_id||!rule.shots.includes(node.shot_id))out.push('This final was made by an upscale job ('+candidate.job!.model+'), and the owner has not waived the native-take rule for '+title+'. Make a native 1080p take, or ask him to turn on Upscaled finals for this shot');
  else if(!up)out.push('An upscaled final carries its upscale claim. Measure it with scripts/production-line/measure.mjs upscale and offer it with --upscale');
  else{
   if(candidate.inputs.find(i=>i.node_id===nodeId)?.sha256!==up.from_draft_sha256)out.push('The upscale claim names another draft than the one this final names as its input');
   if(up.final_sha256!==offered.sha256)out.push('The upscale claim was measured on another file than the one offered');
   const draft=(line as Line).versions.find(v=>v.node_id===nodeId&&v.hash===up.from_draft_sha256);
   if(draft?.duration_ms&&up.window.end_ms>draft.duration_ms+ONE_FRAME_MS)out.push('The upscaled window runs past the end of the draft ('+up.window.end_ms+' ms of '+draft.duration_ms+')');
   const span=up.window.end_ms-up.window.start_ms;if(typeof offered.duration_ms==='number'&&Math.abs(offered.duration_ms-span)>ONE_FRAME_MS)out.push('The final runs '+offered.duration_ms+' ms and its window '+span+' ms. They are the same length to within a frame');
   if(rule.face_shots.includes(node.shot_id)){if(!up.face)out.push(title+' is a face shot under his waiver, so the claim carries the face block: the mask and how close the face is to a plain scale');else if(up.face.psnr_milli_db<FACE_FLOOR_MILLI_DB)out.push('The face on '+title+' is '+(up.face.psnr_milli_db/1000).toFixed(1)+' dB from a plain scale of the approved frames, under the 40 dB floor');}
  }
 }else if(up)out.push('An upscale claim goes only with a clip\'s 1080p final made by an upscale job');
 if(ao){
  if(node.role!=='endcard')out.push('A narration-only claim is made at the end card only');
  else{const cur=(line as Line).versions.find(v=>v.id===(line as Line).current[nodeId]&&v.node_id===nodeId);
   if(!cur||cur.id!==ao.target.version_id||cur.hash!==ao.target.sha256)out.push('The narration-only claim names the end card\'s current version and its exact bytes, and this one names another');
   if(ao.now_sha256!==offered.sha256)out.push('The narration-only claim was measured on another file than the one offered');}
 }
 return out;
}
// A paid end card whose only change is the narration is exempt from the still self-check, which binds a 3D guide and a scene a new read does not have.
export const narrationOnly=(line:CandidateLine,nodeId:string,candidate:Pick<Candidate,'job'|'tier'|'inputs'|'claims'>,sha256:string):boolean=>!!candidate.claims?.audio_only&&mediaClaimRefusals(line,nodeId,candidate,{sha256}).length===0&&nodes(line as Line).find(n=>n.id===nodeId)?.role==='endcard';
