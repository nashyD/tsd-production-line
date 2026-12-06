// The stored sources a session binds its guide and scene to: the Site's reply, the strict reading the relay and the tool share, and the rule that turns a
// guide file and a scene file into exactly one stored, available, linked pair or a refusal that says why. Pure: no server, no browser, no network.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const S=await importTs('lib/production-line/sources.ts'),M=await importTs('lib/production-line/model.ts'),R=await importTs('app/production-line/relay/relay-core.ts');
const sha=s=>createHash('sha256').update(s).digest('hex'),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),T='2026-10-13T12:00:00.000Z';
const record=(n,kind,hash,more={})=>({id:id(n),kind,name:kind+'-'+n,mime:kind==='scene_project'?'application/octet-stream':'image/png',size:1000+n,hash,source_time:null,provenance:'Synthetic test record.',limitations:'Synthetic test record.',related_ids:[],supersedes:null,created_at:T,recorded_by:'test',external_id:'test-project:'+kind+'-'+n+':'+hash.slice(0,8),...more});
const line=M.seedLine('test-project');line.revision=93;
line.evidence={claims:[],notes:[],observations:[],records:[
 record(1,'scene_project',sha('set v26')),
 record(2,'structural_guide',sha('shot 2 view'),{related_ids:[id(1)]}),
 // A corrected guide with the same bytes as the one it supersedes, now linked to the scene.
 record(3,'structural_guide',sha('shot 3 view'),{related_ids:[]}),
 record(4,'structural_guide',sha('shot 3 view'),{related_ids:[id(1)],supersedes:id(3)}),
 // A second scene and a guide whose bytes are stored twice, both linked and neither superseded.
 record(5,'scene_project',sha('set v27')),
 record(6,'structural_guide',sha('shot 4 view'),{related_ids:[id(5)]}),
 record(7,'structural_guide',sha('shot 4 view'),{related_ids:[id(5)]}),
 // A guide whose stored bytes cannot be read, and one with a label shaped like a local path, which is never shown.
 record(8,'structural_guide',sha('shot 5 view'),{related_ids:[id(1)]}),
 record(9,'appearance_reference',sha('likeness'),{external_id:'/Users/someone/Desktop/face.png'}),
 // Records that cannot be a row at all.
 {...record(10,'structural_guide',sha('x')),id:'not-a-uuid'},{...record(11,'structural_guide','short')},
]};
const assets=line.evidence.records.map(r=>({id:r.id,available:r.id!==id(8)}));

// The Site's reply: one row per record of this commercial, nothing else, with availability from storage.
const file=S.sourcesFor('test-project',line,assets,T);
assert.equal(file.format,'tsdpl-sources.v1');assert.equal(file.line_revision,93);assert.equal(file.sources.length,9,'A row needs a real id and a full hash');
assert.deepEqual(Object.keys(file.sources[0]).sort(),['available','external_id','id','kind','mime','related_ids','sha256','size','supersedes']);
assert.equal(file.sources.find(r=>r.id===id(8)).available,false);assert.equal(file.sources.find(r=>r.id===id(9)).external_id,null,'A label that looks like a path is never shown');
assert.ok(!JSON.stringify(file).includes('Synthetic test record'),'No provenance or limitation words travel in this file');

// The strict reading shared by the relay and the tool: exactly this shape, for this commercial, or no file at all.
const read=S.readSources(JSON.parse(JSON.stringify({...file,read_at:T})),'test-project');assert.ok(read);assert.equal(read.sources.length,9);
assert.equal(S.readSources(file,'another-project'),null);
for(const change of [f=>f.extra=1,f=>f.format='tsdpl-sources.v2',f=>f.sources[0].extra=1,f=>f.sources[0].sha256='abc',f=>f.sources[1]=f.sources[0],f=>f.sources[0].related_ids=['../x'],f=>f.sources[0].available='yes',f=>f.sources[0].external_id='https://example.com/x',f=>f.line_revision=-1,f=>f.sources=new Array(1001).fill(f.sources[0])]){
 const copy=JSON.parse(JSON.stringify(file));change(copy);assert.equal(S.readSources(copy,'test-project'),null);
}

// Resolution: exactly one stored, available, linked pair.
const pick=(guide,scene)=>S.resolveGuideAndScene(read,{guide:guide&&sha(guide),scene:scene&&sha(scene)});
assert.deepEqual(pick('shot 2 view','set v26'),{guide:{source_id:id(2),sha256:sha('shot 2 view')},scene:{source_id:id(1),sha256:sha('set v26')},refusals:[]});
assert.deepEqual(pick('shot 3 view','set v26').guide,{source_id:id(4),sha256:sha('shot 3 view')},'The correcting guide that names the scene is chosen over the one it supersedes');
assert.match(pick('shot 4 view','set v27').refusals.join(' '),/More than one stored guide has these bytes: .*00000000-0000-4000-8000-000000000006.*00000000-0000-4000-8000-000000000007/);
assert.match(pick('shot 5 view','set v26').refusals.join(' '),/cannot be read on the Site right now/);
assert.match(pick('shot 2 view','set v27').refusals.join(' '),/no stored copy of it is linked to that scene/);
assert.match(pick('never handed off','set v26').refusals.join(' '),/not stored yet/);
assert.match(pick('shot 2 view','never stored set').refusals.join(' '),/scene file is not stored yet/);
assert.deepEqual(pick('likeness','set v26').guide,undefined,'Only a structural guide is a guide');

// The relay asks for the sources with one read-only request on its closed list, and asks for nothing else that way.
assert.ok(R.ALLOWED.sources&&R.ALLOWED.sources.method==='GET'&&R.ALLOWED.sources.action===null&&R.ALLOWED.sources.body===null);
const get=query=>({kind:'sources',method:'GET',path:'/api/production-line?'+new URLSearchParams(query),headers:{},body:null});
assert.ok(R.permitted(get({project_id:'test-project',sources:'1'}),'test-project'));
for(const query of [{project_id:'test-project',sources:'2'},{project_id:'other',sources:'1'},{project_id:'test-project',sources:'1',gate:'1'},{project_id:'test-project'}])assert.ok(!R.permitted(get(query),'test-project'),JSON.stringify(query));
assert.ok(!R.permitted({...get({project_id:'test-project',sources:'1'}),method:'POST'},'test-project'));
console.log('PASS: stored sources. The Site\'s reply carries ids, hashes, kinds, links and availability only; the shared reading takes exactly that shape for one commercial; a guide and a scene file resolve to exactly one stored, available, linked pair or are refused with the reason; the relay reads them with one read-only request.');
