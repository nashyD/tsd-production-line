// The bar across a commercial and the figures under it, worked out from the snapshot the review page holds. Pure and local: no server, no files.
// A segment is built from the gate and the rail the page already draws, money that is not known is left out and never shown as zero, and nothing here feeds a step's state.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const here=path.dirname(fileURLToPath(import.meta.url)),lib=name=>importTs(path.join(here,'../lib/production-line',name));
const model=await lib('model.ts'),{barFor,lineFigures,openingStepFor,SEGMENT_LABEL,STATE_WORDS}=await lib('metrics.ts'),{gateFor,railFor,readGate}=await lib('gate.ts'),{spendFor}=await lib('spend.ts');
const T0=Date.parse('2026-10-08T12:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),clone=value=>JSON.parse(JSON.stringify(value));
const freeze=value=>{if(value&&typeof value==='object'){Object.freeze(value);for(const v of Object.values(value))freeze(v);}return value;};
const HF=(amount_minor,scale=2)=>({amount_minor,scale}),quote=(amount_minor,unit='HF')=>({amount_minor,scale:2,unit});
const EARLY=['script','scene','voice','animatic'],COUNTS=['approved','waiting','with_session','sent_back','not_made','locked','skipped'],LOOKS=['locked','with_producer','waiting_on_you','changes_requested','draft_approved','approved','not_reviewed_here','blocked'];
const SEGMENT_KEYS=['key','label','step_ids','total',...COUNTS,'words','your_move','first_step'],TILE_KEYS=['shot_id','name','step_id','state','state_words','look','version_id','asset_id','mime'];

// A commercial built through the application's own rules: three shots, versions with the record beside each, the owner's decisions and marks.
function world(speech=true){
 const line=model.seedLine('sample-a','Owner');line.revision=7;line.speech_required=speech;line.shots=[{id:'office',title:'Office · wide'},{id:'desk',title:'Desk · close'},{id:'door',title:'Door'}];line.candidates={};
 const have={};let n=0,clock=T0-7200000;
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0'),tick=(ms=1000)=>iso(clock+=ms);
 const media=role=>role==='script'?'text/plain':['music','voice'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';
 const job=(id,minor,more={})=>({provider:'higgsfield',account_ref:'main credits workspace',job_id:id,model:'model',submitted_at:iso(clock),charge:quote(minor),historic:false,...more});
 // made: the job a session reported, or true for a session's file with no job. Left out, the file is the owner's own.
 const put=(id,made=null,more={})=>{const role=node(id).role,v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash:sha('bytes '+(++n)),size:100,mime:media(role),duration_ms:/^(image|text)/.test(media(role))?null:5000,input_versions:model.dependencies(line,node(id)),created_at:tick(),created_by:'owner'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=more.stored!==false;
  line.candidates[v.id]=made?{via:'relay',produced_by:'session',tier:more.tier??null,inputs:[],job:made===true?null:made,unlocks:more.unlocks||[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,bought_before_approval:false,withdrawn_at:more.withdrawn?tick():null}:{via:'owner',tier:more.tier??null,withdrawn_at:null};return v;};
 const decide=(v,decision='approved',scopes=node(v.node_id).scopes)=>{if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});line.decisions.push({id:'d'+(++n),version_id:v.id,hash:v.hash,decision,scopes,note:'',actor:'owner',created_at:tick(),watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}});};
 const mark=(...ids)=>{for(const id of ids)(line.skips??=[]).push({id:uuid(),node_id:id,reason:'Settled in chat before the loop',created_by:'owner',created_at:tick(),withdrawn_at:null});};
 const hold=steps=>(line.holds??=[]).push({id:uuid(),steps,reason:'Wait for the client call',set_at:tick(),set_by:'owner',lifted_at:null});
 const snap=()=>({mode:'pilot',rollout:{project_id:line.project_id,stage:'review',updated_at:iso(T0-9000000)},line,steps:model.nodes(line).map(x=>{const skip=model.activeSkip(line,x.id);return {...x,...model.statusFor(line,x.id,have),...(skip?{skip:{id:skip.id,reason:skip.reason,created_by:skip.created_by,created_at:skip.created_at}}:{})};}),assets:Object.entries(have).map(([id,available])=>({id,available})),server_time:iso(clock+60000)});
 return {line,have,put,decide,mark,hold,job,snap,node,tick};
}
// Every bar: the keys of the contract, counts that add up, one tile for each shot, and what waits on him counted exactly as the page's own rail counts it.
let bars=0;
function sound(snapshot){
 const before=JSON.stringify(snapshot),bar=barFor(freeze(clone(snapshot)));assert.ok(bar,'the gate of this fixture reads');assert.equal(JSON.stringify(snapshot),before);assert.deepEqual(barFor(snapshot),bar,'the same snapshot gives the same bar');
 const gate=gateFor(snapshot,snapshot.server_time),rail=railFor(gate.steps,snapshot.line.shots),ids=new Set(gate.steps.map(s=>s.id));assert.ok(readGate(gate));
 assert.deepEqual(Object.keys(bar),['segments','tiles']);assert.deepEqual(Object.keys(bar.tiles),['stills','drafts','finals']);
 for(const s of bar.segments){
  assert.deepEqual(Object.keys(s),SEGMENT_KEYS);assert.equal(s.label,SEGMENT_LABEL[s.key]);assert.equal(COUNTS.reduce((sum,key)=>sum+s[key],0),s.total,s.key+' counts add up');assert.equal(s.step_ids.length,s.total);assert.ok(s.total>0);
  assert.ok(s.step_ids.every(id=>ids.has(id)));assert.ok(s.step_ids.includes(s.first_step));assert.equal(s.your_move,s.waiting>0);assert.ok(typeof s.words==='string'&&s.words.length>0&&!/[<>]/.test(s.words));
  for(const key of COUNTS)assert.ok(Number.isInteger(s[key])&&s[key]>=0);
 }
 assert.equal(new Set(bar.segments.map(s=>s.key)).size,bar.segments.length);
 // Nothing that waits on him is left out or counted twice: a clip waits as a draft or as a final, never as both.
 assert.equal(bar.segments.reduce((sum,s)=>sum+s.waiting,0),rail.counts.waiting_on_you);
 // Every step of the commercial is in exactly one segment, except that a clip is read once as a draft and once as a final where the commercial has a Drafts row:
 // only a record with a 480p draft or a draft cut on it has one (2026-10-27); every other commercial reads its clips in the finals alone.
 const drafted=bar.segments.some(s=>s.key==='drafts'),placed=bar.segments.filter(s=>s.key!==(drafted?'finals':'drafts')).flatMap(s=>s.step_ids);assert.deepEqual([...placed].sort(),[...ids].sort());
 for(const key of ['stills','drafts','finals']){
  const tiles=bar.tiles[key],seg=bar.segments.find(s=>s.key===key);if(key==='drafts'&&!drafted){assert.deepEqual(tiles,[]);assert.equal(seg,undefined);continue;}assert.deepEqual(tiles.map(t=>t.shot_id),snapshot.line.shots.map(s=>s.id));assert.deepEqual(tiles.map(t=>t.step_id),seg?seg.step_ids:[]);
  for(const t of tiles){
   assert.deepEqual(Object.keys(t),TILE_KEYS);assert.ok(COUNTS.includes(t.state)&&LOOKS.includes(t.look));assert.ok(t.state_words.startsWith(STATE_WORDS[t.state]));assert.equal(t.name,snapshot.line.shots.find(s=>s.id===t.shot_id).title);
   const v=snapshot.line.versions.find(x=>x.id===t.version_id);assert.equal(!!v,t.version_id!==null);assert.equal(t.mime,v?v.mime:null);
   // A picture is named only while its bytes are stored.
   if(t.asset_id!==null){assert.equal(t.asset_id,v.asset_id);assert.equal(snapshot.assets.find(a=>a.id===t.asset_id).available,true);}else if(v)assert.notEqual(snapshot.assets.find(a=>a.id===v.asset_id)?.available,true);
   // Green is his approval and nothing else.
   assert.equal(t.look==='approved'||t.look==='draft_approved',t.state==='approved');
  }
  for(const state of COUNTS)if(seg)assert.equal(seg[state],tiles.filter(t=>t.state===state).length,key+' '+state);
 }
 bars++;return bar;
}
const seg=(bar,key)=>bar.segments.find(s=>s.key===key),counts=s=>Object.fromEntries(COUNTS.filter(key=>s[key]).map(key=>[key,s[key]]));
// No figure anywhere is a zero: an amount is given only when it came to more than nothing.
function known(figures){
 assert.deepEqual(Object.keys(figures),['credits','first_pass','next_opens']);
 (function walk(value,key){if(value&&typeof value==='object'){if('amount_minor' in value){assert.deepEqual(Object.keys(value),['amount_minor','scale'],key);assert.ok(Number.isSafeInteger(value.amount_minor)&&value.amount_minor>0&&Number.isInteger(value.scale)&&value.scale>=0&&value.scale<=6,key+' '+JSON.stringify(value));}else for(const [k,v] of Object.entries(value)){assert.notEqual(v,undefined,k+' is given as undefined');walk(v,k);}}})(figures,'figures');
 if(figures.credits)assert.ok(figures.credits.spent,'a part is never shown without what was spent');
 for(const row of figures.first_pass){assert.deepEqual(Object.keys(row),['key','decided','approved_first']);assert.ok(row.decided>0&&row.approved_first>=0&&row.approved_first<=row.decided,'a stage with nothing decided is left out');}
 return figures;
}
const figures=snapshot=>{const before=JSON.stringify(snapshot),out=known(lineFigures(freeze(clone(snapshot))));assert.equal(JSON.stringify(snapshot),before);assert.deepEqual(lineFigures(snapshot),out);return out;};

