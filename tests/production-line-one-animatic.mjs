// One Animatic. The scene and voice steps fold into the Animatic stage.
// A commercial on this layout has no Scene and no Voice step: its Animatic asks for the blocking and camera paths and, with speech, the voice, its
// pronunciation and its performance, on the script alone, and stands where Voice stood for the clips and the draft cut. Scene and Voice versions made before
// the move stay as history, a commercial on Frames never takes the layout, and one that has not moved reads exactly as before. Pure and local: no server.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const model=await importTs('lib/production-line/model.ts'),G=await importTs('lib/production-line/gate.ts'),K=await importTs('lib/production-line/keep-approvals.ts');
const F=await importTs('lib/production-line/frames.ts'),FC=await importTs('lib/production-line/final-cut.ts'),V=await importTs('lib/production-line/voice-batch.ts');
const T0=Date.parse('2026-10-26T18:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),PROJECT='715b3745-ffdf-4635-a5cd-a906dcda20dd';
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard','frame'].includes(role)?'image/png':'video/mp4';
const uuidOf=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const MOVED={moved_at:iso(T0),moved_by:'release:layout',his_words:'Can you remove the scene and voice steps of the PL and combine everything onto just the animatic stage?',said_at:'2026-10-26T17:17:49Z'};
const done=[];

// A commercial built through the application's own rules, two shots, with or without speech, moved to one Animatic or not.
function world({one=true,speech=true}={}){
 const line=model.seedLine(PROJECT,'Synthetic owner');line.revision=40;line.plan_version=2;line.candidates={};line.speech_required=speech;const have={};let n=0,clock=T0-7200000;
 line.shots=[{id:'S1-wide',title:'Catch, wide'},{id:'S1-tall',title:'Catch, tall'}];if(one)line.one_animatic={...MOVED};
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>uuidOf(++n);
 const put=id=>{const role=node(id).role,v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash:sha('bytes '+(++n)),size:100,mime:media(role),duration_ms:media(role).startsWith('image')||role==='script'?null:5000,input_versions:model.dependencies(line,node(id)),uploaded_by:'synthetic',created_at:iso(clock+=1000)};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]={via:'owner',tier:null,withdrawn_at:null};return v;};
 const decide=(v,decision='approved',scopes=node(v.node_id).scopes)=>{const timed=/^(video|audio)\//.test(v.mime);if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:timed,heard_audio:timed});
  const d={id:uuid(),version_id:v.id,hash:v.hash,decision,scopes,note:decision==='approved'?'':'SYNTHETIC change',actor:'synthetic',created_at:iso(clock+=1000),watched_entire:timed,heard_audio:timed,input_versions:{...v.input_versions}};line.decisions.push(d);return d;};
 const state=id=>model.statusFor(line,id,have),steps=()=>model.nodes(line).map(x=>({...x,...model.statusFor(line,x.id,have)}));
 const snapshot=()=>({mode:'pilot',rollout:{project_id:PROJECT,stage:'review',ceiling:'review',default_stage:'review',validation:false,revision:3,updated_at:iso(T0-7200000),storage:'ready'},line,steps:steps(),server_time:iso(clock+5000)});
 const file=()=>({...G.gateFor(snapshot(),iso(clock+5000)),checked_at:iso(clock+345000),read_at:iso(clock+305000),answers:[]});
 return {line,have,node,put,decide,state,file,uuid};
}
const ids=line=>model.nodes(line).map(n=>n.id);

// 1. A commercial that has not moved reads exactly as before: Scene and Voice, the Animatic on both, each clip and the draft cut on the Voice.
{const w=world({one:false});w.line.rules={draft_cut:{set_at:iso(T0),set_by:'synthetic'}};
 assert.equal(model.oneAnimatic(w.line),false);assert.deepEqual(model.retiredSteps(w.line),[]);
 assert.deepEqual(ids(w.line).slice(0,4),['script','scene','voice','animatic']);assert.deepEqual(w.node('animatic').depends_on,['script','scene','voice']);
 assert.deepEqual(w.node('S1-wide:clip').depends_on,['S1-wide:reference','voice']);assert.ok(w.node('draft_cut').depends_on.includes('voice'));
 assert.ok(G.readGateFile(w.file()),'the gate of a commercial that has not moved reads');
 done.push('a commercial that has not moved keeps its Scene and Voice steps');}

