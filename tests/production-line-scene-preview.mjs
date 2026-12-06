import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const m=await importTs('lib/production-line/scene-preview.ts'),{PreviewClock}=await importTs('app/production-line/scene-preview-clock.ts'),e=await importTs('lib/production-line/evidence.ts');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),hash=n=>String(n).repeat(64),copy=x=>structuredClone(x);
const scene={id:id(1),node_id:'scene',number:3,hash:hash(1),asset_id:id(11),mime:'video/mp4'},voice={id:id(2),node_id:'voice',number:4,hash:hash(2),asset_id:id(12),mime:'audio/wav',size:100,duration_ms:32000};
const manifest={schema_version:1,purpose:'interactive-preview',project_id:'pilot',revision:'opening-v1',scene_version:{id:scene.id,sha256:scene.hash},master:{sha256:hash(3),size:500},model:{sha256:hash(4),size:100},timing:{fps_num:24000,fps_den:1001,first_frame:100,last_frame:339,animation_start_seconds:0},camera:{name:'Camera',aspect_ratio:16/9},animations:['Baked'],narration:{version_id:voice.id,sha256:voice.hash,size:voice.size,offset_seconds:-2,duration_seconds:32},limitations:'Technical preview with historical motion.'};
const records=[{id:id(3),kind:'scene_project',name:'Master.blend',mime:'application/octet-stream',hash:hash(3),size:500},{id:id(4),kind:'scene_project',name:'Preview.glb',mime:'model/gltf-binary',hash:hash(4),size:100}];
const line={project_id:'pilot',versions:[scene,voice],decisions:[{version_id:voice.id,hash:voice.hash,decision:'approved',scopes:['voice','pronunciation','performance']}],evidence:{records}};
const sources=new Set(records.map(s=>s.id)),assets=new Set([voice.asset_id]);
let checks=0;const test=(name,fn)=>{fn();checks++;console.log('PASS '+name);};
const resolve=(raw=manifest,l=line)=>m.resolveScenePreview(raw,l,scene,'validation',sources,assets);
test('exact project, scene, Blender master, approved narration, private validation URL',()=>{const before=JSON.stringify(line),r=resolve();assert.match(r.model.url,/source_id=.*validation=1/);assert.match(r.narration.url,/asset_id=.*validation=1/);assert.equal(JSON.stringify(line),before);});
for(const [name,change]of [['project',x=>x.project_id='other'],['scene',x=>x.scene_version.id=id(9)],['scene hash',x=>x.scene_version.sha256=hash(9)],['model hash',x=>x.model.sha256=hash(9)],['master hash',x=>x.master.sha256=hash(9)],['voice hash',x=>x.narration.sha256=hash(9)],['voice duration',x=>x.narration.duration_seconds=31],['oversized model',x=>x.model.size=49*1024*1024],['external URL',x=>x.model.url='https://example.invalid/private']])test(name+' mismatch fails closed',()=>{const bad=copy(manifest);change(bad);assert.throws(()=>resolve(bad));});
test('missing private bytes rejected',()=>assert.throws(()=>m.resolveScenePreview(manifest,line,scene,'pilot',new Set(),assets)));
test('withdrawn or relayed approval cannot authorize narration',()=>{for(const decision of ['withdrawn','changes_requested']){const l=copy(line);l.decisions.push({...l.decisions[0],decision});assert.throws(()=>resolve(manifest,l));}const l=copy(line);l.decisions[0].relayed={by:'session'};assert.throws(()=>resolve(manifest,l));});
test('undo of relayed send-back preserves real prior approval',()=>{const l=copy(line);l.decisions.push({...l.decisions[0],decision:'changes_requested',relayed:{by:'session'},undone_at:'2026-10-11'});assert.ok(resolve(manifest,l));});
test('rational fps, inclusive last frame, no drift or extra endpoint frame',()=>{assert.equal(m.previewDuration(manifest),10.01);assert.equal(m.previewFrame(manifest,0),100);assert.equal(m.previewFrame(manifest,10.01),339);assert.equal(m.previewFrame(manifest,1000),339);});
test('preview exposure is versioned, bounded and defaults explicitly',()=>{assert.equal(resolve().manifest.display.exposure,1);const x=copy(manifest);x.display={exposure:.003};assert.equal(resolve(x).manifest.display.exposure,.003);x.display.exposure=0;assert.throws(()=>resolve(x));});
test('source storage accepts GLB/glTF without broadening scene review MIME',()=>{assert.equal(e.sourceMime('shot.glb'),'model/gltf-binary');assert.equal(e.sourceMime('shot.gltf'),'model/gltf+json');assert.ok(e.kindAcceptsMime('scene_project','model/gltf-binary'));assert.equal(e.kindAcceptsMime('original_photo','model/gltf-binary'),false);});
const encoded=x=>new TextEncoder().encode(JSON.stringify(x)).buffer;
test('embedded glTF buffers allowed; all remote, relative, blob and credential URIs denied',()=>{const g={asset:{version:'2.0'},nodes:[],buffers:[{uri:'data:application/octet-stream;base64,AAAA'}]};assert.ok(m.inspectEmbeddedGltf(encoded(g)));for(const uri of ['https://example.invalid/model.bin','../private.bin','blob:foreign','//example.invalid/x','file:///private/file','data:text/html;base64,AAAA']){g.buffers[0].uri=uri;assert.throws(()=>m.inspectEmbeddedGltf(encoded(g)));}});
test('malformed binary and unsupported format rejected',()=>{assert.throws(()=>m.inspectEmbeddedGltf(new ArrayBuffer(1)));assert.throws(()=>m.inspectEmbeddedGltf(encoded({asset:{version:'1.0'},nodes:[]})));});
let now=0;const audio=()=>({duration:32,currentTime:0,paused:true,ended:false,muted:false,play:async function(){this.paused=false;},pause(){this.paused=true;}});
const a=audio(),clock=new PreviewClock(10,a,-2,()=>now);
await clock.play();a.currentTime=3;now=9;
test('picture follows actual narration clock despite wall-time stall',()=>assert.equal(clock.tick(),1));
clock.seek(4.5);test('scrub pauses and seeks narration with offset exactly',()=>{assert.equal(a.currentTime,6.5);assert.equal(clock.time,4.5);assert.equal(clock.playing,false);});
await clock.play();a.currentTime=12;clock.tick();test('excerpt ends without playing the remainder of full narration',()=>{assert.equal(clock.time,10);assert.equal(a.paused,true);});
const silent=new PreviewClock(3,null,0,()=>now);now=0;await silent.play();now=1.3;silent.tick();silent.pause();now=50;test('paused/background time never advances',()=>assert.equal(silent.tick(),1.3));await silent.play();now=50.2;test('explicit resume excludes background interval',()=>assert.ok(Math.abs(silent.tick()-1.5)<1e-8));
const denied=audio();denied.play=async()=>{throw new Error('NotAllowedError');};const blocked=new PreviewClock(5,denied,0,()=>now);await assert.rejects(blocked.play());test('autoplay refusal preserves paused state',()=>assert.equal(blocked.playing,false));
const delayed=audio();let finish;delayed.play=()=>new Promise(r=>{finish=r;});const cancelled=new PreviewClock(5,delayed,0,()=>now),pending=cancelled.play();cancelled.pause();finish();await pending;test('closing during pending play cannot resume audio',()=>assert.equal(cancelled.playing,false));
now=0;const leadAudio=audio(),lead=new PreviewClock(5,leadAudio,2,()=>now);await lead.play();now=1.9;lead.tick();now=2.2;lead.pause();test('pause across a delayed silent-lead boundary cannot skip narration',()=>assert.equal(lead.time,2));await lead.play();test('resume at narration boundary starts with sample zero',()=>assert.equal(leadAudio.currentTime,0));lead.pause();
const originalFetch=globalThis.fetch,bytes=new Uint8Array([1,2,3]),sha=createHash('sha256').update(bytes).digest('hex');
try{
 globalThis.fetch=async(url,options)=>{assert.equal(options.credentials,'same-origin');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');return new Response(bytes);};
 const result=await m.readPreviewBytes('/api/production-line?source_id=one',{size:3,sha256:sha},10,new AbortController().signal);assert.equal(result.byteLength,3);checks++;
 await assert.rejects(m.readPreviewBytes('/api/production-line?source_id=one',{size:2,sha256:sha},10,new AbortController().signal));checks++;
 await assert.rejects(m.readPreviewBytes('/api/production-line?source_id=one',{size:3,sha256:hash(8)},10,new AbortController().signal));checks++;
 await assert.rejects(m.readPreviewBytes('https://example.invalid/model',{size:3,sha256:sha},10,new AbortController().signal));checks++;
 const controller=new AbortController();controller.abort();await assert.rejects(m.readPreviewBytes('/api/production-line?source_id=one',{size:3,sha256:sha},10,controller.signal));checks++;
}finally{globalThis.fetch=originalFetch;}
// A tiny secondary regression covers morph-weight decoding; representative realism is tested separately.
{
 const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js'),{AnimationMixer,LoopOnce}=await import('three');
 const floats=new Float32Array([0,0,0,1,0,0,0,1,0, 0,0,1,0,0,1,0,0,1, 0,1, 0,1]);
 const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{weights:[0],primitives:[{attributes:{POSITION:0},targets:[{POSITION:1}]}]}],buffers:[{byteLength:floats.byteLength,uri:'data:application/octet-stream;base64,'+Buffer.from(floats.buffer).toString('base64')}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:36},{buffer:0,byteOffset:72,byteLength:8},{buffer:0,byteOffset:80,byteLength:8}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]},{bufferView:1,componentType:5126,count:3,type:'VEC3',min:[0,0,1],max:[0,0,1]},{bufferView:2,componentType:5126,count:2,type:'SCALAR',min:[0],max:[1]},{bufferView:3,componentType:5126,count:2,type:'SCALAR',min:[0],max:[1]}],animations:[{name:'Morph',channels:[{sampler:0,target:{node:0,path:'weights'}}],samplers:[{input:2,output:3,interpolation:'LINEAR'}]}]};
 globalThis.ProgressEvent??=class ProgressEvent{};
 const parsed=await new GLTFLoader().parseAsync(JSON.stringify(gltf),''),mixer=new AnimationMixer(parsed.scene),action=mixer.clipAction(parsed.animations[0]);action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();mixer.setTime(.5);let weight;parsed.scene.traverse(o=>{if(o.morphTargetInfluences)weight=o.morphTargetInfluences[0];});assert.equal(weight,.5);checks++;console.log('PASS actual GLTFLoader decodes and scrubs baked morph weights');mixer.stopAllAction();mixer.uncacheRoot(parsed.scene);
}
console.log(`PASS ${checks} focused preview checks; no production state changed.`);
