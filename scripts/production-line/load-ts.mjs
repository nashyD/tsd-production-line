// Loads a TypeScript module and its relative imports in plain Node, the same
// way the unit tests do, so local tools share the application's own rules.
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
const cache=new Map();
function resolve(from,spec) {
  const target=path.resolve(path.dirname(from),spec);
  for(const candidate of [target,target+'.ts',target+'.tsx',target+'.mts',path.join(target,'index.ts')]) if(fs.existsSync(candidate)&&fs.statSync(candidate).isFile()) return candidate;
  throw new Error('Cannot resolve '+spec+' from '+from);
}
export function tsModuleUrl(file) {
  file=path.resolve(file);if(cache.has(file)) return cache.get(file);
  const output=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  // Rewrite only real static module specifiers. The batch schemas use zod; bare imports need file URLs
  // inside a data URL, while strings and comments that happen to say "from" must remain untouched.
  const parsed=ts.createSourceFile(file,output,ts.ScriptTarget.ES2022,true,ts.ScriptKind.JS);
  let linked=output;
  for(const statement of [...parsed.statements].reverse()) {
    if(!(ts.isImportDeclaration(statement)||ts.isExportDeclaration(statement)))continue;
    const literal=statement.moduleSpecifier;if(!literal||!ts.isStringLiteral(literal))continue;
    const spec=literal.text,url=spec.startsWith('.')?tsModuleUrl(resolve(file,spec)):spec.startsWith('node:')?spec:import.meta.resolve(spec);
    linked=linked.slice(0,literal.getStart(parsed))+JSON.stringify(url)+linked.slice(literal.end);
  }
  const url='data:text/javascript;base64,'+Buffer.from(linked).toString('base64');cache.set(file,url);return url;
}
export const importTs=file=>import(tsModuleUrl(file));