// 2. One Animatic with speech: no Scene and no Voice; the Animatic asks for everything they asked, on the script alone, and stands where Voice stood.
{const w=world();w.line.rules={draft_cut:{set_at:iso(T0),set_by:'synthetic'}};
 assert.equal(model.oneAnimatic(w.line),true);assert.deepEqual(model.retiredSteps(w.line),['scene','voice']);
 assert.deepEqual(ids(w.line).slice(0,2),['script','animatic']);assert.ok(!ids(w.line).includes('scene')&&!ids(w.line).includes('voice'));
 const a=w.node('animatic');assert.deepEqual(a.depends_on,['script']);assert.deepEqual(a.scopes,['story','timing','blocking','camera_paths','voice','pronunciation','performance']);
 assert.match(a.instruction,/exact voice, its pronunciations and its delivery/);
 assert.deepEqual(w.node('S1-wide:reference').depends_on,['animatic']);assert.deepEqual(w.node('S1-wide:clip').depends_on,['S1-wide:reference','animatic']);
 assert.deepEqual(w.node('draft_cut').depends_on,['S1-wide:clip','S1-tall:clip','animatic','music','endcard']);assert.deepEqual(w.node('final').depends_on.slice(0,1),['animatic']);
 assert.throws(()=>model.nodeFor(w.line,'voice'),/Unknown production step/);assert.throws(()=>model.nodeFor(w.line,'scene'),/Unknown production step/);
 // The two ticks: the whole film watched and its sound heard, as an animatic with speech always asked.
 w.decide(w.put('script'));const anim=w.put('animatic');assert.equal(model.reviewNeedsSound('animatic',anim.mime,true),true);
 assert.throws(()=>model.checkApproval(w.line,anim,a.scopes,w.have,{watched_entire:true,heard_audio:false}),/heard and checked the sound/);
 // Approving only the picture criteria leaves the voice criteria open, so the stills stay locked until the voice is approved too.
 w.decide(anim,'approved',['story','timing','blocking','camera_paths']);assert.notEqual(w.state('animatic').state,'approved');assert.equal(w.state('S1-wide:reference').state,'locked');
 w.decide(anim,'changes_requested',['voice','pronunciation','performance']);
 // A voice-only fix is the next animatic, the same picture with new sound; approving it whole opens the stills.
 const fixed=w.put('animatic');w.decide(fixed);assert.equal(w.state('animatic').state,'approved');assert.notEqual(w.state('S1-wide:reference').state,'locked');
 assert.ok(G.readGateFile(w.file()),'the gate of a commercial on one Animatic reads');
 // The producer tool refuses a gate that mixes the two layouts.
 {const bad=w.file();bad.steps=bad.steps.map(s=>s.role==='clip'?{...s,depends_on:[s.shot_id+':reference','voice']}:s);assert.equal(G.readGate(bad),null);}
 {const bad=w.file();bad.steps=[...bad.steps,{...bad.steps.find(s=>s.id==='script'),id:'voice',role:'voice'}];assert.equal(G.readGate(bad),null);}
 {const bad=w.file();bad.steps=bad.steps.map(s=>s.id==='animatic'?{...s,depends_on:['script','scene']}:s);assert.equal(G.readGate(bad),null);}
 {const bad=w.file();bad.steps=bad.steps.map(s=>s.id==='S1-tall:clip'?{...s,depends_on:['S1-tall:reference']}:s);assert.equal(G.readGate(bad),null,'every clip stands on the animatic alike');}
 done.push('on one Animatic the Animatic asks for the blocking, camera paths, voice, pronunciation and performance on the script alone, both ticks stand, a voice-only send-back is the next animatic, and the clips and the draft cut stand on it');}

// 3. One Animatic without speech: the picture criteria alone, and the clips on their stills alone.
{const w=world({speech:false});const a=w.node('animatic');
 assert.deepEqual(a.scopes,['story','timing','blocking','camera_paths']);assert.deepEqual(w.node('S1-wide:clip').depends_on,['S1-wide:reference']);
 assert.ok(G.readGateFile(w.file()),'the gate of a commercial on one Animatic without speech reads');
 done.push('without speech the Animatic asks for the picture alone');}

