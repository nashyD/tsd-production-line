// The gate a producing session reads, and the one rule that decides whether it may spend. Pure and local: no server, no files.
import assert from 'node:assert/strict';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const lib=name=>importTs(path.join(path.dirname(fileURLToPath(import.meta.url)),'../lib/production-line',name));
const model=await lib('model.ts'),{gateFor,readGate,readGateFile,stampGate,mayProduce,mayOffer,railFor,plainText,unprintable,GATE_FORMAT,GATE_LIMIT_MS,READ_LIMIT_MS,TAKE_BACK_MS,FRESH_FROM_CREDITS,FRESH_LIMIT_MS,STATES,STEP_ID,EARLY_STEPS,decisionRef,NO_DRAFT}=await lib('gate.ts');
assert.equal(GATE_FORMAT,'tsdpl-gate.v1');assert.equal(GATE_LIMIT_MS,180000);assert.equal(READ_LIMIT_MS,330000);assert.equal(TAKE_BACK_MS,30000);assert.equal(FRESH_FROM_CREDITS,12);assert.equal(FRESH_LIMIT_MS,60000);
assert.deepEqual(STATES,['locked','ready','upload_needed','review','blocked','changes_requested','approved','skipped']);assert.deepEqual(EARLY_STEPS,['script','scene','voice','animatic']);assert.ok(STEP_ID.test('I-w:clip')&&!STEP_ID.test('__proto__')&&!STEP_ID.test('I-w:draft'));
const T0=Date.parse('2026-10-08T12:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),clone=value=>JSON.parse(JSON.stringify(value));
const reasons=new Set(),lines=new Set(),PROJECT='sample-a';
// Take 3s read the file the relay wrote: the gate with its two stamps and the requests it answers. An ask in this suite still says
// when the relay checked and read; `filed` puts those two times into the file, which is the only place the rules look for them.
const isAsk=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const filed=(gate,ask)=>isAsk(gate)&&isAsk(ask)&&('checkedAt' in ask||'readAt' in ask)?{...gate,checked_at:ask.checkedAt,read_at:ask.readAt,answers:[]}:gate;
const asked=ask=>{if(!isAsk(ask))return ask;const rest={...ask};delete rest.checkedAt;delete rest.readAt;return rest;};
// Every verdict in this suite is checked for shape, and its words are collected for the wording check at the end.
function rule(fn,gate,step,ask,code,asGiven=false){
 const out=asGiven?fn(gate,step,ask):fn(filed(gate,ask),step,asked(ask));assert.deepEqual(Object.keys(out),['ok','code','reason','verdict_line']);assert.equal(out.code,code,out.verdict_line);assert.equal(out.ok,code==='pass');
 assert.ok(out.reason.length>0&&!/[\r\n]/.test(out.verdict_line),'A verdict is one line with a reason');reasons.add(out.reason);lines.add(out.verdict_line);return out;
}
const produce=(gate,step,ask,code)=>rule(mayProduce,gate,step,ask,code),offer=(gate,step,ask,code)=>rule(mayOffer,gate,step,isAsk(ask)?{sha256:sha('the file offered'),...ask}:ask,code);

// A commercial built through the application's own rules, so the projection is tested against real states.
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';
function world(project=PROJECT,shots=[{id:'I-w',title:'Aftermath insert'},{id:'B-w',title:'Blue at the bar'}]){
 const line=model.seedLine(project,'LEAK-owner-name');line.revision=41;line.plan_version=3;line.shots=shots;line.candidates={};const have={};let n=0,clock=T0-3600000;
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0');
 const put=(id,stored)=>{const role=node(id).role,v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'LEAK-asset-'+(++n),name:id.replace(':','-')+'-take.bin',hash:sha('bytes '+(++n)),size:100,mime:media(role),duration_ms:media(role).startsWith('image')||role==='script'?null:5000,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=1000),created_by:'LEAK-account'};line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]=stored?{via:'relay',tier:null,withdrawn_at:null,produced_by:'LEAK-session',job:{account_ref:'LEAK-account-ref',job_id:'LEAK-job',historic:false},...stored}:{via:'owner',tier:null,withdrawn_at:null};return v;};
 const decide=(v,decision='approved',scopes=node(v.node_id).scopes,note='')=>{if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});const d={id:'LEAK-decision-'+(++n),version_id:v.id,hash:v.hash,decision,scopes,note,actor:'LEAK-actor',created_at:iso(clock+=1000),watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}};line.decisions.push(d);return d;};
 const note=(v,patch={})=>{const x={id:uuid(),node_id:v.node_id,version_id:v.id,text:'Background is the wrong venue',blocking:true,start_ms:null,end_ms:null,x:null,y:null,created_by:'LEAK-account',created_at:iso(clock+=1000),resolved_at:null,resolved_by:null,resolution:null,...patch};line.notes.push(x);return x;};
 const state=id=>model.statusFor(line,id,have).state,resolve=x=>Object.assign(x,{resolved_at:iso(clock+=1000),resolved_by:'LEAK-account',resolution:'LEAK-resolution'});
 // The commercial entered review two hours before T0, an hour before its first version.
 const snapshot=()=>({mode:'pilot',rollout:{project_id:project,stage:'review',ceiling:'review',default_stage:'disabled',validation:false,revision:3,updated_at:iso(T0-7200000),storage:'ready'},line,steps:model.nodes(line).map(x=>({...x,...model.statusFor(line,x.id,have)})),server_time:iso(clock+5000)});
 const gate=()=>gateFor(snapshot(),iso(clock+5000));
 // The relay read the gate five minutes into its own clock's future and confirmed it 40 seconds later: the two clocks never need to agree.
 const ask=(more={})=>({quote:2.75,send:[],now:clock+345000,checkedAt:iso(clock+345000),readAt:iso(clock+305000),project_id:project,...more});
 return {line,have,node,put,decide,note,resolve,state,snapshot,gate,ask,tick:ms=>{clock+=ms;},get clock(){return clock;},get step(){return id=>gate().steps.find(s=>s.id===id);}};
}
const early=w=>{const out={};for(const id of ['script','scene','voice','animatic']){out[id]=w.put(id);w.decide(out[id]);}return out;};

// 1. The projection keeps what a session needs and nothing else.
{
 const w=world(),up=early(w),still=w.put('I-w:reference',{tier:null}),first=w.decide(still,'changes_requested',undefined,'Not in Sample A, framing is weird');
 const pin=w.note(still,{x:.42,y:.31}),timed=w.note(up.animatic,{text:'Hold this beat longer',blocking:false,start_ms:1200,end_ms:2000,resolved_at:'2026-10-08T11:30:00.000Z',resolved_by:'LEAK-account',resolution:'LEAK-resolution'});
 const snap=w.snapshot();
 // Everything below is material the gate must never carry. Each value is tagged so one search finds any of it.
 Object.assign(snap,{audit:[{id:'LEAK-event',kind:'review',actor:'LEAK-actor',created_at:iso(T0),data:{details:{decision:{note:'LEAK-audit-detail'}},result:{version_id:'LEAK-audit-result'}}}],viewer_id:'LEAK-viewer',project_title:'LEAK-title',next_action:'LEAK-next',integration:{owner_feed:'LEAK-feed'},commercials:[{id:'cove',title:'LEAK-other-commercial',stage:'review'}],source_assets:[{id:'LEAK-source-asset',available:true,url:'LEAK-url'}],assets:[{id:'LEAK-asset-row',name:'LEAK-asset-name',playback_url:'LEAK-playback',expected_sha256:sha('LEAK')}],final_releases:[{id:'LEAK-release',reasons:['LEAK-release-reason']}],LEAK_unknown_key:{nested:'LEAK-unknown'},other_line:{project_id:'cove',versions:[{id:'LEAK-cove-version',hash:sha('LEAK-cove')}],decisions:[{note:'LEAK-cove-decision'}]}});
 Object.assign(snap.line,{evidence:{records:[{id:'LEAK-source',name:'LEAK-source-name',provenance:'LEAK-provenance',limitations:'LEAK-limits',hash:sha('LEAK-source')}],claims:[{id:'LEAK-claim',reported_approver:'LEAK-approver',verbatim:'LEAK-verbatim',scopes:['LEAK-scope']}],notes:[{id:'LEAK-source-note',text:'LEAK-source-note-text'}],provider_observations:[{id:'LEAK-observation',provider:'LEAK-provider',account_ref:'LEAK-account-ref',job_id:'LEAK-job',what:'LEAK-what'}]},operations:{budgets:[{note:'LEAK-budget'}]},final_cuts:{manifests:[{provenance:'LEAK-manifest'}],current_manifest:null,candidates:[],releases:[],revocations:[]},LEAK_line_key:'LEAK-line-value',source_timestamp:'LEAK-timestamp'});
 Object.assign(snap.rollout,{LEAK_rollout:'LEAK-rollout'});
 for(const s of snap.steps)Object.assign(s,{LEAK_step:'LEAK-step-value'});
 for(const v of snap.line.versions)Object.assign(v,{LEAK_version:'LEAK-version-value'});
 for(const d of snap.line.decisions)Object.assign(d,{LEAK_decision:'LEAK-decision-value',final_binding:{candidate_id:'LEAK-binding'}});
 for(const x of snap.line.notes)Object.assign(x,{LEAK_note:'LEAK-note-value'});
 // A version, a decision and a note that belong to no current version of this commercial must stay out as well.
 snap.line.versions.push({id:'LEAK-stray-version',node_id:'cove-shot:reference',number:1,asset_id:'x',name:'LEAK-stray.png',hash:sha('stray'),size:1,mime:'image/png',duration_ms:null,input_versions:{},created_at:iso(T0),created_by:'LEAK-account'});
 snap.line.decisions.push({id:'LEAK-stray-decision',version_id:'LEAK-stray-version',hash:sha('stray'),decision:'approved',scopes:['realism'],note:'LEAK-stray-words',actor:'LEAK-actor',created_at:iso(T0)});
 snap.line.notes.push({id:'LEAK-stray-note',node_id:'I-w:reference',version_id:'LEAK-stray-version',text:'LEAK-stray-note-text',blocking:true,start_ms:null,end_ms:null,x:null,y:null,resolved_at:null});
 const gate=gateFor(snap,'2026-10-08T12:00:05.000Z'),text=JSON.stringify(gate);
 assert.doesNotMatch(text,/LEAK/i,'The gate carries audit, evidence, claims, observations, account ids, another commercial or an unknown key');
 for(const word of ['audit','evidence','claims','provider_observations','viewer_id','actor','created_by','resolved_by','owner','asset_id','commercials','operations','final_cuts','instruction','scopes_approved','approved_scopes','input_versions','skip'])assert.ok(!new RegExp('"'+word+'"').test(text),'The gate has a key named '+word);
 const allowed={top:['format','project_id','stage','review_since','line_revision','plan_version','server_time','marks','steps'],step:['id','title','role','shot_id','depends_on','state','reasons','tier','historic','withdrawn','awaiting_decision','current','approved_sha256','approved_at','approved_draft_sha256','decisions','notes'],current:['version_id','number','sha256','name'],decision:['decision','scopes','note','at'],note:['id','text','blocking','start_ms','end_ms','x','y','resolved'],mark:['step','since']};
 assert.deepEqual(Object.keys(gate),allowed.top);
 for(const s of gate.steps){assert.deepEqual(Object.keys(s),allowed.step);if(s.current)assert.deepEqual(Object.keys(s.current),allowed.current);for(const d of s.decisions)assert.deepEqual(Object.keys(d),allowed.decision);for(const x of s.notes)assert.deepEqual(Object.keys(x),allowed.note);}
 assert.deepEqual({format:gate.format,project_id:gate.project_id,stage:gate.stage,review_since:gate.review_since,line_revision:gate.line_revision,plan_version:gate.plan_version,server_time:gate.server_time,marks:gate.marks},{format:'tsdpl-gate.v1',project_id:'sample-a',stage:'review',review_since:'2026-10-08T10:00:00.000Z',line_revision:41,plan_version:3,server_time:'2026-10-08T12:00:05.000Z',marks:[]});
 assert.deepEqual(gate.steps.map(s=>s.id),['script','scene','voice','animatic','I-w:reference','I-w:clip','B-w:reference','B-w:clip','music','endcard','final']);
 // What the owner said travels in his own words, with each pin and timecode, for current versions only.
 const ref=gate.steps.find(s=>s.id==='I-w:reference'),animatic=gate.steps.find(s=>s.id==='animatic'),script=gate.steps.find(s=>s.id==='script');
 assert.deepEqual(ref.decisions,[{decision:'changes_requested',scopes:['realism','likeness','composition'],note:'Not in Sample A, framing is weird',at:first.created_at}]);
 assert.deepEqual(ref.notes,[{id:pin.id,text:'Background is the wrong venue',blocking:true,start_ms:null,end_ms:null,x:.42,y:.31,resolved:false}]);
 assert.deepEqual(animatic.notes,[{id:timed.id,text:'Hold this beat longer',blocking:false,start_ms:1200,end_ms:2000,x:null,y:null,resolved:true}]);
 assert.deepEqual(ref.current,{version_id:still.id,number:1,sha256:still.hash,name:'I-w-reference-take.bin'});assert.equal(ref.shot_id,'I-w');assert.equal(ref.approved_sha256,null);assert.equal(ref.approved_at,null);
 assert.equal(script.state,'approved');assert.equal(script.approved_sha256,up.script.hash);assert.equal(script.approved_at,w.line.decisions.find(d=>d.version_id===up.script.id).created_at);
 assert.deepEqual(readGate(clone(gate)),gate,'The projection reads back cleanly through the strict reader');
 // It never throws and never invents a readable gate from something that is not a snapshot.
 for(const junk of [null,undefined,0,'x',[],{},{steps:'no',line:5},{line:{project_id:'x'},steps:[null,5,{id:{}}]}]){const out=gateFor(junk,'not a time');assert.equal(readGate(out),null);produce(out,'script',w.ask(),'stale_gate');}
 // Only the real workspace of this commercial at review reads as review.
 assert.equal(gateFor({...w.snapshot(),mode:'validation'},iso(T0)).stage,'validation');
 assert.equal(gateFor({...w.snapshot(),rollout:{project_id:'cove',stage:'review'}},iso(T0)).stage,'unknown');
 assert.equal(gateFor({...w.snapshot(),rollout:{project_id:'sample-a',stage:'intake'}},iso(T0)).stage,'intake');
 assert.equal(gateFor({...w.snapshot(),mode:undefined},iso(T0)).stage,'unknown');
 // The time the commercial entered review comes from its own rollout row, and only while that row reads review.
 assert.equal(gateFor({...w.snapshot(),rollout:{project_id:PROJECT,stage:'review'}},iso(T0)).review_since,null);assert.equal(gateFor({...w.snapshot(),rollout:{project_id:PROJECT,stage:'review',updated_at:'this morning'}},iso(T0)).review_since,null);assert.equal(gateFor({...w.snapshot(),rollout:{project_id:PROJECT,stage:'intake',updated_at:iso(T0)}},iso(T0)).review_since,null);
 // A commercial at review that the application would still take no version from reads as a stage of its own, which opens nothing.
 const staged=patch=>gateFor({...w.snapshot(),line:{...w.line,...patch}},iso(T0)),many=Array.from({length:model.LINE_LIMITS.session_versions},(_,i)=>({...w.line.versions[0],id:'filler-'+i,node_id:'music',number:i+1}));assert.deepEqual(model.LINE_LIMITS,{versions:300,session_versions:250,candidate_bytes:600000,line_bytes:1500000,placement_bytes:32000,card_bytes:120000,cards_per_shot:8});
 assert.equal(staged({shots:[]}).stage,'setup');assert.equal(staged({owner:''}).stage,'setup');assert.equal(staged({owner:'   '}).stage,'setup');assert.equal(staged({owner:'Owner assignment pending'}).stage,'setup');assert.equal(staged({owner:undefined}).stage,'setup');
 assert.equal(staged({versions:many}).stage,'full');assert.equal(staged({versions:many.slice(1)}).stage,'review');assert.equal(staged({versions:'many'}).stage,'unknown');assert.equal(staged({shots:null}).stage,'unknown');
 assert.equal(gateFor({...w.snapshot(),rollout:{project_id:PROJECT,stage:'intake'},line:{...w.line,shots:[]}},iso(T0)).stage,'intake');
 for(const [patch,code,words] of [[{shots:[]},'wrong_stage',/owner and the shot list/],[{owner:'Owner assignment pending'},'wrong_stage',/owner and the shot list/],[{versions:[...w.line.versions,...many]},'wrong_stage',/^This commercial holds as many versions, or as much attached to them, as the application takes from a session\./]]){const out=produce(staged(patch),'music',w.ask({quote:5}),code);assert.match(out.reason,words);offer(staged(patch),'music',w.ask(),code);}
 // A session's file can also be refused for room: what sessions attach has 600,000 bytes of the record, and the record itself 1,500,000. The gate reads full
 // while less is left than one file with the largest description could need, so a check never passes for a file the application would refuse for room.
 {const bytes=value=>new TextEncoder().encode(JSON.stringify(value)).byteLength,L=model.LINE_LIMITS,pad=chars=>({via:'owner',tier:null,withdrawn_at:null,pad:'x'.repeat(chars)});
  const attached=total=>({candidates:{...w.line.candidates,pad:pad(total-bytes({...w.line.candidates,pad:pad(0)}))}}),whole=total=>({pad:'x'.repeat(total-bytes({...w.line,pad:''}))});
  assert.equal(bytes(attached(590000).candidates),590000);assert.equal(bytes({...w.line,...whole(1490000)}),1490000);
  for(const patch of [attached(590000),attached(L.candidate_bytes-L.placement_bytes+1),attached(L.candidate_bytes+5000),whole(1490000),whole(L.line_bytes-L.placement_bytes+1)]){const gate=staged(patch);assert.equal(gate.stage,'full');assert.ok(readGate(gate));produce(gate,'music',w.ask({quote:5}),'wrong_stage');offer(gate,'music',w.ask(),'wrong_stage');}
  for(const patch of [attached(L.candidate_bytes-L.placement_bytes),whole(L.line_bytes-L.placement_bytes),{candidates:undefined}])assert.equal(staged(patch).stage,'review');
  // Room is counted at review only. At any other stage the stage itself is the answer.
  assert.equal(gateFor({...w.snapshot(),rollout:{project_id:PROJECT,stage:'intake'},line:{...w.line,...attached(590000)}},iso(T0)).stage,'intake');assert.equal(staged({...attached(590000),shots:[]}).stage,'setup');}
 // Text the gate repeats from the line never carries a web address, a local path or a credential shape, and a decision names only the step's own criteria. The owner's own words stay as he wrote them.
 {
  const x=world(PROJECT,[{id:'I-w',title:'Insert https://storage.example.com/bucket/key?X-Amz-Signature=abcdef0123456789'}]),e=early(x),v=x.put('I-w:reference',{});v.name='/Users/someone/Productions/sampleA/ref final.png';
  x.decide(v,'changes_requested',['realism','likeness','composition','not-a-criterion'],'See /Users/someone/notes.txt, it is all in there');x.note(v,{text:'Compare with https://example.com/board'});
  const snap=x.snapshot();snap.steps.find(st=>st.id==='I-w:clip').reasons=['Approve r2://private-bucket/asset-77 Bearer abcdefghijklmnop1234','Approve the reference'];
  const g=gateFor(snap,iso(T0)),ref=g.steps.find(st=>st.id==='I-w:reference'),clip=g.steps.find(st=>st.id==='I-w:clip');assert.ok(readGate(g),'A gate with withheld text still reads');
  assert.equal(ref.title,'(title withheld)');assert.equal(ref.current.name,'(file name withheld)');assert.deepEqual(clip.reasons,['(reason withheld)','Approve the reference']);assert.equal(clip.title,'(title withheld)');
  assert.deepEqual(ref.decisions.map(d=>d.scopes),[['realism','likeness','composition']]);assert.equal(ref.decisions[0].note,'See /Users/someone/notes.txt, it is all in there');assert.equal(ref.notes[0].text,'Compare with https://example.com/board');
  assert.doesNotMatch(JSON.stringify({...g,steps:g.steps.map(st=>({...st,decisions:[],notes:[]}))}),/https?:|\/Users\/|r2:\/\/|Bearer|X-Amz|not-a-criterion/);assert.equal(g.steps.find(st=>st.id==='script').title,'Script');assert.equal(g.steps.find(st=>st.id==='script').current.name,e.script.name);
 }
 console.log('PASS: the gate projection carries step states, approved hashes and the owner\'s own decisions and notes, and none of the audit, evidence, claims, observations, account ids, other commercials or unknown keys fed to it');
}

