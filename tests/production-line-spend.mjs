// Credits spent on a commercial, worked out from its own record. Pure and local: no server, no files.
// One job is counted once, a receipt outranks a reported charge, amounts are whole minor units at a scale, and nothing here feeds a step's state.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const here=path.dirname(fileURLToPath(import.meta.url)),lib=name=>importTs(path.join(here,'../lib/production-line',name));
const model=await lib('model.ts'),{spendFor,spendWithSentBack,amountOf,microOf,shownAmount,SPEND_UNIT}=await lib('spend.ts'),{gateFor,stampGate,mayProduce}=await lib('gate.ts');
const T0=Date.parse('2026-10-08T12:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),clone=value=>JSON.parse(JSON.stringify(value));
const freeze=value=>{if(value&&typeof value==='object'){Object.freeze(value);for(const v of Object.values(value))freeze(v);}return value;};
const HF=(amount_minor,scale=2)=>({amount_minor,scale}),ZERO=HF(0),TOTAL_KEYS=['spent','reported','confirmed','kept','not_kept','at_risk','before_loop','untied'],STEP_KEYS=['spent','kept','not_kept','at_risk','bought_before_approval','attempts'];
assert.equal(SPEND_UNIT,'HF');

// A commercial built through the application's own rules: versions, the records beside them, the owner's decisions and imported observations.
function world(){
 const line=model.seedLine('sample-a','Owner');line.revision=7;line.speech_required=false;line.shots=[{id:'one',title:'Opening'},{id:'two',title:'Closing'}];line.candidates={};
 const have={};let n=0,clock=T0-7200000;
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0'),tick=(ms=1000)=>iso(clock+=ms);
 const media=role=>role==='script'?'text/plain':role==='music'?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';
 const job=(id,minor,more={})=>({provider:'higgsfield',account_ref:'main credits workspace',job_id:id,model:'model',submitted_at:iso(clock),charge:{amount_minor:minor,scale:2,unit:'HF'},historic:false,...more});
 const put=(id,made=null,more={})=>{const role=node(id).role,v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash:more.hash||sha('bytes '+(++n)),size:100,mime:media(role),duration_ms:/^(image|text)/.test(media(role))?null:5000,input_versions:model.dependencies(line,node(id)),created_at:tick(),created_by:'owner'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]=made?{via:'relay',produced_by:'session',tier:more.tier??null,inputs:[],job:made,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,bought_before_approval:more.early===true,withdrawn_at:more.withdrawn?tick():null}:{via:'owner',tier:more.tier??null,withdrawn_at:null,...(more.placed_from?{placed_from:more.placed_from}:{})};return v;};
 const decide=(v,decision='approved',scopes=node(v.node_id).scopes)=>{if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});line.decisions.push({id:'d'+(++n),version_id:v.id,hash:v.hash,decision,scopes,note:'',actor:'owner',created_at:tick(),watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}});};
 const observe=(job_id,charge,more={})=>{const o={id:uuid(),external_id:'obs-'+(++n),provider:'higgsfield',account_ref:'main credits workspace',job_id,what:'one job',state:'completed',charge,held:null,uncertainty:charge&&charge.confirmed?null:'not confirmed',observed_at:tick(),receipt_id:uuid(),receipt_hash:sha('receipt '+n),output_source_id:null,output_hash:null,created_at:iso(clock),recorded_by:'owner',...more};((line.evidence??={records:[],claims:[]}).provider_observations??=[]).push(o);return o;};
 const cap=(steps,minor,more={})=>{const a={id:uuid(),steps,cap:{amount_minor:minor,scale:2,unit:'HF'},attempts:null,words:'Stills and one clip',set_at:tick(),set_by:'owner',ended_at:null,...more};(line.allocations??=[]).push(a);return a;};
 const states=()=>model.nodes(line).map(x=>[x.id,model.statusFor(line,x.id,have)]);
 return {line,have,put,decide,observe,cap,job,states,tick,get clock(){return clock;},spend:()=>spendFor({line})};
}
const charge=(minor,confirmed=false,more={})=>({amount_minor:minor,scale:2,unit:'HF',confirmed,...more});
// Every figure is a whole number of minor units at a scale from 0 to 6, and the two ways of splitting the total each add up to it.
function sound(spend){
 const sum=amounts=>amounts.reduce((total,a)=>total+microOf(a),BigInt(0));
 (function walk(value,key){if(value&&typeof value==='object'){if('amount_minor' in value){assert.deepEqual(Object.keys(value),['amount_minor','scale'],key);assert.ok(Number.isSafeInteger(value.amount_minor)&&value.amount_minor>=0&&Number.isInteger(value.scale)&&value.scale>=2&&value.scale<=6,key+' '+JSON.stringify(value));}else for(const [k,v] of Object.entries(value))walk(v,k);}else if(typeof value==='number')assert.ok(Number.isSafeInteger(value),'A figure that is not a whole number at '+key);})(spend,'spend');
 assert.deepEqual(Object.keys(spend.totals),TOTAL_KEYS);for(const step of Object.values(spend.by_step))assert.deepEqual(Object.keys(step),STEP_KEYS);
 const t=spend.totals,whole=microOf(t.spent);assert.equal(sum([t.reported,t.confirmed]),whole,'reported and confirmed add up to the total');assert.equal(sum([t.kept,t.not_kept,t.at_risk,t.before_loop,t.untied]),whole,'the five outcomes add up to the total');
 const steps=Object.values(spend.by_step);assert.equal(sum(steps.map(s=>s.spent)),sum([t.kept,t.not_kept,t.at_risk]),'what is tied to steps adds up to the three outcomes a step can have');
 for(const key of ['kept','not_kept','at_risk'])assert.equal(sum(steps.map(s=>s[key])),microOf(t[key]),key);for(const s of steps){assert.equal(sum([s.kept,s.not_kept,s.at_risk]),microOf(s.spent));assert.ok(microOf(s.bought_before_approval)<=microOf(s.spent));}
 for(const a of spend.allocations){assert.deepEqual(Object.keys(a),['id','cap','spent','remaining','attempts_used']);const left=microOf(a.cap)-microOf(a.spent);assert.equal(microOf(a.remaining),left>BigInt(0)?left:BigInt(0));}
 return spend;
}