// 1. All four early steps marked: one quiet segment, never an approval, and the stills are open.
{
 const w=world();w.mark(...EARLY);const s=w.snap(),bar=sound(s);
 assert.deepEqual(bar.segments.map(x=>x.key),['pre','stills','finals','music','endcard','final'],'no Drafts row on a commercial with no draft');
 assert.deepEqual(seg(bar,'pre'),{key:'pre',label:'Pre-production',step_ids:EARLY,total:4,approved:0,waiting:0,with_session:0,sent_back:0,not_made:0,locked:0,skipped:4,words:'Skipped',your_move:false,first_step:'script'});
 assert.deepEqual([seg(bar,'stills').words,counts(seg(bar,'stills'))],['Not made',{not_made:3}]);assert.equal(seg(bar,'drafts'),undefined);assert.deepEqual([seg(bar,'finals').words,counts(seg(bar,'finals'))],['Locked',{locked:3}]);
 assert.deepEqual(['music','endcard','final'].map(key=>seg(bar,key).words),['Not made','Not made','Locked']);assert.ok(bar.segments.every(x=>!x.your_move&&x.approved===0));
 assert.deepEqual(bar.tiles.stills[0],{shot_id:'office',name:'Office · wide',step_id:'office:reference',state:'not_made',state_words:'Not made',look:'with_producer',version_id:null,asset_id:null,mime:null});
 assert.deepEqual(bar.tiles.drafts,[]);assert.deepEqual(bar.tiles.finals.map(t=>[t.step_id,t.state,t.look]),[['office:clip','locked','locked'],['desk:clip','locked','locked'],['door:clip','locked','locked']]);
 // Nothing waits on him, so the page opens on the first step that is a session's move.
 assert.equal(openingStepFor(s),'office:reference');assert.deepEqual(figures(s),{credits:null,first_pass:[],next_opens:null});
 // A film with no speech has three early steps, and they fold the same way.
 const quiet=world(false);quiet.mark('script','scene','animatic');const q=sound(quiet.snap());assert.deepEqual([q.segments[0].key,q.segments[0].total,q.segments[0].step_ids],['pre',3,['script','scene','animatic']]);
 console.log('PASS: with every early step marked the bar has one quiet "Pre-production" segment that reads Skipped and counts no approval; the stills read Not made, the finals Locked with no Drafts row, and the page opens on the first still');
}

