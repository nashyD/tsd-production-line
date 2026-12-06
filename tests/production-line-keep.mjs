// Keep approvals. After he approves a new voice, one tap of his keeps the approval of every clip whose file is the very file he approved,
// with nothing beneath it changed but the voice: a clip still standing on the old voice gets the same bytes placed again with his approval on them, and a clip
// a session already offered again as the identical file gets his approval on that offer. Anything else stays open for his own look. Each kept approval
// names what it was kept from and carries his earlier ticks. Pure and local: no server, no files.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const model=await importTs('lib/production-line/model.ts'),G=await importTs('lib/production-line/gate.ts'),K=await importTs('lib/production-line/keep-approvals.ts');
const T0=Date.parse('2026-10-16T12:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),PROJECT='engine-works-synthetic';
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard','frame'].includes(role)?'image/png':'video/mp4';
const uuidOf=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const job=n=>({provider:'higgsfield',account_ref:'mcp',job_id:'job-'+n,model:'seedance_2_5',submitted_at:iso(T0-9000000),charge:{amount_minor:15,scale:0,unit:'HF'},historic:false});

// A commercial on Frames with the voice and five shots. Every still and every clip's 480p draft is approved against voice v1.
//  S1: the approved draft is still current.            S2: the same, and a session offers the identical draft again once v2 is approved.
//  S3: a later draft with new bytes he sent back.      S4: its still was replaced and approved again, so the clip's still changed too.
//  S5: an approved 1080p final above its approved draft.
function world(){
 const line=model.seedLine(PROJECT,'Synthetic owner');line.revision=200;line.plan_version=3;line.candidates={};line.frames={moved_at:iso(T0-9900000),moved_by:'synthetic'};
 line.shots=['S1','S2','S3','S4','S5'].map(id=>({id,title:'Shot '+id}));
 const have={},node=id=>model.nodes(line).find(x=>x.id===id);let n=0,clock=T0-7200000;
 const uuid=()=>uuidOf(++n);
 const put=(id,{hash,tier=null,relay=true,withdrawn=null}={})=>{const role=node(id).role,mime=media(role),timed=/^(video|audio)\//.test(mime);
  const v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash:hash||sha('bytes '+(++n)),size:100,mime,duration_ms:timed?5000:null,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=1000),created_by:relay?'synthetic-session':'synthetic'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;
  line.candidates[v.id]=relay?{via:'relay',produced_by:'synthetic-session',tier,inputs:[],job:role==='clip'?job(n):null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],bought_before_approval:false,withdrawn_at:withdrawn}:{via:'owner',tier,withdrawn_at:null};return v;};
 const decide=(v,decision='approved',scopes=node(v.node_id).scopes)=>{const timed=/^(video|audio)\//.test(v.mime);if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:timed,heard_audio:timed});
  const d={id:uuid(),version_id:v.id,hash:v.hash,decision,scopes,note:decision==='approved'?'':'SYNTHETIC change',actor:'synthetic',created_at:iso(clock+=1000),watched_entire:timed,heard_audio:timed,input_versions:{...v.input_versions}};line.decisions.push(d);return d;};
 decide(put('script'));const voice1=put('voice');decide(voice1);
 const clips={},stills={};
 for(const s of line.shots){decide(put(s.id+':frame',{relay:false}));stills[s.id]=put(s.id+':reference');decide(stills[s.id]);clips[s.id]=put(s.id+':clip',{tier:'draft'});decide(clips[s.id]);}
 const s3b=put('S3:clip',{tier:'draft'});decide(s3b,'changes_requested');
 const s4still=put('S4:reference');decide(s4still);
 const s5final=put('S5:clip',{tier:'final'});decide(s5final);
 const state=id=>model.statusFor(line,id,have);
 const snapshot=()=>({mode:'pilot',rollout:{project_id:PROJECT,stage:'review',ceiling:'review',default_stage:'disabled',validation:false,revision:3,updated_at:iso(T0-7200000),storage:'ready'},line,steps:model.nodes(line).map(x=>({...x,...model.statusFor(line,x.id,have)})),server_time:iso(clock+5000)});
 const file=()=>({...G.gateFor(snapshot(),iso(clock+5000)),checked_at:iso(clock+345000),read_at:iso(clock+305000),answers:[]});
 // A placed version's asset row points at the bytes already stored, so the next read finds them, as the Frames move's placements are found.
 const keep=(picks,event='keep-1')=>{const kept=K.keepApprovals(line,have,picks,'synthetic-owner',iso(clock+=1000),PROJECT+':'+event,uuid);for(const k of kept)if(k.placed)have[k.version.asset_id]=true;return kept;};
 return {line,have,node,put,decide,state,file,keep,clips,stills,s3b,s4still,s5final,voice1,get clock(){return clock;}};
}
const steps=list=>list.map(k=>k.step);
const picks=list=>list.map(k=>({step:k.step,version_id:k.version_id}));

