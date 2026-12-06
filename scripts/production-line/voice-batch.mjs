// File-only batch protocol. No provider call, credential, browser connection or subprocess is started here.
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {renameOver} from './rename-over.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const stableId=value=>{const h=digest(value);return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20,32)].join('-');};
export function voicePayload(command,raw,flags,words){
 if(command==='voice-authorize'){
  if(flags.firsthand!==true||!flags['said-at']||!flags.session||words===undefined)throw new Error('Only the session that received the owner instruction firsthand may record it. Supply --firsthand, --his-words-file, --said-at and --session; never infer an approval.');
  return {...raw,session:flags.session,source:'firsthand_owner_chat',authorization:{...raw.authorization,his_words:words,said_at:flags['said-at'],firsthand:true}};
 }
 return raw;
}
// Create the local claim BEFORE exposing a fresh permit. A crash or another reader can only lose a permit, never reuse it.
export function claimVoicePermit(answer,claimFile,now=Date.now()){
 const permit=answer.result?.permit;
 if(!permit)return answer;
 const copy=structuredClone(answer),p=copy.result.permit;
 if(p.dispatch_once!==true||p.replayed||p.attempt?.state!=='uncertain'||!(Date.parse(p.attempt?.expires_at)>now)){p.dispatch_once=false;p.replayed=true;return copy;}
 try {fs.writeFileSync(claimFile,JSON.stringify({request_id:answer.request_id,attempt_id:p.attempt.id,claimed_at:new Date(now).toISOString(),instruction:'A claim is not proof of submission. Reconcile before retrying.'})+'\n',{flag:'wx',mode:0o600});}
 catch(error){if(error.code!=='EEXIST')throw error;p.dispatch_once=false;p.replayed=true;}
 return copy;
}
export async function voiceCommand(command,{flags,positionals},ctx){
 const {safeDir,projectOf,regular,inside,loadGate,usable,hashFile,voiceOperationSchema,voiceOwnerRequestSchema,limit,usage,say,EXIT}=ctx;
 const root=safeDir(flags.dir),project=projectOf(flags),source=regular(positionals[0],'The Voice request');
 if(fs.statSync(source).size>limit)throw usage('Voice requests are at most '+limit+' bytes');
 const raw=JSON.parse(fs.readFileSync(source,'utf8'));
 let words;
 if(command==='voice-authorize'){
  const file=regular(flags['his-words-file'],'The exact owner words file');if(fs.statSync(file).size>16000)throw usage('Owner words are at most 4000 characters');words=fs.readFileSync(file,'utf8');
 }
 let payload;try {payload=voicePayload(command,raw,flags,words);}catch(error){throw usage(error.message);}
 const parsed=(command==='voice-authorize'?voiceOwnerRequestSchema:voiceOperationSchema).safeParse(payload);
 if(!parsed.success)throw usage(parsed.error.issues.map(i=>i.path.join('.')+': '+i.message).join('; '));payload=parsed.data;
 if(payload.op==='begin'){
  const request=regular(flags['provider-request'],'The exact provider request JSON');if(fs.statSync(request).size>limit)throw usage('Provider request is too large');
  if((await hashFile(request)).sha256!==payload.request_sha256)throw usage('The provider request bytes differ from the authorized request hash');
 }
 if(payload.op==='receipt'){
  const receipt=regular(flags['evidence-file'],'The saved provider receipt');if(fs.statSync(receipt).size>1024*1024)throw usage('Provider receipt evidence is at most 1 MiB');
  if((await hashFile(receipt)).sha256!==payload.receipt.receipt_sha256)throw usage('The receipt evidence differs from the recorded receipt hash');
  if(payload.receipt.outcome==='succeeded'&&(await hashFile(regular(flags['output-file'],'The exact provider output'))).sha256!==payload.receipt.output_sha256)throw usage('The output bytes differ from the successful receipt');
 }
 const seen=usable(await loadGate(root),project);if(seen.problem){say(seen.problem);return seen.code;}
 if(seen.file.stage!=='review')throw usage('Voice batches require the real project at review');
 const owner=command==='voice-authorize',prefix=owner?'voiceauthorize-':'voicebatch-',request_id=flags['request-id']||(payload.op==='status'?randomUUID():stableId({project,payload}));
 if(!UUID.test(request_id))throw usage('--request-id must be a lowercase UUID');
 const request={format:'tsdpl-voice-batch-request.v1',request_id,project_id:project,created_at:new Date().toISOString(),payload};
 fs.mkdirSync(inside(root,'requests'),{recursive:true});fs.mkdirSync(inside(root,'tmp'),{recursive:true});fs.mkdirSync(inside(root,'voice-attempts'),{recursive:true});
 const destination=inside(root,'requests',prefix+request_id+'.json'),answerFile=inside(root,'requests',prefix+request_id+'.answer.json');
 if(fs.existsSync(destination)){
  const old=JSON.parse(fs.readFileSync(destination,'utf8'));if(digest(old.payload)!==digest(payload)||old.project_id!==project)throw usage('Request ID already names another Voice request');
 }else if(!fs.existsSync(answerFile)){
  const tmp=inside(root,'tmp',randomUUID()+'.json');fs.writeFileSync(tmp,JSON.stringify(request)+'\n',{flag:'wx',mode:0o600});renameOver(tmp,destination);
 }
 const timeout=flags.timeout===undefined?90:Number(flags.timeout),poll=flags.poll===undefined?1:Number(flags.poll);
 if(!Number.isFinite(timeout)||timeout<0||timeout>120||!Number.isFinite(poll)||poll<0.1||poll>10)throw usage('Use --timeout 0..120 seconds and --poll 0.1..10 seconds');
 process.stderr.write('Voice request '+request_id+' · waiting for the authenticated relay\n');
 const deadline=Date.now()+timeout*1000;
 for(;;){
  if(fs.existsSync(answerFile)){
   const stat=fs.lstatSync(answerFile);if(!stat.isFile()||stat.size>1024*1024)throw usage('The Voice answer is not a bounded regular file');
   let answer=JSON.parse(fs.readFileSync(answerFile,'utf8'));
   if(answer.format!=='tsdpl-voice-batch-answer.v1'||answer.request_id!==request_id||answer.project_id!==project)throw usage('The relay answer belongs to another request');
   const attempt=answer.result?.permit?.attempt;
   if(attempt)answer=claimVoicePermit(answer,inside(root,'voice-attempts',digest({project,batch:answer.result.batch?.plan?.batch_id,attempt:attempt.id})+'.json'));
   say(JSON.stringify(answer,null,2));
   if(answer.status!=='saved')return EXIT.refused;
   return payload.op==='begin'&&answer.result?.permit?.dispatch_once!==true?EXIT.refused:EXIT.ok;
  }
  if(Date.now()>=deadline){say('No answer. Keep request '+request_id+' and reconcile its receipt; do not submit or create a replacement attempt.');return EXIT.no_gate;}
  await new Promise(resolve=>setTimeout(resolve,Math.min(poll*1000,Math.max(1,deadline-Date.now()))));
 }
}