// 2. Some marked and some in play: each early step is its own segment, a marked one reads Skipped, and exactly the stage that waits on him is his move.
{
 const w=world();w.mark('script','scene','voice');const a=w.put('animatic');let s=w.snap(),bar=sound(s);
 assert.deepEqual(bar.segments.map(x=>x.key),['script','scene','voice','animatic','stills','finals','music','endcard','final']);
 assert.deepEqual(EARLY.map(key=>seg(bar,key).words),['Skipped','Skipped','Skipped','Your move']);assert.deepEqual(bar.segments.filter(x=>x.your_move).map(x=>x.key),['animatic']);assert.deepEqual(counts(seg(bar,'animatic')),{waiting:1});
 assert.equal(seg(bar,'stills').words,'Locked');assert.equal(openingStepFor(s),'animatic');
 // Approving the animatic opens every still, and the plan says so where no session reported what comes next.
 assert.deepEqual(figures(s).next_opens,{label:'3 stills',cost:null,step_id:'animatic'});
 w.decide(a);s=w.snap();bar=sound(s);assert.deepEqual([seg(bar,'animatic').words,counts(seg(bar,'animatic'))],['Approved',{approved:1}]);assert.ok(!seg(bar,'pre'),'an approved early step is in play, so the four are not folded');
 assert.equal(seg(bar,'stills').words,'Not made');assert.deepEqual(figures(s).first_pass,[{key:'animatic',decided:1,approved_first:1}]);assert.equal(figures(s).next_opens,null);
 // A marked step he sent back is in play too: it reads Sent back, and the four are shown one by one.
 const b=world();b.mark(...EARLY);b.decide(b.put('scene'),'changes_requested');const back=sound(b.snap());assert.ok(!seg(back,'pre'));assert.deepEqual(EARLY.map(key=>seg(back,key).words),['Skipped','Sent back','Skipped','Skipped']);
 // No session can offer a file at a marked step, so it is nobody's move there. The marked scene he sent back holds his file, and the stills a session may make hold
 // none, so the page opens on the scene: never on an empty step while a file of his sits elsewhere.
 assert.equal(openingStepFor(b.snap()),'scene');assert.equal(railFor(gateFor(b.snap(),b.snap().server_time).steps,b.line.shots,gateFor(b.snap(),b.snap().server_time).marks).cells.find(c=>c.id==='scene').whose_move,'nobody');
 // WHERE THE PAGE OPENS with nothing waiting on him. A step that is a session's move and holds a file comes first, then any step that holds a file, and an empty
 // step a session may make only after those. Whenever any step of the commercial holds a file, the step it opens on holds one.
 const opens=x=>{const s=x.snap(),at=openingStepFor(s);if(Object.values(x.line.current).some(Boolean))assert.ok(x.line.current[at],'opened on '+at+', which holds no file');return at;};
 // A. The early steps marked, still 1 approved, still 2 sent back: the still he sent back, past the empty draft of shot 1 that a session may make.
 const fa=world();fa.mark(...EARLY);fa.decide(fa.put('office:reference',true));fa.decide(fa.put('desk:reference',true),'changes_requested');assert.equal(opens(fa),'desk:reference');
 // B. Every still approved and no draft yet: the first still, which he approved, and never the empty draft.
 const fb=world();fb.mark(...EARLY);for(const id of ['office','desk','door'])fb.decide(fb.put(id+':reference',true));assert.equal(opens(fb),'office:reference');
 // C. The script approved and the scene empty: the script.
 const fc=world();fc.decide(fc.put('script'));assert.equal(opens(fc),'script');
 // No file anywhere: the first step a session may make, and with the early steps marked that is the first still.
 const fd=world();assert.equal(opens(fd),'script');fd.mark(...EARLY);assert.equal(opens(fd),'office:reference');
 console.log('PASS: with some early steps marked each is shown, a marked one reads Skipped, the animatic that waits on him is the one loud segment and the page opens on it; a marked step he approved or sent back keeps the four apart; with nothing waiting the page opens on a step that holds a file whenever the commercial holds one');
}

