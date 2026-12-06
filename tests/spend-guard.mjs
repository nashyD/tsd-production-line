// The spend guard: its hook and its installer, run for real as child processes on the JSON Claude Code hands a hook. LOCAL AND FILE-ONLY, IN SCRATCH FOLDERS
// ONLY: every tsdpl folder, every settings file and every checkout the suite writes is made under one scratch folder of its own, which it removes when it ends.
// It never reads or writes a real session's settings, and it installs nothing anywhere. TSDPL_GUARD_SCRATCH names the folder to make that scratch folder in;
// without it the system's temporary folder is used. No server is started or contacted.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const repo=path.join(path.dirname(fileURLToPath(import.meta.url)),'..'),scripts=path.join(repo,'scripts/production-line'),hook=path.join(scripts,'spend-guard.mjs'),installer=path.join(scripts,'install-guard.mjs'),tool=path.join(scripts,'tsdpl.mjs');
const within=process.env.TSDPL_GUARD_SCRATCH||os.tmpdir();fs.mkdirSync(within,{recursive:true});
const base=fs.realpathSync(fs.mkdtempSync(path.join(within,'spend-guard-')));process.on('exit',()=>fs.rmSync(base,{recursive:true,force:true}));
assert.ok(!base.includes(path.sep+'.claude'+path.sep)&&base!==os.homedir(),'The scratch folder is inside a settings folder');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),iso=ms=>new Date(ms).toISOString(),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const write=(file,body)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,typeof body==='string'?body:JSON.stringify(body,null,2));return file;};
const PROJECT='sample-a',H=c=>c.repeat(64),LONG_AGO=iso(Date.now()-3600000),uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
// A run of the suite is never inside a session as far as the programs it starts can tell: the installer has to be reachable as the owner reaches it.
const outside=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^CLAUDE/i.test(key)));
let serial=0;
function session(){const home=path.join(base,'production-'+(++serial)),dir=path.join(home,'tsdpl');fs.mkdirSync(dir,{recursive:true});return {home,dir};}
// A hand-written gate file, stamped the way the relay stamps it: read four seconds ago, confirmed two seconds ago.
function gate(patch={},stamps={}){
 const now=Date.now(),step=(id,title,role,depends_on,state,more={})=>({id,title,role,shot_id:null,depends_on,state,reasons:[],tier:null,historic:false,withdrawn:false,awaiting_decision:false,current:null,approved_sha256:null,approved_at:null,approved_draft_sha256:null,decisions:[],notes:[],...more});
 const ok=(id,title,role,deps,hash,more={})=>step(id,title,role,deps,'approved',{current:{version_id:'v-'+id,number:1,sha256:hash,name:id+'.bin'},approved_sha256:hash,approved_at:LONG_AGO,decisions:[{decision:'approved',scopes:['all'],note:'',at:LONG_AGO}],...more});
 return {format:'tsdpl-gate.v1',project_id:PROJECT,stage:'review',review_since:iso(now-3600000),line_revision:41,plan_version:3,server_time:iso(now-4000),marks:[],steps:[ok('script','Script','script',[],H('a')),ok('scene','3D scene & camera paths','scene',['script'],H('b')),ok('voice','Early voice proof','voice',['script'],H('c')),ok('animatic','Full animatic','animatic',['script','scene','voice'],H('d')),step('I-w:reference','Aftermath insert · photographic reference','reference',['animatic'],'ready',{shot_id:'I-w'}),step('I-w:clip','Aftermath insert · native clip','clip',['I-w:reference','voice'],'locked',{shot_id:'I-w',reasons:['Approve Aftermath insert · photographic reference']}),step('two:reference','Second shot · photographic reference','reference',['animatic'],'ready',{shot_id:'two'}),step('two:clip','Second shot · native clip','clip',['two:reference','voice'],'locked',{shot_id:'two'}),ok('music','Music & mix proof','music',['script'],H('e')),ok('endcard','End card','endcard',['script'],H('f')),step('final','Full cut · final review','final',['animatic','I-w:clip','two:clip','music','endcard'],'locked')],checked_at:iso(now-2000),read_at:iso(now-4000),answers:[],...patch,...stamps};
}
const edit=(g,id,patch)=>({...g,steps:g.steps.map(s=>s.id===id?{...s,...patch}:s)});
// A tree whose strict reader takes an id on a decision is served as the session tool's own suite serves it.
const {readGateFile}=await importTs(path.join(repo,'lib/production-line/gate.ts')),IDS=!!readGateFile(edit(gate(),'script',{decisions:[{id:uuid(1),decision:'approved',scopes:['all'],note:'',at:LONG_AGO}]}));
const withIds=g=>IDS?{...g,steps:g.steps.map((step,n)=>({...step,decisions:step.decisions.map((d,i)=>d.id===undefined?{id:uuid(1000+n*10+i),...d}:d)}))}:g;
const put=(s,g)=>write(path.join(s.dir,'GATE.json'),withIds(g));
// A pass as tsdpl check writes it, given this many seconds ago.
const pass=(more={})=>({id:uuid(++serial),at:iso(Date.now()-10000),quote:'2.75',unit:'HF',tier:null,retake:null,line_revision:41,stills:1,set:null,send:[],fresh:false,lessons:null,card_sha256:null,used:[],...more});
const passFile=(s,step)=>path.join(s.dir,'passes',step.replace(':','_')+'.json'),record=(s,step,...passes)=>write(passFile(s,step),{format:'tsdpl-pass.v1',project_id:PROJECT,step,line_revision:41,passes});
// One run of the hook: the call on its input, as Claude Code hands it, and what came back.
const ended=(child,input)=>new Promise(resolve=>{let out='',err='';child.stdout.on('data',d=>{out+=d;});child.stderr.on('data',d=>{err+=d;});child.on('close',code=>resolve({code,out,err}));if(input!==undefined)child.stdin.end(input);});
const call=(s,tool_name,tool_input={},more={})=>({session_id:'scratch',transcript_path:path.join(s.home,'transcript.jsonl'),cwd:s.home,permission_mode:'default',hook_event_name:'PreToolUse',tool_name,tool_input,tool_use_id:'toolu_scratch',...more});
const runHook=(s,body,{mode='enforce',bin=hook,more=[]}={})=>ended(spawn(process.execPath,[bin,'--dir',s.dir,'--project',PROJECT,'--mode',mode,...more],{stdio:['pipe','pipe','pipe'],env:outside}),typeof body==='string'?body:JSON.stringify(body));
const HF='mcp__higgsfield-studio__',still=(s,input={})=>call(s,HF+'generate_image',{prompt:'Dr. Reed at his desk, from his left',model:'gpt-image-2.5',...input});
const expect=async(pending,code,pattern)=>{const result=await pending;assert.equal(result.code,code,'exit '+result.code+' · '+result.out+result.err);if(pattern)assert.match(result.err,pattern);return result;};
// To let a call through the hook prints nothing at all, so it never grants a permission.
const silent=async pending=>{const result=await expect(pending,0);assert.equal(result.out+result.err,'','Take 1 printed something for a call it let through');return result;};
const refused=async(pending,pattern)=>{const result=await expect(pending,2,pattern);assert.equal(result.out,'','A refusal goes to the error stream alone');assert.match(result.err,/^tsdpl spend guard: refused\. /);return result;};
const ledger=s=>{try{return fs.readFileSync(path.join(s.dir,'guard','LEDGER.jsonl'),'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));}catch{return [];}},state=s=>json(path.join(s.dir,'guard','STATE.json'));

// 1. A tool on no list ends without loading the rules. A copy of the hook with its lists and nothing else beside it cannot load a rule at all, and still lets
// every such call through in silence. The same copy, asked about a paid call, fails, and that failure is a refusal in enforce mode.
{
 const bare=path.join(base,'bare-checkout','scripts','production-line');fs.mkdirSync(bare,{recursive:true});for(const name of ['spend-guard.mjs','guard-tools.json'])fs.copyFileSync(path.join(scripts,name),path.join(bare,name));
 const lone=path.join(bare,'spend-guard.mjs'),s=session(),free=[call(s,'mcp__filesystem__read_file',{path:'notes.txt'}),call(s,'mcp__studio-hub__hub_calendar',{}),call(s,'Bash',{command:'ls -la && git status'}),call(s,'Read',{file_path:'/etc/hosts'}),call(s,'Write',{file_path:path.join(s.home,'takes','notes.md'),content:'x'}),call(s,HF+'balance',{}),call(s,HF+'generate_image',{get_cost:true,prompt:'x'}),{...call(s,'',{}),hook_event_name:'SessionStart'}];
 for(const mode of ['enforce','watch'])for(const body of free)await silent(runHook(s,body,{mode,bin:lone}));
 const broke=await expect(runHook(s,still(s),{bin:lone}),2,/^tsdpl spend guard: the guard itself failed, so this call is refused\. /);assert.equal(broke.out,'');
 // In watch mode the same failure is a failure of the hook, which Claude Code passes over: watch mode refuses nothing.
 await expect(runHook(s,still(s),{mode:'watch',bin:lone}),1,/^tsdpl spend guard: the guard itself failed\. /);
 assert.deepEqual(fs.readdirSync(path.join(s.dir,'guard')).sort(),['LEDGER.jsonl','STATE.json']);
 assert.deepEqual(ledger(s).map(line=>line.kind+' '+line.verdict),['free free','quote free','free free','quote free'],'Only provider calls are written into the ledger');
 console.log('PASS: a tool on no list, a shell command that reaches no provider, an ordinary write, a provider tool on the free list and a generate call that only asks the price are let through in silence by a hook that has no rule file beside it; the same hook asked about a paid call fails, which is a refusal in enforce mode and a failure Claude Code passes over in watch mode');
}

// 2. The pass. A paid call needs exactly one pass that is still good, with a use left, and the application's own rule passing again on the gate as it stands.
{
 const s=session();put(s,gate());
 // No pass on record: refused, with the way out, and recorded with the names of the input's fields and never their values.
 await refused(runHook(s,still(s)),/No pass is on record for this call\. Run tsdpl check for the step and the quote first, and make the call within 120 seconds of the pass \(60 for a job of 12 credits or more\)\./);
 const [line]=ledger(s);assert.deepEqual(Object.keys(line),['at','tool','kind','verdict','reason','step','quote','unit','input_keys','input_sha256','gate_revision']);
 assert.deepEqual([line.tool,line.kind,line.verdict,line.input_keys,line.gate_revision],[HF+'generate_image','paid','refused',['prompt','model'],41]);assert.match(line.input_sha256,/^[a-f0-9]{64}$/);
 const first=state(s);assert.deepEqual(Object.keys(first),['format','project_id','mode','guard_version','installed_at','session_started_at','last_run_at','last','counts']);
 assert.deepEqual([first.format,first.project_id,first.mode,first.last.verdict,first.last.step,first.counts],['tsdpl-guard.v1',PROJECT,'enforce','refused',null,{allowed:0,refused:1,would_refuse:0}]);assert.match(first.guard_version,/^[a-f0-9]{12}$/);
 for(const text of [fs.readFileSync(path.join(s.dir,'guard','STATE.json'),'utf8'),fs.readFileSync(path.join(s.dir,'guard','LEDGER.jsonl'),'utf8')]){assert.doesNotMatch(text,/Dr\. Reed at his desk/,'The guard wrote a prompt down');assert.ok(!text.includes(s.home),'The guard wrote a path down');}
 // A generate call that only asks the price is free, and only when get_cost is the boolean true on a generate call.
 await silent(runHook(s,still(s,{get_cost:true})));await silent(runHook(s,call(s,HF+'generate_video',{params:{get_cost:true,prompt:'x'}})));
 for(const body of [still(s,{get_cost:'true'}),still(s,{get_cost:1}),call(s,HF+'upscale_image',{get_cost:true})])await refused(runHook(s,body),/No pass is on record/);
 // A fresh pass lets one call through, in silence, and is stamped with it.
 record(s,'I-w:reference',pass());await silent(runHook(s,still(s)));
 const used=json(passFile(s,'I-w:reference')).passes[0].used;assert.equal(used.length,1);assert.deepEqual(Object.keys(used[0]),['at','tool','input_sha256','prompt_matched']);assert.deepEqual([used[0].tool,used[0].input_sha256,used[0].prompt_matched],[HF+'generate_image',ledger(s).at(-1).input_sha256,null]);
 const allowed=ledger(s).at(-1);assert.deepEqual([allowed.kind,allowed.verdict,allowed.step,allowed.quote,allowed.unit,allowed.gate_revision],['paid','allowed','I-w:reference','2.75','HF',41]);assert.deepEqual([state(s).last.verdict,state(s).last.step,state(s).counts.allowed],['allowed','I-w:reference',1]);
 // A pass is for one job: the second call under it is refused.
 await refused(runHook(s,still(s)),/No pass is on record for this call/);
 // Two passes open at once are refused as ambiguous, and neither is stamped.
 const two=session();put(two,gate());record(two,'I-w:reference',pass());record(two,'two:reference',pass());
 await refused(runHook(two,still(two)),/Passes are open at (?:I-w:reference and two:reference|two:reference and I-w:reference) at once, and the guard cannot tell which this call is for/);
 for(const step of ['I-w:reference','two:reference'])assert.deepEqual(json(passFile(two,step)).passes[0].used,[]);
 // A batch counts its requests: three on a pass for one job is refused, and uses none of the pass.
 const b=session();put(b,gate());record(b,'I-w:reference',pass());
 await refused(runHook(b,call(b,HF+'generate_image_batch',{requests:[{prompt:'a'},{prompt:'b'},{prompt:'c'}]})),/This call makes 3 jobs and the pass at I-w:reference has 1 left of 1/);await refused(runHook(b,still(b,{num_images:2})),/This call makes 2 jobs/);
 assert.deepEqual(json(passFile(b,'I-w:reference')).passes[0].used,[]);await silent(runHook(b,call(b,HF+'generate_image_batch',{requests:[{prompt:'a'}]})));
 // A pass for two stills has two uses: one call each, or one batch of two, and then no more.
 const W2=!!readGateFile(withIds({...gate(),rules:{stills:{max:2}}})),setGate=()=>W2?{...gate(),rules:{stills:{max:2}}}:gate();
 const c=session(),d=session();for(const one of [c,d]){put(one,setGate());record(one,'I-w:reference',pass({quote:'5.50',stills:2,set:uuid(900)}));}
 await silent(runHook(c,still(c)));await silent(runHook(c,still(c,{prompt:'the second still'})));await refused(runHook(c,still(c)),/No pass is on record/);assert.equal(json(passFile(c,'I-w:reference')).passes[0].used.length,2);
 await silent(runHook(d,call(d,HF+'generate_image_batch',{requests:[{prompt:'a'},{prompt:'b'}]})));assert.equal(json(passFile(d,'I-w:reference')).passes[0].used.length,2);await refused(runHook(d,still(d)),/No pass is on record/);
 // A pass runs out: after 120 seconds, and after 60 for a job of 12 credits or more.
 const old=session(),big=session(),mid=session();for(const one of [old,big,mid])put(one,edit(edit(gate(),'I-w:reference',{state:'approved',current:{version_id:'v-ref',number:1,sha256:H('1'),name:'still.png'},approved_sha256:H('1'),approved_at:LONG_AGO,decisions:[{decision:'approved',scopes:['all'],note:'',at:LONG_AGO}]}),'I-w:clip',{state:'ready',reasons:[]}));
 record(old,'I-w:clip',pass({at:iso(Date.now()-125000),quote:'11',tier:'final',send:[{step:'I-w:reference',sha256:H('1')}]}));await refused(runHook(old,call(old,HF+'generate_video',{prompt:'x'})),/No pass is on record/);
 record(mid,'I-w:clip',pass({at:iso(Date.now()-70000),quote:'11',tier:'final',send:[{step:'I-w:reference',sha256:H('1')}]}));await silent(runHook(mid,call(mid,HF+'generate_video',{prompt:'x'})));
 record(big,'I-w:clip',pass({at:iso(Date.now()-70000),quote:'12',tier:'final',fresh:true,send:[{step:'I-w:reference',sha256:H('1')}]}));await refused(runHook(big,call(big,HF+'generate_video',{prompt:'x'})),/No pass is on record/);
 // The prompt sent is compared with the prompt on the card the pass was given under, where this folder holds that card, and the answer rides on the stamp.
 const p=session();put(p,gate());const cardSha=H('5');write(path.join(p.dir,'outbox','I-w_reference',cardSha.slice(0,12),'CARD.json'),{format:'tsdpl-card.v1',packet_id:uuid(700),project_id:PROJECT,shot_id:'I-w',created_at:LONG_AGO,sha256:cardSha,card:{prompt:{model:'GPT Image 2.5',text:'Dr. Reed at his desk, from his left'},lessons:{followed:[],not_followed:[],na:[]}}});
 record(p,'I-w:reference',pass({card_sha256:cardSha}));await silent(runHook(p,still(p)));assert.equal(json(passFile(p,'I-w:reference')).passes[0].used[0].prompt_matched,true);
 record(p,'I-w:reference',pass({card_sha256:cardSha}));await silent(runHook(p,still(p,{prompt:'Something else entirely'})));assert.equal(json(passFile(p,'I-w:reference')).passes[0].used[0].prompt_matched,false);
 console.log('PASS: a paid call with no pass is refused with the way out and recorded by field names only; get_cost as the boolean true on a generate call is free; a fresh pass lets one call through in silence and is stamped; a second call, two open passes and a batch of three on a pass for one job are refused; a pass for two stills takes two calls or one batch of two; a pass runs out after 120 seconds and after 60 for a job of 12 credits or more; the stamp says whether the prompt sent was the card\'s');
}

// 3. The gate as it stands that second. Whatever arrived after the pass was given refuses: a hold, a cap, an approval taken back, a gate that went stale.
{
 const fresh=()=>{const s=session();record(s,'I-w:reference',pass());return s;},cap=(remaining,more={})=>({id:'cap-1',steps:'all',cap:{amount_minor:300,scale:2,unit:'HF'},attempts:null,words:'The wave',set_at:LONG_AGO,spent:{amount_minor:300-remaining,scale:2},remaining:{amount_minor:remaining,scale:2},attempts_used:0,...more}),capped=(g,one)=>({...g,allocations:[one],steps:g.steps.map(step=>({...step,capped:true}))});
 const held=fresh(),over=fresh(),back=fresh(),stale=fresh(),none=fresh(),other=fresh(),fits=fresh(),crowded=fresh();
 put(held,{...edit(gate(),'I-w:reference',{held:true}),holds:[{id:'h1',steps:['I-w:reference'],reason:'Wait for the client call',set_at:iso(Date.now()-5000)}]});
 put(over,capped(gate(),cap(100)));put(back,edit(gate(),'animatic',{state:'review',awaiting_decision:true,approved_sha256:null,approved_at:null,decisions:[]}));
 put(stale,gate({},{checked_at:iso(Date.now()-200000),read_at:iso(Date.now()-200000)}));put(other,gate({project_id:'cove'}));
 await refused(runHook(held,still(held)),/The pass at I-w:reference no longer holds: This step is on hold: Wait for the client call/);
 await refused(runHook(over,still(over)),/no longer holds: This job is quoted at 2\.75 credits and 1 HF remain of the 3 HF the owner allowed/);
 await refused(runHook(back,still(back)),/no longer holds: Locked\. The owner has to approve Full animatic first\./);
 await refused(runHook(stale,still(stale)),/no longer holds: The gate file was last verified \d+ seconds ago and the limit is 180/);
 await refused(runHook(none,still(none)),/no longer holds: No gate file was found/);await refused(runHook(other,still(other)),/no longer holds: This gate file belongs to another commercial/);
 for(const s of [held,over,back,stale,none,other])assert.deepEqual(json(passFile(s,'I-w:reference')).passes[0].used,[],'A refused call used the pass');
 // A cap is not counted twice for the pass being spent: the pass itself is left out of what the folder has committed, and every other pass still counts.
 put(fits,capped(gate(),cap(300)));await silent(runHook(fits,still(fits)));
 // The other pass is at a step that can still take a file, given a quarter of an hour ago: too old for the guard to let a call through under it, and still a job the cap counts.
 put(crowded,capped(gate(),cap(300)));record(crowded,'two:reference',pass({at:iso(Date.now()-900000),quote:'1.00'}));
 await refused(runHook(crowded,still(crowded)),/no longer holds: This job is quoted at 2\.75 credits, and 1 HF already has a pass or is on its way to the owner under this cap/);
 console.log('PASS: a hold, a cap that leaves too little, an approval taken back, a stale gate, a missing gate and another commercial\'s gate each refuse a call whose pass was given before, in the rule\'s own words, and use none of the pass; a cap is not counted twice for the pass being spent, and still counts every other pass');
}

// 4. What a call is. A named paid tool is paid on any server, an unknown tool on a provider server is paid, and some tools no pass covers.
{
 const s=session();put(s,gate());
 for(const name of [HF+'brand_new_tool','mcp__plugin_higgsfield_sf__generate_video','mcp__c796a549-d2a4-4e8e-b6b1-aaaff7368ebe__hub_video_run','mcp__6f616b42-0ed8-571e-823f-ee4aca6b7ce9__generate_image','mcp__studio-hub__hub_video_run'])await refused(runHook(s,call(s,name,{prompt:'x'})),/No pass is on record/);
 assert.deepEqual(ledger(s).map(line=>line.kind),['unknown_paid','paid','paid','paid','paid']);
 // The same unknown name on a server that is no provider is nothing to judge, and the free list holds on a provider.
 for(const name of ['mcp__notion__brand_new_tool','mcp__studio-hub__hub_video_price',HF+'jobs_wait',HF+'media_upload','mcp__malformed','mcp__','NotATool'])await silent(runHook(s,call(s,name,{})));
 // Syncing agents, buying credits and changing a plan are never let through, pass or no pass, and the pass is left alone.
 record(s,'I-w:reference',pass());
 for(const name of [HF+'sync_agents',HF+'cancel_trial_auto_renewal','mcp__c796a549-d2a4-4e8e-b6b1-aaaff7368ebe__buy_credits'])await refused(runHook(s,call(s,name,{})),/This tool syncs agents, buys credits or changes a plan, and no pass covers it\. Only the owner does that, himself\./);
 assert.deepEqual(json(passFile(s,'I-w:reference')).passes[0].used,[]);
 // A shell command that reaches a provider is a paid call like any other. One that runs the production line's own tools, or uploads to a presigned address, is free.
 const t=session();put(t,gate());
 await refused(runHook(t,call(t,'Bash',{command:'cd takes && curl -s -X POST https://api.elevenlabs.io/v1/text-to-speech/abc -d @line.json -o line.mp3'})),/No pass is on record/);assert.deepEqual([ledger(t)[0].tool,ledger(t)[0].kind,ledger(t)[0].input_keys],['Bash','paid',['command']]);
 for(const command of ['node /checkout/scripts/production-line/tsdpl.mjs offer I-w:reference still.png --provider higgsfield --job j1','curl -X PUT -T still.png "https://uploads.higgsfield.ai/presigned/abc?sig=1"','ls ~/work/higgsfield-outputs && cat notes-about-elevenlabs.md','git commit -m "elevenlabs voice"'])await silent(runHook(t,call(t,'Bash',{command})));
 record(t,'voice',pass({quote:'0.50',unit:'ELEVENLABS'}));put(t,edit(edit(gate(),'voice',{state:'ready',current:null,approved_sha256:null,approved_at:null,decisions:[]}),'animatic',{state:'locked',current:null,approved_sha256:null,approved_at:null,decisions:[]}));
 await silent(runHook(t,call(t,'Bash',{command:'curl -s -X POST https://api.elevenlabs.io/v1/text-to-speech/abc -d @line.json -o line.mp3'})));assert.equal(json(passFile(t,'voice')).passes[0].used[0].tool,'Bash');
 // A tier or a tool class that does not fit the pass is written down and let through while the lists say log, and refused once they say refuse.
 const lists=json(path.join(scripts,'guard-tools.json')),strict=write(path.join(base,'strict-lists.json'),{...lists,tier_check:'refuse',class_check:'refuse'}),v=session();
 put(v,edit(edit(gate(),'I-w:reference',{state:'approved',current:{version_id:'v-ref',number:1,sha256:H('1'),name:'still.png'},approved_sha256:H('1'),approved_at:LONG_AGO,decisions:[{decision:'approved',scopes:['all'],note:'',at:LONG_AGO}]}),'I-w:clip',{state:'ready',reasons:[]}));
 // Since 480p drafts left the line every clip pass is a 1080p final, so the tier check has nothing left to catch; the class check still does.
 record(v,'I-w:clip',pass({quote:'11',tier:'final',send:[{step:'I-w:reference',sha256:H('1')}]}));
 await refused(runHook(v,call(v,HF+'generate_image',{prompt:'x'}),{more:['--lists',strict]}),/the pass is for I-w:clip and the call makes image/);await silent(runHook(v,call(v,HF+'generate_video',{prompt:'x',resolution:'1080p'}),{more:['--lists',strict]}));
 console.log('PASS: an unknown tool on a provider server is paid, a named paid tool is paid on a connector whose server is a bare id, and the same names elsewhere are nothing to judge; syncing agents, buying credits and changing a plan are refused with a pass on record; a shell command that reaches a provider needs a pass and the production line\'s own commands and a presigned upload do not; a tier or a class that does not fit the pass is logged, and refused once the lists say so');
}

// 5. Watch mode refuses nothing and counts what it would have refused. Enforce mode keeps a session's writes off the files that are never its own.
{
 const w=session();put(w,gate());const watch={mode:'watch'};
 await silent(runHook(w,still(w),watch));await silent(runHook(w,call(w,HF+'sync_agents',{}),watch));await silent(runHook(w,call(w,'Write',{file_path:path.join(w.dir,'GATE.json'),content:'{}'}),watch));
 assert.deepEqual([state(w).mode,state(w).counts,ledger(w).map(line=>line.kind+' '+line.verdict)],['watch',{allowed:0,refused:0,would_refuse:3},['paid would_refuse','never would_refuse','protected_write would_refuse']]);
 record(w,'I-w:reference',pass());await silent(runHook(w,still(w),watch));assert.equal(json(passFile(w,'I-w:reference')).passes[0].used.length,1);assert.deepEqual(state(w).counts,{allowed:1,refused:0,would_refuse:3});
 // Switching to enforce starts the record again: when the guard began to refuse is its own moment.
 const before=state(w).installed_at;await sleep(15);await refused(runHook(w,still(w)),/No pass is on record/);assert.deepEqual([state(w).mode,state(w).counts],['enforce',{allowed:0,refused:1,would_refuse:0}]);assert.ok(state(w).installed_at>before);
 // A session start is noted. Between verdicts the state file is written at most every thirty seconds, and always for the session's own tsdpl check, which reads it.
 const q=session();await silent(runHook(q,{session_id:'scratch',hook_event_name:'SessionStart',source:'startup',cwd:q.home}));const started=state(q);assert.equal(started.session_started_at,started.last_run_at);assert.equal(started.last,null);
 await sleep(15);await silent(runHook(q,call(q,'Bash',{command:'ls'})));assert.equal(state(q).last_run_at,started.last_run_at,'The state file was written again within thirty seconds for a call of no interest');
 await silent(runHook(q,call(q,'Bash',{command:'node /checkout/scripts/production-line/tsdpl.mjs check I-w:reference --dir '+q.dir+' --project '+PROJECT+' --quote 2.75'})));assert.ok(state(q).last_run_at>started.last_run_at);assert.equal(state(q).session_started_at,started.session_started_at);
 // PROTECTED FILES. A Write or an Edit aimed at the gate file, a pass record, the guard's folder, a receipt or a refusal, a session's settings or the production
 // line's own code is refused, by whatever path it is named. Everything else a session writes is its own business.
 const s=session(),elsewhere=path.join(s.home,'elsewhere');fs.mkdirSync(elsewhere);fs.symlinkSync(path.join(s.dir,'GATE.json'),path.join(elsewhere,'gate-link.json'));fs.symlinkSync(s.dir,path.join(elsewhere,'folder-link'));
 const settings=path.join(base,'scratch-home','.claude','settings.json'),custom=path.join(s.home,'guard-settings.json');
 const never=[['Write',{file_path:path.join(s.dir,'GATE.json'),content:'{}'}],['Write',{file_path:path.join(s.dir,'sources.json'),content:'{}'}],['Edit',{file_path:'tsdpl/sources.json',old_string:'a',new_string:'b'}],['Edit',{file_path:'tsdpl/GATE.json',old_string:'a',new_string:'b'}],['Write',{file_path:path.join(elsewhere,'gate-link.json'),content:'{}'}],['Write',{file_path:path.join(elsewhere,'folder-link','passes','I-w_reference.json'),content:'{}'}],
  ['MultiEdit',{file_path:path.join(s.dir,'passes','I-w_reference.json'),edits:[]}],['Write',{file_path:path.join(s.dir,'guard','STATE.json'),content:'{}'}],['Write',{file_path:path.join(s.dir,'guard','LEDGER.jsonl'),content:''}],['Write',{file_path:path.join(s.dir,'outbox','I-w_reference','0123456789ab','RECEIPT.json'),content:'{}'}],['Write',{file_path:path.join(s.dir,'outbox','I-w_reference','0123456789ab','REFUSAL.json'),content:'{}'}],
  ['Write',{file_path:settings,content:'{}'}],['Edit',{file_path:path.join(s.home,'.claude','settings.local.json'),old_string:'a',new_string:'b'}],['Write',{file_path:custom,content:'{}'}],['Edit',{file_path:hook,old_string:'a',new_string:'b'}],['Write',{file_path:path.join(repo,'lib/production-line/gate.ts'),content:''}],['NotebookEdit',{notebook_path:path.join(s.dir,'GATE.json'),new_source:''}]];
 for(const [name,input] of never)await refused(runHook(s,call(s,name,input),{more:['--settings',custom]}),/This call writes [^\n]+\. A session never writes it\. If the file is wrong, stop and tell the owner\./);
 assert.ok(!fs.existsSync(settings)&&!fs.existsSync(custom),'The suite only ever names these files to the hook');
 for(const [name,input] of [['Write',{file_path:path.join(s.home,'takes','still-notes.md'),content:'x'}],['Write',{file_path:path.join(s.dir,'outbox','I-w_reference','0123456789ab','CANDIDATE.json'),content:'{}'}],['Edit',{file_path:path.join(s.home,'PRODUCTION.md'),old_string:'a',new_string:'b'}],['Write',{file_path:path.join(repo,'README.md'),content:''}],['Write',{content:'no path at all'}]])await silent(runHook(s,call(s,name,input),{more:['--settings',custom]}));
 assert.equal(state(s).counts.refused,never.length);assert.ok(ledger(s).every(line=>line.kind==='protected_write'&&!JSON.stringify(line).includes(s.home)));
 console.log('PASS: watch mode lets a paid call with no pass, a tool no pass covers and a write to the gate file through in silence and counts each as one it would have refused; enforce mode starts its own record; a session start is noted and the state file is written at most every thirty seconds and always for the session\'s own check; a Write or an Edit aimed at the gate file, a pass record, the guard\'s folder, a receipt, a refusal, a settings file or the production line\'s code is refused by whatever path names it, and no other write is');
}

// 6. Failure. Take 1 never lets a provider call through because it broke, and never holds anything else up for that.
const install=await import(installer);
{
 const s=session();put(s,gate());const broken=write(path.join(base,'broken-lists.json'),'{'),short=write(path.join(base,'short-lists.json'),{paid_tools:[]});
 // Lists that cannot be read: a connector's tool cannot be told from a paid one, so in enforce mode it is refused. A shell command and a write are passed over.
 for(const lists of [broken,short,path.join(base,'missing-lists.json')]){
  await expect(runHook(s,still(s),{more:['--lists',lists]}),2,/^tsdpl spend guard: the guard itself failed, so this call is refused\. /);await expect(runHook(s,call(s,'mcp__notion__search',{}),{more:['--lists',lists]}),2,/the guard itself failed/);
  await expect(runHook(s,call(s,'Bash',{command:'ls'}),{more:['--lists',lists]}),1,/the guard itself failed\. /);await expect(runHook(s,still(s),{mode:'watch',more:['--lists',lists]}),1);
 }
 // Something that is no hook call, a folder that is not the tsdpl folder, and a pass record the tool cannot work in.
 await expect(runHook(s,'not json'),1,/the guard itself failed/);await expect(runHook(s,'[]'),1);await expect(ended(spawn(process.execPath,[hook,'--dir',s.home,'--project',PROJECT,'--mode','enforce'],{stdio:['pipe','pipe','pipe'],env:outside}),JSON.stringify(still(s))),1,/--dir is the folder named tsdpl/);
 await expect(ended(spawn(process.execPath,[hook,'--dir',s.dir,'--project',PROJECT,'--mode','strict'],{stdio:['pipe','pipe','pipe'],env:outside}),JSON.stringify(still(s))),1,/--mode is watch or enforce/);
 const linked=session(),outsideDir=path.join(linked.home,'outside');fs.mkdirSync(outsideDir);fs.symlinkSync(outsideDir,path.join(linked.dir,'passes'));put(linked,gate());
 await expect(runHook(linked,still(linked)),2,/the guard itself failed, so this call is refused\. A link inside the tsdpl folder points elsewhere/);assert.deepEqual(fs.readdirSync(outsideDir),[]);
 // THE WRAPPER. In enforce mode the entry for provider tools is wrapped, so a hook that cannot run at all still ends as exit 2. The same breakage on the
 // entries for the shell and for writes, and on every entry in watch mode, ends as a failure Claude Code passes over.
 const through=(command,body)=>ended(spawn('/bin/sh',['-c',command],{stdio:['pipe','pipe','pipe'],env:outside}),JSON.stringify(body));
 const at={node:process.execPath,hook,dir:s.dir,project:PROJECT,mode:'enforce'},good=install.entriesFor(at),moved=install.entriesFor({...at,hook:path.join(base,'moved-checkout','scripts','production-line','spend-guard.mjs')}),nonode=install.entriesFor({...at,node:path.join(base,'no-such-node')});
 const mcp=entries=>entries.PreToolUse[0].hooks[0].command,bash=entries=>entries.PreToolUse[1].hooks[0].command;
 for(const entries of [moved,nonode]){
  const blocked=await expect(through(mcp(entries),still(s)),2,/tsdpl spend guard: the guard could not run, so this call is refused\. Tell the owner once\./);assert.equal(blocked.out,'');
  const passed=await through(bash(entries),call(s,'Bash',{command:'ls'}));assert.ok(passed.code!==0&&passed.code!==2,'A hook that could not run blocked a shell command');
  const watched=await through(mcp(install.entriesFor({...at,...(entries===moved?{hook:path.join(base,'moved-checkout','spend-guard.mjs')}:{node:path.join(base,'no-such-node')}),mode:'watch'})),still(s));assert.ok(watched.code!==0&&watched.code!==2,'A hook that could not run blocked a call in watch mode');
 }
 // A hook that runs is not changed by the wrapper: its silence passes through, and so does its own refusal, in its own words alone.
 const let1=await through(mcp(good),call(s,'mcp__notion__search',{}));assert.deepEqual([let1.code,let1.out,let1.err],[0,'','']);
 const no=await through(mcp(good),still(s));assert.equal(no.code,2);assert.match(no.err,/^tsdpl spend guard: refused\. No pass is on record/);assert.doesNotMatch(no.err,/could not run/);
 // A path with a space and a quote in it is one argument all the same.
 const odd=path.join(base,'odd folder','it\'s here');fs.mkdirSync(path.join(odd,'tsdpl'),{recursive:true});const quotedRun=await through(mcp(install.entriesFor({...at,dir:path.join(odd,'tsdpl')})),call(s,'mcp__notion__search',{}));assert.deepEqual([quotedRun.code,quotedRun.err],[0,'']);assert.ok(fs.existsSync(path.join(odd,'tsdpl','guard','STATE.json')));
 // THE DEADLINE. Take 1 stops itself after eight seconds. With nothing read it cannot know what was asked, so it ends as a failure, and the wrapper makes that a refusal.
 const began=Date.now(),hung=spawn(process.execPath,[hook,'--dir',s.dir,'--project',PROJECT,'--mode','enforce'],{stdio:['pipe','pipe','pipe'],env:outside}),wrappedHung=spawn('/bin/sh',['-c',mcp(good)],{stdio:['pipe','pipe','pipe'],env:outside});
 const [alone,inWrapper]=await Promise.all([ended(hung),ended(wrappedHung)]),took=Date.now()-began;
 assert.equal(alone.code,1);assert.match(alone.err,/the guard itself failed\. It did not finish within 8 seconds\./);assert.equal(inWrapper.code,2);assert.match(inWrapper.err,/could not run, so this call is refused/);assert.ok(took>=7500&&took<30000,'Take 1 ended after '+took+' ms');
 console.log('PASS: with lists that cannot be read a connector\'s call is refused in enforce mode and a shell command is passed over; a hook that cannot work in its folder refuses a paid call and writes nothing elsewhere; the wrapper of the enforce entry ends as exit 2 with the checkout moved and with no node, leaves a running hook\'s silence and refusal as they are, and takes a path with a space and a quote; the hook stopped itself after '+(took/1000).toFixed(1)+' s');
}

// 7. The installer. Its three pure parts first: the entries, the merge and the removal.
{
 const at={node:'/usr/local/bin/node',hook:'/checkout/'+install.MARK,dir:'/work/sampleA/tsdpl',project:PROJECT,mode:'watch'},entries=install.entriesFor(at);
 assert.deepEqual([Object.keys(entries),entries.SessionStart.length,entries.PreToolUse.map(group=>group.matcher)],[['SessionStart','PreToolUse'],1,['mcp__.*','Bash','Write|Edit|MultiEdit|NotebookEdit']]);
 const commands=[entries.SessionStart[0],...entries.PreToolUse].map(group=>group.hooks[0]);assert.ok(commands.every(one=>one.type==='command'&&one.timeout===15&&one.command==="'/usr/local/bin/node' '/checkout/"+install.MARK+"' --dir '/work/sampleA/tsdpl' --project 'sample-a' --mode watch"));
 const enforce=install.entriesFor({...at,mode:'enforce'});assert.match(enforce.PreToolUse[0].hooks[0].command,/--mode enforce; s=\$\?; if \[ "\$s" -eq 0 \]; then exit 0; fi; .* exit 2$/);for(const group of [enforce.SessionStart[0],enforce.PreToolUse[1],enforce.PreToolUse[2]])assert.doesNotMatch(group.hooks[0].command,/exit 2/,'Only the entry for provider tools is wrapped');
 // Every other setting is kept, his own hooks included, and installing twice leaves one set.
 const his={permissions:{deny:['mcp__claude-in-chrome__navigate'],allow:['Bash(ls:*)']},env:{TZ:'America/New_York'},model:'opus',hooks:{PreToolUse:[{matcher:'Bash',hooks:[{type:'command',command:'echo his own hook'}]}],Stop:[{hooks:[{type:'command',command:'say done'}]}]}},frozen=JSON.stringify(his);
 const once=install.merge(his,entries),twice=install.merge(install.merge(once,entries),enforce);assert.equal(JSON.stringify(his),frozen,'merge changed what it was given');
 assert.equal(install.installed(once).length,4);assert.equal(install.installed(twice).length,4);assert.deepEqual(twice.hooks.PreToolUse.length,4);assert.deepEqual([twice.permissions,twice.env,twice.model,twice.hooks.Stop,twice.hooks.PreToolUse[0]],[his.permissions,his.env,his.model,his.hooks.Stop,his.hooks.PreToolUse[0]]);
 assert.ok(install.installed(twice).every(group=>group.hooks[0].command.includes('--mode enforce')));assert.deepEqual(install.strip(twice),his);assert.deepEqual(install.strip(install.merge({},entries)),{});assert.deepEqual(install.merge(undefined,entries).hooks,entries);
 const unrelated={type:'command',command:'echo keep this hook'},mixed={hooks:{PreToolUse:[{matcher:'mcp__.*',timeout:9,hooks:[entries.PreToolUse[0].hooks[0],unrelated]}]}};
 assert.deepEqual(install.strip(mixed),{hooks:{PreToolUse:[{matcher:'mcp__.*',timeout:9,hooks:[unrelated]}]}},'Removing the guard must preserve unrelated hooks in the same group');
 assert.deepEqual(install.strip(install.merge(mixed,enforce)),install.strip(mixed),'Reinstalling must preserve a mixed group');
 assert.equal(install.quoted("it's"),"'it'\\''s'");
 // The self-test: four dry calls through the commands themselves, which write nothing. With the hook out of reach every one of them fails.
 const s=session(),real={node:process.execPath,hook,dir:s.dir,project:PROJECT};
 for(const mode of ['watch','enforce'])assert.deepEqual(install.selfTest({...real,mode}).map(result=>[result.name,result.ok]),[['a tool on no list',true],['a generate call that only asks the price',true],['a paid call with no pass',true],['a write aimed at the gate file',true]]);
 assert.deepEqual(fs.readdirSync(s.dir),[],'The self-test wrote into the session\'s folder');
 assert.ok(install.selfTest({...real,mode:'enforce',hook:path.join(base,'moved-checkout','spend-guard.mjs')}).every(result=>!result.ok));
 console.log('PASS: the installer writes four entries (session start, every connector tool, the shell, every write) with a 15 second limit, and wraps only the provider entry and only in enforce mode; merging keeps every other setting and his own hooks, and twice leaves one set; removing gives back exactly what was there; the self-test runs four dry calls that write nothing and fails when the hook is out of reach');
}

// 8. The installer as he runs it. It refuses inside a Claude Code session and without a terminal. In a terminal it tests the hook, asks for the commercial id,
// keeps a dated copy and writes four entries; --status reads what the guard saw; --remove puts the file back.
{
 const piped=(args,env=outside)=>{const ran=spawnSync(process.execPath,[installer,...args],{encoding:'utf8',env,input:PROJECT+'\n',timeout:60000});return {code:ran.status,text:ran.stdout+ran.stderr};};
 const s=session(),file=path.join(s.home,'.claude','settings.local.json'),original=JSON.stringify({permissions:{deny:['mcp__claude-in-chrome__navigate']},hooks:{Stop:[{hooks:[{type:'command',command:'say done'}]}]}},null,4)+'\n\n';write(file,original);
 const args=['--session',s.home,'--project',PROJECT,'--mode','watch'];
 // No terminal: nothing is asked and nothing is written. Inside a session it says so first.
 const noTerminal=piped(args);assert.equal(noTerminal.code,3);assert.match(noTerminal.text,/This needs a terminal, so that the owner can be asked\. Installing the spend guard is his own act/);
 for(const inside of [{CLAUDECODE:'1'},{CLAUDE_CODE_ENTRYPOINT:'cli'}]){const within=piped(args,{...outside,...inside});assert.equal(within.code,3);assert.match(within.text,/This is running inside a Claude Code session\. Installing the spend guard is the owner's own act/);}
 const noRemove=piped(['--remove','--session',s.home]);assert.equal(noRemove.code,0);assert.match(noRemove.text,/No entry of the spend guard is in /);
 assert.equal(fs.readFileSync(file,'utf8'),original);assert.deepEqual(fs.readdirSync(path.dirname(file)),['settings.local.json']);
 // Usage: exit 2, and help is never exit 0.
 for(const [bad,words] of [[[],/Run it yourself, in your own terminal/],[['--help'],/install-guard: the spend guard for one Claude Code session/],[['--project',PROJECT,'--mode','watch'],/Name the production folder/],[['--session',path.join(base,'nowhere'),'--project',PROJECT,'--mode','watch'],/was not found/],[['--session',s.home,'--mode','watch'],/Name the commercial with --project/],[['--session',s.home,'--project',PROJECT,'--mode','strict'],/--mode is watch or enforce/],[['--session',s.home,'--project',PROJECT,'--mode','watch','--yes'],/Unknown argument --yes/],[['--status','--remove','--session',s.home],/Give one of --status and --remove/]]){const out=piped(bad);assert.equal(out.code,2,out.text);assert.match(out.text,words);}
 // In a terminal. The `script` program gives the installer a terminal of its own, and it takes its keyboard from a pipe of the shell and from nothing else:
 // Node hands a child its input on a socket, and a named pipe is a socket too on macOS. So what he would type is written into a named pipe, which `cat` copies
 // into the shell's pipe. It is typed when the installer asks, as he would, and never before. The shell says how the installer ended on a last line of its own.
 const pty=['/usr/bin/script','/usr/bin/mkfifo','/bin/cat'].every(file=>fs.existsSync(file)),typing=(argv,typed,env=outside)=>new Promise((resolve,reject)=>{
  const keys=path.join(base,'keys-'+(++serial));assert.equal(spawnSync('/usr/bin/mkfifo',[keys]).status,0,'No named pipe could be made in the scratch folder');
  const line=process.platform==='darwin'?['/usr/bin/script','-q','/dev/null',process.execPath,...argv]:['/usr/bin/script','-qec',[process.execPath,...argv].map(install.quoted).join(' '),'/dev/null'];
  const child=spawn('/bin/sh',['-c','/bin/cat "$TSDPL_KEYS" 2>/dev/null | { "$@"; echo "tsdpl-typing-ended $?"; }','sh',...line],{stdio:['ignore','pipe','pipe'],env:{...env,TSDPL_KEYS:keys}});let text='',fd=null,asked=false,code=null;
  const shut=()=>{if(fd!==null){fs.closeSync(fd);fd=null;}},timer=setTimeout(()=>{code=-1;shut();child.kill('SIGKILL');},120000);
  const seen=()=>{const ended=/tsdpl-typing-ended (\d+)\r?\n$/.exec(text);if(ended){code=Number(ended[1]);text=text.slice(0,ended.index);shut();}else if(fd!==null&&!asked&&/Type (?:the commercial id|remove) /.test(text)){asked=true;fs.writeSync(fd,typed);}};
  fs.open(keys,'w',(error,opened)=>{if(error)return reject(error);fd=opened;if(code!==null)shut();else seen();});
  for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{text+=chunk;seen();});
  child.on('close',()=>{clearTimeout(timer);shut();fs.rmSync(keys,{force:true});resolve({code,text});});
 });
 if(!pty)console.log('NOTE: this machine has no /usr/bin/script to give the installer a terminal, so the installer was not run as he runs it. Its refusals, its merge, its removal and its self-test are held above.');
 else{
  // Inside a session a terminal changes nothing: it is still refused.
  const within=await typing([installer,...args],PROJECT+'\n',{...outside,CLAUDECODE:'1'});assert.equal(within.code,3);assert.match(within.text,/inside a Claude Code session/);
  // The wrong commercial id typed: nothing is installed.
  const wrong=await typing([installer,...args],'cove\n');assert.equal(wrong.code,3,wrong.text);assert.match(wrong.text,/ok {6}a tool on no list[^]*ok {6}a write aimed at the gate file[^]*That is not sample-a\. Nothing was installed\./);assert.equal(fs.readFileSync(file,'utf8'),original);
  // No tsdpl folder yet: refused, since the hook would have nothing to stand in.
  const early=path.join(base,'early-production');fs.mkdirSync(early);const tooSoon=await typing([installer,'--session',early,'--project',PROJECT,'--mode','watch'],PROJECT+'\n');assert.equal(tooSoon.code,3);assert.match(tooSoon.text,/The session's tsdpl folder is not there yet/);assert.deepEqual(fs.readdirSync(early),[]);
  // Watch mode, installed.
  const done=await typing([installer,...args],PROJECT+'\n');assert.equal(done.code,0,done.text);assert.match(done.text,/Spend guard · sample-a · watch \(refuses nothing, records what it would have refused\)[^]*Installed four entries · the file as it was is kept as settings\.local\.json\.before-spend-guard-\d{8}-\d{6}Z[^]*Restart the session now: hooks are read when a session starts\./);
  const after=json(file),copies=()=>fs.readdirSync(path.dirname(file)).filter(name=>name.includes('.before-spend-guard-'));assert.equal(install.installed(after).length,4);assert.deepEqual(install.strip(after),JSON.parse(original));assert.equal(copies().length,1);assert.equal(fs.readFileSync(path.join(path.dirname(file),copies()[0]),'utf8'),original,'The dated copy is not the file as it was');
  assert.ok(install.installed(after).every(group=>group.hooks[0].command.includes(quotedArg(s.dir))&&group.hooks[0].command.includes('--mode watch')&&!group.hooks[0].command.includes('exit 2')));assert.deepEqual(fs.readdirSync(s.dir),[],'Installing ran the hook for real in the session\'s folder');
  // The entries, run as Claude Code runs them, do what the hook does: a session start, a paid call, a free one.
  put(s,gate());const through=(command,body)=>ended(spawn('/bin/sh',['-c',command],{stdio:['pipe','pipe','pipe'],env:outside}),JSON.stringify(body)),entry=n=>(n<0?after.hooks.SessionStart.find(group=>group.hooks[0].command.includes(install.MARK)):after.hooks.PreToolUse.filter(group=>group.hooks[0].command.includes(install.MARK))[n]).hooks[0].command;
  for(const [command,body] of [[entry(-1),{hook_event_name:'SessionStart',cwd:s.home}],[entry(0),still(s)],[entry(0),call(s,HF+'balance',{})],[entry(0),call(s,HF+'new_thing',{a:1,b:2})],[entry(1),call(s,'Bash',{command:'ls'})],[entry(2),call(s,'Write',{file_path:path.join(s.dir,'GATE.json'),content:'{}'})]]){const out=await through(command,body);assert.deepEqual([out.code,out.out,out.err],[0,'','']);}
  // --status says what is installed, what the guard last reported, and every provider tool it saw with the names of its input's fields. It may be run anywhere.
  const seen=piped(['--status','--session',s.home],{...outside,CLAUDECODE:'1'});assert.equal(seen.code,0,seen.text);
  assert.match(seen.text,/^settings · [^\n]+settings\.local\.json · 4 of 4 entries · watch mode\nguard · sample-a · watch · version [a-f0-9]{12} · last ran \d+ s ago · session started 20[^ ]+ · allowed 0 · refused 0 · would have refused 3\nledger · 4 calls judged · 4 tools seen\n/);
  assert.match(seen.text,/^tool · Write · protected_write · would_refuse 1 · last 20[^ ]+ · input fields: content, file_path$/m);assert.match(seen.text,/^tool · mcp__higgsfield-studio__balance · free · free 1 · /m);assert.match(seen.text,/^tool · mcp__higgsfield-studio__generate_image · paid · would_refuse 1 · last 20[^ ]+ · input fields: model, prompt$/m);assert.match(seen.text,/^tool · mcp__higgsfield-studio__new_thing · unknown_paid · would_refuse 1 · last 20[^ ]+ · input fields: a, b$/m);
  // Again, in enforce mode: one set of entries, the provider entry wrapped, and no second copy, since the copy is of the file before the guard went in.
  const again=await typing([installer,'--session',s.home,'--project',PROJECT,'--mode','enforce'],PROJECT+'\n');assert.equal(again.code,0,again.text);assert.match(again.text,/Installed four entries · the entries that were there were replaced/);
  const second=json(file);assert.equal(install.installed(second).length,4);assert.deepEqual(install.strip(second),JSON.parse(original));assert.equal(copies().length,1);assert.equal(install.installed(second).filter(group=>group.hooks[0].command.includes('exit 2')).length,1);assert.ok(install.installed(second).every(group=>group.hooks[0].command.includes('--mode enforce')));
  // --remove asks for one word, and puts the dated copy back byte for byte.
  const kept=await typing([installer,'--remove','--session',s.home],'no\n');assert.equal(kept.code,3);assert.equal(install.installed(json(file)).length,4);
  const gone=await typing([installer,'--remove','--session',s.home],'remove\n');assert.equal(gone.code,0,gone.text);assert.match(gone.text,/Removed\. The settings file is the dated copy again, byte for byte/);assert.equal(fs.readFileSync(file,'utf8'),original);
  // Where he changed something else in between, only the four entries go and his change stays.
  assert.equal((await typing([installer,...args],PROJECT+'\n')).code,0);const changed={...json(file),model:'sonnet'};write(file,JSON.stringify(changed,null,2));const partly=await typing([installer,'--remove','--session',s.home],'remove\n');assert.equal(partly.code,0);assert.match(partly.text,/Removed the four entries\. Everything else in the file is as it was\./);assert.deepEqual(json(file),{...JSON.parse(original),model:'sonnet'});
  // A session with no settings file: the file is new, and removing takes it away again. --settings names another file, which the hook then protects too.
  const fresh=session(),own=path.join(fresh.home,'.claude','settings.local.json'),named=path.join(fresh.home,'guard-settings.json');
  const made=await typing([installer,'--session',fresh.home,'--project',PROJECT,'--mode','enforce'],PROJECT+'\n');assert.equal(made.code,0,made.text);assert.match(made.text,/Installed four entries · the file is new/);assert.equal(install.installed(json(own)).length,4);assert.deepEqual(Object.keys(json(own)),['hooks']);
  assert.equal((await typing([installer,'--remove','--session',fresh.home],'remove\n')).code,0);assert.ok(!fs.existsSync(own),'A settings file the installer made was left behind');
  assert.equal((await typing([installer,'--session',fresh.home,'--project',PROJECT,'--mode','enforce','--settings',named],PROJECT+'\n')).code,0);assert.ok(!fs.existsSync(own));assert.ok(install.installed(json(named)).every(group=>group.hooks[0].command.includes('--settings '+quotedArg(named))));
  await expect(ended(spawn('/bin/sh',['-c',json(named).hooks.PreToolUse[2].hooks[0].command],{stdio:['pipe','pipe','pipe'],env:outside}),JSON.stringify(call(fresh,'Write',{file_path:named,content:'{}'}))),2,/the settings of a session, which hold the guard itself/);
  // A settings file that cannot be read is left exactly as it is.
  const odd=session(),oddFile=write(path.join(odd.home,'.claude','settings.local.json'),'{ not json');const left=await typing([installer,'--session',odd.home,'--project',PROJECT,'--mode','watch'],PROJECT+'\n');assert.equal(left.code,3);assert.match(left.text,/is not JSON this installer can read, so nothing was changed/);assert.equal(fs.readFileSync(oddFile,'utf8'),'{ not json');
  // THE SELF-TEST FAILS LOUDLY. An installer whose checkout holds no hook installs nothing.
  const alone=path.join(base,'half-checkout','scripts','production-line');fs.mkdirSync(alone,{recursive:true});fs.copyFileSync(installer,path.join(alone,'install-guard.mjs'));const t=session();
  const failed=await typing([path.join(alone,'install-guard.mjs'),'--session',t.home,'--project',PROJECT,'--mode','enforce'],PROJECT+'\n');assert.equal(failed.code,1,failed.text);assert.match(failed.text,/FAILED {2}a tool on no list[^]*SELF-TEST FAILED\. Take 1 could not be reached or did not answer as it should, so nothing was installed and the settings file is as it was\./);assert.ok(!fs.existsSync(path.join(t.home,'.claude')));
  console.log('PASS: the installer refuses inside a Claude Code session and without a terminal, and tests the hook before it asks; the wrong commercial id installs nothing; it writes four entries, keeps every other setting and one dated copy of the file as it was; run again it leaves one set; --status lists every provider tool the guard saw with its field names; --remove puts the dated copy back byte for byte, keeps a change he made in between, and takes away a file it made; a settings file it cannot read is left alone; with the hook out of reach the self-test fails loudly and nothing is installed');
 }
}
function quotedArg(text){return "'"+String(text).replace(/'/g,"'\\''")+"'";}

// 9. Take 1 with the session tool, end to end. An expired pass remains counted even while the hook is active; its absence of a stamp is not proof of non-submission.
{
 const guard=await import(hook),s=session(),args={dir:s.dir,project:PROJECT,mode:'enforce',dry:false,lists:path.join(scripts,'guard-tools.json')},cap={id:'cap-1',steps:'all',cap:{amount_minor:300,scale:2,unit:'HF'},attempts:null,words:'The wave',set_at:LONG_AGO,spent:{amount_minor:0,scale:2},remaining:{amount_minor:300,scale:2},attempts_used:0};
 put(s,{...gate(),allocations:[cap],steps:gate().steps.map(step=>({...step,capped:true}))});
 // The guard began to refuse ten minutes ago, as its own state file says. A pass given five minutes ago was never used.
 await guard.judge({args,call:{hook_event_name:'SessionStart'},now:Date.now()-600000});record(s,'I-w:reference',pass({at:iso(Date.now()-300000),line_revision:40}));
 const check=()=>ended(spawn(process.execPath,[tool,'check','two:reference','--dir',s.dir,'--project',PROJECT,'--quote','2.75'],{stdio:['pipe','pipe','pipe'],env:outside}),'');
 // The guard has not run for ten minutes: it may be gone, so the pass stays counted and the cap refuses.
 const quiet=await check();assert.equal(quiet.code,5,quiet.out+quiet.err);assert.match(quiet.out,/already has a pass or is on its way to the owner under this cap/);
 // An active hook does not erase the reservation or grant a replacement job.
 const before=fs.readFileSync(passFile(s,'I-w:reference'),'utf8');
 await silent(runHook(s,call(s,'Bash',{command:'node '+tool+' check two:reference --dir '+s.dir+' --project '+PROJECT+' --quote 2.75'})));
 const held=await check();assert.equal(held.code,5,held.out+held.err);assert.match(held.out,/already has a pass or is on its way to the owner under this cap/);
 assert.equal(fs.readFileSync(passFile(s,'I-w:reference'),'utf8'),before,'Expiry changed the original reservation');
 assert.ok(!fs.existsSync(passFile(s,'two:reference')),'A replacement pass was created');
 console.log('PASS: a fresh hook heartbeat cannot remove an expired pass or bypass its spending cap');
}

// 10. File-only. Take 1 imports four modules of Node and nothing else, names no network module and starts no other program. It loads the session tool, and
// with it the rules, in one place only. The installer starts the hook for its self-test and names no network module either.
{
 const source=fs.readFileSync(hook,'utf8'),imports=ts.preProcessFile(source,true,true).importedFiles.map(file=>file.fileName).sort();assert.deepEqual(imports,['node:crypto','node:fs','node:path','node:url']);
 const banned=[/\bfetch\b/,/\bXMLHttpRequest\b/,/\bWebSocket\b/,/\bEventSource\b/,/\bsendBeacon\b/,/\bchild_process\b/,/\bworker_threads\b/,/\bnode:(?:http|https|http2|net|dgram|tls|dns|cluster|inspector)\b/,/\brequire\s*\(/,/\bprocess\.binding\b/,/(?<![.\w])exec\s*\(/,/\bexec(?:File|Sync|FileSync)\s*\(/,/\bspawn(?:Sync)?\s*\(/,/(?<![.\w])fork\s*\(/,/https?:\/\//];
 for(const pattern of banned)assert.doesNotMatch(source,pattern,'spend-guard.mjs names '+pattern);
 assert.equal(source.split('import(').length-1,1,'Take 1 loads code in more than one place');assert.match(source,/await import\(pathToFileURL\(path\.join\(here,'tsdpl\.mjs'\)\)\.href\)/);assert.ok(source.indexOf("if(dry) return {kind:'paid'")<source.indexOf('await import('),'A dry run loads the rules');
 // It prints nothing to allow: the one write to the output stream is the dry run's, which is never a hook.
 assert.equal(source.split('process.stdout.write').length-1,1);assert.match(source,/if\(args\.dry\) \{process\.stdout\.write/);assert.doesNotMatch(source,/permissionDecision|"allow"|'allow'/);
 const setup=fs.readFileSync(installer,'utf8'),used=ts.preProcessFile(setup,true,true).importedFiles.map(file=>file.fileName).sort();assert.deepEqual(used,['node:child_process','node:fs','node:path','node:readline/promises','node:url']);
 for(const pattern of banned.filter(pattern=>!/child_process|spawn/.test(pattern.source)))assert.doesNotMatch(setup,pattern,'install-guard.mjs names '+pattern);
 assert.equal(setup.split('spawnSync(').length-1,1,'The installer starts a program in more than one place');
 // The lists hold exactly the eight keys, both checks start as log, and no name is on two lists.
 const lists=json(path.join(scripts,'guard-tools.json')),guard=await import(hook);assert.deepEqual(Object.keys(lists),guard.LIST_KEYS);assert.deepEqual([lists.tier_check,lists.class_check],['log','log']);guard.readLists(path.join(scripts,'guard-tools.json'));
 for(const [a,b] of [['paid_tools','free_tools'],['paid_tools','never_tools'],['free_tools','never_tools']])assert.deepEqual(lists[a].filter(name=>lists[b].includes(name)),[],'A tool is on both '+a+' and '+b);
 assert.ok(lists.never_tools.includes('sync_agents')&&lists.paid_tools.includes('hub_video_run'));
 console.log('PASS: the hook imports fs, path, crypto and url alone, names no network module, starts no other program, loads the session tool in one place and never for a dry run, and writes to the output stream only in a dry run; the installer starts a program in one place, for its self-test; the lists hold exactly eight keys, start with both checks as log, and put no tool on two lists');
}
