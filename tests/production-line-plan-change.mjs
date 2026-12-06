// The shot list on the owner's word: a session adds, removes or renames shots in his words, recorded as relayed from chat, all or
// nothing, with what it set aside and what waits on him again, and one tap of his puts the list back. Pure and local: no server, no files.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const model=await importTs('lib/production-line/model.ts'),P=await importTs('lib/production-line/plan-change.ts');
const T0=Date.parse('2026-10-14T20:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),PROJECT='pilot';
const WORDS='Drop the close-up of shot one and all of shot two';
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';

// A commercial built through the application's own rules: four shots, the early steps approved, every still approved, one of them bought with a job.
function world(opts={}){
 const line=model.seedLine(PROJECT,'Synthetic owner');line.revision=200;line.plan_version=3;line.shots=[{id:'S1',title:'Opening'},{id:'S1-close',title:'Close-up asks'},{id:'S2',title:'Trumpet'},{id:'S3',title:'Treatment'}];line.candidates={};const have={};let n=0,clock=T0-7200000;
 const node=id=>model.nodes(line).find(x=>x.id===id);
 const put=(id,job=null)=>{const role=node(id).role,v={id:uuid(++n),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash:sha('bytes '+(++n)),size:100,mime:media(role),duration_ms:media(role).startsWith('image')||role==='script'?null:5000,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=1000),created_by:'synthetic'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]={via:'relay',tier:null,withdrawn_at:null,produced_by:'synthetic-session',job};return v;};
 const decide=v=>{const scopes=node(v.node_id).scopes,timed=/^(video|audio)\//.test(v.mime);model.checkApproval(line,v,scopes,have,{watched_entire:timed,heard_audio:timed});
  line.decisions.push({id:uuid(++n),version_id:v.id,hash:v.hash,decision:'approved',scopes,note:'',actor:'synthetic',created_at:iso(clock+=1000),watched_entire:timed,heard_audio:timed,input_versions:{...v.input_versions}});};
 for(const id of ['script','scene','voice','animatic']){if(id==='animatic'&&opts.skipAnimatic){line.skips=[{id:'skip-1',node_id:'animatic',reason:'SYNTHETIC',created_by:'synthetic',created_at:iso(clock+=1000),withdrawn_at:null}];continue;}decide(put(id));}
 for(const s of line.shots)decide(put(s.id+':reference',s.id==='S2'?{provider:'higgsfield',job_id:'job-'+n,submitted_at:iso(clock)}:null));
 const ask=(ops,more={})=>{const request_id=more.request_id||uuid(900+(++n));return {project_id:PROJECT,event_id:P.planEventId(PROJECT,request_id),request_id,ops,his_words:WORDS,said_at:iso(clock+5000),confirm_reset:true,...more};};
 return {line,have,put,decide,ask,node,tick:ms=>{clock+=ms;},get now(){return iso(clock+10000);}};
}
const state=(w,id)=>model.statusFor(w.line,id,w.have).state;

// 1. The changes are read strictly: three kinds, each with exactly its own fields, one to twelve of them.
{const read=P.readPlanOps;
 assert.deepEqual(read([{op:'remove',shot_id:'S2'}]),{ops:[{op:'remove',shot_id:'S2'}]});
 assert.deepEqual(read([{op:'add',shot_id:'S4',title:'New close',after:null},{op:'rename',shot_id:'S1',title:'Opening wide'}]).ops.map(o=>o.op),['add','rename']);
 for(const [bad,why] of [[[],/at least one/],[Array.from({length:13},(_,i)=>({op:'remove',shot_id:'S'+i})),/at most 12/],[[{op:'remove',shot_id:'S2',title:'x'}],/nothing else/],[[{op:'move',shot_id:'S2'}],/add, insert, remove or rename/],
  [[{op:'add',shot_id:'S 4',title:'x',after:null}],/letters, digits and hyphens/],[[{op:'add',shot_id:'S4',title:'<b>x</b>',after:null}],/title/],[[{op:'add',shot_id:'S4',title:'x',after:'../S1'}],/after/],[[{op:'rename',shot_id:'S1'}],/nothing else/]])
  assert.match(read(bad).problem,why,JSON.stringify(bad));}