// 3. One production: a still sent back twice and then approved, a still approved first time, a still that waits, and a clip approved as a draft and then as a final.
{
 const w=world();w.mark(...EARLY);const still=n=>w.job('job-still-'+n,275);
 const r1=w.put('office:reference',still(1));w.decide(r1,'changes_requested');const r2=w.put('office:reference',still(2));w.decide(r2,'changes_requested');const r3=w.put('office:reference',still(3));w.decide(r3);
 w.decide(w.put('desk:reference',still(4)));const waits=w.put('door:reference',still(5));
 const d1=w.put('office:clip',w.job('job-draft',1200),{tier:'draft',unlocks:[{label:'1080p final of the office shot',quote:quote(4800)}]});
 let s=w.snap(),bar=sound(s);
 assert.deepEqual([seg(bar,'stills').words,counts(seg(bar,'stills')),seg(bar,'stills').your_move,seg(bar,'stills').first_step],['2 of 3 approved',{approved:2,waiting:1},true,'door:reference']);
 assert.deepEqual([seg(bar,'drafts').words,counts(seg(bar,'drafts')),seg(bar,'drafts').first_step],['0 of 3 approved',{waiting:1,not_made:1,locked:1},'office:clip']);assert.deepEqual([seg(bar,'finals').words,counts(seg(bar,'finals')),seg(bar,'finals').your_move],['Not made',{not_made:1,locked:2},false],'the desk clip, with its still approved and no draft, is open as a 1080p first take');
 assert.deepEqual(bar.tiles.stills.map(t=>t.state_words),['Approved v3','Approved v1','Your move']);assert.deepEqual(bar.tiles.stills.map(t=>[t.look,t.version_id,t.mime]),[['approved',r3.id,'image/png'],['approved',s.line.current['desk:reference'],'image/png'],['waiting_on_you',waits.id,'image/png']]);
 assert.deepEqual(bar.tiles.drafts[0],{shot_id:'office',name:'Office · wide',step_id:'office:clip',state:'waiting',state_words:'Your move',look:'waiting_on_you',version_id:d1.id,asset_id:d1.asset_id,mime:'video/mp4'});
 // The first thing that waits on him, in the order of the bar, is the draft, and its session said what approving it opens and what that costs.
 assert.equal(openingStepFor(s),'office:clip');let f=figures(s);assert.deepEqual(f.next_opens,{label:'1080p final of the office shot',cost:HF(4800),step_id:'office:clip'});
 assert.deepEqual(f.credits,{spent:HF(2575),kept:HF(550),sent_back:HF(550),at_risk:HF(1475)});
 // The draft approved: the drafts count it, its final is open and not made, and the next approval is the still, which the plan says opens that shot's draft.
 w.decide(d1);s=w.snap();bar=sound(s);
 assert.deepEqual([seg(bar,'drafts').words,counts(seg(bar,'drafts'))],['1 of 3 approved',{approved:1,not_made:1,locked:1}]);assert.deepEqual([seg(bar,'finals').words,counts(seg(bar,'finals'))],['Not made',{not_made:2,locked:1}]);
 assert.deepEqual([bar.tiles.drafts[0].state_words,bar.tiles.drafts[0].look],['Approved v1','draft_approved']);assert.deepEqual(bar.tiles.finals[0],{shot_id:'office',name:'Office · wide',step_id:'office:clip',state:'not_made',state_words:'Not made',look:'with_producer',version_id:null,asset_id:null,mime:null});
 assert.equal(openingStepFor(s),'door:reference');assert.deepEqual(figures(s).next_opens,{label:'the 1080p final for Door',cost:null,step_id:'door:reference'});
 // The final arrives and waits. The draft beneath it stays approved in the drafts, with its own file on its tile.
 const f1=w.put('office:clip',w.job('job-final',4800),{tier:'final'});s=w.snap();bar=sound(s);
 assert.deepEqual([seg(bar,'finals').words,counts(seg(bar,'finals')),seg(bar,'finals').your_move,seg(bar,'finals').first_step],['0 of 3 approved',{waiting:1,not_made:1,locked:1},true,'office:clip']);assert.equal(seg(bar,'drafts').your_move,false);
 assert.deepEqual([bar.tiles.drafts[0].state_words,bar.tiles.drafts[0].version_id,bar.tiles.finals[0].state_words,bar.tiles.finals[0].version_id],['Approved v1',d1.id,'Your move',f1.id]);
 w.decide(f1);s=w.snap();bar=sound(s);
 assert.deepEqual([seg(bar,'finals').words,counts(seg(bar,'finals'))],['1 of 3 approved',{approved:1,not_made:1,locked:1}]);assert.deepEqual([bar.tiles.finals[0].state_words,bar.tiles.finals[0].look,bar.tiles.drafts[0].state_words,bar.tiles.drafts[0].look],['Approved v2','approved','Approved v1','draft_approved']);
 // First pass: the office still took three files, so it did not pass first time; the desk still, the draft and the final each did. The still that waits is not decided.
 f=figures(s);assert.deepEqual(f.first_pass,[{key:'stills',decided:2,approved_first:1},{key:'drafts',decided:1,approved_first:1},{key:'finals',decided:1,approved_first:1}]);
 // Credits: seven jobs, of which two stills were sent back and one still waits on him.
 assert.deepEqual(f.credits,{spent:HF(7375),kept:HF(6550),sent_back:HF(550),at_risk:HF(275)});const t=spendFor(s).totals;assert.deepEqual([f.credits.spent,f.credits.kept,f.credits.at_risk],[t.spent,t.kept,t.at_risk]);assert.deepEqual(t.not_kept,HF(550));
 console.log('PASS: a still sent back twice and then approved is not a first pass and its two takes are the credits sent back; a draft approved and then its final each pass first time, the draft stays approved beneath the final, and each tile names its own file');
}