// 1. Before a new voice, nothing is offered: every approved clip stands as it is.
{
 const w=world();
 assert.equal(w.state('S1:clip').state,'approved');assert.equal(w.state('S5:clip').state,'approved');assert.equal(w.state('S4:clip').state,'blocked');
 assert.deepEqual(K.keepableApprovals(w.line,w.have),[],'nothing to keep while the voice is unchanged');
 console.log('PASS: with the voice unchanged, the card offers nothing');
}

// 2. A new voice offered and not yet approved: the clips read changed, and nothing is offered until he approves the voice.
{
 const w=world();w.put('voice');
 assert.equal(w.state('S1:clip').state,'blocked');assert.match(w.state('S1:clip').reasons.join(' '),/Upstream inputs changed/);
 assert.deepEqual(K.keepableApprovals(w.line,w.have),[],'nothing is kept across a voice he has not approved');
 console.log('PASS: across a new voice still waiting on him, nothing is offered');
}

// 3. He approves the new voice: S1 (current, stale) and S5 (an approved final) are offered with a new version each; S3, sent back, and S4, whose still
// changed, are not. S2 joins once a session offers its identical draft again. Working the list out changes nothing in the record.
{
 const w=world();const voice2=w.put('voice');w.decide(voice2);
 const before=JSON.stringify(w.line),list=K.keepableApprovals(w.line,w.have);
 assert.equal(JSON.stringify(w.line),before,'working out the card writes nothing');
 assert.deepEqual(steps(list),['S1:clip','S2:clip','S5:clip'],'S2 is still current and stale too, so it is offered like S1');
 const s1=list.find(k=>k.step==='S1:clip'),s5=list.find(k=>k.step==='S5:clip');
 assert.deepEqual([s1.placed,s1.tier,s1.version_id,s1.from_version_id,s1.changed],[true,'draft',w.clips.S1.id,w.clips.S1.id,['voice']]);
 assert.deepEqual([s5.placed,s5.tier,s5.version_id],[true,'final',w.s5final.id]);
 assert.deepEqual(s5.draft,{from_version_id:w.clips.S5.id,from_number:1,decision_ids:s5.draft.decision_ids},'S5\'s approved 480p draft beneath the final went stale by the voice alone, so it is kept too');assert.ok(s5.draft.decision_ids.length>0);
 assert.equal(s1.draft,undefined,'a kept draft needs no draft beneath it');
 assert.ok(list.every(k=>w.node(k.step).role==='clip'),'only clips are kept: the draft cut and the full cut hold the voice in their own files');
 console.log('PASS: after he approves the new voice, the card lists exactly the clips whose approved file is current and whose only change is the voice');
}

