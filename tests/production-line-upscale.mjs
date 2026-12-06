// Upscaled finals and narration-only end cards.
// His standing rule Upscaled finals waives the native 1080p take for the shots it names. There a clip's final may be his approved 480p draft upscaled, offered
// with the claim the measuring script writes, and one tap of his on the review page approves each one he leaves ticked. At a face shot the face is held to
// 40 dB of a plain Lanczos scale of his approved frames. An end card whose picture is the current one frame for frame, with only the narration new, is
// exempt from the still self-check. Pure and local, plus the measuring script run on synthetic clips where ffmpeg is installed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const model=await importTs('lib/production-line/model.ts'),G=await importTs('lib/production-line/gate.ts'),C=await importTs('lib/production-line/candidates.ts'),R=await importTs('lib/production-line/rules.ts'),U=await importTs('lib/production-line/upscale-finals.ts');
const T0=Date.parse('2026-10-22T12:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),PROJECT='upscale-synthetic',BY='synthetic-owner';
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','frame'].includes(role)?'image/png':'video/mp4';
const uuidOf=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const job=(n,model='seedance_2_5')=>({provider:'higgsfield',account_ref:'mcp',job_id:'job-'+n,model,submitted_at:iso(T0-900000),charge:{amount_minor:4,scale:0,unit:'HF'},historic:false});
const UPSCALER='topaz_video_upscale';

// A commercial on Frames with three shots. Every still and every clip's 480p draft is approved; the waiver covers S1 and S2, and S2 is a face shot.
function world({rule=true}={}){
 const line=model.seedLine(PROJECT,'Synthetic owner');line.revision=50;line.plan_version=2;line.candidates={};line.frames={moved_at:iso(T0-9900000),moved_by:'synthetic'};
 line.shots=['S1','S2','S3'].map(id=>({id,title:'Shot '+id}));
 const have={},node=id=>model.nodes(line).find(x=>x.id===id);let n=0,clock=T0-7200000;
 const uuid=()=>uuidOf(++n);
 const put=(id,{hash,tier=null,relay=true,model:m,claims,duration=5000,inputs=[]}={})=>{const role=node(id).role,mime=media(role),timed=/^(video|audio)\//.test(mime);
  const v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash:hash||sha('bytes '+(++n)),size:100,mime,duration_ms:timed?duration:null,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=1000),created_by:relay?'synthetic-session':'synthetic'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;
  line.candidates[v.id]=relay?{via:'relay',produced_by:'synthetic-session',tier,inputs,job:role==='clip'||role==='endcard'?job(n,m):null,unlocks:[],checks:[{name:'gemini',result:'PASS, no critical issue',could_perceive:'picture and sound via Gemini',could_not_perceive:'nothing named',advisory:true}],addresses_note_ids:[],open_questions:[],bought_before_approval:false,withdrawn_at:null,...(claims?{claims}:{})}:{via:'owner',tier,withdrawn_at:null};return v;};
 const decide=(v,decision='approved')=>{const timed=/^(video|audio)\//.test(v.mime),scopes=node(v.node_id).scopes;if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:timed,heard_audio:timed});
  line.decisions.push({id:uuid(),version_id:v.id,hash:v.hash,decision,scopes,note:decision==='approved'?'':'SYNTHETIC change',actor:'synthetic',created_at:iso(clock+=1000),watched_entire:timed,heard_audio:timed,input_versions:{...v.input_versions}});};
 decide(put('script'));decide(put('voice'));
 const drafts={};
 for(const s of line.shots){decide(put(s.id+':frame',{relay:false}));decide(put(s.id+':reference'));drafts[s.id]=put(s.id+':clip',{tier:'draft'});decide(drafts[s.id]);}
 if(rule){const after=R.rulesAfter(line,{upscale_finals:{on:true,shots:['S1','S2'],face_shots:['S2']}},iso(clock+=1000),BY);assert.deepEqual(after.errors,[]);line.rules=after.rules;}
 const claim=(shot,final,{face,start=0,end=5000}={})=>({from_draft_sha256:drafts[shot].hash,window:{start_ms:start,end_ms:end},window_sha256:sha('window '+shot),raw_sha256:sha('raw '+shot),final_sha256:final,...(face===undefined?{}:{face:{mask_sha256:sha('mask'),method:'lanczos',psnr_milli_db:face}})});
 // An upscaled final as a session offers it: tier final, the upscale job, the draft as its input, and the claim for those exact bytes.
 const upscale=(shot,opts={})=>{const hash=sha('final '+shot+' '+(++n));return put(shot+':clip',{hash,tier:'final',model:UPSCALER,inputs:[{node_id:shot+':clip',sha256:drafts[shot].hash}],claims:{upscale:claim(shot,hash,opts),...(opts.likeness?{likeness:opts.likeness}:{})},duration:opts.duration??(opts.end??5000)-(opts.start??0)});};
 const state=id=>model.statusFor(line,id,have);
 const snapshot=()=>({mode:'pilot',rollout:{project_id:PROJECT,stage:'review',ceiling:'review',default_stage:'disabled',validation:false,revision:3,updated_at:iso(T0-7200000),storage:'ready'},line,steps:model.nodes(line).map(x=>({...x,...model.statusFor(line,x.id,have)})),server_time:iso(clock+5000)});
 return {line,have,node,put,decide,drafts,claim,upscale,state,snapshot,uuid,get clock(){return clock;}};
}
const cand=(line,id)=>line.candidates[id];
const offered=v=>({sha256:v.hash,duration_ms:v.duration_ms});