// 4. The move keeps the history: a commercial with Scene v7 and Voice v2 waiting and its first animatic sent back moves; Scene and Voice leave the plan with
// every version kept, the animatic keeps his send-back, and the next animatic, made against the script alone, waits on him.
{const w=world({one:false});w.decide(w.put('script'));const scene=w.put('scene'),voice=w.put('voice');w.decide(w.put('scene'));const anim=w.put('animatic');w.decide(anim,'changes_requested',['story']);
 w.line.one_animatic={...MOVED};
 assert.ok(w.line.versions.some(v=>v.id===scene.id)&&w.line.versions.some(v=>v.id===voice.id),'Scene and Voice versions stay in the record');
 assert.equal(w.state('animatic').state,'changes_requested','his send-back stands');
 assert.equal(model.inputsHold(w.line,anim.input_versions,w.node('animatic')),true,'the recorded Scene and Voice no longer count as inputs');
 const next=w.put('animatic');assert.equal(next.input_versions.script,w.line.current.script);assert.ok(!('scene' in next.input_versions)&&!('voice' in next.input_versions),'made against neither Scene nor Voice');assert.equal(w.state('animatic').state,'review');
 // A mark left on the Voice from before stands for nothing at the final.
 w.line.skips=[{node_id:'voice',reason:'SYNTHETIC',actor:'synthetic',created_at:iso(T0),withdrawn_at:null}];assert.deepEqual(FC.finalSkips(w.line),[]);
 done.push('the move keeps every Scene and Voice version as history, his send-back stands, and the next animatic stands on the script alone');}

// 5. Frames and one Animatic never meet: Frames wins where both are set, and a commercial on one Animatic is not moved to Frames.
{const w=world();w.line.frames={moved_at:iso(T0),moved_by:'synthetic'};assert.equal(model.oneAnimatic(w.line),false);assert.deepEqual(model.retiredSteps(w.line),['scene','animatic']);
 const o=world();o.line.shots=[{id:'S1',title:'One'}];assert.throws(()=>F.moveToFrames(o.line,o.have,()=>true,'synthetic',iso(T0),PROJECT+':move',()=>uuidOf(999)),/stays off Frames/);
 done.push('a commercial on one Animatic stays off Frames');}

// 6. Keep approvals: a new animatic re-opens an approved clip, and one tap keeps it, as a new voice did.
{const w=world();w.decide(w.put('script'));w.decide(w.put('animatic'));w.decide(w.put('S1-wide:reference'));w.decide(w.put('S1-wide:clip'));
 assert.equal(w.state('S1-wide:clip').state,'approved');w.decide(w.put('animatic'));
 const keep=K.keepableApprovals(w.line,w.have),clip=keep.find(k=>k.step==='S1-wide:clip');
 assert.ok(clip,'the clip can be kept');assert.deepEqual(clip.changed,['animatic']);assert.ok(keep.some(k=>k.step==='S1-wide:reference'),'and the still above it');
 // His one tap, the clip named first: the still is kept before it, and both read approved.
 const kept=K.keepApprovals(w.line,w.have,[...keep].reverse().map(k=>({step:k.step,version_id:k.version_id})),'synthetic',iso(T0+60000),PROJECT+':keep-1',w.uuid);
 for(const k of kept)w.have[k.version.asset_id]=true;assert.deepEqual(kept.map(k=>k.step),['S1-wide:reference','S1-wide:clip'],'kept in the order of the plan');
 assert.equal(w.state('S1-wide:reference').state,'approved');assert.equal(w.state('S1-wide:clip').state,'approved');
 done.push('a still and the clip beneath it, re-opened by a new animatic, come back with one tap');}

// 7. A Voice batch has no step to go to.
{const w=world();assert.match(V.voiceOfferProblem(w.line,'b1',sha('plan'),sha('out')),/reviews its voice inside its Animatic/);
 done.push('a Voice batch is refused in plain words');}

console.log('PASS: one Animatic. '+done.join('; '));