// 4. Money that is not known is left out and never shown as zero.
{
 // His own files, a session's file that reported no job, a job that cost nothing and a charge in another provider's credits: nothing is known in HF, so no figure is given.
 const a=world();a.mark(...EARLY);a.decide(a.put('office:reference'));a.put('desk:reference',true);a.put('door:reference',a.job('job-free',0));a.put('music',{...a.job('job-voice',500),charge:quote(500,'ELEVENLABS')});
 assert.deepEqual(spendFor(a.snap()).totals.spent,HF(0));const none=figures(a.snap());assert.equal(none.credits,null);assert.deepEqual(none.first_pass,[{key:'stills',decided:1,approved_first:1}]);
 // Spend that is known, with nothing kept, sent back or waiting: only what was spent is given, and no part is filled in with a zero.
 const b=world();b.mark(...EARLY);b.put('music',b.job('job-old',300,{historic:true}));assert.deepEqual(figures(b.snap()).credits,{spent:HF(300)});
 // A file its session withdrew, and one replaced before he decided, are not kept and were never sent back.
 const c=world();c.mark(...EARLY);c.put('office:reference',c.job('job-a',275));c.put('office:reference',c.job('job-b',275),{withdrawn:true});const gone=figures(c.snap());assert.deepEqual(gone.credits,{spent:HF(550)});assert.deepEqual(spendFor(c.snap()).totals.not_kept,HF(550));assert.deepEqual(gone.first_pass,[]);
 // What a session said approving opens: a quote in another unit, or one of nothing, gives the label and no cost. Two quotes in HF are added, and a mixed pair is not.
 // Every answer names the step the approval is at, so the screen never leaves a cost to be taken for another file's.
 const opens=unlocks=>{const w=world();w.mark(...EARLY);w.put('office:reference',w.job('job-s',275),{unlocks});const {step_id,...said}=figures(w.snap()).next_opens;assert.equal(step_id,'office:reference');return said;};
 assert.deepEqual(opens([{label:'480p draft',quote:quote(1200)}]),{label:'480p draft',cost:HF(1200)});assert.deepEqual(opens([{label:'voice line',quote:quote(500,'ELEVENLABS')}]),{label:'voice line',cost:null});assert.deepEqual(opens([{label:'free pass',quote:quote(0)}]),{label:'free pass',cost:null});
 assert.deepEqual(opens([{label:'480p draft',quote:quote(1200)},{label:'second angle',quote:quote(275)}]),{label:'480p draft, second angle',cost:HF(1475)});assert.deepEqual(opens([{label:'480p draft',quote:quote(1200)},{label:'voice line',quote:quote(500,'ELEVENLABS')}]),{label:'480p draft, voice line',cost:null});
 assert.deepEqual(opens([{label:'bad quote',quote:{amount_minor:12.5,scale:2,unit:'HF'}}]),{label:'bad quote',cost:null});assert.deepEqual(opens([]),{label:'the 1080p final for Office · wide',cost:null});
 // A snapshot that cannot be read gives no figure at all.
 for(const bad of [null,undefined,5,'x',[],{},{line:null},{line:{versions:'x'}}])assert.deepEqual(known(lineFigures(bad)),{credits:null,first_pass:[],next_opens:null});
 console.log('PASS: with nothing reported in HF no credit figure is given; a part that came to nothing is left out; a withdrawn or replaced file is never called sent back; a quote in another unit or of nothing gives no cost; no amount anywhere is a zero');
}

