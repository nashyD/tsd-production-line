#!/usr/bin/env node
// Rehearse an import plan against a LOCAL preview. It signs in with the local
// development cookie, so it refuses any address that is not loopback. The hosted
// Site is imported through its own signed-in import page, never from here.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {importTs} from './load-ts.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const {runImport,planErrors,withRetry,sendWithRetry}=await importTs(path.join(root,'lib/production-line/import-plan.ts'));
const args=process.argv.slice(2),known={plan:true,base:true,'max-tier':true,readback:true,report:true,uploads:true,files:true,commit:false},given={};
const usage=message=>{console.error((message?message+'\n':'')+'Usage: node scripts/production-line/import.mjs --plan <IMPORT-PLAN.json> [--base http://127.0.0.1:5175] [--max-tier 1] [--readback state|full] [--uploads 1..16] [--files <hand-off folder>] [--report out.json] [--commit]');process.exit(2);};
// Every argument must be a known flag in its exact form; a mistyped limit must never widen a committed run.
for(let i=0;i<args.length;i++) {const name=args[i].startsWith('--')?args[i].slice(2):null;if(name===null||!(name in known)) usage('Unrecognised argument: '+args[i]);if(known[name]) {if(i+1>=args.length||args[i+1].startsWith('--')) usage('--'+name+' needs a value');given[name]=args[++i];} else given[name]=true;}
const planPath=given.plan,base=given.base||'http://127.0.0.1:5175',commit=given.commit===true,readback=given.readback||'state',reportPath=given.report;
if(given['max-tier']!==undefined&&!/^\d+$/.test(given['max-tier'])) usage('--max-tier must be a whole number');
if(!['state','full'].includes(readback)) usage('--readback must be state or full');
// --uploads above 1 rehearses the import page's way of committing: records one at a time, that many uploads beside them, the same retry rule.
if(given.uploads!==undefined&&!/^([1-9]|1[0-6])$/.test(given.uploads)) usage('--uploads must be a whole number from 1 to 16');
const uploads=given.uploads===undefined?1:Number(given.uploads),copies=given.files&&path.resolve(given.files);
const maxTier=given['max-tier']===undefined?undefined:Number(given['max-tier']);
if(!planPath) usage('--plan is required');
if(!['127.0.0.1','localhost','[::1]'].includes(new URL(base).hostname)) {console.error('Refusing a non-loopback address. Use the import page on the signed-in Site for hosted imports.');process.exit(2);}
const plan=JSON.parse(fs.readFileSync(planPath,'utf8')),headers={Cookie:'tsdpl_local_auth=1'},endpoint=base+'/api/production-line?project_id='+encodeURIComponent(plan.project_id);
const json=async response=>{const raw=await response.text();try{return {status:response.status,json:JSON.parse(raw)};}catch{return {status:response.status,json:{error:raw.slice(0,300)}};}};
// With several uploads at once a read that gets no answer is asked again, exactly as the two writes are: one lost answer must not cost the run its report.
const read=()=>fetch(endpoint,{headers}).then(json);
const io={
  async load() {const out=await (uploads>1?sendWithRetry(read):read());if(out.status!==200) throw new Error('Cannot read '+plan.project_id+': '+(out.json.error||out.status));return out.json;},
  post:body=>fetch(base+'/api/production-line',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)}).then(json),
  putSource:(id,bytes,mime)=>fetch(endpoint+'&source_id='+id,{method:'PUT',headers:{...headers,'Content-Type':mime,'X-TSDPL-Mode':'pilot'},body:bytes}).then(json),
  // A hand-off's plan carries no paths: with --files its bytes are the copies in that folder, each named by its SHA-256.
  async bytesFor(file) {const at=copies&&/^[a-f0-9]{64}$/.test(file.sha256||'')?path.join(copies,file.sha256):file.path;return at&&fs.existsSync(at)?new Uint8Array(fs.readFileSync(at)):null;},
  async readSource(id) {const response=await fetch(endpoint+'&source_id='+id,{headers});return response.ok?new Uint8Array(await response.arrayBuffer()):null;},
};
const structural=planErrors(plan,plan.project_id);if(structural.length) {console.error('Plan rejected:\n- '+structural.join('\n- '));process.exit(1);}
const began=Date.now(),report=await runImport(plan,uploads>1?withRetry(io):io,{commit,maxTier,readback,uploads,onStep:(r,again)=>console.log([r.outcome.padEnd(21),r.type.padEnd(11),r.status.padEnd(13),r.external_id,r.detail?'· '+r.detail:'',again?'· corrects the line above for this item':''].join(' '))});
console.log('\n'+(commit?'COMMITTED':'DRY RUN (nothing written)')+' · '+report.project_id+' · stage '+report.stage+' · revision '+report.revision_before+' → '+report.revision_after+' · writes '+report.writes+' · '+((Date.now()-began)/1000).toFixed(1)+' s'+(uploads>1?' · '+uploads+' uploads at once':''));
console.table(report.summary);
if(report.unconfirmed) console.log('The read that confirms what was stored could not be made ('+report.unconfirmed+'). Every item above is as the Site answered it. Run again to see what is saved.');
if(reportPath) fs.writeFileSync(reportPath,JSON.stringify(report,null,2));
process.exit(report.results.some(r=>r.outcome==='failed')?1:0);
