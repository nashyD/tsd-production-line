// Local synthetic panel, inbox and save-recovery contracts. No network or production files.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';
import {jsx} from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import {importTs,tsModuleUrl} from '../scripts/production-line/load-ts.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),app=name=>path.join(root,'app/production-line',name),lib=name=>importTs(path.join(root,'lib/production-line',name));
// A .tsx file is compiled here; its .ts imports go through the repository's own loader, and packages resolve from node_modules.
// Each compiled file is written beside the others in a folder of its own, which is removed when the suite ends, so a file imports its neighbours by
// address. Carried inside one another as data, the files of the page grew past what loads in reasonable time.
const compiledTsx=new Map(),builtTsx=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-screen-'));process.on('exit',()=>{try{fs.rmSync(builtTsx,{recursive:true,force:true});}catch{/* The system clears its own temporary folder. */}});
function tsxUrl(file){
 file=path.resolve(file);if(compiledTsx.has(file))return compiledTsx.get(file);
 const built=path.join(builtTsx,compiledTsx.size+'-'+path.basename(file).replace(/\.tsx?$/,'')+'.mjs'),url=pathToFileURL(built).href;compiledTsx.set(file,url);
 const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const linked=out.replace(/^import\s+['"][^'"]+\.css['"];?\s*$/mg,'').replace(/^((?:import|export)\s+(?:[^;'"]*?\sfrom\s+)?)(['"])([^'"]+)\2/mg,(_,keyword,quote,spec)=>{
  if(!spec.startsWith('.')&&!spec.startsWith('@/'))return keyword+JSON.stringify(import.meta.resolve(spec));
  const from=spec.startsWith('@/')?path.join(root,spec.slice(2)):path.resolve(path.dirname(file),spec),target=[from+'.tsx',from+'.ts',from].find(f=>fs.existsSync(f)&&fs.statSync(f).isFile());assert.ok(target,'Cannot resolve '+spec+' from '+file);
  return keyword+JSON.stringify(target.endsWith('.tsx')||spec.startsWith('@/')?tsxUrl(target):tsModuleUrl(target));});
 fs.writeFileSync(built,linked);return url;
}
const tsx=name=>import(tsxUrl(app(name)));

const Rules=await tsx('rules-panel.tsx'),Guard=await tsx('guard-card.tsx'),Lessons=await tsx('lessons-panel.tsx'),Inbox=await tsx('inbox/inbox-client.tsx');
const {saveInboxAsk}=await importTs(app('inbox/ask-save.ts'));
const PS=await lib('pending-save.ts');
const render=(component,props)=>renderToStaticMarkup(jsx(component,props)),at='2026-10-09T00:00:00.000Z',project='synthetic',owner='synthetic-owner';
const switches={cards:true,lessons_to_sessions:true,likeness:false,options:true,guard_required:false,asks:true};
const line={project_id:project,owner,shots:[{id:'one',title:'Synthetic'}],versions:[],current:{}};
assert.equal(Rules.draftOf(line).likeness,false);assert.equal(Rules.draftOf(line).guard,false);
const changes=Rules.changesOf(line,Rules.draftOf(line),switches).changes;assert.ok(!changes.likeness&&!changes.guard);
assert.match(render(Rules.default,{line,blocked:false,send:async()=>null,switches}),/Standing rules/);
assert.match(render(Lessons.default,{lessons:[],projectId:project,blocked:false,sending:false,send:async()=>null}),/Lessons/);
const guard=render(Guard.default,{guard:{state:'on',seen_at:at},relay:{last_seen:at},serverTime:at,projectId:project});assert.match(guard,/Codex protection is unavailable/);assert.doesNotMatch(guard,/Copy|Install command/);
const question={ask_id:'00000000-0000-4000-8000-000000000001',step:'one:reference',question:'SYNTHETIC which label?',choices:[{key:'a',label:'Green',note:''},{key:'b',label:'Blue',note:''}],recommended:'a',session:'fixture',created_at:at,answer:null,dismissed_at:null};
const overview=Inbox.readOverview({server_time:at,account_readings:[],commercials:[{project_id:project,title:'Synthetic',stage:'review',waiting:[{kind:'card',step_id:'one:reference',card_id:'card-1',number:1,since:at,opens:'1 still · no quote given'}],waiting_count:1,asks:[question],asks_open:1,rail:[{id:'one:reference',look:'waiting_on_you'}],shots_total:1,with_producer:1,guard:{state:'on',seen_at:at},relay:{last_seen:at}}]});
const view=Inbox.inboxView(overview,Date.parse(at));assert.equal(view.count,2);assert.match(view.cards[0].rows[0].name,/Card v1/);assert.equal(view.cards[0].asks.length,1);assert.match(view.cards[0].guard,/Claude hook/);
assert.match(render(Inbox.InboxScreen,{state:{overview,now:Date.parse(at),problem:'',checked:null,beats:{}},actions:{openAccounts(){},closeAccounts(){},saved(){},answerAsk:async()=>null}}),/One tap answers/);
const map=new Map(),storage={get length(){return map.size;},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
const payload={action:'answer_ask',ask_id:question.ask_id,choice:'b'};let posts=0,last='';
let out=await saveInboxAsk(storage,owner,project,payload,{post:async request=>{posts++;last=request.event_id;return {status:200,json:{ask_id:question.ask_id,answer:{key:'b',label:'Blue',at}}};},receipt:async()=>null});assert.equal(out.kind,'saved');assert.equal(map.size,0);
out=await saveInboxAsk(storage,owner,project,payload,{post:async request=>{posts++;last=request.event_id;throw Error('lost reply');},receipt:async()=>null});assert.equal(out.kind,'unconfirmed');assert.equal(map.size,1);assert.equal(PS.readPointers(storage,PS.pendingKey(owner,project),project)[0].event_id,last);
const count=posts;await saveInboxAsk(storage,owner,project,payload,{post:async()=>{posts++;return {status:200,json:{}};},receipt:async()=>null});assert.equal(posts,count,'An unresolved original was submitted again');map.clear();
out=await saveInboxAsk(storage,owner,project,payload,{post:async request=>{last=request.event_id;throw Error('lost reply');},receipt:async id=>({status:'committed',event_id:id})});assert.equal(out.kind,'saved');assert.equal(map.size,0);
out=await saveInboxAsk(storage,owner,project,payload,{post:async request=>{last=request.event_id;return {status:409,json:{error:'Already answered. Nothing changed.'}};},receipt:async id=>({status:'not_recorded',event_id:id})});assert.equal(out.kind,'refused');assert.equal(map.size,0);
// Keep approvals from the home page: his tap carries every clip the tile lists, at the revision the page read, and an empty keep is never sent.
{let sent=null;map.clear();await saveInboxAsk(storage,owner,project,{action:'keep_approvals',expected_revision:7,steps:[{step:'one:clip',version_id:'v-1'}]},{post:async request=>{sent=request;return {status:200,json:{}};},receipt:async id=>({status:'committed',event_id:id})});
 assert.deepEqual({...sent,event_id:''},{action:'keep_approvals',project_id:project,mode:'pilot',expected_revision:7,event_id:'',steps:[{step:'one:clip',version_id:'v-1'}]});map.clear();
 assert.equal((await saveInboxAsk(storage,owner,project,{action:'keep_approvals',expected_revision:7,steps:[]},{post:async()=>{throw Error('posted');},receipt:async()=>null})).kind,'unconfirmed','an empty keep is never sent');
 const withKeep=Inbox.readOverview({server_time:at,account_readings:[],commercials:[{project_id:project,title:'Synthetic',stage:'review',waiting:[],waiting_count:0,rail:[],keep:{revision:7,items:[{step:'one:clip',version_id:'v-1',title:'One · native clip'},{step:'not a step id',version_id:'v-2',title:'x'}]}}]});
 assert.deepEqual(withKeep.commercials[0].keep,{revision:7,items:[{step:'one:clip',version_id:'v-1',title:'One · native clip'}]});
 const html=render(Inbox.InboxScreen,{state:{overview:withKeep,now:Date.parse(at),problem:'',checked:null,beats:{}},actions:{openAccounts(){},closeAccounts(){},saved(){},keep:async()=>{}}});
 assert.match(html,/Keep approvals · Synthetic/);assert.match(html,/A new voice re-opened 1 clip whose files you approved: One · native clip\./);assert.match(html,/Keep 1 approval/);}
console.log('PASS: real panels, safe defaults, honest Claude-only guard, inbox card/question counts and durable one-tap question recovery; the home page keeps approvals across a new voice with one tap');