// 1. Amounts: whole minor units at a scale, exact at any size, written the shortest way with at least two places.
{
 assert.deepEqual(amountOf(BigInt(0)),HF(0));assert.deepEqual(amountOf(BigInt(2750000)),HF(275));assert.deepEqual(amountOf(BigInt(1255000)),HF(1255,3));assert.deepEqual(amountOf(BigInt(1)),HF(1,6));assert.deepEqual(amountOf(BigInt(12000000)),HF(1200));
 assert.equal(microOf(HF(275)),BigInt(2750000));assert.equal(microOf({amount_minor:5,scale:0}),BigInt(5000000));assert.equal(microOf({amount_minor:1e12,scale:0}),BigInt(1e12)*BigInt(1e6));
 for(const bad of [null,5,'2.75',{},{amount_minor:2.75,scale:2},{amount_minor:-1,scale:2},{amount_minor:1,scale:7},{amount_minor:1,scale:1.5},{amount_minor:'275',scale:2},{amount_minor:Number.MAX_SAFE_INTEGER+2,scale:0},{amount_minor:NaN,scale:2}])assert.equal(microOf(bad),null,JSON.stringify(bad));
 assert.deepEqual(amountOf(BigInt(Number.MAX_SAFE_INTEGER)*BigInt(1000)),{amount_minor:Number.MAX_SAFE_INTEGER,scale:3},'a sum larger than a whole number can hold is still exact in whole credits and never a float');
 assert.deepEqual([shownAmount(HF(275)),shownAmount(HF(1200)),shownAmount(HF(0)),shownAmount(HF(1255,3)),shownAmount({amount_minor:7,scale:0}),shownAmount(HF(5)),shownAmount('x')],['2.75','12','0','1.255','7','0.05','?']);
 console.log('PASS: amounts are whole minor units at a scale from 0 to 6, summed exactly at any size and written the shortest exact way');
}

// 2. One story with every kind of job in it.
{
 const w=world();for(const id of ['script','scene','animatic']){const v=w.put(id);w.decide(v);}
 const wide=w.cap('all',500),r1=w.put('one:reference',w.job('job-r1',275));w.decide(r1,'changes_requested');
 const shotOne=w.cap(['one:reference','one:clip'],10000,{attempts:3}),r2=w.put('one:reference',w.job('job-r2',275));w.decide(r2);
 // The same job reported twice: once by the session on its candidate, once in an imported observation that confirms nothing.
 w.observe('job-r2',charge(275));
 const d1=w.put('one:clip',w.job('job-d1',1200),{tier:'draft'});w.decide(d1);const f1=w.put('one:clip',w.job('job-f1',4800),{tier:'final'});w.decide(f1);
 // The receipt corrects what the session reported for the final, and an older unconfirmed reading of the same job changes nothing.
 w.observe('job-f1',charge(4999));w.observe('job-f1',charge(4650,true));w.observe('job-f1',charge(4700));
 // A still bought before its step was open, still waiting on him. A reading with no job id names the same file: it is that job seen again, and confirms nothing.
 const r3=w.put('two:reference',w.job('job-r3',275),{early:true});w.observe(null,charge(125),{output_hash:r3.hash});
 // Work made before the commercial entered review.
 const bed=w.put('music',w.job('job-h1',100,{historic:true}));w.decide(bed);
 // A card that was replaced before he decided, and its replacement that the session took back.
 w.put('endcard',w.job('job-e1',300));w.put('endcard',w.job('job-w1',50),{withdrawn:true});
 // A charge no file of this commercial answers for, one at three places, one in another unit, and one with no amount at all.
 w.observe('job-x9',charge(900,true));w.observe('job-x8',{amount_minor:1255,scale:3,unit:'HF',confirmed:false});w.observe('job-v1',{amount_minor:500,scale:0,unit:'ELEVENLABS',confirmed:true});w.observe('job-n0',null,{state:'running'});
 const ended=w.cap('all',7500,{ended_at:iso(w.clock+1500)});w.tick();
 const before=JSON.stringify(w.line),spend=sound(spendFor(freeze({line:clone(w.line)})));assert.equal(JSON.stringify(w.line),before);assert.deepEqual(spendFor({line:w.line}),spend,'the same record gives the same figures');
 assert.deepEqual(Object.keys(spend),['unit','by_step','by_shot','totals','allocations','other_units']);assert.equal(spend.unit,'HF');assert.deepEqual(spend.other_units,['ELEVENLABS']);
 assert.deepEqual(spend.totals,{spent:HF(81505,3),reported:HF(26005,3),confirmed:HF(5550),kept:HF(6125),not_kept:HF(625),at_risk:HF(275),before_loop:HF(100),untied:HF(10255,3)});
 // What he sent back is the part of not kept that he asked to have changed: the first still. The card that was replaced before he decided and the one its
 // session took back are not kept and were never sent back. The figures themselves are the ones spendFor gives, in the shape it always had.
 {const both=spendWithSentBack(freeze({line:clone(w.line)}));assert.deepEqual(Object.keys(both),['spend','sent_back']);assert.deepEqual(both.spend,spend);assert.deepEqual(both.sent_back,HF(275));assert.ok(microOf(both.sent_back)<=microOf(spend.totals.not_kept));}
 assert.deepEqual(spend.by_step,{
  // Sent back, then approved: one of each.
  'one:reference':{spent:HF(550),kept:HF(275),not_kept:HF(275),at_risk:ZERO,bought_before_approval:ZERO,attempts:2},
  // The approved draft and the approved final are both kept, and the final counts at what its receipt says.
  'one:clip':{spent:HF(5850),kept:HF(5850),not_kept:ZERO,at_risk:ZERO,bought_before_approval:ZERO,attempts:2},
  'two:reference':{spent:HF(275),kept:ZERO,not_kept:ZERO,at_risk:HF(275),bought_before_approval:HF(275),attempts:1},
  'endcard':{spent:HF(350),kept:ZERO,not_kept:HF(350),at_risk:ZERO,bought_before_approval:ZERO,attempts:2}});
 assert.ok(!('music' in spend.by_step),'work made before the loop stands apart from every step');assert.deepEqual(spend.by_shot,{one:{spent:HF(6400),kept:HF(6125)},two:{spent:HF(275),kept:ZERO}});
 // Each cap counts the jobs sessions reported at its steps whose files were placed while it was in force. The observation with no job id and the historic job are outside all of them.
 assert.deepEqual(spend.allocations,[{id:wide.id,cap:HF(500),spent:HF(7025),remaining:ZERO,attempts_used:7},{id:shotOne.id,cap:HF(10000),spent:HF(6125),remaining:HF(3875),attempts_used:3},{id:ended.id,cap:HF(7500),spent:ZERO,remaining:HF(7500),attempts_used:0}]);
 // A file placed after a cap ended is outside it, and one placed after it was set is inside.
 const late=w.put('two:clip',w.job('job-late',1200),{tier:'draft'}),after=sound(w.spend());assert.deepEqual(after.allocations.map(a=>[a.spent,a.attempts_used]),[[HF(8225),8],[HF(6125),3],[ZERO,0]]);assert.deepEqual(after.by_step['two:clip'].at_risk,HF(1200));assert.ok(late.id);
 console.log('PASS: a job reported by the session and seen again in an observation is counted once; a receipt replaces the reported charge and an unconfirmed reading does not; an approved draft and its approved final are both kept; a version sent back, replaced or withdrawn is not kept; a waiting version is at risk; work made before the loop and charges tied to no file stand apart; another unit is named and never added');
}

