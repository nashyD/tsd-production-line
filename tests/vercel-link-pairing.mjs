// Producer Mac pairing: the real pairing and token libraries, the real pair and links routes and the real proxy, over in-memory SQLite, plus the real
// `link.mjs pair` against a loopback server that runs those same route handlers. Synthetic identities and commercials only. No hosted call, no credentials.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {webcrypto,createHash} from 'node:crypto';
import * as nodeCrypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {AsyncLocalStorage} from 'node:async_hooks';
import ts from 'typescript';
globalThis.AsyncLocalStorage=AsyncLocalStorage;
const next=await import('next/server.js');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let checks=0;
// Values made inside the vm context are compared as plain JSON, since their arrays and objects come from another realm.
const plain=v=>v===undefined?v:JSON.parse(JSON.stringify(v));
const equal=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};

// The D1-shaped adapter the app uses, over node:sqlite in memory.
const raw=new DatabaseSync(':memory:');
const sql={exec:async s=>{raw.exec(s);},prepare:s=>{const st=(args)=>({bind:(...a)=>st(a),first:async()=>raw.prepare(s).get(...args)??null,all:async()=>({results:raw.prepare(s).all(...args),success:true,meta:{changes:0}}),run:async()=>{const r=raw.prepare(s).run(...args);return {results:[],success:true,meta:{changes:Number(r.changes)}};}});return st([]);}};
function load(file,stubs={},globals={}){
 const exports={};
 const source=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 vm.runInNewContext(source,{exports,require:name=>{if(!(name in stubs))throw new Error('Unmocked dependency: '+name+' in '+file);return stubs[name];},Headers,Request,Response,URL,URLSearchParams,Uint8Array,TextEncoder,crypto:webcrypto,Date,JSON,Map,Set,Promise,Error,Number,String,Object,Array,Math,console,...globals});
 return exports;
}
const storage={sqlDatabase:()=>sql};
const tokens=load('lib/production-line/link-tokens.ts',{'node:crypto':nodeCrypto,'../storage/sql':storage});
const pairing=load('lib/production-line/link-pairing.ts',{'node:crypto':nodeCrypto,'../storage/sql':storage,'./link-tokens':tokens});
const PROJECTS=['synthetic-a','synthetic-b'],POLICY={'synthetic-a':{},'synthetic-b':{}};
const pushes=[],queued=[];
const pushStub={notifyOwnerPairing:async p=>{pushes.push(p);}};
const pairRoute=load('app/api/production-line/pair/route.ts',{'next/server':{after:fn=>queued.push(fn)},'../../../../lib/production-line/rollout':{PROJECT_POLICY:POLICY,listedIds:()=>Object.keys(POLICY),policyFor:id=>Object.prototype.hasOwnProperty.call(POLICY,id)?POLICY[id]:null},'../../../../server/production-line/registration-store':{loadRegistered:async()=>{}},'../../../../lib/production-line/link-pairing':pairing,'../../../../server/production-line/push-pairing':pushStub});
const requestOrigin=load('lib/request-origin.ts');
const linksRoute=load('app/api/production-line/links/route.ts',{'../../../../lib/production-line/rollout':{PROJECT_POLICY:POLICY,listedIds:()=>Object.keys(POLICY),policyFor:id=>Object.prototype.hasOwnProperty.call(POLICY,id)?POLICY[id]:null},'../../../../server/production-line/registration-store':{loadRegistered:async()=>{}},'../../../../lib/production-line/link-tokens':tokens,'../../../../lib/production-line/link-pairing':pairing,'../../../../lib/request-origin':requestOrigin});
const everything=()=>JSON.stringify(raw.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t=>raw.prepare('SELECT * FROM "'+t.name+'"').all()));
const count=t=>Number(raw.prepare('SELECT COUNT(*) AS n FROM '+t).get().n);