// 2. Waiting versions, retakes under must-fix notes, withdrawal, draft and final: read from the line the way the server will.
{
 const w=world();early(w);
 assert.equal(w.step('I-w:reference').state,'ready');produce(w.gate(),'I-w:reference',w.ask(),'pass');
 const v1=w.put('I-w:reference',{});assert.equal(w.step('I-w:reference').awaiting_decision,true);produce(w.gate(),'I-w:reference',w.ask(),'undecided_candidate');
 w.decide(v1,'changes_requested',undefined,'Wrong venue');const pin=w.note(v1,{x:.5,y:.5});
 // A must-fix pin holds the step at blocked. The retake is still open to the producer, and it is the producer's move.
 assert.equal(w.state('I-w:reference'),'blocked');assert.equal(w.step('I-w:reference').awaiting_decision,false);produce(w.gate(),'I-w:reference',w.ask(),'pass');
 assert.equal(railFor(w.gate().steps,w.line.shots).cells.find(c=>c.id==='I-w:reference').whose_move,'producer');
 // The retake arrives. The step still reads blocked because of the open pin, yet it now waits on the owner and no third version may be bought.
 const v2=w.put('I-w:reference',{});assert.equal(w.state('I-w:reference'),'blocked');assert.equal(w.step('I-w:reference').awaiting_decision,true);
 produce(w.gate(),'I-w:reference',w.ask(),'undecided_candidate');offer(w.gate(),'I-w:reference',w.ask(),'undecided_candidate');
 {const rail=railFor(w.gate().steps,w.line.shots),cell=rail.cells.find(c=>c.id==='I-w:reference');assert.deepEqual([cell.look,cell.whose_move],['blocked','owner']);assert.equal(rail.counts.waiting_on_you,1);}
 // Withdrawing it is the only way to replace it before he decides.
 w.line.candidates[v2.id].withdrawn_at=iso(T0);assert.deepEqual([w.step('I-w:reference').withdrawn,w.step('I-w:reference').awaiting_decision],[true,false]);produce(w.gate(),'I-w:reference',w.ask(),'pass');
 w.line.candidates[v2.id].withdrawn_at=null;w.resolve(pin);assert.equal(w.state('I-w:reference'),'review');w.decide(v2);
 const ref=w.step('I-w:reference');assert.equal(ref.state,'approved');assert.equal(ref.approved_sha256,v2.hash);assert.equal(ref.approved_at,w.line.decisions.at(-1).created_at);
 produce(w.gate(),'I-w:reference',w.ask(),'locked');
 // The clip: its 1080p final first (2026-10-27, no 480p draft step). A draft check is refused in one sentence, and a final from the approved still passes.
 const start={step:'I-w:reference',sha256:v2.hash},voice={step:'voice',sha256:w.step('voice').approved_sha256};
 assert.equal(produce(w.gate(),'I-w:clip',w.ask({tier:'draft',send:[start,voice],quote:11.99}),'locked').reason,NO_DRAFT+'.');
 produce(w.gate(),'I-w:clip',w.ask({tier:'final',send:[start,voice],quote:11.99}),'pass');
 produce(w.gate(),'I-w:clip',w.ask({tier:'final',send:[start,{step:'I-w:clip',sha256:sha('no draft')}],quote:1}),'input_mismatch');
 produce(w.gate(),'I-w:clip',w.ask({send:[start],quote:1}),'locked');
 const final=w.put('I-w:clip',{tier:'final'});let clip=w.step('I-w:clip');assert.deepEqual([clip.state,clip.tier,clip.awaiting_decision,clip.approved_sha256,clip.approved_draft_sha256],['review','final',true,null,null]);
 produce(w.gate(),'I-w:clip',w.ask({tier:'final',send:[start],quote:1}),'undecided_candidate');
 // Sent back, the final may be retaken from the same still; approved, the clip is finished and reads so in the bar.
 w.decide(final,'changes_requested',undefined,'Hands flicker at the end');
 produce(w.gate(),'I-w:clip',w.ask({tier:'final',send:[start],quote:1}),'pass');assert.equal(produce(w.gate(),'I-w:clip',w.ask({tier:'draft',send:[start],quote:1}),'locked').reason,NO_DRAFT+'.');
 const retake=w.put('I-w:clip',{tier:'final'});w.decide(retake);clip=w.step('I-w:clip');assert.deepEqual([clip.state,clip.tier,clip.approved_sha256,clip.approved_draft_sha256],['approved','final',retake.hash,null]);
 assert.equal(railFor(w.gate().steps,w.line.shots).cells.find(c=>c.id==='I-w:clip').look,'approved');
 produce(w.gate(),'I-w:clip',w.ask({tier:'final',send:[start],quote:1}),'locked');
 // A new reference makes the clip's inputs stale, and the stale version is not something the owner can still approve.
 const again=w.put('I-w:reference',{});w.decide(again);clip=w.step('I-w:clip');assert.deepEqual([clip.state,clip.awaiting_decision,clip.approved_draft_sha256],['blocked',false,null]);
 produce(w.gate(),'I-w:clip',w.ask({tier:'final',send:[start],quote:1}),'input_mismatch');
 produce(w.gate(),'I-w:clip',w.ask({tier:'final',send:[{step:'I-w:reference',sha256:again.hash}],quote:1}),'pass');
 // A record from before, with a draft approved beneath a final: the draft route still reads, and an approved final is finished.
 const w2=world();early(w2);const r=w2.put('I-w:reference');w2.decide(r);const d=w2.put('I-w:clip',{tier:'draft'});w2.decide(d);
 assert.equal(railFor(w2.gate().steps,w2.line.shots).cells.find(c=>c.id==='I-w:clip').look,'draft_approved');assert.equal(w2.step('I-w:clip').approved_draft_sha256,d.hash);
 produce(w2.gate(),'I-w:clip',w2.ask({tier:'final',send:[{step:'I-w:reference',sha256:r.hash},{step:'I-w:clip',sha256:d.hash}],quote:1}),'pass');
 const f=w2.put('I-w:clip',{tier:'final'});w2.decide(f);
 assert.deepEqual([w2.step('I-w:clip').state,w2.step('I-w:clip').tier,w2.step('I-w:clip').approved_draft_sha256],['approved','final',null]);
 produce(w2.gate(),'I-w:clip',w2.ask({tier:'final',send:[{step:'I-w:reference',sha256:r.hash},{step:'I-w:clip',sha256:d.hash}],quote:1}),'locked');
 console.log('PASS: one undecided version per step, retakes under must-fix notes, withdrawal, a 1080p final first with no draft, a draft refused, a final retaken from its still, a draft route from before, and stale inputs, all read from the application\'s own states');
}