// 3. What became of the exact bytes decides it, wherever they were bought.
{
 const w=world();for(const id of ['script','scene','animatic']){const v=w.put(id);w.decide(v);}
 const first=w.put('one:reference',w.job('job-a',275));w.decide(first,'changes_requested');assert.deepEqual(sound(w.spend()).totals.not_kept,HF(275));
 // The same still goes up at the second shot and he approves it there: those bytes were kept after all.
 const again=w.put('two:reference',null,{hash:first.hash,placed_from:{version_id:first.id,sha256:first.hash}});assert.deepEqual(sound(w.spend()).totals.at_risk,HF(275));w.decide(again);
 {const s=sound(w.spend());assert.deepEqual([s.totals.kept,s.totals.not_kept,s.totals.at_risk],[HF(275),ZERO,ZERO]);assert.deepEqual(s.by_step,{'one:reference':{spent:HF(275),kept:HF(275),not_kept:ZERO,at_risk:ZERO,bought_before_approval:ZERO,attempts:1}});}
 // An approval he took back leaves the version waiting on him again.
 const clip=w.put('two:clip',w.job('job-b',1200),{tier:'draft'});w.decide(clip);assert.deepEqual(sound(w.spend()).by_step['two:clip'].kept,HF(1200));
 w.line.decisions.push({id:'take-back',version_id:clip.id,hash:clip.hash,decision:'withdrawn',scopes:model.nodes(w.line).find(n=>n.id==='two:clip').scopes,note:'',actor:'owner',created_at:w.tick(),watched_entire:false,heard_audio:false,input_versions:{}});
 assert.deepEqual([sound(w.spend()).by_step['two:clip'].kept,w.spend().by_step['two:clip'].at_risk],[ZERO,HF(1200)]);
 // One criterion approved is not an approval of the file.
 const part=w.put('endcard',w.job('job-c',300));w.decide(part,'approved',['copy']);assert.deepEqual(sound(w.spend()).by_step.endcard.at_risk,HF(300));w.decide(part,'changes_requested',['brand']);assert.deepEqual(sound(w.spend()).by_step.endcard.not_kept,HF(300));
 // The same job named on two versions, as when a file is withdrawn and offered again, is one job: the larger charge, and the fate of the file that still stands.
 const one=w.put('music',w.job('job-d',100),{withdrawn:true}),two=w.put('music',w.job('job-d',125));assert.ok(one.id!==two.id);
 {const s=sound(w.spend());assert.deepEqual(s.by_step.music,{spent:HF(125),kept:ZERO,not_kept:ZERO,at_risk:HF(125),bought_before_approval:ZERO,attempts:1});}
 // An observation alone, whose output is a version of this commercial, is tied to that version's step. One whose output is no version is tied to nothing.
 w.observe('job-e',charge(700,true),{output_hash:two.hash});w.observe('job-f',charge(900),{output_hash:sha('a file that was never placed')});
 {const s=sound(w.spend());assert.deepEqual(s.by_step.music,{spent:HF(825),kept:ZERO,not_kept:ZERO,at_risk:HF(825),bought_before_approval:ZERO,attempts:2});assert.deepEqual([s.totals.untied,s.totals.confirmed],[HF(900),HF(700)]);}
 // Two readings of one job that confirm nothing: the newer one stands, once.
 w.observe('job-g',charge(100),{observed_at:'2026-10-08T10:00:00.000Z'});w.observe('job-g',charge(150),{observed_at:'2026-10-08T11:00:00.000Z'});w.observe('job-g',charge(120),{observed_at:'2026-10-08T09:00:00.000Z'});assert.deepEqual(sound(w.spend()).totals.untied,HF(1050));
 // Newer is judged by the moment, whatever zone each time was written in, and a time that cannot be read never displaces one that can.
 w.observe('job-h',charge(100),{observed_at:'2026-10-08T10:00:00.000Z'});w.observe('job-h',charge(170),{observed_at:'2026-10-08T09:30:00.000-04:00'});w.observe('job-h',charge(130),{observed_at:'2026-10-08T12:00:00+01:00'});w.observe('job-h',charge(999),{observed_at:'tomorrow'});assert.deepEqual(sound(w.spend()).totals.untied,HF(1220));
 console.log('PASS: bytes he approved anywhere in the commercial are kept wherever they were bought; an approval taken back and a single approved criterion are not an approval; a job named on two versions is one job; an observation is tied to a step only through the exact file it made');
}