// 1. Take 3: off for a new commercial; on, it names the shots it covers and the face shots among them, and reads back exactly.
{
 const w=world({rule:false});
 assert.equal(R.STANDING_RULES.upscale_finals,false);assert.equal(R.rulesOf(w.line),null);
 const all=R.rulesAfter(w.line,{upscale_finals:{on:true}},iso(T0),BY);assert.deepEqual(all.errors,[]);assert.deepEqual(all.rules.upscale_finals,{shots:['S1','S2','S3'],face_shots:[],set_at:iso(T0),set_by:BY},'with no shots named it covers every shot');
 const some=R.rulesAfter(w.line,{upscale_finals:{on:true,shots:['S1','S2'],face_shots:['S2']}},iso(T0),BY);assert.deepEqual(some.rules.upscale_finals.shots,['S1','S2']);assert.deepEqual(some.rules.upscale_finals.face_shots,['S2']);
 assert.match(R.rulesAfter(w.line,{upscale_finals:{on:true,shots:['S1'],face_shots:['S2']}},iso(T0),BY).errors.join(' '),/a face shot must be one the waiver covers/);
 assert.match(R.rulesAfter(w.line,{upscale_finals:{on:true,shots:['S9']}},iso(T0),BY).errors.join(' '),/name shots of this commercial/);
 assert.match(R.rulesAfter(w.line,{upscale_finals:{on:true,shots:[]}},iso(T0),BY).errors.join(' '),/at least one shot/);
 w.line.rules=some.rules;assert.deepEqual(R.rulesOf(w.line).upscale_finals,some.rules.upscale_finals);
 const off=R.rulesAfter(w.line,{upscale_finals:{on:false}},iso(T0+1000),BY);assert.equal(off.rules,null,'turned off, the key goes');
 assert.match(R.rulesPreview(w.line,{upscale_finals:{on:true,shots:['S1'],face_shots:['S1']}}).map(p=>p.sentence).join(' '),/upscaled 1080p final is taken for .*plain scale/);
 // Read strictly: any other key, a face shot it does not cover, or an empty list is no rule at all.
 const stamp={set_at:iso(T0),set_by:BY};
 for(const bad of [{shots:['S1'],face_shots:['S2'],...stamp},{shots:[],face_shots:[],...stamp},{shots:['S1'],face_shots:[],...stamp,extra:1},{shots:['S1','S1'],face_shots:[],...stamp},{shots:['S1'],...stamp}])
  assert.equal(R.rulesUnread({rules:{upscale_finals:bad}}),true,JSON.stringify(bad));
 // The gate carries it as shots, face shots and since; any other shape refuses the whole gate's rules.
 w.line.rules=some.rules;const gate=G.gateFor(w.snapshot(),iso(T0+5000));assert.deepEqual(gate.rules.upscale_finals,{shots:['S1','S2'],face_shots:['S2'],since:iso(T0)});
 console.log('PASS: Upscaled finals is off for a new commercial; on, it covers the shots he names (every shot when he names none) with the face shots among them, is read back exactly, refuses any other shape, and reaches the gate as shots, face shots and since');
}

