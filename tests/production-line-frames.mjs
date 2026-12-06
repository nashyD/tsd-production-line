// Frames: a 3D frame beside every still. A commercial he moves to Frames gets a 3D frame step per shot, its Scene and Animatic steps
// leave the plan with their history kept, every still keeps its state, each still waits on its own shot's 3D frame before anything is bought or placed there,
// and the move brings each shot's frame in from a render the commercial already stores, approved only where it is the guide his approved still was checked
// against. A commercial that has not moved reads exactly as before. Pure and local: no server, no files.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const model=await importTs('lib/production-line/model.ts'),G=await importTs('lib/production-line/gate.ts'),C=await importTs('lib/production-line/candidates.ts');
const F=await importTs('lib/production-line/frames.ts'),P=await importTs('lib/production-line/plan-change.ts'),R=await importTs('lib/production-line/producer-review.ts');
const T0=Date.parse('2026-10-15T12:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),PROJECT='pilot';
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard','frame'].includes(role)?'image/png':'video/mp4';
const uuidOf=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');

// A commercial built through the application's own rules: the early steps approved, four shots. S1 and S2 have approved stills, S3 a still he sent back and
// S4 none. Stored renders: the scene, S1's -guide (its still was checked against it), S2's -guide and a newer display-only -frame, S3's -guide, a render of
// another commercial labelled like S4's and a superseded S4 guide.
function world(opts={}){
 const line=model.seedLine(PROJECT,'Synthetic owner');line.revision=300;line.plan_version=5;line.candidates={};const have={},readable=new Set();let n=0,clock=T0-7200000;
 line.shots=opts.shots||[{id:'S1',title:'Opening catch'},{id:'S2',title:'Close-up asks'},{id:'S3',title:'Trumpet'},{id:'S4',title:'Treatment'}];
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>uuidOf(++n);
 const put=(id,stored)=>{const role=node(id).role,v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash:sha('bytes '+(++n)),size:100,mime:media(role),duration_ms:media(role).startsWith('image')||role==='script'?null:5000,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=1000),created_by:'synthetic'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]=stored?{via:'relay',tier:null,withdrawn_at:null,produced_by:'synthetic-session',job:null,...stored}:{via:'owner',tier:null,withdrawn_at:null};return v;};
 const decide=(v,decision='approved',scopes=node(v.node_id).scopes)=>{const timed=/^(video|audio)\//.test(v.mime);if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:timed,heard_audio:timed});
  const d={id:uuid(),version_id:v.id,hash:v.hash,decision,scopes,note:decision==='approved'?'':'SYNTHETIC change',actor:'synthetic',created_at:iso(clock+=1000),watched_entire:timed,heard_audio:timed,input_versions:{...v.input_versions}};line.decisions.push(d);return d;};
 const record=(label,kind='structural_guide',more={})=>{const hash=sha('render '+label+' '+(++n)),r={id:uuid(),kind,name:label+'.png',mime:kind==='scene_project'?'model/gltf-binary':'image/png',size:200,hash,source_time:null,provenance:'SYNTHETIC',limitations:'SYNTHETIC',related_ids:[],supersedes:null,created_at:iso(clock+=1000),recorded_by:'synthetic',external_id:(more.project||PROJECT)+':'+label+':'+hash.slice(0,8),...more};delete r.project;(line.evidence??={records:[],claims:[]}).records.push(r);if(more.readable!==false)readable.add(r.id);delete r.readable;return r;};
 const scene=record('fourth-v27','scene_project');
 const guides={S1:record('s1-guide',undefined,{related_ids:[scene.id]}),S2:record('s2-guide',undefined,{related_ids:[scene.id]}),S3:record('s3-guide',undefined,{related_ids:[scene.id]})};
 const review=guide=>({producer_review:{shot_id:'x',guide:{source_id:guide.id,sha256:guide.hash},scene:{source_id:scene.id,sha256:scene.hash}}});
 for(const id of ['script','scene','voice','animatic'])decide(put(id));
 const stills={S1:put('S1:reference',review(guides.S1)),S2:put('S2:reference',review(guides.S2)),S3:put('S3:reference',review(guides.S3))};
 decide(stills.S1);decide(stills.S2);decide(stills.S3,'changes_requested');
 const s2frame=record('s2-frame',undefined,{related_ids:[scene.id]});
 const old4=record('s4-guide'),other=record('s4-guide',undefined,{project:'cove'});record('s4-guide',undefined,{readable:false});
 const state=id=>model.statusFor(line,id,have),steps=()=>model.nodes(line).map(x=>({...x,...model.statusFor(line,x.id,have)}));
 const snapshot=()=>({mode:'pilot',rollout:{project_id:PROJECT,stage:'review',ceiling:'review',default_stage:'disabled',validation:false,revision:3,updated_at:iso(T0-7200000),storage:'ready'},line,steps:steps(),server_time:iso(clock+5000)});
 const file=()=>({...G.gateFor(snapshot(),iso(clock+5000)),checked_at:iso(clock+345000),read_at:iso(clock+305000),answers:[]});
 const ask=(more={})=>({quote:0,send:[],now:clock+345000,project_id:PROJECT,...more});
 const statuses=()=>Object.fromEntries(steps().map(s=>[s.id,{state:s.state,reasons:s.reasons}]));
 const move=()=>{const moved=F.moveToFrames(line,have,id=>readable.has(id),'synthetic-owner',iso(clock+=1000),PROJECT+':move-1',uuid);for(const p of moved.placed)have[p.version.asset_id]=true;return moved;};
 return {line,have,node,put,decide,record,state,file,ask,statuses,move,scene,guides,stills,s2frame,other,old4,readable,tick:ms=>{clock+=ms;},get now(){return iso(clock+10000);}};
}
const ids=line=>model.nodes(line).map(n=>n.id);

