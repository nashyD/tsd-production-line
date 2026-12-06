import {requestOrigin} from '../../../lib/request-origin';
import {after} from 'next/server';
import {notifyOwnerReview} from '../../../server/production-line/push-store';
import {voiceBatchActions,prepareVoiceBatch,type VoiceFence} from '../../../server/production-line/voice-batch-store';
import {prepareFinalCut,checkFinalReview,privateReleasePackage} from '../../../server/production-line/final-cut';
import {ACTS,ACT_LIMITS,readEnvelope,innerOf,actSummary,type ActRequest} from '../../../lib/production-line/acts';
import {recordAct,actsOf,actByRequest,markUndone,underHourLimit,type ActRow} from '../../../server/production-line/acts-store';
import {stagedForWord,importOnWord,sourceOnWord,IMPORT_OPEN_MS} from '../../../server/production-line/import-word';
import {finalBinding} from '../../../lib/production-line/final-cut';
import {prepareEvidence,readEvidenceFile,uploadEvidenceFile,evidenceActions} from '../../../server/production-line/evidence-store';
import {database, media} from '../../../lib/db';
import {AppError, text} from '../../../server/store';
import {readLine, savedLine, audit, commit, duplicate, requestHash, receipt, check, snapshotTag, storedVersionMatches, storageFor, type ReviewMode} from '../../../server/production-line/store';
import {requireRollout, requireAction, requireEventId, rolloutFor, rolloutFence, rolloutHistory, setRollout} from '../../../server/production-line/rollout-store';
import {rolloutEventPrefix,deliveredOf,registeredOnSite,DELIVERED_SAYS} from '../../../lib/production-line/rollout';
import {RuleError, nodeFor, versionFor, inputsFor, validateMedia, validateNote, checkApproval, LINE_LIMITS, type Line, type Version, type Note, type Decision} from '../../../lib/production-line/model';
import {prepareSimulation} from '../../../server/production-line/simulation';
import {prepareSkip,skipActions} from '../../../server/production-line/skips';
import {prepareCandidate,prepareWithdrawCandidate,candidateActions,withdrawnAt} from '../../../server/production-line/candidate-store';
import {recordAccountReading,accountActions,accountReceipt} from '../../../server/production-line/account-store';
import {preparePlaceExisting,placeActions} from '../../../server/production-line/place-existing';
import {prepareHold,holdActions,prepareAllocation,allocationActions} from '../../../server/production-line/holds';
import {overview} from '../../../server/production-line/overview';
import {relaySeen,relayCarried,relayBeat} from '../../../server/production-line/relay-beat';
import {recordDelivery,deliveryActions,deliveryFor,deliveryReceipt} from '../../../server/production-line/delivery-store';
import {marksFor,closeNotes,prepareWithdrawApproval,pageAction,realAction,pickOption,refuseNoteBeside} from '../../../server/production-line/review-loop';
import {prepareRules,ruleActions,besideOf,CodedError} from '../../../server/production-line/rules-store';
import {prepareCard,cardActions,readCard} from '../../../server/production-line/card-store';
import {recordLesson,lessonActions,lessonsFor,lessonReceipt} from '../../../server/production-line/lesson-store';
import {recordAsk,askActions,asksFor,askReceipt} from '../../../server/production-line/ask-store';
import {guardSeen,guardBeat,isGuardWord} from '../../../server/production-line/guard-beat';
import {prepareReopen,prepareUndoReopen,reopenActions} from '../../../server/production-line/reopen';
import {preparePlanChange,prepareUndoPlanChange,prepareTapPlanChange,planActions} from '../../../server/production-line/plan-change';
import {ensureRegisteredSetup,ensureRegisteredSetups} from '../../../server/production-line/registered-setup';
import {prepareMoveToFrames,framesActions} from '../../../server/production-line/frames';
import {prepareKeepApprovals,keepActions} from '../../../server/production-line/keep-approvals';
import {prepareAcceptUpscales,upscaleActions} from '../../../server/production-line/upscale-finals';
import {prepareSupersede,prepareRestore,relayedRecordActions} from '../../../server/production-line/relayed-records';
import {nextPlanVersion,type PlanChange} from '../../../lib/production-line/plan-change';
import {databaseBlocked,DATABASE_BLOCKED,DATABASE_BLOCKED_CODE} from '../../../lib/production-line/database-words';
import {gateFor} from '../../../lib/production-line/gate';
import {sourcesFor} from '../../../lib/production-line/sources';
import {OWNER_UPLOAD} from '../../../lib/production-line/candidates';
import {revisionConflict,REVISION_CONFLICT} from '../../../lib/production-line/pending-save';
import {linkMay,linkSourceRefusal,linkSourceBytesRefusal} from '../../../lib/production-line/link-access';
import {mediaStore} from '../../../lib/db';
import {isPerson,leadMay,VIEW_ONLY,OWNER_ONLY} from '../../../lib/production-line/people';
import {roleOn,leadView,setLead,leadOf} from '../../../server/production-line/leads';
import {loadRegistered,registrationActions,recordRegistration,decideRegistration,closeRegistration,registrationOn,registrationReceipt,registrationsVia} from '../../../server/production-line/registration-store';
import {BUILD_HEADER,OWN_BUILD,BEATS_HEADER,SERVER_TIME_HEADER} from '../../production-line/release-watch';
export const dynamic='force-dynamic';
function identity(req:Request) {const id=req.headers.get('x-tsdpl-user-id');if(!id) throw new RuleError(401,'Sign in to your private production workspace');return id;}
// A producer Mac running `tsdpl link` is let through only for the relay's own requests, on the commercials its token names.
const linked=(req:Request)=>req.headers.get('x-tsdpl-caller')==='link';
// A reviewer reads the line and changes nothing. The proxy lets through only his plain reads; this holds it again here.
// A listed person reads every commercial, and changes one only where the owner has made him its lead, and then not what stays the owner's alone.
// The proxy lets through only the paths a lead may use; this decides for the commercial named. The relay's reads and the export are never a person's.
function personReads(req:Request,url:URL) {if(isPerson(req)&&['gate','sources','export','relay','registrations'].some(key=>url.searchParams.has(key))) throw new RuleError(403,OWNER_ONLY);}
async function personWrites(req:Request,projectId:string,action:string) {if(!isPerson(req))return;if(await roleOn(req,projectId)!=='lead') throw new RuleError(403,VIEW_ONLY);if(!leadMay(action)) throw new RuleError(403,OWNER_ONLY);}
function linkGate(req:Request,action:string|null) {if(!linked(req))return;const why=linkMay({method:req.method,url:new URL(req.url),action},(req.headers.get('x-tsdpl-link-projects')||'').split(',').filter(Boolean));if(why) throw new RuleError(403,why);}
function sameOrigin(req:Request) {const origin=req.headers.get('origin');if((origin&&origin!==requestOrigin(req))||req.headers.get('sec-fetch-site')==='cross-site') throw new RuleError(403,'Cross-site writes are not allowed');}
function reviewMode(req:Request):ReviewMode {const value=new URL(req.url).searchParams.get('validation');if(value!==null&&value!=='1')throw new RuleError(400,'Unknown review workspace');return value==='1'?'validation':'pilot';}
// Every answer names the build that made it, so a page left open across a release knows it is running older code (release-watch.ts).
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store',[BUILD_HEADER]:OWN_BUILD||'none'}});
const PAID_LOCKED='Paid generation is disabled until the provider connection, approved budget and submission-recovery tests are verified. No job or credit reservation was created.';
// A stage change must come from the signed-in owner's own browser tab on this
// origin. A request with no Origin header is not accepted for it. The same holds
// for marking a step as not reviewed here, for withdrawing that mark, and for every
// action that is the owner's alone: a decision, a note, the shot list, taking an
// approval back, withdrawing a placed file and recording an account reading.
function browserOrigin(req:Request,what='Change the rollout stage') {if(req.headers.get('origin')!==requestOrigin(req)) throw new RuleError(403,what+' from the signed-in production line page.');}
async function boundary(req:Request,fn:()=>Promise<Response>) {
  try {identity(req);return await fn();} catch(error) {
    // A database whose plan is used up refuses every statement. That is said as it is, with its own code, wherever in the request it was refused.
    if(databaseBlocked(error)) {console.error('Production line request',503,DATABASE_BLOCKED_CODE);return json({error:DATABASE_BLOCKED,code:DATABASE_BLOCKED_CODE},503);}
    const status=error instanceof RuleError||error instanceof AppError?error.status:error instanceof SyntaxError?400:503;
    const message=error instanceof Error?error.message:'Request failed';
    console.error('Production line request',status,message);
    // A refusal the page answers with one more tap of his says which one it is.
    return json({error:status===503&&!(error instanceof RuleError)?'Private storage is temporarily unavailable. Keep the same request and try again.':message,...(error instanceof CodedError?{code:error.code}:error instanceof RuleError&&revisionConflict(status,message)?{code:REVISION_CONFLICT}:{})},status);
  }
}
async function body(req:Request):Promise<Record<string,unknown>> {
  if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json') throw new RuleError(415,'Use a JSON request');
  const reader=req.body?.getReader();if(!reader) throw new RuleError(400,'Request body is required');
  const decoder=new TextDecoder();let source='',size=0;
  try {while(true) {const next=await reader.read();if(next.done) break;size+=next.value.byteLength;if(size>250000) {await reader.cancel();throw new RuleError(413,'Request is too large');}source+=decoder.decode(next.value,{stream:true});}} finally {reader.releaseLock();}
  source+=decoder.decode();const value:unknown=JSON.parse(source);
  if(!value||typeof value!=='object'||Array.isArray(value)) throw new RuleError(400,'Use a JSON object');
  return value as Record<string,unknown>;
}
// The relay's check is a fetch its own window makes. The same address typed, bookmarked or followed as a link asks for a page and says so, and a request
// another site caused says that too. Neither is the relay, so neither is noted as the relay. A header the host does not pass on is read as saying nothing.
function relayAsking(req:Request) {
  const h=req.headers,site=h.get('sec-fetch-site'),dest=h.get('sec-fetch-dest'),origin=h.get('origin');
  return h.get('sec-fetch-mode')!=='navigate'&&(dest===null||dest==='empty')&&(site===null||site==='same-origin')&&(origin===null||origin===requestOrigin(req))&&!/text\/html/i.test(h.get('accept')||'');
}
// The real workspace also says when the relay window of this commercial was last seen and when it last placed a file; null when it never has.
// It says too where his decisions have got to: the newest line revision the relay wrote into the session's folder, and which decisions on current versions a session has read.
// Release 20 adds three things the real workspace reads beside the record: his standing lessons as they are in force, what the relay last said of the spend
// guard (null when it never has), and the questions sessions have asked that are open or were settled in the last 24 hours.
const relayOf=async(projectId:string,mode:ReviewMode,line:Line)=>{
  if(mode!=='pilot') return {};
  const [relay,delivery,lessons,guard,asks]=await Promise.all([relayBeat(projectId),deliveryFor(projectId,line),lessonsFor(projectId),guardBeat(projectId),asksFor(projectId)]);
  return {relay,delivery,lessons,guard,asks};
};
// What the gate is built from beyond the record itself: the lessons and the questions, which live in tables of their own. The gate carries a lesson only where
// he turned on sending them to this commercial's session, and a question only while it is open or newly settled.
const gateExtras=async(projectId:string,mode:ReviewMode)=>{if(mode!=='pilot') return {};const [lessons,asks]=await Promise.all([lessonsFor(projectId),asksFor(projectId)]);return {lessons,asks};};
async function snapshot(projectId:string,actor:string,mode:ReviewMode) {const data=await readLine(projectId,mode);return {...data,audit:await audit(projectId,mode),viewer_id:actor,...await relayOf(projectId,mode,data.line),...await leadView(projectId),...(mode==='pilot'?{acts:await actsOf(projectId)}:{})};}
// The answer to a request that has already been saved. If the commercial was
// closed in the instant after the save, the caller may no longer read it, so
// the reply carries no line content. It is a 409 that names the request and
// says truthfully whether it was saved or cancelled, so a caller can settle its
// recovery marker without reading the line.
async function settled(saved:Record<string,unknown>,eventId:string,projectId:string,actor:string,mode:ReviewMode) {
  try {return json({...saved,...await snapshot(projectId,actor,mode)});}
  catch(error) {
    if(!(error instanceof RuleError)||error.status!==403) throw error;
    // On the check and cancel paths the receipt says which of the two happened, and only that:
    // the stored result of the request is line content and stays out of this reply.
    const read=saved.receipt as {status?:string}|undefined,receipt=read?{status:read.status,event_id:eventId}:undefined;
    if(receipt&&receipt.status!=='committed') return json({error:receipt.status==='cancelled'?'Cancelled. This commercial was closed straight afterwards; nothing from that request was saved.':'This commercial was closed. That request was not saved.',committed:false,cancelled:receipt.status==='cancelled',event_id:eventId,receipt},409);
    return json({error:'Saved. This commercial was closed straight afterwards; the record is kept and returns when it is reopened.',committed:true,event_id:eventId,...(receipt?{receipt}:{}),...(typeof saved.revision==='number'?{revision:saved.revision}:{})},409);
  }
}
// Readable for every commercial the release lists, including one that is not
// enabled yet. It carries the stage and its history and never any line content.
async function rolloutStatus(projectId:string) {
  const rollout=await rolloutFor(projectId);if(!rollout) throw new RuleError(403,'The production line is not enabled for this commercial.');
  const db=database(),project=await db.prepare('SELECT data FROM projects WHERE id=?').bind(projectId).first<{data:string}>();
  if(!project) throw new RuleError(404,'Project not found');
  const line=await db.prepare('SELECT revision FROM production_lines WHERE project_id=?').bind(projectId).first<{revision:number}>();
  // A commercial registered on the Site also says how it stands there, for his Take back and Delivered taps under the stage.
  const registration=registeredOnSite(projectId)?await registrationOn(projectId):null;
  return {project_id:projectId,project_title:(JSON.parse(project.data) as {title:string}).title,rollout,line_revision:line?.revision??null,history:await rolloutHistory(projectId),...(registration?{registration}:{}),server_time:new Date().toISOString()};
}
// One stored file of a commercial, handed back whole or by range. The version comes from the commercial's own record, the asset row has to be this commercial's,
// in this workspace, with this version's SHA-256, and the stored object is checked against the version's SHA-256 and size before a byte leaves. Nothing is cached:
// an original stays out of every browser's disk cache.
async function fileOf(req:Request,projectId:string,mode:ReviewMode,line:Pick<Line,'versions'>|null,assetId:string,attachment:boolean) {
  const version=line?.versions.find(version=>version.asset_id===assetId);if(!version) throw new RuleError(404,'Asset not found in this project');
  const assetStore=storageFor(mode,projectId),row=await database().prepare(`SELECT r2_key FROM ${assetStore.assets} WHERE id=? AND project_id=? AND expected_sha256=? AND stage_id LIKE ?`).bind(assetId,projectId,version.hash,assetStore.assetPrefix+'%').first<{r2_key:string|null}>();
  if(!row?.r2_key) throw new RuleError(404,'Upload the original file before reviewing');
  // On Vercel the bytes are fetched straight from the private Blob store at a signed address that lasts ten minutes, once the version's identity holds.
  const signed=await mediaStore().readUrl(row.r2_key);
  if(signed) {if(!storedVersionMatches(await media().head(row.r2_key),version)) throw new RuleError(422,'The stored file is missing or its identity no longer matches. Restore the original bytes before review.');return new Response(null,{status:302,headers:{Location:signed+(attachment?'&download=1':''),'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});}
  const object=await media().get(row.r2_key,{range:req.headers});
  if(!storedVersionMatches(object,version)||!object) throw new RuleError(422,'The stored file is missing or its identity no longer matches. Restore the original bytes before review.');
  const headers=new Headers({'Content-Type':version.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','ETag':object.httpEtag,'Content-Disposition':`${attachment?'attachment':'inline'}; filename="${version.name.replace(/[^a-zA-Z0-9._ -]/g,'_')}"`});
  if(req.headers.has('Range')&&object.range&&'offset' in object.range) {const offset=object.range.offset||0,length=object.range.length||object.size;headers.set('Content-Range',`bytes ${offset}-${offset+length-1}/${object.size}`);headers.set('Content-Length',String(length));return new Response(object.body,{status:206,headers});}
  headers.set('Content-Length',String(object.size));return new Response(object.body,{headers});
}
export const GET=(req:Request)=>boundary(req,async()=>{
  const url=new URL(req.url),actor=identity(req);linkGate(req,null);personReads(req,url);
  // The commercials registered on the Site and approved by him are read beside the release's list before anything names one.
  await loadRegistered();
  // The home page's read: every commercial the release lists, with its stage and what waits on the owner. It names no commercial and takes no other parameter.
  if(url.searchParams.has('overview')) {if(url.searchParams.get('overview')!=='1'||[...url.searchParams.keys()].length!==1) throw new RuleError(400,'Unknown overview request');await ensureRegisteredSetups();return json(await overview());}
  const projectId=text(url.searchParams.get('project_id'),'project_id',120),mode=reviewMode(req);
  // A commercial registered with its setup has it saved before its first read (registered-setup.ts).
  if(mode==='pilot')await ensureRegisteredSetup(projectId);
  if(url.searchParams.has('rollout')) {
    if(url.searchParams.get('rollout')!=='1'||mode!=='pilot') throw new RuleError(400,'Unknown rollout request');
    return json(await rolloutStatus(projectId));
  }
  const open=await requireRollout(projectId,mode);
  // The cheap "did anything move" read: counts and revisions only, with no storage check and no line content.
  // The relay's own check says so with relay=1, and the time it was last seen is noted at most once a minute. The answer is the same either way,
  // and the same again for a request that carries relay=1 and is plainly not the relay's fetch, which notes nothing.
  if(url.searchParams.has('probe')) {
    if(url.searchParams.get('probe')!=='1'||(url.searchParams.has('relay')&&url.searchParams.get('relay')!=='1')) throw new RuleError(400,'Unknown probe request');
    // A relay window of this release also says what it reads of the spend guard in the session's folder, as one of four words. Any other word is refused, and
    // so is the word from anything that does not say it is the relay. A check with no word, as a relay window from before this release sends it, is answered as before.
    const guard=url.searchParams.get('guard');if(guard!==null&&(!isGuardWord(guard)||!url.searchParams.has('relay'))) throw new RuleError(400,'Unknown probe request');
    // The relay's own check reads its heartbeat rows in the same statement as the answer, and writes one only when it is due.
    if(url.searchParams.has('relay')&&mode==='pilot'&&relayAsking(req)) {const seen=await check(open,mode,true),now=Date.now();await relaySeen(projectId,now,seen.beats?.relay);if(isGuardWord(guard)) await guardSeen(projectId,guard,now,seen.beats?.guard);return json(seen.answer);}
    return json((await check(open,mode)).answer);
  }
  if(url.searchParams.has('request_id')) {const requestId=text(url.searchParams.get('request_id'),'Request ID',160);requireEventId(projectId,requestId);return json(await receipt(projectId,requestId,actor,mode));}
  // The new commercials drafted through this one, read by the relay into tsdpl/registrations.json beside the gate: a Mac reads its own
  // drafts only. Each says whether it waits on him, was approved, sent back with his lines, or withdrawn.
  if(url.searchParams.has('registrations')) {
    if(url.searchParams.get('registrations')!=='1'||mode!=='pilot'||[...url.searchParams.keys()].sort().join(',')!=='project_id,registrations') throw new RuleError(400,'Unknown registrations request');
    return json({project_id:projectId,registrations:await registrationsVia(projectId,linked(req)?actor.replace(/^tsdpl-link:/,''):null),server_time:new Date().toISOString()});
  }
  // The words of one shot card, by its id. The record names the card and its hash, and the page checks that hash before it draws a word.
  if(url.searchParams.has('card_id')) {if(mode!=='pilot') throw new RuleError(404,'That card was not found in this commercial.');return json(await readCard(projectId,text(url.searchParams.get('card_id'),'Card ID',120)));}
  // One stored file, asked for by its asset or by its version and by nothing else: the bar draws one for every shot. It is answered from the saved record and
  // the one object it serves. The verified read below looks at every stored object of the commercial, and is for the gate, the snapshot, a release and a source file.
  if((url.searchParams.get('asset_id')||url.searchParams.has('version_id'))&&!url.searchParams.has('gate')&&!url.searchParams.has('release_id')&&!url.searchParams.has('source_id')) {
    // A file may be asked for by the version it belongs to, as the overview names its poster. A commercial with nothing saved yet holds no version.
    const line=await savedLine(projectId,mode);
    return fileOf(req,projectId,mode,line,url.searchParams.get('asset_id')||versionFor(line||{versions:[]} as unknown as Line,text(url.searchParams.get('version_id'),'Version ID',120)).asset_id,false);
  }
  // His page's poll names the snapshot it holds. When nothing it is built from has moved, the answer is 304 with the two heartbeats alone.
  const plain=mode==='pilot'&&!linked(req)&&[...url.searchParams.keys()].join(',')==='project_id',tag=plain?await snapshotTag(open,mode,actor,OWN_BUILD||'none'):null;
  if(tag&&req.headers.get('if-none-match')===tag.tag) return new Response(null,{status:304,headers:{'Cache-Control':'private, no-store',[BUILD_HEADER]:OWN_BUILD||'none',ETag:tag.tag,[SERVER_TIME_HEADER]:tag.server_time,[BEATS_HEADER]:JSON.stringify({relay:tag.beats.relay,guard:tag.beats.guard&&isGuardWord(tag.beats.guard.state)&&Number.isFinite(Date.parse(tag.beats.guard.seen_at))?tag.beats.guard:null})}});
  const data=await readLine(projectId,mode);let assetId=url.searchParams.get('asset_id');const releaseId=url.searchParams.get('release_id');
  // The one view a producing session may read, built from the verified read above, so no step reads approved while its file is missing.
  if(url.searchParams.has('gate')) {if(url.searchParams.get('gate')!=='1') throw new RuleError(400,'Unknown gate request');return json(gateFor({...data,...await gateExtras(projectId,mode)},data.server_time));}
  // The stored sources a session binds its guide and scene to, read by the relay into tsdpl/sources.json beside the gate: ids, hashes, kinds and links only.
  if(url.searchParams.has('sources')) {if(url.searchParams.get('sources')!=='1'||[...url.searchParams.keys()].sort().join(',')!=='project_id,sources') throw new RuleError(400,'Unknown sources request');return json(sourcesFor(projectId,data.line,data.source_assets,data.server_time));}
  if(releaseId){
    if(assetId||url.searchParams.has('source_id'))throw new RuleError(400,'Choose one exact release download');
    const packet=privateReleasePackage(data.line,text(releaseId,'Release ID',120),Object.fromEntries(data.assets.map(a=>[a.id,a.available])),mode);
    if(url.searchParams.get('file')!=='1')return new Response(JSON.stringify(packet,null,2),{headers:{'Content-Type':'application/json','Content-Disposition':`attachment; filename="tsd-private-release-${projectId.replace(/[^a-zA-Z0-9-]/g,'_')}-${packet.release.id}.json"`,'Cache-Control':'private, no-store'}});
    assetId=versionFor(data.line,packet.release.export_version_id).asset_id;
  }
  if(url.searchParams.has('source_id'))return readEvidenceFile(req,data.line,text(url.searchParams.get('source_id'),'Source ID',120),mode);
  // The export of a release, which the verified read above has just vouched for with every file it is made of.
  if(assetId) return fileOf(req,projectId,mode,data.line,assetId,!!releaseId);
  const out={...data,audit:await audit(projectId,mode),viewer_id:actor,...await relayOf(projectId,mode,data.line),...await leadView(projectId),...(mode==='pilot'?{acts:await actsOf(projectId)}:{})};
  // The export is the commercial's own record and history. Lessons, the guard's word and questions live beside it, as the relay's times and delivery do, and are left out.
  if(url.searchParams.get('export')==='1') {const {commercials:_others,account_readings:_accounts,relay:_relay,delivery:_delivery,lessons:_lessons,guard:_guard,asks:_asks,acts:_acts,...exported}=out as typeof out&{relay?:unknown;delivery?:unknown;lessons?:unknown;guard?:unknown;asks?:unknown;acts?:unknown};void _acts;void _others;void _accounts;void _relay;void _delivery;void _lessons;void _guard;void _asks;return new Response(JSON.stringify(exported,null,2),{headers:{'Content-Type':'application/json','Content-Disposition':`attachment; filename="tsd-production-line-audit-${projectId.replace(/[^a-zA-Z0-9-]/g,'_')}${mode==='validation'?'-validation':''}.json"`,'Cache-Control':'private, no-store'}});}
  const answer=json(out);if(tag)answer.headers.set('ETag',tag.tag);return answer;
});
// ACTS ON HIS WORD. relay_act: an act of his page, carried by a producing session's paired link on the owner's words in its own
// chat, unwrapped into the act itself. undo_act: his own tap on his page that puts such an act back, unwrapped into the act that undoes it. Anything else
// passes as it came.
async function unwrapAct(sent:Record<string,unknown>,req:Request,projectId:string,mode:string):Promise<{b:Record<string,unknown>;word:ActRequest|null;undoing:ActRow|null}>{
  const lineFields=(act:string,expected:unknown)=>{const home=ACTS[act].home;return home==='line'||home==='ask'||home==='lesson'?{expected_revision:expected}:{};};
  if(sent.action==='relay_act'){
    // Carried by a producing session's paired link, or by the relay window of his own signed-in browser.
    if(!linked(req)) browserOrigin(req,'Carry an act on his word');
    if(mode!=='pilot') throw new RuleError(400,'Acts on his word are done in the real workspace only');
    const read=readEnvelope(sent,Date.now());if('problem' in read) throw new RuleError(400,read.problem+'. Nothing was saved.');
    await underHourLimit(projectId,new Date().toISOString());
    let b=innerOf({project_id:projectId,mode,event_id:String(sent.event_id),expected_revision:sent.expected_revision},read.request);
    // A stage move on his word goes against the stage as it stands: the session sees the stage, not its revision. It is saved under a rollout request ID
    // made from the act's own, so a resend is the same change.
    if(read.request.act==='set_rollout') b={...b,event_id:rolloutEventPrefix(projectId)+'t'+read.request.id,...(b.expected_rollout_revision===undefined?{expected_rollout_revision:(await requireRollout(projectId,'pilot')).revision}:{})};
    return {b,word:read.request,undoing:null};
  }
  if(sent.action==='undo_act'){
    if(linked(req)) throw new RuleError(403,'Undo is his own tap on his page. A session puts an act back with the act that undoes it, on his word.');
    browserOrigin(req,'Undo an act done on your word');
    if(mode!=='pilot') throw new RuleError(400,'Acts on his word are undone in the real workspace only');
    if(Object.keys(sent).sort().join(',')!=='action,event_id,expected_revision,mode,project_id,request_id') throw new RuleError(400,'Undo names the act by its request id');
    const row=await actByRequest(projectId,String(sent.request_id));if(!row) throw new RuleError(404,'That act was not found in this commercial');
    if(row.undone_at) throw new RuleError(409,'That act was already undone');
    if(Date.now()-Date.parse(row.done_at)>ACT_LIMITS.undo_hours*3600000) throw new RuleError(422,'That act is older than '+ACT_LIMITS.undo_hours+' hours. Ask the session to change it on your word.');
    const back=ACTS[row.act]?.undo?.(row.body,row.result,row.before)||null;if(!back) throw new RuleError(422,'This act cannot be put back here. Ask the session to change it on your word.');
    let b:Record<string,unknown>={...back.body,project_id:projectId,mode,event_id:String(sent.event_id),action:back.act,...lineFields(back.act,sent.expected_revision)};
    if(back.act==='set_rollout') b={...b,event_id:rolloutEventPrefix(projectId)+'u'+String(sent.event_id).slice(-36),expected_rollout_revision:(await requireRollout(projectId,'pilot')).revision};
    return {b,word:null,undoing:row};
  }
  return {b:sent,word:null,undoing:null};
}
export const POST=(req:Request)=>boundary(req,async()=>{
  await loadRegistered();
  sameOrigin(req);const sent=await body(req),actor=identity(req);linkGate(req,typeof sent.action==='string'?sent.action:null);const projectId=text(sent.project_id,'project_id',120),eventId=text(sent.event_id,'event_id',160),mode=reviewMode(req),storage=storageFor(mode,projectId);
  await personWrites(req,projectId,typeof sent.action==='string'?sent.action:'');
  // A delivered commercial takes no write of any kind: its record is there to read.
  if(deliveredOf(projectId)) throw new RuleError(423,DELIVERED_SAYS);
  // ACTS ON HIS WORD. A producing session's paired link carries an act of his page on the owner's words in its own chat. It is
  // unwrapped here into the act itself, so the act keeps every rule it has, and it is recorded under the session with his words. undo_act is his own tap
  // that puts such an act back: it is unwrapped the same way, into the act that undoes it.
  const unwrapped=await unwrapAct(sent,req,projectId,mode),b=unwrapped.b,word=unwrapped.word,undoing=unwrapped.undoing;
  // The record of an act done on his word, and of his Undo, written once the act itself is saved. A request sent again records nothing twice.
  const afterAct=async(o:{saved:boolean;result:Record<string,unknown>;before:Record<string,unknown>})=>{if(!word||!o.saved)return;await recordAct({event_id:eventId,project_id:projectId,request_id:word.id,act:word.act,body:word.body,result:o.result,before:o.before,summary:actSummary(word.act,word.body),his_words:word.his_words,said_at:word.said_at,done_by:actor,done_at:new Date().toISOString()});};
  const afterUndo=async(saved:boolean)=>{if(undoing&&saved)await markUndone(projectId,undoing.request_id,actor,new Date().toISOString(),eventId);};
  if(b.mode!==mode)throw new RuleError(409,'Review workspace changed. Reload the intended workspace before saving.');
  if(b.action==='reserve'||b.action==='generate') throw new RuleError(423,PAID_LOCKED);
  // POST names the commercial in its body; a URL that names another one means the caller is confused.
  const urlProject=new URL(req.url).searchParams.get('project_id');if(urlProject!==null&&urlProject.trim()!==projectId) throw new RuleError(409,'Commercial changed. Reload the intended commercial before saving.');
  if(mode==='pilot')await ensureRegisteredSetup(projectId);
  // Changing a stage is the owner's explicit decision. It never touches the
  // workflow aggregate and is the only write accepted for a closed commercial.
  // Who leads this commercial is the owner's tap alone, from his own page. It belongs to no commercial's record: no revision moves.
  if(b.action==='set_lead') {
    if(mode!=='pilot') throw new RuleError(400,'A lead is set in the real workspace only');
    if(!word)browserOrigin(req,'Set the lead of a commercial');await requireRollout(projectId,mode);requireEventId(projectId,eventId);
    const keys=Object.keys(b).sort().join(',');if(keys!=='action,event_id,mode,person_id,project_id') throw new RuleError(400,'Name the commercial and the person, or no one to lead it yourself');
    if(b.person_id!==null&&typeof b.person_id!=='string') throw new RuleError(400,'Name the person by their id');
    const before={lead:await leadOf(projectId)},saved=await setLead(projectId,b.person_id as string|null,actor,new Date().toISOString(),eventId);
    await afterAct({saved:saved.saved,result:{lead:saved.lead},before});await afterUndo(saved.saved);
    // On his word the reply is brief: it is written into the session's folder, which never holds the list of people.
    if(word) return json({lead:saved.lead,saved:saved.saved,receipt:{status:'committed',event_id:eventId}});
    // His Undo is answered with the whole commercial, as every save of his page is, so the page shows the act put back.
    if(undoing) return settled({...saved},eventId,projectId,actor,mode);
    return json({...saved,...await leadView(projectId)});
  }
  // A staged hand-off imported on his word: his word opens that one staged plan, as it stands now, to the link that staged it, which then
  // records exactly what it lists. Nothing is recorded here, and nothing of it approves anything. On his own page his Import tap does this.
  if(b.action==='commit_import') {
    if(!word) throw new RuleError(400,'A hand-off is imported by your Import tap on the Import page, or on your word in a session\'s chat.');
    if(mode!=='pilot') throw new RuleError(400,'A hand-off is imported in the real workspace only');
    await requireRollout(projectId,mode);requireEventId(projectId,eventId);
    if(Object.keys(b).sort().join(',')!=='action,event_id,mode,name,project_id') throw new RuleError(400,'Name the staged hand-off and nothing else');
    const staged=await stagedForWord(projectId,b.name),result={name:staged.name,plan_sha256:staged.plan_sha256,files:staged.files,records:staged.records,open_until:new Date(Date.now()+IMPORT_OPEN_MS).toISOString()};
    await afterAct({saved:true,result,before:{}});
    return json({...result,receipt:{status:'committed',event_id:eventId}});
  }
  if(b.action==='set_rollout') {
    if(mode!=='pilot') throw new RuleError(400,'Rollout is changed from the real workspace only');
    if(!word)browserOrigin(req);
    const before={stage:(await requireRollout(projectId,'pilot')).stage},changed=await setRollout(b,await requestHash(b),actor);
    await afterAct({saved:true,result:{stage:b.stage},before});await afterUndo(true);
    if(word) return json({stage:b.stage,receipt:{status:'committed',event_id:eventId}});
    if(undoing) return settled({...changed},eventId,projectId,actor,mode);
    // The change is saved at this point. If the status cannot be read back, say what was saved and let the page read it again.
    try {return json({...changed,...await rolloutStatus(projectId)});} catch {return json({...changed,project_id:projectId,status_unread:true});}
  }
  const rollout=await requireRollout(projectId,mode);requireEventId(projectId,eventId);
  if(typeof b.action!=='string') throw new RuleError(400,'Unknown production action');
  // Only the owner marks a step as not reviewed here or withdraws that mark, so both need the page's own Origin, replays included.
  if(skipActions.has(b.action)&&!word) browserOrigin(req,'Mark a step as not reviewed here, or withdraw that mark,');
  // So are the owner's decisions, notes, shot list, take-backs and account readings.
  const ownerWords=pageAction(b.action);if(ownerWords&&!linked(req)) browserOrigin(req,ownerWords);
  // Taking back or delivering a commercial registered on the Site is about the commercial itself, like its stage, so its stage never holds it back.
  if(b.action!=='close_registration')requireAction(rollout,mode,b.action);
  const realWords=realAction(b.action);if(realWords&&mode!=='pilot') throw new RuleError(400,realWords);
  // An account reading belongs to an account, so it never touches this commercial's record or moves its revision.
  // One request ID names one request, across every table that keeps one.
  const usedBy=(lookup:Promise<unknown>)=>lookup.catch(error=>{if(error instanceof RuleError) return true;throw error;}),USED='That request ID was already used for a different action';
  // The four tables that keep a request of their own beside the commercial's record. heldBy says whether any of them but the one named holds this ID.
  const holders={account:accountReceipt,delivery:deliveryReceipt,lesson:lessonReceipt,ask:askReceipt,registration:registrationReceipt};
  const heldBy=async(except:keyof typeof holders|null)=>(await Promise.all(Object.entries(holders).filter(([name])=>name!==except).map(([,lookup])=>usedBy(lookup(projectId,eventId,actor))))).some(Boolean);
  if(accountActions.has(b.action)) {
    if(mode!=='pilot') throw new RuleError(400,'Account readings are recorded from the real workspace only');
    if(await heldBy('account')) throw new RuleError(409,USED);
    return json(await recordAccountReading(b,await requestHash(b),actor,rollout));
  }
  // What the relay reports of delivery belongs to no line either: it is noted beside the commercial and never touches its record or moves its revision.
  if(deliveryActions.has(b.action)) {if(await heldBy('delivery')) throw new RuleError(409,USED);return json(await recordDelivery(b,await requestHash(b),actor,rollout));}
  // A lesson is his standing rule in his own words and belongs to no line: keeping, rewording or retiring one moves no revision and changes no step.
  if(lessonActions.has(b.action)) {if(await heldBy('lesson')) throw new RuleError(409,USED);const out=await recordLesson(b,await requestHash(b),actor,rollout),kept=out as {lesson_id?:unknown;n?:unknown};const result=typeof kept.lesson_id==='string'?{lesson_id:kept.lesson_id,n:kept.n??null}:{};await afterAct({saved:true,result,before:{}});await afterUndo(true);
    // On his word the reply is the lesson alone: it is written into the session's folder.
    if(word) return json({...result,receipt:{status:'committed',event_id:eventId}});
    if(undoing) return settled({...result},eventId,projectId,actor,mode);
    return json(out);}
  // A session's question and his answer to it belong to no line either. An answer approves no file and opens no step.
  if(askActions.has(b.action)) {if(await heldBy('ask')) throw new RuleError(409,USED);const out=await recordAsk(b,await requestHash(b),actor,rollout);await afterAct({saved:true,result:{},before:{}});return json(out);}
  // A NEW COMMERCIAL. A session drafts one on his words, as an act its link carries through this commercial, or withdraws a draft he has
  // not decided; his Undo of a draft withdraws it too. Only his own tap on his signed-in page approves a draft or sends it back: never a lead, a Mac or an act.
  if(registrationActions.has(b.action)) {
    if(mode!=='pilot') throw new RuleError(400,'A new commercial is drafted and decided in the real workspace only');
    if(await heldBy('registration')) throw new RuleError(409,USED);
    if(b.action==='decide_registration') {
      if(linked(req)||word||isPerson(req)) throw new RuleError(403,'A new commercial goes on the line only on the owner\'s own tap on his page.');
      browserOrigin(req,'Decide on a new commercial');
      return json(await decideRegistration(b,await requestHash(b),actor));
    }
    // His own tap on the commercial's page takes it back or marks it Delivered. Never a lead, a Mac or an act on his word.
    if(b.action==='close_registration') {
      if(linked(req)||word||undoing||isPerson(req)) throw new RuleError(403,'A commercial registered on the Site is taken back or marked Delivered only with the owner\'s own tap on its page.');
      browserOrigin(req,'Take back or deliver this commercial');
      return json(await closeRegistration(b,await requestHash(b),actor));
    }
    if(!word&&!undoing) throw new RuleError(400,'A new commercial is drafted by a session on his words, as the act draft_registration.');
    const name=req.headers.get('x-tsdpl-user-full-name');let label='';try{label=name?decodeURIComponent(name):'';}catch{label='';}
    const by={actor,label:(linked(req)?label:'')||(linked(req)?'a producer Mac':'his own page'),token_id:linked(req)?actor.replace(/^tsdpl-link:/,''):null,his_words:word?.his_words||'Undone on his own page',said_at:word?.said_at||new Date().toISOString()};
    const out=await recordRegistration(b,await requestHash(b),by);
    await afterAct({saved:true,result:out,before:{}});await afterUndo(true);
    if(undoing) return settled({...out},eventId,projectId,actor,mode);
    return json({...out,receipt:{status:'committed',event_id:eventId}});
  }
  // The relay asks for a short reply: the saved result and its receipt, with no line content.
  const asked=b.reply==='receipt',brief=asked||!!word||(b.action==='relay_reopen'||b.action==='relay_plan'||b.action==='relay_supersede'||b.action==='relay_restore'||b.action==='relay_bind'||b.action==='relay_voice_batch'||b.action==='relay_voice_authorization')||(linked(req)&&b.action==='record_source');if(b.reply!==undefined&&!(asked&&(b.action==='register'||b.action==='relay_card'||candidateActions.has(b.action)||placeActions.has(b.action)))) throw new RuleError(400,'Unknown reply form');
  const done=(saved:Record<string,unknown>)=>brief?json({...saved,receipt:{status:'committed',event_id:eventId}}):settled(saved,eventId,projectId,actor,mode);
  // A cancellation occupies the original request ID and advances the same CAS
  // revision. The original write and its fence cannot both commit.
  if(b.action==='cancel_request') {
    const old=await receipt(projectId,eventId,actor,mode);
    if(old.status!=='not_recorded') return settled({receipt:old},eventId,projectId,actor,mode);
    const {line}=await readLine(projectId,mode);
    if(!Number.isInteger(b.expected_revision)||b.expected_revision!==line.revision) throw new RuleError(409,'Refresh saved state before cancelling the unresolved request');
    try {await commit(line,line.revision,eventId,'cancelled',actor,'cancelled',{reason:'Human cancelled an unresolved save before creating a replacement'},{},undefined,mode,rollout);} catch(error) {const raced=await receipt(projectId,eventId,actor,mode);if(raced.status==='not_recorded') throw error;}
    const fenced=await database().prepare(`SELECT kind FROM ${storage.events} WHERE id=? AND project_id=? AND actor=?`).bind(eventId,projectId,actor).first<{kind:string}>();
    return settled({receipt:{status:fenced?.kind==='cancelled'?'cancelled':fenced?'committed':'not_recorded',event_id:eventId}},eventId,projectId,actor,mode);
  }
  const hash=await requestHash(b),old=await duplicate(eventId,projectId,hash,actor,mode);
  if(old) return done(old);
  // An ID that already saved an account reading, a report of delivery, a lesson or a question never carries a write to the commercial as well.
  if(mode==='pilot'&&await heldBy(null)) throw new RuleError(409,USED);
  const data=await readLine(projectId,mode),line=data.line,expected=b.expected_revision,available=Object.fromEntries(data.assets.map(asset=>[asset.id,asset.available]));
  if(typeof expected!=='number'||!Number.isInteger(expected)||expected!==line.revision) throw new RuleError(409,'This workspace changed since it loaded. Refresh and review the latest version before saving.');
  const now=new Date().toISOString();let result:Record<string,unknown>={},details:unknown={},extra:(db:D1Database)=>D1PreparedStatement[]=()=>[],afterCommit:(()=>Promise<void>)|undefined,voiceFence:VoiceFence|undefined;
  // What an act on his word puts back on Undo, read before the act changes it: the hold it lifts, the mark it withdraws.
  const before:Record<string,unknown>=!word?{}:b.action==='lift_hold'?{hold:(line.holds||[]).find(h=>h.id===b.hold_id)||null}:b.action==='withdraw_skip'?{skip:(line.skips||[]).find(k=>k.id===b.skip_id)||null}:{};
  if(voiceBatchActions.has(String(b.action))){
    const prepared=await prepareVoiceBatch(b,line,available,actor,now);result=prepared.result;details=prepared.details;voiceFence=prepared.fence;
  } else if(['record_assembly','bind_final','private_release','revoke_release','relay_bind'].includes(String(b.action))){
    ({result,details}=await prepareFinalCut(b,line,available,mode,actor,now));
  } else if(evidenceActions.has(b.action)){
    // A producer's link records a 3D scene or guide by itself only under the guides-only rule, and the record says so beside the token that made it. Anything
    // else it records only as an item of a staged plan his word opened, and the record names that import.
    let opened:{name:string;request_id:string}|null=null;
    if(linked(req)){const why=b.action==='record_source'?linkSourceRefusal(b,line.evidence?.records||[]):'A producer Mac records a claim, a note or provider figures only from a hand-off his word opened.';if(why){opened=mode==='pilot'?await importOnWord(projectId,actor,b):null;if(!opened) throw new RuleError(403,why+' Or, on his word in the session\'s chat, tsdpl act commit_import.');}}
    ({result,details,extra}=prepareEvidence(b,line,data.source_assets,mode,actor,now,eventId));
    if(linked(req)) details={...(details as Record<string,unknown>),recorded_via:'link',...(opened?{rule:'on_his_word',import:opened}:{rule:'guides_only'})};
  } else if(skipActions.has(b.action)){
    ({result,details}=prepareSkip(b,line,available,actor,now));
  } else if(typeof b.action==='string'&&b.action.startsWith('simulate_')) {
    ({result,details,afterCommit}=await prepareSimulation(b,data,mode,actor,now));
  } else if(b.action==='configure') {
    line.owner=text(b.owner,'One end-to-end owner',160);if(typeof b.speech_required!=='boolean') throw new RuleError(400,'Choose whether the film contains speech');
    if(!Array.isArray(b.shots)||!b.shots.length||b.shots.length>40) throw new RuleError(400,'Use 1 to 40 named shots');
    // Two IDs that differ only by letter case would share one folder on the Mac a session works on, so a list that brings in such a pair is refused.
    // A pair this commercial saved before the rule is left as it is: renaming a shot would leave its files and approvals behind.
    const ids=new Set<string>(),folded=new Map<string,string>(),saved=new Set(line.shots.map(shot=>shot.id));const shots=b.shots.map((value:unknown)=>{
      if(!value||typeof value!=='object') throw new RuleError(400,'Each shot needs a name');const shot=value as Record<string,unknown>,id=shot.id||crypto.randomUUID();
      if(typeof id!=='string'||!/^[a-zA-Z0-9-]{1,100}$/.test(id)||ids.has(id)) throw new RuleError(400,'Each shot needs a unique stable ID');
      const twin=folded.get(id.toLowerCase());if(twin!==undefined&&!(saved.has(id)&&saved.has(twin))) throw new RuleError(400,`Shot IDs ${twin} and ${id} differ only by letter case. Give one of them another ID.`);
      ids.add(id);folded.set(id.toLowerCase(),id);return {id,title:text(shot.title,'Shot name',160)};
    });
    if(JSON.stringify(line.shots)!==JSON.stringify(shots)||line.speech_required!==b.speech_required) line.plan_version=nextPlanVersion(line as typeof line&{plan_changes?:PlanChange[]});
    line.shots=shots;line.speech_required=b.speech_required;details={owner:line.owner,shots,speech_required:line.speech_required,plan_version:line.plan_version};
  } else if(b.action==='register') {
    if(!line.shots.length||!line.owner.trim()||line.owner==='Owner assignment pending') throw new RuleError(422,'Save the owner and shot list first');if(line.versions.length>=LINE_LIMITS.versions) throw new RuleError(422,'Archive review history with the producer before adding more versions');
    const node=nodeFor(line,text(b.node_id,'Production step',120)),mime=text(b.mime,'Media type',120),name=text(b.name,'File name',240);validateMedia(node.role,mime);
    const sha=text(b.sha256,'SHA-256',64).toLowerCase(),size=Number(b.size_bytes);
    if(!/^[a-f0-9]{64}$/.test(sha)||!Number.isSafeInteger(size)||size<=0||size>100*1024*1024) throw new RuleError(400,'Use a non-empty review file of at most 100 MB with its exact checksum');
    const duration=b.duration_ms===null||b.duration_ms===undefined?null:Number(b.duration_ms);
    if(duration!==null&&(!Number.isSafeInteger(duration)||duration<=0||duration>4*60*60*1000)) throw new RuleError(400,'Invalid media duration');
    if(/^(video|audio)\//.test(mime)&&duration===null) throw new RuleError(422,'Load the file metadata and provide its duration before uploading');
    // A file the relay places for a session carries its candidate, and is refused here before anything is created.
    const placed=b.candidate===undefined?null:prepareCandidate(b.candidate,data,node,sha,rollout,now,available,mime,duration);
    if(node.role==='reference'&&!placed)throw new RuleError(422,'Generated shot stills enter through the producer self-check and relay before owner review. Keep the original as source evidence.');
    const id=crypto.randomUUID(),assetId=crypto.randomUUID(),number=line.versions.filter(version=>version.node_id===node.id).length+1;
    const version:Version={id,node_id:node.id,number,asset_id:assetId,name,hash:sha,size,mime,duration_ms:duration,input_versions:inputsFor(line,node,placed?.producer_review),created_at:now,created_by:actor};
    // Every version gets a record beside it: the candidate, or the plain mark of the owner's own upload.
    // A take the likeness gate held back and an option that is not the lead get their version, their number and their record like any other, and are never made
    // the current version of the step: the step reads exactly as it did, nothing waits on him and no stray tap can approve them.
    const beside=placed?.beside;
    line.versions.push(version);if(!beside) line.current[node.id]=id;(line.candidates??={})[id]=placed||{...OWNER_UPLOAD};if(placed?.voice_batch){line.voice_batches!.find(b=>b.plan.batch_id===placed.voice_batch!.batch_id)!.combined!.version_id=id;}
    details=placed?{version,via:'relay',candidate:placed,...(beside?{beside}:{}),creates_review_decision:false}:{version};result={version_id:id,asset_id:assetId,...(beside?{beside}:{})};
    // A file the relay placed is also the newest sign that the relay is alive.
    if(placed&&mode==='pilot') afterCommit=()=>relayCarried(projectId);
    extra=db=>[db.prepare(`INSERT INTO ${storage.assets} (id,project_id,stage_id,version,name,mime,source,expected_sha256,expected_size,size,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM ${storage.lines} WHERE project_id=? AND revision=? AND last_event_id=?)`).bind(assetId,projectId,storage.assetPrefix+node.id,'v'+number,name,mime,mode==='validation'?'SYNTHETIC VALIDATION ONLY':'Private Production Line upload',sha,size,0,now,projectId,expected+1,eventId)];
  } else if(placeActions.has(b.action)) {
    // Bytes this commercial already stores go up at a step with no second upload. It is the owner's own action and writes no decision.
    ({result,details,extra}=await preparePlaceExisting(b,data,mode,actor,now,eventId));
  } else if(holdActions.has(b.action)) {
    // A hold stops sessions at the steps it names. It is not a decision and changes nothing the owner may do.
    ({result,details}=prepareHold(b,line,actor,now));
  } else if(allocationActions.has(b.action)) {
    // A spending cap is a record in the owner's words. Nothing is reserved and paid generation here stays locked.
    ({result,details}=prepareAllocation(b,line,actor,now));
  } else if(ruleActions.has(b.action)) {
    // The standing rules are his switches for this commercial. Saving them is no decision and moves no step.
    ({result,details}=await prepareRules(b,line,actor,now));
  } else if(cardActions.has(b.action)) {
    // A shot card the relay carries in, and his word on one. A card is free, and approving one approves no step.
    const card=await prepareCard(b,line,actor,now,eventId);result=card.result;details=card.details;if(card.extra) extra=card.extra;
  } else if(b.action==='note') {
    const version=versionFor(line,text(b.version_id,'Exact version',120));refuseNoteBeside(line,version);if(line.notes.length>=2000) throw new RuleError(422,'Export the review history before adding more notes');
    const note:Note={id:crypto.randomUUID(),node_id:version.node_id,version_id:version.id,text:text(b.text,'Review note',4000),blocking:b.blocking===true,...validateNote(version,b),created_by:actor,created_at:now,resolved_at:null,resolved_by:null,resolution:null};
    line.notes.push(note);details={note};result={note_id:note.id};
  } else if(b.action==='resolve_note'||b.action==='reopen_note') {
    const note=line.notes.find(note=>note.id===b.note_id);if(!note) throw new RuleError(404,'Note not found in this project');
    const explanation=text(b.explanation,'What changed or still needs work',2000);
    note.resolved_at=b.action==='resolve_note'?now:null;note.resolved_by=b.action==='resolve_note'?actor:null;note.resolution=b.action==='resolve_note'?explanation:null;details={note_id:note.id,version_id:note.version_id,explanation};
  } else if(b.action==='review') {
    const version=versionFor(line,text(b.version_id,'Exact version',120));if(version.hash!==b.hash) throw new RuleError(409,'File identity changed. Reload this version');
    // With pick, his decision is on one of the options beside the current version: that option becomes the current version in this same save, or nothing is saved.
    if(b.pick!==undefined&&b.pick!==true) throw new RuleError(400,'pick is either true or left out');
    const picked=b.pick===true?pickOption(line,version,available):null;
    if(line.current[version.node_id]!==version.id) throw new RuleError(409,besideOf(line,version.id)?'This version stands beside its step and is not the one being decided. Open the current version.':'This version has been replaced. Open the latest version');
    if(withdrawnAt(line,version.id)) throw new RuleError(409,'The session withdrew this version. Wait for its next version before deciding.');
    if(!available[version.asset_id]) throw new RuleError(422,'Upload and verify the exact file before review');
    if(b.decision!=='approved'&&b.decision!=='changes_requested') throw new RuleError(400,'Choose approve or request changes');
    // An empty list of either says nothing and is taken with any decision.
    const some=(value:unknown)=>value!==undefined&&!(Array.isArray(value)&&!value.length);
    if(b.decision==='approved'&&some(b.marks)) throw new RuleError(400,'Marks are added when requesting changes');
    if(b.decision==='changes_requested'&&some(b.closes_note_ids)) throw new RuleError(400,'Earlier notes are closed with an approval');
    const scopes=b.decision==='approved'?b.scopes:nodeFor(line,version.node_id).scopes;
    if(!Array.isArray(scopes)||scopes.some(scope=>typeof scope!=='string')) throw new RuleError(400,'Choose the criteria you checked');
    const final_binding=version.node_id==='final'&&(b.decision==='approved'||finalBinding(line,version.id))?checkFinalReview(line,version.id,b.final_binding):undefined;
    // The earlier notes this approval names are closed first, so an approval that is refused saves neither.
    const closed=some(b.closes_note_ids)?closeNotes(b.closes_note_ids,line,version,actor,now):[];
    if(b.decision==='approved') checkApproval(line,version,scopes,available,{watched_entire:b.watched_entire===true,heard_audio:b.heard_audio===true});
    const note=b.decision==='changes_requested'?text(b.note,'What needs to change',4000):typeof b.note==='string'?b.note.slice(0,4000):'';
    const decision:Decision={id:eventId,version_id:version.id,hash:version.hash,decision:b.decision,scopes:[...new Set<string>(scopes)],note,actor,created_at:now,watched_entire:b.watched_entire===true,heard_audio:b.heard_audio===true,input_versions:{...version.input_versions},...(final_binding?{final_binding}:{})};
    // The marks of a request for changes are saved with it, as notes on this exact version that name the decision.
    const marks=some(b.marks)?marksFor(b.marks,line,version,eventId,actor,now):[];
    line.decisions.push(decision);line.notes.push(...marks);details={decision,...(marks.length?{notes:marks}:{}),...(closed.length?{closed_note_ids:closed}:{}),...(picked?{picked}:{})};
    if(marks.length||closed.length||picked) result={decision_id:eventId,...(marks.length?{note_ids:marks.map(note=>note.id)}:{}),...(closed.length?{closed_note_ids:closed}:{}),...(picked?{picked_version_id:version.id,replaced_version_id:picked.replaced_version_id}:{})};
  } else if(b.action==='withdraw_approval') {
    ({result,details}=prepareWithdrawApproval(b,line,available,eventId,actor,now));
  } else if(reopenActions.has(b.action)) {
    // A session relays his words through the relay window and the steps they touch are sent back, or he undoes that with one tap. Neither approves anything.
    ({result,details}=b.action==='relay_reopen'?await prepareReopen(b,data,now):prepareUndoReopen(b,line,actor,now));
  } else if(planActions.has(b.action)) {
    // A session relays his words and the shot list changes in one save, or he undoes that with one tap. Neither approves anything or authorizes spend.
    ({result,details}=b.action==='relay_plan'?await preparePlanChange(b,data,now):b.action==='tap_plan'?prepareTapPlanChange(b,data,actor,now,eventId):prepareUndoPlanChange(b,line,actor,now));
  } else if(framesActions.has(b.action)) {
    // His one tap moves this commercial to Frames: each shot's 3D frame comes in from a render it already stores, in one save. No file is uploaded again.
    ({result,details,extra}=await prepareMoveToFrames(b,data,mode,actor,now,eventId));
  } else if(keepActions.has(b.action)) {
    // His one tap keeps his approvals of clips whose files he approved, across a new voice he has approved since. No file is uploaded again.
    ({result,details,extra}=await prepareKeepApprovals(b,data,mode,actor,now,eventId));
  } else if(upscaleActions.has(b.action)) {
    // His one tap approves the upscaled finals he left ticked, each under his waiver for its shot. Nothing is placed or uploaded.
    ({result,details}=prepareAcceptUpscales(b,data,mode,actor,now,eventId));
  } else if(relayedRecordActions.has(b.action)) {
    // A session records a paid file it will not offer, or restores his own approval of a file on his chat words. Neither is his tap; the second is his word.
    if(b.action==='relay_supersede') ({result,details}=await prepareSupersede(b,line,now));
    else ({result,details,extra}=await prepareRestore(b,data,mode,now,eventId));
  } else if(candidateActions.has(b.action)) {
    ({result,details}=prepareWithdrawCandidate(b,line,available,now));
  } else if(b.action==='reserve'||b.action==='generate') throw new RuleError(423,PAID_LOCKED);
  else throw new RuleError(400,'Unknown production action');
  // A short reply names the revision it produced, and a replay of it says the same.
  if(brief) result={...result,revision:expected+1};
  if(word) details={...(details as Record<string,unknown>),on_his_word:{request_id:word.id,his_words:word.his_words,said_at:word.said_at}};
  if(undoing) details={...(details as Record<string,unknown>),undoes:{request_id:undoing.request_id,act:undoing.act}};
  const saved=await commit(line,expected,eventId,hash,actor,String(b.action),details,result,extra,mode,rollout,voiceFence);
  const fresh=!('duplicate' in saved&&saved.duplicate);await afterAct({saved:fresh,result,before});await afterUndo(fresh);
  if(afterCommit&&!('duplicate' in saved&&saved.duplicate))await afterCommit();
  if(mode==='pilot'&&b.action==='place_existing'&&typeof result.version_id==='string'&&!('duplicate' in saved&&saved.duplicate))after(()=>notifyVerifiedReview(projectId,result.version_id as string,actor));
  return done(saved);
});
async function notifyVerifiedReview(projectId:string,versionId:string,actor:string){
 try{const current=await readLine(projectId,'pilot');if(current.rollout.stage==='review')await notifyOwnerReview(actor,current.line,versionId,Object.fromEntries(current.assets.map(a=>[a.id,a.available])));}catch{/* A notification failure never undoes a saved file or changes its owner decision. */}
}
export const PUT=(req:Request)=>boundary(req,async()=>{
  sameOrigin(req);linkGate(req,null);const url=new URL(req.url),projectId=text(url.searchParams.get('project_id'),'project_id',120),mode=reviewMode(req),finalize=url.searchParams.get('finalize')==='1';
  await personWrites(req,projectId,'upload');
  if(deliveredOf(projectId)) throw new RuleError(423,DELIVERED_SAYS);
  if(url.searchParams.has('finalize')&&!finalize) throw new RuleError(400,'Unknown upload request');
  if(req.headers.get('X-TSDPL-Mode')!==mode)throw new RuleError(409,'Review workspace changed. Reload before uploading.');
  const data=await readLine(projectId,mode);
  // The row that makes uploaded bytes count is written under the same rollout stage that allowed the upload to start.
  const fence=rolloutFence(data.rollout);
  if(url.searchParams.has('source_id')) {requireAction(data.rollout,mode,'record_source');
    // A producer Mac sends the bytes only of a 3D scene or guide its own token recorded.
    if(linked(req)){const sourceId=url.searchParams.get('source_id'),source=data.line.evidence?.records.find(r=>r.id===sourceId),why=linkSourceBytesRefusal(source,identity(req));if(why&&!await sourceOnWord(projectId,identity(req),source)) throw new RuleError(403,why);}
    return json(await uploadEvidenceFile(req,data.line,text(url.searchParams.get('source_id'),'Source ID',120),mode,fence,finalize));}
  requireAction(data.rollout,mode,'register');
  const assetId=text(url.searchParams.get('asset_id'),'asset_id',120),version=data.line.versions.find(version=>version.asset_id===assetId);if(!version) throw new RuleError(404,'Version not found in this project');
  // A producer Mac sends the bytes only of a file its own token placed.
  if(linked(req)&&version.created_by!==identity(req)) throw new RuleError(403,'This producer token did not place that file.');
  // Same-version retries target one deterministic object and must verify every
  // byte again. Even an ambiguous database receipt cannot create extra assets.
  const assetStore=storageFor(mode,projectId),key=assetStore.r2Prefix+projectId+'/'+assetId+'/sha256-'+version.hash;
  let stored:R2Object|null;
  if(finalize) {
    // On Vercel the bytes went straight to the private Blob store at this exact key. They count once they are read back with this version's SHA-256 and size.
    stored=await mediaStore().verify(key,{sha256:version.hash,size:version.size,contentType:version.mime}) as unknown as R2Object|null;
    if(!stored) throw new RuleError(422,'The uploaded file was not found, or it does not match the registered version. Upload the original file again.');
  } else {
    if(!req.body) throw new RuleError(400,'Choose the original file');const declared=Number(req.headers.get('content-length'));
    if(declared&&declared!==version.size) throw new RuleError(422,'The file size does not match this version. Choose the original file.');
    try {
      stored=await media().put(key,req.body as ReadableStream,{httpMetadata:{contentType:version.mime},sha256:Uint8Array.from(version.hash.match(/../g)!,pair=>parseInt(pair,16)).buffer,size:version.size} as R2PutOptions);
    } catch(error) {
      if(error instanceof Error&&/checksum|digest|hash|mismatch|length|bytes/i.test(error.message)) throw new RuleError(422,'This file does not match the registered version. Choose the original file.');
      throw error;
    }
  }
  if(!storedVersionMatches(stored,version)) throw new RuleError(422,'The complete original file was not verified. Retry that same file.');
  const changed=await database().prepare(`UPDATE ${assetStore.assets} SET r2_key=?,size=? WHERE id=? AND project_id=? AND expected_sha256=? AND expected_size=? AND stage_id LIKE ?${fence?' AND '+fence.sql:''}`).bind(key,version.size,assetId,projectId,version.hash,version.size,assetStore.assetPrefix+'%',...(fence?fence.binds:[])).run();
  if(!changed.meta.changes) throw new RuleError(409,'This upload no longer matches the saved version, or the rollout stage changed during the upload. Reload, then retry the same file.');
  if(mode==='pilot'){const actor=identity(req);after(()=>notifyVerifiedReview(projectId,version.id,actor));}
  return json({asset_id:assetId,available:true,duplicate:data.assets.find(asset=>asset.id===assetId)?.available===true});
});