// 3. Hand-written gate files: each rule of mayProduce alone.
const H=c=>c.repeat(64),LONG_AGO=iso(T0-3600000);
function hand(patch={}){
 const step=(id,title,role,depends_on,state,more={})=>({id,title,role,shot_id:null,depends_on,state,reasons:[],tier:null,historic:false,withdrawn:false,awaiting_decision:false,current:null,approved_sha256:null,approved_at:null,approved_draft_sha256:null,decisions:[],notes:[],...more});
 const ok=(id,title,role,deps,h,more={})=>step(id,title,role,deps,'approved',{current:{version_id:'v-'+id,number:1,sha256:H(h),name:id.replace(':','-')+'.bin'},approved_sha256:H(h),approved_at:LONG_AGO,decisions:[{decision:'approved',scopes:['all'],note:'',at:LONG_AGO}],...more});
 return {format:'tsdpl-gate.v1',project_id:'sample-a',stage:'review',review_since:iso(T0-7200000),line_revision:41,plan_version:3,server_time:iso(T0-10000),marks:[],steps:[ok('script','Script','script',[],'a'),ok('scene','3D scene & camera paths','scene',['script'],'b'),ok('voice','Early voice proof','voice',['script'],'c'),ok('animatic','Full animatic','animatic',['script','scene','voice'],'d'),step('I-w:reference','Aftermath insert · photographic reference','reference',['animatic'],'ready',{shot_id:'I-w'}),step('I-w:clip','Aftermath insert · native clip','clip',['I-w:reference','voice'],'locked',{shot_id:'I-w',reasons:['Approve Aftermath insert · photographic reference']}),ok('music','Music & mix proof','music',['script'],'e'),ok('endcard','End card','endcard',['script'],'f'),step('final','Full cut · final review','final',['animatic','I-w:clip','music','endcard'],'locked')],...patch};
}
const edit=(gate,id,patch)=>({...gate,steps:gate.steps.map(s=>s.id===id?{...s,...patch}:s)});
const version=(h,n=1)=>({version_id:'v-'+h+n,number:n,sha256:H(h),name:'take.bin'});
const approved=(h,more={})=>({state:'approved',current:version(h),approved_sha256:H(h),approved_at:LONG_AGO,decisions:[{decision:'approved',scopes:['all'],note:'',at:LONG_AGO}],reasons:[],...more});
// Once the reference is approved the application reads the clip as ready, and the gate says so.
const withReference=(gate,h='1')=>edit(edit(gate,'I-w:reference',approved(h)),'I-w:clip',{state:'ready',reasons:[]});
// The relay read this gate 10 seconds ago and confirmed it 5 seconds ago.
const ask=(more={})=>({quote:2.75,send:[],now:T0,checkedAt:iso(T0-5000),readAt:iso(T0-10000),project_id:PROJECT,...more});
{
 const open=hand();assert.deepEqual(readGate(open),open);
 // Open: every prerequisite approved, nothing waiting at the step.
 const pass=produce(open,'I-w:reference',ask(),'pass');
 assert.equal(pass.verdict_line,'check I-w:reference · gate revision 41 · verified '+iso(T0-5000)+' · pass · Open for one job of 2.75 credits.');
 produce(open,'I-w:reference',ask({quote:0}),'pass');produce(open,'I-w:reference',ask({project_id:'sample-a'}),'pass');
 // Locked: a prerequisite is not approved. The reason names it in the app's own title.
 const locked=produce(open,'I-w:clip',ask({tier:'final',send:[]}),'locked');assert.match(locked.reason,/Aftermath insert · photographic reference/);assert.match(locked.verdict_line,/^check I-w:clip · gate revision 41 · verified .* · refused \(locked\) · /);
 for(const state of ['review','changes_requested','blocked','upload_needed'])produce(edit(open,'animatic',{state,approved_sha256:null,approved_at:null}),'I-w:reference',ask(),'locked');
 produce(edit(open,'animatic',{state:'ready',current:null,approved_sha256:null,approved_at:null,decisions:[]}),'I-w:reference',ask(),'locked');
 produce(open,'nope:reference',ask(),'locked');produce(open,'',ask(),'locked');
 // A marked prerequisite satisfies the lock. It is never an approval and no file of it can be named as an input.
 const marked={...edit(open,'voice',{state:'skipped',current:null,approved_sha256:null,approved_at:null,decisions:[]}),marks:[{step:'voice',since:LONG_AGO}]},markedReady=withReference(marked);
 produce(marked,'I-w:reference',ask(),'pass');
 produce(markedReady,'I-w:clip',ask({tier:'final',send:[{step:'I-w:reference',sha256:H('1')}]}),'pass');
 const named=produce(markedReady,'I-w:clip',ask({tier:'final',send:[{step:'I-w:reference',sha256:H('1')},{step:'voice',sha256:H('c')}]}),'input_mismatch');assert.match(named.reason,/not reviewed here/);
 produce({...edit(open,'animatic',{state:'skipped',approved_sha256:null,approved_at:null}),marks:[{step:'animatic',since:LONG_AGO}]},'I-w:reference',ask(),'pass');
 produce(marked,'voice',ask(),'locked');
 // A file at a marked step that the owner sent back reads changes requested, or blocked under his must-fix note, and is still marked. Nothing is made or
 // offered there until he withdraws the mark: a session's file would return the step to "not reviewed here" with no decision from him.
 for(const [state,why] of [['changes_requested',[]],['blocked',['1 unresolved blocking note']]]){
  const waits={state:'locked',current:null,approved_sha256:null,approved_at:null,decisions:[],reasons:['Approve Early voice proof']};
  const sentBack={...edit(edit(edit(open,'animatic',waits),'final',{reasons:['Approve Full animatic']}),'voice',{state,reasons:why,current:version('c'),approved_sha256:null,approved_at:null,decisions:[{decision:'changes_requested',scopes:['all'],note:'Again',at:LONG_AGO}]}),marks:[{step:'voice',since:LONG_AGO}]};
  assert.ok(readGate(sentBack),'a marked step that was sent back is a gate the reader takes');
  assert.match(produce(sentBack,'voice',ask(),'locked').reason,/^The owner marked this step as not reviewed here/);assert.match(offer(sentBack,'voice',ask(),'locked').reason,/^The owner marked this step as not reviewed here/);
  // With the mark withdrawn the same step is open for its retake.
  produce({...sentBack,marks:[]},'voice',ask(),'pass');offer({...sentBack,marks:[]},'voice',ask(),'pass');
 }
 // The stage must be review.
 for(const stage of ['intake','disabled','validation','unknown','Review'])produce({...open,stage},'I-w:reference',ask(),'wrong_stage');
 // Freshness: verified within 180 seconds, never dated ahead of the clock, never without a stamp.
 produce(open,'I-w:reference',ask({checkedAt:iso(T0-180000),readAt:iso(T0-180000)}),'pass');
 const old=produce(open,'I-w:reference',ask({checkedAt:iso(T0-180001),readAt:iso(T0-180001)}),'stale_gate');assert.match(old.reason,/180/);
 // It names both causes a session meets: a relay window that is closed or asleep, and one long upload, during which no gate is written.
 assert.equal(old.reason,'The gate file was last verified 180 seconds ago and the limit is 180. Check that the relay window is open and awake. It writes no gate while it uploads a large file, so a long upload can also cause this.');
 produce(open,'I-w:reference',ask({checkedAt:iso(T0-86400000),readAt:iso(T0-86400000)}),'stale_gate');
 produce(open,'I-w:reference',ask({checkedAt:iso(T0+1),readAt:iso(T0-10000)}),'stale_gate');produce(open,'I-w:reference',ask({checkedAt:iso(T0+3600000)}),'stale_gate');
 produce(open,'I-w:reference',ask({readAt:iso(T0-4000)}),'stale_gate');
 for(const stamp of [undefined,null,'','yesterday','2026-10-08',{},[],true,NaN,T0-5000,new Date(T0-5000)])produce(open,'I-w:reference',ask({checkedAt:stamp}),'stale_gate');
 for(const stamp of [undefined,null,'','soon',NaN,T0-10000])produce(open,'I-w:reference',ask({readAt:stamp}),'stale_gate');
 for(const now of [undefined,null,'now',NaN])produce(open,'I-w:reference',ask({now}),'stale_gate');
 const onDisk={...open,checked_at:iso(T0-5000),read_at:iso(T0-10000),answers:[]};rule(mayProduce,onDisk,'I-w:reference',{quote:2.75,now:T0,project_id:PROJECT},'pass');
 for(const args of [undefined,null,5,'x',[]]){rule(mayProduce,open,'I-w:reference',args,'stale_gate');rule(mayProduce,onDisk,'I-w:reference',args,'stale_gate');}
 // The two stamps are read from the file and from nowhere else. A caller cannot vouch for a file that carries none, or freshen one that is old.
 rule(mayProduce,open,'I-w:reference',{quote:2.75,now:T0,project_id:PROJECT,checkedAt:iso(T0),readAt:iso(T0)},'stale_gate',true);
 rule(mayProduce,{...onDisk,checked_at:iso(T0-18000000),read_at:iso(T0-18000000)},'I-w:reference',{quote:2.75,now:T0,project_id:PROJECT,checkedAt:iso(T0),readAt:iso(T0)},'stale_gate',true);
 rule(mayProduce,{...onDisk,checked_at:iso(T0-5000),read_at:iso(T0-14400000)},'I-w:reference',{quote:48,fresh:true,now:T0,project_id:PROJECT,checkedAt:iso(T0-5000)},'stale_gate',true);
 rule(mayProduce,{...onDisk,checked_at:T0-5000,read_at:T0-10000},'I-w:reference',{quote:2.75,now:T0,project_id:PROJECT},'stale_gate');
 // The verified read itself has an age limit for every job, however small the quote and however fresh the last probe.
 produce(open,'I-w:reference',ask({quote:0,readAt:iso(T0-330000)}),'pass');assert.match(produce(open,'I-w:reference',ask({quote:0,readAt:iso(T0-330001)}),'stale_gate').reason,/330/);
 produce(open,'I-w:reference',ask({quote:11.999999,readAt:iso(T0-14400000)}),'stale_gate');offer(open,'I-w:reference',ask({readAt:iso(T0-330001)}),'stale_gate');
 // The answers a file carries are request ids and nothing else.
 for(const answers of [undefined,null,'none',[5],['not-an-id'],Array(9).fill('00000000-0000-4000-8000-000000000001')])rule(mayProduce,{...onDisk,answers},'I-w:reference',{quote:2.75,now:T0,project_id:PROJECT},'stale_gate');
 rule(mayProduce,{...onDisk,answers:['00000000-0000-4000-8000-000000000001']},'I-w:reference',{quote:2.75,now:T0,project_id:PROJECT},'pass');
 const never=produce(null,'I-w:reference',ask(),'stale_gate');assert.match(never.verdict_line,/gate revision unknown/);produce(undefined,'I-w:reference',ask(),'stale_gate');
 assert.match(produce(open,'I-w:reference',ask({checkedAt:null}),'stale_gate').verdict_line,/verified never/);
 // Another commercial's gate file is never this one's.
 const other=produce(open,'I-w:reference',ask({project_id:'cove'}),'locked');assert.match(other.reason,/another commercial/);produce({...open,project_id:'cove'},'I-w:reference',ask({project_id:'sample-a'}),'locked');
 // The commercial is always named. A check that names none never takes the gate's own word for whose file this is.
 for(const project_id of [undefined,null,'',5,{},['sample-a']]){const unnamed=produce({...open,project_id:'cove'},'I-w:reference',ask({project_id}),'locked');assert.match(unnamed.reason,/Name the commercial/);produce(open,'I-w:reference',ask({project_id}),'locked');offer(open,'I-w:reference',ask({project_id}),'locked');}
 // Inputs: every prerequisite file to be sent must be the approved bytes.
 const ready=withReference(open),start={step:'I-w:reference',sha256:H('1')},voice={step:'voice',sha256:H('c')};
 produce(ready,'I-w:clip',ask({tier:'final',send:[start,voice]}),'pass');
 const differs=produce(ready,'I-w:clip',ask({tier:'final',send:[{step:'I-w:reference',sha256:H('2')}]}),'input_mismatch');assert.match(differs.reason,/differs from the version the owner approved/);
 produce(ready,'I-w:clip',ask({tier:'final',send:[start,{step:'voice',sha256:H('9')}]}),'input_mismatch');
 produce(ready,'I-w:clip',ask({tier:'final',send:[]}),'input_mismatch');produce(ready,'I-w:clip',ask({tier:'final',send:[voice]}),'input_mismatch');
 produce(ready,'I-w:clip',ask({tier:'final',send:[start,{step:'script',sha256:H('a')}]}),'input_mismatch');produce(ready,'I-w:clip',ask({tier:'final',send:[start,{step:'music',sha256:H('e')}]}),'input_mismatch');
 produce(ready,'I-w:clip',ask({tier:'final',send:[start,{step:'I-w:clip',sha256:H('1')}]}),'input_mismatch');
 for(const send of ['x',{},[null],[{}],[{step:'I-w:reference'}],[{step:'I-w:reference',sha256:'abc'}],[{step:5,sha256:H('1')}],[start,{step:'voice',sha256:H('c').toUpperCase()}],Array(13).fill(start)])produce(ready,'I-w:clip',ask({tier:'final',send}),'input_mismatch');
 // The take-back window: the newest approval relied on must be 30 seconds old at the relay's last check.
 const young=at=>edit(open,'animatic',{approved_at:at});
 const settling=produce(young(iso(T0-20000)),'I-w:reference',ask(),'settling');assert.match(settling.reason,/Full animatic became approved less than 30 seconds/);
 produce(young(iso(T0-35000)),'I-w:reference',ask(),'pass');produce(young(iso(T0-34999)),'I-w:reference',ask(),'settling');
 // Time passing after the last check opens nothing: an approval taken back since then would not show in this file.
 produce(young(iso(T0-20000)),'I-w:reference',ask({now:T0+120000}),'settling');
 produce(young(iso(T0-20000)),'I-w:reference',ask({now:T0+120000,checkedAt:iso(T0+10000)}),'pass');
 // The window is measured on the server's clock, so a Mac clock an hour ahead or behind changes nothing.
 for(const skew of [3600000,-3600000]){const a=more=>ask({now:T0+skew,checkedAt:iso(T0+skew-5000),readAt:iso(T0+skew-10000),...more});produce(young(iso(T0-20000)),'I-w:reference',a(),'settling');produce(young(iso(T0-35000)),'I-w:reference',a(),'pass');}
 produce(young(iso(T0+60000)),'I-w:reference',ask(),'settling');
 produce(edit(ready,'I-w:reference',{approved_at:iso(T0-20000)}),'I-w:clip',ask({tier:'final',send:[start]}),'settling');
 const freshMark=produce({...markedReady,marks:[{step:'voice',since:iso(T0-20000)}]},'I-w:clip',ask({tier:'final',send:[start]}),'settling');assert.match(freshMark.reason,/Early voice proof was marked as not reviewed here less than 30 seconds/);
 // The window covers everything the step rests on, all the way up. The clip rests on its reference, the reference on the animatic, the animatic on
 // the script: an approval or a mark anywhere above that is seconds old holds the clip, though its own prerequisites were approved an hour ago.
 const above=produce(edit(ready,'animatic',{approved_at:iso(T0-20000)}),'I-w:clip',ask({tier:'final',send:[start]}),'settling');assert.match(above.reason,/Full animatic became approved less than 30 seconds/);
 assert.match(produce(edit(ready,'script',{approved_at:iso(T0-1000)}),'I-w:clip',ask({tier:'final',send:[start]}),'settling').reason,/^Script became approved/);
 produce(edit(ready,'animatic',{approved_at:iso(T0-35000)}),'I-w:clip',ask({tier:'final',send:[start]}),'pass');
 produce({...marked,marks:[{step:'voice',since:iso(T0-20000)}]},'I-w:reference',ask(),'settling');produce({...marked,marks:[{step:'voice',since:iso(T0-35000)}]},'I-w:reference',ask(),'pass');
 // Music rests on the script alone, so a fresh approval of the animatic does not hold it.
 produce(edit(young(iso(T0-20000)),'music',{state:'ready',current:null,approved_sha256:null,approved_at:null,decisions:[]}),'music',ask(),'pass');
 // The newest of several is the one named, and each must be old enough.
 assert.match(produce(edit(edit(ready,'animatic',{approved_at:iso(T0-25000)}),'scene',{approved_at:iso(T0-12000)}),'I-w:clip',ask({tier:'final',send:[start]}),'settling').reason,/^3D scene & camera paths became approved/);
 // One undecided version per step.
 const waiting=edit(open,'I-w:reference',{state:'review',current:version('1'),awaiting_decision:true});
 produce(waiting,'I-w:reference',ask(),'undecided_candidate');
 produce(edit(waiting,'I-w:reference',{state:'upload_needed'}),'I-w:reference',ask(),'undecided_candidate');
 produce(edit(waiting,'I-w:reference',{state:'blocked',reasons:['1 unresolved blocking note']}),'I-w:reference',ask(),'undecided_candidate');
 produce(edit(waiting,'I-w:reference',{awaiting_decision:false}),'I-w:reference',ask(),'undecided_candidate');
 produce(edit(waiting,'I-w:reference',{awaiting_decision:false,withdrawn:true}),'I-w:reference',ask(),'pass');
 produce(edit(waiting,'I-w:reference',{state:'changes_requested',awaiting_decision:false,decisions:[{decision:'changes_requested',scopes:['all'],note:'Again',at:LONG_AGO}]}),'I-w:reference',ask(),'pass');
 produce(edit(waiting,'I-w:reference',{state:'blocked',awaiting_decision:false,reasons:['Upstream inputs changed; create a version against the current inputs']}),'I-w:reference',ask(),'pass');
 // A finished step is never bought again. A clip is its 1080p final first (no draft since 2026-10-27); one asked for with no tier, or as a draft, is refused.
 produce(ready,'I-w:reference',ask(),'locked');produce(open,'script',ask(),'locked');
 produce(ready,'I-w:clip',ask({tier:'final',send:[start]}),'pass');
 assert.equal(produce(ready,'I-w:clip',ask({send:[start]}),'locked').reason,'A clip is checked and offered as its 1080p final: say --tier final.');produce(ready,'I-w:clip',ask({tier:null,send:[start]}),'locked');
 assert.equal(produce(ready,'I-w:clip',ask({tier:'draft',send:[start]}),'locked').reason,NO_DRAFT+'.');
 produce(open,'I-w:reference',ask({tier:'draft'}),'locked');produce(open,'I-w:reference',ask({tier:'final'}),'locked');
 for(const tier of ['Draft','preview',1,true,{}])produce(ready,'I-w:clip',ask({tier,send:[start]}),'locked');
 const drafted=edit(ready,'I-w:clip',approved('7',{tier:'draft',approved_draft_sha256:H('7')})),draft={step:'I-w:clip',sha256:H('7')};
 produce(drafted,'I-w:clip',ask({tier:'final',send:[start,draft]}),'pass');
 produce(drafted,'I-w:clip',ask({tier:'final',send:[start]}),'input_mismatch');produce(drafted,'I-w:clip',ask({tier:'final',send:[draft]}),'input_mismatch');
 produce(drafted,'I-w:clip',ask({tier:'final',send:[start,{step:'I-w:clip',sha256:H('8')}]}),'input_mismatch');
 produce(drafted,'I-w:clip',ask({tier:'draft',send:[start]}),'locked');
 produce(edit(drafted,'I-w:clip',{approved_at:iso(T0-20000)}),'I-w:clip',ask({tier:'final',send:[start,draft]}),'settling');
 produce(edit(drafted,'I-w:clip',{approved_draft_sha256:null}),'I-w:clip',ask({tier:'final',send:[start,draft]}),'stale_gate');
 produce(edit(drafted,'I-w:clip',{tier:'final',approved_draft_sha256:null}),'I-w:clip',ask({tier:'final',send:[start,draft]}),'locked');
 produce(edit(drafted,'I-w:clip',{tier:null,approved_draft_sha256:null}),'I-w:clip',ask({tier:'final',send:[start,draft]}),'locked');
 // A clip approved as a draft only keeps the final cut locked.
 const allBut=edit(drafted,'final',{state:'ready',reasons:[]});
 assert.match(produce(allBut,'final',ask(),'locked').reason,/480p draft only/);
 produce(edit(allBut,'I-w:clip',{tier:'final',approved_draft_sha256:null}),'final',ask(),'pass');
 // A job of 12 credits or more needs a newly verified read no older than 60 seconds.
 produce(open,'I-w:reference',ask({quote:11.99}),'pass');
 const needs=produce(open,'I-w:reference',ask({quote:12}),'needs_fresh');assert.match(needs.reason,/--fresh/);
 produce(open,'I-w:reference',ask({quote:12,fresh:false}),'needs_fresh');produce(open,'I-w:reference',ask({quote:48,fresh:'yes'}),'needs_fresh');
 produce(open,'I-w:reference',ask({quote:12,fresh:true}),'pass');produce(open,'I-w:reference',ask({quote:48,fresh:true,readAt:iso(T0-60000)}),'pass');
 produce(open,'I-w:reference',ask({quote:48,fresh:true,readAt:iso(T0-60001)}),'needs_fresh');
 produce(open,'I-w:reference',ask({quote:2,fresh:false}),'pass');
 // A quote is a number of credits, zero or more.
 for(const quote of [-1,NaN,Infinity,'2.75',null,undefined,{}])produce(open,'I-w:reference',ask({quote}),'locked');
 // Offering a finished file follows the same rule without the spend conditions: no quote, no take-back wait, no fresh read.
 offer(open,'I-w:reference',ask({quote:undefined}),'pass');offer(young(iso(T0-1000)),'I-w:reference',ask(),'pass');
 offer(open,'I-w:clip',ask({tier:'final'}),'locked');assert.equal(offer(open,'I-w:clip',ask({tier:'draft'}),'locked').reason,NO_DRAFT+'.');offer({...open,stage:'intake'},'I-w:reference',ask(),'wrong_stage');offer(open,'I-w:reference',ask({checkedAt:iso(T0-181000),readAt:iso(T0-181000)}),'stale_gate');
 // Work made before the loop may arrive untagged. That is the session's own word, so the job must have been submitted before the commercial entered review, by the gate's own record of that time.
 const before=iso(T0-7200001),entered=iso(T0-7200000),after=iso(T0-7199999);
 offer(ready,'I-w:clip',ask({send:[start]}),'locked');offer(ready,'I-w:clip',ask({send:[start],historic:true,submitted_at:before}),'pass');offer(ready,'I-w:clip',ask({send:[start],historic:true,submitted_at:entered}),'pass');offer(ready,'I-w:clip',ask({send:[],historic:true,submitted_at:before}),'input_mismatch');
 assert.match(offer(ready,'I-w:clip',ask({send:[start],historic:true,submitted_at:after}),'locked').reason,/before this commercial entered review.*Say --tier final for this clip/);
 for(const submitted_at of [undefined,null,'','last year','2026-10-07',T0-86400000,iso(T0-60000),'2027-10-08T11:58:00Z'])offer(ready,'I-w:clip',ask({send:[start],historic:true,submitted_at}),'locked');
 offer({...ready,review_since:null},'I-w:clip',ask({send:[start],historic:true,submitted_at:before}),'locked');offer(ready,'I-w:clip',ask({send:[start],historic:'yes',submitted_at:before}),'locked');
 // The claim is held to the same record when the clip is tagged, and on any other step: nothing is labelled as made before the loop on a session's word alone.
 assert.equal(offer(ready,'I-w:clip',ask({tier:'final',send:[start],historic:true,submitted_at:after}),'locked').reason,'Only a job submitted before this commercial entered review is offered as made before the loop.','a clip that says its tier is not told to say it');offer(ready,'I-w:clip',ask({tier:'final',send:[start],historic:true,submitted_at:before}),'pass');
 assert.doesNotMatch(offer(open,'I-w:reference',ask({historic:true,submitted_at:after}),'locked').reason,/for this clip/);offer(open,'I-w:reference',ask({historic:true,submitted_at:before}),'pass');
 assert.match(offer(ready,'I-w:clip',ask({tier:'final',send:[start]}),'pass').verdict_line,/^offer I-w:clip · gate revision 41 · /);
 // An offer names the exact file by its SHA-256, and the file offered is never one of the files it was made from: a draft is not its own final.
 for(const sha256 of [undefined,null,'','abc',H('a').toUpperCase(),H('a')+'a',5])assert.match(offer(open,'I-w:reference',ask({sha256}),'input_mismatch').reason,/SHA-256 of the exact file offered/);
 assert.match(offer(drafted,'I-w:clip',ask({tier:'final',send:[start,draft],sha256:H('7')}),'input_mismatch').reason,/same file as one of its inputs/);offer(drafted,'I-w:clip',ask({tier:'final',send:[start,draft],sha256:H('1')}),'input_mismatch');
 offer(drafted,'I-w:clip',ask({tier:'final',send:[start,draft],sha256:H('8')}),'pass');offer(ready,'I-w:clip',ask({tier:'final',send:[start,voice],sha256:H('c')}),'input_mismatch');offer(ready,'I-w:clip',ask({tier:'final',send:[start],sha256:H('1')}),'input_mismatch');
 console.log('PASS: mayProduce fixtures for open, locked, marked prerequisite, stage, stale and future-dated files, wrong commercial, input mismatch, input naming a marked step, the 30 second take-back window, one undecided version, draft before final and the fresh read for 12 credits');
}