// 1. Asking: plain names and only this line's commercials.
for(const [label,projects,why] of [['',PROJECTS,'empty name'],['x'.repeat(61),PROJECTS,'long name'],['bad<name>',PROJECTS,'markup in name'],['Mac',[],'no commercial'],['Mac',['elsewhere'],'foreign commercial']]){
 await assert.rejects(pairing.requestPairing(label,projects,PROJECTS),e=>e.status===400,why);checks++;
}
const t0=Date.parse('2026-10-19T20:00:00Z');
const first=await pairing.requestPairing('Studio Mac',['synthetic-a','synthetic-a'],PROJECTS,t0);
ok(/^tsdplpair_[A-Za-z0-9_-]{43}$/.test(first.device),'device code shape');
ok(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/.test(first.pairing.code),'user code uses unambiguous letters');
equal(first.pairing.projects,['synthetic-a'],'commercials deduplicated');
ok(!everything().includes(first.device),'the device code itself is never stored');
equal(raw.prepare('SELECT device_hash FROM production_line_link_pairings').get().device_hash,createHash('sha256').update(first.device).digest('hex'),'only its SHA-256 is kept');
equal((await pairing.pendingPairings(t0+1000)).map(p=>p.id),[first.pairing.id],'waiting request is listed for the owner');

// 2. Collecting before, during and after the owner's tap.
equal(await pairing.collectPairing('tsdplpair_'+'A'.repeat(43),t0),{status:'unknown'},'unknown device');
equal(await pairing.collectPairing('tsdpl_'+'A'.repeat(43),t0),{status:'unknown'},'a producer token is not a device code');
equal(await pairing.collectPairing(first.device,t0+2000),{status:'pending'},'pending until approved');
equal(await pairing.decidePairing(first.pairing.id,true,'owner-subject',t0+3000),true,'approve');
equal(await pairing.decidePairing(first.pairing.id,false,'owner-subject',t0+3500),false,'a request is decided once');
const got=await pairing.collectPairing(first.device,t0+4000);
equal(got.status,'approved','collected after approval');
ok(/^tsdpl_[A-Za-z0-9_-]{43}$/.test(got.secret),'a real producer token');
equal([got.token.label,got.token.projects,got.token.created_by],['Studio Mac',['synthetic-a'],'owner-subject'],'token carries the request and the approver');
ok(!everything().includes(got.secret),'the token itself is never stored');
equal((await tokens.linkTokenFor('Bearer '+got.secret,t0+5000))?.id,got.token.id,'the collected token works');
equal(await pairing.collectPairing(first.device,t0+6000),{status:'delivered'},'collected once only');
equal(count('production_line_link_tokens'),1,'one approval, one token');
equal((await pairing.pendingPairings(t0+7000)).length,0,'nothing left waiting');

// 3. Two polls racing after one approval give one token.
const race=await pairing.requestPairing('Race Mac',['synthetic-b'],PROJECTS,t0);
await pairing.decidePairing(race.pairing.id,true,'owner-subject',t0+1000);
const both=await Promise.all([pairing.collectPairing(race.device,t0+2000),pairing.collectPairing(race.device,t0+2000)]);
equal(both.filter(r=>r.status==='approved').length,1,'exactly one poll collects');
equal(count('production_line_link_tokens'),2,'and exactly one token is made');

// 4. Denied, run out, approved too late.
const denied=await pairing.requestPairing('Deny Mac',['synthetic-a'],PROJECTS,t0);
equal(await pairing.decidePairing(denied.pairing.id,false,'owner-subject',t0+1000),true,'deny');
equal(await pairing.collectPairing(denied.device,t0+2000),{status:'denied'},'denied stays denied');
const late=await pairing.requestPairing('Late Mac',['synthetic-a'],PROJECTS,t0);
equal(await pairing.collectPairing(late.device,t0+11*60000),{status:'expired'},'a request waits 10 minutes');
equal(await pairing.decidePairing(late.pairing.id,true,'owner-subject',t0+11*60000),false,'an expired request cannot be approved');
const slow=await pairing.requestPairing('Slow Mac',['synthetic-a'],PROJECTS,t0);
await pairing.decidePairing(slow.pairing.id,true,'owner-subject',t0+60000);
equal(await pairing.collectPairing(slow.device,t0+60000+11*60000),{status:'expired'},'an approval waits 10 minutes for its Mac');
equal(count('production_line_link_tokens'),2,'no token for denied, expired or uncollected requests');

// 5. At most 20 requests wait at once.
const t1=t0+3600000;
for(let i=0;i<20;i++)await pairing.requestPairing('Flood '+i,['synthetic-a'],PROJECTS,t1);
await assert.rejects(pairing.requestPairing('Flood 21',['synthetic-a'],PROJECTS,t1),e=>e.status===429,'pending limit');checks++;
equal((await pairing.requestPairing('After',['synthetic-a'],PROJECTS,t1+11*60000)).pairing.label,'After','room again once the flood runs out');

