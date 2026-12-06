import {z} from 'zod';
import type {Line,Version} from './model';
import type {SourceEvidence} from './evidence';

export const PREVIEW_LIMITS={manifest:64*1024,model:48*1024*1024,audio:16*1024*1024,nodes:20000} as const;
const hash=z.string().regex(/^[a-f0-9]{64}$/),id=z.string().uuid();
const identity=z.object({sha256:hash,size:z.number().int().positive()}).strict();
export const scenePreviewSchema=z.object({
 schema_version:z.literal(1),purpose:z.literal('interactive-preview'),project_id:z.string().min(1).max(120),
 revision:z.string().regex(/^[a-zA-Z0-9._-]{1,60}$/),scene_version:z.object({id,sha256:hash}).strict(),
 master:identity,model:identity.extend({size:z.number().int().positive().max(PREVIEW_LIMITS.model)}),
 timing:z.object({fps_num:z.number().int().positive().max(120000),fps_den:z.number().int().positive().max(10000),first_frame:z.number().int().min(0),last_frame:z.number().int().min(0),animation_start_seconds:z.number().finite().min(0)}).strict(),
 camera:z.object({name:z.string().min(1).max(200),aspect_ratio:z.number().finite().min(.1).max(10)}).strict(),
 display:z.object({exposure:z.number().finite().min(.0001).max(16)}).strict().default({exposure:1}),
 animations:z.array(z.string().min(1).max(200)).min(1).max(128),
 narration:z.object({version_id:id,sha256:hash,size:z.number().int().positive().max(PREVIEW_LIMITS.audio),offset_seconds:z.number().finite().min(-14400).max(14400),duration_seconds:z.number().finite().positive().max(14400)}).strict().nullable(),
 limitations:z.string().min(1).max(1000),
}).strict().superRefine((m,ctx)=>{
 const fps=m.timing.fps_num/m.timing.fps_den,frames=m.timing.last_frame-m.timing.first_frame+1;
 if(fps<1||fps>120||frames<1||frames/fps>600)ctx.addIssue({code:'custom',message:'Preview timing must describe 1–120 fps and at most ten minutes.'});
 if(new Set(m.animations).size!==m.animations.length)ctx.addIssue({code:'custom',message:'Animation names must be unique.'});
});
export type ScenePreviewManifest=z.infer<typeof scenePreviewSchema>;
export type PreviewSource={record:SourceEvidence;url:string};
export type ResolvedScenePreview={manifest:ScenePreviewManifest;model:PreviewSource;master:SourceEvidence;narration:{version:Version;url:string}|null};
export const previewDuration=(m:ScenePreviewManifest)=>(m.timing.last_frame-m.timing.first_frame+1)*m.timing.fps_den/m.timing.fps_num;
export const previewFrame=(m:ScenePreviewManifest,time:number)=>Math.min(m.timing.last_frame,m.timing.first_frame+Math.floor(Math.max(0,time)*m.timing.fps_num/m.timing.fps_den+1e-7));
export function previewManifests(line:Line,version:Version){
 return (line.evidence?.records||[]).filter(s=>s.kind==='qa_report'&&s.mime==='application/json'&&s.size<=PREVIEW_LIMITS.manifest&&s.external_id?.startsWith('scene-preview:'+version.id+':')).slice().reverse();
}
export function privatePreviewUrl(project:string,mode:'pilot'|'validation',key:'source_id'|'asset_id',value:string){
 return '/api/production-line?'+new URLSearchParams({project_id:project,[key]:value,...(mode==='validation'?{validation:'1'}:{})});
}
export function resolveScenePreview(raw:unknown,line:Line,version:Version,mode:'pilot'|'validation',availableSources:ReadonlySet<string>,availableAssets:ReadonlySet<string>):ResolvedScenePreview{
 const result=scenePreviewSchema.safeParse(raw);
 if(!result.success)throw new Error('The preview manifest has invalid or unsupported timing or metadata.');
 const m=result.data;
 if(m.project_id!==line.project_id||version.node_id!=='scene'||m.scene_version.id!==version.id||m.scene_version.sha256!==version.hash)throw new Error('This preview belongs to a different scene version.');
 const source=(ref:{sha256:string;size:number},mimes:string[])=>{
  const record=line.evidence?.records.find(s=>s.kind==='scene_project'&&s.hash===ref.sha256&&s.size===ref.size&&mimes.includes(s.mime)&&availableSources.has(s.id));
  if(!record)throw new Error('The exact private scene source is unavailable.');
  return record;
 };
 const master=source(m.master,['application/octet-stream']);
 if(!master.name.toLowerCase().endsWith('.blend'))throw new Error('An authoritative Blender source is required.');
 const model=source(m.model,['model/gltf-binary','model/gltf+json']);
 let narration:ResolvedScenePreview['narration']=null;
 if(m.narration){
  const n=m.narration,v=line.versions.find(v=>v.id===n.version_id&&v.node_id==='voice'&&v.hash===n.sha256&&v.size===n.size&&v.mime.startsWith('audio/'));
  if(!v||!availableAssets.has(v.asset_id))throw new Error('The exact approved narration is unavailable.');
  const latest=new Map<string,string>();
  for(const d of line.decisions)if(d.version_id===v.id&&d.hash===v.hash&&!d.undone_at&&(!d.relayed||d.decision==='changes_requested'))for(const scope of d.scopes)latest.set(scope,d.decision);
  if(!['voice','pronunciation','performance'].every(s=>latest.get(s)==='approved'))throw new Error('This narration version is awaiting approval or its approval was taken back.');
  if(v.duration_ms===null||Math.abs(v.duration_ms/1000-n.duration_seconds)>.05)throw new Error('Narration duration differs from its approved version.');
  narration={version:v,url:privatePreviewUrl(line.project_id,mode,'asset_id',v.asset_id)};
 }
 return {manifest:m,master,model:{record:model,url:privatePreviewUrl(line.project_id,mode,'source_id',model.id)},narration};
}