// 5. Each way a shot can stand, in the words of the bar.
{
 const w=world();w.mark(...EARLY);
 // Bytes still on their way, a file its session took back, and a still he sent back.
 w.put('office:reference',w.job('job-1',275),{stored:false});let s=w.snap(),bar=sound(s);
 assert.deepEqual([seg(bar,'stills').words,counts(seg(bar,'stills'))],['1 in the making',{with_session:1,not_made:2}]);assert.deepEqual([bar.tiles.stills[0].state_words,bar.tiles.stills[0].version_id!==null,bar.tiles.stills[0].asset_id],['With the session',true,null]);
 w.put('desk:reference',w.job('job-2',275),{withdrawn:true});w.decide(w.put('door:reference',w.job('job-3',275)),'changes_requested');s=w.snap();bar=sound(s);
 assert.deepEqual(bar.tiles.stills.map(t=>[t.state,t.state_words,t.look]),[['with_session','With the session','with_producer'],['with_session','With the session','with_producer'],['sent_back','Sent back','changes_requested']]);assert.deepEqual([seg(bar,'stills').words,seg(bar,'stills').your_move],['1 sent back',false]);
 // A hold is said on the tile, and what is open under it is still not made.
 const h=world();h.mark(...EARLY);h.hold(['office:reference']);const held=sound(h.snap());assert.deepEqual(held.tiles.stills.map(t=>t.state_words),['Not made · on hold','Not made','Not made']);
 h.hold('all');assert.equal(openingStepFor(h.snap()),'script','with nothing his, nothing a session can move and no file anywhere, the page opens on the first step');
 // With a file further along it opens there, so he never lands on an empty marked step while his files sit past it.
 {const f=world();f.mark(...EARLY);f.decide(f.put('door:reference'));f.hold('all');const cells=railFor(gateFor(f.snap(),f.snap().server_time).steps,f.line.shots,gateFor(f.snap(),f.snap().server_time).marks).cells;assert.ok(cells.every(c=>c.whose_move==='nobody'));assert.equal(openingStepFor(f.snap()),'door:reference');}
 // A clip he put up himself with no tier is the finished clip: it waits as a final, and with no draft anywhere on the record there is no Drafts row.
 const o=world();o.mark(...EARLY);o.decide(o.put('office:reference'));const own=o.put('office:clip');const direct=sound(o.snap());
 assert.deepEqual(direct.tiles.drafts,[]);assert.deepEqual([direct.tiles.finals[0].state_words,direct.tiles.finals[0].version_id],['Your move',own.id]);assert.deepEqual([seg(direct,'drafts'),seg(direct,'finals').your_move],[undefined,true]);
 // A draft he approved and then took back beneath a final that waits is no longer an approved draft.
 const t=world();t.mark(...EARLY);t.decide(t.put('office:reference'));const d=t.put('office:clip',t.job('job-d',1200),{tier:'draft'});t.decide(d);t.put('office:clip',t.job('job-f',4800),{tier:'final'});
 assert.equal(sound(t.snap()).tiles.drafts[0].state_words,'Approved v1');t.line.decisions.push({id:'take-back',version_id:d.id,hash:d.hash,decision:'withdrawn',scopes:t.node('office:clip').scopes,note:'',actor:'owner',created_at:t.tick(),watched_entire:false,heard_audio:false,input_versions:{...d.input_versions}});
 const taken=sound(t.snap());assert.deepEqual([taken.tiles.drafts[0].state,taken.tiles.drafts[0].look],['skipped','not_reviewed_here']);assert.equal(seg(taken,'drafts').approved,0);
 // A draft he sent back, under a final he then put up himself: he reviewed that draft and turned it down, so its tile says Sent back with the mark for that,
 // on the draft's own file, and never the amber mark he keeps for a step he chose not to review. The seven counts of the row still add up to its total.
 const r=world();r.mark(...EARLY);r.decide(r.put('office:reference'));const rd=r.put('office:clip',r.job('job-rd',1200),{tier:'draft'});r.decide(rd,'changes_requested');const rf=r.put('office:clip',null,{tier:'final'});
 const turned=sound(r.snap()),rseg=seg(turned,'drafts');assert.deepEqual([turned.tiles.drafts[0].state,turned.tiles.drafts[0].state_words,turned.tiles.drafts[0].look,turned.tiles.drafts[0].version_id],['sent_back','Sent back','changes_requested',rd.id]);
 assert.deepEqual([rseg.sent_back,rseg.skipped,rseg.approved,COUNTS.reduce((sum,key)=>sum+rseg[key],0)],[1,0,0,rseg.total]);assert.deepEqual([turned.tiles.finals[0].state_words,turned.tiles.finals[0].version_id],['Your move',rf.id]);
 // With no shots there is no row of them.
 const e=world();e.line.shots=[];const empty=sound(e.snap());assert.deepEqual(empty.segments.map(x=>x.key),['script','scene','voice','animatic','music','endcard','final']);assert.deepEqual(empty.tiles,{stills:[],drafts:[],finals:[]});assert.equal(openingStepFor(e.snap()),'script');
 console.log('PASS: bytes on their way and a file its session took back read With the session, a still he sent back reads Sent back, a hold is said on the tile, a clip with no approved draft is never a green draft, a record with no draft has no Drafts row, and a commercial with no shots has no row of them');
}