// 4. The session already offered S2's identical draft again: it waits on him, and the card offers it as the same file he approved, with no new version.
// A different file offered again, a withdrawn offer, and an offer he has already spoken on are left to him.
{
 const w=world();const voice2=w.put('voice');w.decide(voice2);
 const again=w.put('S2:clip',{hash:w.clips.S2.hash,tier:'draft'});assert.equal(w.state('S2:clip').state,'review');
 let list=K.keepableApprovals(w.line,w.have);const s2=list.find(k=>k.step==='S2:clip');
 assert.deepEqual([s2.placed,s2.version_id,s2.number,s2.from_version_id,s2.from_number,s2.changed],[false,again.id,2,w.clips.S2.id,1,['voice']]);
 // The same bytes offered as a 1080p final are a different step of the clip's life: not kept.
 const w2=world();w2.decide(w2.put('voice'));w2.put('S2:clip',{hash:w2.clips.S2.hash,tier:'final'});assert.ok(!steps(K.keepableApprovals(w2.line,w2.have)).includes('S2:clip'),'a tier that differs is left to him');
 // New bytes are his to watch.
 const w3=world();w3.decide(w3.put('voice'));w3.put('S2:clip',{tier:'draft'});assert.ok(!steps(K.keepableApprovals(w3.line,w3.have)).includes('S2:clip'),'a new file is left to him');
 // A withdrawn offer.
 const w4=world();w4.decide(w4.put('voice'));w4.put('S2:clip',{hash:w4.clips.S2.hash,tier:'draft',withdrawn:iso(T0)});assert.ok(!steps(K.keepableApprovals(w4.line,w4.have)).includes('S2:clip'),'a withdrawn offer is not kept');
 // An offer he already sent back.
 const w5=world();w5.decide(w5.put('voice'));const back=w5.put('S2:clip',{hash:w5.clips.S2.hash,tier:'draft'});w5.decide(back,'changes_requested');assert.ok(!steps(K.keepableApprovals(w5.line,w5.have)).includes('S2:clip'),'an offer he spoke on is his');
 console.log('PASS: an identical offer waiting on him is kept on the offer itself; a new file, another tier, a withdrawn offer and one he spoke on are not');
}

// 5. His one tap. S1 gets a new version of the same bytes against voice v2 with his approval; S2's waiting offer gets his approval; S5's final the same as S1.
// Each kept decision names the version and decisions it came from, covers every criterion and carries his ticks. The clips read approved, and the gate
// gives S1 its approved draft again, so a 1080p final may be checked against it.
{
 const w=world();const voice2=w.put('voice');w.decide(voice2);w.put('S2:clip',{hash:w.clips.S2.hash,tier:'draft'});
 const list=K.keepableApprovals(w.line,w.have),count=w.line.versions.length,kept=w.keep(picks(list));
 assert.deepEqual(kept.map(k=>[k.step,k.placed]),[['S1:clip',true],['S2:clip',false],['S5:clip',true]]);
 assert.equal(w.line.versions.length,count+3,'S1 placed again, S5\'s draft and final placed again, none for the offer that already waits');
 for(const k of kept){
  assert.equal(w.state(k.step).state,'approved',k.step+' reads approved');
  const d=k.decision;assert.deepEqual([d.decision,d.scopes,d.watched_entire,d.heard_audio,d.actor],['approved',w.node(k.step).scopes,true,true,'synthetic-owner']);
  assert.equal(d.kept.version_id,k.from_version_id);assert.ok(d.kept.decision_ids.length>0&&d.kept.decision_ids.every(id=>w.line.decisions.some(x=>x.id===id&&x.version_id===k.from_version_id&&x.decision==='approved')));
  assert.equal(d.input_versions.voice,voice2.id,'his kept approval stands on the new voice');
 }
 const s1=kept[0].version,record=w.line.candidates[s1.id];
 assert.deepEqual([s1.hash,s1.number,s1.input_versions.voice,w.line.current['S1:clip']],[w.clips.S1.hash,2,voice2.id,s1.id]);
 assert.deepEqual(record,{via:'owner',tier:'draft',withdrawn_at:null,placed_from:{version_id:w.clips.S1.id,sha256:w.clips.S1.hash}},'placed again by his tap, from the version he approved');
 assert.equal(w.line.candidates[kept[2].version.id].tier,'final');
 // S5: its draft's same bytes placed again first, approved and kept from his approval of the draft, then the final over it.
 const d5=kept[2].draft;assert.ok(d5);assert.deepEqual([d5.version.hash,w.line.candidates[d5.version.id].tier,d5.decision.kept.version_id,d5.version.number+1],[w.clips.S5.hash,'draft',w.clips.S5.id,kept[2].version.number]);
 assert.equal(d5.decision.input_versions.voice,voice2.id);
 const gate=w.file(),step=id=>gate.steps.find(s=>s.id===id);
 assert.equal(step('S1:clip').approved_draft_sha256,w.clips.S1.hash,'the gate reads S1\'s draft approved again');
 assert.equal(step('S2:clip').approved_draft_sha256,w.clips.S2.hash);
 assert.notEqual(G.mayProduce(gate,'S1:clip',{quote:0,send:[],now:w.clock+345000,project_id:PROJECT,tier:'final'}).reason,'A 1080p final needs the 480p draft of this clip approved first.');
 assert.deepEqual(K.keepableApprovals(w.line,w.have),[],'nothing is left to keep');
 // He then sends S5's final back for a new 1080p take (DD LR-04's lip-sync): the gate reads its kept draft approved, so the new final can be checked.
 w.decide(kept[2].version,'changes_requested',['motion']);
 const after=w.file().steps.find(s=>s.id==='S5:clip');assert.equal(after.approved_draft_sha256,w.clips.S5.hash);
 assert.notEqual(G.mayProduce(w.file(),'S5:clip',{quote:0,send:[],now:w.clock+345000,project_id:PROJECT,tier:'final'}).reason,'A 1080p final needs the 480p draft of this clip approved first.');
 console.log('PASS: one tap keeps all three: a new version of the same bytes where the approved one was current, his approval on the identical offer, a kept final\'s stale draft placed again beneath it, each named from what it was kept from with his ticks; the gate reads the drafts approved, and a new final can be checked over a kept one');
}