// 2. Removing shots: one save that takes them off the list with their steps, says what it set aside, keeps every file, and names what waits again: the
//    approved scene and animatic name the plan they were approved on, and every still beneath an approved animatic waits on it.
{const w=world(),before=w.line.versions.length,{change,outcomes}=P.planChange(w.line,w.have,w.ask([{op:'remove',shot_id:'S1-close'},{op:'remove',shot_id:'S2'}]),w.now,true,null);
 assert.ok(change);assert.deepEqual(outcomes.map(o=>o.outcome),['done','done']);
 assert.deepEqual(change.after.shots.map(s=>s.id),['S1','S3']);assert.equal(change.before.plan_version,3);assert.equal(change.after.plan_version,4);assert.equal(change.by,'session:'+PROJECT);
 assert.deepEqual(change.set_aside.map(s=>[s.shot_id,s.steps.map(st=>[st.step,st.state,st.version,st.paid])]),[['S1-close',[['S1-close:reference','approved',1,false],['S1-close:clip','empty',null,false]]],['S2',[['S2:reference','approved',1,true],['S2:clip','empty',null,false]]]]);
 assert.deepEqual(change.waits_again,['3D scene & camera paths','Full animatic','Opening · photographic reference','Treatment · photographic reference']);
 P.applyPlanChange(w.line,change);
 assert.equal(w.line.plan_version,4);assert.equal(w.line.plan_changes.length,1);assert.equal(w.line.versions.length,before,'No file is deleted');
 assert.ok(!model.nodes(w.line).some(n=>n.id==='S2:reference'));assert.equal(state(w,'S1:reference'),'blocked');assert.equal(state(w,'S3:reference'),'blocked');
 assert.match(P.setAsideWords(change),/^Set aside: 2 approved \(1 paid for\)\. Files stay in history\.$/);
 assert.deepEqual(P.changeLines(change),['Removed 2 shots: Close-up asks (S1-close), Trumpet (S2).']);}

// 3. Adding and renaming: in place, after a shot or first. With the animatic marked as not reviewed here, an addition reopens nothing approved.
{const w=world({skipAnimatic:true});
 const {change}=P.planChange(w.line,w.have,w.ask([{op:'add',shot_id:'S2b',title:'Bandmate reacts',after:'S2'},{op:'add',shot_id:'S0',title:'Cold open',after:null},{op:'rename',shot_id:'S3',title:'Treatment talk'}]),w.now,true,null);
 assert.deepEqual(change.after.shots.map(s=>s.id+'='+s.title),['S0=Cold open','S1=Opening','S1-close=Close-up asks','S2=Trumpet','S2b=Bandmate reacts','S3=Treatment talk']);
 assert.deepEqual(change.set_aside,[]);assert.deepEqual(change.waits_again,['3D scene & camera paths']);
 P.applyPlanChange(w.line,change);assert.equal(state(w,'S2b:reference'),'ready');assert.equal(state(w,'S1:reference'),'approved');
 assert.deepEqual(P.changeLines(change),['Added Bandmate reacts (S2b) after Trumpet.','Added Cold open (S0) first.','Renamed S3 to Treatment talk.']);}