// 2. The claims: read exactly, and held to the file and the line by the server's refusals.
{
 const w=world(),f1=w.upscale('S1');
 const base={via:'relay',produced_by:'s',tier:'final',inputs:[{node_id:'S1:clip',sha256:w.drafts.S1.hash}],job:job(1,UPSCALER),unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null};
 const good=C.validateCandidate({...base,claims:{upscale:w.claim('S1',f1.hash)}});assert.deepEqual(good.errors,[]);assert.deepEqual(good.candidate.claims.upscale,w.claim('S1',f1.hash));
 for(const [bad,why] of [[{...w.claim('S1',f1.hash),window:{start_ms:5000,end_ms:5000}},/end_ms comes after/],[{...w.claim('S1',f1.hash),face:{mask_sha256:sha('m'),method:'bicubic',psnr_milli_db:41000}},/lanczos/],[{...w.claim('S1',f1.hash),extra:1},/claims\.upscale/],[{...w.claim('S1',f1.hash),final_sha256:'nope'},/final_sha256/]])
  assert.match(C.validateCandidate({...base,claims:{upscale:bad}}).errors.join(' '),why);
 const ao={target:{version_id:uuidOf(1),sha256:sha('a')},now_sha256:sha('b'),frames:72,picture_sha256:sha('c')};
 assert.deepEqual(C.validateCandidate({...base,tier:null,inputs:[],claims:{audio_only:ao}}).errors,[]);
 assert.match(C.validateCandidate({...base,tier:null,inputs:[],claims:{audio_only:{...ao,frames:0}}}).errors.join(' '),/at least one frame/);
 // The refusals, at the server's own placement check.
 const R1=(id,c,o)=>C.mediaClaimRefusals(w.line,id,c,o);
 assert.deepEqual(R1('S1:clip',cand(w.line,f1.id),offered(f1)),[],'a final the waiver covers, with its claim, is placed');
 assert.match(R1('S3:clip',{...cand(w.line,f1.id)},offered(f1)).join(' '),/has not waived the native-take rule for Shot S3/);
 assert.match(R1('S1:clip',{...cand(w.line,f1.id),claims:{}},offered(f1)).join(' '),/carries its upscale claim/);
 assert.match(R1('S1:clip',cand(w.line,f1.id),{...offered(f1),sha256:sha('other')}).join(' '),/measured on another file/);
 assert.match(R1('S1:clip',{...cand(w.line,f1.id),inputs:[{node_id:'S1:clip',sha256:sha('other draft')}]},offered(f1)).join(' '),/names another draft/);
 assert.match(R1('S1:clip',{...cand(w.line,f1.id),claims:{upscale:w.claim('S1',f1.hash,{start:1000,end:5200})}},{...offered(f1),duration_ms:4200}).join(' '),/runs past the end of the draft/);
 assert.match(R1('S1:clip',cand(w.line,f1.id),{...offered(f1),duration_ms:3000}).join(' '),/same length to within a frame/);
 assert.deepEqual(R1('S1:clip',cand(w.line,f1.id),{...offered(f1),duration_ms:5040}),[],'within a frame is the same length');
 const f2=w.upscale('S2'),f2c=cand(w.line,f2.id);
 assert.match(R1('S2:clip',f2c,offered(f2)).join(' '),/face shot under his waiver/);
 assert.match(R1('S2:clip',{...f2c,claims:{upscale:w.claim('S2',f2.hash,{face:39999})}},offered(f2)).join(' '),/40\.0 dB from a plain scale|under the 40 dB floor/);
 assert.deepEqual(R1('S2:clip',{...f2c,claims:{upscale:w.claim('S2',f2.hash,{face:40000})}},offered(f2)),[],'40 dB is at the floor');
 assert.deepEqual(R1('S1:clip',{...cand(w.line,f1.id),job:job(9),claims:{}},offered(f1)),[],'a native final carries no claim and needs none');
 assert.match(R1('S1:clip',{...cand(w.line,f1.id),tier:'draft'},offered(f1)).join(' '),/goes only with a clip's 1080p final/);
 // A narration-only end card names the end card on the page now and the file offered.
 const card=w.put('endcard',{relay:false});w.decide(card);const now={via:'relay',produced_by:'s',tier:null,inputs:[],job:job(7,'elevenlabs_v3'),unlocks:[],checks:[],addresses_note_ids:[],open_questions:[]},bytes=sha('new card');
 const said={target:{version_id:card.id,sha256:card.hash},now_sha256:bytes,frames:72,picture_sha256:sha('frames')};
 assert.deepEqual(R1('endcard',{...now,claims:{audio_only:said}},{sha256:bytes}),[]);assert.equal(C.narrationOnly(w.line,'endcard',{...now,claims:{audio_only:said}},bytes),true);
 assert.match(R1('endcard',{...now,claims:{audio_only:{...said,target:{version_id:card.id,sha256:sha('older')}}}},{sha256:bytes}).join(' '),/names the end card's current version/);
 assert.match(R1('endcard',{...now,claims:{audio_only:said}},{sha256:sha('else')}).join(' '),/measured on another file/);
 assert.equal(C.narrationOnly(w.line,'endcard',{...now,claims:{audio_only:said}},sha('else')),false,'a claim that fails is no exemption');
 assert.match(R1('S1:clip',{...cand(w.line,f1.id),claims:{upscale:w.claim('S1',f1.hash),audio_only:said}},offered(f1)).join(' '),/at the end card only/);
 console.log('PASS: the upscale and narration-only claims are read exactly; a final is placed only where the waiver covers its shot, with its claim naming its draft, its bytes and a window it runs to within a frame, and at a face shot with the face at 40 dB or closer; a narration-only end card names the current end card and the offered bytes, or it is no exemption');
}

// 3. The card and his one tap.
{
 const w=world(),f1=w.upscale('S1',{start:250,end:4250}),f2=w.upscale('S2',{face:41250,likeness:{people:[{name:'Morgan Hale',scores:[850,820,870]}]}});
 // S3 is outside the waiver: the server would never place an upscaled final there, so it is put here by hand to show the card passes it over.
 w.upscale('S3');
 assert.equal(w.state('S1:clip').state,'review');
 const list=U.acceptableUpscales(w.line,w.have);
 assert.deepEqual(list.map(a=>a.step),['S1:clip','S2:clip']);
 assert.deepEqual({...list[0],checks:undefined},{step:'S1:clip',title:'Shot S1',shot_id:'S1',version_id:f1.id,number:2,sha256:f1.hash,duration_ms:4000,draft:{version_id:w.drafts.S1.id,number:1},window:{start_ms:250,end_ms:4250},job:{provider:'higgsfield',model:UPSCALER,job_id:list[0].job.job_id,charge:{amount_minor:4,scale:0,unit:'HF'}},face:null,likeness:null,checks:undefined});
 assert.deepEqual(list[1].face,{psnr_milli_db:41250});assert.deepEqual(list[1].likeness,{people:[{name:'Morgan Hale',scores:[850,820,870]}]});assert.deepEqual(list[1].checks,[{name:'gemini',result:'PASS, no critical issue'}]);
 // A pick out of date approves nothing.
 const before=w.line.decisions.length,pick=a=>({step:a.step,version_id:a.version_id,sha256:a.sha256});
 assert.throws(()=>U.acceptUpscales(w.line,w.have,[{...pick(list[0]),sha256:sha('other')}],BY,iso(T0+10000),'ev-1'),/changed since the page showed it/);
 assert.throws(()=>U.acceptUpscales(w.line,w.have,[pick(list[0]),pick(list[0])],BY,iso(T0+10000),'ev-1'),/named once/);
 assert.throws(()=>U.acceptUpscales(w.line,w.have,[{step:'S3:clip',version_id:w.line.current['S3:clip'],sha256:sha('x')}],BY,iso(T0+10000),'ev-1'),/no upscaled final to approve at S3:clip/);
 assert.throws(()=>U.acceptUpscales(w.line,w.have,[],BY,iso(T0+10000),'ev-1'),/Tick at least one/);
 assert.equal(w.line.decisions.length,before,'nothing written by a refused tap');
 // He unticks S2: only S1 is approved, under the waiver, with no claim he watched or heard it. S2 stays open for him.
 const done=U.acceptUpscales(w.line,w.have,[pick(list[0])],BY,iso(T0+10000),'ev-2');
 assert.equal(done.length,1);const d=done[0].decision;
 assert.deepEqual({decision:d.decision,scopes:d.scopes,watched:d.watched_entire,heard:d.heard_audio,accepted:d.accepted,version:d.version_id,hash:d.hash},{decision:'approved',scopes:w.node('S1:clip').scopes,watched:false,heard:false,accepted:{rule:'upscale_finals',rule_set_at:R.rulesOf(w.line).upscale_finals.set_at,draft_version_id:w.drafts.S1.id},version:f1.id,hash:f1.hash});
 assert.equal(w.state('S1:clip').state,'approved');assert.equal(w.state('S2:clip').state,'review');
 const gate=G.gateFor(w.snapshot(),iso(T0+20000)),s1=gate.steps.find(s=>s.id==='S1:clip');assert.equal(s1.state,'approved');assert.equal(s1.approved_sha256,f1.hash);
 assert.deepEqual(U.acceptableUpscales(w.line,w.have).map(a=>a.step),['S2:clip'],'an approved final leaves the card');
 // Turned off, the card is empty and the tap refused.
 const s2=U.acceptableUpscales(w.line,w.have)[0];w.line.rules=R.rulesAfter(w.line,{upscale_finals:{on:false}},iso(T0+30000),BY).rules??undefined;if(!w.line.rules)delete w.line.rules;
 assert.deepEqual(U.acceptableUpscales(w.line,w.have),[]);assert.throws(()=>U.acceptUpscales(w.line,w.have,[pick(s2)],BY,iso(T0+40000),'ev-3'),/Upscaled finals is off now/);
 console.log('PASS: the card lists each upscaled final the waiver covers, with its draft, window, job and charge, and at a face shot the face figure and the likeness panel; one tap approves each he leaves ticked under the waiver with no claim he watched it, the gate reads it approved, and an unticked final stays open; a stale, repeated or empty pick, or the rule turned off, approves nothing');
}

// 4. What keeps a final off the card: anything he said on it, a face under the floor, a draft that no longer stands, the draft cut rule, a native final.
{
 const pass=(label,setup)=>{const w=world();const v=setup(w);assert.ok(!U.acceptableUpscales(w.line,w.have).some(a=>a.version_id===v.id),label);};
 pass('a final he sent back',w=>{const v=w.upscale('S1');w.decide(v,'changes_requested');return v;});
 pass('a face under 40 dB',w=>w.upscale('S2',{face:38000}));
 pass('a face shot with no face figure',w=>w.upscale('S2'));
 pass('a native final',w=>{const v=w.upscale('S1');w.line.candidates[v.id].job=job(99);return v;});
 pass('a withdrawn final',w=>{const v=w.upscale('S1');w.line.candidates[v.id].withdrawn_at=iso(T0);return v;});
 pass('a final whose bytes are not stored',w=>{const v=w.upscale('S1');w.have[v.asset_id]=false;return v;});
 pass('a claim naming a draft that is not the one approved',w=>{const v=w.upscale('S1');w.line.candidates[v.id].claims.upscale.from_draft_sha256=sha('elsewhere');return v;});
 // The draft cut rule can no longer be turned on (2026-10-27); a record from before holds it, and its cut still waiting keeps a final off the card.
 pass('the draft cut rule on and its cut not approved',w=>{w.line.rules={...(w.line.rules||{}),draft_cut:{set_at:iso(T0),set_by:BY}};return w.upscale('S1');});
 console.log('PASS: a final he sent back, a face under the floor or missing its figure at a face shot, a native take, a withdrawn or unstored file, a claim naming another draft, or a draft cut still waiting keeps a final off the card');
}

// 6. The measuring script runs as a command however node was handed its path. On Windows process.argv[1] is C:\\...\\measure.mjs, and a
// guard that built a file URL from it by hand, or looked for '/measure.mjs' at its end, never ran main: every command printed nothing and exited 0. Its
// guard now compares the two real paths, as tsdpl.mjs does. Here help is run by its own path, through a link of another name (the same mismatch of the two
// paths a Mac can make) and by a relative path from its folder: each prints the usage and exits 2. No script under scripts/ guards its main the old way.
{
 const script=path.resolve('scripts/production-line/measure.mjs'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-entry-')),link=path.join(dir,'measuring-link.mjs');
 const said=r=>({status:r.status,first:String(r.stderr).split('\n')[0]}),want={status:2,first:'Name picture, upscale or frame.'};
 try{
  fs.symlinkSync(script,link);
  for(const [why,r] of [['its own path',spawnSync(process.execPath,[script,'help'],{encoding:'utf8'})],['a link of another name',spawnSync(process.execPath,[link,'help'],{encoding:'utf8'})],['a relative path',spawnSync(process.execPath,['measure.mjs','help'],{encoding:'utf8',cwd:path.dirname(script)})]]){
   assert.deepEqual(said(r),want,'measure.mjs help by '+why+' · exit '+r.status+' · '+String(r.stdout)+String(r.stderr));
   assert.match(String(r.stderr),/^measure: the figures behind tsdpl offer --picture-of and --upscale\./m,'measure.mjs help by '+why+' prints its usage');
  }
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
 const scripts=[];(function walk(at){for(const e of fs.readdirSync(at,{withFileTypes:true})){const f=path.join(at,e.name);if(e.isDirectory()&&e.name!=='node_modules')walk(f);else if(/\.m?js$/.test(e.name))scripts.push(f);}})(path.resolve('scripts'));
 for(const file of scripts){const source=fs.readFileSync(file,'utf8'),rel=path.relative(process.cwd(),file);
  assert.doesNotMatch(source,/'file:\/\/'\s*\+\s*process\.argv\[1\]|process\.argv\[1\]\??\.endsWith\(/,rel+' guards its main by a path form that only a Mac gives');
  if(rel.startsWith(path.join('scripts','production-line'))&&/process\.argv\[1\]/.test(source))assert.match(source,/fs\.realpathSync\(process\.argv\[1\]\)===fs\.realpathSync\((?:fileURLToPath\(import\.meta\.url\)|self)\)/,rel+' compares the real paths to know it is the command');}
 console.log('PASS: measure.mjs help prints its usage and exits 2 by its own path, through a link of another name and by a relative path, and no script under scripts/ guards its main by a path form only a Mac gives ('+scripts.length+' scripts read)');
}

// 5. The measuring script on synthetic clips: the picture of an end card with new narration, and an upscale with its face figure. Where ffmpeg is installed.
{
 const ff=spawnSync('ffmpeg',['-version']);
 if(ff.error||ff.status!==0)console.log('SKIP: ffmpeg is not installed here, so measure.mjs is not run');
 else{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-measure-')),at=name=>path.join(dir,name),ffm=args=>{const r=spawnSync('ffmpeg',['-v','error','-y',...args]);assert.equal(r.status,0,String(r.stderr));};
  const script=path.resolve('scripts/production-line/measure.mjs'),measure=args=>spawnSync(process.execPath,[script,...args],{encoding:'utf8'});
  try{
   ffm(['-f','lavfi','-i','testsrc2=size=854x480:rate=24:duration=3','-c:v','libx264','-pix_fmt','yuv420p',at('draft.mp4')]);
   ffm(['-ss','0.5','-to','2.5','-i',at('draft.mp4'),'-vf','scale=1920:1080:flags=lanczos','-c:v','libx264','-crf','12','-pix_fmt','yuv420p',at('final.mp4')]);
   ffm(['-f','lavfi','-i','testsrc2=size=640x360:rate=24:duration=2','-f','lavfi','-i','sine=frequency=330:duration=2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',at('card1.mp4')]);
   ffm(['-i',at('card1.mp4'),'-f','lavfi','-i','sine=frequency=550:duration=2','-map','0:v','-map','1:a','-c:v','copy','-c:a','aac','-shortest',at('card2.mp4')]);
   ffm(['-i',at('card1.mp4'),'-f','lavfi','-i','sine=frequency=550:duration=2','-map','0:v','-map','1:a','-c:v','libx264','-crf','35','-c:a','aac','-shortest',at('card3.mp4')]);
   const id=uuidOf(42),bytes=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
   let r=measure(['picture',at('card2.mp4'),'--was',at('card1.mp4'),'--version',id,'--out',at('pic.json')]);assert.equal(r.status,0,r.stderr);
   const pic=JSON.parse(fs.readFileSync(at('pic.json'),'utf8'));assert.deepEqual(pic.target,{version_id:id,sha256:bytes(at('card1.mp4'))});assert.equal(pic.now_sha256,bytes(at('card2.mp4')));assert.equal(pic.frames,48);
   r=measure(['picture',at('card3.mp4'),'--was',at('card1.mp4'),'--version',id,'--out',at('pic3.json')]);assert.equal(r.status,3);assert.match(r.stderr,/picture differs at frame/);assert.ok(!fs.existsSync(at('pic3.json')),'nothing written on a refusal');
   r=measure(['upscale',at('final.mp4'),'--draft',at('draft.mp4'),'--raw',at('final.mp4'),'--start','500','--end','2500','--face-box','760,340,400,400','--out',at('up.json')]);assert.equal(r.status,0,r.stderr);
   const up=JSON.parse(fs.readFileSync(at('up.json'),'utf8'));assert.equal(up.from_draft_sha256,bytes(at('draft.mp4')));assert.equal(up.final_sha256,bytes(at('final.mp4')));assert.deepEqual(up.window,{start_ms:500,end_ms:2500});
   assert.ok(up.face.psnr_milli_db>=35000&&up.face.psnr_milli_db<=100000,'a plain Lanczos scale re-encoded sits near itself: '+up.face.psnr_milli_db);
   // The claims it writes are the claims the Site reads.
   const parsed=C.validateCandidate({via:'relay',produced_by:'s',tier:'final',inputs:[{node_id:'S1:clip',sha256:up.from_draft_sha256}],job:job(1,UPSCALER),unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,claims:{upscale:up}});assert.deepEqual(parsed.errors,[]);
   assert.deepEqual(C.validateCandidate({via:'relay',produced_by:'s',tier:null,inputs:[],job:job(1),unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,claims:{audio_only:pic}}).errors,[]);
   r=measure(['upscale',at('final.mp4'),'--draft',at('draft.mp4'),'--raw',at('final.mp4'),'--start','0','--end','2900','--out',at('up2.json')]);assert.equal(r.status,3);assert.match(r.stderr,/Trim the final to the window/);
   r=measure(['upscale',at('final.mp4'),'--draft',at('draft.mp4'),'--raw',at('final.mp4'),'--start','1500','--end','3500','--out',at('up3.json')]);assert.equal(r.status,3);assert.match(r.stderr,/runs past the end of the draft/);
   r=measure(['picture',at('card2.mp4'),'--was',at('card1.mp4'),'--version','v3','--out',at('pic4.json')]);assert.equal(r.status,2);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
  console.log('PASS: measure.mjs writes the narration-only claim only when every frame of the picture is the old one\'s, and the upscale claim with the draft, window, raw and final hashes and the face figure; a re-encoded picture, a final longer or shorter than its window, or a window past the draft writes nothing; what it writes is what the Site reads');
 }
}
