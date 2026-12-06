// THE BIND AT OFFER. The producing session's link binds the final
// it placed to the assembly it sent with it, as his Confirm did, so the final reaches him ready for his ticks and Approve. This suite holds the server's rule
// for that one request to the rule of his own Confirm: the same assembly checks, one bind per export, the current final only, and nothing decided.
// The server's own module, loaded as the leads suite loads route modules. Synthetic only. No server, hosted data, credentials or network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import ts from 'typescript';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-relay-bind-'));process.on('exit',()=>{try{fs.rmSync(tmp,{recursive:true,force:true});}catch{/* The system clears its own temporary folder. */}});
const keep=new Set(['TSDPL_FIXTURE_COMMERCIALS','NEXT_PUBLIC_TSDPL_ACCOUNTS','TSDPL_OWNER_EMAIL','TSDPL_OWNER_SUBJECT','TZ','PATH','HOME','TMPDIR','TMP','TEMP','LANG','LC_ALL','SystemRoot']);
for(const name of Object.keys(process.env))if(!keep.has(name))delete process.env[name];
process.env.TSDPL_MEDIA='folder';process.env.TSDPL_DATABASE_URL='file:'+path.join(tmp,'B.db');process.env.TSDPL_MEDIA_DIR=path.join(tmp,'B-media');
globalThis.fetch=async()=>{throw new Error('Network is forbidden in this fixture');};
const modules=new Map(),nativeRequire=createRequire(import.meta.url);
function load(relative){
 const target=path.resolve(root,relative),file=[target,target+'.ts',target+'.tsx',target+'.json',path.join(target,'index.ts')].find(name=>fs.existsSync(name)&&fs.statSync(name).isFile());
 assert.ok(file?.startsWith(root+path.sep),'Only repository source is loaded');
 if(modules.has(file))return modules.get(file).exports;
 const mod={exports:{}};modules.set(file,mod);
 if(file.endsWith('.json')){mod.exports=JSON.parse(fs.readFileSync(file,'utf8'));return mod.exports;}
 const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const require=name=>{if(name==='next/server')return {after:()=>{}};if(name.startsWith('.'))return load(path.relative(root,path.resolve(path.dirname(file),name)));
  assert.ok(name.startsWith('node:')||['@libsql/client','zod'].includes(name),'Unexpected dependency: '+name);return nativeRequire(name);};
 new Function('require','module','exports',source+'\n//# sourceURL='+file)(require,mod,mod.exports);
 return mod.exports;
}
const model=load('lib/production-line/model.ts'),F=load('server/production-line/final-cut.ts'),cut=load('lib/production-line/final-cut.ts');
const sha=text=>createHash('sha256').update(String(text)).digest('hex'),T0=Date.parse('2026-10-24T22:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),clone=x=>structuredClone(x);
const P='sample-a',SESSION='tsdpl-link:synthetic-mac',done=[];

// A one-shot commercial built through the model, every step before the final approved, and a final the session offered with its assembly.
function world({tier='final',finalMs=5000}={}){
 const line=model.seedLine(P,'Sam Rivera');line.revision=40;line.plan_version=2;line.speech_required=false;line.shots=[{id:'s1',title:'Storefront, day'}];line.candidates={};const have={};let n=0,clock=T0-3600000;
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0');
 const media=role=>role==='script'?'text/plain':role==='music'?'audio/mpeg':['reference','endcard','frame'].includes(role)?'image/png':'video/mp4';
 const put=(id,more={},ms)=>{const role=node(id).role,number=line.versions.filter(x=>x.node_id===id).length+1,mime=media(role),v={id:uuid(),node_id:id,number,asset_id:'asset-'+(++n),name:id.replace(':','_')+'_v'+number,hash:sha('bytes '+(++n)),size:100,mime,duration_ms:ms??(mime.startsWith('image')||role==='script'?null:4000),input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=60000),created_by:'owner'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]={via:'relay',produced_by:'the synthetic session',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,bought_before_approval:false,withdrawn_at:null,...more};return v;};
 const decide=v=>{const scopes=node(v.node_id).scopes;model.checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});line.decisions.push({id:'decision-'+(++n),version_id:v.id,hash:v.hash,decision:'approved',scopes,note:'',actor:'owner',created_at:iso(clock+=60000),watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}});};
 for(const id of model.nodes(line).map(x=>x.id).filter(id=>id!=='final'))decide(put(id,id.endsWith(':clip')?{tier}:{}));
 const clip=line.versions.find(v=>v.node_id==='s1:clip'),endcard=line.versions.find(v=>v.node_id==='endcard'),music=line.versions.find(v=>v.node_id==='music');
 const assembly={spec:{label:'Broadcast v1',width:1920,height:1080,fps:24,container:'video/mp4',video_codec:'h264',audio_codec:'aac',sample_rate_hz:48000,channels:2,loudness_milli_lufs:-16000,peak_milli_dbfs:-1000,duration_ms:5000},
  items:[{node_id:'s1:clip',version_id:clip.id,start_ms:0,trim_in_ms:0,duration_ms:4000,transition_ms:0,gain_milli_db:0},{node_id:'endcard',version_id:endcard.id,start_ms:4000,trim_in_ms:0,duration_ms:1000,transition_ms:0,gain_milli_db:0},{node_id:'music',version_id:music.id,start_ms:0,trim_in_ms:0,duration_ms:4000,transition_ms:0,gain_milli_db:-6000}],provenance:'SYNTHETIC cut from edit list v1'};
 const final=put('final',{assembly},finalMs);
 return {line,have,final,assembly,put};
}
const bind=(w,more={})=>F.prepareFinalCut({project_id:P,mode:'pilot',event_id:P+':r:b'+w.final.id.replace(/-/g,''),expected_revision:w.line.revision,action:'relay_bind',version_id:w.final.id,...more},w.line,w.have,'pilot',SESSION,iso(T0));
const refused=async(promise,status,words,what)=>{try{await promise;}catch(error){assert.equal(error.status,status,what+': '+error.message);if(words)assert.match(error.message,words,what);return;}assert.fail(what+': it was taken');};

