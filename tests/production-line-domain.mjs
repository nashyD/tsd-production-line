import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const finalCode=ts.transpileModule(fs.readFileSync(new URL('../lib/production-line/final-cut.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const finalUrl='data:text/javascript;base64,'+Buffer.from(finalCode).toString('base64');
const code=ts.transpileModule(fs.readFileSync(new URL('../lib/production-line/model.ts',import.meta.url),'utf8').replace("'./final-cut'",JSON.stringify(finalUrl)),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {seedLine,nodes,dependencies,statusFor,checkApproval,validateNote,validateMedia,reviewNeedsSound,activeSkip,sentBack,skipPreview,SKIPPABLE_ROLES}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const {finalBinding,sameFinalBinding,finalSkips,finalDecisionIds,releaseReasons,notReviewedWords}=await import(finalUrl);
const line=seedLine('local-test');line.shots=[{id:'shot1',title:'Opening'},{id:'shot2',title:'Closing'}];const available={};let serial=0;
function version(id,mime){const n=nodes(line).find(n=>n.id===id),v={id:'v'+(++serial),node_id:id,number:serial,asset_id:'a'+serial,name:id,hash:'a'.repeat(64),size:100,mime:mime||(['script'].includes(id)?'text/plain':['voice','music'].includes(id)?'audio/mpeg':id.includes('reference')||id==='endcard'?'image/png':'video/mp4'),duration_ms:5000,input_versions:dependencies(line,n),created_at:new Date().toISOString(),created_by:'owner'};line.versions.push(v);line.current[id]=v.id;available[v.asset_id]=true;return v;}
function approve(v,scopes){const n=nodes(line).find(n=>n.id===v.node_id);scopes||=n.scopes;checkApproval(line,v,scopes,available,{watched_entire:true,heard_audio:true});line.decisions.push({id:'d'+serial,version_id:v.id,hash:v.hash,decision:'approved',scopes,input_versions:v.input_versions});}
assert.equal(statusFor(line,'shot1:reference',available).state,'locked');
const script=version('script');approve(script);const scene=version('scene');approve(scene);const voice=version('voice');approve(voice);let animatic=version('animatic');
assert.throws(()=>checkApproval(line,animatic,['story'],available,{watched_entire:false,heard_audio:true}),/entire/);
assert.throws(()=>checkApproval(line,animatic,['story'],available,{watched_entire:true,heard_audio:false}),/sound/);
for(const value of ['false','true',1,{},[]]){assert.throws(()=>checkApproval(line,animatic,['story'],available,{watched_entire:value,heard_audio:true}),/entire/);assert.throws(()=>checkApproval(line,animatic,['story'],available,{watched_entire:true,heard_audio:value}),/sound/);}
approve(animatic,['story']);assert.equal(statusFor(line,'shot1:reference',available).state,'locked');approve(animatic,['timing','blocking','camera_paths']);assert.equal(statusFor(line,'shot1:reference',available).state,'ready');
let reference=version('shot1:reference');approve(reference,['likeness']);assert.equal(statusFor(line,'shot1:clip',available).state,'locked');approve(reference,['realism','composition']);assert.equal(statusFor(line,'shot1:clip',available).state,'ready');
const clip=version('shot1:clip');approve(clip);const ref2=version('shot2:reference');approve(ref2);const clip2=version('shot2:clip');approve(clip2);
const revised=version('shot1:reference');assert.equal(statusFor(line,'shot1:clip',available).state,'blocked');assert.equal(statusFor(line,'shot2:clip',available).state,'approved');assert.throws(()=>checkApproval(line,reference,['likeness'],available,{watched_entire:true,heard_audio:true}),/replaced/);
approve(revised);assert.equal(statusFor(line,'shot1:clip',available).state,'blocked');assert.ok(line.decisions.find(d=>d.version_id===clip.id));
const note={id:'note',node_id:'animatic',version_id:animatic.id,text:'Timing',blocking:true,resolved_at:null};line.notes.push(note);assert.equal(statusFor(line,'animatic',available).state,'blocked');note.resolved_at='now';assert.equal(statusFor(line,'animatic',available).state,'approved');note.resolved_at=null;assert.equal(statusFor(line,'animatic',available).state,'blocked');
assert.deepEqual(validateNote(animatic,{start_ms:1200,end_ms:2000}),{start_ms:1200,end_ms:2000,x:null,y:null});assert.throws(()=>validateNote(animatic,{start_ms:6000}),/within/);assert.throws(()=>validateNote(animatic,{start_ms:2000,end_ms:1000}),/range/);assert.throws(()=>validateNote(reference,{x:1.2,y:.5}),/inside/);assert.deepEqual(validateNote(reference,{x:.25,y:.75}),{start_ms:null,end_ms:null,x:.25,y:.75});assert.throws(()=>validateNote(animatic,{x:.5,y:.5}),/images/);
assert.throws(()=>validateMedia('animatic','image/png'),/correct/);assert.throws(()=>validateMedia('reference','video/mp4'),/correct/);assert.throws(()=>validateMedia('script','text/html'),/correct/);
available[reference.asset_id]=false;assert.equal(statusFor({...line,current:{...line.current,'shot1:reference':reference.id}},'shot1:reference',available).state,'upload_needed');
note.resolved_at='now';line.plan_version++;assert.equal(statusFor(line,'animatic',available).state,'blocked');assert.equal(statusFor(line,'script',available).state,'approved');
console.log('PASS: prerequisite chain, partial approval, full-playback/sound attestations, stale version, targeted invalidation, preserved decision history, blocking notes, timecode boundaries, image coordinates, media roles, missing bytes and changed shot plan');

const silent=seedLine('silent-test');silent.speech_required=false;silent.shots=[{id:'silent',title:'Silent shot'}];const silentAvailable={};let index=0;for(const node of nodes(silent)){const v={id:'silent-'+(++index),asset_id:'silent-a'+index,node_id:node.id,hash:'b'.repeat(64),size:100,mime:['voice','music'].includes(node.role)?'audio/wav':['scene','animatic','clip','final'].includes(node.role)?'video/mp4':'image/png',duration_ms:1000,input_versions:dependencies(silent,node)};silent.versions.push(v);silent.current[node.id]=v.id;silentAvailable[v.asset_id]=true;if(node.role==='final'){v.duration_ms=2000;const m={id:'m',hash:'mhash',delivery_hash:'dhash',project_id:silent.project_id,plan_version:silent.plan_version,spec:{duration_ms:2000,container:'video/mp4'},items:[{node_id:'silent:clip',version_id:silent.current['silent:clip'],hash:'b'.repeat(64),role:'clip',start_ms:0,trim_in_ms:0,duration_ms:1000,transition_ms:0,placeholder:false},{node_id:'endcard',version_id:silent.current.endcard,hash:'b'.repeat(64),role:'endcard',start_ms:1000,trim_in_ms:0,duration_ms:1000,transition_ms:0,placeholder:false},{node_id:'music',version_id:silent.current.music,hash:'b'.repeat(64),role:'music',start_ms:0,trim_in_ms:0,duration_ms:1000,transition_ms:0,placeholder:false}]};silent.final_cuts={manifests:[m],current_manifest:'m',candidates:[{id:'c',version_id:v.id,export_hash:v.hash,manifest_id:'m',manifest_hash:'mhash',delivery_hash:'dhash'}],releases:[],revocations:[]};}if(['clip','final'].includes(node.role))assert.throws(()=>checkApproval(silent,v,node.scopes,silentAvailable,{watched_entire:true,heard_audio:false}),/sound/);checkApproval(silent,v,node.scopes,silentAvailable,{watched_entire:true,heard_audio:true});silent.decisions.push({version_id:v.id,hash:v.hash,scopes:node.scopes,decision:'approved'});}
console.log('PASS: strict boolean playback/sound declarations; no-dialogue native clips and final cut still require sound review');

// Motion endcards stay in the same step. Review their full visual plate without inventing a sound check.
{
 const visual=seedLine('synthetic-motion-endcard');visual.shots=[{id:'s',title:'Synthetic shot'}];
 const scriptNode=nodes(visual).find(n=>n.id==='script'),endNode=nodes(visual).find(n=>n.id==='endcard');
 const script={id:'script-v1',node_id:'script',asset_id:'script-a',hash:'c'.repeat(64),mime:'text/plain',input_versions:dependencies(visual,scriptNode)};
 visual.versions.push(script);visual.current.script=script.id;visual.decisions.push({id:'script-d',version_id:script.id,hash:script.hash,decision:'approved',scopes:scriptNode.scopes,input_versions:script.input_versions});
 const still={id:'end-still',node_id:'endcard',asset_id:'end-still-a',hash:'d'.repeat(64),mime:'image/png',duration_ms:null,input_versions:dependencies(visual,endNode)},motion={...still,id:'end-motion',asset_id:'end-motion-a',hash:'e'.repeat(64),mime:'video/mp4',duration_ms:4000};
 visual.versions.push(still,motion);visual.current.endcard=motion.id;visual.decisions.push({id:'old-end-decision',version_id:still.id,hash:still.hash,decision:'changes_requested',scopes:endNode.scopes,note:'Make a branded motion outro.'});
 const available={'script-a':true,'end-still-a':true,'end-motion-a':true},before=JSON.stringify(visual);
 assert.deepEqual(endNode.scopes,['copy','brand','call_to_action']);
 for(const mime of ['image/png','image/jpeg','image/webp','video/mp4'])validateMedia('endcard',mime);
 for(const mime of ['video/webm','video/quicktime','audio/mpeg'])assert.throws(()=>validateMedia('endcard',mime),/MP4|mp4/);
 assert.throws(()=>validateMedia('reference','video/mp4'),/correct file/);
 assert.throws(()=>checkApproval(visual,motion,endNode.scopes,available,{heard_audio:false}),/entire/);
 for(const watched_entire of ['true',1,false])assert.throws(()=>checkApproval(visual,motion,endNode.scopes,available,{watched_entire,heard_audio:false}),/entire/);
 checkApproval(visual,motion,endNode.scopes,available,{watched_entire:true,heard_audio:false});
 assert.throws(()=>checkApproval(visual,motion,['sound'],available,{watched_entire:true}),/criteria/);
 assert.throws(()=>checkApproval(visual,still,endNode.scopes,available,{}),/replaced/);
 assert.equal(JSON.stringify(visual),before,'Review validation creates no approval and preserves prior image history');
 assert.equal(reviewNeedsSound('endcard','video/mp4',true),false);
 for(const role of ['scene','animatic','clip','final'])assert.equal(reviewNeedsSound(role,'video/mp4',true),true,role);
 for(const role of ['voice','music'])assert.equal(reviewNeedsSound(role,'audio/wav',true),true,role);
 for(const role of ['clip','final'])assert.equal(reviewNeedsSound(role,'video/mp4',false),true,role);
 assert.deepEqual(validateNote(motion,{start_ms:3999}),{start_ms:3999,end_ms:null,x:null,y:null});assert.throws(()=>validateNote(motion,{start_ms:4001}),/within/);
}
console.log('PASS: endcard MP4 visual review, exact full-watch gate, preserved image history and unchanged speech/full-cut sound requirements');

// Not reviewed here: the owner's mark on one early step, so review can begin at the step a production is really at.
// The sentences a mark or withdraw form shows are written by one function in the page. It is compiled from the page's source text, so it must stay self-contained there.
const chrome=fs.readFileSync(new URL('../app/production-line/review-chrome.tsx',import.meta.url),'utf8'),writer=/\nfunction skipWords\([\s\S]*?\n\}\n/.exec(chrome);
assert.ok(writer,'app/production-line/review-chrome.tsx must keep skipWords as one self-contained function');
const {skipWords}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(writer[0]+'export {skipWords};',{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
// The part that decides whether a form is offered holds no state, so a form that stops being offered keeps nothing that was typed into it.
{const offer=/\nexport function SkipControl\([^\n]*\n/.exec(chrome);assert.ok(offer&&/<SkipForm /.test(offer[0])&&/:null;\}\n$/.test(offer[0])&&!/use[A-Z]/.test(offer[0]),'SkipControl must only decide whether the form is offered');assert.match(chrome,/\nfunction SkipForm\([^\n]*\n const \[open,setOpen\]=useState\(false\),\[reason,setReason\]=useState\(''\);/);}
const MARKS=' as not reviewed here so review can start at a later step. It is not an approval, it records no decision, and you can withdraw it. ';
function midProduction(speech=true){
 const line=seedLine('mid-production');line.speech_required=speech;line.shots=[{id:'m1',title:'One'},{id:'m2',title:'Two'}];const have={};let n=0;
 const node=id=>nodes(line).find(x=>x.id===id),state=id=>statusFor(line,id,have),all=()=>Object.fromEntries(nodes(line).map(x=>[x.id,{status:state(x.id),inputs:dependencies(line,x)}]));
 const put=(id,mime='video/mp4')=>{const v={id:'mv'+(++n),node_id:id,number:n,asset_id:'ma'+n,name:id,hash:'c'.repeat(64),size:100,mime,duration_ms:5000,input_versions:dependencies(line,node(id)),created_at:'t',created_by:'owner'};line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;return v;};
 const decide=(v,scopes=node(v.node_id).scopes,decision='approved',extra={})=>{if(decision==='approved')checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});line.decisions.push({id:'md'+(++n),version_id:v.id,hash:v.hash,decision,scopes,input_versions:v.input_versions,...extra});return line.decisions.at(-1).id;};
 const mark=(node_id,id='mark-'+node_id+'-'+(++n))=>{(line.skips??=[]).push({id,node_id,reason:'Reviewed before this app',created_by:'owner',created_at:'t',withdrawn_at:null});return id;};
 const withdraw=id=>{const s=line.skips.find(x=>x.id===id);s.withdrawn_at='later';s.withdrawn_by='owner';s.withdrawn_reason='Reviewing it here after all';};
 // Everything after the early steps approved, then a final export bound to its assembly. A final review is saved with the binding it was made under.
 const finish=()=>{for(const id of ['m1:reference','m2:reference'])decide(put(id,'image/png'));for(const id of ['m1:clip','m2:clip'])decide(put(id));decide(put('music','audio/mpeg'));decide(put('endcard','image/png'));const fin=put('final');fin.duration_ms=3000;
  const item=(node_id,role,start_ms)=>({node_id,version_id:line.current[node_id],hash:'c'.repeat(64),role,start_ms,trim_in_ms:0,duration_ms:1000,transition_ms:0,placeholder:false});
  line.final_cuts={manifests:[{id:'man',hash:'mh',delivery_hash:'dh',project_id:line.project_id,plan_version:line.plan_version,spec:{duration_ms:3000,container:'video/mp4'},items:[item('m1:clip','clip',0),item('m2:clip','clip',1000),item('endcard','endcard',2000),item('music','music',0)]}],current_manifest:'man',candidates:[{id:'cand',version_id:fin.id,export_hash:fin.hash,manifest_id:'man',manifest_hash:'mh',delivery_hash:'dh'}],releases:[],revocations:[]};return fin;};
 const reviewFinal=(fin,decision='approved')=>decide(fin,node('final').scopes,decision,{watched_entire:true,heard_audio:true,final_binding:finalBinding(line,fin.id)});
 const release=fin=>{const r={id:'rel'+(++n),candidate_id:'cand',export_version_id:fin.id,export_hash:fin.hash,manifest_hash:'mh',delivery_hash:'dh',decision_ids:finalDecisionIds(line,fin.id),not_reviewed_here:finalSkips(line).map(s=>({skip_id:s.id,node_id:s.node_id,title:node(s.node_id).title,reason:s.reason,marked_by:s.created_by,marked_at:s.created_at}))};line.final_cuts.releases.push(r);return r;};
 const preview=id=>skipPreview(line,id,have),usable=r=>releaseReasons(line,r,state('final')).length===0;
 return {line,have,node,state,all,put,decide,mark,withdraw,finish,reviewFinal,release,preview,usable};
}
// A line without marks is untouched: no skips key, and an empty list, withdrawn marks or a mark stored against any other step change nothing.
{const m=midProduction(),plain=m.all();assert.ok(!('skips' in seedLine('none'))&&!('skips' in m.line));assert.deepEqual(plain.animatic.inputs,{script:null,scene:null,voice:null,shot_plan:'plan-1'});assert.deepEqual(plain['m1:reference'],{status:{state:'locked',reasons:['Approve Full animatic'],approved_scopes:[]},inputs:{animatic:null}});
 assert.ok(!('skips' in m.line),'reading a status adds nothing to the line');m.line.skips=[];assert.deepEqual(m.all(),plain);
 const gone=m.mark('animatic');m.withdraw(gone);assert.equal(activeSkip(m.line,'animatic'),undefined);assert.deepEqual(m.all(),plain);
 assert.deepEqual([...SKIPPABLE_ROLES],['script','scene','voice','animatic']);
 for(const id of ['m1:reference','m1:clip','music','endcard','final','shot_plan','nothing']){m.mark(id);assert.equal(activeSkip(m.line,id),undefined,id+' can never be marked');}
 assert.deepEqual(m.all(),plain);assert.ok(Object.values(m.all()).every(x=>x.status.state!=='skipped'));}
// A mark unlocks what waits on the step, is never an approval, and stands on its own.
{const m=midProduction(),a=m.mark('animatic');
 assert.equal(activeSkip(m.line,'animatic').id,a);assert.deepEqual(m.state('animatic'),{state:'skipped',reasons:['Approve Script','Approve 3D scene & camera paths','Approve Early voice proof'],approved_scopes:[]});
 assert.equal(m.line.decisions.length,0);assert.equal(m.state('script').state,'ready');assert.equal(m.state('scene').state,'locked');assert.equal(m.state('voice').state,'locked');
 assert.equal(m.state('m1:reference').state,'ready');assert.equal(m.state('m2:reference').state,'ready');assert.equal(m.state('m1:clip').state,'locked');
 const final=m.state('final');assert.equal(final.state,'locked');assert.ok(!final.reasons.includes('Approve Full animatic')&&final.reasons.includes('Approve One · native clip')&&final.reasons.includes('Approve Music & mix proof')&&final.reasons.includes('Approve End card'));
 // The input token is the mark itself and stays constant whatever arrives at the marked step.
 assert.deepEqual(dependencies(m.line,m.node('m1:reference')),{animatic:'skip:'+a});
 const ref=m.put('m1:reference','image/png');assert.equal(ref.input_versions.animatic,'skip:'+a);assert.equal(m.state('m1:reference').state,'review');
 const rough=m.put('animatic');assert.equal(dependencies(m.line,m.node('m1:reference')).animatic,'skip:'+a);assert.equal(m.state('m1:reference').state,'review');assert.equal(m.state('animatic').state,'skipped');
 // A real approval at the marked step still needs that step's own rules.
 assert.throws(()=>checkApproval(m.line,rough,m.node('animatic').scopes,m.have,{watched_entire:true,heard_audio:true}),/Approve Script/);
 // A review that happened here outranks the mark. Changes requested on the current version hold back what waits on the step, as at any other step.
 m.decide(rough,m.node('animatic').scopes,'changes_requested');assert.ok(sentBack(m.line,'animatic'));assert.equal(m.state('animatic').state,'blocked');assert.ok(activeSkip(m.line,'animatic'));
 assert.deepEqual(m.state('m2:reference'),{state:'locked',reasons:['Approve Full animatic'],approved_scopes:[]});assert.deepEqual(m.state('m1:reference'),{state:'blocked',reasons:['Approve Full animatic'],approved_scopes:[]});
 assert.throws(()=>checkApproval(m.line,ref,['realism'],m.have,{watched_entire:true,heard_audio:true}),/Approve Full animatic/);
 // The recorded input does not move, so a new version at the marked step settles it and nothing downstream needs a new version.
 assert.equal(dependencies(m.line,m.node('m1:reference')).animatic,'skip:'+a);const rough2=m.put('animatic');assert.ok(!sentBack(m.line,'animatic'));assert.equal(m.state('animatic').state,'skipped');assert.equal(m.state('m2:reference').state,'ready');assert.equal(m.state('m1:reference').state,'review');
 // A reference is approved with zero approvals upstream; the mark wrote no decision of its own.
 m.decide(ref);assert.equal(m.state('m1:reference').state,'approved');assert.equal(m.line.decisions.filter(d=>d.decision==='approved').length,1);assert.ok(['script','scene','voice','animatic'].every(id=>m.state(id).state!=='approved'&&!m.state(id).approved_scopes.length));
 assert.equal(m.state('m1:clip').state,'locked');const v=m.mark('voice');assert.equal(m.state('m1:clip').state,'ready');assert.equal(m.state('voice').state,'skipped');
 // Withdrawing changes the token: work registered under the mark is blocked and what waits on the step locks again.
 m.withdraw(a);assert.equal(activeSkip(m.line,'animatic'),undefined);assert.equal(dependencies(m.line,m.node('m1:reference')).animatic,rough2.id);
 assert.equal(m.state('animatic').state,'blocked');assert.equal(m.state('m1:reference').state,'blocked');assert.match(m.state('m1:reference').reasons.join(),/Approve Full animatic/);assert.match(m.state('m1:reference').reasons.join(),/Upstream inputs changed/);
 assert.equal(m.state('m2:reference').state,'locked');assert.equal(m.state('m1:clip').state,'locked');assert.equal(m.line.skips.length,2);assert.equal(m.line.skips[0].withdrawn_reason,'Reviewing it here after all');
 // Marking it again is a new mark with a new token, so the earlier work still needs a new version.
 const again=m.mark('animatic');assert.notEqual(again,a);assert.equal(m.state('m2:reference').state,'ready');assert.equal(m.state('m1:reference').state,'blocked');assert.deepEqual(m.state('m1:reference').reasons,['Upstream inputs changed; create a version against the current inputs']);
 const ref2=m.put('m1:reference','image/png');assert.equal(ref2.input_versions.animatic,'skip:'+again);assert.equal(m.state('m1:reference').state,'review');assert.ok(v);}
// A genuine approval at a marked step reports approved and follows the normal rules; partial criteria stay partial.
{const m=midProduction();for(const id of SKIPPABLE_ROLES)m.mark(id);
 assert.ok(SKIPPABLE_ROLES.every(id=>m.state(id).state==='skipped'&&!m.state(id).reasons.length&&!m.state(id).approved_scopes.length));assert.equal(m.line.decisions.length,0);
 const script=m.put('script','text/plain'),token=dependencies(m.line,m.node('scene')).script;assert.equal(token,'skip:'+activeSkip(m.line,'script').id);assert.equal(m.state('script').state,'skipped');
 m.decide(script,['story']);assert.deepEqual(m.state('script'),{state:'skipped',reasons:[],approved_scopes:['story']});
 m.decide(script,['exact_words']);assert.equal(m.state('script').state,'approved');assert.ok(activeSkip(m.line,'script'));assert.equal(dependencies(m.line,m.node('scene')).script,token);
 const scene=m.put('scene');assert.throws(()=>checkApproval(m.line,scene,['blocking'],m.have,{watched_entire:false,heard_audio:true}),/entire/);assert.throws(()=>checkApproval(m.line,scene,['realism'],m.have,{watched_entire:true,heard_audio:true}),/valid review criteria/);
 m.line.notes.push({id:'n',node_id:'scene',version_id:scene.id,text:'Path',blocking:true,resolved_at:null});assert.throws(()=>checkApproval(m.line,scene,['blocking'],m.have,{watched_entire:true,heard_audio:true}),/unresolved blocking note/);
 // An open blocking note is a review that happened here too: the step reads blocked, and skipped again once the note is resolved.
 assert.ok(sentBack(m.line,'scene'));assert.deepEqual(m.state('scene'),{state:'blocked',reasons:['1 unresolved blocking note'],approved_scopes:[]});m.line.notes[0].resolved_at='now';assert.ok(!sentBack(m.line,'scene'));assert.equal(m.state('scene').state,'skipped');
 m.have[scene.asset_id]=false;assert.equal(m.state('scene').state,'skipped');assert.throws(()=>checkApproval(m.line,scene,['blocking'],m.have,{watched_entire:true,heard_audio:true}),/not been verified/);m.have[scene.asset_id]=true;
 m.decide(scene);assert.equal(m.state('scene').state,'approved');
 // A newer upload at the approved, still-marked step puts it back to skipped and disturbs nothing downstream.
 const anim=m.put('animatic');m.decide(anim);const ref=m.put('m1:reference','image/png');m.decide(ref);m.put('script','text/plain');
 assert.equal(m.state('script').state,'skipped');assert.equal(m.state('scene').state,'approved');assert.equal(m.state('animatic').state,'approved');assert.equal(m.state('m1:reference').state,'approved');
 // Withdrawing the mark on Script now sends every version registered under it back for a new version.
 m.withdraw(activeSkip(m.line,'script').id);assert.equal(m.state('script').state,'review');for(const id of ['scene','animatic']){assert.match(m.state(id).reasons.join(),/Upstream inputs changed/);assert.equal(m.state(id).state,'skipped');}
 // The mark on Animatic still stands on its own, so the reference registered under it is not disturbed until that mark is withdrawn too.
 assert.equal(m.state('m1:reference').state,'approved');m.withdraw(activeSkip(m.line,'animatic').id);assert.equal(m.state('animatic').state,'blocked');assert.equal(m.state('m1:reference').state,'blocked');assert.match(m.state('m1:reference').reasons.join(),/Upstream inputs changed/);}
// The final review is bound to the marks it was made under.
{const m=midProduction(),bare=()=>finalBinding(m.line,'export');m.line.final_cuts={manifests:[],current_manifest:null,candidates:[{id:'cand',version_id:'export',export_hash:'e',manifest_id:'man',manifest_hash:'mh',delivery_hash:'dh'}],releases:[],revocations:[]};
 const plain=bare();assert.deepEqual(plain,{candidate_id:'cand',manifest_hash:'mh',delivery_hash:'dh'});assert.deepEqual(Object.keys(plain),['candidate_id','manifest_hash','delivery_hash']);assert.equal(finalBinding(m.line,'other'),null);assert.deepEqual(finalSkips(m.line),[]);
 m.mark('music');m.mark('final');assert.deepEqual(bare(),plain,'a mark on any other step is never part of the binding');
 const ids=SKIPPABLE_ROLES.map(id=>m.mark(id));assert.deepEqual(bare().skip_ids,[...ids].sort());assert.deepEqual(finalSkips(m.line).map(s=>s.node_id),['script','scene','voice','animatic']);
 const bound=bare();assert.ok(sameFinalBinding(bound,bare())&&!sameFinalBinding(bound,plain)&&!sameFinalBinding(plain,bound)&&sameFinalBinding(plain,{...plain}));
 m.withdraw(ids[3]);assert.deepEqual(bare().skip_ids,ids.slice(0,3).sort());assert.ok(!sameFinalBinding(bound,bare()));const remark=m.mark('animatic');assert.ok(!sameFinalBinding(bound,bare())&&bare().skip_ids.includes(remark));
 m.line.speech_required=false;assert.ok(!bare().skip_ids.includes(ids[2]),'a mark on a step that is not in the plan binds nothing');for(const s of m.line.skips)s.withdrawn_at='later';assert.deepEqual(bare(),plain);}
// Once any early step is marked, the final waits until every early step is approved here or marked, so a release record can name each step that was not reviewed here.
{const m=midProduction(),wait='Approve 3D scene & camera paths here or mark it as not reviewed here';assert.ok(m.state('final').reasons.every(r=>!/or mark it/.test(r)),'a line with no mark gains no such reason');
 const ids={};for(const id of ['script','voice','animatic'])ids[id]=m.mark(id);const fin=m.finish();
 assert.equal(m.state('scene').state,'ready');assert.deepEqual(m.state('final'),{state:'blocked',reasons:[wait],approved_scopes:[]});assert.throws(()=>checkApproval(m.line,fin,m.node('final').scopes,m.have,{watched_entire:true,heard_audio:true}),/3D scene & camera paths here or mark it/);
 // Marking Scene, or approving it for real, lets the final be reviewed; every step that was not reviewed here is then one the record names.
 const scene=m.mark('scene');assert.equal(m.state('final').state,'review');assert.deepEqual(finalSkips(m.line).map(s=>s.node_id),['script','scene','voice','animatic']);m.withdraw(scene);assert.deepEqual(m.state('final').reasons,[wait]);
 m.decide(m.put('scene'));assert.equal(m.state('scene').state,'approved');assert.equal(m.state('final').state,'review');const approval=m.reviewFinal(fin);assert.equal(m.state('final').state,'approved');
 const receipt=m.release(fin);assert.ok(m.usable(receipt));assert.deepEqual(receipt.not_reviewed_here.map(x=>x.node_id),['script','voice','animatic']);assert.deepEqual(nodes(m.line).filter(x=>SKIPPABLE_ROLES.includes(x.role)&&m.state(x.id).state!=='approved').map(x=>x.id),['script','voice','animatic']);
 // A request for changes on the final can never be set aside by adding a mark and withdrawing it again. Only a fresh approval under the marks in place answers it.
 m.put('scene');assert.deepEqual(m.state('final').reasons,[wait]);assert.ok(!m.usable(receipt));const extra=m.mark('scene');assert.equal(m.state('final').state,'review');assert.equal(finalBinding(m.line,fin.id).skip_ids.length,4);
 const sentBackFinal=m.reviewFinal(fin,'changes_requested');assert.equal(m.line.decisions.at(-1).final_binding.skip_ids.length,4);assert.equal(m.state('final').state,'changes_requested');
 m.withdraw(extra);assert.deepEqual(finalBinding(m.line,fin.id).skip_ids,[ids.script,ids.voice,ids.animatic].sort());assert.deepEqual(m.state('final').reasons,[wait]);m.decide(m.line.versions.find(v=>v.id===m.line.current.scene));
 assert.deepEqual(m.state('final'),{state:'changes_requested',reasons:[],approved_scopes:[]},'the earlier approval does not come back over a later request for changes');assert.deepEqual(finalDecisionIds(m.line,fin.id),[]);assert.ok(!m.usable(receipt));
 assert.match(releaseReasons(m.line,receipt,m.state('final')).join(),/Final review receipts changed after release/);assert.ok(m.line.decisions.some(d=>d.id===approval)&&m.line.decisions.some(d=>d.id===sentBackFinal),'both decisions stay in history');
 const fresh=m.reviewFinal(fin);assert.equal(m.state('final').state,'approved');assert.deepEqual(finalDecisionIds(m.line,fin.id),[fresh]);assert.ok(!m.usable(receipt));assert.ok(m.usable(m.release(fin)));
 // An approval made under marks that have since changed never counts, and a request for changes on another export never carries over.
 const other=m.mark('scene');assert.equal(m.state('final').state,'review');m.withdraw(other);m.line.final_cuts.candidates[0].id='cand2';assert.deepEqual(m.state('final').approved_scopes,[]);assert.equal(m.state('final').state,'review');}
// What the forms say before a mark is saved or withdrawn is worked out by trying it on a copy of the line.
{const m=midProduction(),before=JSON.stringify(m.line);m.put('m1:reference','image/png');m.put('music','audio/mpeg');const saved=JSON.stringify(m.line);
 // A version added before the mark is blocked by it, so the form names it and never says the mark unlocks its step.
 assert.deepEqual(m.preview('animatic'),{withdraw:false,opens:['Two · photographic reference'],held:['Full cut · final review'],waits:[],renew:['One · photographic reference v1'],ends_final_review:false,ends_release:false});
 assert.deepEqual(m.preview('script'),{withdraw:false,opens:['3D scene & camera paths','Early voice proof','End card'],held:['Full animatic'],waits:[],renew:['Music & mix proof v2'],ends_final_review:false,ends_release:false});
 assert.equal(skipWords('Full animatic',m.preview('animatic')),'This marks Full animatic'+MARKS+'It unlocks Two · photographic reference. Still waiting on other steps: Full cut · final review. These versions were added before this mark and each will need a new version afterwards: One · photographic reference v1.');
 assert.equal(skipWords('Script',m.preview('script')),'This marks Script'+MARKS+'It unlocks 3D scene & camera paths, Early voice proof, End card. Still waiting on other steps: Full animatic. These versions were added before this mark and each will need a new version afterwards: Music & mix proof v2.');
 assert.equal(skipWords('3D scene & camera paths',m.preview('scene')),'This marks 3D scene & camera paths'+MARKS+'It unlocks no step by itself right now. Still waiting on other steps: Full animatic.');
 assert.equal(JSON.stringify(m.line),saved,'a preview changes nothing');assert.notEqual(saved,before);assert.ok(!('skips' in m.line));
 const a=m.mark('animatic');assert.match(m.state('m1:reference').reasons.join(),/Upstream inputs changed/);assert.equal(m.state('m2:reference').state,'ready');const under=m.put('m2:reference','image/png');
 // Withdrawing names the versions registered under the mark and the steps that wait again. The version added before the mark matches its input again.
 assert.deepEqual(m.preview('animatic'),{withdraw:true,opens:[],held:[],waits:['One · photographic reference','Full cut · final review'],renew:['Two · photographic reference v'+under.number],ends_final_review:false,ends_release:false});
 assert.equal(skipWords('Full animatic',m.preview('animatic')),'Withdrawing puts Full animatic back in line for review here. These steps wait on it again until it is approved here or marked again: One · photographic reference, Full cut · final review. These versions were registered under this mark and each will need a new version: Two · photographic reference v'+under.number+'. Work built on them waits until then.');
 m.withdraw(a);assert.deepEqual(m.state('m1:reference').reasons,['Approve Full animatic']);assert.match(m.state('m2:reference').reasons.join(),/Upstream inputs changed/);
 // With nothing registered under a mark and no final review on record, the withdraw form says nothing needs a new version. Long lists are cut short.
 const s=m.mark('script');assert.equal(m.state('music').state,'blocked');m.withdraw(s);const s2=m.mark('scene');assert.equal(skipWords('3D scene & camera paths',m.preview('scene')),'Withdrawing puts 3D scene & camera paths back in line for review here. These steps wait on it again until it is approved here or marked again: Full animatic. No current version was registered under this mark, so nothing needs a new version.');assert.ok(s2);
 assert.equal(skipWords('X',{withdraw:false,opens:['a','b','c','d','e','f','g','h'],held:[],waits:[],renew:[],ends_final_review:false,ends_release:true}),'This marks X'+MARKS+'It unlocks a, b, c, d, e, f and 2 more. This also ends the current private release. A new one will have to be recorded.');}
// With every early step marked and the final approved and released, changing any mark ends that review and its release, and the forms say so.
{const m=midProduction(),ids=Object.fromEntries(SKIPPABLE_ROLES.map(id=>[id,m.mark(id)])),fin=m.finish();m.reviewFinal(fin);const receipt=m.release(fin);assert.equal(m.state('final').state,'approved');assert.ok(m.usable(receipt));
 assert.deepEqual(m.preview('scene'),{withdraw:true,opens:[],held:[],waits:['Full cut · final review'],renew:[],ends_final_review:true,ends_release:true});
 assert.equal(skipWords('3D scene & camera paths',m.preview('scene')),'Withdrawing puts 3D scene & camera paths back in line for review here. These steps wait on it again until it is approved here or marked again: Full cut · final review. This also ends the final review on record and its private release. The final cut will need a fresh review.');
 assert.deepEqual(m.preview('voice'),{withdraw:true,opens:[],held:[],waits:['Full cut · final review'],renew:['One · native clip v'+m.line.versions.find(v=>v.id===m.line.current['m1:clip']).number,'Two · native clip v'+m.line.versions.find(v=>v.id===m.line.current['m2:clip']).number],ends_final_review:true,ends_release:true});
 m.withdraw(ids.scene);assert.equal(m.state('animatic').state,'skipped');assert.equal(m.state('final').state,'blocked');assert.ok(!m.usable(receipt));assert.ok(nodes(m.line).every(x=>!/Upstream inputs changed/.test(m.state(x.id).reasons.join())),'no version needs a new version, and the final review still ended');
 // Marking a step while a final review is on record ends that review too.
 const p=m.preview('scene');assert.deepEqual({withdraw:p.withdraw,opens:p.opens,ends_final_review:p.ends_final_review},{withdraw:false,opens:['Full cut · final review'],ends_final_review:false});
 const back=m.mark('scene');assert.notEqual(back,ids.scene);assert.equal(m.state('final').state,'review');m.reviewFinal(fin);assert.equal(m.state('final').state,'approved');m.put('scene');m.decide(m.line.versions.find(v=>v.id===m.line.current.scene));assert.equal(m.state('scene').state,'approved');
 // Scene is now approved here with its mark still in place. Withdrawing that mark locks nothing and still ends the final review.
 assert.deepEqual(m.preview('scene'),{withdraw:true,opens:[],held:[],waits:[],renew:[],ends_final_review:true,ends_release:false});
 const named=finalSkips(m.line).map(s=>({node_id:s.node_id,title:m.node(s.node_id).title})),approvedNow=x=>m.state(x.node_id).state==='approved';
 assert.equal(notReviewedWords(named,approvedNow),'Not reviewed here: Script, Early voice proof, Full animatic. Marked as not reviewed here, then approved here with the mark still in place: 3D scene & camera paths.');
 assert.equal(notReviewedWords(named,()=>false),'Not reviewed here: Script, 3D scene & camera paths, Early voice proof, Full animatic.');assert.equal(notReviewedWords(named.slice(0,1),()=>true),'Marked as not reviewed here, then approved here with the mark still in place: Script.');assert.equal(notReviewedWords([],()=>true),'');}
console.log('PASS: not reviewed here: a line without marks is untouched; only Script, Scene, Voice and Animatic can carry a mark; a mark unlocks dependents, stands on its own, is never an approval and adds no approved criteria; a real approval at a marked step keeps that step\'s own rules; changes requested or an open blocking note at a marked step outrank the mark; the input token is constant under an active mark and changes on withdrawal; withdrawing re-locks dependents and blocks work registered under the mark; the final binding carries active marks; once a step is marked the final waits until every early step is approved or marked; a request for changes on the final survives any change of marks; the preview names what opens, what waits, which versions need a new version and when the final review ends; a marked step approved since is worded apart');