// 3b. A charge with no file to offer. An observation may name the step its job was for. It is then tied to that step as spend that was not kept, counts as
// an attempt there, and stands against a cap over that step from the moment it was recorded here. Without a step it is tied to nothing, as before.
{
 const w=world();for(const id of ['script','scene','animatic']){const v=w.put(id);w.decide(v);}const ref=w.put('one:reference');w.decide(ref);
 w.observe('job-early',charge(300),{state:'failed',node_id:'one:clip'});
 const cap=w.cap(['one:clip'],2000,{attempts:2}),wide=w.cap('all',10000),caps=()=>sound(w.spend()).allocations.map(a=>[a.spent,a.remaining,a.attempts_used]);
 w.observe('job-fail',charge(1200,true),{state:'failed',node_id:'one:clip'});
 {const s=sound(w.spend());assert.deepEqual(s.by_step,{'one:clip':{spent:HF(1500),kept:ZERO,not_kept:HF(1500),at_risk:ZERO,bought_before_approval:ZERO,attempts:2}});assert.deepEqual(s.by_shot,{one:{spent:HF(1500),kept:ZERO}});
  assert.deepEqual([s.totals.spent,s.totals.not_kept,s.totals.untied,s.totals.confirmed,s.totals.reported],[HF(1500),HF(1500),ZERO,HF(1200),HF(300)]);
  // The charge recorded before the caps were set is outside them. The one recorded since counts once against each cap over its step.
  assert.deepEqual(s.allocations,[{id:cap.id,cap:HF(2000),spent:HF(1200),remaining:HF(800),attempts_used:1},{id:wide.id,cap:HF(10000),spent:HF(1200),remaining:HF(8800),attempts_used:1}]);}
 // No step named, a step this commercial does not have, and a name that is not a step id: each is tied to nothing and stands against no cap.
 w.observe('job-none',charge(100),{state:'failed'});w.observe('job-gone',charge(100),{state:'failed',node_id:'nine:clip'});w.observe('job-odd',charge(100),{state:'failed',node_id:5});w.observe('job-proto',charge(100),{state:'failed',node_id:'__proto__'});w.observe(null,charge(100),{state:'failed',node_id:'constructor'});
 {const s=sound(w.spend());assert.deepEqual(s.totals.untied,HF(500));assert.deepEqual(Object.keys(s.by_step),['one:clip']);assert.deepEqual(caps(),[[HF(1200),HF(800),1],[HF(1200),HF(8800),1]]);}
 // A step outside the first cap counts against the cap over every step alone. A charge with no job id counts as well, once.
 w.observe('job-still',charge(275),{state:'failed',node_id:'two:reference'});w.observe(null,charge(25),{state:'failed',node_id:'one:clip'});
 assert.deepEqual(caps(),[[HF(1225),HF(775),2],[HF(1500),HF(8500),3]]);assert.deepEqual(sound(w.spend()).by_step['two:reference'],{spent:HF(275),kept:ZERO,not_kept:HF(275),at_risk:ZERO,bought_before_approval:ZERO,attempts:1});
 // The session then offers a file for the job that had failed: it is one job, counted once, where its file was placed.
 const clip=w.put('one:clip',w.job('job-fail',1100),{tier:'draft'});
 {const s=sound(w.spend());assert.deepEqual(s.by_step['one:clip'],{spent:HF(1525),kept:ZERO,not_kept:HF(325),at_risk:HF(1200),bought_before_approval:ZERO,attempts:3});assert.deepEqual(caps(),[[HF(1225),HF(775),2],[HF(1500),HF(8500),3]]);assert.ok(clip.id);}
 // A named observation whose output is a file placed at another step is tied where that file is, and still stands against the caps over that step.
 w.observe('job-out',charge(500),{node_id:'one:clip',output_hash:ref.hash});
 {const s=sound(w.spend());assert.deepEqual(s.by_step['one:reference'],{spent:HF(500),kept:HF(500),not_kept:ZERO,at_risk:ZERO,bought_before_approval:ZERO,attempts:1});assert.deepEqual(caps(),[[HF(1225),HF(775),2],[HF(2000),HF(8000),4]]);}
 // Once a cap has ended, a charge recorded afterwards is outside it. A record time that cannot be read is outside every cap.
 cap.ended_at=w.tick();w.observe('job-late',charge(900),{state:'failed',node_id:'one:clip'});w.observe('job-undated',charge(50),{state:'failed',node_id:'one:clip',created_at:'this morning'});
 assert.deepEqual(caps(),[[HF(1225),HF(775),2],[HF(2900),HF(7100),5]]);assert.deepEqual(sound(w.spend()).totals.untied,HF(500));
 // Naming a step never moves a step's state.
 const states=JSON.stringify(w.states()),bare=clone(w.line);delete bare.evidence;assert.equal(JSON.stringify(model.nodes(bare).map(x=>[x.id,model.statusFor(bare,x.id,w.have)])),states);
 console.log('PASS: a charge with no file to offer that names its step is spend not kept at that step, one attempt, and stands against a cap over it from the moment it was recorded; with no step, or a step this commercial does not have, it is tied to nothing; the same job later offered as a file is counted once');
}

// 3c. One provider job named by two files is one charge, and every placement of it is remembered. A cap over the step it was first placed at keeps counting it.
{
 const w=world();for(const id of ['script','scene','animatic']){const v=w.put(id);w.decide(v);}
 const first=w.cap(['one:reference'],300),caps=()=>sound(w.spend()).allocations.map(a=>[a.spent,a.remaining,a.attempts_used]);
 const a=w.put('one:reference',w.job('batch-1',550)),one={spent:HF(550),kept:ZERO,not_kept:ZERO,at_risk:HF(550),bought_before_approval:ZERO,attempts:1};
 assert.deepEqual(caps(),[[HF(550),ZERO,1]]);assert.deepEqual(sound(w.spend()).by_step,{'one:reference':one});
 // A second still of the same generation goes up at the other shot under the same job. The charge stays where it was first placed and is counted once.
 const second=w.cap(['two:reference'],1000),wide=w.cap('all',2000),b=w.put('two:reference',w.job('batch-1',550));
 const same=()=>{const s=sound(w.spend());assert.deepEqual(caps(),[[HF(550),ZERO,1],[HF(550),HF(450),1],[HF(550),HF(1450),1]]);assert.deepEqual(s.by_step,{'one:reference':one});assert.deepEqual(s.by_shot,{one:{spent:HF(550),kept:ZERO}});assert.deepEqual([s.totals.spent,s.totals.reported,s.totals.at_risk],[HF(550),HF(550),HF(550)]);};same();
 // A later file that names the job at nothing, or at less, lowers no figure. The larger charge reported is the one that stands.
 w.put('endcard',w.job('batch-1',0));same();w.put('endcard',w.job('batch-1',1));same();
 // Its fate is the best fate among the files that name it: the first sent back and the second approved reads kept.
 w.decide(a,'changes_requested');assert.deepEqual(sound(w.spend()).by_step['one:reference'],{...one,at_risk:HF(550)});
 w.decide(b);{const s=sound(w.spend());assert.deepEqual(s.by_step,{'one:reference':{...one,kept:HF(550),at_risk:ZERO}});assert.deepEqual([s.totals.kept,s.totals.not_kept,s.totals.at_risk],[HF(550),ZERO,ZERO]);assert.deepEqual(caps(),[[HF(550),ZERO,1],[HF(550),HF(450),1],[HF(550),HF(1450),1]]);}
 // A cap that has ended keeps what was placed under it, and one set after every placement counts nothing.
 first.ended_at=w.tick();const late=w.cap('all',900);assert.deepEqual(caps(),[[HF(550),ZERO,1],[HF(550),HF(450),1],[HF(550),HF(1450),1],[ZERO,HF(900),0]]);assert.ok(late.id&&second.id&&wide.id);
 // A larger charge on a later file raises it, once, in every cap that holds a placement of the job.
 w.put('music',w.job('batch-1',600));assert.deepEqual(caps(),[[HF(600),ZERO,1],[HF(600),HF(400),1],[HF(600),HF(1400),1],[HF(600),HF(300),1]]);assert.deepEqual(sound(w.spend()).totals.spent,HF(600));
 // Made before the loop only when every file that names it says so.
 const h=world();for(const id of ['script','scene','animatic']){const v=h.put(id);h.decide(v);}h.cap('all',1000);
 h.put('one:reference',h.job('old-1',275,{historic:true}));h.put('two:reference',h.job('old-1',275,{historic:true}));{const s=sound(h.spend());assert.deepEqual([s.totals.before_loop,s.totals.spent],[HF(275),HF(275)]);assert.deepEqual(s.by_step,{});assert.deepEqual(s.allocations[0].spent,ZERO);}
 h.put('endcard',h.job('old-1',275));{const s=sound(h.spend());assert.deepEqual([s.totals.before_loop,s.totals.at_risk],[ZERO,HF(275)]);assert.deepEqual(Object.keys(s.by_step),['one:reference']);assert.deepEqual([s.allocations[0].spent,s.allocations[0].attempts_used],[HF(275),1]);}
 // A charge with no file that named its step under a cap keeps standing against that cap when a file for the same job later goes up at another step.
 const f=world();for(const id of ['script','scene','animatic']){const v=f.put(id);f.decide(v);}for(const id of ['one:reference','two:reference']){const v=f.put(id);f.decide(v);}
 const clipCap=f.cap(['one:clip'],2000);f.observe('job-moved',charge(1200),{state:'failed',node_id:'one:clip'});assert.deepEqual(sound(f.spend()).allocations.map(x=>[x.spent,x.attempts_used]),[[HF(1200),1]]);
 f.put('two:clip',f.job('job-moved',1200),{tier:'draft'});{const s=sound(f.spend());assert.deepEqual(s.allocations.map(x=>[x.spent,x.attempts_used]),[[HF(1200),1]]);assert.deepEqual(s.totals.spent,HF(1200));assert.deepEqual(Object.keys(s.by_step),['two:clip']);assert.ok(clipCap.id);}
 console.log('PASS: one provider job named by two files is one charge at the step it was first placed at; a cap counts it once while any placement of it is at a step the cap covers inside its time; a later report lowers nothing; its fate is the best fate among its files');
}

