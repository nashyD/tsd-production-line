// DELIVERED COMMERCIALS. Every commercial but one is delivered, and a delivered one is read only.
// The release's own list, pure, and then the real migrations and routes over a disposable
// SQLite file with the owner's and a producer token's headers as the proxy sets them. A delivered commercial is off review: its gate opens nothing, every
// write, upload and hand-off is refused in one sentence, a stage move back is refused, and its page and export still read every step, file and decision.
// The home page lists it as delivered. Episode 3 is untouched. Synthetic only. No server, hosted data, credentials or network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import ts from 'typescript';
import {importTs} from '../scripts/production-line/load-ts.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const done=[];
const Y='f70a89f5-1884-4a58-8ee3-2dbaf44b4e39',M='b90b987b-3dd4-4787-9baa-7aa68c6c8c51',O='715b3745-ffdf-4635-a5cd-a906dcda20dd';

// 1. The list, as the releases name it: eight delivered by release H, Episode 3 by release N, every one a listed commercial, the website spot not among them.
{const R=await importTs('lib/production-line/rollout.ts');
 assert.deepEqual(Object.keys(R.DELIVERED).sort(),['0c33b0da-bb8d-401b-b2b3-94fa86ca1cbf','11f5fc01-acb5-4b0d-a9e4-dd67e4fe309f','6141ea81-07b3-4e7b-841d-c2b415fac700','c7dfe77f-7cd4-4ff1-90c5-07e8dc1e97fd','cove','pilot','sample-a',Y,M].sort());
 for(const id of Object.keys(R.DELIVERED)){assert.ok(R.policyFor(id),id+' is a listed commercial');assert.match(R.DELIVERED[id].his_words,id===M?/^Mark it Delivered\.$/:/^Mark these commercials Delivered, read only/);}
 assert.ok(R.deliveredOf(M),'Episode 3 is delivered');assert.equal(R.deliveredOf(O),null,'The website spot stays open');assert.equal(R.deliveredOf('unknown'),null);
 assert.deepEqual(Object.keys(R.PROJECT_POLICY).filter(id=>!R.deliveredOf(id)),['demo',O,'b3c0aa4a-1da1-4ef6-a1c7-648c6283c589','6a51e856-2b55-492f-9f02-bee5665aadc6','745abb9a-6845-4a8b-8dd0-c68cd081cc7f','8b01db37-0a9c-40eb-b1f4-384698e04978','2409c27a-1033-4605-93be-247e186b208c','c9750533-652a-43e2-9205-08a213938195'],'The website spot, the office spot, the founder ad, the holiday tip and the three round-two spots stay open');
 assert.match(R.DELIVERED_SAYS,/^Delivered\. This commercial is read only/);
 done.push('the releases list nine delivered commercials, Episode 3 among them, every one a listed commercial, and leave the website spot open');}

