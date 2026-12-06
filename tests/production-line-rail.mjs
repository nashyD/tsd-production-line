// The progress bar projection: one cell per step, one column per shot, and who has the next move. Pure and local.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const lib=name=>importTs(path.join(path.dirname(fileURLToPath(import.meta.url)),'../lib/production-line',name));
const model=await lib('model.ts'),{railFor,gateFor,mayProduce,stampGate}=await lib('gate.ts');
const LOOKS=['locked','with_producer','waiting_on_you','changes_requested','draft_approved','approved','not_reviewed_here','blocked'],MOVES=['owner','producer','nobody'];
const step=(id,role,state,more={})=>({id,title:id+' title',role,shot_id:id.includes(':')?id.split(':')[0]:null,state,depends_on:[],tier:null,historic:false,withdrawn:false,awaiting_decision:false,...more});
const one=(state,more={},role='reference')=>railFor([step('s1:'+role,role,state,more)],[{id:'s1',title:'One'}]).cells[0];

// Each state has one look, and each look says whose move it is.
const table=[['locked','locked','nobody'],['ready','with_producer','producer'],['upload_needed','with_producer','producer'],['review','waiting_on_you','owner'],['changes_requested','changes_requested','producer'],['approved','approved','nobody'],['skipped','not_reviewed_here','nobody'],['blocked','blocked','producer']];
for(const [state,look,whose_move] of table){
 const cell=one(state);assert.deepEqual([cell.look,cell.whose_move],[look,whose_move],state);
 assert.deepEqual(Object.keys(cell),['id','title','role','shot_id','state','tier','historic','look','whose_move']);assert.deepEqual([cell.id,cell.title,cell.role,cell.shot_id,cell.state,cell.tier,cell.historic],['s1:reference','s1:reference title','reference','s1',state,null,false]);
}
// Every look in the list is reachable, and nothing outside the two lists is ever produced.
const seen=new Set(table.map(row=>row[1]));seen.add(one('approved',{tier:'draft'},'clip').look);assert.deepEqual([...seen].sort(),[...LOOKS].sort());
for(const state of ['held','','APPROVED','done',undefined,null,5]){const cell=one(state);assert.deepEqual([cell.look,cell.whose_move],['locked','nobody'],'An unknown state draws as locked');}