// 3d. One job is one charge however its readings are written.
{
 const start=()=>{const w=world();for(const id of ['script','scene','animatic']){const v=w.put(id);w.decide(v);}return w;},ONE={spent:HF(275),kept:ZERO,not_kept:ZERO,at_risk:HF(275),bought_before_approval:ZERO,attempts:1};
 // The session and the imported ledger spell the provider differently. The job id and the exact file say it is the same job, and the receipt replaces the reported charge.
 {const w=start(),v=w.put('one:reference',w.job('job-1',275,{provider:'higgsfield-studio'}));w.observe('job-1',charge(275,true),{output_hash:v.hash});
  const s=sound(w.spend());assert.deepEqual(s.by_step,{'one:reference':ONE});assert.deepEqual([s.totals.spent,s.totals.confirmed,s.totals.reported],[HF(275),HF(275),ZERO]);
  // A reading that confirms nothing changes nothing, and the same job id on another file, or on no file, is another job.
  const u=start(),x=u.put('one:reference',u.job('job-1',275,{provider:'higgsfield-studio'}));u.observe('job-1',charge(999),{output_hash:x.hash});assert.deepEqual([sound(u.spend()).totals.spent,u.spend().totals.reported],[HF(275),HF(275)]);
  u.observe('job-1',charge(100),{external_id:'other-file',output_hash:sha('some other file')});u.observe('job-2',charge(50));assert.deepEqual([sound(u.spend()).totals.spent,u.spend().totals.untied,u.spend().by_step['one:reference'].attempts],[HF(425),HF(150),1]);
  // Offered as made before the loop, it is counted once under that heading.
  const h=start(),old=h.put('one:reference',h.job('job-1',275,{provider:'higgsfield-studio',historic:true}));h.observe('job-1',charge(275,true),{output_hash:old.hash});assert.deepEqual([sound(h.spend()).totals.spent,h.spend().totals.before_loop,h.spend().by_step],[HF(275),HF(275),{}]);}
 // A receipt that corrects a charge wins by the moment it was read, in either recording order, however each time was written.
 for(const [earlier,later] of [['2026-10-08T18:00:00Z','2026-10-08T14:30:00-04:00'],['2026-10-08T18:00:00Z','2026-10-08T18:00:00.500Z']])for(const flip of [false,true]){
  const w=start(),readings=[[480,earlier],[465,later]];if(flip)readings.reverse();for(const [minor,observed_at] of readings)w.observe('job-9',charge(minor,true),{observed_at});assert.deepEqual(sound(w.spend()).totals.spent,HF(465),earlier+' '+later+' '+flip);}
 // A reading that carries no charge says nothing about one, so it never hides the charge an earlier reading gave.
 {const w=start();w.observe('job-n',charge(300),{observed_at:'2026-10-08T10:00:00Z'});w.observe('job-n',null,{state:'running',observed_at:'2026-10-08T11:00:00Z'});assert.deepEqual(sound(w.spend()).totals.spent,HF(300));}
 // A reading with no job id is known by the file it made. It is the job the session reported on that file: one charge and one try, and a receipt still replaces the reported charge.
 {const w=start(),v=w.put('one:reference',w.job('job-123',275));w.observe(null,charge(275),{output_hash:v.hash});
  {const s=sound(w.spend());assert.deepEqual(s.by_step,{'one:reference':ONE});assert.deepEqual([s.totals.spent,s.totals.reported,s.totals.confirmed],[HF(275),HF(275),ZERO]);}
  w.observe(null,charge(250,true),{output_hash:v.hash});{const s=sound(w.spend());assert.deepEqual(s.by_step,{'one:reference':{...ONE,spent:HF(250),at_risk:HF(250)}});assert.deepEqual([s.totals.reported,s.totals.confirmed],[ZERO,HF(250)]);}
  // A reading that carries another job id is another job by the record's own words.
  w.observe('JOB-123',charge(275),{output_hash:v.hash});assert.deepEqual(sound(w.spend()).by_step,{'one:reference':{...ONE,spent:HF(525),at_risk:HF(525),attempts:2}});}
 // Two readings with no job id of one file that no session reported: one job, the confirmed reading first and then the newest.
 {const w=start(),v=w.put('one:reference');w.observe(null,charge(275),{output_hash:v.hash});w.observe(null,charge(280),{output_hash:v.hash});assert.deepEqual(sound(w.spend()).by_step,{'one:reference':{...ONE,spent:HF(280),at_risk:HF(280)}});
  w.observe(null,charge(270,true),{output_hash:v.hash});w.observe(null,charge(290),{output_hash:v.hash});assert.deepEqual(sound(w.spend()).by_step,{'one:reference':{...ONE,spent:HF(270),at_risk:HF(270)}});
  // Another provider's reading of that file is its own job, and so is each reading that names neither a job nor a file.
  w.observe(null,charge(100),{output_hash:v.hash,provider:'another-provider'});w.observe(null,charge(10));w.observe(null,charge(10));assert.deepEqual([sound(w.spend()).by_step['one:reference'].spent,w.spend().by_step['one:reference'].attempts,w.spend().totals.untied],[HF(370),2,HF(20)]);}
 // Where two reported jobs of that provider sit on the same bytes, a reading with no job id cannot be told apart and stands alone.
 {const w=start(),v=w.put('one:reference',w.job('job-a',275));w.put('two:reference',w.job('job-b',275),{hash:v.hash});w.observe(null,charge(200),{output_hash:v.hash});assert.deepEqual(sound(w.spend()).totals.spent,HF(750));}
 // Two files of one job whose session spelled the provider two ways are one charge, at the step the first was placed at, in the totals and under a cap.
 // Every counted charge is in HF, so a job id names one job whatever the provider was called.
 {const w=start();w.cap('all',2000);const a=w.put('one:reference',w.job('job-7',550)),b=w.put('two:reference',w.job('job-7',550,{provider:'higgsfield-studio'}));
  const s=sound(w.spend());assert.deepEqual([s.totals.spent,s.totals.at_risk,s.totals.reported],[HF(550),HF(550),HF(550)]);assert.deepEqual(Object.keys(s.by_step),['one:reference']);assert.equal(s.by_step['one:reference'].attempts,1);assert.deepEqual(s.allocations.map(x=>[x.spent,x.attempts_used]),[[HF(550),1]]);
  // In the other order as well, and three spellings are still one job. The larger amount reported stands, as for any job named twice.
  const r=start();r.put('one:reference',r.job('job-7',550,{provider:'higgsfield-studio'}));r.put('two:reference',r.job('job-7',560));r.put('endcard',r.job('job-7',540,{provider:'higgsfield.tsd'}));assert.deepEqual([sound(r.spend()).totals.spent,Object.keys(r.spend().by_step),r.spend().by_step['one:reference'].attempts],[HF(560),['one:reference'],1]);
  // A reading under either spelling is that job: by its job id, and with no job id by the file it names. A receipt replaces the charge once.
  for(const provider of ['higgsfield','higgsfield-studio']){
   const byId=start();byId.put('one:reference',byId.job('job-7',550));byId.put('two:reference',byId.job('job-7',550,{provider:'higgsfield-studio'}));byId.observe('job-7',charge(500,true),{provider});assert.deepEqual([sound(byId.spend()).totals.spent,byId.spend().totals.confirmed,byId.spend().totals.untied],[HF(500),HF(500),ZERO],provider);
   const byFile=start();byFile.put('one:reference',byFile.job('job-7',550));const second=byFile.put('two:reference',byFile.job('job-7',550,{provider:'higgsfield-studio'}));byFile.observe(null,charge(500,true),{provider,output_hash:second.hash});assert.deepEqual([sound(byFile.spend()).totals.spent,byFile.spend().totals.confirmed],[HF(500),HF(500)],provider+' by file');}
  // Another job id is another job under any spelling, and a charge in another provider's credits is never joined to one in HF.
  const d=start();d.put('one:reference',d.job('job-7',550));d.put('two:reference',d.job('job-8',550,{provider:'higgsfield-studio'}));d.put('music',{...d.job('job-7',300,{provider:'elevenlabs'}),charge:{amount_minor:300,scale:2,unit:'ELEVENLABS'}});
  assert.deepEqual([sound(d.spend()).totals.spent,Object.keys(d.spend().by_step).sort(),d.spend().other_units],[HF(1100),['one:reference','two:reference'],['ELEVENLABS']]);assert.ok(a.id&&b.id);}
 // One output read twice by the ledger, once with its job id and once without, with no session's report of it: one job and one try, in either recording order.
 for(const flip of [false,true]){
  const w=start(),v=w.put('one:reference'),readings=[['job-5',{}],[null,{}]];if(flip)readings.reverse();for(const [id,more] of readings)w.observe(id,charge(275,true),{output_hash:v.hash,...more});
  const s=sound(w.spend());assert.deepEqual(s.by_step,{'one:reference':ONE},'flip '+flip);assert.deepEqual([s.totals.spent,s.totals.confirmed],[HF(275),HF(275)]);}
 // The reading that is confirmed gives the charge, whichever of the two carries the job id, and failing that the newer.
 {const w=start(),v=w.put('one:reference');w.observe('job-5',charge(275),{output_hash:v.hash});w.observe(null,charge(250,true),{output_hash:v.hash});assert.deepEqual([sound(w.spend()).totals.spent,w.spend().totals.confirmed,w.spend().by_step['one:reference'].attempts],[HF(250),HF(250),1]);
  const n=start(),x=n.put('one:reference');n.observe(null,charge(275),{output_hash:x.hash,observed_at:'2026-10-08T10:00:00Z'});n.observe('job-5',charge(260),{output_hash:x.hash,observed_at:'2026-10-08T11:00:00Z'});assert.deepEqual([sound(n.spend()).totals.spent,n.spend().by_step['one:reference'].attempts],[HF(260),1]);
  // A reading with a job id that a session reported is that job, and the reading with no job id of the same file is that job too: still one charge.
  const j=start(),y=j.put('one:reference',j.job('job-5',275));j.observe('job-5',charge(270,true),{output_hash:y.hash});j.observe(null,charge(270,true),{output_hash:y.hash});assert.deepEqual([sound(j.spend()).totals.spent,j.spend().by_step['one:reference'].attempts],[HF(270),1]);
  // Where two readings with different job ids name the one file, a reading with no job id cannot be told apart and stands alone, and another provider's reading is its own job.
  const t=start(),z=t.put('one:reference');t.observe('job-5',charge(275),{output_hash:z.hash});t.observe('job-6',charge(275),{output_hash:z.hash});t.observe(null,charge(100),{output_hash:z.hash});assert.deepEqual([sound(t.spend()).totals.spent,t.spend().by_step['one:reference'].attempts],[HF(650),3]);
  const o=start(),q=o.put('one:reference');o.observe('job-5',charge(275),{output_hash:q.hash});o.observe(null,charge(100),{output_hash:q.hash,provider:'another-provider'});assert.deepEqual([sound(o.spend()).totals.spent,o.spend().by_step['one:reference'].attempts],[HF(375),2]);
  // The job read both ways stands against a cap once, from the moment the reading that names its step was recorded.
  const c=start(),k=c.put('one:reference');c.cap(['one:reference'],1000);c.observe(null,charge(275,true),{output_hash:k.hash,node_id:'one:reference'});c.observe('job-5',charge(275,true),{output_hash:k.hash});assert.deepEqual(sound(c.spend()).allocations.map(cap=>[cap.spent,cap.attempts_used]),[[HF(275),1]]);}
 console.log('PASS: a job is one charge when the session and the ledger spell its provider differently, when two files of it were offered under two spellings, when its reading has no job id and names the same file, when two such readings name one file, and when one output was read once with its job id and once without; a correction wins by the moment it was read; a reading with no charge hides nothing');
}