// 4. A malformed gate of every kind fails closed.
{
 const w=world();early(w);const r=w.put('I-w:reference');w.decide(r,'changes_requested',undefined,'Again');w.note(r,{x:.1,y:.2});w.note(r,{start_ms:null,blocking:false,text:'Second'});const b=w.put('B-w:reference');w.decide(b);const c=w.put('B-w:clip',{tier:'draft'});w.decide(c);
 // One hold is active on another step, so the sweep below also walks a hold and a held step.
 w.line.holds=[{id:'00000000-0000-4000-8000-0000000000aa',steps:['B-w:clip'],reason:'Wait for the new brief',set_at:iso(T0-60000),set_by:'LEAK-account',lifted_at:null}];
 // And one spending cap, so it walks a cap and its figures as well.
 w.line.allocations=[{id:'00000000-0000-4000-8000-0000000000ab',steps:['B-w:clip'],cap:{amount_minor:5000,scale:2,unit:'HF'},attempts:3,words:'Second shot',set_at:iso(T0-60000),set_by:'LEAK-account',ended_at:null}];
 // The file as the relay writes it: the gate, read 45 seconds ago and confirmed 5 seconds ago, answering one fresh request.
 const bare=clone(w.gate()),good=stampGate(bare,iso(T0-5000),iso(T0-45000),['00000000-0000-4000-8000-00000000000a']),a={quote:2.75,send:[],now:T0,project_id:PROJECT};
 assert.ok(readGate(bare));assert.ok(good);assert.equal(mayProduce(good,'I-w:reference',a).code,'pass');
 const types={format:'string',project_id:'string',stage:'string',review_since:'string|null',line_revision:'number',plan_version:'number',server_time:'string',marks:'array',steps:'array',checked_at:'string',read_at:'string',answers:'array',step:'string',since:'string',id:'string',title:'string',role:'string',shot_id:'string|null',depends_on:'array',state:'string',reasons:'array',tier:'string|null',historic:'boolean',withdrawn:'boolean',awaiting_decision:'boolean',current:'object|null',approved_sha256:'string|null',approved_at:'string|null',approved_draft_sha256:'string|null',decisions:'array',notes:'array',version_id:'string',number:'number',sha256:'string',name:'string',decision:'string',scopes:'array',note:'string',at:'string',text:'string',blocking:'boolean',start_ms:'number|null',end_ms:'number|null',x:'number|null',y:'number|null',resolved:'boolean',holds:'array',held:'boolean',reason:'string',set_at:'string',allocations:'array',cap:'object',attempts:'number|null',words:'string',spent:'object',remaining:'object',attempts_used:'number',amount_minor:'number',scale:'number',unit:'string',capped:'boolean'};
 const kind=v=>v===null?'null':Array.isArray(v)?'array':typeof v,values=[null,0,7.5,'x',[],{},true],at=(root,trail)=>trail.reduce((o,k)=>o[k],root);
 let cases=0;
 (function walk(value,trail){
  const parent=trail.length?at(good,trail.slice(0,-1)):null,key=trail.at(-1);
  if(trail.length){
   const allowed=Array.isArray(parent)?(['depends_on','reasons','scopes','answers'].includes(trail.at(-2))?'string':'object'):types[key];assert.ok(allowed,'Unlisted key '+key);
   for(const wrong of values){
    const mutated=clone(good);at(mutated,trail.slice(0,-1))[key]=wrong;const out=mayProduce(mutated,'I-w:reference',a);cases++;
    if(!allowed.split('|').includes(kind(wrong))){assert.equal(out.ok,false,'A wrong '+kind(wrong)+' at '+trail.join('.')+' passed');assert.equal(out.code,'stale_gate',trail.join('.'));assert.equal(readGateFile(mutated),null);}
    else if(out.ok)assert.ok(readGateFile(mutated));
   }
   // A missing key is never read as its default, and an unknown key is never ignored.
   if(!Array.isArray(parent)){const without=clone(good);delete at(without,trail.slice(0,-1))[key];assert.equal(mayProduce(without,'I-w:reference',a).code,'stale_gate','Missing '+trail.join('.'));cases++;}
  }
  if(value&&typeof value==='object'){
   if(!Array.isArray(value)){const extra=clone(good);at(extra,trail).surprise=1;assert.equal(mayProduce(extra,'I-w:reference',a).code,'stale_gate','Unknown key at '+trail.join('.'));cases++;}
   for(const k of Object.keys(value))walk(value[k],[...trail,Array.isArray(value)?Number(k):k]);
  }
 })(good,[]);
 assert.ok(cases>2000,'The malformed sweep ran '+cases+' cases');
 // Shapes that are well typed and still wrong.
 const broken=fn=>{const g=clone(good);fn(g,id=>g.steps.find(s=>s.id===id));assert.equal(readGateFile(g),null);assert.equal(mayProduce(g,'I-w:reference',a).code,'stale_gate');};
 for(const junk of [undefined,null,0,'',[],'{}',true,[good]])assert.equal(mayProduce(junk,'I-w:reference',a).code,'stale_gate');
 broken(g=>{g.format='tsdpl-gate.v2';});broken(g=>{g.format='';});broken(g=>{g.steps=[];});broken(g=>{g.project_id='';});broken(g=>{g.line_revision=-1;});broken(g=>{g.line_revision=1.5;});broken(g=>{g.server_time='2026-10-08';});broken(g=>{g.server_time='2026-13-45T99:00:00Z';});broken(g=>{g.review_since='this morning';});
 broken(g=>{g.steps.push(clone(g.steps[0]));});broken((g,s)=>{s('scene').depends_on=['nowhere'];});broken((g,s)=>{s('scene').depends_on=['scene'];});
 broken((g,s)=>{s('script').approved_sha256=null;});broken((g,s)=>{s('script').approved_at=null;});broken((g,s)=>{s('script').approved_sha256=H('0');});broken((g,s)=>{s('script').approved_sha256='ABC';});broken((g,s)=>{s('script').current=null;});
 broken((g,s)=>{s('I-w:reference').approved_sha256=s('I-w:reference').current.sha256;});broken((g,s)=>{s('I-w:reference').approved_at=LONG_AGO;});broken((g,s)=>{s('I-w:reference').current=null;});
 broken((g,s)=>{s('music').current=version('1');});broken((g,s)=>{s('music').tier='draft';});broken((g,s)=>{s('music').historic=true;});broken((g,s)=>{s('music').withdrawn=true;});broken((g,s)=>{s('music').awaiting_decision=true;});broken((g,s)=>{s('music').decisions=[{decision:'approved',scopes:[],note:'',at:LONG_AGO}];});
 broken((g,s)=>{s('script').state='held';});broken((g,s)=>{s('script').role='draft';});broken((g,s)=>{s('script').tier='preview';});broken((g,s)=>{s('script').approved_draft_sha256=H('1');});
 broken((g,s)=>{s('scene').state='skipped';});broken(g=>{g.marks=[{step:'nowhere',since:LONG_AGO}];});broken(g=>{g.marks=[{step:'voice',since:LONG_AGO},{step:'voice',since:LONG_AGO}];});broken(g=>{g.marks=[{step:'voice',since:'long ago'}];});broken(g=>{g.marks=[{step:'voice',since:LONG_AGO,reason:'x'}];});
 broken((g,s)=>{Object.assign(s('I-w:reference'),{awaiting_decision:true,withdrawn:true});});broken((g,s)=>{s('I-w:reference').decisions[0].decision='rejected';});broken((g,s)=>{s('I-w:reference').decisions[0].at='today';});
 broken((g,s)=>{s('I-w:reference').notes[0].x=1.5;});broken((g,s)=>{s('I-w:reference').notes[0].start_ms=-1;});broken((g,s)=>{s('I-w:reference').notes[0].id='';});broken((g,s)=>{s('I-w:reference').current.number=-1;});broken((g,s)=>{s('I-w:reference').current.sha256='short';});
 // The file the relay writes carries two stamps and the requests it answers, and none may be missing, malformed or out of order.
 assert.deepEqual(good,{...bare,checked_at:iso(T0-5000),read_at:iso(T0-45000),answers:['00000000-0000-4000-8000-00000000000a']});assert.deepEqual(readGateFile(clone(good)),good);assert.deepEqual(readGate(good),bare);
 assert.deepEqual(stampGate(bare,iso(T0-5000),iso(T0-10000)),{...bare,checked_at:iso(T0-5000),read_at:iso(T0-10000),answers:[]});
 assert.equal(stampGate(bare,iso(T0-10000),iso(T0-5000)),null);assert.equal(stampGate(bare,'now',iso(T0)),null);assert.equal(stampGate({...bare,surprise:1},iso(T0),iso(T0)),null);assert.equal(stampGate(null,iso(T0),iso(T0)),null);assert.equal(stampGate(bare,iso(T0),iso(T0),['fresh-1']),null);assert.equal(stampGate(bare,iso(T0),iso(T0),[good.answers[0],good.answers[0]]),null);
 for(const drop of ['checked_at','read_at','answers']){const file=clone(good);delete file[drop];assert.equal(readGateFile(file),null);}
 assert.equal(readGateFile({...good,written_by:'x'}),null);assert.equal(readGateFile({...good,checked_at:1}),null);assert.equal(readGateFile({...good,read_at:T0}),null);
 console.log('PASS: a malformed gate fails closed across '+cases+' wrong types, missing keys and unknown keys, plus inconsistent states, and the stamped file reads back only when its stamps and answers are sound');
}

