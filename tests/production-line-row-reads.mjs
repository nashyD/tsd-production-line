// ROWS READ. On 2026-10-28 the production Turso database used up the Free plan's 500 million rows read a month and refused every read.
// Turso bills every row a statement scans, and the relay's check, asked every five seconds by each producer's link, counted two whole tables; his page read
// every event, delivery report and account reading of every commercial every fifteen seconds. This suite runs the real migrations and the real route over a
// disposable SQLite file holding many rows of other commercials, traces every statement the relay's check, the gate, his page's poll and the home page send,
// and holds their query plans to the indexes (no table scanned but the few that are read whole by design), and, where this computer's sqlite3 counts the
// rows each statement visits, holds each read to a budget. It holds the check's numbers to the counts they replace through a run of writes, his page's poll
// to a 304 when nothing it shows has moved, and a database that refuses every statement to one sentence everywhere. Synthetic only. No server, hosted data,
// credentials or network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {importTs} from '../scripts/production-line/load-ts.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const done=[];

// 1. THE REFUSAL, told apart from any other error, as libSQL hands it over and wrapped.
const W=await importTs('lib/production-line/database-words.ts');
{const said='BLOCKED: Operation was blocked: SQL read operations are forbidden (reads are blocked, do you need to upgrade your plan?)';
 const libsql=Object.assign(new Error(said),{code:'BLOCKED'}),bare=new Error(said),wrapped=new Error('The read failed',{cause:libsql});
 for(const e of [libsql,bare,wrapped,{code:'BLOCKED'}])assert.equal(W.databaseBlocked(e),true);
 for(const e of [new Error('no such table: production_line_counts'),new Error('SQLITE_BUSY: database is locked'),null,undefined,'BLOCKED',{message:'blocked by the owner'}])assert.equal(W.databaseBlocked(e),false,String(e?.message??e));
 assert.match(W.DATABASE_BLOCKED,/Turso plan is used up/);assert.match(W.DATABASE_BLOCKED,/tell the owner\.$/);assert.equal(W.DATABASE_BLOCKED_CODE,'database_blocked');
 done.push('a database that refuses every statement is told apart from any other error, as libSQL hands it over or wrapped');}

