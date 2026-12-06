// Reload on release (release P). A page left open
// across release O kept its old code and held his Approve. Every answer of the production-line route names the build that made it; a page whose own build
// differs takes no decision and reloads itself once nothing would be lost. Pure and local: the rule, the home page's loader on a synthetic build, and the
// page and route sources. No server and no browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {tsModuleUrl} from '../scripts/production-line/load-ts.mjs';
process.env.TSDPL_BUILD='SYNTHETIC-build-A';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),read=name=>fs.readFileSync(path.join(root,name),'utf8'),done=[];
// A .tsx file is compiled here, as the home page suite does; its .ts imports go through the repository's own loader.
const compiledTsx=new Map();
function tsxUrl(file){
 file=path.resolve(file);if(compiledTsx.has(file))return compiledTsx.get(file);
 const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const linked=out.replace(/^import\s+['"][^'"]+\.css['"];?\s*$/mg,'').replace(/^((?:import|export)\s+(?:[^;'"]*?\sfrom\s+)?)(['"])([^'"]+)\2/mg,(_,keyword,quote,spec)=>{
  if(!spec.startsWith('.'))return keyword+JSON.stringify(import.meta.resolve(spec));
  const target=[spec+'.tsx',spec+'.ts',spec].map(s=>path.resolve(path.dirname(file),s)).find(f=>fs.existsSync(f)&&fs.statSync(f).isFile());assert.ok(target,'Cannot resolve '+spec+' from '+file);
  return keyword+JSON.stringify(target.endsWith('.tsx')?tsxUrl(target):tsModuleUrl(target));});
 const url='data:text/javascript;base64,'+Buffer.from(linked).toString('base64');compiledTsx.set(file,url);return url;
}
const W=await import(tsModuleUrl(path.join(root,'app/production-line/release-watch.ts')));

// 1. Take 3. A page knows its own build; an answer from another build means a release went live since it loaded. A copy with no build never reloads.
{assert.equal(W.OWN_BUILD,'SYNTHETIC-build-A');assert.equal(W.BUILD_HEADER,'X-TSDPL-Build');
 assert.equal(W.newerBuild('SYNTHETIC-build-B'),true);assert.equal(W.newerBuild('SYNTHETIC-build-A'),false);assert.equal(W.newerBuild(null),false);assert.equal(W.newerBuild(''),false);
 assert.equal(W.newerBuild('SYNTHETIC-build-B',''),false,'no build of its own, no reload');
 const still={saving:false,waiting:false,writing:false,playing:false};assert.equal(W.mayReload(still),true);
 for(const key of Object.keys(still))assert.equal(W.mayReload({...still,[key]:true}),false,key+' keeps the page as it is');
 const box=value=>({value}),doc=values=>({querySelectorAll:()=>values.map(box)});
 assert.equal(W.typedOnPage(doc([])),false);assert.equal(W.typedOnPage(doc(['','   '])),false);assert.equal(W.typedOnPage(doc(['','S2 reads warm'])),true);assert.equal(W.typedOnPage(null),false);
 assert.equal(W.answeredBuild({headers:new Headers({'X-TSDPL-Build':'SYNTHETIC-build-B'})}),'SYNTHETIC-build-B');assert.equal(W.answeredBuild({status:200}),null,'an answer without headers names none');assert.equal(W.answeredBuild(null),null);
 assert.match(W.UPDATED_WORDS,/reloads itself as soon as nothing you are doing would be lost/);
 done.push('a page knows a newer build from the answer, and reloads only with nothing saving, waiting, written or playing');}

// 2. The home page's loader says a newer build answered, and only then.
{const I=await import(tsxUrl(path.join(root,'app/production-line/inbox/inbox-client.tsx')));
 const get=build=>async()=>({status:401,json:null,build});
 assert.deepEqual(await I.loadOverview(get('SYNTHETIC-build-B')),{ok:false,problem:'signed_out',updated:true});
 assert.deepEqual(await I.loadOverview(get('SYNTHETIC-build-A')),{ok:false,problem:'signed_out'});
 assert.deepEqual(await I.loadOverview(get(undefined)),{ok:false,problem:'signed_out'});
 done.push('the home page loader reports a newer build');}

// 3. The sources: the route stamps every answer, the build is written into the code from the deployment, and both pages hold their taps and reload.
{const route=read('app/api/production-line/route.ts'),config=read('next.config.ts'),page=read('app/production-line/production-line.tsx'),home=read('app/production-line/inbox/inbox-client.tsx');
 assert.match(route,/const json=\(value:unknown,status=200\)=>Response\.json\(value,\{status,headers:\{'Cache-Control':'private, no-store',\[BUILD_HEADER\]:OWN_BUILD\|\|'none'\}\}\);/);
 assert.match(config,/env: \{ TSDPL_BUILD: process\.env\.VERCEL_GIT_COMMIT_SHA \|\| process\.env\.VERCEL_DEPLOYMENT_ID/);
 assert.match(page,/const mutationsBlocked=busy\|\|!!pending\|\|!recoveryReady\|\|viewOnly\|\|updated;/,'no tap is taken on older code');
 assert.equal((page.match(/if\(newerBuild\(answeredBuild\(r\)\)\)setUpdated\(true\);/g)||[]).length,2,'the read and the save both look');
 assert.match(page,/if\(mayReload\(\{\.\.\.s,writing:s\.writing\|\|typedOnPage\(\),playing:!!media&&!media\.paused&&!media\.ended\}\)\)window\.location\.reload\(\);/);
 assert.match(page,/\{updated&&<div className="lg-banner is-info" role="status">/);
 assert.match(home,/if\(out\.updated\)setUpdated\(true\);/);assert.match(home,/saving:answerBusy\.current\|\|moveBusy\.current\|\|keepBusy\.current/);
 assert.match(home,/\{updated&&<div className="lg-banner is-info" role="status">/);
 done.push('the route names its build on every answer, the deployment writes it in, and both pages hold their taps, say so and reload');}

console.log('PASS: reload on release. '+done.join('; '));