// 1. A commercial that has not moved reads exactly as before: Scene and Animatic, no 3D frame steps, each still under the animatic.
{const w=world();assert.equal(model.framesOn(w.line),false);assert.equal(w.line.frames,undefined);
 assert.deepEqual(ids(w.line).slice(0,4),['script','scene','voice','animatic']);assert.ok(!ids(w.line).some(id=>id.endsWith(':frame')));
 assert.deepEqual(w.node('S1:reference').depends_on,['animatic']);assert.equal(w.node('S1:reference').opened_by,undefined);assert.deepEqual(w.node('final').depends_on.slice(0,1),['animatic']);
 assert.ok(G.readGateFile(w.file()),'The gate of a commercial that has not moved reads');}

// 2. Which render each shot's 3D frame comes from: the newest -frame, else the newest -guide, else the guide its still was checked against. Another
//    commercial's render, an unreadable one and a label of another shot are passed over. Carried approved only where it is that very guide of an approved still.
{const w=world(),plan=F.framesMovePlan(w.line,w.have,id=>w.readable.has(id));
 assert.deepEqual(plan.map(m=>[m.shot_id,m.came_from,m.from?.id??null,m.carried_from]),[['S1','guide',w.guides.S1.id,w.stills.S1.id],['S2','frame',w.s2frame.id,null],['S3','guide',w.guides.S3.id,null],['S4','guide',w.old4.id,null]]);
 assert.notEqual(plan[3].from.id,w.other.id,'Another commercial\'s render is never brought in');
 assert.deepEqual(F.renderOf(PROJECT,w.s2frame),{slug:'s2',kind:'frame'});assert.equal(F.renderOf(PROJECT,w.other),null);assert.equal(F.renderOf(PROJECT,{...w.guides.S1,hash:sha('other bytes')}),null,'An id whose bytes disagree is no render');
 assert.equal(F.renderOf(PROJECT,{...w.guides.S1,mime:'video/mp4'}),null);assert.equal(F.renderSlug('LR-07'),'lr-07');assert.equal(F.renderSlug('shotLR-09-1'),'shotlr-09-1');}

