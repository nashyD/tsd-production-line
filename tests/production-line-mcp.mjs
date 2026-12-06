// THE tsdpl MCP SERVER. The owner asks in chat to pull a commercial up in a new tab, or to do anything the page does.
// The server is started here as Claude Code starts it, over standard input and output, against a
// folder of synthetic commercials. It finds a commercial by its id or its name, opens its page at the step that waits on him, and runs the producer tool's own
// commands in that commercial's folder, saying exactly what the tool says. It adds no power: it refuses what the tool would refuse, writes nothing itself,
// reads no token and opens no network connection. Synthetic only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),server=path.join(root,'scripts/production-line/mcp.mjs'),tool=path.join(root,'scripts/production-line/tsdpl.mjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-mcp-'));process.on('exit',()=>{try{fs.rmSync(tmp,{recursive:true,force:true});}catch{/* The system clears its own temporary folder. */}});
const relay=path.join(tmp,'TSDPL Relay'),home=path.join(tmp,'home'),lock=path.join(tmp,'pl-release.lock');fs.mkdirSync(relay);fs.mkdirSync(path.join(home,'.tsdpl'),{recursive:true});
const H=text=>createHash('sha256').update(text).digest('hex'),done=[];
// Two synthetic commercials. The first has a live gate, built as the tool's own suite builds one, with its final waiting on him; the second a gate the relay let go.
const A='sample-a',B='pilot',FINAL='v-final',MUSIC='v-music',iso=ms=>new Date(ms).toISOString(),T=Date.now(),LONG_AGO=iso(T-86400000);
const step=(id,title,role,depends_on,state,more={})=>({id,title,role,shot_id:null,depends_on,state,reasons:[],tier:null,historic:false,withdrawn:false,awaiting_decision:false,current:null,approved_sha256:null,approved_at:null,approved_draft_sha256:null,decisions:[],notes:[],...more});
const ok=(id,title,role,deps,hash,more={})=>step(id,title,role,deps,'approved',{current:{version_id:'v-'+id,number:1,sha256:hash,name:id+'.bin'},approved_sha256:hash,approved_at:LONG_AGO,decisions:[{decision:'approved',scopes:['all'],note:'',at:LONG_AGO}],...more});
const gateA={format:'tsdpl-gate.v1',project_id:A,stage:'review',review_since:iso(T-3600000),line_revision:41,plan_version:3,server_time:iso(T-4000),marks:[],steps:[ok('script','Script','script',[],H('a')),ok('scene','3D scene & camera paths','scene',['script'],H('b')),ok('voice','Early voice proof','voice',['script'],H('c')),ok('animatic','Full animatic','animatic',['script','scene','voice'],H('d')),
 ok('I-w:reference','Aftermath insert · photographic reference','reference',['animatic'],H('r'),{shot_id:'I-w'}),ok('I-w:clip','Aftermath insert · native clip','clip',['I-w:reference','voice'],H('k'),{shot_id:'I-w',tier:'final'}),ok('music','Music & mix proof','music',['script'],H('e'),{current:{version_id:MUSIC,number:2,sha256:H('e'),name:'music.wav'}}),ok('endcard','End card','endcard',['script'],H('f')),
 step('final','Full cut · final review','final',['animatic','I-w:clip','music','endcard'],'review',{awaiting_decision:true,current:{version_id:FINAL,number:4,sha256:H('g'),name:'cut v4.mp4'}})],checked_at:iso(T-2000),read_at:iso(T-4000),answers:[]};
for(const [id,gate] of [[A,gateA],[B,{format:'tsdpl-gate.v1',project_id:B,unreadable:'The relay window let this folder go, so this file opens nothing until a relay runs on it again.',held:'let_go',checked_at:iso(T),read_at:iso(T),answers:[]}]]){fs.mkdirSync(path.join(relay,id,'tsdpl'),{recursive:true});fs.writeFileSync(path.join(relay,id,'tsdpl','GATE.json'),JSON.stringify(gate,null,2));}
fs.writeFileSync(path.join(home,'.tsdpl','commercials.json'),JSON.stringify({[A]:'Synthetic Agent · EP9 · Forty Yards',[B]:'Synthetic Agent · EP10 · Lakefront'}));
const env={...process.env,HOME:home,USERPROFILE:home,TSDPL_RELAY_DIR:relay,TSDPL_MCP_NO_OPEN:'1',TSDPL_RELEASE_LOCK:lock};