// 5. The gate must be the workflow itself, and nothing the projection cannot read is ever given a value that opens work.
{
 const open=hand(),unreadable=(gate,why)=>{assert.equal(readGate(gate),null,'Readable: '+why);for(const id of ['script','animatic','I-w:reference','I-w:clip','music','final'])assert.equal(rule(mayProduce,gate,id,ask({tier:id.endsWith(':clip')?'draft':undefined,quote:1}),'stale_gate').ok,false);};
 const nothing=g=>({...g,steps:g.steps.map(s=>({...s,state:s.id==='script'?'ready':'locked',reasons:s.id==='script'?[]:['Approve Script'],current:null,approved_sha256:null,approved_at:null,decisions:[]}))}),blank=nothing(open);
 assert.ok(readGate(blank));for(const id of ['animatic','I-w:reference','music','final'])produce(blank,id,ask(),'locked');produce(blank,'I-w:clip',ask({tier:'draft'}),'locked');produce(blank,'script',ask(),'pass');
 // A mark is only ever on Script, Scene, Voice or Animatic. Marks on anything else would open the full cut with nothing approved.
 for(const id of ['I-w:reference','I-w:clip','music','endcard','final'])unreadable({...edit(blank,id,{state:'skipped'}),marks:[{step:id,since:LONG_AGO}]},'a mark on '+id);
 unreadable({...blank,marks:[{step:'music',since:LONG_AGO}]},'a mark on a step that still reads locked');
 // Nothing is approved above a step that is neither approved nor marked.
 unreadable(edit(blank,'I-w:reference',approved('1')),'a reference approved above a locked animatic');unreadable(edit(open,'script',{state:'review',approved_sha256:null,approved_at:null}),'everything approved above a script in review');
 // Each step waits on exactly the steps the workflow gives it.
 for(const [id,depends_on] of [['I-w:clip',[]],['I-w:clip',['voice']],['I-w:clip',['I-w:reference']],['I-w:clip',['I-w:reference','voice','script']],['I-w:reference',[]],['I-w:reference',['script']],['animatic',['script','scene']],['animatic',[]],['scene',[]],['music',['animatic']],['final',['animatic','music','endcard']],['final',[]],['script',['scene']],['final',['animatic','I-w:clip','I-w:clip','music','endcard']]])unreadable(edit(open,id,{depends_on}),id+' waiting on '+JSON.stringify(depends_on));
 unreadable({...open,steps:open.steps.map(s=>s.id==='I-w:reference'?{...s,depends_on:['I-w:clip']}:s)},'a reference and a clip that wait on each other');
 // Each id says its role and its shot.
 unreadable(edit(open,'I-w:clip',{shot_id:null}),'a clip with no shot');unreadable(edit(open,'I-w:clip',{shot_id:'B-w'}),'a clip of another shot');unreadable(edit(open,'music',{shot_id:'I-w'}),'music with a shot');unreadable(edit(open,'I-w:clip',{role:'reference'}),'a clip that says it is a reference');unreadable(edit(open,'music',{role:'endcard'}),'music that says it is the end card');
 for(const id of ['__proto__','constructor','I-w:draft','shot one:clip','I-w:clip ','Music'])unreadable({...open,steps:[...open.steps,{...open.steps.find(s=>s.id==='music'),id}]},'a step named '+id);
 // A silent film has no Voice step, and then nothing waits on one.
 const silent={...open,steps:open.steps.filter(s=>s.id!=='voice').map(s=>({...s,depends_on:s.depends_on.filter(d=>d!=='voice')}))};assert.ok(readGate(silent));produce(silent,'I-w:reference',ask(),'pass');unreadable(edit(silent,'I-w:clip',{depends_on:['I-w:reference','voice']}),'a silent film whose clip waits on a voice');
 // Only a clip has a tier, an approved draft names itself as the draft a final is made from, and no other version names one unless it is a final still to be approved.
 const ready=withReference(open),drafted=edit(ready,'I-w:clip',approved('7',{tier:'draft',approved_draft_sha256:H('7')}));assert.ok(readGate(drafted));
 unreadable(edit(drafted,'I-w:clip',{approved_draft_sha256:H('8')}),'an approved draft that names other bytes as its draft');unreadable(edit(drafted,'I-w:clip',{approved_draft_sha256:null}),'an approved draft that names no draft');
 unreadable(edit(drafted,'I-w:clip',{tier:'final'}),'an approved final that still names a draft');unreadable(edit(drafted,'I-w:clip',{tier:null}),'an untagged clip that names a draft');unreadable(edit(ready,'I-w:reference',{tier:'draft'}),'a reference with a tier');
 assert.ok(readGate(edit(ready,'I-w:clip',{state:'changes_requested',tier:'final',current:version('9',2),approved_draft_sha256:H('7'),decisions:[{decision:'changes_requested',scopes:['all'],note:'Again',at:LONG_AGO}]})));
 // The projection: a list of prerequisites, criteria or reasons that is missing or malformed is never read as empty. An empty list of prerequisites would open the step.
 const w=world();assert.ok(readGate(w.gate()));for(const id of ['animatic','I-w:reference','final'])produce(w.gate(),id,w.ask(),'locked');
 const spoil=(key,value)=>{const snap=w.snapshot();snap.steps=snap.steps.map(st=>{const copy={...st};if(value===undefined)delete copy[key];else copy[key]=typeof value==='function'?value(st[key]):value;return copy;});return gateFor(snap,iso(w.clock+5000));};
 for(const [label,value] of [['missing',undefined],['null',null],['a map',{script:true}],['a string','script,scene'],['entries as objects',list=>list.map(id=>({id}))],['one entry a number',list=>[...list,5]],['too long',list=>[...list,...Array(101).fill('script')]]]){const g=spoil('depends_on',value);unreadable(g,'depends_on '+label);for(const id of ['script','animatic','I-w:reference','final'])produce(g,id,w.ask(),'stale_gate');for(const id of ['animatic','I-w:reference','I-w:clip','final'])assert.equal(g.steps.find(st=>st.id===id).state,'unknown','The projection gave '+id+' a state with its prerequisites '+label);}
 {const snap=w.snapshot();snap.steps=snap.steps.map(({depends_on,...st})=>({...st,dependsOn:depends_on}));unreadable(gateFor(snap,iso(w.clock+5000)),'depends_on under another name');}
 for(const key of ['scopes','reasons'])for(const value of [undefined,null,'x',{},list=>[...list,5]]){const g=spoil(key,value);unreadable(g,key+' malformed');assert.ok(g.steps.every(st=>st.state==='unknown'),'The projection gave a step a state with its '+key+' malformed');}
 unreadable(spoil('state',undefined),'state missing');unreadable(spoil('role',undefined),'role missing');unreadable(spoil('id',undefined),'id missing');unreadable(gateFor({...w.snapshot(),steps:[...w.snapshot().steps,w.snapshot().steps[0]]},iso(w.clock+5000)),'a step listed twice');
 // A step that carries a mark the projection cannot date is never read as marked at a time that has passed.
 {const snap=w.snapshot();snap.steps=snap.steps.map(st=>st.id==='voice'?{...st,state:'skipped',skip:{id:'m1',created_at:'last week'}}:st);unreadable(gateFor(snap,iso(w.clock+5000)),'a mark with no usable time');}
 // The tier of a clip lives in the record beside its version. A clip version with no record, or the whole registry gone, never reads as a finished clip.
 const d=world(PROJECT,[{id:'I-w',title:'Aftermath insert'}]);early(d);const ref=d.put('I-w:reference');d.decide(ref);const draft=d.put('I-w:clip',{tier:'draft'});d.decide(draft);for(const id of ['music','endcard']){const v=d.put(id);d.decide(v);}
 assert.equal(d.step('final').state,'ready');assert.match(produce(d.gate(),'final',d.ask({quote:6}),'locked').reason,/480p draft only/);
 const registry=d.line.candidates,without=patch=>{d.line.candidates=patch(clone(registry));const g=d.gate();d.line.candidates=registry;return g;};
 for(const [label,patch] of [['no record for the clip version',r=>{delete r[draft.id];return r;}],['no registry at all',()=>undefined],['a registry that is a list',()=>[]],['a tier that is no tier',r=>{r[draft.id].tier='preview';return r;}],['a record with no tier key',r=>{delete r[draft.id].tier;return r;}],['a withdrawal that is no time',r=>{r[draft.id].withdrawn_at=true;return r;}]]){
  const g=without(patch),clip=g.steps.find(s=>s.id==='I-w:clip');assert.equal(clip.state,'unknown',label);unreadable(g,label);assert.equal(produce(g,'final',d.ask({quote:6}),'stale_gate').ok,false);
  assert.deepEqual(railFor(g.steps,d.line.shots).shots[0].clip.look,'locked',label+': the bar never shows that clip as finished');
 }
 // A step that is no clip needs no record to be read: it has no tier to lose.
 assert.ok(readGate(without(r=>{delete r[ref.id];return r;})));assert.equal(without(r=>{delete r[ref.id];return r;}).steps.find(s=>s.id==='I-w:reference').state,'approved');
 // What the registry says of the current version reaches the gate: its tier, whether the session withdrew it, and whether it was offered as made before the loop.
 const h=world(PROJECT,[{id:'I-w',title:'Aftermath insert'}]);early(h);const href=h.put('I-w:reference',{job:{historic:true}});assert.equal(h.step('I-w:reference').historic,true);assert.equal(h.step('script').historic,false);h.decide(href);const old=h.put('I-w:clip',{tier:null,job:{historic:true}});h.decide(old);
 assert.deepEqual([h.step('I-w:clip').state,h.step('I-w:clip').tier,h.step('I-w:clip').historic],['approved',null,true]);assert.equal(railFor(h.gate().steps,h.line.shots).shots[0].clip.historic,true);assert.equal(railFor(h.gate().steps,h.line.shots).shots[0].reference.historic,true);
 console.log('PASS: a gate that is not the workflow itself is unreadable (marks off the early steps, approvals above unapproved steps, wrong prerequisites, ids that disagree with roles, drafts that name other bytes), and a missing list or a clip version with no tier on record never reads as open');
}

// 6. The step's own state, everything it rests on, and what the owner did seconds ago.
{
 // The application's own reading is never overruled. Sample A shape: script approved, scene never reviewed and not marked, voice and animatic marked.
 // The application reads the full cut as locked until the scene is approved or marked, though every direct prerequisite of the full cut is settled.
 const open=hand(),done=(id,h)=>approved(h,{current:{version_id:'v-'+id,number:1,sha256:H(h),name:id+'.bin'}});
 const shape={...edit(edit(edit(edit(withReference(open),'I-w:clip',approved('7',{tier:'final'})),'scene',{state:'ready',current:null,approved_sha256:null,approved_at:null,decisions:[]}),'voice',{state:'skipped',current:null,approved_sha256:null,approved_at:null,decisions:[]}),'animatic',{state:'skipped',current:null,approved_sha256:null,approved_at:null,decisions:[]}),marks:[{step:'voice',since:LONG_AGO},{step:'animatic',since:LONG_AGO}]};
 const orMark='Approve 3D scene & camera paths here or mark it as not reviewed here',sampleA=edit(shape,'final',{state:'locked',reasons:[orMark]});assert.ok(readGate(sampleA));
 assert.match(produce(sampleA,'final',ask({quote:6}),'locked').reason,/3D scene & camera paths/);offer(sampleA,'final',ask(),'locked');
 // Were the early rule ever to change, the state alone still holds it: a step the application reads as locked is locked, and the reason is the application's own.
 const sceneDone=edit(sampleA,'scene',done('scene','b')),held=produce(sceneDone,'final',ask({quote:6}),'locked');assert.equal(held.reason,'Locked. The application says: '+orMark+'.');offer(sceneDone,'final',ask(),'locked');
 produce(edit(sceneDone,'final',{state:'ready',reasons:[]}),'final',ask({quote:6}),'pass');
 produce(edit(sceneDone,'final',{state:'locked',reasons:[]}),'final',ask({quote:6}),'locked');assert.match(produce(edit(open,'music',{state:'locked',reasons:['A hold the owner placed'],current:null,approved_sha256:null,approved_at:null,decisions:[]}),'music',ask(),'locked').reason,/A hold the owner placed/);
 // The same wait holds a full cut that already has a version sent back: its retake stays shut while an early step is neither approved nor marked.
 const sentBack={state:'blocked',reasons:[orMark],current:version('f'),decisions:[{decision:'changes_requested',scopes:['all'],note:'Again',at:LONG_AGO}]};
 assert.match(produce(edit(sampleA,'final',sentBack),'final',ask({quote:6}),'locked').reason,/here, or mark it as not reviewed here, first/);produce(edit(sceneDone,'final',{...sentBack,reasons:['Assembly or delivery settings changed; upload a new export version and review it']}),'final',ask({quote:6}),'pass');
 // Marks are the application's own where it has them: the same shape built through the real status rule.
 if(model.activeSkip){
  const w=world(PROJECT,[{id:'I-w',title:'Aftermath insert'}]),mark=id=>(w.line.skips??=[]).push({id:'skip-'+id,node_id:id,reason:'Made before this app',created_by:'owner',created_at:iso(w.clock-7200000),withdrawn_at:null});
  const script=w.put('script');w.decide(script);mark('voice');mark('animatic');const ref=w.put('I-w:reference');w.decide(ref);const dr=w.put('I-w:clip',{tier:'draft'});w.decide(dr);const fin=w.put('I-w:clip',{tier:'final'});w.decide(fin);for(const id of ['music','endcard']){const v=w.put(id);w.decide(v);}
  const snap=()=>{const s=w.snapshot();s.steps=s.steps.map(st=>{const skip=model.activeSkip(w.line,st.id);return skip?{...st,skip:{id:skip.id,reason:skip.reason,created_by:skip.created_by,created_at:skip.created_at}}:st;});return s;},g=gateFor(snap(),iso(w.clock+5000));
  assert.deepEqual([g.steps.find(s=>s.id==='final').state,g.steps.find(s=>s.id==='scene').state,g.steps.find(s=>s.id==='animatic').state],['locked','ready','skipped']);assert.ok(readGate(g));
  produce(g,'final',w.ask({quote:6}),'locked');offer(g,'final',w.ask(),'locked');assert.equal(railFor(g.steps,w.line.shots).tail.at(-1).look,'locked');
 }
 // A step turns approved again, with no new decision, when the owner resolves a must-fix note on it. That is something he did seconds ago, and it can be taken back, so the window starts again.
 const w=world();early(w);const ref=w.put('I-w:reference');w.decide(ref);w.tick(3600000);const start={step:'I-w:reference',sha256:ref.hash},clip=()=>produce(w.gate(),'I-w:clip',w.ask({tier:'final',send:[start]}),'pass');
 clip();const pin=w.note(ref,{x:.5,y:.5});assert.equal(w.state('I-w:reference'),'blocked');produce(w.gate(),'I-w:clip',w.ask({tier:'final',send:[start]}),'locked');
 w.resolve(pin);assert.equal(w.state('I-w:reference'),'approved');assert.equal(w.step('I-w:reference').approved_at,pin.resolved_at);
 // The relay read the gate 5 seconds after the resolve and confirmed it 20 seconds later: 25 seconds, and the window is 30.
 const soon=more=>({...w.ask(more),checkedAt:iso(w.clock+325000),readAt:iso(w.clock+305000)});assert.match(produce(w.gate(),'I-w:clip',soon({tier:'final',send:[start]}),'settling').reason,/photographic reference became approved less than 30 seconds/);clip();
 // A note that is not must-fix, or one on another step, restarts nothing; a resolve the projection cannot date leaves the step unreadable.
 const aside=w.note(ref,{blocking:false});w.resolve(aside);assert.equal(w.step('I-w:reference').approved_at,pin.resolved_at);
 pin.resolved_at='just now';assert.equal(w.step('I-w:reference').approved_at,null);assert.equal(readGate(w.gate()),null);pin.resolved_at=iso(w.clock);
 // The owner sends the animatic back and approves the same animatic again. Everything below reads approved again at once, on approvals that are an hour old.
 const a=world();const up=early(a),r=a.put('I-w:reference');a.decide(r);a.tick(3600000);a.decide(up.animatic,'changes_requested',undefined,'Hold everything');assert.equal(a.state('I-w:reference'),'blocked');const again=a.decide(up.animatic);
 assert.deepEqual([a.state('I-w:reference'),a.step('animatic').approved_at],['approved',again.created_at]);
 const near=more=>({...a.ask(more),checkedAt:iso(a.clock+310000),readAt:iso(a.clock+305000)}),sent=[{step:'I-w:reference',sha256:r.hash}];
 assert.match(produce(a.gate(),'I-w:clip',near({tier:'final',send:sent}),'settling').reason,/Full animatic became approved less than 30 seconds/);produce(a.gate(),'B-w:reference',near(),'settling');produce(a.gate(),'I-w:clip',a.ask({tier:'final',send:sent}),'pass');
 console.log('PASS: a step the application reads as locked is locked whatever its prerequisites show, the full cut waits on every early step, and the take-back window covers every approval and mark above a step and starts again when a must-fix note is resolved');
}