// 6. It is for reading only: when the gate cannot be read there is no bar, and no rule reads this file.
{
 // A clip version with no record beside it reads as unknown, so the gate is unreadable and the page keeps the bar it had.
 const w=world();w.mark(...EARLY);w.decide(w.put('office:reference',w.job('job-1',275)));const v=w.put('office:clip',w.job('job-2',1200),{tier:'draft'});delete w.line.candidates[v.id];const s=w.snap();
 assert.equal(readGate(gateFor(s,s.server_time)),null);assert.equal(barFor(s),null);assert.equal(openingStepFor(s),null);const f=known(lineFigures(s));assert.deepEqual([f.first_pass,f.next_opens],[[],null]);assert.deepEqual(f.credits,{spent:HF(275),kept:HF(275)});
 for(const bad of [null,undefined,5,'x',[],{},{line:null}])assert.equal(barFor(bad),null);
 for(const file of ['model.ts','gate.ts','candidates.ts','spend.ts'])assert.ok(!/metrics/.test(fs.readFileSync(path.join(here,'../lib/production-line',file),'utf8')),file+' reads the metrics');
 const source=fs.readFileSync(path.join(here,'../lib/production-line/metrics.ts'),'utf8');assert.ok(!/statusFor|checkApproval|fetch\(|console\./.test(source));
 assert.ok(bars>=14,'the bar was checked '+bars+' times');
 console.log('PASS: an unreadable gate gives no bar and no opening step, the figures that need no gate are still given, and no rule of the line reads the metrics ('+bars+' bars checked)');
}
