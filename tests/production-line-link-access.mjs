// What a producer token may ask: exactly the relay's own requests, read from relay-core's list of shapes, for the commercials the token
// names; never an owner action, another commercial, another route, or a source import. Pure and local.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const {linkMay}=await importTs('lib/production-line/link-access.ts'),{ALLOWED}=await importTs('app/production-line/relay/relay-core.ts');
const P='c7dfe77f-7cd4-4ff1-90c5-07e8dc1e97fd',mine=[P],ask=(method,query,action=null,pathname='/api/production-line')=>linkMay({method,url:new URL('https://pl.test'+pathname+'?'+new URLSearchParams(query)),action},mine);

// 1. Every shape the relay sends passes, for its own commercial.
for(const [kind,shape] of Object.entries(ALLOWED)){
 const query=Object.fromEntries(shape.query.map(k=>[k,k==='project_id'?P:'1']));
 assert.equal(ask(shape.method,query,shape.action),null,kind);
}
assert.equal(ask('GET',{project_id:P,probe:'1'}),null,'a probe with no guard word, as an older relay sends it');
assert.equal(ask('PUT',{project_id:P,asset_id:'a1',finalize:'1'}),null,'the check of bytes sent straight to Blob');
assert.equal(ask('GET',{project_id:P,asset_id:'a1'},null,'/api/production-line/upload'),null);assert.equal(ask('POST',{project_id:P,asset_id:'a1'},null,'/api/production-line/upload'),null);
// 2. Nothing that is the owner's own, whatever shape it comes in.
// A hold, a cap, a rule and the other acts of his page ride only inside relay_act, on his quoted words; none is a request of its own.
for(const action of ['review','note','resolve_note','withdraw_approval','set_hold','lift_hold','set_allocation','set_rules','configure','skip_step','undo_plan','undo_reopen','undo_act','tap_plan','move_to_frames','place_existing','decide_card','answer_ask','commit_import','set_lead','set_rollout','private_release','cancel_request','pair'])
 assert.match(ask('POST',{project_id:P},action),/Not a request a producer Mac makes/,action);
// 3. No other commercial, no other route, no source import, no page read of the whole record.
assert.match(ask('GET',{project_id:'pilot',gate:'1'}),/not for this commercial/);
for(const pathname of ['/api/production-line/export','/api/production-line/push','/api/production-line/links','/production-line','/api/state'])assert.match(ask('GET',{project_id:P,part:'index'},null,pathname),/Not a request/,pathname);
// A 3D scene or guide record and its bytes pass this shape check since 2026-10-20 (guides-only hand-offs); the route holds every such record to the
// guides-only rule and the bytes to a source the same token recorded (tests/vercel-link-handoff.mjs).
assert.equal(ask('POST',{project_id:P},'record_source'),null);
// Since release G2 a claim, a note and provider figures pass this shape check too, for a staged hand-off his word opened; the route holds each to that plan.
for(const action of ['record_source_claim','source_note','record_provider_observation'])assert.equal(ask('POST',{project_id:P},action),null,action);assert.equal(ask('PUT',{project_id:P,source_id:'s1'}),null);assert.match(ask('PUT',{project_id:P,source_id:'s1',validation:'1'}),/Not a request/);assert.match(ask('GET',{project_id:P}),/Not a request/,'the whole record');assert.match(ask('GET',{project_id:P,export:'1'}),/Not a request/);
assert.match(ask('GET',{project_id:P,overview:'1'}),/Not a request/);assert.match(ask('DELETE',{project_id:P}),/Not a request/);
// 4. The proxy sets identity only after a check, strips what a client sends, and sends a token nowhere else.
{const proxy=fs.readFileSync(new URL('../proxy.ts',import.meta.url),'utf8');
 assert.match(proxy,/name\.startsWith\('x-tsdpl-user-'\)\|\|name==='x-tsdpl-caller'\|\|name==='x-tsdpl-link-projects'\)headers\.delete\(name\)/);
 assert.match(proxy,/\['\/api\/production-line','\/api\/production-line\/upload','\/api\/production-line\/staged'\]\.includes\(req\.nextUrl\.pathname\)/);
// A staged hand-off (2026-10-20): the link stages one, sends its copies and asks whether it is saved; it never reads the list or a hand-off back.
{const S='/api/production-line/staged';assert.equal(ask('POST',{project_id:P},'stage_handoff',S),null);assert.equal(ask('PUT',{project_id:P,name:'n',sha256:'s'},null,S),null);assert.equal(ask('PUT',{project_id:P,name:'n',sha256:'s',finalize:'1'},null,S),null);assert.equal(ask('GET',{project_id:P,name:'n',saved:'1'},null,S),null);
 for(const [method,query] of [['GET',{project_id:P}],['GET',{project_id:P,name:'n',file:'IMPORT-PLAN.json'}],['GET',{project_id:P,name:'n',sha256:'s',offset:'0',length:'1'}],['DELETE',{project_id:P,name:'n'}]])assert.match(ask(method,query,null,S),/Not a request/,method+' '+JSON.stringify(query));
 assert.match(ask('POST',{project_id:'pilot'},'stage_handoff',S),/not for this commercial/);}
 assert.match(proxy,/process\.env\.TSDPL_LOCAL_AUTH==='1'&&!process\.env\.VERCEL&&LOOPBACK\.has/);}
console.log('PASS: a producer token reaches exactly the relay\'s own requests for its own commercials, and nothing that is the owner\'s, no other commercial, route or source import');