// 6. Unticked clips stay open, and a page out of date keeps nothing.
{
 const w=world();w.decide(w.put('voice'));const list=K.keepableApprovals(w.line,w.have);
 w.keep(picks(list.filter(k=>k.step==='S1:clip')));
 assert.equal(w.state('S1:clip').state,'approved');assert.equal(w.state('S2:clip').state,'blocked','an unticked clip stays open for his own look');
 const decisions=w.line.decisions.length,versions=w.line.versions.length;
 assert.throws(()=>w.keep([{step:'S2:clip',version_id:w.clips.S2.id},{step:'S1:clip',version_id:w.clips.S1.id}],'keep-2'),/Nothing was kept/,'S1 is already kept, so the second pick refuses the whole tap');
 assert.equal(w.line.decisions.length,decisions);assert.equal(w.line.versions.length,versions,'a refused tap writes nothing');
 assert.throws(()=>w.keep([{step:'S3:clip',version_id:w.s3b.id}],'keep-3'),/There is nothing to keep at S3:clip now/);
 assert.throws(()=>w.keep([{step:'S2:clip',version_id:'not-the-version'}],'keep-4'),/changed since the page showed it/);
 assert.throws(()=>w.keep([],'keep-5'),/Tick at least one approval/);
 assert.throws(()=>w.keep([{step:'S2:clip',version_id:w.clips.S2.id},{step:'S2:clip',version_id:w.clips.S2.id}],'keep-6'),/Each step is named once/);
 console.log('PASS: an unticked clip stays open, and a pick that is stale, not offered, missing or repeated keeps nothing');
}

// 7. A clip with an open blocking note is never kept: it would not read approved.
{
 const w=world();w.decide(w.put('voice'));
 w.line.notes.push({id:'note-1',node_id:'S1:clip',version_id:w.clips.S1.id,text:'SYNTHETIC hand',blocking:true,start_ms:null,end_ms:null,x:null,y:null,created_by:'synthetic',created_at:iso(T0),resolved_at:null,resolved_by:null,resolution:null});
 assert.ok(!steps(K.keepableApprovals(w.line,w.have)).includes('S1:clip'),'an open blocking note holds the clip for him');
 console.log('PASS: a clip held by an open blocking note is not offered');
}

