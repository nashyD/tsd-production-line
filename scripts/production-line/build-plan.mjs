#!/usr/bin/env node
// Build an IMPORT-PLAN.json from a short manifest of intent. The producer names
// each file, its role and what is known about it; the shared builder reads the actual
// bytes and computes every size, hash, media type and duration itself, so no
// identity value is ever typed by hand. It reads files and writes one plan.
// It never contacts a server or a provider. To hand the result to the Production
// Line in one step, use handoff.mjs, which builds the same plan with the same rules.
import fs from 'node:fs';
import path from 'node:path';
import {buildPlan,offlineSteps,summarize} from './plan-builder.mjs';
const args=process.argv.slice(2),value=name=>{const i=args.indexOf('--'+name);return i>=0?args[i+1]:null;};
const manifestPath=value('manifest'),outPath=value('out');
if(!manifestPath||!outPath) {console.error('Usage: node scripts/production-line/build-plan.mjs --manifest <intent.json> --out <IMPORT-PLAN.json>\nSee scripts/production-line/plan-builder.mjs for the manifest fields.');process.exit(2);}
const intent=JSON.parse(fs.readFileSync(manifestPath,'utf8')),base=intent.root?path.resolve(intent.root):path.dirname(path.resolve(manifestPath));
let plan;try {plan=buildPlan(intent,base);} catch(error) {console.error(error.message);process.exit(1);}
const files=plan.files;
fs.writeFileSync(outPath,JSON.stringify(plan,null,1));
// Offline preview against an empty commercial: what would be new and what is blocked, with reasons.
const steps=await offlineSteps(plan);
console.table(summarize(steps));
for(const step of steps.filter(step=>step.status==='blocked')) console.log('BLOCKED '+step.type.padEnd(11)+' '+step.external_id+' · '+step.reason);
console.log('\nWrote '+outPath+' · '+files.filter(f=>!f.blocked_reason).length+' of '+files.length+' files importable · '+(files.filter(f=>!f.blocked_reason).reduce((n,f)=>n+f.size_bytes,0)/1048576).toFixed(1)+' MB');
