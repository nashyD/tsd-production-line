#!/usr/bin/env node
// Write a SYNTHETIC production folder and its manifest of intent, shaped like a real hand-off: a few large
// videos, many stills and documents, receipts, and the decisions, feedback and provider observations that
// point at them. It exists so the hand-off tools and the import page can be rehearsed and timed on loopback
// with files that are plainly not a production. It writes only inside the folder it is given.
import fs from 'node:fs';
import path from 'node:path';
const args=process.argv.slice(2),known={out:true,project:true,files:true,mb:true,seed:true},given={};
const usage=message=>{console.error((message?message+'\n':'')+'Usage: node scripts/production-line/synthetic-handoff.mjs --out <new folder> [--project cove] [--files 106] [--mb 320] [--seed 1]');process.exit(2);};
for(let i=0;i<args.length;i++) {const name=args[i].startsWith('--')?args[i].slice(2):null;if(name===null||!(name in known)) usage('Unrecognised argument: '+args[i]);if(i+1>=args.length||args[i+1].startsWith('--')) usage('--'+name+' needs a value');given[name]=args[++i];}
for(const name of ['files','mb','seed']) if(given[name]!==undefined&&!/^\d+$/.test(given[name])) usage('--'+name+' must be a whole number');
const out=given.out&&path.resolve(given.out),project=given.project||'cove',count=Number(given.files||106),megabytes=Number(given.mb||320),seed=Number(given.seed||1);
if(!out) usage('--out is required');
if(count<12||count>290) usage('--files must be between 12 and 290');
if(megabytes<1||megabytes>4000) usage('--mb must be between 1 and 4000');
if(fs.existsSync(out)&&fs.readdirSync(out).length) {console.error('Refusing to write into a folder that is not empty: '+out);process.exit(2);}
fs.mkdirSync(out,{recursive:true});
// Small deterministic generator: the same seed writes the same bytes, so two timing runs compare like with like.
let state=(seed*2654435761)>>>0||1;const next=()=>{state^=state<<13;state>>>=0;state^=state>>>17;state^=state<<5;state>>>=0;return state;};
const noise=size=>{const words=new Uint32Array(Math.ceil(size/4));for(let i=0;i<words.length;i++) words[i]=next();return Buffer.from(words.buffer,0,size);};
const lines=(size,tag)=>{const parts=[];let length=0;for(let n=0;length<size;n++) {const line='SYNTHETIC '+tag+' line '+n+' '+next().toString(16).padStart(8,'0')+next().toString(16).padStart(8,'0')+'\n';parts.push(line);length+=line.length;}return Buffer.from(parts.join('').slice(0,size));};
// Shares of the file count and of the bytes, by group. The small groups keep at least the files the records below need.
const receipts=Math.max(2,Math.round(count*.055)),ledgers=Math.max(1,Math.round(count*.04)),large=Math.max(1,Math.round(count*.04)),medium=Math.max(2,Math.round(count*.11)),stills=Math.max(3,Math.round(count*.28)),documents=count-receipts-ledgers-large-medium-stills;
const total=megabytes*1048576,cap=100*1048576-4096,size=(share,n,least)=>Math.min(cap,Math.max(least,Math.floor(total*share/n)));
const files=[],add=(label,name,kind,bytes,over={})=>{fs.writeFileSync(path.join(out,name),bytes);files.push({path:name,kind,label,source_time:'2026-10-07T21:02:42Z',provenance:'SYNTHETIC production folder for a hand-off rehearsal',limitations:'Software test only; no human commercial acceptance',...over});return label;};
const pad=n=>String(n).padStart(3,'0'),videos=[],photos=[],approvals=[],accounts=[],texts=[];
for(let i=0;i<large;i++) videos.push(add('cut-'+pad(i),'SYNTHETIC-cut-'+pad(i)+'.mp4',i%2?'native_take':'reference_cut',noise(size(.5,large,65536)+i)));
for(let i=0;i<medium;i++) videos.push(add('take-'+pad(i),'SYNTHETIC-take-'+pad(i)+(i%3===2?'.wav':'.mp4'),i%3===2?'original_recording':'native_take',noise(size(.3,medium,32768)+i)));
for(let i=0;i<stills;i++) photos.push(add('still-'+pad(i),'SYNTHETIC-still-'+pad(i)+'.png',i%2?'working_proof':'original_photo',noise(size(.17,stills,16384)+i)));
for(let i=0;i<documents;i++) {const kind=['script_document','historical_plan','qa_report'][i%3],extension=['.txt','.md','.json'][i%3],body=extension==='.json'?Buffer.from(JSON.stringify({SYNTHETIC:true,document:i,text:lines(size(.03,documents,2048),'document-'+i).toString()})):lines(size(.03,documents,2048)+i,'document-'+i);
  // Every sixth document corrects the one of the same role three before it, and every fifth names its neighbour, so the ordering rules are exercised.
  texts.push(add('doc-'+pad(i),'SYNTHETIC-doc-'+pad(i)+extension,kind,body,{...(i%6===5?{supersedes:'doc-'+pad(i-3)}:{}),...(i%5===4?{related:['doc-'+pad(i-1)]}:{})}));}