// 6b. Holds: the owner's stop on sessions. A hold is listed only while it is active, both rules refuse a held step before anything else,
// and it is never part of a step's state.
{
 const w=world();early(w);const ref=w.put('I-w:reference',{});w.decide(ref);
 const before=clone(w.gate()),states=()=>w.snapshot().steps.map(s=>[s.id,s.state,s.reasons,s.approved_scopes]),unheld=states(),job=()=>w.ask({tier:'final',send:[{step:'I-w:reference',sha256:ref.hash}]});
 assert.ok(!('holds' in before)&&before.steps.every(s=>!('held' in s)),'A commercial with no hold has the gate it always had');produce(w.gate(),'I-w:clip',job(),'pass');
 const hold={id:'00000000-0000-4000-8000-0000000000b1',steps:['I-w:clip','B-w:clip','gone:clip','I-w:clip'],reason:'Wait for the client call on Shot 9',set_at:iso(T0-60000),set_by:'LEAK-account',lifted_at:null};
 w.line.holds=[hold];const g=w.gate(),bare=gate=>({...gate,holds:undefined,steps:gate.steps.map(step=>{const rest={...step};delete rest.held;return rest;})});
 // The gate lists the hold in his words, names only steps this commercial still has, and marks each of them. Nothing else in it moves, and no step's state does.
 assert.deepEqual(g.holds,[{id:hold.id,steps:['I-w:clip','B-w:clip'],reason:hold.reason,set_at:hold.set_at}]);assert.deepEqual(g.steps.filter(s=>s.held).map(s=>s.id),['I-w:clip','B-w:clip']);assert.ok(g.steps.every(s=>s.held===true||!('held' in s)));
 assert.deepEqual(Object.keys(g),[...Object.keys(before),'holds']);assert.doesNotMatch(JSON.stringify(g),/LEAK|set_by|lifted/);assert.deepEqual(bare(g),bare(before));assert.deepEqual(states(),unheld,'A hold changed the state of a step');
 assert.deepEqual(readGate(clone(g)),g);assert.deepEqual(readGate(stampGate(g,iso(T0),iso(T0))),g,'The relay writes the hold into the folder with the rest of the gate');
 // A reader built before holds existed knows neither key, and a reader that meets a key it does not know reads nothing.
 const roundOne={top:['format','project_id','stage','review_since','line_revision','plan_version','server_time','marks','steps'],step:['id','title','role','shot_id','depends_on','state','reasons','tier','historic','withdrawn','awaiting_decision','current','approved_sha256','approved_at','approved_draft_sha256','decisions','notes']};
 assert.deepEqual(Object.keys(g).filter(key=>!roundOne.top.includes(key)),['holds']);assert.deepEqual(Object.keys(g.steps.find(s=>s.held)).filter(key=>!roundOne.step.includes(key)),['held']);assert.deepEqual(Object.keys(before),roundOne.top);
 const held=produce(g,'I-w:clip',job(),'held');assert.equal(held.reason,'This step is on hold: Wait for the client call on Shot 9');assert.match(held.verdict_line,/^check I-w:clip · gate revision 41 · verified .* · refused \(held\) · This step is on hold: /);
 assert.equal(offer(g,'I-w:clip',job(),'held').reason,held.reason);
 // The hold is the whole answer at that step, whatever else is wrong with the ask, and it stops nothing anywhere else.
 produce(g,'I-w:clip',w.ask(),'held');produce(g,'I-w:clip',w.ask({tier:'huge'}),'held');produce(g,'B-w:clip',w.ask({tier:'draft'}),'held');produce(g,'B-w:reference',w.ask(),'pass');offer(g,'B-w:reference',w.ask(),'pass');
 // A hold on everything stops every step. Two holds are both listed, and a step is released only when no hold names it.
 w.line.holds=[{...hold,steps:'all'}];{const all=w.gate();assert.deepEqual(all.holds,[{id:hold.id,steps:'all',reason:hold.reason,set_at:hold.set_at}]);assert.ok(all.steps.every(s=>s.held===true));assert.ok(readGate(all));produce(all,'B-w:reference',w.ask(),'held');produce(all,'final',w.ask(),'held');assert.deepEqual(states(),unheld);}
 const other={...hold,id:'00000000-0000-4000-8000-0000000000b2',steps:['I-w:clip'],reason:'Second thoughts on the insert'};
 w.line.holds=[hold,other];{const two=w.gate();assert.deepEqual(two.holds.map(h=>h.id),[hold.id,other.id]);assert.equal(produce(two,'I-w:clip',job(),'held').reason,'This step is on hold: Wait for the client call on Shot 9');}
 w.line.holds=[{...hold,lifted_at:iso(T0),lifted_by:'LEAK-account',lifted_reason:'LEAK-reason'},other];{const one=w.gate();assert.deepEqual(one.holds.map(h=>h.id),[other.id]);assert.doesNotMatch(JSON.stringify(one),/LEAK/);produce(one,'I-w:clip',job(),'held');assert.ok(!('held' in one.steps.find(s=>s.id==='B-w:clip')));}
 // Lifted, or left naming only steps that are gone, a hold holds nothing and the gate is the one it was before.
 for(const none of [[{...hold,lifted_at:iso(T0)},{...other,lifted_at:iso(T0)}],[{...hold,steps:['gone:clip']}],[]]){w.line.holds=none;assert.deepEqual(w.gate(),before);produce(w.gate(),'I-w:clip',job(),'pass');}
 // A hold that cannot be read never opens work: the whole gate comes out unreadable.
 for(const bad of ['x',{},[null],[5],[{...hold,lifted_at:undefined}],[{...hold,lifted_at:0}],[{...hold,lifted_at:''}],[{...hold,id:''}],[{...hold,id:7}],[{...hold,reason:''}],[{...hold,reason:'x'.repeat(301)}],[{...hold,steps:[]}],[{...hold,steps:'some'}],[{...hold,steps:[7]}],[{...hold,set_at:'friday'}],[other,{...hold,set_at:null}]]){
  w.line.holds=bad;const out=w.gate();assert.equal(readGate(out),null,JSON.stringify(bad));produce(out,'B-w:reference',w.ask(),'stale_gate');assert.deepEqual(states(),unheld);}
 // His words reach the session as one plain line, and a reason shaped like an address or a path is withheld.
 w.line.holds=[{...hold,reason:'See https://example.com/brief?token=abcdef0123456789 first'}];assert.equal(w.gate().holds[0].reason,'(reason withheld)');assert.equal(produce(w.gate(),'I-w:clip',job(),'held').reason,'This step is on hold: (reason withheld)');
 // The strict reader: holds are listed only when there is one, each names steps of this gate once, and a step says it is held exactly when a hold names it.
 const open=withReference(hand()),h={id:'h-1',steps:['I-w:clip'],reason:'Paused',set_at:LONG_AGO},heldGate={...edit(open,'I-w:clip',{held:true}),holds:[h]},a=ask({tier:'final',send:[{step:'I-w:reference',sha256:H('1')}]});
 assert.deepEqual(readGate(clone(heldGate)),heldGate);produce(open,'I-w:clip',a,'pass');assert.equal(produce(heldGate,'I-w:clip',a,'held').reason,'This step is on hold: Paused');produce(heldGate,'music',ask(),'locked');
 const wrong=(fn,name)=>{const gate=clone(heldGate);fn(gate,id=>gate.steps.find(s=>s.id===id));assert.equal(readGate(gate),null,name);produce(gate,'I-w:clip',a,'stale_gate');};
 wrong(g=>{g.holds=[];},'an empty list');wrong(g=>{delete g.holds;},'a held step with no hold');wrong((g,s)=>{delete s('I-w:clip').held;},'a hold whose step is not marked');wrong((g,s)=>{s('I-w:clip').held=false;},'held: false');wrong((g,s)=>{s('music').held=true;},'a step marked with no hold on it');
 wrong(g=>{g.holds[0].set_by='x';},'an unknown key on a hold');wrong(g=>{g.holds.push(clone(g.holds[0]));},'one hold twice');wrong(g=>{g.holds[0].steps=['I-w:clip','nowhere:clip'];},'a step this gate does not have');wrong(g=>{g.holds[0].steps=['I-w:clip','I-w:clip'];},'a step named twice');
 wrong(g=>{g.holds[0].steps='ALL';},'a scope that is not all');wrong(g=>{g.holds[0].reason='';},'no reason');wrong(g=>{g.holds[0].id='';},'no id');wrong(g=>{g.holds[0].set_at='monday';},'a time that is not one');wrong(g=>{g.holds=Array.from({length:101},(_,i)=>({...h,id:'h-'+i}));},'too many holds');wrong(g=>{g.holds='all';},'a list that is not one');
 console.log('PASS: a hold is listed in the gate only while it is active, in the owner\'s words; check and offer refuse a held step before any other rule and stop nothing elsewhere; a hold never changes a step\'s state; a hold that cannot be read makes the gate unreadable; the strict reader takes a hold only when every held step is marked and every mark has its hold');
}

// 6c. Spending caps: the owner's cap over some steps, with what sessions have reported against it. A check refuses a quote that passes what
// remains and a paid job with no attempt left. A cap is a record and never part of a step's state.
{
 const w=world();early(w);const before=clone(w.gate()),states=()=>w.snapshot().steps.map(s=>[s.id,s.state,s.reasons,s.approved_scopes]);
 const paid=(id,minor)=>({job:{provider:'higgsfield',account_ref:'LEAK-account-ref',job_id:id,model:'LEAK-model',submitted_at:iso(w.clock),charge:{amount_minor:minor,scale:2,unit:'HF'},historic:false}});
 const cap={id:'00000000-0000-4000-8000-0000000000e1',steps:['I-w:reference','I-w:clip','gone:clip','I-w:clip'],cap:{amount_minor:2000,scale:2,unit:'HF'},attempts:2,words:'Shot one, stills and one draft',set_at:iso(w.clock),set_by:'LEAK-account',ended_at:null};
 w.line.allocations=[cap];const ref=w.put('I-w:reference',paid('job-ref',275));w.decide(ref);const unheld=states(),job=more=>w.ask({tier:'final',send:[{step:'I-w:reference',sha256:ref.hash}],...more});
 // The gate lists the cap in his words with what was reported against it, and names only steps this commercial still has.
 const g=w.gate(),listed={id:cap.id,steps:['I-w:reference','I-w:clip'],cap:{amount_minor:2000,scale:2,unit:'HF'},attempts:2,words:cap.words,set_at:cap.set_at,spent:{amount_minor:275,scale:2},remaining:{amount_minor:1725,scale:2},attempts_used:1};
 assert.deepEqual(g.allocations,[listed]);assert.deepEqual(Object.keys(g),[...Object.keys(before),'allocations']);assert.deepEqual(g.steps.filter(s=>s.capped).map(s=>s.id),['I-w:reference','I-w:clip']);assert.ok(g.steps.every(s=>s.capped===true||!('capped' in s)));assert.doesNotMatch(JSON.stringify(g),/LEAK|set_by|ended|job-ref/);assert.deepEqual(readGate(clone(g)),g);assert.deepEqual(readGate(stampGate(g,iso(T0),iso(T0))),g);
 // A quote that fits passes, one that equals what remains passes, and one credit-hundredth more is refused in plain words.
 produce(g,'I-w:clip',job({quote:11}),'pass');produce(g,'I-w:clip',job({quote:17.25,fresh:true}),'pass');
 const over=produce(g,'I-w:clip',job({quote:17.26,fresh:true}),'over_cap');assert.equal(over.reason,'This job is quoted at 17.26 credits and 17.25 HF remain of the 20 HF the owner allowed for "Shot one, stills and one draft". Ask him before spending more.');
 assert.match(over.verdict_line,/^check I-w:clip · gate revision 41 · verified .* · refused \(over_cap\) · This job is quoted at 17\.26 credits/);produce(g,'I-w:clip',job({quote:1e300}),'over_cap');
 // A cap is about spending: a finished file is offered whatever it says, and a step it does not name is open as before.
 offer(g,'I-w:clip',job(),'pass');produce(g,'B-w:reference',w.ask({quote:11}),'pass');
 // The step's own rules come first: a locked step is locked, whatever the cap would say.
 produce(g,'B-w:clip',w.ask({quote:500,tier:'draft'}),'locked');
 // The clip is bought and sent back. Two attempts are used: no paid job is left under the cap, while work that costs nothing is still open.
 const draft=w.put('I-w:clip',{...paid('job-draft',1200),tier:'final'});w.decide(draft,'changes_requested',undefined,'The hand jumps');
 const used=w.gate();assert.deepEqual([used.allocations[0].spent,used.allocations[0].remaining,used.allocations[0].attempts_used],[{amount_minor:1475,scale:2},{amount_minor:525,scale:2},2]);
 assert.equal(produce(used,'I-w:clip',job({quote:1}),'over_cap').reason,'All 2 attempts the owner allowed for "Shot one, stills and one draft" are used. Ask him before making another.');produce(used,'I-w:clip',job({quote:0}),'pass');produce(used,'I-w:clip',job({quote:5.26}),'over_cap');
 w.line.allocations=[{...cap,attempts:1}];assert.match(produce(w.gate(),'I-w:clip',job({quote:1}),'over_cap').reason,/^The one attempt the owner allowed for .* is used\. /);
 w.line.allocations=[{...cap,attempts:null}];produce(w.gate(),'I-w:clip',job({quote:5.25}),'pass');assert.equal(w.gate().allocations[0].attempts,null);
 // A second cap over everything: the quote has to fit under each cap that names the step. Spent past a cap, nothing remains and nothing below zero is shown.
 const wide={...cap,id:'00000000-0000-4000-8000-0000000000e2',steps:'all',cap:{amount_minor:100,scale:0,unit:'HF'},attempts:null,words:'The whole wave'};
 w.line.allocations=[{...cap,attempts:null},wide];{const two=w.gate();assert.deepEqual(two.allocations.map(a=>[a.id,a.remaining]),[[cap.id,{amount_minor:525,scale:2}],[wide.id,{amount_minor:8525,scale:2}]]);produce(two,'I-w:clip',job({quote:5.25}),'pass');produce(two,'I-w:clip',job({quote:6}),'over_cap');produce(two,'B-w:reference',w.ask({quote:11}),'pass');}
 w.line.allocations=[{...wide,cap:{amount_minor:1000,scale:2,unit:'HF'}}];{const spent=w.gate();assert.deepEqual([spent.allocations[0].spent,spent.allocations[0].remaining],[{amount_minor:1475,scale:2},{amount_minor:0,scale:2}]);
  assert.equal(produce(spent,'B-w:reference',w.ask({quote:2.75}),'over_cap').reason,'This job is quoted at 2.75 credits and 0 HF remain of the 10 HF the owner allowed for "The whole wave". Ask him before spending more.');produce(spent,'B-w:reference',w.ask({quote:0}),'pass');}
 // No cap changes a step's state. Ended, or left naming only steps that are gone, a cap is not listed and the gate is the one it was before.
 assert.deepEqual(states().filter(([id])=>id!=='I-w:clip'),unheld.filter(([id])=>id!=='I-w:clip'));{const plain=states();w.line.allocations=[cap,wide];assert.deepEqual(states(),plain);delete w.line.allocations;assert.deepEqual(states(),plain);}
 const bare=clone(w.gate());for(const none of [[{...cap,ended_at:iso(T0),ended_by:'LEAK-account'}],[{...cap,steps:['gone:clip']}],[]]){w.line.allocations=none;assert.deepEqual(w.gate(),bare);}
 // A cap that cannot be read never opens work: the whole gate comes out unreadable.
 for(const bad of ['x',{},[null],[{...cap,ended_at:undefined}],[{...cap,ended_at:0}],[{...cap,id:''}],[{...cap,words:''}],[{...cap,words:'x'.repeat(301)}],[{...cap,steps:[]}],[{...cap,steps:'some'}],[{...cap,set_at:'friday'}],[{...cap,attempts:0}],[{...cap,attempts:100}],[{...cap,attempts:1.5}],[{...cap,attempts:undefined}],[{...cap,cap:{amount_minor:2000,scale:2,unit:'USD'}}],[{...cap,cap:{amount_minor:20.5,scale:0,unit:'HF'}}],[{...cap,cap:{amount_minor:2000,scale:7,unit:'HF'}}],[{...cap,cap:{amount_minor:-1,scale:2,unit:'HF'}}],[{...cap,cap:2000}],[wide,{...cap,cap:null}]]){
  w.line.allocations=bad;const out=w.gate();assert.equal(readGate(out),null,JSON.stringify(bad));produce(out,'B-w:reference',w.ask(),'stale_gate');}
 w.line.allocations=[{...cap,words:'See https://example.com/budget?token=abcdef0123456789'}];assert.equal(w.gate().allocations[0].words,'(words withheld)');
 // The strict reader: caps are listed only when there is one, each names steps of this gate once, and its three figures agree.
 const open=withReference(hand()),c={id:'cap-1',steps:['I-w:clip'],cap:{amount_minor:2000,scale:2,unit:'HF'},attempts:2,words:'Shot one',set_at:LONG_AGO,spent:{amount_minor:275,scale:2},remaining:{amount_minor:1725,scale:2},attempts_used:1},capped={...edit(open,'I-w:clip',{capped:true}),allocations:[c]},a=more=>ask({tier:'final',send:[{step:'I-w:reference',sha256:H('1')}],...more});
 assert.deepEqual(readGate(clone(capped)),capped);produce(capped,'I-w:clip',a({quote:11}),'pass');produce(capped,'I-w:clip',a({quote:18,fresh:true}),'over_cap');produce({...capped,allocations:[{...c,remaining:{amount_minor:17250,scale:3}}]},'I-w:clip',a({quote:11}),'pass');
 const wrong=(fn,name)=>{const gate=clone(capped);fn(gate);assert.equal(readGate(gate),null,name);produce(gate,'I-w:clip',a(),'stale_gate');};
 wrong(g=>{g.allocations=[];},'an empty list');wrong(g=>{delete g.allocations;},'a capped step with no cap');wrong(g=>{delete g.steps.find(s=>s.id==='I-w:clip').capped;},'a cap whose step is not marked');wrong(g=>{g.steps.find(s=>s.id==='I-w:clip').capped=false;},'capped: false');wrong(g=>{g.steps.find(s=>s.id==='music').capped=true;},'a step marked with no cap on it');wrong(g=>{g.allocations='all';},'a list that is not one');wrong(g=>{g.allocations.push(clone(g.allocations[0]));},'one cap twice');wrong(g=>{g.allocations[0].set_by='x';},'an unknown key');wrong(g=>{g.allocations[0].cap.reserved=true;},'an unknown key on an amount');
 wrong(g=>{g.allocations[0].remaining={amount_minor:1800,scale:2};},'figures that disagree');wrong(g=>{g.allocations[0].spent={amount_minor:2500,scale:2};},'spent past the cap with something left');wrong(g=>{g.allocations[0].remaining={amount_minor:17.25,scale:0};},'a float');wrong(g=>{g.allocations[0].cap.unit='USD';},'another unit');wrong(g=>{g.allocations[0].cap.scale=7;},'a scale past six');
 wrong(g=>{g.allocations[0].attempts=0;},'no attempts');wrong(g=>{g.allocations[0].attempts=2.5;},'half an attempt');wrong(g=>{g.allocations[0].attempts_used=-1;},'attempts below nothing');wrong(g=>{g.allocations[0].steps=['I-w:clip','nowhere:clip'];},'a step this gate does not have');wrong(g=>{g.allocations[0].steps=['I-w:clip','I-w:clip'];},'a step named twice');
 wrong(g=>{g.allocations[0].steps='ALL';},'a scope that is not all');wrong(g=>{g.allocations[0].words='';},'no words');wrong(g=>{g.allocations[0].id='';},'no id');wrong(g=>{delete g.allocations[0].spent;},'no spent figure');wrong(g=>{g.allocations=Array.from({length:101},(_,i)=>({...c,id:'cap-'+i}));},'too many caps');
 console.log('PASS: a spending cap is listed in the gate only while it is active, with what was reported against it; a check refuses a quote that passes what remains and a paid job with no attempt left, under every cap that names the step; an offer and a job that costs nothing are never refused by a cap; a cap changes no state; a cap that cannot be read makes the gate unreadable; the strict reader takes only figures that agree');
}