// One server for the whole suite, spoken to as Claude Code speaks to it: one JSON-RPC message per line, each answered by its id.
const child=spawn(process.execPath,[server],{cwd:tmp,env,stdio:['pipe','pipe','pipe']});let buffer='',stderr='';const waiting=new Map();let next=0;
child.stdout.on('data',d=>{buffer+=d;let at;while((at=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,at);buffer=buffer.slice(at+1);if(!line.trim())continue;const m=JSON.parse(line);waiting.get(m.id)?.(m);waiting.delete(m.id);}});
child.stderr.on('data',d=>{stderr+=d;});
const ask=(method,params)=>new Promise((resolve,reject)=>{const id=++next,timer=setTimeout(()=>reject(new Error('No answer to '+method+'. '+stderr)),60000);waiting.set(id,m=>{clearTimeout(timer);resolve(m);});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,...(params?{params}:{})})+'\n');});
const tool_=async(name,args={})=>{const m=await ask('tools/call',{name,arguments:args});assert.ok(m.result,'tools/call answers with a result');return {text:m.result.content.map(c=>c.text).join('\n'),error:!!m.result.isError};};
const direct=(...args)=>{const r=spawnSync(process.execPath,[tool,...args],{cwd:root,env,encoding:'utf8'});return {code:r.status,out:((r.stdout||'')+(r.stderr||'')).trim()};};

