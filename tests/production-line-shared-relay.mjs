// Pure in-memory checks: no filesystem grant, server, provider or hosted request.
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=await importTs(path.join(repo,'app/production-line/relay/relay-root.ts'));
const {createRelayHub}=await importTs(path.join(repo,'app/production-line/relay/relay-hub-core.ts'));
const core=await importTs(path.join(repo,'app/production-line/relay/relay-core.ts'));
const notFound=()=>Object.assign(new Error('missing'),{name:'NotFoundError'});
function directory(name,parent=null){
 const dirs=new Map(),files=new Map();let permission='granted',redirect=null;
 const handle={kind:'directory',name,parent,dirs,files,
  getDirectoryHandle:async(n,o={})=>{if(!dirs.has(n)){if(!o.create)throw notFound();dirs.set(n,directory(n,handle));}return dirs.get(n);},
  getFileHandle:async(n,o={})=>{if(!files.has(n)){if(!o.create)throw notFound();files.set(n,'');}return {kind:'file',name:n,getFile:async()=>({size:Buffer.byteLength(files.get(n)),arrayBuffer:async()=>Uint8Array.from(Buffer.from(files.get(n))).buffer}),createWritable:async()=>{let data='';return {write:async(v)=>{data=v;},close:async()=>{files.set(n,data);}};}};},
  entries:async function*(){for(const [n,h] of dirs)yield [n,h];for(const n of files.keys())yield [n,{kind:'file'}];},
  removeEntry:async(n)=>{files.delete(n);},
  resolve:async(child)=>{if(redirect)return redirect;const parts=[];let at=child;while(at&&at!==handle){parts.unshift(at.name);at=at.parent;}return at===handle?parts:null;},
  queryPermission:async()=>permission,isSameEntry:async(other)=>other===handle,
  permit:v=>{permission=v;},redirect:v=>{redirect=v;},
 };return handle;
}
const R=directory('TSDPL Relay'),allowed=['alpha','beta'];
assert.equal(root.rootProblem(R),null);
for(const name of ['Documents','tsdpl','Home','TSDPL Relay/alpha'])assert.ok(root.rootProblem(directory(name)));
for(const id of ['../alpha','Alpha','alpha/beta','__proto__','a%2fb',''])assert.throws(()=>root.projectFolderName(id));
await assert.rejects(root.sharedProjectFolder(R,'other',allowed,true));
assert.equal(R.dirs.size,0);
const A=await root.sharedProjectFolder(R,'alpha',allowed,true),B=await root.sharedProjectFolder(R,'beta',allowed,true);
assert.notEqual(A,B);assert.deepEqual(await R.resolve(A),['alpha','tsdpl']);
A.files.set('GATE.json',JSON.stringify({project_id:'beta'}));await assert.rejects(root.sharedProjectFolder(R,'alpha',allowed),/another commercial/);
A.files.set('GATE.json','broken');await assert.rejects(root.sharedProjectFolder(R,'alpha',allowed),/identified/);
A.files.delete('GATE.json');R.redirect(['beta','tsdpl']);await assert.rejects(root.sharedProjectFolder(R,'alpha',allowed),/real child/);R.redirect(null);
const adapter=root.sharedFolderAdapter(R,'alpha',allowed);
await adapter.writeGate(JSON.stringify({project_id:'alpha',revision:1}));assert.equal(B.files.has('GATE.json'),false);
R.permit('denied');await assert.rejects(adapter.writeGate('bad'),/Reconnect/);assert.match(A.files.get('GATE.json'),/alpha/);R.permit('granted');
await assert.rejects(adapter.listPacket('../beta','abc'));await assert.rejects(adapter.writeAnswer('../GATE.json','bad'));
assert.equal(await root.sameRoot({handle:R,bound_at:'1'},{handle:R,bound_at:'2'}),false);
// Minimal transactional IndexedDB test double. Each transaction completes after request callbacks.
const dbs=new Map();globalThis.indexedDB={open(name){const req={};queueMicrotask(()=>{let rows=dbs.get(name),fresh=!rows;if(fresh){rows=new Map();dbs.set(name,rows);}
 req.result={createObjectStore(){},close(){},transaction(){const tx={};const store={get(key){const q={};queueMicrotask(()=>{q.result=rows.get(key);q.onsuccess?.();setTimeout(()=>tx.oncomplete?.(),0);});return q;},put(value,key){rows.set(key,value);setTimeout(()=>tx.oncomplete?.(),0);return {};},delete(key){rows.delete(key);setTimeout(()=>tx.oncomplete?.(),0);return {};}};tx.objectStore=()=>store;return tx;}};
 if(fresh)req.onupgradeneeded?.();req.onsuccess?.();});return req;}};