// A step under a hold is marked. Its look is the one its state gives; what would be the producer's move is nobody's until the hold is lifted, and what waits on the owner still does.
{
 for(const [state,look,whose_move] of table){const cell=one(state,{held:true});assert.deepEqual([cell.look,cell.held,cell.whose_move],[look,true,whose_move==='producer'?'nobody':whose_move],state+' under a hold');assert.deepEqual(Object.keys(cell),['id','title','role','shot_id','state','tier','historic','look','whose_move','held']);}
 for(const off of [false,undefined,null,'yes',1])assert.ok(!('held' in one('ready',{held:off})),'Only held: true marks a step');
 const draft=one('approved',{tier:'draft',held:true},'clip');assert.deepEqual([draft.look,draft.whose_move,draft.held],['draft_approved','nobody',true]);
 assert.deepEqual([one('blocked',{awaiting_decision:true,held:true}).whose_move,one('review',{held:true}).whose_move],['owner','owner'],'A hold never takes the owner\'s move away');
 const steps=[step('s1:reference','reference','review',{held:true}),step('s1:clip','clip','ready',{held:true}),step('music','music','approved',{held:true})],rail=railFor(steps,[{id:'s1',title:'One'}]);
 assert.deepEqual(rail.counts,{approved:1,not_reviewed_here:0,waiting_on_you:1,total:3},'A hold changes no count');assert.ok(rail.cells.every(c=>c.held===true));
}
// A clip whose approved version is a draft is "draft approved". It is the producer's move and is never counted as approved.
{
 const draft=one('approved',{tier:'draft'},'clip'),final=one('approved',{tier:'final'},'clip'),plainClip=one('approved',{},'clip');
 assert.deepEqual([draft.look,draft.whose_move,draft.tier],['draft_approved','producer','draft']);assert.deepEqual([final.look,final.whose_move],['approved','nobody']);assert.deepEqual([plainClip.look,plainClip.whose_move],['approved','nobody']);
 // The draft tag means nothing on any other kind of step, and an unknown tier is read as none.
 assert.equal(one('approved',{tier:'draft'},'reference').look,'approved');assert.equal(one('approved',{tier:'preview'},'clip').tier,null);assert.equal(one('approved',{tier:'preview'},'clip').look,'approved');
 const rail=railFor([step('s1:reference','reference','approved'),step('s1:clip','clip','approved',{tier:'draft'}),step('s2:reference','reference','approved'),step('s2:clip','clip','approved',{tier:'final'})],[{id:'s1',title:'One'},{id:'s2',title:'Two'}]);
 assert.deepEqual(rail.counts,{approved:3,not_reviewed_here:0,waiting_on_you:0,total:4});assert.deepEqual(rail.shots.map(s=>s.clip.look),['draft_approved','approved']);
}
// A marked step reads "not reviewed here" and is never counted as approved.
{
 const steps=[step('script','script','skipped'),step('scene','scene','approved'),step('voice','voice','skipped'),step('animatic','animatic','review')],rail=railFor(steps,[]);
 assert.deepEqual(rail.lead.map(c=>c.look),['not_reviewed_here','approved','not_reviewed_here','waiting_on_you']);assert.deepEqual(rail.counts,{approved:1,not_reviewed_here:2,waiting_on_you:1,total:4});
 assert.ok(rail.cells.filter(c=>c.state==='skipped').every(c=>c.look!=='approved'&&c.whose_move==='nobody'));
}
// A version the session withdrew is back with the producer. A blocked step moves to whoever can clear it.
{
 assert.deepEqual([one('review',{withdrawn:true}).look,one('review',{withdrawn:true}).whose_move],['with_producer','producer']);
 assert.deepEqual([one('blocked',{awaiting_decision:true}).look,one('blocked',{awaiting_decision:true}).whose_move],['blocked','owner']);
 const upstream=state=>railFor([step('animatic','animatic',state),step('s1:reference','reference','blocked',{depends_on:['animatic']})],[{id:'s1',title:'One'}]).shots[0].reference.whose_move;
 assert.equal(upstream('approved'),'producer');assert.equal(upstream('skipped'),'producer');assert.equal(upstream('review'),'nobody');assert.equal(upstream('changes_requested'),'nobody');
 assert.equal(railFor([step('s1:reference','reference','blocked',{depends_on:['missing']})],[{id:'s1',title:'One'}]).shots[0].reference.whose_move,'nobody');
 const rail=railFor([step('script','script','review'),step('scene','scene','blocked',{awaiting_decision:true}),step('animatic','animatic','review',{withdrawn:true})],[]);assert.equal(rail.counts.waiting_on_you,2);
 // A blocked version waits on the owner only when everything above it is settled, so that what holds it is his own to clear. Held by a step above that
 // the producer has to redo, it is nobody's move here and is never counted as waiting on him.
 const pair=reference=>railFor([step('s1:reference','reference',reference),step('s1:clip','clip','blocked',{depends_on:['s1:reference'],awaiting_decision:true,tier:'draft'})],[{id:'s1',title:'One'}]);
 for(const state of ['changes_requested','blocked','upload_needed','ready','locked']){const held=pair(state);assert.deepEqual([held.shots[0].clip.look,held.shots[0].clip.whose_move],['blocked','nobody'],state);assert.equal(held.counts.waiting_on_you,0,state);}
 {const held=pair('review');assert.equal(held.shots[0].clip.whose_move,'nobody');assert.equal(held.counts.waiting_on_you,1,'only the reference itself waits on him');}
 {const mine=pair('approved');assert.deepEqual([mine.shots[0].clip.look,mine.shots[0].clip.whose_move],['blocked','owner']);assert.equal(mine.counts.waiting_on_you,1,'his own must-fix note is his to settle');}
}
// A version he sent back with a must-fix pin is held by that pin, so its step reads blocked. The bar says what he did, changes requested, on the review page
// and on the home page alike. The latest word on each criterion is the one that counts, and whose move it is stays as it was.
{
 const said=(decision,scopes=['realism','likeness','composition'])=>({decision,scopes,note:'',at:'2026-10-08T10:00:00.000Z'}),look=(more,role)=>{const cell=one('blocked',more,role);return [cell.look,cell.whose_move];};
 assert.deepEqual(look({decisions:[said('changes_requested')]}),['changes_requested','producer']);assert.deepEqual(look({decisions:[said('approved'),said('changes_requested',['likeness'])]}),['changes_requested','producer']);
 assert.deepEqual(look({decisions:[said('changes_requested'),said('approved')]}),['blocked','producer'],'sent back and then approved again is no longer sent back');assert.deepEqual(look({decisions:[said('approved'),said('withdrawn')]}),['blocked','producer']);
 assert.deepEqual(look({decisions:[said('changes_requested')],held:true}),['changes_requested','nobody']);assert.deepEqual(look({decisions:[said('changes_requested')],depends_on:['missing']}),['changes_requested','nobody']);
 // A blocked version that still waits on him is his move and keeps the look that says so. Decisions that are missing or cannot be read change nothing.
 assert.deepEqual(look({decisions:[said('approved',['realism'])],awaiting_decision:true}),['blocked','owner']);assert.deepEqual(look({decisions:[said('changes_requested')],awaiting_decision:true}),['blocked','owner']);
 for(const decisions of [undefined,null,[],'changes_requested',[null,5,{decision:'changes_requested'},{decision:'changes_requested',scopes:'all'}]])assert.deepEqual(look({decisions}),['blocked','producer'],JSON.stringify(decisions));
 // No other state is touched by what was said, and the count of what waits on him is the same.
 for(const [state,was,whose_move] of table){const cell=one(state,{decisions:[said('changes_requested')]});if(state!=='blocked')assert.deepEqual([cell.look,cell.whose_move],[was,whose_move],state);}
 const rail=railFor([step('s1:reference','reference','blocked',{decisions:[said('changes_requested')]}),step('s1:clip','clip','blocked',{depends_on:['s1:reference'],awaiting_decision:true,tier:'draft'})],[{id:'s1',title:'One'}]);assert.deepEqual([rail.cells.map(c=>c.look),rail.counts.waiting_on_you],[['changes_requested','blocked'],0]);
}