// 4. All or nothing: one change that cannot be made leaves the list as it was, and every change says why.
{const w=world(),{change,outcomes}=P.planChange(w.line,w.have,w.ask([{op:'remove',shot_id:'S2'},{op:'remove',shot_id:'S9'}]),w.now,true,null);
 assert.equal(change,null);assert.deepEqual(outcomes.map(o=>o.outcome),['refused','refused']);assert.match(outcomes[0].reason,/all or nothing/);assert.match(outcomes[1].reason,/no shot with this id/);
 const twin=P.planChange(w.line,w.have,w.ask([{op:'add',shot_id:'s3',title:'Twin',after:null}]),w.now,true,null);assert.match(twin.outcomes[0].reason,/only by letter case/);
 const dup=P.planChange(w.line,w.have,w.ask([{op:'add',shot_id:'S3',title:'Again',after:null}]),w.now,true,null);assert.match(dup.outcomes[0].reason,/already on the list/);
 const nowhere=P.planChange(w.line,w.have,w.ask([{op:'add',shot_id:'S7',title:'Lost',after:'S8'}]),w.now,true,null);assert.match(nowhere.outcomes[0].reason,/no shot S8/);
 const same=P.planChange(w.line,w.have,w.ask([{op:'rename',shot_id:'S1',title:'Opening'}]),w.now,true,null);assert.match(same.outcomes[0].reason,/already has this name/);
 const all=P.planChange(w.line,w.have,w.ask(['S1','S1-close','S2','S3'].map(id=>({op:'remove',shot_id:id}))),w.now,true,null);assert.match(all.outcomes[3].reason,/last shot/);
 const full={...w.line,shots:Array.from({length:40},(_,i)=>({id:'X'+i,title:'Shot '+i}))};assert.match(P.planChange(full,w.have,w.ask([{op:'add',shot_id:'Y',title:'One more',after:null}]),w.now,true,null).outcomes[0].reason,/at most 40/);
 // An id that was used before keeps its files in history, and a new shot never takes them over.
 const {change:gone}=P.planChange(w.line,w.have,w.ask([{op:'remove',shot_id:'S2'}]),w.now,true,null);P.applyPlanChange(w.line,gone);
 assert.match(P.planChange(w.line,w.have,w.ask([{op:'add',shot_id:'S2',title:'Trumpet again',after:'S1'}],{his_words:'Bring a trumpet shot back in please'}),w.now,true,null).outcomes[0].reason,/used before/);}

// 5. His later word stands: an approved full cut, his own save of the list after he said this, and an undo of his.
{const w=world();
 assert.match(P.planChange(w.line,w.have,w.ask([{op:'remove',shot_id:'S2'}]),w.now,true,iso(Date.parse(w.now)-1000)).outcomes[0].reason,/saved the shot list himself after he said this/);
 assert.ok(P.planChange(w.line,w.have,w.ask([{op:'remove',shot_id:'S2'}]),w.now,true,iso(T0-9000000)).change,'His save before he spoke does not stop it');
 const {change}=P.planChange(w.line,w.have,w.ask([{op:'remove',shot_id:'S2'}]),w.now,true,null);P.applyPlanChange(w.line,change);P.undoPlanChange(w.line,change.id,'owner',iso(Date.parse(w.now)+60000));
 assert.match(P.planChange(w.line,w.have,w.ask([{op:'remove',shot_id:'S2'}]),w.now,true,null).outcomes[0].reason,/undid a shot-list change on these words/);
 assert.match(P.planChange(w.line,w.have,w.ask([{op:'remove',shot_id:'S3'}],{his_words:'Take the treatment shot out please'}),w.now,true,null).outcomes[0].reason,/undid a shot-list change after he said this/);
 assert.throws(()=>P.planChange(w.line,w.have,w.ask([{op:'remove',shot_id:'S2'}]),w.now,false,null),{status:423});
 assert.throws(()=>P.planChange(w.line,w.have,{...w.ask([{op:'remove',shot_id:'S2'}]),event_id:PROJECT+':r:nother'},w.now,true,null),/request ID issued/);
 assert.throws(()=>P.planChange(w.line,w.have,w.ask([{op:'remove',shot_id:'S2'}],{his_words:'four'}),w.now,true,null),/his_words/);}

// 6. Undo puts the list and its plan number back, so every step reads as before; it is refused once anything changed the list since; and a later save
//    never takes a plan number twice.
{const w=world(),{change}=P.planChange(w.line,w.have,w.ask([{op:'remove',shot_id:'S2'}]),w.now,true,null);P.applyPlanChange(w.line,change);
 assert.equal(state(w,'scene'),'blocked');
 const undone=P.undoPlanChange(w.line,change.id,'owner',iso(Date.parse(w.now)+60000));
 assert.deepEqual([w.line.shots.map(s=>s.id),w.line.plan_version,undone.undone_by],[['S1','S1-close','S2','S3'],3,'owner']);
 assert.equal(state(w,'scene'),'approved');assert.equal(state(w,'S2:reference'),'approved');
 assert.throws(()=>P.undoPlanChange(w.line,change.id,'owner',w.now),{status:409});assert.equal(P.standingPlanChange(w.line),null);
 assert.equal(P.nextPlanVersion(w.line),5,'Plan 4 was used by the change he undid, so the next list is plan 5');
 // Words he says after his Undo are a new instruction.
 const later=iso(Date.parse(w.now)+180000),second=P.planChange(w.line,w.have,w.ask([{op:'rename',shot_id:'S1',title:'Opening wide'}],{his_words:'Call shot one the opening wide',said_at:iso(Date.parse(w.now)+120000)}),later,true,null).change;assert.equal(second.after.plan_version,5);P.applyPlanChange(w.line,second);
 w.line.shots=[...w.line.shots,{id:'S9',title:'Owner added'}];w.line.plan_version=6;
 assert.throws(()=>P.undoPlanChange(w.line,second.id,'owner',w.now),/changed since/);
 assert.throws(()=>P.undoPlanChange(w.line,'nope','owner',w.now),{status:404});}

