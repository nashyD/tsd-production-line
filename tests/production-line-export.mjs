// The export: every table read page by page and every stored object fetched, hashed and judged against what the rows expect, written
// into a folder with a manifest last. Pure and local: a stand-in Site and an in-memory folder, no server and no files.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const X=await importTs('lib/production-line/export-plan.ts'),C=await importTs('app/production-line/export/export-core.ts');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),bytesOf=text=>new TextEncoder().encode(text);

// 1. Take 3s: what is never read, what is written as a marker, which keys are safe paths, and what the rows expect.
{assert.ok(X.skipTable('sqlite_sequence')&&X.skipTable('_cf_KV')&&!X.skipTable('production_lines')&&!X.skipTable('d1_migrations'));
 assert.deepEqual(X.redactRow('production_line_push_settings',{singleton:1,public_key:'pub',private_key:'secret'}),{singleton:1,public_key:'pub',private_key:X.REDACTED_MARK});
 assert.deepEqual(X.redactRow('production_line_push_subscriptions',{owner_id:'o',subscription:'{"endpoint":"x"}'}).subscription,X.REDACTED_MARK);
 assert.deepEqual(X.redactRow('production_lines',{data:'{}'}),{data:'{}'});
 assert.equal(X.filePath('pilot/pilot/abc.png'),'files/pilot/pilot/abc.png');
 for(const bad of ['','../x','a//b','a/./b','a/../b','with space','/abs',null,'x'.repeat(1025)])assert.equal(X.filePath(bad),null,String(bad));
 assert.deepEqual(X.expectationsOf('production_line_assets',[{id:'a1',r2_key:'k1',expected_sha256:'a'.repeat(64),expected_size:3},{id:'a2',r2_key:null},{id:'a3',r2_key:'k3',expected_sha256:'nope'}]),
  [{key:'k1',sha256:'a'.repeat(64),size:3,by:'production_line_assets:a1'},{key:'k3',sha256:null,size:null,by:'production_line_assets:a3'}]);}

// 2. Judging one object: a match, a mismatch, a size that differs, rows that disagree, no row at all, and a key that cannot be a path.
{const h=sha(bytesOf('abc')),e=[{key:'k',sha256:h,size:3,by:'t:1'}];
 assert.deepEqual([X.judgeFile('k',3,h,e).match,X.judgeFile('k',3,h,e).problem],[true,null]);
 assert.match(X.judgeFile('k',3,'f'.repeat(64),e).problem,/differ from the SHA-256/);
 assert.match(X.judgeFile('k',4,h,e).problem,/size differs/);
 assert.match(X.judgeFile('k',3,h,[...e,{key:'k',sha256:'b'.repeat(64),size:3,by:'t:2'}]).problem,/different hashes/);
 assert.deepEqual([X.judgeFile('orphan',3,h,e).match,X.judgeFile('orphan',3,h,e).by,X.judgeFile('orphan',3,h,e).problem],[null,[],null]);
 assert.match(X.judgeFile('../x',3,h,[]).problem,/cannot be written/);assert.match(X.judgeFile('k',3,null,e).problem,/could not be read/);}