// A step he marked as not reviewed here takes no file from a session whatever its state reads. One he then sent back is nobody's move until he withdraws the
// mark or puts up a version himself, so the bar never says the producer has a step no session can offer at. The marks are the gate's own, handed in beside its steps.
{
 const said=decision=>({decision,scopes:['story','timing','blocking','camera_paths'],note:'',at:'2026-10-08T10:00:00.000Z'}),marks=[{step:'animatic',since:'2026-10-08T09:00:00.000Z'}];
 const at=(state,more={},given=marks)=>{const cell=railFor([step('animatic','animatic',state,more)],[],given).cells[0];return [cell.look,cell.whose_move];};
 assert.deepEqual(at('changes_requested'),['changes_requested','nobody']);assert.deepEqual(at('changes_requested',{},[]),['changes_requested','producer'],'with no mark it is the producer\'s retake');assert.deepEqual(railFor([step('animatic','animatic','changes_requested')],[]).cells[0].whose_move,'producer');
 assert.deepEqual(at('blocked',{decisions:[said('changes_requested')]}),['changes_requested','nobody']);assert.deepEqual(at('blocked'),['blocked','nobody']);assert.deepEqual(at('upload_needed'),['with_producer','nobody']);assert.deepEqual(at('review',{withdrawn:true}),['with_producer','nobody']);
 // What waits on him still does, and a marked step that reads skipped or approved is as it was. The look never moves, and neither does any count.
 assert.deepEqual(at('review'),['waiting_on_you','owner']);assert.deepEqual(at('blocked',{awaiting_decision:true}),['blocked','owner']);assert.deepEqual(at('skipped'),['not_reviewed_here','nobody']);assert.deepEqual(at('approved'),['approved','nobody']);
 for(const [state,look] of table)assert.equal(at(state)[0],look,state);
 const pair=given=>railFor([step('animatic','animatic','changes_requested'),step('script','script','skipped'),step('music','music','ready',{depends_on:['script']})],[],given);
 assert.deepEqual(pair(marks).counts,pair([]).counts);assert.deepEqual(pair(marks).cells.map(c=>c.whose_move),['nobody','nobody','producer'],'a mark on one step takes the move at no other');assert.deepEqual(Object.keys(pair(marks).cells[1]),['id','title','role','shot_id','state','tier','historic','look','whose_move']);
 // Marks that cannot be read name no step.
 for(const bad of [null,'animatic',5,{step:'animatic'},[null,5,'animatic',{},{step:5},{since:'x'}]])assert.deepEqual(at('changes_requested',{},bad),['changes_requested','producer'],String(JSON.stringify(bad)));
 // Through the application's own rules: he marks the animatic, puts up a file there and sends it back. The gate still lists the mark, the session's check reads locked, and the bar says nobody.
 const line=model.seedLine('rail-test','Owner');line.speech_required=false;line.shots=[{id:'s1',title:'One'}];for(const id of ['script','scene']){line.skips=[...(line.skips||[]),{id:'k-'+id,node_id:id,reason:'settled elsewhere',created_by:'owner',created_at:'2026-10-08T08:00:00.000Z',withdrawn_at:null}];}
 line.skips.push({id:'k-animatic',node_id:'animatic',reason:'settled elsewhere',created_by:'owner',created_at:'2026-10-08T08:00:00.000Z',withdrawn_at:null});
 const node=model.nodes(line).find(n=>n.id==='animatic'),v={id:'v1',node_id:'animatic',number:1,asset_id:'a1',name:'animatic.mp4',hash:'a'.repeat(64),size:10,mime:'video/mp4',duration_ms:5000,input_versions:model.dependencies(line,node),created_at:'2026-10-08T08:30:00.000Z',created_by:'owner'};
 line.versions.push(v);line.current.animatic=v.id;line.candidates={v1:{via:'owner',tier:null,withdrawn_at:null}};line.decisions.push({id:'d1',version_id:'v1',hash:v.hash,decision:'changes_requested',scopes:node.scopes,note:'Too slow in the middle',actor:'owner',created_at:'2026-10-08T09:00:00.000Z',watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}});
 const gate=gateFor({mode:'pilot',rollout:{project_id:'rail-test',stage:'review',updated_at:'2026-10-08T07:00:00.000Z'},line,steps:model.nodes(line).map(n=>{const skip=model.activeSkip(line,n.id);return {...n,...model.statusFor(line,n.id,{a1:true}),...(skip?{skip:{created_at:skip.created_at}}:{})};})},'2026-10-08T10:01:00.000Z');
 assert.deepEqual([gate.steps.find(s=>s.id==='animatic').state,gate.marks.map(m=>m.step)],['changes_requested',['script','scene','animatic']]);
 const cell=railFor(gate.steps,line.shots,gate.marks).cells.find(c=>c.id==='animatic');assert.deepEqual([cell.look,cell.whose_move],['changes_requested','nobody']);
 const file=stampGate(gate,'2026-10-08T10:01:40.000Z','2026-10-08T10:01:40.000Z');assert.equal(mayProduce(file,'animatic',{now:Date.parse('2026-10-08T10:01:41.000Z'),project_id:'rail-test',quote:0}).code,'locked','the session\'s check refuses the same step');
 console.log('PASS: a marked step he sent back is nobody\'s move, as the session\'s check and the Site already refuse every file there; what waits on him still does, no look or count moves, and unreadable marks name no step');
}