// 7. The card: fresh for two days until OK on this device, then only in Settings.
{const w=world(),{change}=P.planChange(w.line,w.have,w.ask([{op:'remove',shot_id:'S2'}]),w.now,true,null);P.applyPlanChange(w.line,change);
 const at=Date.parse(change.at);assert.equal(P.freshPlanChange(w.line,at+1000,[])?.id,change.id);assert.equal(P.freshPlanChange(w.line,at+P.PLAN_CARD_MS+1,[]),null);assert.equal(P.freshPlanChange(w.line,at+1000,[change.id]),null);
 assert.equal(P.standingPlanChange(w.line).id,change.id);assert.deepEqual(P.undoPlanRequest(change.id),{action:'undo_plan',change_id:change.id});
 assert.match(P.planTitle('Dr. Reed · Fourth'),/^Shot list changed on your word in chat · relayed by the Dr\. Reed · Fourth session$/);}

// 8. 2026-10-22: adding one shot set every approval of the commercial waiting. A change that would set approvals of his waiting is refused unless the
//    session confirms he wants that, and the refusal names each of them; nothing is changed.
{const w=world(),before=JSON.stringify(w.line),{change,outcomes}=P.planChange(w.line,w.have,w.ask([{op:'add',shot_id:'S2c',title:'Cup in the hand',after:'S2'}],{confirm_reset:undefined}),w.now,true,null);
 assert.equal(change,null);assert.deepEqual(outcomes.map(o=>o.outcome),['refused']);assert.equal(JSON.stringify(w.line),before,'a refused change changed the line');
 assert.match(outcomes[0].reason,/^This would set 6 approvals of his waiting again: 3D scene & camera paths, Full animatic, Opening · photographic reference, Close-up asks · photographic reference, Trumpet · photographic reference, Treatment · photographic reference\. Nothing was changed\. If he wants that, send it again with --confirm-reset\. To put a shot inside another one without it, use plan insert$/);
 for(const ops of [[{op:'remove',shot_id:'S2'}],[{op:'rename',shot_id:'S1',title:'Opening wide'}]])assert.match(P.planChange(w.line,w.have,w.ask(ops,{confirm_reset:undefined}),w.now,true,null).outcomes[0].reason,/^This would set \d+ approvals? of his waiting again/,JSON.stringify(ops));
 assert.throws(()=>P.planChange(w.line,w.have,w.ask([{op:'remove',shot_id:'S2'}],{confirm_reset:false}),w.now,true,null),/confirm_reset is true or left out/);
 // With nothing approved that would wait, no confirmation is needed: the animatic marked as not reviewed here waits on nobody.
 const m=world({skipAnimatic:true});m.line.decisions=m.line.decisions.filter(d=>!['scene'].includes(m.line.versions.find(v=>v.id===d.version_id)?.node_id));
 const free=P.planChange(m.line,m.have,m.ask([{op:'add',shot_id:'S4',title:'New close',after:'S3'}],{confirm_reset:undefined}),m.now,true,null);assert.ok(free.change,JSON.stringify(free.outcomes));assert.deepEqual(free.change.waits_again,[]);
 // The words are shared with the session's tool, and a long list is cut short.
 assert.match(P.resetWords(Array.from({length:11},(_,i)=>'Step '+i)),/: Step 0, Step 1, Step 2, Step 3, Step 4, Step 5, Step 6, Step 7 and 3 more\. Nothing was changed/);}

