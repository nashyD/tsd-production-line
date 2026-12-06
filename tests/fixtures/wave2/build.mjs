// Three commercials shaped like the three live lines, built through the application's own rules so every state in them is a state the application gives.
// pilot: a finished pilot with history. stills: every still approved and the clips waiting on the owner. mid: in the middle of production, with a hold and a cap.
// The builder is deterministic: fixed ids, a fixed clock and hashes of fixed words, so `node tests/fixtures/wave2/build.mjs --check` rebuilds each snapshot to the same bytes.
//
// THE GOLDEN GATES (<name>.gate.r19.json) were written once, by `--capture`, from the rules as they stood at commit 9e6daa8 (release 19, before any release 20 edit).
// They are what tests/production-line-inflight.mjs holds gateFor to. Never write them again from later rules: `--capture` refuses while a golden file is there.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {importTs} from '../../../scripts/production-line/load-ts.mjs';
export const HERE=path.dirname(fileURLToPath(import.meta.url));
export const FIXTURES=['pilot','stills','mid'];
const lib=name=>importTs(path.join(HERE,'../../../lib/production-line',name));
const T0=Date.parse('2026-10-08T12:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex');
const media=role=>role==='script'?'text/markdown':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';
const HF=(amount_minor)=>({amount_minor,scale:2,unit:'HF'});

function world(model,project,owner,shots,speech=true){
 const line=model.seedLine(project,owner);line.speech_required=speech;line.plan_version=2;line.shots=shots;line.candidates={};
 const have={};let n=0,clock=T0-36*3600000;
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0'),tick=(ms=60000)=>iso(clock+=ms),save=()=>{line.revision++;line.updated_at=iso(clock);};
 const job=(id,minor,more={})=>({provider:'higgsfield',account_ref:'main credits workspace',job_id:id,model:'gpt-image-2.5',submitted_at:iso(clock-90000),charge:HF(minor),historic:false,...more});
 // made: the job a session reported, true for a session's file with no job, or nothing for the owner's own upload.
 const put=(id,made=null,more={})=>{
  const role=node(id).role,mime=media(role),v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+String(++n).padStart(4,'0'),name:id.replace(':','-')+'-v'+(line.versions.filter(x=>x.node_id===id).length+1)+(mime==='image/png'?'.png':mime==='video/mp4'?'.mp4':mime==='audio/mpeg'?'.mp3':'.md'),hash:sha(project+' bytes '+(++n)),size:1000+n,mime,duration_ms:/^(image|text)/.test(mime)?null:6000,input_versions:model.dependencies(line,node(id)),created_at:tick(),created_by:'account-owner'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;
  line.candidates[v.id]=made?{via:'relay',produced_by:'claude-code session',tier:more.tier??null,inputs:more.inputs||[],job:made===true?null:made,unlocks:more.unlocks||[],checks:more.checks||[],addresses_note_ids:more.addresses||[],open_questions:more.questions||[],gate_seen:{line_revision:line.revision,plan_version:line.plan_version,checked_at:iso(clock-30000)},bought_before_approval:more.early===true,withdrawn_at:null}:{via:'owner',tier:more.tier??null,withdrawn_at:null};
  save();return v;
 };
 const decide=(v,decision='approved',note='',scopes=node(v.node_id).scopes)=>{
  if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});
  const d={id:uuid(),version_id:v.id,hash:v.hash,decision,scopes,note,actor:'account-owner',created_at:tick(),watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}};line.decisions.push(d);save();return d;
 };
 const note=(v,text,patch={})=>{const x={id:uuid(),node_id:v.node_id,version_id:v.id,text,blocking:true,start_ms:null,end_ms:null,x:null,y:null,created_by:'account-owner',created_at:tick(),resolved_at:null,resolved_by:null,resolution:null,...patch};line.notes.push(x);save();return x;};
 const resolve=(x,words)=>{Object.assign(x,{resolved_at:tick(),resolved_by:'account-owner',resolution:words});save();};
 const mark=(id,reason)=>{(line.skips??=[]).push({id:uuid(),node_id:id,reason,created_by:'account-owner',created_at:tick(),withdrawn_at:null});save();};
 const hold=(steps,reason,more={})=>{const h={id:uuid(),steps,reason,set_at:tick(),set_by:'account-owner',lifted_at:null,...more};(line.holds??=[]).push(h);save();return h;};
 const cap=(steps,minor,words,more={})=>{const a={id:uuid(),steps,cap:HF(minor),attempts:null,words,set_at:tick(),set_by:'account-owner',ended_at:null,...more};(line.allocations??=[]).push(a);save();return a;};
 const withdraw=v=>{line.candidates[v.id].withdrawn_at=tick();save();};
 const snapshot=()=>({mode:'pilot',rollout:{project_id:project,stage:'review',ceiling:'review',default_stage:'disabled',validation:false,revision:4,updated_at:iso(T0-40*3600000),storage:'ready'},line,
  steps:model.nodes(line).map(x=>{const skip=model.activeSkip(line,x.id);return {...x,...model.statusFor(line,x.id,have),...(skip?{skip:{id:skip.id,reason:skip.reason,created_by:skip.created_by,created_at:skip.created_at}}:{})};}),
  assets:Object.keys(have).map(id=>({id,available:true})),server_time:iso(T0)});
 return {line,have,node,put,decide,note,resolve,mark,hold,cap,withdraw,job,tick,snapshot,get clock(){return clock;}};
}