// 3. The move: one save. Frames on, Scene and Animatic gone from the plan with their files kept, each shot's frame placed with its source named, S1's frame
//    carried approved from its approved still, every other frame waiting, every still keeping its state, and no still stale for the inputs it recorded.
{const w=world(),before=w.line.versions.length,decisions=w.line.decisions.length,moved=w.move();
 assert.ok(model.framesOn(w.line));assert.ok(!ids(w.line).includes('scene')&&!ids(w.line).includes('animatic'));
 assert.deepEqual(ids(w.line).filter(id=>id.startsWith('S1:')),['S1:frame','S1:reference','S1:clip']);
 assert.equal(w.line.versions.length,before+4,'Four frames placed, nothing deleted');assert.ok(w.line.versions.some(v=>v.node_id==='animatic'),'The animatic\'s files stay in history');
 assert.deepEqual(moved.placed.map(p=>[p.version.node_id,p.version.number,p.version.hash]),[['S1:frame',1,w.guides.S1.hash],['S2:frame',1,w.s2frame.hash],['S3:frame',1,w.guides.S3.hash],['S4:frame',1,moved.moves[3].from.hash]]);
 assert.deepEqual(w.line.candidates[moved.placed[0].version.id],{via:'owner',tier:null,withdrawn_at:null,placed_from:{source_id:w.guides.S1.id,sha256:w.guides.S1.hash}});
 assert.equal(w.line.decisions.length,decisions+1);assert.deepEqual(moved.carried.map(d=>[d.version_id,d.decision,d.scopes,d.carried]),[[moved.placed[0].version.id,'approved',['composition','camera'],{still_version_id:w.stills.S1.id}]]);
 assert.deepEqual(['S1:frame','S2:frame','S3:frame','S4:frame'].map(id=>w.state(id).state),['approved','review','review','review']);
 assert.deepEqual(['S1:reference','S2:reference','S3:reference','S4:reference'].map(id=>w.state(id).state),['approved','approved','changes_requested','locked']);
 assert.deepEqual(w.state('S4:reference').reasons,['Approve Treatment · 3D frame']);
 assert.deepEqual(w.node('S1:reference').depends_on,[]);assert.deepEqual(w.node('S1:reference').opened_by,['S1:frame']);assert.deepEqual(w.node('S1:frame').depends_on,['script']);
 assert.ok(!w.node('final').depends_on.includes('animatic'));
 assert.ok(model.inputsHold(w.line,w.stills.S1.input_versions,w.node('S1:reference')),'A still made under the animatic still holds');
 assert.throws(()=>w.move(),/already on Frames/);}

// 4. The gate of a moved commercial reads, and keeps each still shut until its own shot's 3D frame is approved: a check, an offer, and the owner placing one.
{const w=world();w.move();const file=w.file();assert.ok(G.readGateFile(file),'The gate of a moved commercial reads');
 assert.deepEqual(file.steps.filter(s=>s.shot_id==='S1').map(s=>s.role),['frame','reference','clip']);
 assert.match(G.mayProduce(file,'S4:reference',w.ask({quote:2})).reason,/approve Treatment · 3D frame first/);
 assert.match(G.mayOffer(file,'S3:reference',w.ask({sha256:sha('retake')})).reason,/approve Trumpet · 3D frame first/);
 assert.ok(C.placementRefusals(w.line,'S3:reference',w.statuses()).includes('Approve Trumpet · 3D frame first'));
 const S3=w.line.versions.find(v=>v.id===w.line.current['S3:frame']);w.decide(S3);
 assert.equal(G.mayOffer(w.file(),'S3:reference',w.ask({sha256:sha('retake')})).code,'pass','Once his 3D frame is approved the retake is offered');
 assert.ok(!C.placementRefusals(w.line,'S3:reference',w.statuses()).some(r=>/3D frame/.test(r)));
 // A new render of an approved frame waits on him again, and the approved still beside it keeps its state.
 const S1=w.put('S1:frame');assert.equal(w.state('S1:frame').state,'review');assert.equal(w.state('S1:reference').state,'approved');
 // The gate refuses a moved commercial's steps written as if it had not moved, and an unmoved one's written with frames.
 const bad=w.file();bad.steps=bad.steps.map(s=>s.role==='reference'?{...s,depends_on:['animatic']}:s);assert.equal(G.readGate(bad),null);
 const noFrame=w.file();noFrame.steps=noFrame.steps.filter(s=>s.id!=='S2:frame');assert.equal(G.readGate(noFrame),null);}

