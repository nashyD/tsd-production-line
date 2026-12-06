#!/usr/bin/env node
// Gather a plan's files into one folder so the import page's folder picker can
// take them in a single choice. Files are copied (cloned where the disk allows),
// never moved, and each copy is re-hashed against the plan. The originals and
// the plan are left exactly as they are.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {importTs} from './load-ts.mjs';
const {buildSteps}=await importTs(path.join(path.dirname(fileURLToPath(import.meta.url)),'../../lib/production-line/import-plan.ts'));
const args=process.argv.slice(2),value=name=>{const i=args.indexOf('--'+name);return i>=0?args[i+1]:null;};
const planPath=value('plan'),out=value('out');
if(!planPath||!out) {console.error('Usage: node scripts/production-line/stage-bundle.mjs --plan <IMPORT-PLAN.json> --out <empty or new folder>');process.exit(2);}
const plan=JSON.parse(fs.readFileSync(planPath,'utf8')),target=path.resolve(out);
if(fs.existsSync(target)&&fs.readdirSync(target).length) {console.error('Refusing to write into a folder that is not empty: '+target);process.exit(2);}
fs.mkdirSync(target,{recursive:true});
// Only what the importer itself would record into an empty commercial is staged.
const verdict=new Map((await buildSteps(plan,{line:{project_id:plan.project_id,revision:0},source_assets:[]})).filter(step=>step.type==='source').map(step=>[step.external_id,step]));
let copied=0,bytes=0;const skipped=[],seen=new Set();
for(const file of plan.files) {
  const problem=verdict.get(file.external_id)?.status==='new'?null:verdict.get(file.external_id)?.reason||'blocked';
  if(problem||!file.path||!fs.existsSync(file.path)) {skipped.push(file.external_id+' · '+(problem||'bytes not on disk'));continue;}
  if(seen.has(file.sha256)) continue;
  // The page matches by content, so the name only has to be unique and readable.
  const destination=path.join(target,file.sha256.slice(0,8)+'-'+file.name);
  fs.copyFileSync(file.path,destination,fs.constants.COPYFILE_FICLONE);
  const hash=createHash('sha256').update(fs.readFileSync(destination)).digest('hex');
  if(hash!==file.sha256) {fs.rmSync(destination);skipped.push(file.external_id+' · bytes on disk no longer match the plan; rebuild the plan');continue;}
  seen.add(file.sha256);copied++;bytes+=file.size_bytes;
}
fs.copyFileSync(planPath,path.join(target,'IMPORT-PLAN.json'));
console.log('Staged '+copied+' files ('+(bytes/1048576).toFixed(1)+' MB) and the plan in '+target);
if(skipped.length) console.log('Left out:\n- '+skipped.join('\n- '));