for(let i=0;i<receipts;i++) approvals.push(add('approval-'+pad(i),'SYNTHETIC-approval-'+pad(i)+'.json','approval_receipt',Buffer.from(JSON.stringify({SYNTHETIC:true,receipt:i,words:'that still looks right',note:lines(1024,'approval-'+i).toString()}))));
for(let i=0;i<ledgers;i++) accounts.push(add('ledger-'+pad(i),'SYNTHETIC-ledger-'+pad(i)+'.jsonl','provider_receipt',Buffer.from(Array.from({length:40},(_,n)=>JSON.stringify({SYNTHETIC:true,ledger:i,job:n,mark:next().toString(16)})).join('\n')+'\n')));
const pick=(list,i)=>list[i%list.length],claims=Math.round(count*.19),notes=Math.round(count*.24),jobs=Math.round(count*.19);
const intent={project_id:project,owner:'SYNTHETIC producer',observed_at:'2026-10-07T22:30:00Z',current_claude_session:'SYNTHETIC rehearsal session',files,
  human_receipts:Array.from({length:claims},(_,i)=>({label:'decision-'+pad(i),subject:pick(photos,i),receipt:pick(approvals,i),reported_approver:'SYNTHETIC owner',reported_at:'2026-10-07T12:40:00Z',verbatim:'SYNTHETIC that still looks right, number '+i,scopes:['likeness of this still'],exclusions:'This still only; excludes every video made from it and any production decision',confidence:'direct_verbatim'})),
  feedback:Array.from({length:notes},(_,i)=>({label:'feedback-'+pad(i),subject:i%2?pick(photos,i):pick(videos,i),reported_by:'SYNTHETIC owner',reported_at:'2026-10-07T19:12:00Z',verbatim:'SYNTHETIC too close; props drift, number '+i,at_ms:i%2?null:1000+i*10,origin_ref:'chat message'})),
  provider_observations:Array.from({length:jobs},(_,i)=>({label:'job-'+pad(i),provider:'synthetic-provider',account_ref:'SYNTHETIC workspace',job_id:'job-'+pad(i),what:'SYNTHETIC still '+i,state:'completed',charge:{amount:'2.75',unit:'HF',confirmed:true},observed_at:'2026-10-07T22:24:23Z',receipt:pick(accounts,i),output:pick(photos,i)})),
  open_human_gates:['SYNTHETIC gate: nothing here was approved by a person'],unresolved_conflicts:[]};
fs.writeFileSync(path.join(out,'intent.json'),JSON.stringify(intent,null,1));
const bytes=files.reduce((sum,file)=>sum+fs.statSync(path.join(out,file.path)).size,0);
console.log('Wrote '+files.length+' SYNTHETIC files ('+(bytes/1048576).toFixed(1)+' MB) and intent.json in '+out+' · '+claims+' reported decisions, '+notes+' feedback notes, '+jobs+' provider observations · largest file '+(Math.max(...files.map(file=>fs.statSync(path.join(out,file.path)).size))/1048576).toFixed(1)+' MB');