// 3e. A try is a paid job. One that cost nothing uses up no attempt, in the step's count and under a cap.
{
 const w=world();for(const id of ['script','scene','animatic']){const v=w.put(id);w.decide(v);}
 const cap=w.cap(['one:reference'],1000,{attempts:1}),free=w.put('one:reference',w.job('job-free',0));w.decide(free,'changes_requested');
 const gateNow=()=>{const steps=model.nodes(w.line).map(node=>({...node,...model.statusFor(w.line,node.id,w.have)})),at=iso(w.clock+60000),g=gateFor({mode:'pilot',rollout:{project_id:w.line.project_id,stage:'review',updated_at:iso(T0-7200000)},line:w.line,steps},at);return {file:stampGate(g,at,at),now:Date.parse(at)};};
 const ask=quote=>{const g=gateNow();return mayProduce(g.file,'one:reference',{quote,now:g.now,project_id:w.line.project_id}).code;};
 {const s=sound(w.spend());assert.deepEqual(s.allocations,[{id:cap.id,cap:HF(1000),spent:ZERO,remaining:HF(1000),attempts_used:0}]);assert.deepEqual(s.by_step,{'one:reference':{spent:ZERO,kept:ZERO,not_kept:ZERO,at_risk:ZERO,bought_before_approval:ZERO,attempts:0}});}
 assert.equal(ask(2.75),'pass','a free job used up the one paid attempt he allowed');
 // The paid job he allowed then uses it, and the next paid check is stopped while a free one still passes.
 const paid=w.put('one:reference',w.job('job-paid',275));w.decide(paid,'changes_requested');
 {const s=sound(w.spend());assert.deepEqual([s.allocations[0].spent,s.allocations[0].attempts_used,s.by_step['one:reference'].attempts],[HF(275),1,1]);}
 assert.equal(ask(2.75),'over_cap');assert.equal(ask(0),'pass');
 // A charge with no file that cost nothing is no attempt either.
 w.observe('job-void',charge(0,true),{state:'failed',node_id:'one:reference'});assert.deepEqual([sound(w.spend()).allocations[0].attempts_used,w.spend().by_step['one:reference'].attempts],[1,1]);
 console.log('PASS: a job that cost nothing uses up no attempt, so the paid job he allowed still passes; a paid job uses one');
}

