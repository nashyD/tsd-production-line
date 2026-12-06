import {z} from 'zod';
import {database,media,mediaStore} from '../../lib/db';
import {RuleError,type Line} from '../../lib/production-line/model';
import {sourceMime,sourceIsPlayable,evidenceKinds,kindAcceptsMime,sourceTimeBases,observationNeedsUncertainty,unsafeText,STEP_ID_SHAPE,type SourceEvidence,type HistoricalClaim,type SourceNote,type ProviderObservation} from '../../lib/production-line/evidence';

type Mode='pilot'|'validation';
const description=(max=2000)=>z.string().trim().min(1).max(max).refine(s=>!unsafeText(s,max),'Use a plain source description without URLs, local paths or access credentials');
const sourceText=description();
// A stable label for the exact external version being recorded, such as an
// import key. It is unique per commercial and can never be reused for other bytes.
const externalId=z.string().regex(/^[a-z0-9][a-z0-9._:-]{2,119}$/,'Use a lowercase external version ID of letters, digits, dot, underscore, colon or hyphen');
const amount={amount_minor:z.number().int().min(0).max(1e12),scale:z.number().int().min(0).max(6),unit:z.string().regex(/^[A-Z][A-Z0-9_]{1,19}$/)};
export const evidenceActions:ReadonlySet<unknown>=new Set(['record_source','record_source_claim','source_note','record_provider_observation']);
const identifier=z.string().uuid(),date=z.string().datetime({offset:true}),common={project_id:z.string(),mode:z.enum(['pilot','validation']),event_id:z.string(),expected_revision:z.number().int().nonnegative()};
const register=z.object({...common,action:z.literal('record_source'),kind:z.enum(evidenceKinds),name:z.string().trim().min(1).max(240).refine(s=>!/[\/\\\x00-\x1f]/.test(s),'Use only the original filename'),mime:z.string(),size_bytes:z.number().int().min(1).max(100*1024*1024),sha256:z.string().regex(/^[a-f0-9]{64}$/),source_time:date.nullable(),provenance:sourceText,limitations:sourceText,related_ids:z.array(identifier).max(20).default([]),supersedes:identifier.nullable().default(null),external_id:externalId.optional(),source_time_basis:z.enum(sourceTimeBases).optional()}).strict();
const claim=z.object({...common,action:z.literal('record_source_claim'),subject_id:identifier,receipt_id:identifier,reported_approver:sourceText,reported_at:date.nullable(),scopes:z.array(description(120)).min(1).max(20),exclusions:sourceText,external_id:externalId.optional(),verbatim:z.string().trim().min(1).max(2000).optional()}).strict();
const sourceNote=z.object({...common,action:z.literal('source_note'),source_id:identifier,hash:z.string().regex(/^[a-f0-9]{64}$/),text:z.string().trim().min(1).max(4000),at_ms:z.number().int().min(0).max(14400000).nullable(),reported_by:description(160).optional(),reported_at:date.optional(),origin_ref:description(200).optional(),external_id:externalId.optional()}).strict();
const observation=z.object({...common,action:z.literal('record_provider_observation'),external_id:externalId,provider:z.string().regex(/^[a-z0-9][a-z0-9._-]{1,59}$/),account_ref:description(160),job_id:z.string().regex(/^[A-Za-z0-9._:-]{1,160}$/).nullable(),what:description(400),state:z.enum(['completed','failed','running','unknown']),charge:z.object({...amount,confirmed:z.boolean()}).strict().nullable(),held:z.object(amount).strict().nullable(),uncertainty:sourceText.nullable(),observed_at:date,receipt_id:identifier,output_source_id:identifier.nullable().default(null),node_id:z.string().regex(STEP_ID_SHAPE,'Name the production step by its id').nullable().optional()}).strict();
function sourceFor(line:Line,id:string){const source=line.evidence?.records.find(s=>s.id===id);if(!source)throw new RuleError(404,'Source evidence not found in this project and workspace');return source;}
function sameBytes(object:R2Object|null,source:SourceEvidence){return !!object&&object.size===source.size&&!!object.checksums.sha256&&Array.from(new Uint8Array(object.checksums.sha256),b=>b.toString(16).padStart(2,'0')).join('')===source.hash;}
type SourceRow={id:string;r2_key:string|null;expected_sha256:string;expected_size:number};
async function rowFor(line:Line,id:string,mode:Mode){return database().prepare('SELECT id,r2_key,expected_sha256,expected_size FROM production_line_source_files WHERE id=? AND project_id=? AND mode=?').bind(id,line.project_id,mode).first<SourceRow>();}
export async function inspectEvidenceAssets(line:Line,mode:Mode){
  const records=line.evidence?.records||[],assets:Array<{id:string;available:boolean;storage_state:'ready'|'upload_needed'|'missing'|'integrity_error'|'unavailable';url:string|null}>=[];
  if(!records.length)return assets;
  let rows:SourceRow[];try{rows=(await database().prepare('SELECT id,r2_key,expected_sha256,expected_size FROM production_line_source_files WHERE project_id=? AND mode=?').bind(line.project_id,mode).all<SourceRow>()).results;}catch{return records.map(s=>({id:s.id,available:false,storage_state:'unavailable' as const,url:null}));}const map=new Map(rows.map(r=>[r.id,r]));
  // A store that looks up many objects at once does it in a few statements. If that fails, or the store cannot, each is looked up by
  // itself, so one object that cannot be read leaves only its own source unavailable.
  const keys=[...map.values()].flatMap(row=>row.r2_key?[row.r2_key]:[]),store=media() as unknown as {heads?:(keys:readonly string[])=>Promise<Map<string,R2Object>>};
  let objects:Map<string,R2Object>|null=null;if(keys.length&&typeof store.heads==='function')try{objects=await store.heads(keys);}catch{objects=null;}
  for(let i=0;i<records.length;i+=6)assets.push(...await Promise.all(records.slice(i,i+6).map(async source=>{
    const row=map.get(source.id);let object:R2Object|null;try{object=!row?.r2_key?null:objects?objects.get(row.r2_key)||null:await media().head(row.r2_key);}catch{return {id:source.id,available:false,storage_state:'unavailable',url:null} as const;}const available=!!row&&row.expected_sha256===source.hash&&row.expected_size===source.size&&sameBytes(object,source);
    const storage_state=available?'ready':!row?.r2_key?'upload_needed':!object?'missing':'integrity_error';
    return {id:source.id,available,storage_state,url:available?'/api/production-line?project_id='+encodeURIComponent(line.project_id)+'&source_id='+source.id+(mode==='validation'?'&validation=1':''):null} as const;
  })));
  return assets;
}
export function prepareEvidence(raw:Record<string,unknown>,line:Line,assets:Awaited<ReturnType<typeof inspectEvidenceAssets>>,mode:Mode,actor:string,now:string,eventId:string){
  const parsed=(raw.action==='record_source'?register:raw.action==='source_note'?sourceNote:raw.action==='record_provider_observation'?observation:claim).safeParse(raw);if(!parsed.success)throw new RuleError(400,parsed.error.issues.map(x=>x.path.join('.')+': '+x.message).join('; '));
  const action=parsed.data;line.evidence??={records:[],claims:[]};
  if(action.action==='record_source'){
    if(line.evidence.records.length>=300)throw new RuleError(422,'Export source history before extending intake capacity');
    if(!sourceMime(action.name)||sourceMime(action.name)!==action.mime)throw new RuleError(422,'Use an allowed original filename and its matching media type');
    if(!kindAcceptsMime(action.kind,action.mime))throw new RuleError(422,'This file type does not match the source role');
    if(action.external_id){const same=line.evidence.records.find(s=>s.external_id===action.external_id);if(same)throw new RuleError(409,same.hash===action.sha256&&same.size===action.size_bytes?'This external version is already recorded with these exact bytes.':'This external version ID is already recorded for different bytes. A changed file needs its own version ID.');}
    if(action.source_time&&Date.parse(action.source_time)>Date.parse(now)+300000)throw new RuleError(400,'A source timestamp cannot be in the future');
    const related_ids=[...new Set(action.related_ids)];for(const id of related_ids)sourceFor(line,id);
    if(action.supersedes){const old=sourceFor(line,action.supersedes);if(old.kind!==action.kind)throw new RuleError(422,'A correction must keep the same source role');}
    const source:SourceEvidence={id:crypto.randomUUID(),kind:action.kind,name:action.name,mime:action.mime,size:action.size_bytes,hash:action.sha256,source_time:action.source_time,provenance:action.provenance,limitations:action.limitations,related_ids,supersedes:action.supersedes,created_at:now,recorded_by:actor,...(action.external_id?{external_id:action.external_id}:{}),...(action.source_time_basis?{source_time_basis:action.source_time_basis}:{})};line.evidence.records.push(source);
    const nextRevision=line.revision+1,table=mode==='validation'?'production_line_validation':'production_lines';
    return {details:{source},result:{source_id:source.id},extra:(db:D1Database)=>[db.prepare(`INSERT INTO production_line_source_files (id,project_id,mode,expected_sha256,expected_size,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM ${table} WHERE project_id=? AND revision=? AND last_event_id=?)`).bind(source.id,line.project_id,mode,source.hash,source.size,now,line.project_id,nextRevision,eventId)]};
  }
  if(action.action==='source_note'){
    const source=sourceFor(line,action.source_id);if(source.hash!==action.hash)throw new RuleError(409,'Source identity changed. Reopen the exact file');
    if(!assets.find(a=>a.id===source.id)?.available)throw new RuleError(422,'Verify the source bytes before commenting');
    if(action.at_ms!==null&&!/^(video|audio)\//.test(source.mime))throw new RuleError(422,'Playback times apply only to audio or video sources');
    const notes=line.evidence.notes??=[];if(notes.length>=1000)throw new RuleError(422,'Export source notes before extending capacity');
    if(action.external_id&&notes.some(n=>n.external_id===action.external_id))throw new RuleError(409,'This external feedback record is already saved.');
    if(action.reported_at&&Date.parse(action.reported_at)>Date.parse(now)+300000)throw new RuleError(400,'Reported feedback cannot be in the future');
    const note:SourceNote={id:crypto.randomUUID(),source_id:source.id,hash:source.hash,text:action.text,at_ms:action.at_ms,created_at:now,created_by:actor,...(action.reported_by?{reported_by:action.reported_by}:{}),...(action.reported_at?{reported_at:action.reported_at}:{}),...(action.origin_ref?{origin_ref:action.origin_ref}:{}),...(action.external_id?{external_id:action.external_id}:{})};notes.push(note);return {details:{source_note:note,creates_review_decision:false},result:{source_note_id:note.id},extra:()=>[]};
  }
  if(action.action==='record_provider_observation'){
    const observations=line.evidence.provider_observations??=[];if(observations.length>=1000)throw new RuleError(422,'Export provider observations before extending capacity');
    if(observations.some(o=>o.external_id===action.external_id))throw new RuleError(409,'This provider observation is already recorded.');
    const receipt=sourceFor(line,action.receipt_id);if(receipt.kind!=='provider_receipt')throw new RuleError(422,'Bind the observation to the provider receipt document it was read from');
    if(!assets.find(a=>a.id===receipt.id)?.available)throw new RuleError(422,'Verify the provider receipt bytes first');
    // The job's output, when named, must be exact bytes this workspace holds, and cannot be the receipt itself.
    const output=action.output_source_id?sourceFor(line,action.output_source_id):null;
    if(output&&output.id===receipt.id)throw new RuleError(422,'The output of a job cannot be its own receipt document');
    if(output&&!assets.find(a=>a.id===output.id)?.available)throw new RuleError(422,'Verify the output file bytes first');
    if(Date.parse(action.observed_at)>Date.parse(now)+300000)throw new RuleError(400,'An observation cannot be in the future');
    // Anything not positively confirmed must say what is unknown, in words.
    if(observationNeedsUncertainty(action)&&!action.uncertainty)throw new RuleError(422,'State what is uncertain about this job or charge');
    const record:ProviderObservation={id:crypto.randomUUID(),external_id:action.external_id,provider:action.provider,account_ref:action.account_ref,job_id:action.job_id,what:action.what,state:action.state,charge:action.charge,held:action.held,uncertainty:action.uncertainty,observed_at:action.observed_at,receipt_id:receipt.id,receipt_hash:receipt.hash,output_source_id:output?.id||null,output_hash:output?.hash||null,...(action.node_id?{node_id:action.node_id}:{}),created_at:now,recorded_by:actor};observations.push(record);
    return {details:{provider_observation:record,creates_review_decision:false,creates_reservation:false,authorizes_spend:false},result:{observation_id:record.id},extra:()=>[]};
  }
  if(line.evidence.claims.length>=300)throw new RuleError(422,'Export reported approval history before extending capacity');
  if(action.external_id&&line.evidence.claims.some(c=>c.external_id===action.external_id))throw new RuleError(409,'This reported decision is already recorded.');
  const subject=sourceFor(line,action.subject_id),receipt=sourceFor(line,action.receipt_id);
  if(subject.id===receipt.id||receipt.kind!=='approval_receipt')throw new RuleError(422,'Select a separate supporting approval receipt');
  // The same bytes recorded twice cannot vouch for themselves.
  if(subject.hash===receipt.hash)throw new RuleError(422,'The receipt must be a different file from the one it is about');
  if(!assets.find(a=>a.id===subject.id)?.available||!assets.find(a=>a.id===receipt.id)?.available)throw new RuleError(422,'Verify the exact subject and supporting receipt bytes first');
  if(action.reported_at&&Date.parse(action.reported_at)>Date.parse(now)+300000)throw new RuleError(400,'A reported decision cannot be in the future');
  const evidence:HistoricalClaim={id:crypto.randomUUID(),subject_id:subject.id,receipt_id:receipt.id,subject_hash:subject.hash,receipt_hash:receipt.hash,reported_approver:action.reported_approver,reported_at:action.reported_at,scopes:[...new Set(action.scopes)],exclusions:action.exclusions,created_at:now,recorded_by:actor,...(action.external_id?{external_id:action.external_id}:{}),...(action.verbatim?{verbatim:action.verbatim}:{})};line.evidence.claims.push(evidence);
  return {details:{historical_claim:evidence,creates_review_decision:false},result:{claim_id:evidence.id},extra:()=>[]};
}
export async function readEvidenceFile(req:Request,line:Line,id:string,mode:Mode){
  const source=sourceFor(line,id),row=await rowFor(line,id,mode);if(!row?.r2_key)throw new RuleError(404,'Original source bytes have not been uploaded');
  // On Vercel the bytes are fetched straight from the private Blob store at a signed address that lasts ten minutes, once the source's identity holds.
  const signed=await mediaStore().readUrl(row.r2_key);
  if(signed){const known=await media().head(row.r2_key);if(!known||row.expected_sha256!==source.hash||row.expected_size!==source.size||!sameBytes(known,source))throw new RuleError(422,'Source bytes are missing or fail their exact identity check');return new Response(null,{status:302,headers:{Location:signed+(sourceIsPlayable(source.mime)?'':'&download=1'),'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});}
  const object=await media().get(row.r2_key,{range:req.headers});if(!object||row.expected_sha256!==source.hash||row.expected_size!==source.size||!sameBytes(object,source))throw new RuleError(422,'Source bytes are missing or fail their exact identity check');
  const playable=sourceIsPlayable(source.mime),headers=new Headers({'Content-Type':playable?source.mime:'application/octet-stream','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Content-Disposition':`${playable?'inline':'attachment'}; filename="${source.name.replace(/[^a-zA-Z0-9._ -]/g,'_')}"`,'Content-Security-Policy':"default-src 'none'; sandbox"});
  if(req.headers.has('Range')&&object.range&&'offset'in object.range){const offset=object.range.offset||0,length=object.range.length||object.size;headers.set('Content-Range',`bytes ${offset}-${offset+length-1}/${object.size}`);headers.set('Content-Length',String(length));return new Response(object.body,{status:206,headers});}
  headers.set('Content-Length',String(object.size));return new Response(object.body,{headers});
}
// finalize: on Vercel the bytes went straight to the private Blob store at this exact key, and they count once read back with the source's SHA-256 and size.
// Where a source file's bytes are kept: one key per source and SHA-256, so a retry writes the same object.
export const sourceKey=(mode:string,projectId:string,sourceId:string,hash:string)=>'production-line-sources/'+mode+'/'+projectId+'/'+sourceId+'/sha256-'+hash;
export async function uploadEvidenceFile(req:Request,line:Line,id:string,mode:Mode,fence:{sql:string;binds:(string|number)[]}|null=null,finalize=false){
  const source=sourceFor(line,id),row=await rowFor(line,id,mode);if(!row||row.expected_sha256!==source.hash||row.expected_size!==source.size)throw new RuleError(409,'Source registration does not match this workspace');
  const key=sourceKey(mode,line.project_id,source.id,source.hash);let object:R2Object|null;
  if(finalize){object=await mediaStore().verify(key,{sha256:source.hash,size:source.size,contentType:source.mime}) as unknown as R2Object|null;if(!object)throw new RuleError(422,'The uploaded source file was not found, or its bytes do not match. Upload the original file again.');}
  else{
  if(!req.body)throw new RuleError(400,'Choose the original source file');const declared=Number(req.headers.get('content-length'));if(declared&&declared!==source.size)throw new RuleError(422,'Original source byte count does not match');
  try{object=await media().put(key,req.body as ReadableStream,{httpMetadata:{contentType:source.mime},sha256:Uint8Array.from(source.hash.match(/../g)!,b=>parseInt(b,16)).buffer,size:source.size} as R2PutOptions);}catch(error){if(error instanceof Error&&/checksum|digest|hash|mismatch|length|bytes/i.test(error.message))throw new RuleError(422,'Wrong or incomplete source bytes. Retry the original file.');throw error;}
  }
  if(!sameBytes(object,source))throw new RuleError(422,'The full original source file was not verified');
  const result=await database().prepare('UPDATE production_line_source_files SET r2_key=? WHERE id=? AND project_id=? AND mode=? AND expected_sha256=? AND expected_size=?'+(fence?' AND '+fence.sql:'')).bind(key,id,line.project_id,mode,source.hash,source.size,...(fence?fence.binds:[])).run();if(!result.meta.changes)throw new RuleError(409,'The source record changed, or the rollout stage changed during the upload. Reload, then retry the same file.');return {source_id:id,available:true};
}