// Read bounded exact bytes through the same authenticated route as existing review media.
export async function readPreviewBytes(url:string,expected:{size:number;sha256:string},limit:number,signal:AbortSignal):Promise<ArrayBuffer>{
 if(expected.size>limit||!url.startsWith('/api/production-line?'))throw new Error('Unsupported private preview resource.');
 const response=await fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'error',signal});
 if(!response.ok||!response.body)throw new Error('The private preview file could not be loaded.');
 const declared=response.headers.get('content-length');
 if(declared!==null&&Number(declared)!==expected.size)throw new Error('Preview byte count changed.');
 const bytes=new Uint8Array(expected.size),reader=response.body.getReader();let offset=0;
 try {for(;;){const part=await reader.read();if(part.done)break;if(offset+part.value.length>expected.size)throw new Error('Preview exceeded its byte limit.');bytes.set(part.value,offset);offset+=part.value.length;}}
 finally {await reader.cancel().catch(()=>{});}
 if(offset!==expected.size)throw new Error('Preview download was incomplete.');
 const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(actual!==expected.sha256)throw new Error('Preview integrity check failed.');
 if(signal.aborted)throw new DOMException('Preview closed','AbortError');
 return bytes.buffer;
}

// GLTFLoader is never allowed to discover network dependencies. Export embedded GLB/glTF.
export function inspectEmbeddedGltf(bytes:ArrayBuffer){
 const view=new DataView(bytes);let json:string;
 if(bytes.byteLength>=12&&view.getUint32(0,true)===0x46546c67){
  if(view.getUint32(4,true)!==2||view.getUint32(8,true)!==bytes.byteLength||bytes.byteLength<20||view.getUint32(16,true)!==0x4e4f534a)throw new Error('Invalid GLB header.');
  const length=view.getUint32(12,true);if(length>bytes.byteLength-20)throw new Error('Invalid GLB metadata.');
  json=new TextDecoder().decode(bytes.slice(20,20+length));
 }else json=new TextDecoder().decode(bytes);
 const gltf=JSON.parse(json);
 if(!gltf||gltf.asset?.version!=='2.0'||!Array.isArray(gltf.nodes)||gltf.nodes.length>PREVIEW_LIMITS.nodes)throw new Error('Unsupported or oversized glTF scene.');
 const scan=(value:unknown):void=>{if(!value||typeof value!=='object')return;for(const [key,item]of Object.entries(value)){if(key==='uri'&&(typeof item!=='string'||!/^data:(?:application\/(?:octet-stream|gltf-buffer)|image\/(?:png|jpeg|webp));base64,[A-Za-z0-9+/=]+$/.test(item)))throw new Error('Export a self-contained scene with embedded buffers and textures.');scan(item);}};
 scan(gltf);return gltf;
}