// 1. The bind: the assembly sent is saved as the current one and this export is bound to it, in one save, under the session's id.
{
 const w=world(),before=clone(w.line.decisions),out=await bind(w),cuts=w.line.final_cuts;
 assert.equal(cuts.manifests.length,1);assert.equal(cuts.current_manifest,cuts.manifests[0].id);assert.equal(cuts.manifests[0].created_by,SESSION);
 assert.deepEqual(cuts.manifests[0].items.map(i=>[i.node_id,i.version_id,i.placeholder]),[['s1:clip',w.assembly.items[0].version_id,false],['endcard',w.assembly.items[1].version_id,false],['music',w.assembly.items[2].version_id,false]]);
 assert.equal(cuts.candidates.length,1);assert.deepEqual([cuts.candidates[0].version_id,cuts.candidates[0].created_by,out.result.candidate_id],[w.final.id,SESSION,cuts.candidates[0].id]);
 assert.ok(out.details.manifest&&out.details.candidate);assert.equal(out.details.bound_by,'the producing session, as the file was placed');
 assert.deepEqual(w.line.decisions,before,'The bind decides nothing');
 const status=model.statusFor(w.line,'final',w.have);assert.deepEqual([status.state,status.reasons],['review',[]],'The final waits for his ticks and Approve');assert.deepEqual(status.reasons,[]);
 assert.ok(cut.finalBinding(w.line,w.final.id),'His approval rests on this binding');
 done.push('the bind saves the assembly sent and binds the export under the session, and decides nothing');
}
// 2. The assembly sent already is the saved current one (a Confirm whose bind did not go through): only the bind is made.
{
 const w=world();const first=await F.prepareFinalCut({project_id:P,mode:'pilot',event_id:P+':x',expected_revision:40,action:'record_assembly',base_manifest_id:null,spec:w.assembly.spec,items:w.assembly.items.map(i=>({...i,placeholder:false})),provenance:w.assembly.provenance},w.line,w.have,'pilot','owner',iso(T0));
 const out=await bind(w);assert.equal(w.line.final_cuts.manifests.length,1,'No second copy of the assembly');assert.equal(w.line.final_cuts.candidates[0].manifest_id,first.result.manifest_id);assert.equal(out.details.manifest,undefined);
 done.push('an assembly already saved is bound with no second copy');
}
// 3. Refused, in the server's own words, and nothing changes: no assembly, an export that is not the current final, one already bound, a length that does not
// match, a 480p draft in the cut, and any field of a decision.
{
 const bare=world();delete bare.line.candidates[bare.final.id].assembly;await refused(bind(bare),422,/offered with no assembly to bind/,'no assembly');assert.equal(bare.line.final_cuts?.manifests?.length||0,0);
 const old=world(),first=old.final;old.put('final',{assembly:old.assembly},5000);await refused(F.prepareFinalCut({project_id:P,mode:'pilot',event_id:P+':r:b1',expected_revision:40,action:'relay_bind',version_id:first.id},old.line,old.have,'pilot',SESSION,iso(T0)),409,/current final export/,'an older export');
 const twice=world();await bind(twice);await refused(bind(twice),409,/already bound/,'bound twice');assert.equal(twice.line.final_cuts.candidates.length,1);
 const long=world({finalMs:5200});await refused(bind(long),422,/duration or container does not match/,'a length the assembly does not say');assert.equal(long.line.final_cuts.candidates.length,0);
 const draft=world({tier:'draft'});await refused(bind(draft),422,/480p draft cannot go into an assembly/,'a draft in the cut');
 for(const extra of [{decision:'approved'},{scopes:['full_picture']},{watched_entire:true},{manifest_id:'00000000-0000-4000-8000-000000000001'}]){const w=world();await refused(bind(w,extra),400,null,Object.keys(extra)[0]);assert.equal(w.line.final_cuts?.candidates?.length||0,0);}
 done.push('no assembly, an older export, a second bind, a length that differs, a draft in the cut and any field of a decision are each refused, and nothing changes');
}
// 4. The route and the relay agree: the link's one new request is this bind, on the real line, in a short reply, and the relay never names a person's act.
{
 const route=fs.readFileSync(path.join(root,'app/api/production-line/route.ts'),'utf8'),relay=fs.readFileSync(path.join(root,'app/production-line/relay/relay-core.ts'),'utf8'),loop=fs.readFileSync(path.join(root,'server/production-line/review-loop.ts'),'utf8');
 assert.match(route,/\['record_assembly','bind_final','private_release','revoke_release','relay_bind'\]\.includes\(String\(b\.action\)\)/);assert.match(route,/b\.action==='relay_restore'\|\|b\.action==='relay_bind'\|\|/);
 assert.match(loop,/relay_bind:'A final is bound by the relay in the real workspace only'/);
 assert.match(relay,/relay_bind:\{method:'POST',query:\['project_id'\],action:'relay_bind',body:\[\.\.\.WRITE,'expected_revision','version_id'\],optional:\[\]\}/);
 assert.match(relay,/if\(packet\.step==='final'&&isObj\(\(packet\.candidate as \{assembly\?:unknown\}\)\.assembly\)&&!version\.beside\)\{/);
 done.push('the route takes the bind on the real line as a short reply, and the relay sends it only for a final placed with its assembly');
}
console.log('PASS: the bind at offer. '+done.join('; '));
