// The stored sources of one commercial, as a session may read them: tsdpl/sources.json, which the relay writes beside GATE.json and which nothing else
// writes. It is a hint for the session's own tool. The Site checks every binding again when an offer is placed (producerBindingRefusals), so a stale
// or edited file can only lead to a refusal, never to a passing offer. It carries no bytes, no paths and no evidence words: only what binds a file to a record.
import {unsafeText} from './evidence';
import type {Line} from './model';

export const SOURCES_FORMAT='tsdpl-sources.v1';
export const SOURCES_LIMIT=1000;
export type SourceRow={id:string;external_id:string|null;kind:string;mime:string;sha256:string;size:number;related_ids:string[];supersedes:string|null;available:boolean};
export type SourcesFile={format:typeof SOURCES_FORMAT;project_id:string;line_revision:number;server_time:string;read_at?:string;sources:SourceRow[]};

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,SHA=/^[a-f0-9]{64}$/,KIND=/^[a-z_]{1,40}$/,MIME=/^[a-z0-9.+-]{1,60}\/[a-z0-9.+-]{1,80}$/i;
const isObj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const isTime=(v:unknown):v is string=>typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v));
// An external id is a label the producer chose. It is shown only where it is plain: no control characters, no markup, no link, path or credential.
const plainLabel=(v:unknown):string|null=>typeof v==='string'&&v.length>0&&v.length<=200&&!/[\p{C}\u2028\u2029<>]/u.test(v)&&!unsafeText(v,200)?v:null;

// The Site's side: one row per record of this commercial, with whether its stored bytes can be read now.
export function sourcesFor(projectId:string,line:Line,sourceAssets:{id:string;available:boolean}[],serverTime:string):SourcesFile{
 const available=new Map(sourceAssets.map(a=>[a.id,a.available===true]));
 const rows=(line.evidence?.records||[]).slice(0,SOURCES_LIMIT).flatMap((r):SourceRow[]=>UUID.test(r.id)&&SHA.test(r.hash)?[{
  id:r.id,external_id:plainLabel(r.external_id),kind:r.kind,mime:r.mime,sha256:r.hash,size:r.size,
  related_ids:(r.related_ids||[]).filter(x=>UUID.test(x)),supersedes:r.supersedes&&UUID.test(r.supersedes)?r.supersedes:null,available:available.get(r.id)===true,
 }]:[]);
 return {format:SOURCES_FORMAT,project_id:projectId,line_revision:line.revision,server_time:serverTime,sources:rows};
}

// The relay's and the tool's side: the file read strictly. Anything unexpected makes it no file at all, never a partial one.
export function readSources(raw:unknown,projectId:string):SourcesFile|null{
 if(!isObj(raw)||raw.format!==SOURCES_FORMAT||raw.project_id!==projectId||typeof raw.line_revision!=='number'||!Number.isSafeInteger(raw.line_revision)||raw.line_revision<0||!isTime(raw.server_time))return null;
 if(raw.read_at!==undefined&&!isTime(raw.read_at))return null;
 const keys=Object.keys(raw).sort().join(',');if(keys!=='format,line_revision,project_id,server_time,sources'&&keys!=='format,line_revision,project_id,read_at,server_time,sources')return null;
 if(!Array.isArray(raw.sources)||raw.sources.length>SOURCES_LIMIT)return null;
 const rows:SourceRow[]=[];
 for(const r of raw.sources){
  if(!isObj(r)||Object.keys(r).sort().join(',')!=='available,external_id,id,kind,mime,related_ids,sha256,size,supersedes')return null;
  if(typeof r.id!=='string'||!UUID.test(r.id)||typeof r.sha256!=='string'||!SHA.test(r.sha256)||typeof r.kind!=='string'||!KIND.test(r.kind)||typeof r.mime!=='string'||!MIME.test(r.mime))return null;
  if(typeof r.size!=='number'||!Number.isSafeInteger(r.size)||r.size<0||typeof r.available!=='boolean')return null;
  if(r.external_id!==null&&plainLabel(r.external_id)===null)return null;
  if(r.supersedes!==null&&(typeof r.supersedes!=='string'||!UUID.test(r.supersedes)))return null;
  if(!Array.isArray(r.related_ids)||r.related_ids.length>50||r.related_ids.some(x=>typeof x!=='string'||!UUID.test(x)))return null;
  rows.push({id:r.id,external_id:r.external_id as string|null,kind:r.kind,mime:r.mime,sha256:r.sha256,size:r.size,related_ids:[...r.related_ids as string[]],supersedes:r.supersedes as string|null,available:r.available});
 }
 if(new Set(rows.map(r=>r.id)).size!==rows.length)return null;
 return {format:SOURCES_FORMAT,project_id:projectId,line_revision:raw.line_revision,server_time:raw.server_time,...(raw.read_at!==undefined?{read_at:raw.read_at as string}:{}),sources:rows};
}

// Which stored guide and scene a session's files are. Candidates are stored, available records of the right kind with exactly that hash. A guide that
// corrects an earlier one may carry the same bytes, so among guides the one whose related_ids name the scene and that nothing supersedes is chosen. More
// than one left is refused with both named; none is refused as not stored yet. A guide with no scene named is resolved alone only when one guide matches.
export type Binding={source_id:string;sha256:string};
export function resolveGuideAndScene(file:SourcesFile,want:{guide?:string;scene?:string}):{guide?:Binding;scene?:Binding;refusals:string[]}{
 const refusals:string[]=[],live=file.sources.filter(r=>r.available),superseded=new Set(file.sources.map(r=>r.supersedes).filter((x):x is string=>!!x));
 const label=(r:SourceRow)=>r.id+(r.external_id?' ('+r.external_id+')':'');
 let scene:SourceRow|undefined,guide:SourceRow|undefined;
 if(want.scene){
  const found=live.filter(r=>r.kind==='scene_project'&&r.sha256===want.scene);
  if(!found.length)refusals.push(file.sources.some(r=>r.kind==='scene_project'&&r.sha256===want.scene)?'The scene file is stored, but its bytes cannot be read on the Site right now':'The scene file is not stored yet. Hand it off with its guides and wait until sources.json lists it');
  else if(found.length>1)refusals.push('More than one stored scene has these bytes: '+found.map(label).join(', ')+'. Name the scene by its source id');
  else scene=found[0];
 }
 if(want.guide){
  let found=live.filter(r=>r.kind==='structural_guide'&&r.sha256===want.guide);
  if(scene)found=found.filter(r=>r.related_ids.includes(scene!.id));
  if(found.length>1)found=found.filter(r=>!superseded.has(r.id));
  if(!found.length)refusals.push(scene&&live.some(r=>r.kind==='structural_guide'&&r.sha256===want.guide)?'The guide file is stored, but no stored copy of it is linked to that scene':file.sources.some(r=>r.kind==='structural_guide'&&r.sha256===want.guide)?'The guide file is stored, but its bytes cannot be read on the Site right now':'The guide file is not stored yet. Hand it off with its scene and wait until sources.json lists it');
  else if(found.length>1)refusals.push('More than one stored guide has these bytes: '+found.map(label).join(', ')+'. Name the guide by its source id');
  else guide=found[0];
 }
 return {...(guide?{guide:{source_id:guide.id,sha256:guide.sha256}}:{}),...(scene?{scene:{source_id:scene.id,sha256:scene.sha256}}:{}),refusals};
}