// 6. The pair route: JSON in, device code in a header, never in the address.
const post=body=>pairRoute.POST(new Request('https://pl.example.test/api/production-line/pair',{method:'POST',headers:{'Content-Type':'application/json'},body}));
equal((await post('not json')).status,400,'bad JSON');
equal((await post(JSON.stringify({label:'Route Mac',projects:['elsewhere']}))).status,400,'foreign commercial refused by the route');
const made=await post(JSON.stringify({label:'Route Mac',projects:['synthetic-b']}));equal(made.status,201,'request taken');
const ask=await made.json();ok(typeof ask.device==='string'&&ask.interval===3&&ask.code,'route answers device, code and interval');
equal(queued.length,1,'The owner is alerted after the answer');await queued.shift()();equal(pushes.at(-1)?.label,'Route Mac','alert names the Mac');
const poll=device=>pairRoute.GET(new Request('https://pl.example.test/api/production-line/pair',{headers:device?{'X-TSDPL-Pair':device}:{}}));
equal((await poll('')).status,404,'no device code');
equal((await poll(ask.device)).status,202,'waiting');
const pending=(await pairing.pendingPairings()).find(p=>p.label==='Route Mac');

// 7. The links route: only the owner decides, from his own page.
const owner={'x-tsdpl-caller':'owner','x-tsdpl-user-id':'owner-subject'};
const links=(headers,body)=>linksRoute.POST(new Request('https://pl.example.test/api/production-line/links',{method:'POST',headers:{'Content-Type':'application/json',host:'pl.example.test',...headers},body:JSON.stringify(body)}));
const listed=await (await linksRoute.GET(new Request('https://pl.example.test/api/production-line/links',{headers:owner}))).json();
ok(listed.pairings.some(p=>p.id===pending.id)&&!JSON.stringify(listed).includes('device'),'owner sees the request, never a device code');
equal((await linksRoute.GET(new Request('https://pl.example.test/api/production-line/links'))).status,403,'anonymous cannot list');
equal((await links({},{action:'approve_pairing',id:pending.id})).status,403,'anonymous cannot approve');
equal((await links({'x-tsdpl-caller':'link','x-tsdpl-user-id':'tsdpl-link:x'},{action:'approve_pairing',id:pending.id})).status,403,'a producer token cannot approve');
equal((await links({...owner,origin:'https://elsewhere.test'},{action:'approve_pairing',id:pending.id})).status,403,'only from his own page');
const approved=await links({...owner,origin:'https://pl.example.test'},{action:'approve_pairing',id:pending.id});
equal(approved.status,200,'owner approves with one tap');
equal((await links({...owner,origin:'https://pl.example.test'},{action:'deny_pairing',id:pending.id})).status,409,'already answered');
const delivered=await poll(ask.device);equal(delivered.status,200,'collected through the route');
const handed=await delivered.json();ok(/^tsdpl_[A-Za-z0-9_-]{43}$/.test(handed.token)&&handed.projects.join()==='synthetic-b','route hands over the token once');
equal((await poll(ask.device)).status,410,'second collect refused');

// 8. The proxy lets a Mac ask and collect without a sign-in, and keeps producer tokens off the pairing route.
const proxy=load('proxy.ts',{'./lib/production-line/people':load('lib/production-line/people.ts'),'./lib/production-line/database-words':load('lib/production-line/database-words.ts'),'next/server':next,'@clerk/nextjs/server':{clerkMiddleware:handler=>req=>handler(async()=>({userId:null}),req),clerkClient:async()=>({users:{getUser:async()=>({})}})},'./lib/production-line/link-tokens':{linkTokenFor:async t=>t==='Bearer tsdpl_fixture_valid'?{id:'fixture',label:'Synthetic',projects:['synthetic-a']}:null}},{process:{env:{CLERK_SECRET_KEY:'synthetic',NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:'synthetic'}}});
const through=async(url,headers={})=>proxy.default(new next.NextRequest(new URL(url,'https://pl.example.test'),{headers:{host:'pl.example.test',...headers}}),{});
equal((await through('/api/production-line/pair',{'x-tsdpl-pair':'tsdplpair_'+'A'.repeat(43)})).headers.get('x-middleware-next'),'1','anonymous Mac reaches the pairing route');
equal((await through('/api/production-line/pair',{authorization:'Bearer tsdpl_fixture_valid'})).status,403,'a producer token is kept off the pairing route');