// A pilot with history: every step reviewed here, a script sent back and corrected, a still sent back with a pin and retaken, drafts and finals, a withdrawn file,
// an approval taken back and given again, a lifted hold, an ended cap, work made before the loop, a receipt that confirms a charge, and an approved full line short of the final cut.
function pilot(model){
 const w=world(model,'fixture-pilot','Fixture Owner',[{id:'p1',title:'Opening · wide'},{id:'p2',title:'Desk · close'},{id:'p3',title:'Door · handshake'}]);
 const script1=w.put('script');w.decide(script1,'changes_requested','Second line is not what we agreed');const script=w.put('script');w.decide(script);
 const scene=w.put('scene');w.decide(scene);const voice=w.put('voice',w.job('pilot-voice-1',400,{provider:'elevenlabs',model:'eleven v4',charge:{amount_minor:1200,scale:0,unit:'ELEVENLABS'}}));w.decide(voice);
 const animatic=w.put('animatic');const beat=w.note(animatic,'Hold this beat a little longer',{blocking:false,start_ms:1200,end_ms:2400});w.resolve(beat,'Longer in the next pass');w.decide(animatic);
 const old=w.hold(['p2:reference','p2:clip'],'Waiting on the client photo');old.lifted_at=w.tick();old.lifted_by='account-owner';old.lifted_reason='Photo arrived';
 const spent=w.cap('all',6000,'Sixty credits for the pilot stills and drafts',{attempts:20});
 for(const shot of ['p1','p2','p3']){
  const first=w.put(shot+':reference',w.job('pilot-still-'+shot+'-1',275),{unlocks:[{label:'480p draft of this shot',quote:HF(1200)}],checks:[{name:'likeness panel',result:'7.7 from three reviewers',could_perceive:'the face in the frame',could_not_perceive:'whether the room is the right one',advisory:true}]});
  if(shot==='p1'){const pin=w.note(first,'Camera is on the wrong side of the desk',{x:.42,y:.31});w.decide(first,'changes_requested','Camera side is wrong');const again=w.put(shot+':reference',w.job('pilot-still-'+shot+'-2',275),{addresses:[pin.id]});w.resolve(pin,'Retaken from the other side');w.decide(again);}
  else if(shot==='p3'){w.withdraw(first);const again=w.put(shot+':reference',w.job('pilot-still-'+shot+'-2',275,{historic:false}));w.decide(again);w.decide(again,'withdrawn','');w.decide(again);}
  else w.decide(first);
 }
 spent.ended_at=w.tick();spent.ended_by='account-owner';spent.ended_reason='Stills are done';
 for(const shot of ['p1','p2','p3']){
  const still=w.line.versions.find(v=>v.id===w.line.current[shot+':reference']),inputs=[{node_id:shot+':reference',sha256:still.hash}];
  const draft=w.put(shot+':clip',w.job('pilot-draft-'+shot,1200,{model:'seedance 2.5'}),{tier:'draft',inputs,unlocks:[{label:'1080p final of this shot',quote:HF(4800)}],early:shot==='p2'});w.decide(draft);
  if(shot==='p3')continue;
  const final=w.put(shot+':clip',w.job('pilot-final-'+shot,4800,{model:'seedance 2.5'}),{tier:'final',inputs:[...inputs,{node_id:shot+':clip',sha256:draft.hash}]});w.decide(final);
 }
 const music=w.put('music');w.decide(music);const endcard=w.put('endcard',w.job('pilot-endcard-old',275,{historic:true,submitted_at:iso(T0-60*3600000)}));w.decide(endcard);
 w.line.evidence={records:[],claims:[],provider_observations:[{id:'obs-1',external_id:'obs-1',provider:'higgsfield',account_ref:'main credits workspace',job_id:'pilot-draft-p1',what:'480p draft',state:'completed',charge:{amount_minor:1250,scale:2,unit:'HF',confirmed:true},held:null,uncertainty:null,observed_at:iso(w.clock),receipt_id:'receipt-1',receipt_hash:sha('receipt 1'),output_source_id:null,created_at:iso(w.clock),recorded_by:'account-owner'}]};
 return w.snapshot();
}
// Stills approved with clips waiting: the four early steps marked as not reviewed here, four stills approved, and at the clips one draft approved, two drafts and one final waiting on him.
function stills(model){
 const w=world(model,'fixture-stills','Fixture Owner',[{id:'s1',title:'Shot 1 · bar'},{id:'s2',title:'Shot 2 · booth'},{id:'s3',title:'Shot 3 · kitchen pass'},{id:'s4',title:'Shot 4 · street'}]);
 for(const id of ['script','scene','voice','animatic'])w.mark(id,'Settled in chat before the loop');
 const refs={};
 for(const shot of ['s1','s2','s3','s4']){refs[shot]=w.put(shot+':reference',w.job('stills-still-'+shot,275),{unlocks:[{label:'480p draft of this shot',quote:HF(1800)}]});w.decide(refs[shot]);}
 const input=shot=>[{node_id:shot+':reference',sha256:refs[shot].hash}];
 const d1=w.put('s1:clip',w.job('stills-draft-s1',1800,{model:'seedance 2.5'}),{tier:'draft',inputs:input('s1'),unlocks:[{label:'1080p final of this shot',quote:HF(7200)}]});w.decide(d1);
 const f1=w.put('s1:clip',w.job('stills-final-s1',7200,{model:'seedance 2.5'}),{tier:'final',inputs:[...input('s1'),{node_id:'s1:clip',sha256:d1.hash}]});
 w.note(f1,'Check the hand at four seconds',{blocking:false,start_ms:4000,end_ms:4600});
 w.put('s2:clip',w.job('stills-draft-s2',1800,{model:'seedance 2.5'}),{tier:'draft',inputs:input('s2'),unlocks:[{label:'1080p final of this shot',quote:HF(7200)}]});
 w.put('s3:clip',w.job('stills-draft-s3',1800,{model:'seedance 2.5'}),{tier:'draft',inputs:input('s3'),questions:['Is the pass window meant to be open?']});
 const d4=w.put('s4:clip',w.job('stills-draft-s4',1800,{model:'seedance 2.5'}),{tier:'draft',inputs:input('s4')});w.decide(d4);
 const music=w.put('music',true);w.decide(music,'changes_requested','Too busy under the voice');
 return w.snapshot();
}
// Mid-production with a hold and a cap: six shots. Two stills approved, one waiting, one sent back with a must-fix pin, two shots with no file yet. One draft waiting.
// A hold on shot 5, a cap over every step with spend counted under it, and an older cap that ended.
function mid(model){
 const w=world(model,'fixture-mid','Fixture Owner',[{id:'m1',title:'Shot 1'},{id:'m2',title:'Shot 2'},{id:'m3',title:'Shot 3'},{id:'m4',title:'Shot 4'},{id:'m5',title:'Shot 5'},{id:'m6',title:'Shot 6'}],false);
 const script=w.put('script');w.decide(script);for(const id of ['scene','animatic'])w.mark(id,'Blocked out in 3D before the loop');
 const gone=w.cap(['m1:reference'],550,'Two tries at the first still');gone.ended_at=w.tick();gone.ended_by='account-owner';gone.ended_reason='Replaced by one cap for the whole commercial';
 w.cap('all',12000,'One hundred and twenty credits for everything left',{attempts:30});
 const r1=w.put('m1:reference',w.job('mid-still-m1',275),{unlocks:[{label:'480p draft of this shot',quote:HF(1200)}]});w.decide(r1);
 const r2=w.put('m2:reference',w.job('mid-still-m2',275));w.decide(r2);
 w.put('m3:reference',w.job('mid-still-m3',275),{unlocks:[{label:'480p draft of this shot',quote:HF(1200)}],questions:['The second chair is hidden behind the plant. Keep it that way?']});
 const r4=w.put('m4:reference',w.job('mid-still-m4',275));w.note(r4,'This is not the room in the script',{x:.6,y:.4});w.decide(r4,'changes_requested','Wrong room');
 w.put('m1:clip',w.job('mid-draft-m1',1200,{model:'seedance 2.5'}),{tier:'draft',inputs:[{node_id:'m1:reference',sha256:r1.hash}],unlocks:[{label:'1080p final of this shot',quote:HF(4800)}]});
 w.hold(['m5:reference','m5:clip'],'Wait for the client call about shot 5');
 return w.snapshot();
}
export async function build(){const model=await lib('model.ts');return {pilot:pilot(model),stills:stills(model),mid:mid(model)};}
export const text=value=>JSON.stringify(value,null,1)+'\n';
export const read=name=>JSON.parse(fs.readFileSync(path.join(HERE,name),'utf8'));

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const built=await build(),mode=process.argv[2];
 if(mode==='--check'){for(const name of FIXTURES)if(fs.readFileSync(path.join(HERE,name+'.snapshot.json'),'utf8')!==text(built[name]))throw new Error(name+'.snapshot.json is not what the builder gives');process.stdout.write('The three snapshots are what the builder gives.\n');}
 else if(mode==='--capture'){
  const {gateFor}=await lib('gate.ts');
  for(const name of FIXTURES){
   const golden=path.join(HERE,name+'.gate.r19.json');if(fs.existsSync(golden))throw new Error(name+'.gate.r19.json is already there. It is release 19\'s gate and is never written again.');
   fs.writeFileSync(path.join(HERE,name+'.snapshot.json'),text(built[name]));fs.writeFileSync(golden,JSON.stringify(gateFor(built[name],built[name].server_time)));
  }
  process.stdout.write('Captured '+FIXTURES.length+' snapshots and their gates.\n');
 }else process.stdout.write('Use --check, or --capture once from the rules the goldens are to hold.\n');
}