// 7. Words from the line are printed as one plain line: no control, format or direction character reaches a verdict.
{
 const csi=String.fromCharCode(0x9b),nel=String.fromCharCode(0x85),rlo=String.fromCharCode(0x202e),zw=String.fromCharCode(0x200b),bom=String.fromCharCode(0xfeff),esc=String.fromCharCode(27),half=String.fromCharCode(0xd800),hostile=[csi,nel,rlo,zw,bom,esc,half,String.fromCharCode(0x2028),String.fromCharCode(0x2066),String.fromCharCode(0xad),String.fromCharCode(7),'\n','\t'];
 for(const c of hostile)assert.ok(unprintable('a'+c+'b'),'U+'+c.charCodeAt(0).toString(16));for(const fine of ['Aftermath insert · photographic reference','Sample A bar, 8 o’clock','naïve café','😀 ok'])assert.equal(unprintable(fine),false,fine);
 assert.equal(plainText('one'+csi+'[2J'+rlo+'two'+zw+nel+'three',100),'one [2J two three');assert.equal(plainText('x'.repeat(50),10),'x'.repeat(10));
 const open=hand(),dirty=edit(edit(open,'animatic',{state:'review',approved_sha256:null,approved_at:null,title:'Full'+rlo+' animatic'+csi+'[31m'}),'music',{state:'locked',current:null,approved_sha256:null,approved_at:null,decisions:[],reasons:['Hold'+esc+'[2J'+nel+zw+' placed']});
 for(const out of [produce(dirty,'I-w:reference',ask(),'locked'),produce(dirty,'music',ask(),'locked'),produce({...open,stage:'in'+rlo+'take'},'music',ask(),'wrong_stage'),produce(open,'nope'+csi+':clip',ask(),'locked')])assert.equal(unprintable(out.verdict_line),false,JSON.stringify(out.verdict_line));
 console.log('PASS: control, format and direction characters never reach a verdict line');
}

// A decision has no id in the gate file, and the file keeps its shape. A session names a decision by the version it was made on, the moment it was saved and
// what it was, which the gate does carry, so the same decision has the same name however its time is written, and one that cannot be read has no name.
{
 const at='2026-10-08T12:00:00.250Z',ms=Date.parse(at),v='0b0e7f6e-8a52-4a57-9a70-2f1f5a1d9c11';
 assert.deepEqual(['approved','changes_requested','withdrawn'].map(decision=>decisionRef(v,{decision,at})),[v+'.'+ms+'.a',v+'.'+ms+'.c',v+'.'+ms+'.w']);
 assert.equal(decisionRef(v,{decision:'approved',at:'2026-10-08T08:00:00.25-04:00'}),v+'.'+ms+'.a');assert.match(decisionRef(v,{decision:'approved',at}),/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/);
 for(const [id,said] of [[v,{decision:'approved',at:'yesterday'}],[v,{decision:'approved',at:ms}],[v,{decision:'approved',at:null}],[v,{decision:'held',at}],[v,{decision:'',at}],['',{decision:'approved',at}],[null,{decision:'approved',at}],['x'.repeat(121),{decision:'approved',at}]])assert.equal(decisionRef(id,said),null,JSON.stringify([id,said]).slice(0,80));
 // It is formed from what the gate carries and nothing else, and reading the gate back changes none of it.
 const line=model.seedLine(PROJECT,'Owner');line.revision=3;line.speech_required=false;line.shots=[{id:'one',title:'Opening'}];const node=model.nodes(line).find(n=>n.id==='script');
 line.versions.push({id:v,node_id:'script',number:1,asset_id:'a1',name:'script.txt',hash:sha('script'),size:10,mime:'text/plain',duration_ms:null,input_versions:model.dependencies(line,node),created_at:iso(T0-60000),created_by:'owner'});line.current.script=v;line.candidates={[v]:{via:'owner',tier:null,withdrawn_at:null}};
 line.decisions.push({id:'sample-a:decision-1',version_id:v,hash:sha('script'),decision:'changes_requested',scopes:node.scopes,note:'Tighten the last line',actor:'owner',created_at:'2026-10-08T08:00:00.25-04:00',watched_entire:false,heard_audio:false,input_versions:{}});
 const gate=gateFor({mode:'pilot',rollout:{project_id:PROJECT,stage:'review',updated_at:iso(T0-3600000)},line,steps:model.nodes(line).map(n=>({...n,...model.statusFor(line,n.id,{a1:true})}))},iso(T0)),read=readGate(gate),step=read.steps.find(s=>s.id==='script');
 assert.deepEqual(Object.keys(step.decisions[0]),['decision','scopes','note','at']);assert.ok(!JSON.stringify(gate).includes('decision-1'),'the gate carries no decision id');
 assert.equal(decisionRef(step.current.version_id,step.decisions[0]),v+'.'+ms+'.c');assert.equal(readGate({...gate,steps:gate.steps.map(s=>s.id==='script'?{...s,decisions:[{...s.decisions[0],id:'sample-a:decision-1'}]}:s)}),null,'a decision with any other key is still unreadable');
 console.log('PASS: a decision of the owner has one name formed from the gate file alone (its version, its moment, its kind), the same however the time is written, safe as a file name, and none when it cannot be read; the gate file itself keeps its shape');
}

// A request for changes that a session relayed from the owner's words in its own chat, and one he undid. Every reader of decisions is asked: the rule that
// works out a step's state, the test of an approval, the gate with its strict reader, the bar, the spend, the figures, and what the page and the home page
// take as the newest decision. Three things are held. A line with no relayed decision reads exactly as it always did, whatever else its decisions carry.
// A relayed decision reads as a request for changes and as nothing else. And one he undid is read nowhere: the line reads as if it had never been relayed.
{
 const P=await lib('pending-save.ts'),{spendWithSentBack}=await lib('spend.ts'),{barFor,lineFigures,openingStepFor}=await lib('metrics.ts'),{waitingSince}=await lib('candidates.ts'),{finalDecisionIds}=await lib('final-cut.ts'),FIXED=iso(T0+600000);
 const paid=(id,credits,tier=null)=>({tier,job:{provider:'higgsfield',account_ref:'SYNTHETIC account',job_id:id,model:'SYNTHETIC model',submitted_at:iso(T0-1800000),charge:{amount_minor:credits,scale:2,unit:'HF'},historic:false}});
 const w=world();early(w);const still=w.put('I-w:reference',paid('job-1',275));w.decide(still);w.put('I-w:clip',paid('job-2',1200,'draft'));const other=w.put('B-w:reference'),music=w.put('music');w.decide(music);
 const everything=()=>{
  const snap={...w.snapshot(),server_time:FIXED},gate=gateFor(snap,FIXED),approve=id=>{try{model.checkApproval(w.line,w.line.versions.find(v=>v.id===w.line.current[id]),w.node(id).scopes,w.have,{watched_entire:true,heard_audio:true});return 'allowed';}catch(error){return error.status+' '+error.message;}};
  return {steps:model.nodes(w.line).map(n=>[n.id,model.statusFor(w.line,n.id,w.have),model.sentBack(w.line,n.id),w.line.current[n.id]?approve(n.id):'no version']),gate,read:readGate(gate),rail:railFor(gate.steps,w.line.shots,gate.marks),
   spend:spendWithSentBack(snap),bar:barFor(snap),figures:lineFigures(snap),opening:openingStepFor(snap),newest:P.newestDecision(w.line),standing:P.standingDecisions(w.line),followed:P.followedDecisions(w.line),newestFollowed:P.newestFollowed(w.line),
   last:P.lastDecisionOf(w.line,{carried_revision:41,carried_at:FIXED,seen:{}},[]),waiting:w.line.versions.map(v=>waitingSince(w.line,v)),final:finalDecisionIds(w.line,'no-such-version')};
 };
 const before=everything(),REQUEST='7c1d4b1e-2f0a-4c57-9d3e-5a6b7c8d9e0f',WORDS='Jordan is too big in this one, pull the camera back';let n=0;
 assert.ok(before.read&&before.bar&&before.newest,'the baseline world does not read');assert.deepEqual(before.read,before.gate);
 const relay=(v,more={})=>{w.tick(1000);const d={id:PROJECT+':r:o'+REQUEST+'.'+(++n),version_id:v.id,hash:v.hash,decision:'changes_requested',scopes:[...w.node(v.node_id).scopes],note:WORDS,actor:'session:'+PROJECT,created_at:iso(w.clock),watched_entire:false,heard_audio:false,input_versions:{...v.input_versions},relayed:{by:'session:'+PROJECT,said_at:iso(w.clock-20000),request_id:REQUEST},...more};w.line.decisions.push(d);return d;};
 const undo=d=>Object.assign(d,{undone_at:iso(w.clock+500),undone_by:'LEAK-account'}),drop=d=>{w.line.decisions.splice(w.line.decisions.indexOf(d),1);};
 // NO RELAYED DECISION, READ AS BEFORE. The two stamps of an undo mean nothing on a decision that was not relayed: no reader looks at them.
 for(const d of w.line.decisions)Object.assign(d,{undone_at:iso(T0),undone_by:'LEAK-account'});
 assert.deepEqual(everything(),before,'A stamp on a decision that was not relayed changed how the line reads');for(const d of w.line.decisions){delete d.undone_at;delete d.undone_by;}
 for(const step of before.gate.steps)for(const d of step.decisions)assert.deepEqual(Object.keys(d),['decision','scopes','note','at'],'A decision of his own tap gained a key in the gate');
 assert.ok(!JSON.stringify(before.gate).includes('relayed'),'A gate with no relayed decision names the word');
 for(const d of [{},null,undefined,{decision:'changes_requested'},{decision:'changes_requested',undone_at:iso(T0)},{decision:'approved',undone_at:iso(T0),undone_by:'x'}]){assert.equal(model.setAside(d),false);assert.equal(model.undone(d),false);}
 // AN APPROVED STILL, RELAYED. It reads sent back, its clip locks behind it, and the gate says the decision was relayed and carries his words and nothing of who relayed them.
 const first=relay(still),sent=everything(),step=id=>sent.gate.steps.find(s=>s.id===id),state=id=>sent.steps.find(row=>row[0]===id)[1];
 assert.deepEqual([state('I-w:reference').state,state('I-w:reference').approved_scopes,sent.steps.find(row=>row[0]==='I-w:reference')[2]],['changes_requested',[],true]);
 assert.equal(state('I-w:clip').state,'blocked');assert.ok(state('I-w:clip').reasons.includes('Approve Aftermath insert · photographic reference'),'The clip is not held by the still that was sent back');
 assert.deepEqual(step('I-w:reference').decisions.map(d=>Object.keys(d)),[['decision','scopes','note','at'],['decision','scopes','note','at','relayed']]);
 assert.deepEqual(step('I-w:reference').decisions.at(-1),{decision:'changes_requested',scopes:['realism','likeness','composition'],note:WORDS,at:first.created_at,relayed:true});
 assert.deepEqual([step('I-w:reference').state,step('I-w:reference').approved_sha256,step('I-w:reference').approved_at,step('I-w:reference').awaiting_decision],['changes_requested',null,null,false]);
 assert.deepEqual(sent.read,sent.gate,'The strict reader does not give back a gate that holds a relayed decision');
 const text=JSON.stringify(sent.gate);assert.ok(!text.includes(REQUEST)&&!text.includes('session:')&&!text.includes('said_at')&&!/LEAK/.test(text),'The gate carries who relayed a decision, its request or when he said it');
 assert.equal(decisionRef(still.id,step('I-w:reference').decisions.at(-1)),still.id+'.'+Date.parse(first.created_at)+'.c');
 // The retake is open by the ordinary rule, and the clip is locked by it. Nothing here is a pass the rule would not have given for his own request.
 produce(w.gate(),'I-w:reference',w.ask(),'pass');offer(w.gate(),'I-w:reference',w.ask(),'pass');produce(w.gate(),'I-w:clip',w.ask({tier:'final',send:[{step:'I-w:reference',sha256:still.hash}]}),'locked');
 assert.deepEqual([sent.rail.cells.find(c=>c.id==='I-w:reference').look,sent.rail.cells.find(c=>c.id==='I-w:reference').whose_move],['changes_requested','producer']);
 // What the page follows as his own decision, to say where it has got to, never includes one a session relayed: there is nothing of his to deliver.
 assert.equal(sent.newest,null);assert.equal(sent.newestFollowed,null);assert.equal(sent.last,null);for(const list of [sent.standing,sent.followed])assert.ok(!list.some(d=>d.step_id==='I-w:reference'||d.id===first.id),'A relayed decision is followed as his own');
 // A RELAYED DECISION IS A REQUEST FOR CHANGES AND NOTHING ELSE. Take the word "relayed" off it and every reader of how the line stands says the same, the
 // gate's one key apart. The four readers of what is followed as his own decision are the exception held just above.
 {const kept=first.relayed;delete first.relayed;const plain=clone(everything());first.relayed=kept;const bare=clone(sent);for(const gate of [bare.gate,bare.read])for(const s of gate.steps)for(const d of s.decisions)delete d.relayed;
  for(const side of [bare,plain])for(const key of ['newest','standing','followed','newestFollowed','last'])delete side[key];assert.deepEqual(bare,plain,'A relayed decision reads as something other than a request for changes');assert.equal(everything().newest,null);}
 // UNDONE, IT IS READ NOWHERE. Shot S2a reads as it did before the session relayed it, in every reader, and exactly as it reads with the decision removed.
 undo(first);assert.equal(model.undone(first),true);assert.equal(model.setAside(first),true);
 assert.deepEqual(everything(),before,'An undone decision is still read somewhere');assert.ok(!JSON.stringify(everything().gate).includes(WORDS),'The gate still carries the words of a decision he undid');
 drop(first);assert.deepEqual(everything(),before);
 // A FILE THAT WAITS ON HIM, RELAYED AND UNDONE. Waiting stays waiting: the same state, the same moment it began to wait, still his to decide.
 assert.deepEqual([before.gate.steps.find(s=>s.id==='B-w:reference').state,before.gate.steps.find(s=>s.id==='B-w:reference').awaiting_decision],['review',true]);
 const second=relay(other),held=everything().gate.steps.find(s=>s.id==='B-w:reference');assert.deepEqual([held.state,held.awaiting_decision,held.decisions.length,held.decisions[0].relayed],['changes_requested',false,1,true]);
 undo(second);assert.deepEqual(everything(),before,'A waiting file does not return to waiting when the relayed decision is undone');
 // Two steps in one request. Undoing one leaves the other standing.
 const third=relay(still),fourth=relay(other);undo(fourth);const one=everything();assert.equal(one.steps.find(row=>row[0]==='I-w:reference')[1].state,'changes_requested');assert.deepEqual(one.steps.find(row=>row[0]==='B-w:reference'),before.steps.find(row=>row[0]==='B-w:reference'));
 undo(third);assert.deepEqual(everything(),before);for(const d of [second,third,fourth])drop(d);
 // His own decision after a relayed one stands by the ordinary rule: the latest word on each criterion. Undoing the relayed one beneath it then changes nothing.
 {const fifth=relay(still),again=w.decide(still),now=everything();assert.equal(now.steps.find(row=>row[0]==='I-w:reference')[1].state,'approved');undo(fifth);const after=everything();assert.deepEqual(after.steps,now.steps);drop(fifth);drop(again);assert.deepEqual(everything(),before);}
 // NOTHING RELAYED CAN STAND AS AN APPROVAL OR AS AN APPROVAL TAKEN BACK. The application writes neither. A record that held one would be passed over by every reader.
 {const forged=relay(other,{decision:'approved'});assert.equal(model.setAside(forged),true);assert.deepEqual(everything(),before,'A relayed approval was counted');forged.relayed=true;assert.deepEqual(everything(),before,'A relayed approval in another form was counted');drop(forged);
  const taken=relay(still,{decision:'withdrawn'});assert.deepEqual(everything(),before,'A relayed take-back was counted');drop(taken);}
 // The strict reader takes the key only as true, and only on a request for changes.
 {w.line.decisions.push(first);delete first.undone_at;delete first.undone_by;const good=everything().gate,at=good.steps.findIndex(s=>s.id==='I-w:reference'),wrong=(change,name)=>{const gate=clone(good);change(gate.steps[at].decisions);assert.equal(readGate(gate),null,name);produce(gate,'I-w:reference',w.ask(),'stale_gate');};
  assert.deepEqual(readGate(clone(good)),good);
  wrong(d=>{d[1].relayed=false;},'relayed: false');wrong(d=>{d[1].relayed='true';},'relayed as a word');wrong(d=>{d[1].relayed={by:'session:x'};},'relayed as the record itself');wrong(d=>{d[0].relayed=true;},'a relayed approval');wrong(d=>{d[1].decision='withdrawn';},'a relayed take-back');wrong(d=>{d[1].undone_at=iso(T0);},'an undone decision in the gate');wrong(d=>{d[1].relayed_by='session';},'who relayed it');
  drop(first);assert.deepEqual(everything(),before);}
 console.log('PASS: a line that holds no relayed decision reads exactly as before in every reader (state, approval, gate, strict reader, bar, spend, figures, newest decision); a relayed decision reads as a request for changes, opens the retake and locks the step below by the ordinary rule, and is listed in the gate with relayed: true and nothing of who relayed it; one he undid is read nowhere, so an approval and a waiting file each return exactly; nothing relayed is ever counted as an approval or a take-back');
}

