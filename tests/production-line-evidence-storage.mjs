import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const moduleUrl=source=>'data:text/javascript;base64,'+Buffer.from(compile(source)).toString('base64');
const model=moduleUrl(fs.readFileSync('lib/production-line/model.ts','utf8').replace("'./final-cut'",JSON.stringify(moduleUrl(fs.readFileSync('lib/production-line/final-cut.ts','utf8'))))),evidence=moduleUrl(fs.readFileSync('lib/production-line/evidence.ts','utf8'));
let source=fs.readFileSync('server/production-line/evidence-store.ts','utf8');
source=source.replace("import {database,media,mediaStore} from '../../lib/db';",'let testDb,testMedia;export function setBindings(db,r2){testDb=db;testMedia=r2;}const database=()=>testDb,media=()=>testMedia,mediaStore=()=>({kind:"folder",readUrl:async()=>null,verify:async()=>null});').replace("from 'zod'",'from '+JSON.stringify(import.meta.resolve('zod'))).replace("from '../../lib/production-line/model'",'from '+JSON.stringify(model)).replace("from '../../lib/production-line/evidence'",'from '+JSON.stringify(evidence));
const m=await import(moduleUrl(source));
const records=[{id:'source-a',hash:'aa'.repeat(32),size:10},{id:'source-b',hash:'aa'.repeat(32),size:10}],rows=records.map(r=>({id:r.id,expected_sha256:r.hash,expected_size:r.size,r2_key:r.id})),line={project_id:'isolated',evidence:{records,claims:[]}};
const db={prepare:()=>({bind:()=>({all:async()=>({results:rows})})})};
m.setBindings(db,{head:async key=>{if(key==='source-a')throw new Error('Synthetic unrelated HEAD outage');return {size:10,checksums:{sha256:Uint8Array.from({length:32},()=>170).buffer}};}});
const result=await m.inspectEvidenceAssets(line,'validation');assert.equal(result[0].storage_state,'unavailable');assert.equal(result[0].url,null);assert.equal(result[1].available,true);
m.setBindings({prepare:()=>{throw new Error('Synthetic catalog outage')}},{});const failed=await m.inspectEvidenceAssets(line,'validation');assert.ok(failed.every(r=>r.storage_state==='unavailable'&&!r.available&&r.url===null));
console.log('PASS: unrelated source HEAD failure is item-local and unavailable; catalog outage cannot fabricate availability or throw away independent review data.');
// ONE FILE, READ BY ITSELF. The bar draws a thumbnail for every shot, and each is this Site's own read of one stored file. That read names its version from the
// saved record and checks the one object it serves. It does not take the full verified read, which looks at every stored object of the commercial, its
// evidence files, every project and the account readings. The verified read stays for the gate, the snapshot, a release and a source file.
{const route=fs.readFileSync('app/api/production-line/route.ts','utf8'),store=fs.readFileSync('server/production-line/store.ts','utf8'),get=route.slice(route.indexOf('export const GET='),route.indexOf('export const POST='));assert.ok(get.length>1500);
 const first=get.indexOf('await readLine('),plain=get.indexOf('await savedLine(');assert.ok(plain>0&&first>plain,'A file asked for by itself still waits on the full verified read');
 // The stage is checked first, for every read. Between that check and the plain file's answer nothing reads the whole line.
 assert.ok(get.indexOf('await requireRollout(projectId,mode)')>0&&get.indexOf('await requireRollout(projectId,mode)')<plain);assert.match(get.slice(plain,first),/return fileOf\(/);
 // The gate, a release and a source file never take the short way.
 const short=/if\(([^{}]*)\) \{\s*(?:\/\/[^\n]*\n\s*)*const line=await savedLine\(/.exec(get)?.[1]||'';for(const key of ['gate','release_id','source_id'])assert.ok(short.includes("!url.searchParams.has('"+key+"')"),'The short way is open to a request that names '+key);
 // One function hands a file back, for both ways in, and it checks the stored object against the version's SHA-256 and size before a byte leaves.
 const serve=route.slice(route.indexOf('async function fileOf('),route.indexOf('export const GET='));assert.equal(route.split('media().get(').length-1,1);assert.ok(serve.includes('media().get('));assert.match(serve,/if\(!storedVersionMatches\(object,version\)\|\|!object\) throw new RuleError\(422,/);assert.match(serve,/expected_sha256=\? AND stage_id LIKE \?/);assert.match(serve,/'Cache-Control':'private, no-store'/,'A stored original is never left in a browser cache');
 // The saved record is read with no look at storage.
 const saved=store.slice(store.indexOf('export async function savedLine('),store.indexOf('export async function readLine('));assert.ok(saved.length>200);assert.doesNotMatch(saved,/media\(\)|\.head\(|inspectEvidenceAssets|rolloutIndex|latestAccountReadings/);assert.match(saved,/line\.project_id!==projectId/);
 console.log('PASS: one stored file is read from the saved record and its own object alone, after the stage check, with the same integrity check and no cache; the gate, the snapshot, a release and a source file keep the full verified read.');}