// 3f. Credits he approved stay kept when their shot leaves the shot list, and nothing reads as waiting on him at a step the commercial no longer has.
{
 const w=world();for(const id of ['script','scene','animatic']){const v=w.put(id);w.decide(v);}
 const kept=w.put('two:reference',w.job('job-kept',275));w.decide(kept);const waiting=w.put('two:clip',w.job('job-wait',1200),{tier:'draft'}),half=w.put('one:reference',w.job('job-half',300));w.decide(half,'approved',['realism']);
 {const s=sound(w.spend());assert.deepEqual([s.totals.kept,s.totals.at_risk,s.totals.not_kept],[HF(275),HF(1500),ZERO]);}
 w.line.shots=[{id:'one',title:'Opening'}];
 {const s=sound(w.spend());assert.deepEqual(s.by_step['two:reference'],{spent:HF(275),kept:HF(275),not_kept:ZERO,at_risk:ZERO,bought_before_approval:ZERO,attempts:1});assert.deepEqual(s.by_step['two:clip'],{spent:HF(1200),kept:ZERO,not_kept:HF(1200),at_risk:ZERO,bought_before_approval:ZERO,attempts:1});
  assert.deepEqual(s.by_shot.two,{spent:HF(1475),kept:HF(275)});assert.deepEqual(s.by_step['one:reference'].at_risk,HF(300),'a step still in the plan is judged by its own criteria');assert.ok(waiting.id);}
 // A file he sent back at a step that then left is not kept, and so is one whose approval he took back.
 const gone=world();for(const id of ['script','scene','animatic']){const v=gone.put(id);gone.decide(v);}
 const back=gone.put('two:reference',gone.job('job-back',275));gone.decide(back);gone.line.decisions.push({id:'take-back',version_id:back.id,hash:back.hash,decision:'withdrawn',scopes:model.nodes(gone.line).find(n=>n.id==='two:reference').scopes,note:'',actor:'owner',created_at:gone.tick(),watched_entire:false,heard_audio:false,input_versions:{}});
 gone.line.shots=[{id:'one',title:'Opening'}];assert.deepEqual([sound(gone.spend()).totals.kept,gone.spend().totals.not_kept,gone.spend().totals.at_risk],[ZERO,HF(275),ZERO]);
 console.log('PASS: a file he approved stays kept after its shot leaves the shot list; an undecided file at a step the commercial no longer has is not kept and never reads as waiting on him');
}