// THE JUDGEMENT OF ONE REOPEN REQUEST (lib/production-line/reopen.ts), on lines built through the application's own rules. A reopen acts on his words, so it
// never overrides anything he did after he said them, never touches a full cut he approved, never lays a second send-back over a step his own note already
// holds, and never sends a file back again on words whose reopen he undid.
const R=await lib('reopen.ts'),SAID='Jordan is too big in this one, pull the camera back';let asks=0;
const reopenAt=(w,steps,more={})=>{const request_id='7c1d4b1e-2f0a-4c57-9d3e-'+String(++asks).padStart(12,'0'),ask={project_id:PROJECT,event_id:R.reopenEventId(PROJECT,request_id),request_id,steps,his_words:SAID,said_at:iso(w.clock),...more};w.tick(1000);const out=R.reopenRequest(w.line,w.have,ask,iso(w.clock),true);w.line.decisions.push(...out.decisions);return {...out,ask};};
const reads=(w,id)=>model.statusFor(w.line,id,w.have).state;
// HIS OWN TAP AFTER HIS WORDS STANDS. said_at is when he said it. A file that arrived after that moment is another file than the one he spoke of, and a
// decision of his own on the file after that moment is his later word. Either is refused for that step, and nothing is added.
{
 const w=world();early(w);const still=w.put('I-w:reference',{tier:null}),other=w.put('B-w:reference',{tier:null});w.tick(60000);const spoke=iso(w.clock);w.tick(30000);
 // He approved the still half a minute after the words a session now quotes.
 const approval=w.decide(still),before=clone(w.line.decisions);w.tick(5000);
 {const out=reopenAt(w,['I-w:reference'],{said_at:spoke});assert.deepEqual(out.outcomes,[{step:'I-w:reference',outcome:'refused',reason:'He decided on v1 himself after he said this, so his own decision stands. Ask him again'}]);assert.deepEqual(out.decisions,[]);assert.deepEqual(w.line.decisions,before);assert.equal(reads(w,'I-w:reference'),'approved');}
 // Words he said after his approval do send it back, and so do words said at the very moment of it.
 {const out=reopenAt(w,['I-w:reference'],{said_at:approval.created_at});assert.deepEqual(out.outcomes.map(x=>x.outcome),['reopened']);assert.equal(reads(w,'I-w:reference'),'changes_requested');w.line.decisions.pop();assert.deepEqual(w.line.decisions,before);}
 // A file that waited on him when he spoke, and that he has since approved and then taken back, is his to decide: his take-back is his later word too.
 {const yes=w.decide(other);w.tick(2000);const back={...yes,id:'LEAK-decision-back',decision:'withdrawn',created_at:iso(w.clock)};w.line.decisions.push(back);assert.equal(reads(w,'B-w:reference'),'review');
  const out=reopenAt(w,['B-w:reference'],{said_at:spoke});assert.deepEqual(out.outcomes,[{step:'B-w:reference',outcome:'refused',reason:'He decided on v1 himself after he said this, so his own decision stands. Ask him again'}]);assert.equal(out.decisions.length,0);}
 // A version placed after he spoke. His words were about the file before it.
 {const next=w.put('B-w:reference',{tier:null});assert.equal(next.number,2);const out=reopenAt(w,['B-w:reference'],{said_at:spoke});
  assert.deepEqual(out.outcomes,[{step:'B-w:reference',outcome:'refused',reason:'v2 arrived after he said this, so his words were about another file. Ask him again'}]);assert.equal(out.decisions.length,0);assert.equal(reads(w,'B-w:reference'),'review');
  // Said after it arrived, the same words send it back, and the decision records the moment he said them.
  const now=reopenAt(w,['B-w:reference']);assert.deepEqual(now.outcomes.map(x=>x.outcome),['reopened']);assert.equal(now.decisions[0].relayed.said_at,now.ask.said_at);assert.equal(now.decisions[0].version_id,next.id);}
 // A time that is ahead of the Site's clock is taken as now, and is still measured against what he did: nothing is later than now.
 {const v=w.put('music');w.decide(v);const out=reopenAt(w,['music'],{said_at:iso(w.clock+3600000)});assert.deepEqual(out.outcomes.map(x=>x.outcome),['reopened']);assert.ok(Date.parse(out.decisions[0].relayed.said_at)<=w.clock);}
 console.log('PASS: a reopen never lands on a file that arrived after he spoke, or over a decision of his own made after he spoke, an approval and a take-back alike; words said after it send the file back and record when he said them');
}

// HIS UNDO HOLDS. After he undid a reopen, the same words never send that file back a second time, and neither do other words he said before he undid it.
// Words he says after his undo are a new instruction and send it back.
{
 const w=world();early(w);const still=w.put('I-w:reference',{tier:null});w.decide(still);w.tick(60000);
 const first=reopenAt(w,['I-w:reference']);assert.deepEqual(first.outcomes.map(x=>x.outcome),['reopened']);assert.equal(reads(w,'I-w:reference'),'changes_requested');
 w.tick(20000);const earlier=iso(w.clock);w.tick(20000);R.undoReopen(w.line,first.decisions[0].id,'LEAK-account',iso(w.clock));assert.equal(reads(w,'I-w:reference'),'approved');const before=clone(w.line.decisions);w.tick(20000);
 // The session runs the same command again: a new request, the same words, said "now".
 for(let i=0;i<3;i++){const out=reopenAt(w,['I-w:reference']);assert.deepEqual(out.outcomes,[{step:'I-w:reference',outcome:'refused',reason:'He undid a reopen of v1 on these words. Ask him again before it is sent back a second time'}],'His undo did not hold against the same words');assert.deepEqual(out.decisions,[]);assert.deepEqual(w.line.decisions,before);assert.equal(reads(w,'I-w:reference'),'approved');}
 // Other words, quoted from before he tapped Undo: his undo is the later word.
 {const out=reopenAt(w,['I-w:reference'],{his_words:'Make him smaller in the frame',said_at:earlier});assert.deepEqual(out.outcomes,[{step:'I-w:reference',outcome:'refused',reason:'He undid a reopen of v1 after he said this, so his undo stands. Ask him again'}]);assert.deepEqual(w.line.decisions,before);}
 // Other words, said after it: sent back again, and that one can be undone like the first.
 {const out=reopenAt(w,['I-w:reference'],{his_words:'Make him smaller in the frame'});assert.deepEqual(out.outcomes.map(x=>x.outcome),['reopened']);assert.equal(reads(w,'I-w:reference'),'changes_requested');
  R.undoReopen(w.line,out.decisions[0].id,'LEAK-account',iso(w.clock+500));assert.equal(reads(w,'I-w:reference'),'approved');}
 // A new version at the step is a new matter: a reopen undone on the file before it says nothing about this one.
 {w.tick(1000);const sent=w.decide(still,'changes_requested',undefined,'Still too big');assert.ok(sent);const next=w.put('I-w:reference',{tier:null});w.decide(next);w.tick(5000);const out=reopenAt(w,['I-w:reference']);assert.deepEqual(out.outcomes.map(x=>[x.outcome,x.reason]),[['reopened','v2 is sent back in his words']]);}
 console.log('PASS: after his Undo the same quoted words are refused at that file however often they are sent, words from before the undo are refused too, and words he says after it send the file back');
}

// IT NEVER TOUCHES THE FULL CUT. A full cut he approved rests on every step beneath it: sending any of them back would take the full cut out of approved
// and its private release out of reach with no tap of his. While the full cut reads approved every step is refused, and he sends it back himself on the page.
{
 const F=await lib('final-cut.ts'),w=world();early(w);
 for(const shot of ['I-w','B-w'])w.decide(w.put(shot+':reference',{tier:null}));for(const shot of ['I-w','B-w'])w.decide(w.put(shot+':clip',{tier:'final'}));w.decide(w.put('music'));w.decide(w.put('endcard'));
 const fin=w.put('final');fin.duration_ms=3000;const now=id=>w.line.versions.find(v=>v.id===w.line.current[id]),item=(node_id,role,start_ms)=>({node_id,version_id:now(node_id).id,hash:now(node_id).hash,role,start_ms,trim_in_ms:0,duration_ms:1000,transition_ms:0,gain_milli_db:0,placeholder:false});
 w.line.final_cuts={manifests:[{id:'man',hash:'mh',delivery_hash:'dh',project_id:PROJECT,mode:'pilot',plan_version:w.line.plan_version,spec:{duration_ms:3000,container:'video/mp4'},items:[item('I-w:clip','clip',0),item('B-w:clip','clip',1000),item('endcard','endcard',2000),item('music','music',0)]}],current_manifest:'man',candidates:[{id:'cand',version_id:fin.id,export_hash:fin.hash,manifest_id:'man',manifest_hash:'mh',delivery_hash:'dh'}],releases:[],revocations:[]};
 const yes=w.decide(fin);yes.final_binding=F.finalBinding(w.line,fin.id);assert.equal(reads(w,'final'),'approved');
 const release={id:'rel-1',candidate_id:'cand',export_version_id:fin.id,export_hash:fin.hash,manifest_hash:'mh',delivery_hash:'dh',decision_ids:F.finalDecisionIds(w.line,fin.id),created_at:iso(w.clock),created_by:'LEAK-account',purpose:'private_internal_review'};w.line.final_cuts.releases.push(release);
 const usable=()=>F.releaseReasons(w.line,release,model.statusFor(w.line,'final',w.have));assert.deepEqual(usable(),[]);
 w.tick(60000);const before=clone(w.line),states=clone(model.nodes(w.line).map(n=>[n.id,model.statusFor(w.line,n.id,w.have)])),beneath=['I-w:reference','I-w:clip','B-w:reference','music','endcard','script','animatic','voice'];
 const out=reopenAt(w,[...beneath,'final']);
 assert.deepEqual(out.outcomes,[...beneath.map(step=>({step,outcome:'refused',reason:'The full cut is approved and rests on this step. He sends it back himself, on the page'})),{step:'final',outcome:'refused',reason:'The full cut is never sent back this way. He requests changes on it himself, on the page'}]);
 assert.deepEqual(out.decisions,[]);assert.deepEqual(w.line,before,'A reopen beneath an approved full cut changed the record');assert.deepEqual(model.nodes(w.line).map(n=>[n.id,model.statusFor(w.line,n.id,w.have)]),states);assert.equal(reads(w,'final'),'approved');assert.deepEqual(usable(),[]);
 // What the refusal keeps from happening, shown on a copy: with that one decision added the full cut stops reading approved and its release cannot be used.
 {const copy=clone(w.line),v=now('I-w:reference');copy.decisions.push({id:'x',version_id:v.id,hash:v.hash,decision:'changes_requested',scopes:w.node('I-w:reference').scopes,note:SAID,actor:'session:'+PROJECT,created_at:iso(w.clock),watched_entire:false,heard_audio:false,input_versions:{...v.input_versions},relayed:{by:'session:'+PROJECT,said_at:iso(w.clock),request_id:'r'}});
  const final=model.statusFor(copy,'final',w.have);assert.equal(final.state,'blocked');assert.ok(F.releaseReasons(copy,release,final).length>0);}
 // Once he has sent the full cut back himself, the steps beneath it are sent back on his word as anywhere else.
 w.tick(1000);w.line.decisions.push({...yes,id:'LEAK-decision-final-back',decision:'changes_requested',note:'The end is too abrupt',created_at:iso(w.clock)});assert.equal(reads(w,'final'),'changes_requested');w.tick(1000);
 {const again=reopenAt(w,['I-w:reference','final']);assert.deepEqual(again.outcomes.map(x=>[x.step,x.outcome]),[['I-w:reference','reopened'],['final','refused']]);assert.equal(reads(w,'I-w:reference'),'changes_requested');}
 console.log('PASS: while the full cut reads approved a reopen is refused at every step beneath it and at the full cut itself, the record, every state and the private release stay as they were, and after he has sent the full cut back himself the steps beneath it are reopened as anywhere else');
}

// A STEP HIS OWN MUST-FIX NOTE ALREADY HOLDS. A file he approved and then put a must-fix note on is sent back already: a session's retake is taken there, and
// resolving his note makes it approved again. A reopen adds nothing to it. A file that still waits on him under an open must-fix note is another matter: a
// session's file is refused there as waiting on him, so the reopen is what opens the step.
{
 const {candidateRefusals}=await lib('candidates.ts'),w=world();early(w);const still=w.put('I-w:reference',{tier:null});w.decide(still);const pin=w.note(still);w.tick(60000);
 const statuses=()=>Object.fromEntries(model.nodes(w.line).map(n=>[n.id,model.statusFor(w.line,n.id,w.have)])),retake=id=>candidateRefusals(w.line,id,{via:'relay',produced_by:'synthetic-session',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null},statuses(),{sha256:sha('a retake'),review_since:iso(T0-7200000)});
 assert.deepEqual([reads(w,'I-w:reference'),model.statusFor(w.line,'I-w:reference',w.have).reasons,retake('I-w:reference')],['blocked',['1 unresolved blocking note'],[]]);
 const before=clone(w.line.decisions),out=reopenAt(w,['I-w:reference']);
 assert.deepEqual(out.outcomes,[{step:'I-w:reference',outcome:'already_open',reason:'His must-fix note already holds v1 back, so the step takes a retake as its own check says'}]);assert.deepEqual(out.decisions,[]);assert.deepEqual(w.line.decisions,before);
 // Resolving his own note restores his approval, with nothing of a session's laid over it.
 w.resolve(pin);assert.equal(reads(w,'I-w:reference'),'approved');
 // A file that waits on him under an open must-fix note from the version before: a retake is refused there until it is sent back, so it is reopened.
 const first=w.put('B-w:reference',{tier:null});w.note(first);const second=w.put('B-w:reference',{tier:null});w.tick(5000);
 assert.equal(reads(w,'B-w:reference'),'blocked');assert.deepEqual(retake('B-w:reference'),['This step already holds a version waiting for the owner\'s decision. Withdraw it before offering another']);
 const waiting=reopenAt(w,['B-w:reference']);assert.deepEqual(waiting.outcomes,[{step:'B-w:reference',outcome:'reopened',reason:'v2 is sent back in his words'}]);assert.equal(waiting.decisions[0].version_id,second.id);assert.deepEqual(retake('B-w:reference'),[]);
 console.log('PASS: a file he approved and then held with a must-fix note is answered as already open and gains no decision, so resolving his note restores his approval; a file that waits on him under such a note is sent back, which is what lets a retake in');
}

// 8. Plain words: no refusal uses the "X, not Y" construction, and every verdict line names the step, the revision, the time and the outcome.
for(const text of reasons)assert.doesNotMatch(text,/, not |, rather than /i,text);
for(const line of lines)assert.match(line,/^(check|offer) .* · gate revision (\d+|unknown) · verified (\d{4}-\d{2}-\d{2}T[\d:.]+Z|never) · (pass|refused \((locked|stale_gate|wrong_stage|held|over_cap|undecided_candidate|input_mismatch|settling|needs_fresh|pass_used)\)) · .+$/);
assert.ok(reasons.size>25);
console.log('PASS: '+reasons.size+' distinct verdict reasons read as plain sentences and every verdict line carries the step, the gate revision, the time verified and the outcome');