// Built from the application's own step list: N shots give N columns, in plan order, each holding its reference and its clip.
function lineOf(count,speech=true){const line=model.seedLine('rail-test','Owner');line.speech_required=speech;line.shots=Array.from({length:count},(_,i)=>({id:'shot-'+(i+1),title:'Shot '+(i+1)}));return line;}
// The bar is always drawn from the steps of a gate, which know each version's tier and whether it still waits on the owner.
const snapshotOf=(line,have={})=>({mode:'pilot',rollout:{project_id:'rail-test',stage:'review'},line,steps:model.nodes(line).map(n=>({...n,...model.statusFor(line,n.id,have)}))}),stepsOf=(line,have)=>gateFor(snapshotOf(line,have),'2026-10-08T10:01:00.000Z').steps;
for(const count of [1,8,40]){
 const line=lineOf(count),rail=railFor(stepsOf(line),line.shots);assert.deepEqual(rail.other,[]);
 assert.equal(rail.shots.length,count);assert.deepEqual(rail.shots.map(s=>s.id),line.shots.map(s=>s.id));assert.deepEqual(rail.shots.map(s=>s.title),line.shots.map(s=>s.title));
 for(const column of rail.shots){assert.deepEqual([column.reference.id,column.clip.id],[column.id+':reference',column.id+':clip']);assert.deepEqual([column.reference.role,column.clip.role],['reference','clip']);assert.equal(column.reference.shot_id,column.id);}
 assert.deepEqual(rail.lead.map(c=>c.id),['script','scene','voice','animatic']);assert.deepEqual(rail.tail.map(c=>c.id),['music','endcard','final']);
 assert.equal(rail.cells.length,7+2*count);assert.equal(rail.counts.total,7+2*count);assert.deepEqual(rail.cells.map(c=>c.id),model.nodes(line).map(n=>n.id),'Cells follow the plan order: lead, each shot, then the close');
 assert.ok(rail.cells.every(c=>LOOKS.includes(c.look)&&MOVES.includes(c.whose_move)));
 // A new commercial: the script is with the producer and everything behind it is locked.
 assert.deepEqual([rail.lead[0].look,rail.lead[0].whose_move],['with_producer','producer']);assert.ok(rail.cells.slice(1).every(c=>c.look==='locked'&&c.whose_move==='nobody'));assert.deepEqual(rail.counts,{approved:0,not_reviewed_here:0,waiting_on_you:0,total:7+2*count});
}
// A silent film has no Voice cell.
{
 const line=lineOf(3,false),rail=railFor(stepsOf(line),line.shots);
 assert.deepEqual(rail.lead.map(c=>c.id),['script','scene','animatic']);assert.ok(!rail.cells.some(c=>c.role==='voice'||c.id==='voice'));assert.equal(rail.cells.length,6+2*3);assert.equal(rail.shots.length,3);
}
// The column list follows the shot list it is given, and a shot with no steps keeps its column. A step of no listed shot is never dropped:
// it is kept at the end, so something waiting on the owner always shows and is always counted.
{
 const rail=railFor([step('script','script','approved'),step('gone:reference','reference','review'),step('s1:clip','clip','locked')],[{id:'s1',title:'One'},{id:'s2',title:'Two'}]);
 assert.deepEqual(rail.shots,[{id:'s1',title:'One',reference:null,clip:rail.cells[1]},{id:'s2',title:'Two',reference:null,clip:null}]);assert.deepEqual(rail.cells.map(c=>c.id),['script','s1:clip','gone:reference']);
 assert.deepEqual(rail.other.map(c=>[c.id,c.look,c.whose_move]),[['gone:reference','waiting_on_you','owner']]);assert.deepEqual(rail.counts,{approved:1,not_reviewed_here:0,waiting_on_you:1,total:3});
 assert.deepEqual(railFor([],[]),{lead:[],shots:[],tail:[],other:[],cells:[],counts:{approved:0,not_reviewed_here:0,waiting_on_you:0,total:0}});
 // A shot listed twice is one column, and no cell is ever counted twice.
 const twice=railFor([step('s1:clip','clip','approved',{tier:'draft'}),step('s1:reference','reference','skipped'),step('s9:reference','reference','review')],[{id:'s1',title:'One'},{id:'s1',title:'One again'},{id:'s2',title:'Two'}]);
 assert.deepEqual(twice.shots.map(c=>c.id),['s1','s2']);assert.deepEqual(twice.cells.map(c=>c.id),['s1:reference','s1:clip','s9:reference']);assert.deepEqual(twice.counts,{approved:0,not_reviewed_here:1,waiting_on_you:1,total:3});
 const doubled=railFor([step('script','script','review'),step('script','script','review')],[]);assert.equal(doubled.cells.length,1);assert.equal(doubled.counts.waiting_on_you,1);
}
// The bar never shows a step as open while the spend rule reads it locked: a step whose prerequisite clip is approved as a draft only is locked, with nobody's move.
{
 const clip=tier=>step('s1:clip','clip','approved',{tier}),after=(state,tier,more={})=>railFor([clip(tier),step('final','final',state,{depends_on:['s1:clip'],...more})],[{id:'s1',title:'One'}]).tail[0];
 assert.deepEqual([after('ready','draft').look,after('ready','draft').whose_move],['locked','nobody']);assert.deepEqual([after('ready','final').look,after('ready','final').whose_move],['with_producer','producer']);assert.deepEqual([after('ready',null).look,after('ready',null).whose_move],['with_producer','producer']);
 assert.deepEqual([after('changes_requested','draft').look,after('changes_requested','draft').whose_move],['changes_requested','nobody']);assert.equal(after('changes_requested','final').whose_move,'producer');assert.equal(after('blocked','draft').whose_move,'nobody');assert.equal(after('blocked','draft',{awaiting_decision:true}).whose_move,'nobody');assert.equal(after('blocked','final',{awaiting_decision:true}).whose_move,'owner');
 // A step whose prerequisites are not listed at all is never drawn as open.
 const bare=railFor([{id:'music',title:'Music',role:'music',shot_id:null,state:'ready',tier:null,historic:false,withdrawn:false,awaiting_decision:false}],[]).cells[0];assert.deepEqual([bare.look,bare.whose_move],['locked','nobody']);
}
// Read through the gate projection of a real line: the look follows the tier and the waiting version, and the counts add up.
{
 const line=lineOf(2);line.candidates={};const have={};let n=0;const node=id=>model.nodes(line).find(x=>x.id===id);
 const put=(id,tier=null)=>{const role=node(id).role,v={id:'v'+(++n),node_id:id,number:n,asset_id:'a'+n,name:id,hash:String(n%10).repeat(64),size:1,mime:role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4',duration_ms:1000,input_versions:model.dependencies(line,node(id)),created_at:'2026-10-08T10:00:00.000Z',created_by:'owner'};line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]={via:tier?'relay':'owner',tier,withdrawn_at:null};return v;};
 const approve=v=>{model.checkApproval(line,v,node(v.node_id).scopes,have,{watched_entire:true,heard_audio:true});line.decisions.push({id:'d'+(++n),version_id:v.id,hash:v.hash,decision:'approved',scopes:node(v.node_id).scopes,note:'',actor:'owner',created_at:'2026-10-08T10:00:0'+(n%10)+'.000Z'});};
 for(const id of ['script','scene','voice','animatic','shot-1:reference'])approve(put(id));approve(put('shot-1:clip','draft'));put('shot-2:reference');
 const rail=railFor(stepsOf(line,have),line.shots);
 assert.deepEqual(rail.cells.map(c=>c.look),['approved','approved','approved','approved','approved','draft_approved','waiting_on_you','locked','with_producer','with_producer','locked']);
 assert.deepEqual(rail.cells.map(c=>c.whose_move),['nobody','nobody','nobody','nobody','nobody','producer','owner','nobody','producer','producer','nobody']);
 assert.deepEqual(rail.counts,{approved:5,not_reviewed_here:0,waiting_on_you:1,total:11});
 // The final cut stays locked while a clip is approved as a draft only, because the bar never shows that clip as done.
 assert.equal(rail.tail.at(-1).look,'locked');assert.equal(rail.shots[0].clip.look,'draft_approved');
 // Finish everything but that draft. The application's own state for the full cut is ready; the spend rule reads it locked, and so does the bar.
 approve(line.versions.find(v=>v.node_id==='shot-2:reference'));approve(put('shot-2:clip','draft'));approve(put('shot-2:clip','final'));approve(put('music'));approve(put('endcard'));
 const gate=gateFor({...snapshotOf(line,have),server_time:'2026-10-08T10:05:00.000Z'},'2026-10-08T10:05:00.000Z'),late=railFor(gate.steps,line.shots),at=Date.parse('2026-10-08T10:06:00.000Z');
 assert.equal(gate.steps.find(s=>s.id==='final').state,'ready');assert.deepEqual([late.tail.at(-1).look,late.tail.at(-1).whose_move],['locked','nobody']);
 assert.equal(mayProduce(stampGate(gate,new Date(at-1000).toISOString(),new Date(at-50000).toISOString()),'final',{quote:1,now:at,project_id:'rail-test'}).code,'locked');
 assert.deepEqual(late.counts,{approved:9,not_reviewed_here:0,waiting_on_you:0,total:11});assert.deepEqual(late.shots.map(c=>c.clip.look),['draft_approved','approved']);
 // The steps of a snapshot carry no tier, so that draft would draw as a finished clip. The type of the bar's input refuses them: every field it reads is required.
 const loose=railFor(snapshotOf(line,have).steps,line.shots);assert.equal(loose.shots[0].clip.look,'approved','This is the reading the type keeps out');
 const source=fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)),'../lib/production-line/gate.ts'),'utf8');
 // The draft cut reads each clip's approved draft hash to know it is ready; nothing else was added.
 assert.match(source,/export type RailStep=Pick<GateStep,'id'\|'title'\|'role'\|'shot_id'\|'state'\|'depends_on'\|'tier'\|'historic'\|'withdrawn'\|'awaiting_decision'\|'held'\|'card'\|'card_required'\|'approved_draft_sha256'>&\{decisions\?:GateDecision\[\]\};/);assert.match(source,/export function railFor\(steps:RailStep\[\],/);
}
// He approves a reference, the session's draft clip arrives and waits on him, then he sends the reference back. The clip is held by a step the producer has
// to redo, so it no longer counts as waiting on him. Approving that same reference again gives the clip back to him, and so does a hold that is his own note.
{
 const line=lineOf(1);line.candidates={};const have={};let n=0;const node=id=>model.nodes(line).find(x=>x.id===id);
 const put=(id,tier=null)=>{const role=node(id).role,v={id:'v'+(++n),node_id:id,number:1,asset_id:'a'+n,name:id,hash:String(n%10).repeat(64),size:1,mime:role==='script'?'text/plain':role==='voice'?'audio/mpeg':role==='reference'?'image/png':'video/mp4',duration_ms:1000,input_versions:model.dependencies(line,node(id)),created_at:'2026-10-08T10:00:00.000Z',created_by:'owner'};line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]={via:tier?'relay':'owner',tier,withdrawn_at:null};return v;};
 const decide=(v,decision)=>line.decisions.push({id:'d'+(++n),version_id:v.id,hash:v.hash,decision,scopes:node(v.node_id).scopes,note:'',actor:'owner',created_at:'2026-10-08T10:00:'+String(10+n)+'.000Z'});
 for(const id of ['script','scene','voice','animatic'])decide(put(id),'approved');const still=put('shot-1:reference');decide(still,'approved');const clip=put('shot-1:clip','draft');
 const read=()=>{const rail=railFor(stepsOf(line,have),line.shots);return {cells:[rail.shots[0].reference,rail.shots[0].clip].map(c=>[c.look,c.whose_move]),waiting:rail.counts.waiting_on_you};};
 assert.deepEqual(read(),{cells:[['approved','nobody'],['waiting_on_you','owner']],waiting:1});
 decide(still,'changes_requested');assert.deepEqual(stepsOf(line,have).find(x=>x.id==='shot-1:clip').reasons,['Approve Shot 1 · photographic reference']);
 assert.deepEqual(read(),{cells:[['changes_requested','producer'],['blocked','nobody']],waiting:0});
 // Sent back with a must-fix pin, the reference reads blocked in the application's own state, and the bar still says changes requested.
 line.notes.push({id:'note-0',node_id:'shot-1:reference',version_id:still.id,text:'The jaw is too wide',blocking:true,start_ms:null,end_ms:null,x:.4,y:.3,created_by:'owner',created_at:'2026-10-08T10:00:30.000Z',resolved_at:null,resolved_by:null,resolution:null});
 assert.equal(stepsOf(line,have).find(x=>x.id==='shot-1:reference').state,'blocked');assert.deepEqual(read(),{cells:[['changes_requested','producer'],['blocked','nobody']],waiting:0});line.notes.pop();
 decide(still,'approved');assert.deepEqual(read(),{cells:[['approved','nobody'],['waiting_on_you','owner']],waiting:1});
 line.notes.push({id:'note-1',node_id:'shot-1:clip',version_id:clip.id,text:'The hand jumps',blocking:true,start_ms:0,end_ms:null,x:null,y:null,created_by:'owner',created_at:'2026-10-08T10:00:40.000Z',resolved_at:null,resolved_by:null,resolution:null});
 assert.deepEqual(read(),{cells:[['approved','nobody'],['blocked','owner']],waiting:1});
}
console.log('PASS: each state maps to its look and whose move; 1, 8 and 40 shots give that many columns; a silent film has no Voice cell; a marked step is never counted approved; a draft-approved clip is never shown as approved and never opens the step after it; a step of no listed shot is still shown and counted; a blocked version waits on the owner only when everything above it is settled');
