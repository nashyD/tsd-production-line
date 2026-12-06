#!/usr/bin/env node
// THE tsdpl MCP SERVER. Any Claude Code session on
// a computer that runs producers reaches the Production Line through it: it lists the commercials whose folders are here, opens a commercial's review page in
// a new tab, and runs every command of the producer tool beside it in this checkout, in the commercial's own tsdpl folder. It adds no power of its own: each
// command is the tool's, held to the tool's rules, and the tool reaches the Site only through the paired link. It approves nothing and pairs nothing.
// Standard input and output carry the protocol, one JSON-RPC message per line. Nothing here writes to the Site, reads a token or touches the network.
//   claude mcp add --scope user tsdpl -- node <checkout>/scripts/production-line/mcp.mjs
// TSDPL_RELAY_DIR names the folder that holds one folder per commercial (default ~/Documents/TSDPL Relay). ~/.tsdpl/commercials.json may name the
// commercials the Site gives no title here, as {"<commercial id>": "<name>"}. TSDPL_MCP_NO_OPEN=1 prints the address instead of opening it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import {spawn} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url)),tool=path.join(here,'tsdpl.mjs'),repo=path.resolve(here,'..','..');
const VERSION='1.0.0',PROTOCOLS=['2025-06-18','2025-03-26','2024-11-05'];
const relayRoot=()=>process.env.TSDPL_RELAY_DIR||path.join(os.homedir(),'Documents','TSDPL Relay');
// The Production Line's address, given to the tool's page command for a folder whose receipts do not name it yet. The tool itself names no address.
const SITE=process.env.TSDPL_SITE||'http://127.0.0.1:3000';
const ID=/^[A-Za-z0-9][A-Za-z0-9-]{0,99}$/;

// The titles the line gives its registered commercials, read from this checkout, and any names this computer keeps for the older ones.
async function titles(){
 const names={};
 try{const {importTs}=await import(pathToFileURL(path.join(here,'load-ts.mjs')).href),R=await importTs(path.join(repo,'lib/production-line/rollout.ts'));for(const [id,policy] of Object.entries(R.PROJECT_POLICY||{}))if(policy&&typeof policy.title==='string')names[id]=policy.title;}catch{/* A checkout without titles names its commercials by id. */}
 try{const kept=JSON.parse(fs.readFileSync(path.join(os.homedir(),'.tsdpl','commercials.json'),'utf8'));for(const [id,name] of Object.entries(kept))if(ID.test(id)&&typeof name==='string'&&name.trim())names[id]=name.trim().slice(0,200);}catch{/* No names file: ids only. */}
 return names;
}
// Every commercial with a tsdpl folder on this computer, with its name where one is known and what its gate says.
async function commercials(){
 const root=relayRoot(),names=await titles();let entries=[];
 try{entries=fs.readdirSync(root,{withFileTypes:true});}catch{return [];}
 return entries.filter(e=>e.isDirectory()&&ID.test(e.name)&&fs.existsSync(path.join(root,e.name,'tsdpl'))).map(e=>{
  let gate=null;try{gate=JSON.parse(fs.readFileSync(path.join(root,e.name,'tsdpl','GATE.json'),'utf8'));}catch{/* No gate yet. */}
  const steps=Array.isArray(gate?.steps)?gate.steps:[],waiting=steps.filter(s=>s&&s.awaiting_decision===true).map(s=>String(s.title||s.id));
  // Live means the relay verified this gate in the last ten minutes. Anything older is said with its time.
  const at=Date.parse(String(gate?.checked_at||'')),relay=!gate?'no gate':gate.held==='let_go'?'let go':Number.isFinite(at)&&Date.now()-at<600000?'live':'last read '+(Number.isFinite(at)?new Date(at).toISOString().slice(0,16).replace('T',' ')+' UTC':'at an unknown time');
  return {id:e.name,name:names[e.name]||null,dir:path.join(root,e.name,'tsdpl'),relay,waiting:relay==='live'?waiting:[]};
 }).sort((a,b)=>(a.name||a.id).localeCompare(b.name||b.id));
}
// A commercial named by its id, part of its id, or words of its name. One match or a clear refusal that lists what is here.
async function pick(asked){
 const all=await commercials(),q=String(asked||'').trim().toLowerCase();
 if(!q)throw new Error('Name the commercial: its id or words of its name. Here: '+list(all));
 const exact=all.filter(c=>c.id.toLowerCase()===q);if(exact.length===1)return exact[0];
 const words=q.split(/\s+/).filter(Boolean),found=all.filter(c=>c.id.toLowerCase().includes(q)||words.every(w=>(c.name||'').toLowerCase().includes(w)));
 if(found.length===1)return found[0];
 throw new Error((found.length?'More than one commercial fits "'+asked+'": '+list(found):'No commercial here fits "'+asked+'". Here: '+list(all))+'.');
}
const list=items=>items.length?items.map(c=>(c.name?c.name+' ':'')+'('+c.id+')').join('; '):'no tsdpl folder in '+relayRoot();