assert.equal((await root.recallRoot('viewer')).kind,'unbound');
const binding={handle:R,bound_at:'epoch1',projects:{}};await root.saveRoot('viewer',binding);
assert.equal((await root.recallRoot('other-viewer')).kind,'unbound');
assert.equal(await root.saveRootMemory('viewer','epoch1','alpha',{readings:{a:'hash'}}),true);
assert.equal(await root.saveRootMemory('viewer','old','beta',{readings:{b:'wrong'}}),false);
assert.deepEqual((await root.recallRoot('viewer')).bound.projects,{alpha:{readings:{a:'hash'}}});
await root.saveRoot('viewer',null);assert.equal(await root.saveRootMemory('viewer','epoch1','alpha',{readings:{}}),false);
globalThis.indexedDB={open(){throw new Error('blocked');}};assert.equal((await root.recallRoot('viewer')).kind,'storage_error');
// Existing project lock names are used, so legacy and shared relays cannot overlap.
const held=new Set(),locks={request:async(name,options,work)=>{if(held.has(name))return work(null);held.add(name);try{return await work({});}finally{held.delete(name);}}};
let active=0,peak=0,calls=[],endFirst,valid=true,saveOk=true,abandoned=0;
function relay(id){return {cycle:async()=>{calls.push(id);peak=Math.max(peak,++active);if(id==='alpha'&&!endFirst)await new Promise(resolve=>{endFirst=resolve;});active--;return {};},view:()=>({project_id:id,pulse_at:null}),remembered:()=>({readings:{[id]:'done'}}),abandon(){abandoned++;},hold:async()=>{},nudge(){},beat:async()=>{}};}
const hub=createRelayHub({ids:allowed,locks,valid:async()=>valid,start:async id=>relay(id),save:async()=>saveOk});
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
hub.tick();await flush();hub.tick();await flush();assert.deepEqual(calls,['alpha']);assert.equal(peak,1);
assert.equal(held.has(core.relayLockName('alpha')),true);let legacyRan=false;await core.carryAlone(locks,'alpha',async()=>{legacyRan=true;});assert.equal(legacyRan,false);
endFirst();await flush();await flush();assert.deepEqual(calls,['alpha','beta']);assert.equal(peak,1);
valid=false;hub.tick();await flush();assert.deepEqual(calls,['alpha','beta']);assert.ok(abandoned>=1);await hub.stop();assert.equal(held.size,0);
// A legacy holder is visible, and only the other project runs.
held.add(core.relayLockName('alpha'));calls=[];const other=createRelayHub({ids:allowed,locks,valid:async()=>true,start:async id=>relay(id),save:async()=>true});other.tick();await flush();await flush();assert.deepEqual(calls,['beta']);assert.equal(other.view()[0].state,'elsewhere');await other.stop();held.clear();
// A failed persistence write halts the queue and does not continue into a second commercial.
calls=[];const failure=createRelayHub({ids:allowed,locks,valid:async()=>true,start:async id=>relay(id),save:async()=>{throw new Error('quota');}});failure.tick();await flush();await flush();failure.tick();await flush();assert.deepEqual(calls,['alpha']);assert.equal(failure.view()[0].state,'error');await failure.stop();
// Per-project Pause writes its hold immediately and destroys the stopped relay before Resume.
let ready=true,holds=0,starts=0;calls=[];
const paused=createRelayHub({ids:['beta'],locks,valid:async()=>true,ready:async()=>ready,start:async id=>{starts++;return {...relay(id),hold:async()=>{holds++;}};},save:async()=>true});
paused.tick();await flush();await flush();ready=false;paused.tick();await flush();assert.equal(holds,1);assert.equal(paused.view()[0].state,'paused');ready=true;paused.tick();await flush();await flush();assert.equal(starts,2);await paused.stop();
// Persistence is inside the stall watchdog, and no second project runs while it is stuck.
let at=0,finishSave;calls=[];
const stalled=createRelayHub({ids:allowed,locks,now:()=>at,stallMs:10,valid:async()=>true,start:async id=>relay(id),save:async()=>new Promise(resolve=>{finishSave=resolve;})});
stalled.tick();await flush();await flush();at=11;stalled.tick();assert.match(stalled.view()[0].error,/stopped responding/);assert.deepEqual(calls,['alpha']);finishSave(true);await flush();await stalled.stop();
// Stop holds idle gates even while another commercial's cycle is stuck, without releasing its lock early.
let hang=false,resolveCycle,heldIds=[];calls=[];
const stopping=createRelayHub({ids:allowed,locks,valid:async()=>true,start:async id=>({...relay(id),cycle:async()=>{if(id==='beta'&&hang)await new Promise(resolve=>{resolveCycle=resolve;});},hold:async()=>{heldIds.push(id);}}),save:async()=>true});
stopping.tick();await flush();await flush();hang=true;stopping.tick();await flush();await flush();const stopped=stopping.stop();await flush();assert.ok(heldIds.includes('alpha'));assert.equal(held.has(core.relayLockName('beta')),true);resolveCycle();await stopped;assert.equal(held.size,0);
// A rejected binding identity read stops cleanly and releases locks for another hub.
let broken=false;const rejects=createRelayHub({ids:['beta'],locks,valid:async()=>{if(broken)throw new Error('identity unavailable');return true;},start:async id=>relay(id),save:async()=>true});
rejects.tick();await flush();await flush();broken=true;rejects.tick();await flush();assert.match(rejects.view()[0].error,/identity unavailable/);await rejects.stop();assert.equal(held.size,0);
// A forgotten connection during an open writable aborts before commit.
let usable=true,commitGate;const guarded=root.sharedFolderAdapter(R,'alpha',allowed,async()=>usable),oldGet=A.getFileHandle;
A.getFileHandle=async(...args)=>{const handle=await oldGet(...args);if(args[0]!=='GATE.json'||!args[1]?.create)return handle;return {...handle,createWritable:async()=>({write:async()=>{usable=false;},close:async()=>{commitGate=true;},abort:async()=>{}})};};
await assert.rejects(guarded.writeGate(JSON.stringify({project_id:'alpha',revision:2})));assert.equal(commitGate,undefined);assert.match(A.files.get('GATE.json'),/revision":1/);A.getFileHandle=oldGet;
// Cross-project packet refusal is still the existing strict protocol reader.
const wrong=core.readPacket({project_id:'beta'}, {project_id:'alpha',step_folder:'script',packet_folder:'a'.repeat(12)});assert.equal(wrong.packet,null);
// The import page's hand-off folder through the hub's saved connection: TSDPL Relay/<id>/handoff, read only, never created, only while the grant stands.
{
 const H=await importTs(path.join(repo,'app/production-line/import/relay-handoff.ts'));
 const rows=new Map();globalThis.indexedDB={open(){const req={};queueMicrotask(()=>{req.result={createObjectStore(){},close(){},transaction(){const tx={};const store={get(key){const q={};queueMicrotask(()=>{q.result=rows.get(key);q.onsuccess?.();setTimeout(()=>tx.oncomplete?.(),0);});return q;},put(value,key){rows.set(key,value);setTimeout(()=>tx.oncomplete?.(),0);return {};},delete(key){rows.delete(key);setTimeout(()=>tx.oncomplete?.(),0);return {};}};tx.objectStore=()=>store;return tx;}};req.onsuccess?.();});return req;}};
 const Relay=directory('TSDPL Relay');
 assert.equal(await H.relayHandoff('viewer','alpha'),null,'No saved connection: the page falls back to its own folder');
 await root.saveRoot('viewer',{handle:Relay,bound_at:'epoch1',projects:{}});
 assert.equal(await H.relayHandoff('viewer','alpha'),null,'No hand-off folder yet');assert.equal(Relay.dirs.size,0,'Nothing is created');
 const alpha=await Relay.getDirectoryHandle('alpha',{create:true});await alpha.getDirectoryHandle('tsdpl',{create:true});
 assert.equal(await H.relayHandoff('viewer','alpha'),null);assert.deepEqual([...alpha.dirs.keys()],['tsdpl'],'Nothing is created inside the commercial folder either');
 const handoff=await alpha.getDirectoryHandle('handoff',{create:true}),dated=await handoff.getDirectoryHandle('20261013T120000Z-485415e7',{create:true});
 const opened=await H.relayHandoff('viewer','alpha');assert.ok(opened);assert.equal(opened.name,'handoff');assert.equal(opened.via,'handle');assert.deepEqual(await opened.list(),[{name:'20261013T120000Z-485415e7',kind:'directory'}]);
 assert.equal(await H.relayHandoff('other-viewer','alpha'),null,'Another account in this browser has no connection of its own');
 assert.equal(await H.relayHandoff('viewer','beta'),null,'Another commercial has no hand-off folder here');
 for(const id of ['../alpha','Alpha','alpha/handoff',''])assert.equal(await H.relayHandoff('viewer',id),null,id);
 // A grant the browser no longer gives, or a folder that resolves elsewhere, opens nothing and asks for nothing.
 Relay.permit('prompt');assert.equal(await H.relayHandoff('viewer','alpha'),null);Relay.permit('granted');
 Relay.redirect(['beta','handoff']);assert.equal(await H.relayHandoff('viewer','alpha'),null);Relay.redirect(null);
 // A dated hand-off chosen by hand is recognised as one inside this commercial's relay hand-off folder; anything else is not.
 const folder=handle=>({name:handle.name,via:'handle',handle});
 assert.equal(await H.insideRelayHandoff('viewer','alpha',folder(dated)),true);
 assert.equal(await H.insideRelayHandoff('viewer','beta',folder(dated)),false);
 assert.equal(await H.insideRelayHandoff('viewer','alpha',folder(handoff)),false);
 assert.equal(await H.insideRelayHandoff('viewer','alpha',folder(directory('20261013T120000Z-485415e7'))),false);
 assert.equal(await H.insideRelayHandoff('viewer','alpha',{name:'x',via:'input'}),false);
 globalThis.indexedDB={open(){throw new Error('blocked');}};assert.equal(await H.relayHandoff('viewer','alpha'),null,'Blocked storage falls back');
}
console.log('PASS shared-root containment, the import page\'s read-only relay hand-off folder, project/viewer isolation, revoked grant, storage states, late memory writes, serial cycles, legacy locks and fail-closed persistence');