// 9. The real `link.mjs pair` against a loopback server running these same handlers.
const server=http.createServer(async(req,res)=>{let body='';for await(const c of req)body+=c;
 const r=new Request('http://127.0.0.1'+req.url,{method:req.method,headers:req.headers,...(req.method==='POST'?{body}:{})});
 const out=req.method==='POST'?await pairRoute.POST(r):await pairRoute.GET(r);res.writeHead(out.status,{'Content-Type':'application/json'});res.end(await out.text());});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const site='http://127.0.0.1:'+server.address().port;
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-pair-'));
// The tool loads its TypeScript modules before it asks, which takes a while on a busy machine. The owner's side waits for the request for as long as the
// tool is still running, up to two minutes, and says what the tool printed if it ended without asking.
let ended=null;
function pair(projects,extra=[]){ended=null;return new Promise(resolve=>{const child=spawn(process.execPath,[path.join(root,'scripts/production-line/link.mjs'),'pair',...projects.flatMap(p=>['--project',p]),'--site',site,'--label','Loopback Mac',...extra],{env:{PATH:process.env.PATH,HOME:scratch,USERPROFILE:scratch,...(process.platform==="win32"?{SystemRoot:process.env.SystemRoot,windir:process.env.windir}:{})}});let out='';child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>out+=d);child.on('exit',code=>{ended={code,out};resolve({code,out});});});}
async function decideWhenAsked(label,approve){for(let i=0;i<1200;i++){const p=(await pairing.pendingPairings()).find(q=>q.label===label);if(p){await pairing.decidePairing(p.id,approve,'owner-subject');return;}if(ended)throw new Error('pair ended (exit '+ended.code+') before its request arrived: '+ended.out.slice(-300));await new Promise(r=>setTimeout(r,100));}throw new Error('no request arrived in two minutes');}
const [run]=await Promise.all([pair(['synthetic-a','synthetic-b']),decideWhenAsked('Loopback Mac',true)]);
equal(run.code,0,'pair exits 0 after approval: '+run.out.slice(-200));
const files=['synthetic-a','synthetic-b'].map(p=>path.join(scratch,'.tsdpl','link',p+'.token'));
// On Windows the file holds the token encrypted for this Windows user (scripts/production-line/secret-file.mjs); elsewhere it is the token, owner-only.
for(const f of files){if(process.platform==='win32'){const text=fs.readFileSync(f,'utf8');ok(text.startsWith('dpapi:')&&!/tsdpl_/.test(text),'token saved encrypted for '+path.basename(f));continue;}ok(/^tsdpl_[A-Za-z0-9_-]{43}\n$/.test(fs.readFileSync(f,'utf8')),'token saved for '+path.basename(f));equal(fs.statSync(f).mode&0o777,0o600,'owner-only '+path.basename(f));}
ok(!run.out.includes(fs.readFileSync(files[0],'utf8').trim()),'the token is never printed');
ok(/code [A-Z2-9]{4}-[A-Z2-9]{4}/.test(run.out)&&run.out.includes('/production-line/links'),'pair says where the owner approves and the code');
const [no]=await Promise.all([pair(['synthetic-a'],['--token-file',path.join(scratch,'denied.token')]),decideWhenAsked('Loopback Mac',false)]);
equal(no.code,1,'denied pair exits 1');ok(/denied/.test(no.out)&&!fs.existsSync(path.join(scratch,'denied.token')),'nothing saved when denied');
equal((await pair([],[])).code,2,'pair needs a commercial');
server.close();fs.rmSync(scratch,{recursive:true,force:true});
console.log('PASS: '+checks+' pairing checks; a Mac asks, the owner approves once on his own page, the Mac collects its token once and keeps it owner-only; device codes and tokens are stored only as hashes and never printed; producer tokens, anonymous callers and other pages cannot approve; requests expire and are capped; real link.mjs pair, routes and proxy, in-memory SQL, loopback only.');