// 5. A still's self-check never binds a display-only -frame, and on Frames binds the guide the approved 3D frame came from.
{const w=world();w.move();const node=w.node('S1:reference'),bind=guide=>({shot_id:'S1',guide:{source_id:guide.id,sha256:guide.hash},scene:{source_id:w.scene.id,sha256:w.scene.hash},operation:'regeneration',target:null,feedback:[]});
 const sources=w.line.evidence.records.map(r=>({id:r.id,available:true})),assets=Object.keys(w.have).map(id=>({id,available:true}));
 assert.ok(!R.producerBindingRefusals(w.line,node,bind(w.guides.S1),sources,assets).some(r=>/3D frame/.test(r)),'The guide the approved frame came from binds');
 assert.match(R.producerBindingRefusals(w.line,node,bind(w.guides.S2),sources,assets).join(' | '),/Check this still against the 3D frame the owner approved for this shot \(pilot:s1-guide:/);
 assert.match(R.producerBindingRefusals(w.line,w.node('S2:reference'),{...bind(w.s2frame),shot_id:'S2'},sources,assets).join(' | '),/display-only 3D frame \(labelled -frame\) is never a generation guide/);
 // S2's 3D frame is display-only, so its still binds the people-free -guide of the same shot.
 assert.ok(!R.producerBindingRefusals(w.line,w.node('S2:reference'),{...bind(w.guides.S2),shot_id:'S2'},sources,assets).some(r=>/3D frame/.test(r)));}

// 6. The shot list on a moved commercial: a removal sets aside the 3D frame too; his own tap adds or removes one shot, is never shown as relayed, and one tap undoes it.
{const w=world();w.move();
 const removed=P.tapPlanChange(w.line,w.have,{op:'remove',shot_id:'S3'},PROJECT+':tap-1','synthetic-owner',w.now);
 assert.deepEqual(removed.set_aside[0].steps.map(s=>[s.step,s.state]),[['S3:frame','review'],['S3:reference','changes_requested'],['S3:clip','empty']]);
 assert.equal(removed.tapped,true);assert.equal(removed.by,'synthetic-owner');assert.equal(removed.his_words,'');
 P.applyPlanChange(w.line,removed);assert.ok(!ids(w.line).includes('S3:frame'));assert.equal(P.standingPlanChange(w.line),null,'His own tap is never the relayed card');
 P.undoPlanChange(w.line,removed.id,'synthetic-owner',w.now);assert.ok(ids(w.line).includes('S3:frame'));assert.equal(w.state('S3:frame').state,'review');
 const id=P.tapShotId('Drive-off at dusk!',new Set(w.line.shots.map(s=>s.id)),()=>'ab12');assert.equal(id,'drive-off-at-dusk-ab12');
 const added=P.tapPlanChange(w.line,w.have,{op:'add',shot_id:id,title:'Drive-off at dusk',after:'S2'},PROJECT+':tap-2','synthetic-owner',w.now);P.applyPlanChange(w.line,added);
 assert.deepEqual(w.line.shots.map(s=>s.id),['S1','S2',id,'S3','S4']);assert.equal(w.state(id+':frame').state,'ready');assert.equal(w.state(id+':reference').state,'locked');
 assert.equal(G.mayProduce(w.file(),id+':frame',w.ask()).code,'pass','A new shot\'s 3D frame opens on the approved script');
 assert.throws(()=>P.tapPlanChange(w.line,w.have,{op:'rename',shot_id:'S1',title:'x'},PROJECT+':tap-3','synthetic-owner',w.now),/Rename a shot in Settings/);
 assert.throws(()=>P.tapPlanChange(w.line,w.have,{op:'remove',shot_id:'S9'},PROJECT+':tap-4','synthetic-owner',w.now),/no shot with this id/);}

// 7. The strip: rows in edit order, a wide and a portrait of one moment sharing a row; the bar puts each shot's 3D frame ahead of its still.
{const rows=F.frameRows([{id:'S1-wide',title:'Opening catch · wide'},{id:'S1-portrait',title:'Opening catch · portrait'},{id:'S2-close-wide',title:'Close-up asks'},{id:'LR-07',title:'Cancel the flowers'},{id:'S2-close-portrait',title:'Close-up asks'}]);
 assert.deepEqual(rows.map(r=>[r.title,r.shots.map(s=>s.shot_id+':'+s.aspect)]),[['Opening catch',['S1-wide:W','S1-portrait:P']],['Close-up asks',['S2-close-wide:W','S2-close-portrait:P']],['Cancel the flowers',['LR-07:null']]]);
 const w=world();w.move();const gate=G.readGateFile(w.file()),rail=G.railFor(gate.steps,w.line.shots,gate.marks);
 assert.deepEqual(rail.lead.map(c=>c.id),['script','voice']);assert.deepEqual(rail.shots[0].frame.look,'approved');assert.equal(rail.shots[1].frame.look,'waiting_on_you');
 assert.equal(rail.shots[3].reference.look,'locked');assert.equal(rail.shots[2].reference.whose_move,'nobody','A still sent back waits on its 3D frame, so it is nobody\'s move');
 const old=world(),oldGate=G.readGateFile(old.file());assert.equal('frame' in G.railFor(oldGate.steps,old.line.shots,oldGate.marks).shots[0],false,'An unmoved commercial\'s bar is the bar it always was');
 assert.deepEqual(F.framesCounts(w.line,w.have),{shots:4,frames_approved:1,stills_approved:2,frames_waiting:3});}

console.log('PASS: a commercial moved to Frames gets a 3D frame per shot from the renders it stores, keeps every still and approval, drops Scene and Animatic from the plan with their files kept, shuts each still until its own 3D frame is approved, never binds a display-only frame as a guide, and takes his one-tap shot changes with Undo; an unmoved commercial reads as before');