try{
 // 1. The handshake and the list of tools.
 {const init=await ask('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'suite',version:'0'}});
  assert.deepEqual([init.result.protocolVersion,init.result.serverInfo.name,!!init.result.capabilities.tools],['2025-06-18','tsdpl',true]);assert.match(init.result.instructions,/Only the owner approves, takes back an approval, or pairs a new computer/);
  assert.equal((await ask('initialize',{protocolVersion:'1999-01-01'})).result.protocolVersion,'2025-06-18','An unknown version is answered with the newest this server speaks');
  child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
  assert.deepEqual((await ask('ping')).result,{});assert.equal((await ask('resources/list')).error.code,-32601);
  const listed=(await ask('tools/list')).result.tools,ACTS=['pl_hold','pl_lift_hold','pl_cap','pl_end_cap','pl_mark','pl_unmark','pl_rules','pl_keep','pl_place','pl_frames','pl_resolve_note','pl_reopen_note','pl_release_record','pl_revoke_release','pl_stage','pl_lead','pl_answer','pl_dismiss','pl_lesson','pl_lesson_change','pl_lesson_retire','pl_import','pl_register'];
  assert.deepEqual(listed.map(t=>t.name),['pl_commercials','pl_open','pl_status','pl_notes','pl_asks','pl_run',...ACTS]);
  // Release G2: each act of his page has its own tool, and each takes his exact words. Approving, taking an approval back and pairing have none.
  for(const t of listed.filter(t=>ACTS.includes(t.name))){assert.ok(t.inputSchema.required.includes('his_words')&&t.inputSchema.required.includes('commercial'),t.name+' takes his words');assert.equal(t.inputSchema.additionalProperties,false);}
  assert.ok(!listed.some(t=>/approve|take_back|pair/.test(t.name)),'no tool approves, takes back or pairs');
  const run=listed.find(t=>t.name==='pl_run');for(const line of ['tsdpl offer <step> <file>','tsdpl reopen <step>','tsdpl page --dir <folder>'])assert.ok(run.description.includes(line),'pl_run names '+line);
  assert.ok(run.description.length<8000,'pl_run carries the command lines, not the whole help');
  done.push('the handshake, six tools and one for each act of his page, pl_run carrying every command line of the tool');}
 // 2. The commercials here, by the names this computer keeps for them.
 {const r=await tool_('pl_commercials');assert.equal(r.error,false);
  assert.equal(r.text,'Synthetic Agent · EP10 · Lakefront · '+B+' · relay let go\nSynthetic Agent · EP9 · Forty Yards · '+A+' · relay live · waiting on the owner: Full cut · final review');
  done.push('the commercials here, by name, with the relay state and what waits on him');}
 // 3. "Pull up Forty Yards": the page at the step that waits on him, on its current version, and the link for a push to his phone.
 {const url='http://127.0.0.1:3000/production-line?project_id='+A+'&step=final&v='+FINAL;
  const r=await tool_('pl_open',{commercial:'forty yards'});assert.equal(r.error,false);assert.equal(r.text,'page · '+url+' · Full cut · final review v4\nThe page not opened here (TSDPL_MCP_NO_OPEN). Link for a push to his phone: '+url);
  assert.match((await tool_('pl_open',{commercial:'sample-a',step:'music'})).text,new RegExp('step=music&v='+MUSIC+' · Music & mix proof v2'));
  assert.match((await tool_('pl_open',{commercial:'lakefront'})).text,new RegExp('^page · http://127\\.0\\.0\\.1:3000/production-line\\?project_id='+B+' · the commercial'),'A folder the relay let go opens on the commercial');
  const nope=await tool_('pl_open',{commercial:A,step:'s9:clip'});assert.equal(nope.error,true);assert.match(nope.text,/This commercial has no step s9:clip\.\n\(exit 3\)/);
  for(const [asked,words] of [['synthetic agent',/More than one commercial fits "synthetic agent": Synthetic Agent · EP10 · Lakefront \(pilot\); Synthetic Agent · EP9 · Forty Yards \(sample-a\)\./],['mailbox',/No commercial here fits "mailbox"\. Here: /],['',/Name the commercial/]]){const r=await tool_('pl_open',{commercial:asked});assert.equal(r.error,true);assert.match(r.text,words);}
  done.push('a commercial named by words of its name or the start of its id opens at the step waiting on him, with the link for his phone; a name that fits two, or none, is refused with what is here');}
 // 4. Reading: what the tool prints, word for word, and look by default, so a reading session marks nothing as read.
 // The age of the verified read moves between the two runs, so it is the one thing not compared.
 {const aged=t=>t.replace(/verified \d+ s ago/g,'verified N s ago'),r=await tool_('pl_status',{commercial:A}),d=direct('status','--dir',path.join(relay,A,'tsdpl'),'--project',A,'--look');assert.equal(aged(r.text),aged(d.out+'\n(exit '+d.code+')'));
  assert.equal(fs.existsSync(path.join(relay,A,'tsdpl','heard')),false,'Nothing was marked as heard');
  const notes=await tool_('pl_notes',{commercial:A,step:'final'}),dn=direct('notes','final','--dir',path.join(relay,A,'tsdpl'),'--project',A,'--look');assert.equal(aged(notes.text),aged(dn.out+'\n(exit '+dn.code+')'));
  const asks=await tool_('pl_asks',{commercial:A});assert.match(asks.text,/\(exit \d\)$/);
  done.push('status, notes and questions say exactly what the tool says, and mark nothing as read');}
 // 5. Any command through pl_run, held to the tool's own rules: a write stops while a release is going out, an unknown command and a second folder are refused.
 {fs.mkdirSync(lock);const r=await tool_('pl_run',{commercial:A,command:'account',args:['--account','synthetic','--credits','10']});
  assert.equal(r.error,true);assert.match(r.text,/account not started · a release is going out \(pl-release\.lock is held\)\. Nothing was written or spent\./);fs.rmSync(lock,{recursive:true});
  assert.match((await tool_('pl_run',{commercial:A,command:'page',args:['--step','music']})).text,/step=music/);
  for(const [args,words] of [[{command:'rm',args:[]},/The tool has no command "rm"/],[{command:'status',args:['--dir','/tmp']},/Leave out --dir and --project/],[{command:'status',args:['--project',B]},/Leave out --dir and --project/]]){const x=await tool_('pl_run',{commercial:A,...args});assert.equal(x.error,true);assert.match(x.text,words);}
  done.push('any command runs through pl_run in the commercial\'s own folder, and stops where the tool stops');}
 // 5b. ACTS ON HIS WORD (release G2). A typed tool writes the act his page would send, with his exact words, as the tool's own request, and says what the
 // relay answered. Without his words nothing is written. The relay is played here by answering the request file the way it does.
 {const dir=path.join(relay,A,'tsdpl'),requests=path.join(dir,'requests'),WORDS='Hold the music for now, I want to hear the new mix first';
  const none=await tool_('pl_hold',{commercial:A,steps:['music'],reason:'Waiting on the new mix',his_words:''});assert.equal(none.error,true);assert.match(none.text,/Quote his exact words/);
  assert.equal(fs.existsSync(requests)?fs.readdirSync(requests).filter(n=>n.startsWith('act-')).length:0,0,'nothing was written without his words');
  // The relay's part: answer each act request as it appears, done, with what the Site answered, and take the request away.
  const seen=[],answer=setInterval(()=>{let names=[];try{names=fs.readdirSync(requests);}catch{return;}for(const n of names){const m=/^act-([0-9a-f-]{36})\.json$/.exec(n);if(!m||names.includes('act-'+m[1]+'.answer.json'))continue;const body=JSON.parse(fs.readFileSync(path.join(requests,n),'utf8'));seen.push(body);fs.rmSync(path.join(requests,n));fs.writeFileSync(path.join(requests,'act-'+m[1]+'.answer.json'),JSON.stringify({format:'tsdpl-relayed-answer.v1',kind:'act',request_id:m[1],answered_at:new Date().toISOString(),outcome:'done',reason:'Done on his word, and recorded with his words',result:{hold_id:'00000000-0000-4000-8000-0000000000a1'}}));}},100);
  try{
   const r=await tool_('pl_hold',{commercial:'forty yards',steps:['music'],reason:'Waiting on the new mix',his_words:WORDS});assert.equal(r.error,false,r.text);
   assert.match(r.text,/^waiting · act set_hold · request [0-9a-f-]{36} written · waiting for the relay to carry it\ndone · A hold on music · on his words "Hold the music for now, I want to hear the new mix first" · he can undo it with one tap on the page\nresult · \{"hold_id":"00000000-0000-4000-8000-0000000000a1"\}\n\(exit 0\)$/);
   const [hold]=seen;assert.deepEqual(Object.keys(hold),['format','kind','id','at','project_id','act','body','his_words','said_at']);
   assert.deepEqual([hold.format,hold.kind,hold.project_id,hold.act,hold.body,hold.his_words],['tsdpl-request.v1','act',A,'set_hold',{steps:['music'],reason:'Waiting on the new mix'},WORDS]);
   const mark=await tool_('pl_mark',{commercial:A,step:'endcard',reason:'He made the end card himself',his_words:'Mark the end card as done outside the line'});assert.equal(mark.error,false,mark.text);
   assert.deepEqual([seen[1].act,seen[1].body],['skip_step',{node_id:'endcard',reason:'He made the end card himself'}],'a mark names its step as the page does');
   const imp=await tool_('pl_import',{commercial:A,name:'20261025-handoff',his_words:'Yes, import the receipts hand-off'});assert.equal(imp.error,false,imp.text);assert.match(imp.text,/\ndone · A hand-off imported 20261025-handoff · .* · it has no undo/);
  }finally{clearInterval(answer);}
  // A field that decides a file is refused before anything is written.
  const before=fs.readdirSync(requests).length,bad=await tool_('pl_place',{commercial:A,node_id:'music',from:{version_id:MUSIC},decision:'approved',his_words:'Put the old mix back up please'});
  assert.equal(bad.error,true);assert.match(bad.text,/pl_place takes no decision/);assert.equal(fs.readdirSync(requests).length,before,'nothing was written');
  done.push('each act of his page runs as the tool\'s own request with his exact words, and nothing is written without them');}
 // 6. The server itself: it starts only the tool and the system's opener, opens no connection and reads no token.
 {const source=fs.readFileSync(server,'utf8');
  for(const banned of [/\bfetch\s*\(/,/node:https?\b/,/node:net\b/,/\.token\b/,/\.tsdpl[\\/']+link/,/\beval\b/,/new Function/])assert.doesNotMatch(source,banned);
  assert.deepEqual([...source.matchAll(/spawn\(([^,]+),/g)].map(m=>m[1]),['process.execPath','cmd'],'Only the tool and the opener are started');
  done.push('the server opens no connection, reads no token, and starts only the tool and the opener');}
}finally{child.kill();}
console.log('PASS: the tsdpl MCP server. '+done.join('; '));
