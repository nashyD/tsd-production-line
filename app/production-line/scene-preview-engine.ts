import {ACESFilmicToneMapping,AnimationMixer,Box3,Color,HemisphereLight,LoadingManager,LoopOnce,Mesh,OrthographicCamera,PerspectiveCamera,Scene,Texture,Vector3,WebGLRenderer,type Material,type Object3D} from 'three';
import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {inspectEmbeddedGltf,previewDuration,type ScenePreviewManifest} from '../../lib/production-line/scene-preview';

function disposeTree(root:Object3D){
 const textures=new Set<Texture>(),materials=new Set<Material>();
 root.traverse(object=>{const mesh=object as Mesh;if(mesh.geometry)mesh.geometry.dispose();if(mesh.material)for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])materials.add(material);if('skeleton'in mesh)(mesh as Mesh&{skeleton:{dispose:()=>void}}).skeleton.dispose();});
 for(const material of materials){for(const value of Object.values(material))if(value instanceof Texture)textures.add(value);material.dispose();}
 for(const texture of textures){const bitmap=texture.source?.data;if(bitmap&&typeof bitmap.close==='function')bitmap.close();texture.dispose();}
}
export async function createScenePreview(host:HTMLElement,bytes:ArrayBuffer,m:ScenePreviewManifest,signal:AbortSignal,onLost:()=>void){
 const document=inspectEmbeddedGltf(bytes);
 const renderer=new WebGLRenderer({antialias:false,alpha:false,powerPreference:'low-power'});
 renderer.toneMapping=ACESFilmicToneMapping;renderer.toneMappingExposure=m.display.exposure;
 renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));renderer.setClearColor(new Color('#10151b'));
 const canvas=renderer.domElement;canvas.setAttribute('aria-label','Interactive Blender scene preview');canvas.setAttribute('role','img');host.appendChild(canvas);
 const manager=new LoadingManager(),pendingUrls=new Set<string>();let resourceFailed=false;
 // GLTFLoader otherwise swallows image failures and can present a white untextured model.
 const releaseUrl=(url:string)=>{if(pendingUrls.delete(url))URL.revokeObjectURL(url);};
 manager.onError=url=>{resourceFailed=true;releaseUrl(url);};
 // Successful image URLs are revoked by GLTFLoader itself after decoding.
 manager.onProgress=url=>{pendingUrls.delete(url);};
 let disposed=false,gltf:GLTF|undefined,mixer:AnimationMixer|undefined,controls:OrbitControls|undefined,resize:ResizeObserver|undefined;
 const contextLost=(event:Event)=>{event.preventDefault();onLost();};canvas.addEventListener('webglcontextlost',contextLost);
 const dispose=()=>{if(disposed)return;disposed=true;signal.removeEventListener('abort',dispose);manager.abort();for(const url of pendingUrls)releaseUrl(url);resize?.disconnect();controls?.dispose();mixer?.stopAllAction();if(gltf){mixer?.uncacheRoot(gltf.scene);for(const scene of gltf.scenes)disposeTree(scene);}canvas.removeEventListener('webglcontextlost',contextLost);renderer.dispose();renderer.forceContextLoss();canvas.remove();};
 signal.addEventListener('abort',dispose,{once:true});
 try{
  // Model URIs were validated above. The loader creates blob URLs only from those embedded bytes.
  manager.setURLModifier(url=>{if(url.startsWith('blob:')){pendingUrls.add(url);return url;}if(url.startsWith('data:'))return url;throw new Error('External scene dependencies are disabled.');});
  gltf=await new GLTFLoader(manager).parseAsync(bytes,'');
  if(disposed||signal.aborted){for(const scene of gltf.scenes)disposeTree(scene);throw new DOMException('Preview closed','AbortError');}
  if(resourceFailed||pendingUrls.size)throw new Error('A required scene texture could not be loaded. Use the saved review file.');
  const cameras:Array<PerspectiveCamera|OrthographicCamera>=[];
  gltf.scene.traverse(object=>{if(object instanceof PerspectiveCamera||object instanceof OrthographicCamera){const node=gltf!.parser.associations.get(object)?.nodes;if((node!==undefined&&document.nodes[node]?.name===m.camera.name)||object.name===m.camera.name)cameras.push(object);}});
  if(cameras.length!==1)throw new Error('The exported shot camera is missing or ambiguous.');
  const shot=cameras[0];
  if(!(shot instanceof PerspectiveCamera)&&!(shot instanceof OrthographicCamera))throw new Error('The exported shot camera is missing.');
  if(shot instanceof PerspectiveCamera){if(Math.abs(shot.aspect-m.camera.aspect_ratio)>.01)throw new Error('Camera aspect differs from the export manifest.');}
  if(shot instanceof OrthographicCamera&&Math.abs((shot.right-shot.left)/(shot.top-shot.bottom)-m.camera.aspect_ratio)>.01)throw new Error('Camera aspect differs from the export manifest.');
  const scene=new Scene();scene.background=new Color('#10151b');scene.add(gltf.scene);
  // Low-cost neutral preview lighting only when the exporter supplied no lights.
  let light=false;gltf.scene.traverse(o=>{if('isLight'in o)light=true;});if(!light)scene.add(new HemisphereLight(0xffffff,0x59606c,2.5));
  mixer=new AnimationMixer(gltf.scene);
  const clips=m.animations.map(name=>{const matches=gltf!.animations.filter(c=>c.name===name);if(matches.length!==1)throw new Error('An exact baked animation clip is missing or ambiguous.');return matches[0];});
  const duration=previewDuration(m),lastSample=m.timing.animation_start_seconds+duration-m.timing.fps_den/m.timing.fps_num;
  if(Math.max(...clips.map(c=>c.duration))+1e-4<lastSample)throw new Error('Baked animation does not cover the declared frame range.');
  const actions=clips.map(clip=>{const action=mixer!.clipAction(clip);action.setLoop(LoopOnce,1);action.clampWhenFinished=true;action.play();return action;});
  const alternate=shot.clone();alternate.removeFromParent();
  const target=new Box3().setFromObject(gltf.scene).getCenter(new Vector3());
  controls=new OrbitControls(alternate,canvas);controls.enabled=false;controls.enableDamping=false;controls.target.copy(target);
  let inspecting=false,time=0;
  const render=()=>{
   if(disposed)return;
   for(const action of actions){action.enabled=true;action.paused=false;}
   mixer!.setTime(m.timing.animation_start_seconds+Math.min(time,duration-m.timing.fps_den/m.timing.fps_num));scene.updateMatrixWorld(true);
   const width=Math.max(1,host.clientWidth),height=Math.max(1,host.clientHeight),ratio=m.camera.aspect_ratio;
   let w=width,h=w/ratio;if(h>height){h=height;w=h*ratio;}
   renderer.setScissorTest(false);renderer.clear();renderer.setViewport((width-w)/2,(height-h)/2,w,h);renderer.setScissor((width-w)/2,(height-h)/2,w,h);renderer.setScissorTest(true);renderer.render(scene,inspecting?alternate:shot);
  };
  const resizeCanvas=()=>{if(disposed)return;renderer.setSize(Math.max(1,host.clientWidth),Math.max(1,host.clientHeight),false);render();};
  controls.addEventListener('change',render);resize=new ResizeObserver(resizeCanvas);resize.observe(host);resizeCanvas();
  return {setTime(value:number){time=value;render();},inspect(value:boolean){inspecting=value;controls!.enabled=value;canvas.style.touchAction=value?'none':'pan-y';if(value){shot.getWorldPosition(alternate.position);shot.getWorldQuaternion(alternate.quaternion);alternate.updateMatrixWorld();controls!.target.copy(target);controls!.update();}render();},dispose};
 }catch(error){dispose();throw error;}
}