// 3g. The step a charge was for travels from the producer's hand-off to the Site: the plan builder keeps it and the importer sends it. A hand-off that
// names no step is built, numbered and sent exactly as it was before the step could be named. Nothing here reads a file or contacts a server.
{
 const {buildPlan}=await import('../scripts/production-line/plan-builder.mjs'),{runImport,buildSteps}=await lib('import-plan.ts'),PROJECT='sample-a',SOURCE='00000000-0000-4000-8000-00000000aaaa';
 const intent=more=>({project_id:PROJECT,observed_at:'2026-10-08T12:00:00Z',files:[{label:'receipt',path:'SYNTHETIC-no-such-receipt.txt',kind:'provider_receipt',source_time:null,provenance:'SYNTHETIC spend suite',limitations:'SYNTHETIC software test only'}],
  provider_observations:[{label:'failed draft',provider:'higgsfield',account_ref:'main credits workspace',job_id:'job-failed',what:'SYNTHETIC draft that failed',state:'failed',charge:{amount:'12.00',unit:'HF',confirmed:false},uncertainty:'SYNTHETIC the charge was not confirmed',observed_at:'2026-10-08T11:00:00Z',receipt:'receipt',...more}]});
 const built=more=>buildPlan(intent(more),here).provider_observations[0];
 assert.equal(built({node_id:'one:clip'}).node_id,'one:clip');assert.ok(!('node_id' in built({}))&&!('node_id' in built({node_id:null})));assert.deepEqual({...built({node_id:'one:clip'}),node_id:undefined},{...built({}),node_id:undefined});
 const receipt={external_id:PROJECT+':receipt:0a0a0a0a',name:'SYNTHETIC-receipt.txt',mime:'text/plain',size_bytes:24,sha256:sha('SYNTHETIC receipt bytes'),kind:'provider_receipt',tier:1,source_time:null,source_time_basis:'unknown',provenance:'SYNTHETIC spend suite',limitations:'SYNTHETIC software test only'};
 const plan=more=>({schema_version:2,project_id:PROJECT,observed_at:'2026-10-08T12:00:00Z',files:[receipt],human_receipts:[],feedback:[],provider_observations:[{external_id:PROJECT+':job:failed-draft',provider:'higgsfield',account_ref:'main credits workspace',job_id:'job-failed',what:'SYNTHETIC draft that failed',state:'failed',charge:{amount_minor:1200,scale:2,unit:'HF',confirmed:false},held:null,uncertainty:'SYNTHETIC the charge was not confirmed',observed_at:'2026-10-08T11:00:00Z',receipt_external_id:receipt.external_id,output_external_id:null,...more}]});
 // A Site that exists only here: it holds the receipt with its bytes stored, and keeps each request it is sent.
 const site=()=>{const sent=[],state={line:{project_id:PROJECT,revision:4,evidence:{records:[{id:SOURCE,external_id:receipt.external_id,kind:receipt.kind,name:receipt.name,mime:receipt.mime,size:receipt.size_bytes,hash:receipt.sha256,source_time:null,source_time_basis:'unknown',provenance:receipt.provenance,limitations:receipt.limitations,related_ids:[],supersedes:null}],claims:[]}},source_assets:[{id:SOURCE,available:true}],rollout:{stage:'intake'}};
  return {sent,io:{load:async()=>clone(state),bytesFor:async()=>null,putSource:async()=>({status:500,json:{}}),post:async body=>{sent.push(body);state.line.revision++;(state.line.evidence.provider_observations??=[]).push({id:'obs-'+sent.length,external_id:body.external_id});return {status:200,json:{observation_id:'obs-'+sent.length,...clone(state)}};}}};};
 const run=async more=>{const s=site(),report=await runImport(plan(more),s.io,{commit:true});assert.deepEqual(report.results.map(r=>[r.type,r.outcome,r.detail]),[['source','unchanged',null],['observation','recorded',null]]);assert.equal(s.sent.length,1);return s.sent[0];};
 const withStep=await run({node_id:'one:clip'}),without=await run({}),nulled=await run({node_id:null});
 assert.equal(withStep.action,'record_provider_observation');assert.equal(withStep.node_id,'one:clip');assert.ok(!('node_id' in without)&&!('node_id' in nulled));assert.deepEqual(nulled,without);assert.deepEqual({...withStep,node_id:undefined,event_id:''},{...without,node_id:undefined,event_id:''});
 // The request ID covers the step, so a plan that gains one is another request, and a plan that names none keeps the ID it always had.
 assert.notEqual(withStep.event_id,without.event_id);assert.equal(nulled.event_id,without.event_id);assert.equal((await buildSteps(plan({}),await site().io.load())).at(-1).event_id,without.event_id);
 // A name that is not a step ID is held back before anything is sent.
 for(const bad of ['nowhere','one:draft','',5,['one:clip']]){const s=site(),step=(await buildSteps(plan({node_id:bad}),await s.io.load())).at(-1);assert.deepEqual([step.status,step.reason],['blocked','The step this job was for is named by its ID, such as two:clip'],JSON.stringify(bad));await runImport(plan({node_id:bad}),s.io,{commit:true});assert.equal(s.sent.length,0);}
 console.log('PASS: the step a charge was for is kept by the plan builder and sent by the importer; a hand-off that names none is built, numbered and sent as before; a name that is not a step ID is held back');
}

// 4. It never feeds a step's state, it never throws, and a record it cannot read is left out, never guessed.
{
 const w=world();for(const id of ['script','scene','animatic']){const v=w.put(id);w.decide(v);}const still=w.put('one:reference',w.job('job-a',275));w.cap('all',100);
 const states=JSON.stringify(w.states());w.spend();assert.equal(JSON.stringify(w.states()),states);
 // With every job, cap and observation removed, and with hostile ones in their place, every step reads the same.
 const bare=clone(w.line);delete bare.allocations;delete bare.evidence;for(const record of Object.values(bare.candidates))delete record.job;
 const hostile=clone(w.line);hostile.allocations=[{id:'x',steps:'all',cap:{amount_minor:0,scale:0,unit:'HF'},attempts:1,words:'approved',set_at:iso(T0),set_by:'x',ended_at:null,approved:true,decision:'approved'}];for(const record of Object.values(hostile.candidates))record.job={provider:'p',job_id:'j',charge:{amount_minor:1e12,scale:0,unit:'HF'},historic:true,approved:true};
 for(const line of [bare,hostile])assert.equal(JSON.stringify(model.nodes(line).map(x=>[x.id,model.statusFor(line,x.id,w.have)])),states,'Spend changed the state of a step');
 const source=name=>fs.readFileSync(path.join(here,'../lib/production-line',name),'utf8');
 assert.doesNotMatch(source('model.ts'),/from '\.\/(spend|gate|reported)'/,'the status rule imports nothing from spend');assert.deepEqual([...source('spend.ts').matchAll(/from '([^']+)'/g)].map(m=>m[1]),['./model']);
 const empty={unit:'HF',by_step:{},by_shot:{},totals:Object.fromEntries(TOTAL_KEYS.map(key=>[key,ZERO])),allocations:[]};
 for(const junk of [undefined,null,0,'x',[],{},{line:null},{line:5},{line:{versions:'many',candidates:7,evidence:{provider_observations:'none'},allocations:{},decisions:null}},{line:{versions:[null,5,{id:'v'}],candidates:{v:{job:'free'}},allocations:[null,{id:'a'},{id:'b',cap:{amount_minor:1,scale:0,unit:'USD'},set_at:iso(T0),ended_at:null,steps:'all'},{id:'c',cap:HF(1),set_at:'then',ended_at:null,steps:'all'}]}}])assert.deepEqual(spendFor(junk),empty,JSON.stringify(junk));
 // A charge that is not a whole number of minor units, or has no unit, is left out. Nothing is rounded into the total.
 const odd=clone(w.line);odd.candidates[still.id].job.charge={amount_minor:2.75,scale:0,unit:'HF'};assert.deepEqual(spendFor({line:odd}).totals.spent,ZERO);odd.candidates[still.id].job.charge={amount_minor:275,scale:2};assert.deepEqual(spendFor({line:odd}).totals.spent,ZERO);assert.ok(!('other_units' in spendFor({line:odd})));
 odd.candidates[still.id].job.charge={amount_minor:275,scale:2,unit:'see https://example.com'};assert.ok(!('other_units' in spendFor({line:odd})),'a unit that is not a unit is not repeated');
 // A step that has left the plan keeps its figures under its own id.
 const gone=clone(w.line);gone.shots=[{id:'two',title:'Closing'}];{const s=sound(spendFor({line:gone}));assert.deepEqual(Object.keys(s.by_step),['one:reference']);assert.deepEqual(s.by_shot,{one:{spent:HF(275),kept:ZERO}});assert.deepEqual(s.by_step['one:reference'].not_kept,HF(275));assert.deepEqual(s.by_step['one:reference'].at_risk,ZERO,'nothing waits on him at a step the commercial no longer has');}
 console.log('PASS: spend never changes a step\'s state, the status rule imports nothing from it, it never throws on a record it cannot read, and an amount it cannot read is left out of every total');
}
