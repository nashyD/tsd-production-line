// A commercial registered with its title in rollout.ts gets its project record from the line itself: the real registered-project.ts, rollout.ts and store.ts
// over in-memory SQLite. Also checks that starting in review never gives a commercial the legacy unprefixed request IDs. Synthetic rows only, no network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {webcrypto} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let checks=0;const plain=v=>v===undefined?v:JSON.parse(JSON.stringify(v));
const equal=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
function load(file,stubs={}){
 const exports={};
 const source=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,resolveJsonModule:true}}).outputText;
 vm.runInNewContext(source,{exports,require:name=>{if(!(name in stubs))throw new Error('Unmocked dependency: '+name+' in '+file);return stubs[name];},crypto:webcrypto,Date,JSON,Set,Map,Object,Array,String,Number,Error,Promise,console,process});
 return exports;
}
const raw=new DatabaseSync(':memory:');
raw.exec("CREATE TABLE projects (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL, revision INTEGER NOT NULL, last_event_id TEXT, updated_at TEXT NOT NULL); CREATE TABLE events (id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL, kind TEXT NOT NULL, actor TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL);");
let failing=false;
const stmt=(s,args=[])=>({bind:(...a)=>stmt(s,a),sql:s,args,first:async()=>{if(failing)throw new Error('synthetic outage');return raw.prepare(s).get(...args)??null;},run:async()=>({meta:{changes:Number(raw.prepare(s).run(...args).changes)}})});
const db={prepare:s=>stmt(s),batch:async list=>{if(failing)throw new Error('synthetic outage');raw.exec('BEGIN');try{const out=list.map(x=>({meta:{changes:Number(raw.prepare(x.sql).run(...x.args).changes)}}));raw.exec('COMMIT');return out;}catch(e){raw.exec('ROLLBACK');throw e;}}};
const rollout=load('lib/production-line/rollout.ts');
const store=load('server/store.ts',{'../lib/db':{database:()=>db}});
const fresh=()=>load('server/production-line/registered-project.ts',{'../../lib/db':{database:()=>db},'../../lib/production-line/rollout':rollout,'../store':store});
const Y='f70a89f5-1884-4a58-8ee3-2dbaf44b4e39';
const rows=id=>raw.prepare('SELECT * FROM projects WHERE id=?').all(id),events=id=>raw.prepare("SELECT * FROM events WHERE project_id=? AND kind='project_created'").all(id);

// 1. The registered title makes the record once, with the workbench's own shape and a "project created" event from the release.
let reg=fresh();await reg.ensureRegisteredProject(Y);
equal(rows(Y).length,1,'record made');const made=JSON.parse(rows(Y)[0].data);
equal([made.id,made.title,made.kind,made.revision],[Y,'Sample · Series A · Episode 2','film_commercial',1],'workbench record shape');
ok(typeof made.owner==='string'&&made.owner.length>0,'it names who produces it');
equal(events(Y).map(e=>[e.id,e.actor]),[['create:'+Y,'release:registration']],'one creation event, from the release');
await reg.ensureRegisteredProject(Y);reg=fresh();await reg.ensureRegisteredProject(Y);
equal([rows(Y).length,events(Y).length],[1,1],'never twice, even after a restart');

// 2. Nothing for a commercial without a registered title, an unregistered one, or one whose record already exists.
for(const id of ['c7dfe77f-7cd4-4ff1-90c5-07e8dc1e97fd','11f5fc01-acb5-4b0d-a9e4-dd67e4fe309f','not-registered']){await fresh().ensureRegisteredProject(id);equal(rows(id).length,0,'no record made for '+id);}
raw.prepare('DELETE FROM projects WHERE id=?').run(Y);raw.prepare('DELETE FROM events WHERE project_id=?').run(Y);
raw.prepare('INSERT INTO projects (id,data,revision,last_event_id,updated_at) VALUES (?,?,?,?,?)').run(Y,JSON.stringify({id:Y,title:'Kept as it was'}),7,'x','2026-10-19T00:00:00Z');
await fresh().ensureRegisteredProject(Y);
equal([JSON.parse(rows(Y)[0].data).title,rows(Y)[0].revision,events(Y).length],['Kept as it was',7,0],'an existing record is never overwritten');

// 3. A storage failure changes nothing and throws nothing; the next read tries again.
raw.prepare('DELETE FROM projects WHERE id=?').run(Y);
reg=fresh();failing=true;await reg.ensureRegisteredProject(Y);failing=false;equal(rows(Y).length,0,'nothing made during an outage');
await reg.ensureRegisteredProject(Y);equal(rows(Y).length,1,'made on the next read');

// 4. Starting in review is not the legacy request-ID scheme.
const {PROJECT_POLICY,eventIdAllowed,newEventId}=rollout;
equal(Object.keys(PROJECT_POLICY).filter(id=>PROJECT_POLICY[id].legacy_ids),['pilot'],'only the fourth Dr. Reed pilot keeps unprefixed IDs');
for(const id of Object.keys(PROJECT_POLICY)){
 const issued=newEventId(id);ok(eventIdAllowed(id,issued),'issued ID accepted for '+id);
 if(id!=='pilot'){ok(issued.startsWith(id+':'),'prefixed for '+id);ok(!eventIdAllowed(id,'line-test-1'),'unprefixed refused for '+id);}
 for(const other of Object.keys(PROJECT_POLICY))if(other!==id&&other!=='pilot')ok(!eventIdAllowed(other,issued),id+' ID refused for '+other);
}
equal(PROJECT_POLICY[Y].default_stage,'review','Episode 2 starts in review');
console.log('PASS: '+checks+' registration checks; a commercial registered with its title gets one workbench record and one creation event from the release, never twice and never over an existing record, and an outage changes nothing; starting in review keeps per-commercial request IDs, with only the fourth Dr. Reed pilot on the legacy scheme.');