// 3. A whole export against a stand-in Site: tables paged over the limit, objects listed in two pages, one object that fails once and then arrives,
//    one whose bytes differ from its row, one that no row names, and one row that names an object the store does not hold.
{const good=bytesOf('SYNTHETIC still'),bad=bytesOf('SYNTHETIC changed'),orphan=bytesOf('SYNTHETIC orphan'),flaky=bytesOf('SYNTHETIC clip');
 const lines=Array.from({length:1203},(_,i)=>({project_id:'p'+i,data:'{"n":'+i+'}',revision:i}));
 const assets=[{id:'a1',r2_key:'pilot/p/still.png',expected_sha256:sha(good),expected_size:good.length},{id:'a2',r2_key:'pilot/p/clip.mp4',expected_sha256:sha(flaky),expected_size:flaky.length},
  {id:'a3',r2_key:'pilot/p/changed.png',expected_sha256:sha(bytesOf('SYNTHETIC original')),expected_size:17},{id:'a4',r2_key:'pilot/p/gone.png',expected_sha256:'c'.repeat(64),expected_size:5}];
 const store=new Map([['pilot/p/still.png',good],['pilot/p/clip.mp4',flaky],['pilot/p/changed.png',bad],['loose/orphan.bin',orphan]]);let flakes=1;const asked=[];
 const site={async json(q){asked.push(q.part+(q.name?':'+q.name:'')+(q.cursor?'@'+q.cursor:''));
   if(q.part==='index')return {status:200,json:{format:X.EXPORT_FORMAT,tables:[{name:'production_lines',rows:1203,redacted:[]},{name:'production_line_assets',rows:4,redacted:[]}]}};
   if(q.part==='table'){const all=q.name==='production_lines'?lines:assets,from=q.cursor?Number(q.cursor.slice(1)):0,rows=all.slice(from,from+500);return {status:200,json:{name:q.name,rows,next:from+500<all.length?'o'+(from+500):null}};}
   if(q.part==='objects'){const keys=[...store.keys()],from=q.cursor?Number(q.cursor):0,page=keys.slice(from,from+3);return {status:200,json:{objects:page.map(k=>({key:k,size:store.get(k).length})),next:from+3<keys.length?String(from+3):null}};}
   return {status:400,json:{error:'Unknown export request'}};},
  async bytes(key){if(key==='pilot/p/clip.mp4'&&flakes-->0)return {status:503,bytes:null};const b=store.get(key);return b?{status:200,bytes:b}:{status:404,bytes:null};}};
 const written=new Map(),folder={async write(path,data){written.set(path,typeof data==='string'?bytesOf(data):data);}},seen=[];
 let t=0;const manifest=await C.runExport({site,folder,sha256:async d=>sha(d),now:()=>new Date(Date.UTC(2026,9,15,14,0,t++)).toISOString(),siteName:'https://example.test',progress:p=>seen.push(p.phase),pause:async()=>{}});
 assert.deepEqual(asked.filter(a=>a.startsWith('table:production_lines')),['table:production_lines','table:production_lines@o500','table:production_lines@o1000']);
 assert.equal(written.get('tables/production_lines.jsonl').length>0,true);const jl=new TextDecoder().decode(written.get('tables/production_lines.jsonl')).trim().split('\n');assert.equal(jl.length,1203);assert.deepEqual(JSON.parse(jl[1202]),lines[1202]);
 assert.deepEqual(manifest.tables.map(t=>[t.name,t.rows,t.file,t.sha256===sha(written.get(t.file))]),[['production_lines',1203,'tables/production_lines.jsonl',true],['production_line_assets',4,'tables/production_line_assets.jsonl',true]]);
 assert.deepEqual([...written.keys()].filter(k=>k.startsWith('files/')).sort(),['files/loose/orphan.bin','files/pilot/p/changed.png','files/pilot/p/clip.mp4','files/pilot/p/still.png']);
 const by=k=>manifest.files.find(f=>f.key===k);
 assert.deepEqual([by('pilot/p/still.png').match,by('pilot/p/clip.mp4').match,by('pilot/p/changed.png').match,by('loose/orphan.bin').match],[true,true,false,null]);
 assert.match(by('pilot/p/changed.png').problem,/differ from the SHA-256/);assert.deepEqual(manifest.missing.map(m=>m.key),['pilot/p/gone.png']);
 assert.deepEqual(manifest.totals,{tables:2,rows:1207,files:4,bytes:good.length+flaky.length+bad.length+orphan.length,matched:2,unreferenced:1,problems:2});assert.equal(manifest.complete,false);
 // The manifest is written last, and it is the manifest returned.
 assert.equal([...written.keys()].at(-1),C.MANIFEST_FILE);assert.deepEqual(JSON.parse(new TextDecoder().decode(written.get(C.MANIFEST_FILE))),manifest);
 assert.deepEqual([...new Set(seen)],['tables','files','manifest','done']);}

// 4. A Site that cannot list its tables stops the export before anything is written, and says why.
{const written=[];await assert.rejects(C.runExport({site:{json:async()=>({status:401,json:{error:'Sign in to export the production line'}}),bytes:async()=>({status:401,bytes:null})},folder:{write:async p=>{written.push(p);}},sha256:async d=>sha(d),now:()=>'2026-10-15T14:00:00.000Z',siteName:'x'}),/Reading the list of tables failed \(401\): Sign in/);
 assert.deepEqual(written,[]);}

// 5. The route reads the database's own catalogue, refuses anything but its four reads, and redacts by the shared rule.
{const src=(await import('node:fs')).readFileSync(new URL('../app/api/production-line/export/route.ts',import.meta.url),'utf8');
 assert.ok(src.includes("FROM sqlite_master WHERE type='table'")&&src.includes('redactRow(name,row)')&&src.includes("identity(req)"));
 assert.doesNotMatch(src,/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE)\b/,'The export route writes nothing');assert.doesNotMatch(src,/media\(\)\.(put|delete)/,'The export route changes no stored object');
 assert.doesNotMatch(src,/export (async )?function (POST|PUT|PATCH|DELETE)/,'The export route takes only GET');}

console.log('PASS: the export pages every table into JSON lines, fetches every stored object with retries, judges each against its rows, lists what is missing or unreferenced, redacts only the two Site-bound push secrets, and writes the manifest last; the route only reads');
