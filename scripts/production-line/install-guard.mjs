#!/usr/bin/env node
// install-guard: puts the spend guard's four hook entries into the settings of ONE producing session, takes them out again, or says what the guard has seen.
// Installing is the owner's own act. It refuses to run inside a Claude Code session or without a terminal, and it asks him to type the commercial id before it
// writes anything. It writes one file, the session's settings, keeps a dated copy of what was there, and touches no other key in it.
//   node <checkout>/scripts/production-line/install-guard.mjs --session <production folder> --project <commercial id> --mode watch|enforce [--settings <file>] [--lists <file>]
//   node <checkout>/scripts/production-line/install-guard.mjs --status --session <production folder> [--settings <file>]
//   node <checkout>/scripts/production-line/install-guard.mjs --remove --session <production folder> [--settings <file>]
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
export const EXIT={ok:0,fault:1,usage:2,refused:3};
// Every entry this installer writes runs this file of the checkout, and that is how its entries are told from everything else in a settings file.
export const MARK='scripts/production-line/spend-guard.mjs',HOOK_TIMEOUT_S=15,COPY_MARK='.before-spend-guard-';
export const USAGE=`install-guard: the spend guard for one Claude Code session. It does not install or protect Codex. Run it yourself, in your own terminal.

  node <checkout>/scripts/production-line/install-guard.mjs --session <production folder> --project <commercial id> --mode watch|enforce [--settings <file>] [--lists <file>]
  node <checkout>/scripts/production-line/install-guard.mjs --status --session <production folder> [--settings <file>]
  node <checkout>/scripts/production-line/install-guard.mjs --remove --session <production folder> [--settings <file>]

watch refuses nothing and records what it would have refused. enforce refuses a paid provider call that has no pass.
The entries go into <production folder>/.claude/settings.local.json unless --settings names another file. A dated copy of that file is kept beside it.
Hooks are read when a session starts, so restart the session after installing, after changing the mode and after removing.`;
class Stop extends Error {constructor(code,message){super(message);this.code=code;}}
const isObj=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const say=line=>process.stdout.write(line+'\n');
const plain=(text,max=400)=>String(text).replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu,' ').replace(/ {2,}/g,' ').slice(0,max).trim();
// One argument for a POSIX shell, whatever it holds.
export const quoted=text=>"'"+String(text).replace(/'/g,"'\\''")+"'";
// The command of one entry. Claude Code runs it through a shell and hands the call on its input.
export function hookCommand({node,hook,dir,project,mode,lists=null,settings=null,dry=false}) {
  return [quoted(node),quoted(hook),'--dir',quoted(dir),'--project',quoted(project),'--mode',mode,...(lists?['--lists',quoted(lists)]:[]),...(settings?['--settings',quoted(settings)]:[]),...(dry?['--dry']:[])].join(' ');
}
// In enforce mode the entry for provider tools is wrapped: whatever goes wrong with the hook itself (a checkout that moved, no node, a crash, its own deadline)
// ends as exit 2, which blocks the call. Take 1's own exit 0 and exit 2 pass through as they are.
export const wrapped=command=>command+'; s=$?; if [ "$s" -eq 0 ]; then exit 0; fi; if [ "$s" -ne 2 ]; then echo "tsdpl spend guard: the guard could not run, so this call is refused. Tell the owner once." >&2; fi; exit 2';
// The four entries: when a session starts, before every tool of a connector, before every shell command, and before every write. Only the first two matter for
// spend; the last two keep the guard's own record current and its files out of a session's reach. The shell and write entries, and every entry in watch mode,
// are not wrapped: a failure of the hook itself there is a failure Claude Code passes over.
export function entriesFor(at) {
  const command=hookCommand(at),one=text=>({type:'command',command:text,timeout:HOOK_TIMEOUT_S});
  return {SessionStart:[{hooks:[one(command)]}],PreToolUse:[{matcher:'mcp__.*',hooks:[one(at.mode==='enforce'?wrapped(command):command)]},{matcher:'Bash',hooks:[one(command)]},{matcher:'Write|Edit|MultiEdit|NotebookEdit',hooks:[one(command)]}]};
}
const ownHook=hook=>isObj(hook)&&typeof hook.command==='string'&&hook.command.includes(MARK);
const ours=group=>isObj(group)&&Array.isArray(group.hooks)&&group.hooks.some(ownHook);
// The settings with every entry of this installer taken out, and nothing else changed. A list left empty is dropped, and so is a hooks key left with nothing.
export function strip(settings) {
  if(!isObj(settings)||!isObj(settings.hooks)) return settings;
  const hooks={};
  for(const [event,groups] of Object.entries(settings.hooks)) {const kept=Array.isArray(groups)?groups.flatMap(group=>{if(!ours(group))return [group];const rest=group.hooks.filter(hook=>!ownHook(hook));return rest.length?[{...group,hooks:rest}]:[];}):groups;if(!Array.isArray(kept)||kept.length) hooks[event]=kept;}
  const {hooks:_,...rest}=settings;void _;
  return Object.keys(hooks).length?{...rest,hooks}:rest;
}
// The settings with this installer's entries in place, once, after whatever was there. Run twice it leaves one set.
export function merge(settings,entries) {
  const base=strip(isObj(settings)?settings:{}),hooks={...(isObj(base.hooks)?base.hooks:{})};
  for(const [event,groups] of Object.entries(entries)) hooks[event]=[...(Array.isArray(hooks[event])?hooks[event]:[]),...groups];
  return {...base,hooks};
}
export const installed=settings=>isObj(settings)&&isObj(settings.hooks)?Object.values(settings.hooks).flatMap(groups=>Array.isArray(groups)?groups.filter(ours):[]):[];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

function parseArgs(argv) {
  const out={status:false,remove:false};
  for(let i=0;i<argv.length;i++) {
    const name=argv[i];
    if(name==='--status'||name==='--remove') {out[name.slice(2)]=true;continue;}
    if(!['--session','--project','--mode','--settings','--lists'].includes(name)) throw new Stop(EXIT.usage,'Unknown argument '+plain(name,40)+'.');
    if(i+1>=argv.length||Object.hasOwn(out,name.slice(2))) throw new Stop(EXIT.usage,name+' takes one value, once.');
    out[name.slice(2)]=argv[++i];
  }
  if(out.status&&out.remove) throw new Stop(EXIT.usage,'Give one of --status and --remove.');
  if(typeof out.session!=='string'||!out.session) throw new Stop(EXIT.usage,'Name the production folder of the session with --session.');
  return out;
}
// The production folder and the tsdpl folder inside it, which the session creates itself. A link in place of either is refused.
function folders(session) {
  const home=path.resolve(session);let stat;
  try {stat=fs.lstatSync(home);} catch {throw new Stop(EXIT.usage,'That production folder was not found: '+plain(home));}
  if(stat.isSymbolicLink()||!stat.isDirectory()) throw new Stop(EXIT.usage,'--session is the real production folder of the session. A link or a file is refused.');
  const real=fs.realpathSync(home),dir=path.join(real,'tsdpl');let inner=null;
  try {inner=fs.lstatSync(dir);} catch {/* Said below. */}
  return {home:real,dir,ready:!!inner&&inner.isDirectory()&&!inner.isSymbolicLink()};
}
function readSettings(file) {
  let text;try {text=fs.readFileSync(file,'utf8');} catch(error) {if(error.code==='ENOENT') return {text:null,settings:{}};throw new Stop(EXIT.fault,'The settings file could not be read: '+plain(file));}
  let settings;try {settings=JSON.parse(text);} catch {throw new Stop(EXIT.refused,'The settings file is there and is not JSON this installer can read, so nothing was changed: '+plain(file));}
  if(!isObj(settings)) throw new Stop(EXIT.refused,'The settings file does not hold one JSON object, so nothing was changed: '+plain(file));
  return {text,settings};
}
function writeWhole(file,text) {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const temporary=file+'.writing-'+process.pid;fs.writeFileSync(temporary,text,{flag:'wx'});fs.renameSync(temporary,file);
}
const copiesOf=file=>{try {return fs.readdirSync(path.dirname(file)).filter(name=>name.startsWith(path.basename(file)+COPY_MARK)).sort().map(name=>path.join(path.dirname(file),name));} catch {return [];}};
const stampNow=()=>new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z').replace('T','-');
// Installing and removing are the owner's own acts: never inside a Claude Code session, and never where nobody can be asked.
function ownTerminal(what) {
  if(process.env.CLAUDECODE||process.env.CLAUDE_CODE_ENTRYPOINT) throw new Stop(EXIT.refused,'This is running inside a Claude Code session. '+what+' the spend guard is the owner\'s own act: he runs this himself, in his own terminal.');
  if(!process.stdin.isTTY||!process.stdout.isTTY) throw new Stop(EXIT.refused,'This needs a terminal, so that the owner can be asked. '+what+' the spend guard is his own act: run it yourself, in your own terminal.');
}
async function typed(question) {
  const lines=readline.createInterface({input:process.stdin,output:process.stdout});
  try {return (await lines.question(question)).trim();} finally {lines.close();}
}

// THE SELF-TEST. Four dry calls through the exact commands that are about to be installed, each judged and none recorded: a tool on no list, a generate call
// that only asks the price, a paid call with no pass, and a write aimed at the gate file. When the hook cannot be reached, or answers anything else, nothing is installed.
export function selfTest(at) {
  const entries=entriesFor({...at,dry:true}),mcp=entries.PreToolUse[0].hooks[0].command,write=entries.PreToolUse[2].hooks[0].command,stops=at.mode==='enforce';
  // The paid tool is one the lists in use name, so the test holds for lists the owner has corrected.
  let named=[];try {const lists=JSON.parse(fs.readFileSync(at.lists||path.join(here,'guard-tools.json'),'utf8'));named=Array.isArray(lists.paid_tools)?lists.paid_tools.filter(name=>typeof name==='string'):[];} catch {/* Take 1 says so itself, below. */}
  const paid=named.find(name=>/generate/i.test(name))||named[0]||'generate_image',asks=/generate/i.test(paid);
  const cases=[
    {name:'a tool on no list',command:mcp,call:{tool_name:'mcp__tsdpl-selftest__noop',tool_input:{}},exit:0,kind:'unlisted',verdict:'free'},
    asks?{name:'a generate call that only asks the price',command:mcp,call:{tool_name:'mcp__tsdpl-selftest__'+paid,tool_input:{get_cost:true,prompt:'self-test'}},exit:0,kind:'quote',verdict:'free'}:{name:'a shell command that reaches no provider',command:entries.PreToolUse[1].hooks[0].command,call:{tool_name:'Bash',tool_input:{command:'ls'}},exit:0,kind:'unlisted',verdict:'free'},
    {name:'a paid call with no pass',command:mcp,call:{tool_name:'mcp__tsdpl-selftest__'+paid,tool_input:{prompt:'self-test'}},exit:stops?2:0,kind:'paid',verdict:stops?'refused':'would_refuse'},
    {name:'a write aimed at the gate file',command:write,call:{tool_name:'Write',tool_input:{file_path:path.join(at.dir,'GATE.json'),content:'{}'}},exit:stops?2:0,kind:'protected_write',verdict:stops?'refused':'would_refuse'},
  ];
  return cases.map(test=>{
    const ran=spawnSync('/bin/sh',['-c',test.command],{input:JSON.stringify({hook_event_name:'PreToolUse',cwd:at.dir,...test.call}),encoding:'utf8',timeout:20000});
    let out=null;try {out=JSON.parse(String(ran.stdout||'').trim().split('\n').at(-1));} catch {/* Said below. */}
    const ok=ran.status===test.exit&&isObj(out)&&out.kind===test.kind&&out.verdict===test.verdict;
    return {name:test.name,ok,got:ok?'':'exit '+ran.status+(isObj(out)?' · '+plain(out.kind)+' · '+plain(out.verdict):' · '+plain(String(ran.stderr||ran.error?.message||'no answer'),200))};
  });
}

async function install(args) {
  const {home,dir,ready}=folders(args.session),project=args.project,mode=args.mode;
  if(typeof project!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(project)) throw new Stop(EXIT.usage,'Name the commercial with --project <commercial id>.');
  if(mode!=='watch'&&mode!=='enforce') throw new Stop(EXIT.usage,'--mode is watch or enforce. Start with watch.');
  ownTerminal('Installing');
  if(!ready) throw new Stop(EXIT.refused,'The session\'s tsdpl folder is not there yet: '+plain(dir)+'. The session creates it once. Install the guard after that.');
  const file=path.resolve(args.settings||path.join(home,'.claude','settings.local.json')),lists=args.lists?path.resolve(args.lists):null,hook=path.join(here,'spend-guard.mjs');
  if(lists) try {JSON.parse(fs.readFileSync(lists,'utf8'));} catch {throw new Stop(EXIT.usage,'--lists names a file that cannot be read as JSON: '+plain(lists));}
  const at={node:process.execPath,hook,dir,project,mode,lists,settings:args.settings?file:null},{text,settings}=readSettings(file),entries=entriesFor(at),next=merge(settings,entries);
  say('Spend guard · '+project+' · '+mode+(mode==='watch'?' (refuses nothing, records what it would have refused)':' (refuses a paid provider call with no pass)'));
  say('Session folder  '+home);say('Settings file   '+file+(text===null?' (new)':''));say('Hook            '+hook);
  const results=selfTest(at);
  for(const result of results) say((result.ok?'  ok      ':'  FAILED  ')+result.name+(result.ok?'':' · '+result.got));
  if(results.some(result=>!result.ok)) throw new Stop(EXIT.fault,'SELF-TEST FAILED. Take 1 could not be reached or did not answer as it should, so nothing was installed and the settings file is as it was.');
  const answer=await typed('Type the commercial id to install the guard for it: ');
  if(answer!==project) throw new Stop(EXIT.refused,'That is not '+project+'. Nothing was installed.');
  // The copy is of the file as it was before any entry of this installer was in it, so removing can put exactly that back.
  let copy=null;
  if(text!==null&&!installed(settings).length) {
    const stamp=stampNow();
    for(let n=0;copy===null&&n<100;n++) {const name=file+COPY_MARK+stamp+(n?'-'+n:'');try {fs.writeFileSync(name,text,{flag:'wx'});copy=name;} catch(error) {if(error.code!=='EEXIST') throw error;}}
    if(copy===null) throw new Stop(EXIT.fault,'No dated copy of the settings file could be written, so nothing was installed.');
  }
  writeWhole(file,JSON.stringify(next,null,2)+'\n');
  const back=readSettings(file).settings,count=installed(back).length;
  if(count!==4||!same(strip(back),strip(settings))) throw new Stop(EXIT.fault,'The settings file does not read back as written. Look at it before starting the session: '+plain(file));
  say('Installed four entries'+(copy?' · the file as it was is kept as '+path.basename(copy):text===null?' · the file is new':' · the entries that were there were replaced'));
  say('Restart the session now: hooks are read when a session starts. Then run this again with --status and check that it reads "last ran".');
  if(mode==='watch') say('Watch mode refuses nothing. Read --status after a working day and verify the bounded synthetic cases in docs/spend-guard.md before separately authorizing enforce mode.');
  return EXIT.ok;
}
async function remove(args) {
  const {home}=folders(args.session),file=path.resolve(args.settings||path.join(home,'.claude','settings.local.json')),{text,settings}=readSettings(file);
  if(text===null||!installed(settings).length) {say('No entry of the spend guard is in '+file+'. Nothing was changed.');return EXIT.ok;}
  ownTerminal('Removing');
  const answer=await typed('Type remove to take the spend guard out of '+file+': ');
  if(answer!=='remove') throw new Stop(EXIT.refused,'Nothing was removed.');
  const bare=strip(settings),copy=copiesOf(file).at(-1)||null;let kept=null;
  try {kept=copy?fs.readFileSync(copy,'utf8'):null;} catch {/* No copy to compare with. */}
  // Where nothing else changed since the guard went in, the dated copy is put back byte for byte. Where the file was new, it is taken away again.
  if(kept!==null&&(()=>{try {return same(JSON.parse(kept),bare);} catch {return false;}})()) {writeWhole(file,kept);say('Removed. The settings file is the dated copy again, byte for byte ('+path.basename(copy)+').');}
  else if(!copy&&!Object.keys(bare).length) {fs.rmSync(file,{force:true});say('Removed. The settings file held nothing else and is gone again.');}
  else {writeWhole(file,JSON.stringify(bare,null,2)+'\n');say('Removed the four entries. Everything else in the file is as it was.');}
  say('Restart the session: hooks are read when a session starts, so the guard runs there until then.');
  return EXIT.ok;
}
// What the guard has seen. It reads the two files the hook keeps and the settings file, and changes nothing.
function status(args) {
  const {home,dir}=folders(args.session),file=path.resolve(args.settings||path.join(home,'.claude','settings.local.json'));
  let settings={};try {settings=readSettings(file).settings;} catch {/* Said as no entries. */}
  const groups=installed(settings),modes=[...new Set(groups.flatMap(group=>group.hooks.map(hook=>/--mode (watch|enforce)/.exec(hook.command)?.[1]).filter(Boolean)))];
  say('settings · '+file+' · '+(groups.length?groups.length+' of 4 entries · '+modes.join(' and ')+' mode':'no entry of the spend guard'));
  let state=null;try {state=JSON.parse(fs.readFileSync(path.join(dir,'guard','STATE.json'),'utf8'));} catch {/* Said below. */}
  if(!isObj(state)||state.format!=='tsdpl-guard.v1') say('guard · no record in '+path.join(dir,'guard')+'. Take 1 has not run in this session: hooks are read when a session starts.');
  else {
    const age=Math.round((Date.now()-Date.parse(String(state.last_run_at)))/1000),counts=isObj(state.counts)?state.counts:{};
    say('guard · '+plain(state.project_id)+' · '+plain(state.mode)+' · version '+plain(state.guard_version)+' · last ran '+(Number.isFinite(age)?age+' s ago':'at a time that cannot be read')+' · session started '+plain(state.session_started_at||'not seen')+' · allowed '+(counts.allowed|0)+' · refused '+(counts.refused|0)+' · would have refused '+(counts.would_refuse|0));
  }
  // Every provider tool the guard judged, with what it was taken for and the names of its input's fields: the list to correct guard-tools.json from.
  const seen=new Map();let lines=0;
  for(const name of ['LEDGER.1.jsonl','LEDGER.jsonl']) {
    let text='';try {text=fs.readFileSync(path.join(dir,'guard',name),'utf8');} catch {continue;}
    for(const line of text.split('\n')) {
      let row=null;try {row=JSON.parse(line);} catch {continue;}
      if(!isObj(row)||typeof row.tool!=='string') continue;lines++;
      const at=seen.get(row.tool)||{kinds:new Set(),verdicts:{},keys:new Set(),last:''};seen.set(row.tool,at);
      at.kinds.add(plain(row.kind,30));at.verdicts[plain(row.verdict,20)]=(at.verdicts[plain(row.verdict,20)]|0)+1;for(const key of Array.isArray(row.input_keys)?row.input_keys:[]) at.keys.add(plain(key,60));if(String(row.at)>at.last) at.last=String(row.at);
    }
  }
  say('ledger · '+lines+(lines===1?' call':' calls')+' judged · '+seen.size+(seen.size===1?' tool':' tools')+' seen');
  for(const [tool,at] of [...seen].sort((a,b)=>a[0]<b[0]?-1:1)) say('tool · '+plain(tool,160)+' · '+[...at.kinds].join(', ')+' · '+Object.entries(at.verdicts).map(([verdict,count])=>verdict+' '+count).join(', ')+' · last '+plain(at.last,30)+' · input fields: '+([...at.keys].sort().join(', ')||'none'));
  return EXIT.ok;
}

async function main(argv) {
  try {
    if(!argv.length||argv.includes('--help')||argv[0]==='help') {process.stderr.write(USAGE+'\n');return EXIT.usage;}
    const args=parseArgs(argv);
    return args.status?status(args):args.remove?await remove(args):await install(args);
  } catch(error) {
    if(error instanceof Stop) {process.stderr.write('install-guard: '+error.message+'\n');return error.code;}
    process.stderr.write('install-guard: stopped on a fault and changed nothing it can name. '+plain(error?.message||error)+'\n');return EXIT.fault;
  }
}
const direct=(()=>{try {return !!process.argv[1]&&fs.realpathSync(process.argv[1])===fs.realpathSync(fileURLToPath(import.meta.url));} catch {return false;}})();
if(direct) process.exitCode=await main(process.argv.slice(2));
