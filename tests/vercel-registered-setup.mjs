// A commercial registered with its setup (owner, speech, first shot list and the owner's words) opens configured: real migrations, the real production-line
// route, store, rollout and registration code over a disposable SQLite file and folder media. No server, hosted data, credentials or network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import ts from 'typescript';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-registered-setup-'));
const keep=new Set(['TSDPL_FIXTURE_COMMERCIALS','NEXT_PUBLIC_TSDPL_ACCOUNTS','TSDPL_OWNER_EMAIL','TSDPL_OWNER_SUBJECT','TZ','PATH','HOME','TMPDIR','TMP','TEMP','LANG','LC_ALL','SystemRoot']);
for(const name of Object.keys(process.env))if(!keep.has(name))delete process.env[name];
process.env.TSDPL_MEDIA='folder';process.env.TSDPL_DATABASE_URL='file:'+path.join(tmp,'A.db');process.env.TSDPL_MEDIA_DIR=path.join(tmp,'A-media');
globalThis.fetch=async()=>{throw new Error('Network is forbidden in this fixture');};
let checks=0;const equal=(a,b,m)=>{assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const modules=new Map(),nativeRequire=createRequire(import.meta.url);
function load(relative){
 const target=path.resolve(root,relative),file=[target,target+'.ts',target+'.tsx',target+'.json',path.join(target,'index.ts')].find(name=>fs.existsSync(name)&&fs.statSync(name).isFile());
 assert.ok(file?.startsWith(root+path.sep),'Only repository source is loaded');
 if(modules.has(file))return modules.get(file).exports;
 const module={exports:{}};modules.set(file,module);
 if(file.endsWith('.json')){module.exports=JSON.parse(fs.readFileSync(file,'utf8'));return module.exports;}
 const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const require=name=>{if(name==='next/server')return {after:()=>{}};if(name.startsWith('.'))return load(path.relative(root,path.resolve(path.dirname(file),name)));
  assert.ok(name.startsWith('node:')||['@libsql/client','zod'].includes(name),'Unexpected dependency: '+name);return nativeRequire(name);};
 new Function('require','module','exports',source+'\n//# sourceURL='+file)(require,module,module.exports);
 return module.exports;
}
const migrate=spawnSync(process.execPath,[path.join(root,'scripts/vercel/migrate.mjs')],{cwd:root,env:{...process.env},encoding:'utf8',timeout:30000});
assert.equal(migrate.status,0,migrate.stderr+migrate.stdout);
const sql=load('lib/storage/sql.ts'),api=load('app/api/production-line/route.ts'),{PROJECT_POLICY}=load('lib/production-line/rollout.ts');
// The website spot: open for review, and so the one a registered setup still opens (Episode 3 was delivered in release N).
const Y='715b3745-ffdf-4635-a5cd-a906dcda20dd',origin='http://127.0.0.1:43992',setup=PROJECT_POLICY[Y].setup;
const as=(caller,id)=>({host:'127.0.0.1:43992',origin,'x-tsdpl-user-id':id,'x-tsdpl-caller':caller});
const get=(query,headers=as('local','SYNTHETIC-owner'))=>api.GET(new Request(origin+'/api/production-line?'+new URLSearchParams(query),{headers}));
const db=sql.sqlDatabase(),rows=async(q,...a)=>(await db.prepare(q).bind(...a).all()).results;
try{
 ok(setup&&setup.shots.length===6&&setup.speech_required===true&&setup.owner==='Sam Rivera','The website spot is registered with its setup');
 // 1. Anonymous reads change nothing.
 const anon=await get({project_id:Y,gate:'1'},{host:'127.0.0.1:43992',origin});equal(anon.status,401,'anonymous refused');
 equal((await rows('SELECT COUNT(*) AS n FROM production_lines')).at(0).n,0,'anonymous read wrote nothing');
 // 2. The first signed-in read saves the setup once, as a configure by the release with his words, and the line reads review with all six shots.
 const first=await get({project_id:Y});const view=await first.json();equal(first.status,200,'read: '+JSON.stringify(view).slice(0,200));
 equal(first.headers.get('x-tsdpl-build'),'none','every answer names the build that made it; a copy outside a deployment has none');
 equal([view.line.owner,view.line.speech_required,view.line.shots.map(s=>s.id)],['Sam Rivera',true,setup.shots.map(s=>s.id)],'owner, speech and shot list saved');
 equal(view.line.shots.map(s=>s.title),setup.shots.map(s=>s.title),'shot names exactly as registered');
 const configured=await rows("SELECT id,actor,kind,data FROM production_line_events WHERE project_id=? AND kind='configure'",Y);
 equal(configured.map(e=>[e.id,e.actor]),[[Y+':registration-setup','release:registration']],'one configure, by the release, under this commercial\'s own request ID');
 const saved=JSON.parse(configured[0].data).details;equal([saved.his_words,saved.said_at,saved.via],[setup.his_words,setup.said_at,'registration release'],'his words recorded with it');
 const project=await rows('SELECT id FROM projects WHERE id=?',Y);equal(project.length,1,'project record made first');
 // 2b. One Animatic: the same configure puts it on the layout with the words he asked for it in, so it has no Scene and no Voice.
 equal([view.line.one_animatic?.moved_by,view.line.one_animatic?.his_words,view.line.one_animatic?.said_at],['release:layout',PROJECT_POLICY[Y].one_animatic.his_words,'2026-10-26T17:17:49Z'],'on one Animatic with his words');
 equal(saved.one_animatic?.said_at,'2026-10-26T17:17:49Z','the configure records the layout');
 equal(view.steps.map(s=>s.id).slice(0,2),['script','animatic'],'no Scene and no Voice step');ok(!view.steps.some(s=>s.id==='scene'||s.id==='voice'),'neither step anywhere');
 equal((await rows("SELECT COUNT(*) AS n FROM production_line_events WHERE project_id=? AND kind='one_animatic'",Y)).at(0).n,0,'no second event for the layout');
 // 3. Later reads, a gate read and a fresh process change nothing more.
 const revision=view.line.revision;
 await get({project_id:Y});await get({project_id:Y,gate:'1'});
 for(const key of [...modules.keys()])if(key.includes('registered-setup')||key.includes('registered-project'))modules.delete(key);
 await load('server/production-line/registered-setup.ts').ensureRegisteredSetup(Y);
 equal((await rows("SELECT COUNT(*) AS n FROM production_line_events WHERE project_id=? AND kind='configure'",Y)).at(0).n,1,'never a second configure');
 equal((await rows('SELECT revision FROM production_lines WHERE project_id=?',Y)).at(0).revision,revision,'revision unchanged by later reads');
 // 4. His own Settings save stands: once he configures, the registered setup never comes back.
 const mine=await api.POST(new Request(origin+'/api/production-line',{method:'POST',headers:{...as('local','SYNTHETIC-owner'),'content-type':'application/json'},body:JSON.stringify({action:'configure',mode:'pilot',project_id:Y,event_id:Y+':SYNTHETIC-settings',expected_revision:revision,owner:'Someone else',speech_required:false,shots:[{id:'S01',title:'Only one shot'}]})}));
 equal(mine.status,200,'his Settings save is taken');
 for(const key of [...modules.keys()])if(key.includes('registered-setup'))modules.delete(key);
 await load('server/production-line/registered-setup.ts').ensureRegisteredSetup(Y);
 const after=await (await get({project_id:Y})).json();
 equal([after.line.owner,after.line.speech_required,after.line.shots.length],['Someone else',false,1],'his own Settings stand over the registered setup');
 // 5. A delivered commercial is never set up by its registration: Morgan Episode 10 reads below review with its project record, and no
 // configure is written for it, while the website spot's line is untouched by the read.
 {const M='6141ea81-07b3-4e7b-841d-c2b415fac700',ms=PROJECT_POLICY[M].setup;
  ok(ms&&ms.shots.length===6&&ms.speech_required===true&&ms.owner==='Sam Rivera','Episode 10 is registered with its setup');
  const spotRevision=(await rows('SELECT revision FROM production_lines WHERE project_id=?',Y)).at(0).revision;
  const read=await get({project_id:M});const mv=await read.json();equal(read.status,200,'EP10 read: '+JSON.stringify(mv).slice(0,200));
  equal([mv.rollout.stage,!!mv.rollout.delivered,mv.line.shots.length],['intake',true,0],'EP10 reads delivered, below review, with no setup saved');
  equal((await rows("SELECT COUNT(*) AS n FROM production_line_events WHERE project_id=? AND kind='configure'",M)).at(0).n,0,'EP10: no configure written');
  equal((await rows('SELECT data FROM projects WHERE id=?',M)).map(r=>JSON.parse(r.data).title),['Sample · Series B · Episode 10'],'EP10 project record made with its title');
  equal((await rows('SELECT revision FROM production_lines WHERE project_id=?',Y)).at(0).revision,spotRevision,'The website spot untouched');}
 // 6b. A commercial already set up before release O is moved by a commit of its own, once: the office video with its line saved without the layout.
 {const O='b3c0aa4a-1da1-4ef6-a1c7-648c6283c589',os=PROJECT_POLICY[O].setup,M=load('lib/production-line/model.ts');ok(PROJECT_POLICY[O].one_animatic,'the office video is listed on one Animatic');
  const line=M.seedLine(O,'Sam Rivera');line.revision=2;line.shots=os.shots.map(s=>({id:s.id,title:s.title}));line.speech_required=true;
  await db.prepare('INSERT INTO production_lines (project_id,data,revision,last_event_id,updated_at) VALUES (?,?,?,?,?)').bind(O,JSON.stringify(line),2,O+':SYNTHETIC-before',new Date().toISOString()).run();
  const read=await get({project_id:O});const ov=await read.json();equal(read.status,200,'office read: '+JSON.stringify(ov).slice(0,200));
  equal([ov.line.revision,ov.line.one_animatic?.moved_by,ov.steps.some(s=>s.id==='voice'||s.id==='scene')],[3,'release:layout',false],'moved by one commit, Scene and Voice gone');
  const moved=await rows("SELECT id,actor,data FROM production_line_events WHERE project_id=? AND kind='one_animatic'",O);equal(moved.map(e=>[e.id,e.actor]),[[O+':one-animatic','release:layout']],'one layout event, by the release, under its own request ID');
  equal(JSON.parse(moved[0].data).details.one_animatic.his_words,PROJECT_POLICY[O].one_animatic.his_words,'his words recorded with it');
  equal((await rows("SELECT COUNT(*) AS n FROM production_line_events WHERE project_id=? AND kind='configure'",O)).at(0).n,0,'his setup is not written again');
  for(const key of [...modules.keys()])if(key.includes('registered-setup'))modules.delete(key);await load('server/production-line/registered-setup.ts').ensureRegisteredSetup(O);await get({project_id:O});
  equal((await rows('SELECT revision FROM production_lines WHERE project_id=?',O)).at(0).revision,3,'never moved twice');
  equal((await rows("SELECT COUNT(*) AS n FROM production_line_events WHERE kind='one_animatic' AND project_id='6141ea81-07b3-4e7b-841d-c2b415fac700'")).at(0).n,0,'a delivered commercial is never moved');
  // The home page offers neither of them a move to Frames.
  const home=await get({overview:'1'});const hv=await home.json();equal(home.status,200,'overview: '+JSON.stringify(hv).slice(0,200));
  equal([Y,O].map(id=>{const c=hv.commercials.find(c=>c.project_id===id);return !!c&&!('frames' in c);}),[true,true],'no Frames offer on one Animatic');}
 // 6c. Chris Dale's The Fryer: its first signed-in read makes its project record, saves its ten tall shots (S7a and
 // S7b among them) once as a configure by the release with his words, and opens it in review on one Animatic, a still and a clip per shot; the home page lists it.
 {const T='745abb9a-6845-4a8b-8dd0-c68cd081cc7f',ts=PROJECT_POLICY[T].setup;ok(ts&&ts.shots.length===10&&ts.speech_required===true&&ts.owner==='Sam Rivera'&&PROJECT_POLICY[T].one_animatic,'Thursday\'s Fryer is registered with its setup on one Animatic');
  const read=await get({project_id:T});const tv=await read.json();equal(read.status,200,'Fryer read: '+JSON.stringify(tv).slice(0,200));
  equal([tv.rollout.stage,!!tv.rollout.delivered,tv.line.owner,tv.line.speech_required,tv.line.shots.map(s=>[s.id,s.title])],['review',false,'Sam Rivera',true,ts.shots.map(s=>[s.id,s.title])],'Fryer opens in review with its ten shots as registered');
  equal(tv.line.shots.map(s=>s.id),['S1','S2','S3','S4','S5','S6','S7a','S7b','S8','S9'],'shot ids exactly as registered');
  equal(tv.line.one_animatic?.moved_by,'release:layout','on one Animatic');equal(tv.steps.map(s=>s.id).slice(0,2),['script','animatic'],'Script then Animatic, no Scene or Voice');
  equal(tv.steps.map(s=>s.id).filter(id=>id.includes(':')),ts.shots.flatMap(s=>[s.id+':reference',s.id+':clip']),'one still and one clip per shot, in order');
  ok(['endcard','final'].every(id=>tv.steps.some(s=>s.id===id)),'End card and Final steps');
  const tc=await rows("SELECT id,actor,data FROM production_line_events WHERE project_id=? AND kind='configure'",T);equal(tc.map(e=>[e.id,e.actor]),[[T+':registration-setup','release:registration']],'one configure, by the release, under its own request ID');
  equal([JSON.parse(tc[0].data).details.his_words,JSON.parse(tc[0].data).details.said_at],['Yes to the shot list as listed.','2026-11-03T18:12:26Z'],'his words and their time recorded with it');
  equal((await rows('SELECT data FROM projects WHERE id=?',T)).map(r=>JSON.parse(r.data).title),['Sample · Holiday tip · The Fryer'],'Fryer project record made with its title');
  const hv=await (await get({overview:'1'})).json();ok(hv.commercials.some(c=>c.project_id===T),'the home page lists Thursday\'s Fryer');}
 // 6d. Dr. Reed's three round-two spots: each first signed-in read makes its project record, saves its tall shots once as a
 // configure by the release with his words, and opens it in review on one Animatic, a still and a clip per shot; the home page lists all three.
 for(const [D,title,ids] of [['8b01db37-0a9c-40eb-b1f4-384698e04978','Sample · Around Town · Lights',['S1','S2a','S2b','S3','S4','S5','S6a','S6b','S7']],['2409c27a-1033-4605-93be-247e186b208c','Sample · Around Town · The Dog',['S1','S2','S3','S4','S5','S6a','S6b','S7']],['c9750533-652a-43e2-9205-08a213938195','Sample · Around Town · The Car Wash',['S1','S2','S3','S4','S5','S6','S7a','S7b','S8']]]){
  const ds=PROJECT_POLICY[D].setup;ok(ds&&ds.shots.length===ids.length&&ds.speech_required===true&&ds.owner==='Sam Rivera'&&PROJECT_POLICY[D].one_animatic,title+' is registered with its setup on one Animatic');
  const read=await get({project_id:D});const dv=await read.json();equal(read.status,200,title+' read: '+JSON.stringify(dv).slice(0,200));
  equal([dv.rollout.stage,!!dv.rollout.delivered,dv.line.owner,dv.line.speech_required,dv.line.shots.map(s=>[s.id,s.title])],['review',false,'Sam Rivera',true,ds.shots.map(s=>[s.id,s.title])],title+' opens in review with its shots as registered');
  equal(dv.line.shots.map(s=>s.id),ids,title+': shot ids exactly as registered');
  equal(dv.line.one_animatic?.moved_by,'release:layout',title+' on one Animatic');equal(dv.steps.map(s=>s.id).slice(0,2),['script','animatic'],title+': Script then Animatic, no Scene or Voice');
  equal(dv.steps.map(s=>s.id).filter(id=>id.includes(':')),ds.shots.flatMap(s=>[s.id+':reference',s.id+':clip']),title+': one still and one clip per shot, in order');
  ok(['endcard','final'].every(id=>dv.steps.some(s=>s.id===id)),title+': End card and Final steps');
  const dc=await rows("SELECT id,actor,data FROM production_line_events WHERE project_id=? AND kind='configure'",D);equal(dc.map(e=>[e.id,e.actor]),[[D+':registration-setup','release:registration']],title+': one configure, by the release, under its own request ID');
  equal([JSON.parse(dc[0].data).details.his_words,JSON.parse(dc[0].data).details.said_at],['Yes to the shot list as listed.','2026-11-04T13:24:30Z'],title+': his words and their time recorded with it');
  equal((await rows('SELECT data FROM projects WHERE id=?',D)).map(r=>JSON.parse(r.data).title),[title],title+': project record made with its title');}
 {const hv=await (await get({overview:'1'})).json();ok(['8b01db37-0a9c-40eb-b1f4-384698e04978','2409c27a-1033-4605-93be-247e186b208c','c9750533-652a-43e2-9205-08a213938195'].every(id=>hv.commercials.some(c=>c.project_id===id)),'the home page lists Dr. Reed\'s three round-two spots');}
 // 6. A commercial registered without setup still waits for his Settings form.
 const sampleA=PROJECT_POLICY['sample-a'];ok(!sampleA.setup,'no setup carried for an older commercial');
 console.log('PASS: '+checks+' registered-setup checks; a commercial registered with its owner, speech and shot list opens configured in review on its first signed-in read, saved once as a configure by the release with his words under its own request ID; anonymous reads write nothing, later reads change nothing, and his own Settings save stands over it; a commercial the release lists on one Animatic is moved once with his words, in its setup commit or in one of its own, and the home page offers it no move to Frames.');
}finally{sql.resetSqlDatabase?.();fs.rmSync(tmp,{recursive:true,force:true});}
