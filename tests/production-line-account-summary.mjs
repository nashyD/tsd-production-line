// Focused saved-balance arithmetic and rendered disclosure checks. No provider or Site calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import {jsx} from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import {importTs,tsModuleUrl} from '../scripts/production-line/load-ts.mjs';
const A=await importTs('lib/production-line/accounts.ts'),S=await importTs('lib/production-line/account-summary.ts');
const now=Date.parse('2026-10-11T23:14:00Z'),at='2026-10-11T23:13:22Z',balances=['2.45','189','1.17','1.79','3.31'];
const readings=A.DEFAULT_ACCOUNTS.map((a,i)=>({account_id:a.id,credits:A.creditsFromText(balances[i]),observed_at:at,reported_by:'session:cove',source:'balance_read'}));
const rows=A.meterFor(A.DEFAULT_ACCOUNTS,readings,now),total=S.observedTotal(rows);
assert.deepEqual(total,{credits:'197.72',known:5,total:6,stale:0,typed:0});
assert.equal(S.observedTotal(A.meterFor(A.DEFAULT_ACCOUNTS,[],now)).credits,null);
assert.deepEqual(S.observedTotal(A.meterFor(A.DEFAULT_ACCOUNTS,readings.slice(0,2),now)),{credits:'191.45',known:2,total:6,stale:0,typed:0});
const zeros=A.meterFor(A.DEFAULT_ACCOUNTS,[{...readings[0],credits:{amount_minor:0,scale:0}}],now);assert.equal(S.observedTotal(zeros).credits,'0');
const stale=A.meterFor(A.DEFAULT_ACCOUNTS,readings,now+900000);assert.equal(S.observedTotal(stale).stale,5);assert.match(S.balanceStatus(stale[1]),/Stale/);
assert.match(S.affordability(rows[1],'190'),/below the quote/);assert.match(S.affordability(rows[1],'189'),/covers the quote/);assert.match(S.affordability(rows[0],'7.5'),/cannot cover its shortfall/);
assert.match(S.affordability(stale[1],'2.5'),/unknown/);assert.match(S.affordability(rows[1],'2.5',true),/unknown/);assert.match(S.affordability(undefined,'2.5'),/unknown/);
assert.match(S.affordability(rows[1],'0'),/Enter/);assert.match(S.affordability(rows[1],'Infinity'),/Enter/);
const typed=A.meterFor(A.DEFAULT_ACCOUNTS,[{...readings[1],source:'typed',reported_by:'owner'}],now);assert.match(S.balanceStatus(typed[1]),/Owner entry/);assert.match(S.affordability(typed[1],'2.5'),/unknown/);
assert.match(S.balanceStatus(rows[0],true),/refresh failed/);assert.match(S.balanceSentence(stale[0]),/Stale/);assert.match(S.checkedAt(rows[0]),/11 Oct 2026/);assert.match(S.checkedAt(rows[0]),/19:13:22/);
// Retain the repository's string-render convention; no new browser infrastructure.
function component(file){
 const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const linked=out.replace(/^import\s+['"][^'"]+\.css['"];?\s*$/mg,'').replace(/(\bfrom\s*)(['"])([^'"]+)\2/g,(_,k,q,s)=>k+JSON.stringify(s.startsWith('.')?tsModuleUrl(path.resolve(path.dirname(file),s)+'.ts'):import.meta.resolve(s)));
 return import('data:text/javascript;base64,'+Buffer.from(linked).toString('base64'));
}
const {default:Summary}=await component('app/production-line/account-summary.tsx'),{default:Meter}=await component('app/production-line/account-meter.tsx');
const render=(C,p)=>renderToStaticMarkup(jsx(C,p)),html=render(Summary,{rows}),meter=render(Meter,{rows,detailed:true});
assert.match(html,/197.72 HF/);assert.match(html,/separate accounts/);assert.match(html,/reservations: unavailable/);assert.match(html,/not subtracted again/);assert.match(html,/does not poll Higgsfield/);assert.match(html,/not reported by PL/);
for(const email of A.DEFAULT_ACCOUNTS.map(a=>a.login).filter(Boolean)){assert.ok(meter.includes(email));assert.ok(html.includes(email));}
assert.equal((meter.match(/datetime="2026-10-11T23:13:22Z"/gi)||[]).length,5);
assert.match(render(Summary,{rows:zeros}),/Known balance subtotal/);assert.match(render(Summary,{rows,unavailable:true}),/current balances are unknown/);
assert.match(render(Meter,{rows:stale,detailed:true}),/Stale/);assert.match(render(Meter,{rows,detailed:true,unavailable:true}),/PL refresh failed/);
console.log('PASS focused credits summary: exact total, missing/zero, stale/typed/failed reads, single-account affordability, five identities and timestamps; no reservation subtraction or provider calls.');
