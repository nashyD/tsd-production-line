// THE FINAL'S BIND ON ITS OWN PAGE.
// A final offered with its assembly is confirmed with one tap of his: the assembly is saved, then this exact export is bound to it, both under
// his name. The same tap is made from the review bar and from Tools, Final cut. Import-free, so the suite loads it as it is.
type Spec={label:string;width:number;height:number;fps:number;duration_ms:number;container:string;loudness_milli_lufs:number;[key:string]:unknown};
type Item={node_id:string;version_id:string|null;start_ms:number;trim_in_ms:number;duration_ms:number;transition_ms:number;gain_milli_db:number;placeholder?:boolean};
export type Proposed={spec:Spec;items:Item[];provenance:string};
type Manifest={id:string;hash:string;spec:Spec;items:Item[];provenance:string};
export type BindLine={project_id:string;revision:number;current:Record<string,string>;versions:{id:string;node_id:string;number:number}[];candidates?:Record<string,unknown>;final_cuts?:{manifests:Manifest[];current_manifest:string|null;candidates:{version_id:string;manifest_id:string;manifest_hash:string}[]}|null};
// again: asked after a revision conflict and a fresh read. It answers with the same request to send once more, or with the sentence that says what moved.
export type Again=(fresh:{line:BindLine})=>Record<string,unknown>|string;
export type Save<T extends {line?:BindLine}>=(payload:Record<string,unknown>,said:string,again:Again)=>Promise<T|null>;

const ITEM_KEYS=['node_id','version_id','start_ms','trim_in_ms','duration_ms','transition_ms','gain_milli_db'] as const;
const currentManifest=(line:BindLine)=>line.final_cuts?.manifests.find(m=>m.id===line.final_cuts?.current_manifest)||null;
const boundOf=(line:BindLine,versionId:string)=>line.final_cuts?.candidates.find(c=>c.version_id===versionId)||null;

// The assembly sent with this export, while it is the current final and nothing is bound to it yet.
export function proposedAssembly(line:BindLine,versionId:string):Proposed|null{
 if(line.current.final!==versionId||boundOf(line,versionId))return null;
 const record=line.candidates?.[versionId] as {assembly?:Proposed}|undefined;return record?.assembly||null;
}
// Whether a saved assembly is the one sent: the same delivery settings, the same items in the same order, and the same words on where it came from.
export function sameAssembly(m:Manifest|null|undefined,p:Proposed):boolean{
 if(!m||m.provenance!==p.provenance||m.items.length!==p.items.length)return false;
 if(Object.keys(p.spec).length!==Object.keys(m.spec).length||Object.keys(p.spec).some(key=>m.spec[key]!==p.spec[key]))return false;
 return p.items.every((item,i)=>!m.items[i].placeholder&&ITEM_KEYS.every(key=>m.items[i][key]===item[key]));
}
// One line saying what was sent, in the bar's words: "1080 × 1920 · 24 fps · 32 s · MP4 · 6 items". Each figure is kept whole on a phone, where the line wraps.
export function assemblyWords(p:Proposed):string{
 const whole=(text:string)=>text.replace(/ /g,'\u00a0');
 return [whole(p.spec.width+' × '+p.spec.height),whole(p.spec.fps+' fps'),whole(p.spec.duration_ms/1000+' s'),p.spec.container==='video/mp4'?'MP4':'WebM',whole(p.items.length+' item'+(p.items.length===1?'':'s'))].join(' · ');
}
// What moved under a bind, said in the bar's words. Nothing here is sent: the same request goes once more only when this says nothing.
export function bindMoved(fresh:BindLine,versionId:string,manifest:{id:string;hash:string}|null):string{
 const now=fresh.current.final;
 if(now!==versionId){const v=fresh.versions.find(x=>x.id===now);return v?'Not saved. A new export, v'+v.number+', arrived. Watch it before approving.':'Not saved. This export is no longer the current final. Look at the step again.';}
 const bound=boundOf(fresh,versionId);if(bound)return 'Not saved. This export was bound to '+(manifest&&bound.manifest_id===manifest.id?'this assembly':'an assembly')+' from another window. Look at it again, then decide.';
 const m=currentManifest(fresh);
 if(manifest?(m?.id!==manifest.id||m.hash!==manifest.hash):!!m)return 'Not saved. The assembly changed while you were saving. Look at the new one before confirming.';
 return '';
}
// His Confirm. The assembly is saved unless the saved current one already is the one sent (a Confirm whose bind did not go through), then this export is bound
// to it. Each save goes once more after a revision conflict only while the export and the assembly have not moved. The answer is the bind's own reply, the snapshot
// it left, or null.
export async function confirmAssembly<T extends {line?:BindLine}>(line:BindLine,versionId:string,save:Save<T>):Promise<T|null>{
 const p=proposedAssembly(line,versionId);if(!p)return null;
 let m=currentManifest(line);
 if(!sameAssembly(m,p)){
  const base=m?{id:m.id,hash:m.hash}:null,record={action:'record_assembly',spec:p.spec,items:p.items.map(item=>({...item,placeholder:false})),provenance:p.provenance,base_manifest_id:base?.id||null};
  const out=await save(record,'Assembly saved from the edit list sent with this file.',fresh=>bindMoved(fresh.line,versionId,base)||record);
  m=out?.line?currentManifest(out.line):null;if(!out?.line||!m||!sameAssembly(m,p))return null;
 }
 if(!m)return null;
 const made={id:m.id,hash:m.hash},bind={action:'bind_final',version_id:versionId,manifest_id:made.id,manifest_hash:made.hash};
 const out=await save(bind,'Exact export bound to the assembly sent with this file.',fresh=>bindMoved(fresh.line,versionId,made)||bind);
 return out?.line&&boundOf(out.line,versionId)?out:null;
}
// Which revision a save goes out on. A second save made from the same tap still holds the line as it was before the first, so it goes out on the revision
// this page's own first save left. Any other save goes out on the line on screen. Another window's save or a fresh read never moves this.
export type OwnSave={project_id:string;mode:string;from:number;to:number};
export function revisionFor(onScreen:{project_id:string;mode:string;revision:number},own:OwnSave|null):number{
 return own&&own.project_id===onScreen.project_id&&own.mode===onScreen.mode&&own.from===onScreen.revision&&own.to>own.from?own.to:onScreen.revision;
}
