// Release 19's own rules, kept as they stood at commit 9e6daa8, so a suite can ask what a tool or a relay window that was not updated makes of a gate or a
// packet written by this release. The four files under r19/ are copies of lib/production-line/{model,spend,gate,candidates}.ts at that commit, named .txt so
// that nothing compiles or lints them. They are never edited. evidence.ts and final-cut.ts have not changed since and are loaded from the tree.
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import {fileURLToPath} from 'node:url';
import {tsModuleUrl} from '../../../scripts/production-line/load-ts.mjs';
const here=path.dirname(fileURLToPath(import.meta.url)),live=name=>tsModuleUrl(path.join(here,'../../../lib/production-line',name+'.ts')),urls=new Map();
function old(name){
 if(urls.has(name))return urls.get(name);
 const code=ts.transpileModule(fs.readFileSync(path.join(here,'r19',name+'.ts.txt'),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const linked=code.replace(/(\bfrom\s*|\bimport\s*)(['"])\.\/([a-z-]+)\2/g,(_,keyword,quote,spec)=>keyword+JSON.stringify(['model','spend','gate','candidates'].includes(spec)?old(spec):live(spec)));
 const url='data:text/javascript;base64,'+Buffer.from(linked).toString('base64');urls.set(name,url);return url;
}
export const loadR19=async()=>({model:await import(old('model')),spend:await import(old('spend')),gate:await import(old('gate')),candidates:await import(old('candidates'))});
