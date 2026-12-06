// A small commercial built through the application's own rules, for the pure suites of release 20: versions with the record beside each, the owner's decisions,
// his standing rules, shot cards with his decisions on them, and the gate file a session would read. Nothing here is a second copy of a rule: every state comes
// from statusFor, every gate from gateFor, and every rule change from rulesAfter.
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {importTs} from '../../../scripts/production-line/load-ts.mjs';
const here=path.dirname(fileURLToPath(import.meta.url)),lib=name=>importTs(path.join(here,'../../../lib/production-line',name));
export const libs=async()=>({model:await lib('model.ts'),gate:await lib('gate.ts'),rules:await lib('rules.ts'),cards:await lib('cards.ts'),lessons:await lib('lessons.ts'),asks:await lib('asks.ts'),candidates:await lib('candidates.ts'),spend:await lib('spend.ts'),metrics:await lib('metrics.ts'),view:await lib('review-view.ts')});
export const T0=Date.parse('2026-10-08T12:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),clone=value=>JSON.parse(JSON.stringify(value));
export const HF=(amount_minor,scale=2)=>({amount_minor,scale,unit:'HF'});
// A card body that passes validateCard. Every suite starts from this one and changes what it tests.
export const cardBody=(more={})=>({produced_by:'claude-code session',says:'We open at eight.',does:'She sets the cup down and looks up',framing:'Medium close, eye level',camera:{side:'subject_left',words:'just off her shoulder'},lens:'50mm',hidden:[{what:'The second chair',why:'It is behind the plant in the script'}],then:'She stands and the camera follows',people:['Dr. Reed'],risks:['Hands at the cup'],prompt:{model:'GPT Image 2.5',text:'A woman at a desk, morning light\nMedium close, 50mm'},stills:2,quote:HF(550),lessons:{followed:[],not_followed:[],na:[]},revises:null,questions:[],gate_seen:null,...more});
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';
export function world(L,{project='fixture-world',shots=[{id:'w1',title:'Shot 1'},{id:'w2',title:'Shot 2'},{id:'w3',title:'Shot 3'}],speech=false}={}){
 const {model,gate:G,rules:R,cards:C}=L,line=model.seedLine(project,'Fixture Owner');line.revision=10;line.plan_version=2;line.speech_required=speech;line.shots=shots;line.candidates={};
 const have={};let n=0,clock=T0-6*3600000,lessons,asks;
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0'),tick=(ms=60000)=>iso(clock+=ms);
 const job=(minor=275,more={})=>({provider:'higgsfield',account_ref:'main credits workspace',job_id:'job-'+(++n),model:'gpt-image-2.5',submitted_at:iso(clock),charge:HF(minor),historic:false,...more});
 // made: the job a session reported, true for a session's file with no job, or nothing for the owner's own upload. beside keeps the version off the step.
 const put=(id,made=null,more={})=>{
  const role=node(id).role,mime=media(role),v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash:sha(project+' bytes '+(++n)),size:100,mime,duration_ms:/^(image|text)/.test(mime)?null:6000,input_versions:model.dependencies(line,node(id)),created_at:tick(),created_by:'account-owner'};
  line.versions.push(v);if(!more.beside)line.current[id]=v.id;have[v.asset_id]=true;
  line.candidates[v.id]=made?{via:'relay',produced_by:'session',tier:more.tier??null,inputs:more.inputs||[],job:made===true?null:made,unlocks:more.unlocks||[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,...(more.claims?{claims:more.claims}:{}),...(more.option?{option:more.option}:{}),bought_before_approval:false,withdrawn_at:null,...(more.beside?{beside:more.beside}:{}),...(more.held?{held:more.held}:{})}:{via:'owner',tier:more.tier??null,withdrawn_at:null};
  line.revision++;return v;
 };
 const decide=(v,decision='approved',note='',scopes=node(v.node_id).scopes)=>{if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});const d={id:uuid(),version_id:v.id,hash:v.hash,decision,scopes,note,actor:'account-owner',created_at:tick(),watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}};line.decisions.push(d);line.revision++;return d;};
 const mark=(...ids)=>{for(const id of ids)(line.skips??=[]).push({id:uuid(),node_id:id,reason:'Settled before the loop',created_by:'account-owner',created_at:tick(),withdrawn_at:null});line.revision++;};
 const early=()=>mark('script','scene','animatic',...(speech?['voice']:[]));
 const hold=steps=>{(line.holds??=[]).push({id:uuid(),steps,reason:'Wait for the client call',set_at:tick(),set_by:'account-owner',lifted_at:null});line.revision++;};
 // His save of the standing rules form, through the same function the Site uses.
 const rule=changes=>{const after=R.rulesAfter(line,changes,tick(),'account-owner');if(after.errors.length)throw new Error(after.errors.join('; '));if(after.rules)line.rules=after.rules;else delete line.rules;line.revision++;return after;};
 // A card rule as a record from before 2026-11-04 holds it, written in place: since the shot card step left the line rulesAfter never
 // turns it on, and the readers take it for its form and let it bind nothing.
 const oldCardRule=(exempt=[])=>{line.rules={...(line.rules||{}),cards:{exempt,set_at:tick(),set_by:'account-owner'}};line.revision++;};
 // A card a session sent for a shot, as the Site keeps it: never its words.
 const card=async(shot,more={})=>{const body=cardBody(more),sha256=await C.cardHash(body),entry=((line.cards??={})[shot]??={versions:[],decisions:[]}),version={id:uuid(),number:entry.versions.length+1,sha256,placed_at:tick(),by:body.produced_by,stills:body.stills,quote:body.quote,people:body.people};entry.versions.push(version);line.revision++;return {...version,body};};
 const decideCard=(shot,version,decision='approved',more={})=>{const d={id:uuid(),card_id:version.id,sha256:version.sha256,decision,...more,actor:'account-owner',created_at:tick()};line.cards[shot].decisions.push(d);line.revision++;return d;};
 const snapshot=()=>({mode:'pilot',rollout:{project_id:project,stage:'review',ceiling:'review',default_stage:'disabled',validation:false,revision:3,updated_at:iso(T0-8*3600000),storage:'ready'},line,
  steps:model.nodes(line).map(x=>{const skip=model.activeSkip(line,x.id);return {...x,...model.statusFor(line,x.id,have),...(skip?{skip:{id:skip.id,reason:skip.reason,created_by:skip.created_by,created_at:skip.created_at}}:{})};}),
  assets:Object.keys(have).map(id=>({id,available:true})),...(lessons!==undefined?{lessons}:{}),...(asks!==undefined?{asks}:{}),server_time:iso(clock+5000)});
 const gate=()=>G.gateFor(snapshot(),iso(clock+5000));
 // The file as the relay writes it: read five seconds after the last save and confirmed forty seconds after that, or sooner when a suite asks about the 30 seconds of his take-back.
 const file=(confirmed=40000)=>G.stampGate(gate(),iso(clock+5000+confirmed),iso(clock+5000));
 const ask=(more={})=>({quote:2.75,now:clock+46000,project_id:project,...more});
 const statuses=()=>Object.fromEntries(snapshot().steps.map(step=>[step.id,{state:step.state,reasons:step.reasons}]));
 return {line,have,node,put,decide,mark,early,hold,rule,oldCardRule,card,decideCard,job,snapshot,gate,file,ask,statuses,uuid,tick,step:id=>gate().steps.find(s=>s.id===id),set lessons(value){lessons=value;},set asks(value){asks=value;},get clock(){return clock;}};
}