// 8. Before Frames, a re-approved scene and animatic re-open the stills checked against them (2026-10-20). A still whose file is the one he
// approved steps over them with one tap, as a clip steps over the voice; one he sent back, one with new bytes, or one while the animatic waits on him is
// left to him. A clip made from a kept still is not kept with it: it stands on the animatic too, which changed.
{
 const line=model.seedLine(PROJECT,'Synthetic owner');line.revision=300;line.plan_version=2;line.candidates={};
 line.shots=['S1','S2','S3','S4'].map(id=>({id,title:'Shot '+id}));
 const have={},node=id=>model.nodes(line).find(x=>x.id===id);let n=500,clock=T0-3600000;
 assert.ok(!model.framesOn(line)&&node('S1:reference').depends_on.includes('animatic'),'before Frames a still is checked against the animatic');
 const put=(id,{hash}={})=>{const role=node(id).role,mime=media(role),timed=/^(video|audio)\//.test(mime);
  const v={id:uuidOf(++n),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash:hash||sha('still bytes '+n),size:100,mime,duration_ms:timed?5000:null,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=1000),created_by:'synthetic-session'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]={via:'relay',produced_by:'synthetic-session',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],bought_before_approval:false,withdrawn_at:null};return v;};
 const decide=(v,decision='approved',scopes=node(v.node_id).scopes)=>{const timed=/^(video|audio)\//.test(v.mime);if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:timed,heard_audio:timed});
  line.decisions.push({id:uuidOf(++n),version_id:v.id,hash:v.hash,decision,scopes,note:decision==='approved'?'':'SYNTHETIC change',actor:'synthetic',created_at:iso(clock+=1000),watched_entire:timed,heard_audio:timed,input_versions:{...v.input_versions}});};
 decide(put('script'));decide(put('voice'));decide(put('scene'));decide(put('animatic'));
 const stills={};for(const s of line.shots){stills[s.id]=put(s.id+':reference');decide(stills[s.id]);}
 decide(stills.S3,'changes_requested',['realism']);
 const state=id=>model.statusFor(line,id,have),list=()=>K.keepableApprovals(line,have);
 assert.equal(state('S1:reference').state,'approved');assert.deepEqual(list(),[],'nothing to keep while the layout is unchanged');
 // The animatic is offered again and waits on him: nothing is offered until he approves it.
 decide(put('scene'));const animatic2=put('animatic');
 assert.deepEqual(list(),[],'nothing is offered while the new animatic waits on him');
 decide(animatic2);
 // S4: a session offered new bytes after the change, so it is his to look at.
 put('S4:reference');
 const offered=list();
 assert.deepEqual(steps(offered),['S1:reference','S2:reference'],'the two untouched approved stills; not the one he sent back, not the one with new bytes');
 assert.deepEqual([offered[0].placed,offered[0].changed,offered[0].tier],[true,['animatic'],null],'the same still placed again, stepping over the animatic');
 const kept=K.keepApprovals(line,have,picks(offered),'synthetic-owner',iso(clock+=1000),PROJECT+':keep-stills',()=>uuidOf(++n));
 for(const k of kept)have[k.version.asset_id]=true;
 assert.deepEqual(kept.map(k=>[k.step,k.version.hash===stills[k.step.split(':')[0]].hash,k.decision.kept.version_id===stills[k.step.split(':')[0]].id]),[['S1:reference',true,true],['S2:reference',true,true]],'his approval written on the same bytes, named from what it was kept from');
 assert.deepEqual(['S1','S2','S3','S4'].map(s=>state(s+':reference').state),['approved','approved','blocked','review'],'the kept stills read approved; the one he sent back stays blocked under the new layout and the new bytes wait on him');
 assert.deepEqual(list(),[],'nothing is left to keep');
 console.log('PASS: before Frames, a re-approved scene and animatic re-open the stills; one tap keeps each untouched approved still as he gave it, and a still he sent back, one with new bytes, or any while the animatic waits on him is left to him');
}
