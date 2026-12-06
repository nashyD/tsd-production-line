// The one place a plan is built from a manifest of intent. The producer names each file, its role and what is known
// about it; this module reads the actual bytes and computes every size, hash, media type and duration itself, so no
// identity value is ever typed by hand. build-plan.mjs and handoff.mjs both use it, so there is one set of rules.
// It reads files and returns a plan. It never contacts a server or a provider.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {importTs} from './load-ts.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
export const {planErrors,buildSteps,summarize,canonicalPlanText,planCode,planLeaks,readyProblems,HANDOFF}=await importTs(path.join(root,'lib/production-line/import-plan.ts'));
const {sourceMime}=await importTs(path.join(root,'lib/production-line/evidence.ts'));
const LIMIT=100*1024*1024;
// Text that looks like a key, token or password blocks the file. Redact a copy and list that instead.
const SECRET=/(?:\bsk-[A-Za-z0-9_-]{16}|\b(?:sk|rk)_(?=[A-Za-z0-9_]{0,60}\d)[A-Za-z0-9_]{20}|\bwhsec_[A-Za-z0-9]{16}|\bya29\.[A-Za-z0-9_-]{20}|\bgithub_pat_[A-Za-z0-9_]{20}|\bglpat-[A-Za-z0-9_-]{20}|\b(?:npm|hf)_[A-Za-z0-9]{30}|\bAIza[0-9A-Za-z_-]{20}|\bgh[pousr]_[A-Za-z0-9]{20}|\b(?:xox[abeoprs]|xapp)-[A-Za-z0-9-]{10}|\bAKIA[0-9A-Z]{16}|(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{20,8000}\.[A-Za-z0-9_-]{10}|Bearer\s+[A-Za-z0-9._~+\/-]{20}|-----BEGIN [A-Z ]{0,40}PRIVATE KEY-----|["']?(?<![A-Za-z0-9])(?:[A-Za-z0-9]{1,30}_){0,4}(?:api[_-]?key|secret(?:[_-]?(?:access[_-]?)?key)?|password|passwd|access[_-]?token|refresh[_-]?token|auth[_-]?token)["']?\s{0,8}[:=]\s{0,8}(?:["'][^\s"']{12}|(?=[^\s"']{0,60}[0-9_\-+\/=])[^\s"']{12}))/i;
// Opt-out, so a document type accepted later is scanned by default.
const isText=mime=>!/^(?:image|video|audio)\/|^application\/(?:pdf|octet-stream)$/.test(mime);
const slug=text=>String(text).toLowerCase().replace(/[^a-z0-9._-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80);
// What a file's own name and bytes rule out, whatever a plan says about it, or null. The builder applies it to every file it reads and the hand-off
// tool applies it again to every copy it makes, so a plan that was edited or typed by hand cannot carry out what the builder would have held back.
// read is called only for a file whose type is text.
export function bytesProblem(name,read) {
  const mime=sourceMime(name);
  return !mime?'Extension is not accepted; export a copy in an accepted format':isText(mime)&&SECRET.test(read().toString('utf8'))?'Contains a credential-like string; list a redacted copy instead':null;
}
function probeDuration(file) {
  const out=spawnSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',file],{encoding:'utf8'});
  const seconds=out.status===0?Number(out.stdout.trim()):NaN;return Number.isFinite(seconds)&&seconds>0?Math.round(seconds*1000):null;
}
function minor(amount) {
  // Amounts arrive as decimal text or numbers and leave as whole minor units.
  const text=String(amount),match=/^(\d+)(?:\.(\d{1,6}))?$/.exec(text);if(!match) throw new Error('Amount is not a plain non-negative decimal: '+text);
  const scale=Math.max(2,(match[2]||'').length);return {amount_minor:Number(match[1]+(match[2]||'').padEnd(scale,'0')),scale};
}
// SHA-256 of a file read in pieces, so a large file is never held whole.
export function hashFile(file) {
  const hash=createHash('sha256'),handle=fs.openSync(file,'r'),piece=Buffer.allocUnsafe(4*1024*1024);
  try {for(let read=fs.readSync(handle,piece,0,piece.length,null);read>0;read=fs.readSync(handle,piece,0,piece.length,null)) hash.update(piece.subarray(0,read));} finally {fs.closeSync(handle);}
  return hash.digest('hex');
}
// Throws with a plain message when the manifest cannot become a plan: a repeated label, a reference to an unknown label, or a plan the importer would reject outright.
export function buildPlan(intent,base) {
  const project=intent.project_id,labels=new Map(),files=[];
  for(const item of intent.files||[]) {
    const file=path.isAbsolute(item.path)?item.path:path.join(base,item.path),name=path.basename(file),label=slug(item.label||name),mime=sourceMime(name);
    const entry={external_id:'',path:file,name,mime,size_bytes:0,sha256:'',duration_ms:null,kind:item.kind,tier:item.tier||1,source_time:item.source_time??null,source_time_basis:item.source_time_basis||(item.source_time?'manifest_record':'unknown'),provenance:item.provenance,limitations:item.limitations,supersedes_external_id:item.supersedes||null,related_external_ids:item.related||[],manifest_hash_match:null,bytes_verified:false,blocked_reason:item.blocked_reason||null};
    if(!fs.existsSync(file)||!fs.statSync(file).isFile()) {entry.blocked_reason??='Original bytes were not found on disk';entry.external_id=project+':'+label+':missing';}
    else {
      const stat=fs.statSync(file);entry.size_bytes=stat.size;
      if(stat.size>LIMIT) {entry.blocked_reason??='File is larger than the 100 MB source limit';entry.external_id=project+':'+label+':toolarge';}
      else {
        const bytes=fs.readFileSync(file);entry.sha256=createHash('sha256').update(bytes).digest('hex');entry.bytes_verified=true;entry.external_id=project+':'+label+':'+entry.sha256.slice(0,8);
        if(item.source_time===undefined) {entry.source_time=stat.mtime.toISOString().replace(/\.\d{3}Z$/,'Z');entry.source_time_basis='file_mtime';}
        if(item.expect_sha256) {entry.manifest_hash_match=item.expect_sha256.toLowerCase()===entry.sha256;if(!entry.manifest_hash_match) entry.blocked_reason??='Bytes on disk do not match the hash recorded by the production ('+item.expect_sha256.slice(0,12)+'…)';}
        const own=bytesProblem(name,()=>bytes);if(own) entry.blocked_reason??=own;
        if(/^(video|audio)\//.test(mime)) entry.duration_ms=probeDuration(file);
      }
    }
    if(labels.has(label)) throw new Error('Duplicate label '+label);
    labels.set(label,entry.external_id);files.push(entry);
  }
  const ref=(label,what)=>{if(label==null) return null;const id=labels.get(slug(label));if(!id) throw new Error(what+' refers to unknown label '+label);return id;};
  for(const entry of files) {entry.supersedes_external_id=ref(entry.supersedes_external_id,entry.name);entry.related_external_ids=entry.related_external_ids.map(label=>ref(label,entry.name));}
  const plan={schema_version:2,project_id:project,observed_at:intent.observed_at||new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),current_claude_session:intent.current_claude_session||null,current_manifest_paths:intent.current_manifest_paths||[],owner:intent.owner||null,live_baseline_revision:null,files,
    human_receipts:(intent.human_receipts||[]).map(item=>({external_id:project+':hr:'+slug(item.label),subject_external_id:ref(item.subject,'Reported decision '+item.label),receipt_external_id:ref(item.receipt,'Reported decision '+item.label),reported_approver:item.reported_approver,reported_at:item.reported_at??null,verbatim:item.verbatim??'',scopes:item.scopes||[],exclusions:item.exclusions,confidence:item.confidence,blocked_reason:item.blocked_reason||null})),
    feedback:(intent.feedback||[]).map(item=>({external_id:project+':fb:'+slug(item.label),subject_external_id:ref(item.subject,'Feedback '+item.label),reported_by:item.reported_by,reported_at:item.reported_at??null,verbatim:item.verbatim??'',at_ms:item.at_ms??null,status:item.status||'unresolved',origin_ref:item.origin_ref||null,recorded_in:item.recorded_in||null,blocked_reason:item.blocked_reason||null})),
    provider_observations:(intent.provider_observations||[]).map(item=>{const amount=part=>part?{...minor(part.amount),unit:part.unit}:null,charge=item.charge?{...amount(item.charge),confirmed:item.charge.confirmed===true}:null;
      return {external_id:project+':job:'+slug(item.label||item.job_id),provider:item.provider,account_ref:item.account_ref,job_id:item.job_id==null?null:String(item.job_id),what:item.what,state:item.state,charge,held:amount(item.held),uncertainty:item.uncertainty||null,observed_at:item.observed_at,receipt_external_id:ref(item.receipt,'Provider observation '+(item.label||item.job_id)),output_external_id:ref(item.output,'Provider observation '+(item.label||item.job_id)),...(item.node_id?{node_id:item.node_id}:{}),blocked_reason:item.blocked_reason||null};}),
    unresolved_conflicts:intent.unresolved_conflicts||[],open_human_gates:intent.open_human_gates||[],next_action_stated_by_session:intent.next_action_stated_by_session||null,rollout_enabled:false};
  const errors=planErrors(plan,project);if(errors.length) throw new Error('Plan rejected:\n- '+errors.join('\n- '));
  return plan;
}
// What the importer would do with a plan in an empty commercial: which items are new and which are blocked, with reasons.
export const offlineSteps=plan=>buildSteps(plan,{line:{project_id:plan.project_id,revision:0},source_assets:[]});