// The tool, run in this checkout for one commercial's folder. Its own words and its exit code come back as they are.
function run(c,command,args,timeoutS){
 return new Promise(resolve=>{
  const site=command==='page'&&!args.includes('--site')?['--site',SITE]:[];
  const child=spawn(process.execPath,[tool,command,...args,...site,'--dir',c.dir,'--project',c.id],{cwd:repo,env:process.env,stdio:['ignore','pipe','pipe']});
  let out='';const add=d=>{out+=d;if(out.length>200000)out=out.slice(-200000);};child.stdout.on('data',add);child.stderr.on('data',add);
  const timer=setTimeout(()=>{child.kill();out+='\n(stopped after '+timeoutS+' s by the MCP server)';},timeoutS*1000);
  child.on('close',code=>{clearTimeout(timer);resolve({code:code??1,out:out.trim()});});
 });
}
// Opening a page on this computer: the browser TSDPL_BROWSER names (a macOS app name such as "Google Chrome"), else the system's own.
function open(url){
 if(process.env.TSDPL_MCP_NO_OPEN==='1')return Promise.resolve('not opened here (TSDPL_MCP_NO_OPEN)');
 const mac=process.platform==='darwin',app=mac&&process.env.TSDPL_BROWSER&&/^[A-Za-z0-9 .-]{1,60}$/.test(process.env.TSDPL_BROWSER)?process.env.TSDPL_BROWSER:null;
 const [cmd,args,where]=mac?['open',app?['-a',app,url]:[url],app?'in '+app+' on this Mac':'in the default browser on this Mac']:process.platform==='win32'?['cmd',['/c','start','',url],'in the default browser on this computer']:['xdg-open',[url],'in the default browser on this computer'];
 return new Promise(resolve=>{const child=spawn(cmd,args,{stdio:'ignore',detached:true});child.on('error',()=>resolve('could not be opened here'));child.on('spawn',()=>{child.unref();resolve('opened '+where);});});
}