// 2. THE ROUTES, over SQLite.
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-delivered-'));
const keep=new Set(['TSDPL_FIXTURE_COMMERCIALS','NEXT_PUBLIC_TSDPL_ACCOUNTS','TSDPL_OWNER_EMAIL','TSDPL_OWNER_SUBJECT','TZ','PATH','HOME','TMPDIR','TMP','TEMP','LANG','LC_ALL','SystemRoot']);
for(const name of Object.keys(process.env))if(process.platform==='win32'?/^(TSDPL_|TURSO_|BLOB_|CLERK_|NEXT_PUBLIC_CLERK|VERCEL|GITHUB_TOKEN)/i.test(name)&&!keep.has(name):!keep.has(name))delete process.env[name];
process.env.TSDPL_MEDIA='folder';process.env.TSDPL_DATABASE_URL='file:'+path.join(tmp,'A.db');process.env.TSDPL_MEDIA_DIR=path.join(tmp,'A-media');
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
const migrate=spawnSync(process.execPath,[path.join(root,'scripts/vercel/migrate.mjs')],{cwd:root,env:{...process.env},encoding:'utf8',timeout:30000});
assert.equal(migrate.status,0,migrate.stderr+migrate.stdout);
const sql=load('lib/storage/sql.ts'),api=load('app/api/production-line/route.ts'),uploads=load('app/api/production-line/upload/route.ts'),staging=load('app/api/production-line/staged/route.ts');
const host='127.0.0.1:43995',origin='http://'+host,LINK='tsdpl-link:SYNTHETIC-mac';
const ownerHeaders={host,origin,'x-tsdpl-caller':'local','x-tsdpl-user-id':'SYNTHETIC-owner'},linkHeaders={host,'x-tsdpl-caller':'link','x-tsdpl-user-id':LINK,'x-tsdpl-link-projects':Y+','+M};
const routed=(who,handlers=api)=>async(url,init={})=>{const headers=new Headers(init.headers||{});for(const [k,v] of Object.entries(who))headers.set(k,v);const method=(init.method||'GET').toUpperCase();return handlers[method](new Request(url,{method,headers,...(init.body!==undefined&&method!=='GET'?{body:init.body,duplex:'half'}:{})}));};
const asOwner=routed(ownerHeaders),asLink=routed(linkHeaders),read=async r=>({status:r.status,json:await r.json().catch(()=>null)});
const snap=async p=>read(await asOwner(origin+'/api/production-line?project_id='+p));
const post=async(who,p,body)=>read(await who(origin+'/api/production-line?project_id='+p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({project_id:p,mode:'pilot',event_id:p+':'+crypto.randomUUID(),...body})}));
try{
 // Episode 2 reads in full, below review, marked delivered: every shot and step is there to read, and its export too.
 {const s=await snap(Y);assert.equal(s.status,200,JSON.stringify(s.json).slice(0,200));
  assert.deepEqual([s.json.rollout.stage,s.json.rollout.ceiling,typeof s.json.rollout.delivered.his_words],['intake','intake','string']);
  assert.ok(Array.isArray(s.json.line.shots)&&s.json.steps.some(st=>st.id==='script')&&s.json.steps.some(st=>st.id==='final'),'every step reads');
  const ex=await read(await asOwner(origin+'/api/production-line?project_id='+Y+'&export=1'));assert.equal(ex.status,200,'its export reads');
  const gate=await read(await asLink(origin+'/api/production-line?project_id='+Y+'&gate=1'));assert.equal(gate.status,200);assert.equal(gate.json.stage,'intake','its gate opens nothing for a producer');
  done.push('a delivered commercial reads in full, below review, with its export, and its gate opens nothing');}
 // Every write is refused in one sentence: his own page's, a producer token's, an act on his word, a stage move back, a file's bytes and a hand-off.
 {const revision=(await snap(Y)).json.line.revision,clip='script',DELIVERED=/^Delivered\. This commercial is read only/;
  for(const [who,body,what] of [[asOwner,{action:'set_hold',expected_revision:revision,steps:[clip],reason:'Waiting'},'a hold from his page'],[asOwner,{action:'note',expected_revision:revision,version_id:'v',text:'x'},'a note'],
   [asOwner,{action:'record_source',expected_revision:revision},'a source'],[asOwner,{action:'record_account_reading',reading:{}},'a typed balance'],[asOwner,{action:'set_lead',person_id:null},'the lead'],
   [asLink,{action:'relay_carried',line_revision:revision,read_at:new Date().toISOString()},'a relay report'],
   [asLink,{action:'relay_act',expected_revision:revision,request_id:'00000000-0000-4000-8000-000000000001',act:'set_rollout',body:{stage:'review',reason:'x'},his_words:'Open Episode 2 again for review',said_at:new Date().toISOString()},'an act on his word']]){
   const r=await post(who,Y,body);assert.equal(r.status,423,what+': '+JSON.stringify(r.json).slice(0,200));assert.match(r.json.error,DELIVERED,what);}
  const back=await read(await asOwner(origin+'/api/production-line?project_id='+Y,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({project_id:Y,mode:'pilot',action:'set_rollout',event_id:'rollout:'+Y+':'+crypto.randomUUID(),expected_rollout_revision:0,stage:'review',reason:'Reopen'})}));
  assert.equal(back.status,423,'a stage move back is refused');
  const bytes=await read(await asOwner(origin+'/api/production-line?project_id='+Y+'&asset_id=a1',{method:'PUT',headers:{'Content-Type':'image/png','X-TSDPL-Mode':'pilot'},body:new Uint8Array(4)}));assert.equal(bytes.status,423,'no bytes');
  const signed=await read(await routed(ownerHeaders,uploads)(origin+'/api/production-line/upload?project_id='+Y+'&asset_id=a1'));assert.equal(signed.status,423,'no upload address');
  const staged=await read(await routed(linkHeaders,staging)(origin+'/api/production-line/staged?project_id='+Y,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'stage_handoff',name:'h',ready_text:'{}',plan_text:'{}'})}));assert.equal(staged.status,423,'no hand-off');
  assert.equal((await snap(Y)).json.line.revision,revision,'nothing changed');
  done.push('every write to it is refused in one sentence: his page, a token, an act on his word, a stage move back, a file\'s bytes and a hand-off');}
 // One closed before it was delivered still reads, so its record is always there: Episode 10 stored as not enabled reads delivered at intake.
 {const W='6141ea81-07b3-4e7b-841d-c2b415fac700',db=sql.sqlDatabase();
  await snap(W);await db.prepare('INSERT INTO production_line_rollout (project_id,stage,revision,last_event_id,updated_at) VALUES (?,?,?,?,?)').bind(W,'disabled',1,'rollout:'+W+':SYNTHETIC-closed',new Date().toISOString()).run();
  const s=await snap(W);assert.equal(s.status,200,JSON.stringify(s.json).slice(0,200));assert.deepEqual([s.json.rollout.stage,!!s.json.rollout.delivered],['intake',true]);
  done.push('one closed before delivery still reads, at intake, marked delivered');}
 // The website spot is untouched: in review, and a hold from his page is saved.
 {const s=await snap(O);assert.equal(s.json.rollout.stage,'review');assert.equal(s.json.rollout.delivered,undefined);
  const held=await post(asOwner,O,{action:'set_hold',expected_revision:s.json.line.revision,steps:['script'],reason:'Waiting on the client'});assert.equal(held.status,200,JSON.stringify(held.json).slice(0,200));
  done.push('the website spot stays in review and takes his hold as before');}
 // The home page: Episode 2 and Episode 3 listed as delivered, with nothing worked out for them; the website spot in review.
 {const o=await read(await asOwner(origin+'/api/production-line?overview=1'));assert.equal(o.status,200);
  const y=o.json.commercials.find(c=>c.project_id===Y),m=o.json.commercials.find(c=>c.project_id===M),w=o.json.commercials.find(c=>c.project_id===O);
  assert.ok(y&&y.delivered===true&&y.waiting_count===0&&y.stage==='intake','Episode 2 is listed as delivered');assert.ok(m&&m.delivered===true&&m.waiting_count===0&&m.stage==='intake','Episode 3 is listed as delivered');assert.ok(w&&w.stage==='review'&&!w.delivered,'The website spot is in review');
  done.push('the home page lists Episode 2 and Episode 3 as delivered and the website spot in review');}
}finally{sql.resetSqlDatabase?.();try{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:200});}catch(error){if(process.platform!=='win32')throw error;}}
console.log('PASS: delivered commercials. '+done.join('; '));
