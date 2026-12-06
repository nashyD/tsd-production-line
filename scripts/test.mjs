#!/usr/bin/env node
// Runs the test suites under tests/ with the synthetic environment in tests/fixtures/env.mjs.
//   npm test                         every suite except the browser ones
//   npm test -- production-line-gate one suite (or several) by name
//   npm test -- production-line-phone the browser suites, named one by one (they need Google Chrome; two need TSDPL_TEST_MP4 or TSDPL_PREVIEW_FIXTURE)
//   npm test -- --without=tsdpl-cli   every suite but the ones named (a comma between several)
// One suite named alone prints as it runs. A suite that fails among others prints its last lines at once, and its name again at the end.
// TSDPL_JOBS sets how many suites run at once (default 4).
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {TEST_ENV} from '../tests/fixtures/env.mjs';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),dir=path.join(repo,'tests');
// Arguments a suite runs with: the home page suite runs its fixtures alone, with no server.
const ARGS={'production-line-inbox':['--pure']};
// Suites that drive a real Google Chrome (at its macOS path) over its debugging port, some with media files of your own (TSDPL_TEST_MP4,
// TSDPL_PREVIEW_FIXTURE). They run only when named.
const MEDIA=new Set(['production-line-compare-ui','production-line-import-page','production-line-mobile','production-line-phone','production-line-scene-preview-browser','production-line-shared-relay-ui']);
const named=process.argv.slice(2).filter(a=>!a.startsWith('--')).map(a=>a.replace(/\.mjs$/,''));
const all=fs.readdirSync(dir).filter(f=>f.endsWith('.mjs')).map(f=>f.slice(0,-4)).sort();
const unknown=named.filter(n=>!all.includes(n));if(unknown.length){console.error('No such suite: '+unknown.join(', '));process.exit(2);}
const without=process.argv.slice(2).filter(a=>a.startsWith('--without=')).flatMap(a=>a.slice(10).split(',')).map(a=>a.replace(/\.mjs$/,'')).filter(Boolean);
const missing=without.filter(n=>!all.includes(n));if(missing.length){console.error('No such suite: '+missing.join(', '));process.exit(2);}
const chosen=(named.length?named:all.filter(n=>!MEDIA.has(n))).filter(n=>!without.includes(n));
const live=chosen.length===1,tail=r=>'\n--- '+r.name+' (exit '+r.code+')\n'+r.out.trim().split('\n').slice(-25).join('\n')+'\n';
const env={...process.env,...TEST_ENV};
const jobs=Math.max(1,Number(process.env.TSDPL_JOBS)||4);
const results=[];
async function run(name){
 const started=Date.now();
 return new Promise(resolve=>{
  const child=spawn(process.execPath,[path.join('tests',name+'.mjs'),...(ARGS[name]||[])],{cwd:repo,env,stdio:live?['ignore','inherit','inherit']:['ignore','pipe','pipe']});let out='';
  if(!live){child.stdout.on('data',d=>{out+=d;});child.stderr.on('data',d=>{out+=d;});}
  child.on('close',code=>{const r={name,code,seconds:((Date.now()-started)/1000).toFixed(1),out};results.push(r);console.log((code===0?'pass':'FAIL')+' · '+name+' · '+r.seconds+' s');if(code!==0&&!live)console.log(tail(r));resolve(r);});
 });
}
const queue=[...chosen];
await Promise.all(Array.from({length:Math.min(jobs,queue.length)},async()=>{while(queue.length)await run(queue.shift());}));
const failed=results.filter(r=>r.code!==0);
if(failed.length)console.log('\nFailed: '+failed.map(r=>r.name).join(', '));
console.log('\n'+(results.length-failed.length)+' of '+results.length+' suites passed'+(named.length?'':' (the browser suites run only when named'+(without.length?'; left out: '+without.join(', '):'')+')'));
process.exit(failed.length?1:0);