// 2. THE ROUTE, over SQLite with migration 0017, beside many rows of other commercials.
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-row-reads-'));
const keep=new Set(['TSDPL_FIXTURE_COMMERCIALS','NEXT_PUBLIC_TSDPL_ACCOUNTS','TSDPL_OWNER_EMAIL','TSDPL_OWNER_SUBJECT','TZ','PATH','HOME','TMPDIR','TMP','TEMP','LANG','LC_ALL','SystemRoot','TSDPL_ROWS_UNCOUNTED']);
for(const name of Object.keys(process.env))if(process.platform==='win32'?/^(TSDPL_|TURSO_|BLOB_|CLERK_|NEXT_PUBLIC_CLERK|VERCEL|GITHUB_TOKEN)/i.test(name)&&!keep.has(name):!keep.has(name))delete process.env[name];
const file=path.join(tmp,'R.db');
process.env.TSDPL_MEDIA='folder';process.env.TSDPL_DATABASE_URL='file:'+file;process.env.TSDPL_MEDIA_DIR=path.join(tmp,'R-media');
globalThis.fetch=async()=>{throw new Error('Network is forbidden in this fixture');};
const modules=new Map(),nativeRequire=createRequire(import.meta.url);
function load(relative){
 const target=path.resolve(root,relative),found=[target,target+'.ts',target+'.tsx',target+'.json',path.join(target,'index.ts')].find(name=>fs.existsSync(name)&&fs.statSync(name).isFile());
 assert.ok(found?.startsWith(root+path.sep),'Only repository source is loaded');
 if(modules.has(found))return modules.get(found).exports;
 const mod={exports:{}};modules.set(found,mod);
 if(found.endsWith('.json')){mod.exports=JSON.parse(fs.readFileSync(found,'utf8'));return mod.exports;}
 const source=ts.transpileModule(fs.readFileSync(found,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const require=name=>{if(name==='next/server')return {after:()=>{}};if(name.startsWith('.'))return load(path.relative(root,path.resolve(path.dirname(found),name)));
  assert.ok(name.startsWith('node:')||['@libsql/client','zod'].includes(name),'Unexpected dependency: '+name);return nativeRequire(name);};
 new Function('require','module','exports',source+'\n//# sourceURL='+found)(require,mod,mod.exports);
 return mod.exports;
}
const migrate=spawnSync(process.execPath,[path.join(root,'scripts/vercel/migrate.mjs')],{cwd:root,env:{...process.env},encoding:'utf8',timeout:30000});
assert.equal(migrate.status,0,migrate.stderr+migrate.stdout);
const sql=load('lib/storage/sql.ts'),api=load('app/api/production-line/route.ts'),store=load('server/production-line/store.ts'),tokens=load('lib/production-line/link-tokens.ts');
const Y='715b3745-ffdf-4635-a5cd-a906dcda20dd',OTHER='f70a89f5-1884-4a58-8ee3-2dbaf44b4e39',host='127.0.0.1:43995',origin='http://'+host,OWNER='SYNTHETIC-owner';
const db=sql.sqlDatabase(),client=db.client,run=(q,...a)=>db.prepare(q).bind(...a).run(),one=async(q,...a)=>db.prepare(q).bind(...a).first();
const ownerHeaders={host,origin,'x-tsdpl-caller':'local','x-tsdpl-user-id':OWNER};
let linkId='',linkSecret='';
const linkHeaders=()=>({host,'x-tsdpl-caller':'link','x-tsdpl-user-id':'tsdpl-link:'+linkId,'x-tsdpl-link-projects':Y,accept:'*/*'});
const GET=(query,headers)=>api.GET(new Request(origin+'/api/production-line?'+query,{headers:new Headers(headers)}));
// Every statement sent while a read runs, with its arguments.
let trace=null;
{const ex=client.execute.bind(client),ba=client.batch.bind(client);
 client.execute=async s=>{if(trace)trace.push(typeof s==='string'?{sql:s,args:[]}:{sql:s.sql,args:[...(s.args||[])]});return ex(s);};
 client.batch=async(list,mode)=>{if(trace)for(const s of list)trace.push({sql:s.sql,args:[...(s.args||[])]});return ba(list,mode);};}
const traced=async fn=>{trace=[];try{const answer=await fn();return {answer,statements:trace};}finally{trace=null;}};
// A statement the relay, his page or the home page sends is a read over an index. Only these tables are read whole, by design, and each holds a handful of
// rows: every commercial for the page's list, every stored stage, the lessons in force, and the two heartbeat tables for the home page.
const WHOLE=new Set(['projects','production_line_rollout','production_line_lessons','production_line_relay_beats','production_line_guard_beats','production_line_leads']);
// Plans are read on a connection of their own, closed after each read, so nothing they prepare is left open beside the app's own connections.
function plans(statements){
 const out=[],own=new DatabaseSync(file,{readOnly:true});
 try{for(const s of statements){if(!/^\s*SELECT/i.test(s.sql))continue;out.push({sql:s.sql,steps:own.prepare('EXPLAIN QUERY PLAN '+s.sql).all(...s.args.map(a=>typeof a==='bigint'?Number(a):a)).map(row=>String(row.detail))});}}finally{own.close();}
 return out;
}
// The home page's open questions are read in order over the index of open questions alone, which holds only those still waiting on him.
const PARTIAL=/ USING (?:COVERING )?INDEX production_line_asks_open\b/;
const scanned=(list,allowed=WHOLE)=>list.flatMap(p=>p.steps.filter(step=>{const m=/^SCAN (?!CONSTANT ROW)(\w+)/.exec(step);return m&&!allowed.has(m[1])&&!PARTIAL.test(step);}).map(step=>step+' · '+p.sql.slice(0,120)));
// Where this computer's sqlite3 counts the rows each loop visits (.scanstats), the reads are counted on a copy of the file, as Turso counts them.
const scanstats=process.env.TSDPL_ROWS_UNCOUNTED==="1"?false:(()=>{const r=spawnSync('sqlite3',[':memory:'],{input:'.scanstats on\ncreate table t(a);insert into t values(1),(2);select a from t;\n',encoding:'utf8'});return r.status===0&&/loops=1 rows=2/.test(r.stdout||'');})();
function rowsRead(statements){
 const copy=path.join(tmp,'count-'+randomUUID()+'.db');const b=spawnSync('sqlite3',[file,'.backup '+copy],{encoding:'utf8'});assert.equal(b.status,0,b.stderr);
 const lit=v=>v===null||v===undefined?'NULL':typeof v==='number'||typeof v==='bigint'?String(v):"'"+String(v).replaceAll("'","''")+"'";
 let script='.scanstats on\n.mode list\n.output /dev/null\n';
 statements.forEach((s,i)=>{script+='.output stdout\n.print @@ '+i+'\n.output /dev/null\n.parameter clear\n';s.args.forEach((a,j)=>{script+='.parameter set ?'+(j+1)+' '+lit(a)+'\n';});script+='.output stdout\n'+s.sql.replace(/;\s*$/,'')+';\n.output /dev/null\n';});
 const r=spawnSync('sqlite3',[copy],{input:script,encoding:'utf8',maxBuffer:1<<26});fs.rmSync(copy,{force:true});
 let rows=0;for(const line of (r.stdout||'').split('\n')){const m=/(?:SCAN|SEARCH) .*\(loops=\d+ rows=(\d+)\)/.exec(line);if(m)rows+=Number(m[1]);}
 return rows;
}
try{
 // The website spot set up on its first read, a token for its link, and many rows of another commercial in every table these reads filter.
 assert.equal((await GET('project_id='+Y,ownerHeaders)).status,200);assert.equal((await GET('project_id='+OTHER,ownerHeaders)).status,200);
 {const made=await tokens.issueLinkToken('SYNTHETIC Mac',[Y],OWNER);linkId=made.token.id;linkSecret=made.secret;}
 const at=n=>new Date(Date.parse('2026-10-20T00:00:00Z')+n*60000).toISOString(),hex=n=>(randomUUID().replaceAll('-','')+randomUUID().replaceAll('-','')).slice(0,n);
 await db.prepare('CREATE TABLE IF NOT EXISTS media_objects (key TEXT PRIMARY KEY NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, content_type TEXT, verified_at TEXT NOT NULL)').run();
 const MANY=1500;
 for(let i=0;i<MANY;i++){
  const key='production-line/'+OTHER+'/'+randomUUID();
  await run('INSERT INTO production_line_assets (id,project_id,stage_id,version,name,mime,source,r2_key,expected_sha256,expected_size,size,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',randomUUID(),OTHER,'line:S1:clip','1','SYNTHETIC.mp4','video/mp4','session',key,hex(64),10,10,at(i));
  await run('INSERT INTO media_objects (key,size,sha256,content_type,verified_at) VALUES (?,?,?,?,?)',key,10,hex(64),'video/mp4',at(i));
  await run('INSERT INTO production_line_source_files (id,project_id,mode,expected_sha256,expected_size,r2_key,created_at) VALUES (?,?,?,?,?,?,?)',randomUUID(),OTHER,'pilot',hex(64),5,'s/'+randomUUID(),at(i));
  await run('INSERT INTO production_line_events (id,project_id,request_hash,actor,kind,data,created_at) VALUES (?,?,?,?,?,?,?)',OTHER+':e:'+randomUUID(),OTHER,hex(64),OWNER,'decision','{}',at(i));
  await run('INSERT INTO production_line_delivery (id,project_id,request_hash,actor,kind,line_revision,decision_ids,at,created_at) VALUES (?,?,?,?,?,?,?,?,?)',OTHER+':r:'+randomUUID(),OTHER,hex(64),'tsdpl-link:x',i%3?'carried':'seen',i%3?i:null,i%3?null:'[]',at(i),at(i));
  if(i<400)await run('INSERT INTO production_line_account_readings (id,project_id,request_hash,actor,account_id,amount_minor,scale,unit,plan,observed_at,reported_by,source,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',OTHER+':r:'+randomUUID(),OTHER,hex(64),'x',['main','mcp','team','spare'][i%4],100+i,1,'credits',null,at(i),'relay','relay_reading',at(i));
 }
 // A few rows of the website spot's own, so its reads have something to find.
 for(let i=0;i<12;i++){const key='production-line/'+Y+'/'+randomUUID();await run('INSERT INTO production_line_assets (id,project_id,stage_id,version,name,mime,source,r2_key,expected_sha256,expected_size,size,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',randomUUID(),Y,'line:S1:clip','1','SYNTHETIC.mp4','video/mp4','session',i%4?key:null,hex(64),10,10,at(i));if(i%4)await run('INSERT INTO media_objects (key,size,sha256,content_type,verified_at) VALUES (?,?,?,?,?)',key,10,hex(64),'video/mp4',at(i));}

 // 3. THE CHECK, THE GATE, HIS PAGE'S POLL AND THE HOME PAGE: no table scanned but those read whole by design, and the reads within budget.
 const asLink=async query=>{await tokens.linkTokenFor('Bearer '+linkSecret);return GET(query,linkHeaders());};
 for(const warm of ['probe=1&relay=1&guard=on','gate=1'])assert.equal((await asLink('project_id='+Y+'&'+warm)).status,200);
 // The home page's first read saves the setup of every registered commercial still waiting for it, once each and never again (registered-setup.ts), as the
 // website spot's own first read does above. The budget holds the read every open home page repeats after that: one more registered commercial adds two
 // statements to it, where its one-time setup would add a dozen to a cold read (measured for release W: 16 to 18 warm, 36 to 48 cold).
 assert.equal((await GET('overview=1',ownerHeaders)).status,200);
 const first=await GET('project_id='+Y,ownerHeaders),tag=first.headers.get('etag');assert.equal(first.status,200);assert.match(tag||'',/^W\/"[0-9a-f]{32}"$/,'His page\'s snapshot carries its tag');
 const paths={
  check:()=>asLink('project_id='+Y+'&probe=1&relay=1&guard=on'),
  gate:()=>asLink('project_id='+Y+'&gate=1'),
  poll:()=>GET('project_id='+Y,{...ownerHeaders,'if-none-match':tag}),
  page:()=>GET('project_id='+Y,ownerHeaders),
  home:()=>GET('overview=1',ownerHeaders)
 };
 // Statements per read, and rows: a check reads a handful of rows in a handful of statements, and so does a poll that finds nothing moved. A full read of
 // one commercial reads its own rows and none of the other's 1,500 of each kind.
 const budget={check:{statements:4,rows:20},gate:{statements:24,rows:200},poll:{statements:3,rows:24},page:{statements:30,rows:300},home:{statements:40,rows:300}};
 const seen={};
 for(const [name,fn] of Object.entries(paths)){
  const {answer,statements}=await traced(fn);assert.equal(answer.status,name==='poll'?304:200,name+' · '+(answer.status===503?await answer.clone().text():''));
  const found=scanned(plans(statements),name==='check'?new Set():name==='poll'?new Set(['production_line_rollout']):WHOLE);assert.deepEqual(found,[],name+' scans a table');
  assert.ok(statements.length<=budget[name].statements,name+' sends '+statements.length+' statements');
  seen[name]={statements:statements.length,rows:scanstats?rowsRead(statements):null};if(scanstats)assert.ok(seen[name].rows<=budget[name].rows,name+' reads '+seen[name].rows+' rows');
 }
 done.push('the relay\'s check reads '+(seen.check.rows??'a few')+' rows in '+seen.check.statements+' statements, the gate '+(seen.gate.rows??'its own')+', his page\'s unchanged poll '+(seen.poll.rows??'a few')+', a full read of his page '+(seen.page.rows??'its own')+' and the home page '+(seen.home.rows??'its own')+(scanstats?'':' (rows not counted: this sqlite3 has no .scanstats)')+', with no table scanned but the few read whole by design, beside 1,500 rows of a delivered commercial in each table');

 // 4. THE CHECK'S NUMBERS stay what the counts they replace say, through every kind of write: a file stored, a row moved between commercials, a stored file
 // let go, a row removed, a source stored, a question asked and answered and dismissed, a lesson kept, an act done and undone.
 {const open=await load('server/production-line/rollout-store.ts').requireRollout(Y,'pilot'),same=async what=>{const counted=await store.probe(open,'pilot'),kept=(await store.check(open,'pilot')).answer;for(const k of ['line_revision','assets_stored','sources_stored','lessons_rev','asks_rev'])assert.equal(kept[k],counted[k],what+' · '+k);};
  await same('as migrated');
  const a=randomUUID();await run('INSERT INTO production_line_assets (id,project_id,stage_id,version,name,mime,source,expected_sha256,expected_size,size,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',a,Y,'line:S2:clip','1','x.mp4','video/mp4','session',hex(64),1,1,at(1));await same('a file waits for its bytes');
  await run('UPDATE production_line_assets SET r2_key=? WHERE id=?','k/'+a,a);await same('its bytes stored');
  await run('UPDATE production_line_assets SET stage_id=? WHERE id=?','other:S2',a);await same('moved off the line');
  await run('UPDATE production_line_assets SET stage_id=?,project_id=? WHERE id=?','line:S2:clip',OTHER,a);await same('moved to another commercial');
  await run('UPDATE production_line_assets SET project_id=? WHERE id=?',Y,a);await same('moved back');
  await run('UPDATE production_line_assets SET r2_key=NULL WHERE id=?',a);await same('its bytes let go');
  await run('UPDATE production_line_assets SET r2_key=? WHERE id=?','k2/'+a,a);await run('DELETE FROM production_line_assets WHERE id=?',a);await same('removed');
  const s=randomUUID();await run('INSERT INTO production_line_source_files (id,project_id,mode,expected_sha256,expected_size,created_at) VALUES (?,?,?,?,?,?)',s,Y,'pilot',hex(64),1,at(2));await run('UPDATE production_line_source_files SET r2_key=? WHERE id=?','s/'+s,s);await same('a source stored');
  await run('UPDATE production_line_source_files SET mode=? WHERE id=?','validation',s);await same('a source in the other workspace');
  const q=(id,more={})=>run('INSERT INTO production_line_asks (id,project_id,step,question,choices,recommended,session,created_at,request_id,request_hash,actor,received_at,answered_at,dismissed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,Y,null,'SYNTHETIC question?','[]',null,'S',at(3),'req-'+id,hex(64),'x',at(3),more.answered??null,more.dismissed??null);
  const k1=randomUUID(),k2=randomUUID();await q(k1);await q(k2,{answered:at(4)});await same('two questions, one answered');
  await run('UPDATE production_line_asks SET dismissed_at=? WHERE id=?',at(5),k1);await same('one dismissed');await run('DELETE FROM production_line_asks WHERE id=?',k2);await same('one removed');
  await run('INSERT INTO production_line_lessons (id,project_id,request_hash,actor,kind,lesson_id,number,words,rule,scope,family,from_ref,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',randomUUID(),Y,hex(64),OWNER,'add','L1',1,'Keep the sky blue','sky','all','look',null,at(6));await same('a lesson kept');
  const counts=async()=>Number((await one("SELECT n FROM production_line_counts WHERE name=?",'acts:'+Y))?.n??0),actsNow=async()=>Number((await one('SELECT COUNT(*)+COUNT(undone_at) AS n FROM production_line_acts WHERE project_id=?',Y)).n);
  const e=randomUUID();await run("INSERT INTO production_line_acts (event_id,project_id,request_id,act,body,result,before,summary,his_words,said_at,done_by,done_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",e,Y,'r-'+e,'set_hold','{}','{}','{}','A hold','Hold it for now please',at(7),'x',at(7));assert.equal(await counts(),await actsNow(),'an act done');
  await run('UPDATE production_line_acts SET undone_at=?,undone_by=? WHERE event_id=?',at(8),OWNER,e);assert.equal(await counts(),await actsNow(),'an act undone');
  done.push('the check\'s numbers stay what the counts they replace say through files stored, moved, let go and removed, sources stored, questions asked, answered, dismissed and removed, a lesson kept and an act done and undone');}

 // 5. HIS PAGE'S POLL. Unchanged, it is a 304 that carries the time, the build and both heartbeats, fresh; anything it is built from that moves makes it a full read.
 {let tagNow=(await GET('project_id='+Y,ownerHeaders)).headers.get('etag');const poll=()=>GET('project_id='+Y,{...ownerHeaders,'if-none-match':tagNow});
  const quiet=await poll();assert.equal(quiet.status,304);assert.equal(await quiet.text(),'');assert.equal(quiet.headers.get('etag'),tagNow);assert.ok(quiet.headers.get('x-tsdpl-build'));
  assert.ok(Math.abs(Date.parse(quiet.headers.get('x-tsdpl-server-time'))-Date.now())<60000);
  const beats=JSON.parse(quiet.headers.get('x-tsdpl-beats'));assert.equal(beats.guard.state,'on');assert.ok(Date.parse(beats.relay.last_seen)>0);
  // The relay's heartbeat moves on its own: the poll stays a 304 and says the new time.
  await run('UPDATE production_line_relay_beats SET last_seen=? WHERE project_id=?','2099-01-01T00:00:00.000Z',Y);const later=await poll();assert.equal(later.status,304);assert.equal(JSON.parse(later.headers.get('x-tsdpl-beats')).relay.last_seen,'2099-01-01T00:00:00.000Z');
  for(const [what,move] of [['a delivery report',()=>run("INSERT INTO production_line_delivery (id,project_id,request_hash,actor,kind,line_revision,decision_ids,at,created_at) VALUES (?,?,?,?,'carried',1,NULL,?,?)",Y+':r:'+randomUUID(),Y,hex(64),'x',at(9),at(9))],
   ['an account reading',()=>run('INSERT INTO production_line_account_readings (id,project_id,request_hash,actor,account_id,amount_minor,scale,unit,plan,observed_at,reported_by,source,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',Y+':r:'+randomUUID(),Y,hex(64),'x','team',5,1,'credits',null,at(10),'relay','relay_reading',at(10))],
   ['a stored file',()=>run('UPDATE production_line_assets SET r2_key=? WHERE project_id=? AND r2_key IS NULL AND rowid=(SELECT MIN(rowid) FROM production_line_assets WHERE project_id=? AND r2_key IS NULL)','late/'+randomUUID(),Y,Y)],
   ['the record itself',()=>run('UPDATE production_lines SET revision=revision+1 WHERE project_id=?',Y)],
   ['another commercial\'s stage',()=>run("INSERT INTO production_line_rollout (project_id,stage,revision,last_event_id,updated_at) VALUES (?,?,?,?,?)",OTHER,'intake',1,'x',at(11))]]){
   await move();const moved=await poll();assert.equal(moved.status,200,what);const next=moved.headers.get('etag');assert.ok(next&&next!==tagNow,what);tagNow=next;assert.equal((await poll()).status,304,what+', then nothing more');}
  // Only his page's plain read is answered this way. A link's read, a read that names anything more, and a stale tag get the full answer.
  assert.equal((await GET('project_id='+Y+'&export=1',{...ownerHeaders,'if-none-match':tagNow})).status,200);
  assert.equal((await GET('project_id='+Y,{...ownerHeaders,'if-none-match':'W/"00000000000000000000000000000000"'})).status,200);
  await tokens.linkTokenFor('Bearer '+linkSecret);assert.equal((await GET('project_id='+Y+'&gate=1',{...linkHeaders(),'if-none-match':tagNow})).status,200);
  // The tag is his and this build's: another viewer's poll with it gets the full answer.
  assert.equal((await GET('project_id='+Y,{...ownerHeaders,'x-tsdpl-user-id':'SYNTHETIC-other','if-none-match':tagNow})).status,200);
  done.push('his page\'s poll is a 304 with the time, the build and both heartbeats while nothing it shows has moved, and a full read once a delivery report, an account reading, a stored file, the record or a stage moves; a link, an export, another viewer and a stale tag always read in full');}

 // 6. A DATABASE THAT REFUSES EVERY STATEMENT: the relay's check, the gate, his page and the home page each answer 503 with the one sentence and its code.
 {const ex=client.execute,ba=client.batch,refusal=()=>Object.assign(new Error('BLOCKED: Operation was blocked: SQL read operations are forbidden (reads are blocked, do you need to upgrade your plan?)'),{code:'BLOCKED'});
  client.execute=async()=>{throw refusal();};client.batch=async()=>{throw refusal();};
  try{
   for(const [what,query,headers] of [['the check','project_id='+Y+'&probe=1&relay=1&guard=on',linkHeaders()],['the gate','project_id='+Y+'&gate=1',linkHeaders()],['his page','project_id='+Y,ownerHeaders],['his page\'s poll','project_id='+Y,{...ownerHeaders,'if-none-match':'W/"x"'}],['the home page','overview=1',ownerHeaders]]){
    const r=await GET(query,headers);assert.equal(r.status,503,what);assert.deepEqual(await r.json(),{error:W.DATABASE_BLOCKED,code:'database_blocked'},what);
   }
   await assert.rejects(tokens.linkTokenFor('Bearer '+linkSecret),e=>W.databaseBlocked(e),'The token lookup passes the refusal on to the proxy');
  }finally{client.execute=ex;client.batch=ba;}
  // The proxy answers the token lookup's refusal in the same words, and the relay holds the gate on them: read here from the sources that do it.
  const proxy=fs.readFileSync(path.join(root,'proxy.ts'),'utf8'),core=fs.readFileSync(path.join(root,'app/production-line/relay/relay-core.ts'),'utf8');
  assert.match(proxy,/catch\(error\)\{if\(databaseBlocked\(error\)\)return NextResponse\.json\(\{error:DATABASE_BLOCKED,code:DATABASE_BLOCKED_CODE\},\{status:503/);
  assert.match(core,/if\(status===503&&json\?\.code===DATABASE_BLOCKED_CODE&&!report\)throw new Halt\(\{kind:'blocked'/);
  done.push('a database that refuses every statement is answered 503 with one sentence and its code by the check, the gate, his page, its poll and the home page, the token lookup passes it on to the proxy, and the relay holds the gate on it');}
}finally{sql.resetSqlDatabase?.();try{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:200});}catch(error){if(process.platform!=='win32')throw error;}}
for(const line of done)console.log('PASS: '+line);