const COMMERCIAL={type:'string',description:'The commercial: its id, part of its id, or words of its name (for example "Morning Pour" or "demo"). pl_commercials lists them.'};
const TOOLS=[
 {name:'pl_commercials',description:'List the commercials whose tsdpl folders are on this computer: id, name, whether the relay is live, and the steps waiting on the owner. Reads files only.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:'pl_open',description:'Open a commercial\'s review page in a new browser tab on this computer, at the step that waits on the owner (or the step named), on its current version. Use when the owner says "pull up <commercial>". When he is on his phone, also send him the returned link as a push notification. Writes nothing.',inputSchema:{type:'object',properties:{commercial:COMMERCIAL,step:{type:'string',description:'Optional step id, such as final, music, endcard or <shot id>:clip.'},version:{type:'string',description:'Optional exact version id.'}},required:['commercial'],additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:'pl_status',description:'The commercial\'s gate: stage, revision, holds, caps, rules, questions, and each step with its state. look=true (the default) prints without marking anything as read, for any session that is not this commercial\'s producer.',inputSchema:{type:'object',properties:{commercial:COMMERCIAL,look:{type:'boolean'}},required:['commercial'],additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:'pl_notes',description:'Every note and decision of the owner\'s on one step. look=true (the default) marks nothing as read.',inputSchema:{type:'object',properties:{commercial:COMMERCIAL,step:{type:'string'},look:{type:'boolean'}},required:['commercial','step'],additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:'pl_asks',description:'Every question a session put to the owner on this commercial, with his answer.',inputSchema:{type:'object',properties:{commercial:COMMERCIAL},required:['commercial'],additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:'pl_run',description:'Run any command of the producer tool for one commercial, in its own folder, with the tool\'s own rules: check, card, offer, review, assembly, wait, notes, withdraw, status, watch, release, reopen, plan, supersede, restore, account, ask, asks, page, act. Give the arguments exactly as on the command line, without --dir and --project. Writes go through the paired link and stop while a release is going out. A reopen, a plan change, a restore and an act carry the owner\'s exact words from your chat. Usage:\n',inputSchema:{type:'object',properties:{commercial:COMMERCIAL,command:{type:'string'},args:{type:'array',items:{type:'string'}},timeout_s:{type:'integer',minimum:5,maximum:3600,description:'How long to let it run, 600 unless given. A wait or a watch is given its own --timeout as well.'}},required:['commercial','command'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false}},
];
// ACTS ON HIS WORD. One typed tool for each act of his page a session may do when he asks in its chat: each takes his exact words and the act's
// own fields, and runs tsdpl act, which the relay carries and the Site holds to every rule the act has. Approving, taking an approval back and pairing a
// computer have no tool: they are his alone, on his page. Each act shows on his page with his words, and one tap undoes it where it can be put back.
const WORDS={type:'string',description:'The owner\'s exact words from your chat that ask for this, 5 to 500 characters on one line, as he typed them.'},SAID={type:'string',description:'Optional: when he said it, an ISO time with its zone. Leave out when he said it just now.'};
const STEPS={description:'"all", or step ids such as ["S03:clip","music"].',anyOf:[{type:'string',enum:['all']},{type:'array',items:{type:'string'},minItems:1,maxItems:100}]};
const LINE={type:'string',maxLength:300,description:'One plain line.'};
const ACT_TOOLS=[
 {name:'pl_hold',act:'set_hold',description:'Put a hold on steps, on his word: no job and no file is taken there until it is lifted.',props:{steps:STEPS,reason:LINE},required:['steps','reason']},
 {name:'pl_lift_hold',act:'lift_hold',description:'Lift a hold, on his word. pl_status names each hold with its id.',props:{hold_id:{type:'string'},reason:LINE},required:['hold_id']},
 {name:'pl_cap',act:'set_allocation',description:'Set a spending cap over steps, in Higgsfield credits, on his word. A cap is never raised in place: end it and set a new one.',props:{steps:STEPS,cap:{type:'object',description:'{"amount_minor":2500,"scale":2,"unit":"HF"} is 25.00 HF.',properties:{amount_minor:{type:'integer',minimum:0},scale:{type:'integer',minimum:0,maximum:6},unit:{type:'string',enum:['HF']}},required:['amount_minor','scale','unit'],additionalProperties:false},attempts:{type:'integer',minimum:1,maximum:99},words:LINE},required:['steps','cap','words']},
 {name:'pl_end_cap',act:'end_allocation',description:'End a spending cap, on his word. pl_status names each cap with its id.',props:{allocation_id:{type:'string'},reason:LINE},required:['allocation_id']},
 {name:'pl_mark',act:'skip_step',description:'Mark a step as not reviewed here, on his word: no file is taken there until the mark is withdrawn.',props:{step:{type:'string'},reason:{type:'string',maxLength:500}},required:['step','reason'],map:a=>({node_id:a.step,reason:a.reason})},
 {name:'pl_unmark',act:'withdraw_skip',description:'Withdraw a mark, on his word.',props:{skip_id:{type:'string'},reason:{type:'string',maxLength:500}},required:['skip_id','reason']},
 {name:'pl_rules',act:'set_rules',description:'Turn the commercial\'s standing rules on or off, on his word: lessons, the likeness gate, stills per pass, the spend guard. changes is the object his Rules panel sends.',props:{changes:{type:'object'},confirm_old_relay:{type:'boolean',enum:[true]}},required:['changes']},
 {name:'pl_keep',act:'keep_approvals',description:'Keep his approvals across a new voice or scene, on his word: each step with the version that stays approved.',props:{steps:{type:'array',items:{type:'object',properties:{step:{type:'string'},version_id:{type:'string'}},required:['step','version_id'],additionalProperties:false},minItems:1}},required:['steps']},
 {name:'pl_place',act:'place_existing',description:'Put a stored file up for review at a step, on his word: from a stored source ({"source_id"}) or another version ({"version_id"}).',props:{node_id:{type:'string'},from:{type:'object'},duration_ms:{type:'integer'},producer_review:{type:'object'}},required:['node_id','from']},
 {name:'pl_frames',act:'move_to_frames',description:'Move the commercial to Frames, on his word: each shot then gets a 3D frame before its still.',props:{},required:[]},
 {name:'pl_resolve_note',act:'resolve_note',description:'Resolve one of his notes, on his word, saying what changed.',props:{note_id:{type:'string'},explanation:{type:'string',maxLength:2000}},required:['note_id','explanation']},
 {name:'pl_reopen_note',act:'reopen_note',description:'Reopen a resolved note, on his word, saying what still needs work.',props:{note_id:{type:'string'},explanation:{type:'string',maxLength:2000}},required:['note_id','explanation']},
 {name:'pl_release_record',act:'private_release',description:'Record a private release of the approved, bound final, on his word. It sends nothing to anyone.',props:{final_binding:{type:'object'}},required:['final_binding']},
 {name:'pl_revoke_release',act:'revoke_release',description:'Revoke a private release record, on his word.',props:{release_id:{type:'string'},reason:{type:'string',maxLength:500}},required:['release_id','reason']},
 {name:'pl_stage',act:'set_rollout',description:'Move the commercial to another stage, on his word: review opens it, intake takes evidence only, disabled closes it.',props:{stage:{type:'string',enum:['disabled','intake','review']},reason:LINE},required:['stage','reason']},
 {name:'pl_lead',act:'set_lead',description:'Make a person he lists the lead of this commercial, or give it back to him (person_id null), on his word.',props:{person_id:{type:['string','null']}},required:['person_id']},
 {name:'pl_answer',act:'answer_ask',description:'Answer a session\'s question with the choice he gave in your chat. pl_asks names each with its id and choices.',props:{ask_id:{type:'string'},choice:{type:'string',enum:['a','b','c']}},required:['ask_id','choice']},
 {name:'pl_dismiss',act:'dismiss_ask',description:'Set a session\'s question aside without an answer, on his word.',props:{ask_id:{type:'string'}},required:['ask_id']},
 {name:'pl_lesson',act:'add_lesson',description:'Keep a lesson, on his word: from one of his notes or decisions, or in his own words, with its rule, family and scope.',props:{from:{type:'object'},words:{type:'string',maxLength:4000},family:{type:'string'},scope:{type:'object'},rule:{type:'string',maxLength:1000}},required:[]},
 {name:'pl_lesson_change',act:'revise_lesson',description:'Change a lesson\'s rule, family or scope, on his word.',props:{lesson_id:{type:'string'},rule:{type:['string','null']},family:{type:'string'},scope:{type:'object'}},required:['lesson_id']},
 {name:'pl_lesson_retire',act:'retire_lesson',description:'Retire a lesson, on his word.',props:{lesson_id:{type:'string'}},required:['lesson_id']},
 {name:'pl_import',act:'commit_import',description:'Import a staged hand-off that carries a person\'s words, a receipt or provider figures, on his word, in place of his Import tap. The session\'s link then records exactly what its plan lists. name is the hand-off\'s folder name, as the link printed it when it staged it.',props:{name:{type:'string'}},required:['name']},
 // A new commercial drafted on his word. It goes on the line only on his own Approve on the home page; the answer names its new id.
 {name:'pl_register',act:'draft_registration',description:'Draft a new commercial for the PL on his word: its title, owner, whether it has speech and its shot list, carried through this commercial. Nothing opens until he approves it on his home page; the answer names the id the Site gave it, and tsdpl status says when he decides.',props:{registration:{type:'object',description:'{"title":"...","owner":"Sam Rivera","speech_required":true,"shots":[{"id":"S1","title":"..."}]}'},revises:{type:'string',description:'Only for a draft he sent back: its id.'}},required:['registration']},
];
const COMMANDS=['check','card','offer','review','assembly','wait','notes','withdraw','status','watch','release','reopen','plan','supersede','restore','account','ask','asks','page','act','voice-batch','voice-authorize'];

// One act's tool as the protocol lists it: the commercial, the act's own fields, his words, and when he said them.
const actTool=t=>({name:t.name,description:t.description+' Takes his exact words from your chat, and shows on his page with them and, where it can be put back, one-tap Undo.',inputSchema:{type:'object',properties:{commercial:COMMERCIAL,...t.props,his_words:WORDS,said_at:SAID},required:['commercial',...t.required,'his_words'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false}});
const text=(words,isError=false)=>({content:[{type:'text',text:words}],...(isError?{isError:true}:{})});
const said=r=>r.out+'\n(exit '+r.code+')';
async function call(name,a={}){
 if(name==='pl_commercials'){const all=await commercials();return text(all.length?all.map(c=>(c.name||'(no name here)')+' · '+c.id+' · relay '+c.relay+(c.waiting.length?' · waiting on the owner: '+c.waiting.join(', '):'')).join('\n'):'No tsdpl folder in '+relayRoot()+'.');}
 const c=await pick(a.commercial);
 if(name==='pl_open'){
  const args=[...(a.step?['--step',String(a.step)]:[]),...(a.version?['--version',String(a.version)]:[])],r=await run(c,'page',args,60);
  const url=/(https?:\/\/\S+)/.exec(r.out)?.[1];if(r.code!==0||!url)return text(said(r),true);
  return text(r.out+'\nThe page '+await open(url)+'. Link for a push to his phone: '+url);
 }
 if(name==='pl_status'){const r=await run(c,'status',a.look===false?[]:['--look'],120);return text(said(r),r.code!==0&&r.code!==4);}
 if(name==='pl_notes'){const r=await run(c,'notes',[String(a.step),...(a.look===false?[]:['--look'])],120);return text(said(r),r.code!==0&&r.code!==4);}
 if(name==='pl_asks'){const r=await run(c,'asks',[],120);return text(said(r),r.code!==0);}
 const typed=ACT_TOOLS.find(t=>t.name===name);
 if(typed){
  // His words and the act's own fields, and nothing else. The tool and the Site judge them; nothing here decides whether the act may be done.
  const extra=Object.keys(a).filter(k=>!['commercial','his_words','said_at',...Object.keys(typed.props)].includes(k));if(extra.length)throw new Error(name+' takes no '+extra.join(', ')+'. Approving and every other decision on a file are his alone, on his page.');
  if(typeof a.his_words!=='string'||!a.his_words.trim())throw new Error('Quote his exact words from your chat in his_words. An act is done on his word only.');
  const fields=Object.fromEntries(Object.keys(typed.props).filter(k=>a[k]!==undefined).map(k=>[k,a[k]])),body=typed.map?typed.map(fields):fields;
  const r=await run(c,'act',[typed.act,'--body',JSON.stringify(body),'--his-words',a.his_words,...(a.said_at?['--said-at',String(a.said_at)]:[])],180);
  return text(said(r),r.code!==0);
 }
 if(name==='pl_run'){
  const command=String(a.command||''),args=Array.isArray(a.args)?a.args.map(String):[];
  if(!COMMANDS.includes(command))throw new Error('The tool has no command "'+command+'". Its commands: '+COMMANDS.join(', ')+'.');
  if(args.some(x=>x==='--dir'||x==='--project'))throw new Error('Leave out --dir and --project: the commercial names its own folder.');
  const r=await run(c,command,args,Math.min(3600,Math.max(5,Number(a.timeout_s)||600)));return text(said(r),r.code!==0&&r.code!==4);
 }
 throw new Error('No tool named '+name);
}

// The command lines of the tool's own usage, as the tool prints them: each "tsdpl <command>" line and the lines that continue it.
async function usageText(){try{const t=await import(pathToFileURL(tool).href),lines=String(t.USAGE||'').split('\n'),kept=[];let on=false;for(const line of lines){if(/^  tsdpl /.test(line)){on=true;kept.push(line.trim());}else if(on&&/^ {6,}\S/.test(line))kept.push('  '+line.trim());else on=false;}return kept.join('\n');}catch{return '';}}
const write=message=>process.stdout.write(JSON.stringify(message)+'\n');
async function handle(m){
 const reply=result=>m.id!==undefined&&write({jsonrpc:'2.0',id:m.id,result}),fail=(code,message)=>m.id!==undefined&&write({jsonrpc:'2.0',id:m.id,error:{code,message}});
 try{
  if(m.method==='initialize'){const asked=m.params?.protocolVersion;return reply({protocolVersion:PROTOCOLS.includes(asked)?asked:PROTOCOLS[0],capabilities:{tools:{}},serverInfo:{name:'tsdpl',version:VERSION},instructions:'The TSD Production Line from this computer. pl_commercials lists the commercials here; pl_open pulls one up in a new tab; pl_status, pl_notes and pl_asks read; pl_run runs any producer tool command. When the owner asks in your chat for anything his page does (a hold, a cap, a mark, the rules, a stage, the lead, an answer, a lesson, a note, a stored file, an import, a private release record, Frames), do it with its pl_ tool and his exact words: he never has to open the page for it. Only the owner approves, takes back an approval, or pairs a new computer, on his own page.'});}
  if(m.method==='ping')return reply({});
  if(m.method==='tools/list'){const usage=await usageText();return reply({tools:[...TOOLS.map(t=>t.name==='pl_run'?{...t,description:t.description+usage}:t),...ACT_TOOLS.map(actTool)]});}
  if(m.method==='tools/call'){try{return reply(await call(m.params?.name,m.params?.arguments||{}));}catch(error){return reply(text(String(error?.message||error),true));}}
  if(typeof m.method==='string'&&m.method.startsWith('notifications/'))return;
  return fail(-32601,'Method not found: '+m.method);
 }catch(error){return fail(-32603,String(error?.message||error));}
}
const lines=readline.createInterface({input:process.stdin});
lines.on('line',line=>{if(!line.trim())return;let m;try{m=JSON.parse(line);}catch{return write({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}});}void handle(m);});