// 9. Insert: a shot inside the cut right after another. It keeps the plan number the scene and the animatic were approved on, so not one approval waits
//    again and no confirmation is needed; the new shot gets its own still and clip, ready; the full cut's list of clips grows; Undo puts it back.
{const w=world(),states=()=>Object.fromEntries(model.nodes(w.line).map(n=>[n.id,state(w,n.id)])),was=states();
 const {change,outcomes}=P.planChange(w.line,w.have,w.ask([{op:'insert',shot_id:'S2c',title:'Cup in the hand',after:'S2'}],{confirm_reset:undefined}),w.now,true,null);
 assert.ok(change,JSON.stringify(outcomes));assert.deepEqual(outcomes,[{op:'insert',shot_id:'S2c',outcome:'done',reason:'Inserted inside the cut. The scene, the animatic and their approvals stand'}]);
 assert.deepEqual([change.before.plan_version,change.after.plan_version],[3,3]);assert.deepEqual(change.waits_again,[]);assert.deepEqual(change.set_aside,[]);
 P.applyPlanChange(w.line,change);assert.deepEqual(w.line.shots.map(s=>s.id),['S1','S1-close','S2','S2c','S3']);assert.equal(w.line.plan_version,3);
 const now=states();for(const [id,st] of Object.entries(was))assert.equal(now[id],st,id+' changed state on an insert');
 assert.equal(now['S2c:reference'],'ready');assert.equal(now['S2c:clip'],'locked');assert.ok(model.nodes(w.line).find(n=>n.id==='final').depends_on.includes('S2c:clip'));
 assert.deepEqual(P.changeLines(change),['Inserted Cup in the hand (S2c) inside the cut after Trumpet. The scene and the animatic stay approved.']);
 // An insert names the shot it goes inside, which must be on the list; it is read strictly; the id must be new; and Undo puts the list back.
 assert.match(P.planChange(w.line,w.have,w.ask([{op:'insert',shot_id:'S2d',title:'x',after:'S7'}]),w.now,true,null).outcomes[0].reason,/There is no shot S7 on the list to put it inside/);
 for(const [bad,why] of [[[{op:'insert',shot_id:'S2d',title:'x',after:null}],/after is the id of the shot the insert goes inside/],[[{op:'insert',shot_id:'S2d',title:'x'}],/nothing else/],[[{op:'insert',shot_id:'S2d',after:'S2',title:'<i>x</i>'}],/title/]])assert.match(P.readPlanOps(bad).problem,why,JSON.stringify(bad));
 assert.match(P.planChange(w.line,w.have,w.ask([{op:'insert',shot_id:'S2C',title:'x',after:'S2'}]),w.now,true,null).outcomes[0].reason,/differs from this id only by letter case/);
 P.undoPlanChange(w.line,change.id,'owner',w.now);assert.deepEqual(w.line.shots.map(s=>s.id),['S1','S1-close','S2','S3']);assert.equal(w.line.plan_version,3);
 for(const [id,st] of Object.entries(was))assert.equal(state(w,id),st,id+' after Undo');
 // An insert mixed with a change to the story is a change to the story: the plan moves and the scene and animatic wait, so it needs the confirmation.
 const x=world();assert.match(P.planChange(x.line,x.have,x.ask([{op:'insert',shot_id:'S2c',title:'Cup',after:'S2'},{op:'rename',shot_id:'S1',title:'Opening wide'}],{confirm_reset:undefined}),x.now,true,null).outcomes[0].reason,/^This would set/);
 assert.equal(P.keepsPlan([{op:'insert',shot_id:'a',title:'a',after:'b'}]),true);assert.equal(P.keepsPlan([]),false);assert.equal(P.keepsPlan([{op:'add',shot_id:'a',title:'a',after:null}]),false);}

console.log('PASS: the shot list changes on his word all or nothing, says what it set aside and what waits again, keeps every file, yields to his later word, and his Undo puts the list and its plan number back; a change that would set his approvals waiting is refused, naming them, unless the session confirms he wants that; and an insert inside the cut keeps the plan, so no approval of his waits again');
