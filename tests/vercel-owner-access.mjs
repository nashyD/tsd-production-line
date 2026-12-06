// Actual proxy/route code with synthetic Clerk/link identities and in-memory SQL.
// No server, network, credentials, hosted storage or production records.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {webcrypto} from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
import ts from 'typescript';
// Next normally installs this during server boot; this suite runs without one.
globalThis.AsyncLocalStorage=AsyncLocalStorage;
const next=await import('next/server.js');
const {unstable_doesMiddlewareMatch}=await import('next/experimental/testing/server.js');

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let checks=0;
function equal(actual,expected,message){assert.deepEqual(actual,expected,message);checks++;}
function ok(value,message){assert.ok(value,message);checks++;}
function load(file,stubs={},globals={}){
 const exports={};
 const source=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 vm.runInNewContext(source,{exports,require:name=>{if(!(name in stubs))throw new Error('Unmocked dependency: '+name+' in '+file);return stubs[name];},Headers,Request,Response,URL,URLSearchParams,Uint8Array,TextEncoder,crypto:webcrypto,Date,JSON,Map,Set,console:{error(){}},...globals},{filename:file});
 return exports;
}
// The owner check every owner-only route makes: a user id and a caller of owner or local, both set by the proxy alone.
const ownerAccess={ownerAccess(req){const id=req.headers.get('x-tsdpl-user-id'),caller=req.headers.get('x-tsdpl-caller');if(id&&(caller==='owner'||caller==='local'))return null;return {status:id?403:401};}};
const peopleLib=load('lib/production-line/people.ts');
const requestOrigin=load('lib/request-origin.ts');
const email='owner@example.test',primary={id:'primary',emailAddress:email,verification:{status:'verified'}};
const clerkEnv={CLERK_SECRET_KEY:'synthetic',NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:'synthetic',TSDPL_OWNER_EMAIL:email,TSDPL_OWNER_SUBJECT:'synthetic-owner'};
function proxy({env={},userId=null,user={primaryEmailAddressId:'primary',emailAddresses:[primary]}}={}){
 return load('proxy.ts',{
  'next/server':next,
  '@clerk/nextjs/server':{clerkMiddleware:handler=>req=>handler(async()=>({userId}),req),clerkClient:async()=>({users:{getUser:async()=>user}})},
  './lib/production-line/people':peopleLib,'./lib/production-line/database-words':load('lib/production-line/database-words.ts'),
  './lib/production-line/link-tokens':{linkTokenFor:async token=>token==='Bearer tsdpl_fixture_valid'?{id:'fixture',label:'Synthetic producer',projects:['synthetic-project']}:null}
 },{process:{env}});
}
const anonymous=proxy(),owner=proxy({env:clerkEnv,userId:'owner'}),local=proxy({env:{TSDPL_LOCAL_AUTH:'1'}});
const spoof={'x-tsdpl-user-id':'forged','x-tsdpl-user-email':email,'x-tsdpl-user-extra':'forged','x-tsdpl-caller':'owner','x-tsdpl-link-projects':'*'};
const matches=url=>unstable_doesMiddlewareMatch({config:anonymous.config,nextConfig:{},url});
for(const url of ['/api/state','/api/state/ignored.png','/api/brief-review/ignored.png','/api/assets/asset/content/fake.svg','/api/health/ignored.png','/api/trails/ignored.css','/api/production-line/upload','/mcp','/trails','/trails/index.html','/?project=synthetic-project'])ok(matches(url),'proxy covers '+url);
for(const url of ['/_next/static/chunk.js','/_next/image','/favicon.ico','/assets/logo.svg'])equal(matches(url),false,'static asset stays public: '+url);

async function through(p,url,init={}){
 const target=new URL(url,'http://localhost'),incoming=new Headers(init.headers);
 // Real HTTP requests include Host, even when every client identity is removed.
 if(!incoming.has('host'))incoming.set('host',target.host);
 const request=new next.NextRequest(target,{...init,headers:incoming});
 const response=await p.default(request,{});
 if(response.headers.get('x-middleware-next')!=='1')return {response};
 // Reconstruct the request exactly from Next's proxy request-header override.
 const overrides=response.headers.get('x-middleware-override-headers');
 const headers=overrides?new Headers():new Headers(request.headers);
 for(const name of (overrides||'').split(',').map(s=>s.trim()).filter(Boolean)){
  const value=response.headers.get('x-middleware-request-'+name);if(value!==null)headers.set(name,value);
 }
 return {request:new Request(request.url,{...init,headers}),response};
}
const clean=(await through(anonymous,'/api/state',{headers:spoof})).request;
for(const name of Object.keys(spoof))equal(clean.headers.get(name),null,'client identity removed: '+name);
const unchanged=(await through({default:()=>next.NextResponse.next()},'/api/state',{headers:spoof})).request;
equal(unchanged.headers.get('x-tsdpl-user-id'),'forged','harness preserves incoming headers when proxy does not override them');
const emptyOverride=(await through({default:()=>next.NextResponse.next({request:{headers:new Headers()}})},'/api/state',{headers:spoof})).request;
equal(emptyOverride.headers.get('x-tsdpl-user-id'),'forged','empty override matches Next server behavior');
equal(ownerAccess.ownerAccess(clean).status,401,'clean anonymous identity denied');
const ownerRequest=(await through(owner,'/api/state')).request;
equal(ownerRequest.headers.get('x-tsdpl-user-id'),'synthetic-owner','verified primary email maps to the stable owner subject');
equal(ownerAccess.ownerAccess(ownerRequest),null,'owner allowed');
const localRequest=(await through(local,'/api/state',{headers:{Cookie:'tsdpl_local_auth=1'}})).request;
equal(ownerAccess.ownerAccess(localRequest),null,'explicit loopback local session allowed');
for(const headers of [{'x-tsdpl-caller':'owner'},{'x-tsdpl-caller':'local'},{'x-tsdpl-user-id':'unclassified'}])ok(ownerAccess.ownerAccess(new Request('http://localhost/api/state',{headers})),'partial identity fails closed');
for(const [name,p,url] of [
 ['non-owner',proxy({env:clerkEnv,userId:'other',user:{primaryEmailAddressId:'other',emailAddresses:[{...primary,id:'other',emailAddress:'other@example.test'}]}}),'/api/state'],
 ['unverified primary',proxy({env:clerkEnv,userId:'unverified',user:{primaryEmailAddressId:'primary',emailAddresses:[{...primary,verification:{status:'unverified'}}]}}),'/api/state'],
 ['secondary email',proxy({env:clerkEnv,userId:'secondary',user:{primaryEmailAddressId:'other',emailAddresses:[primary,{...primary,id:'other',emailAddress:'other@example.test'}]}}),'/api/state'],
 ['pinned different user',proxy({env:{...clerkEnv,TSDPL_OWNER_CLERK_ID:'pinned'},userId:'owner'}),'/api/state'],
 ['Vercel local cookie',proxy({env:{TSDPL_LOCAL_AUTH:'1',VERCEL:'1'}}),'/api/state'],
 ['disabled local cookie',anonymous,'/api/state'],
 ['foreign local cookie',local,'https://example.test/api/state']
]){
 const result=await through(p,url,{headers:{...spoof,Cookie:'tsdpl_local_auth=1'}});
 equal(ownerAccess.ownerAccess(result.request).status,401,name+' cannot gain owner access');
}
const pinned=proxy({env:{...clerkEnv,TSDPL_OWNER_CLERK_ID:'pinned'},userId:'pinned',user:{emailAddresses:[]}});
equal(ownerAccess.ownerAccess((await through(pinned,'/api/state')).request),null,'explicit owner id works without email fallback');
const outsider=proxy({env:clerkEnv,userId:'other',user:{primaryEmailAddressId:null,emailAddresses:[]}});
equal(new URL((await through(outsider,'/?project=synthetic-project')).response.headers.get('x-middleware-rewrite')).pathname,'/no-access','signed-in non-owner page explains denial');
let reviewerHeaders=null;
// PEOPLE. A person listed in TSDPL_REVIEWERS, by the verified primary email of his Clerk account, gets caller "person" under his own
// id and reaches only the pages and API paths a lead may use; each route then decides for the commercial named (tests/production-line-leads.mjs). Every other
// page shows /no-access and every other request answers 403 at the proxy, before any route. Forged identity headers are removed first, as for anyone. An
// unverified or unlisted email gets nothing.
{
 const parsed=peopleLib.readPeople(' Reviewer@Example.test=Synthetic Reviewer, not-an-email=Nobody,second@example.test ,=x');
 equal([...parsed.values()].map(r=>[r.id,r.email,r.name]),[['tsdpl-person:reviewer@example.test','reviewer@example.test','Synthetic Reviewer'],['tsdpl-person:second@example.test','second@example.test','second@example.test']],'the list reads email=Name entries, lower-cases the email and leaves out what does not read');
 equal(peopleLib.readPeople(undefined).size,0,'no list, no person');
 const rp={id:'rp',emailAddress:'reviewer@example.test',verification:{status:'verified'}},renv={...clerkEnv,TSDPL_OWNER_CLERK_ID:'pinned-owner',TSDPL_REVIEWERS:'Reviewer@Example.test=Synthetic Reviewer'};
 const reviewer=proxy({env:renv,userId:'rev',user:{primaryEmailAddressId:'rp',emailAddresses:[rp]}});
 const read=(await through(reviewer,'/api/production-line?project_id=synthetic-project',{headers:spoof})).request;
 equal([read.headers.get('x-tsdpl-user-id'),read.headers.get('x-tsdpl-user-email'),decodeURIComponent(read.headers.get('x-tsdpl-user-full-name')),read.headers.get('x-tsdpl-caller')],['tsdpl-person:reviewer@example.test','reviewer@example.test','Synthetic Reviewer','person'],'a person reads under his own identity, never the owner\'s');
 equal([read.headers.get('x-tsdpl-user-extra'),read.headers.get('x-tsdpl-link-projects')],[null,null],'forged identity headers are removed for a person too');
 equal(ownerAccess.ownerAccess(read).status,403,'a person is not the owner on any owner route');
 ok(peopleLib.isPerson(read),'routes read him as a person');reviewerHeaders=read.headers;
 const passes=[['GET','/'],['GET','/production-line'],['GET','/production-line?project_id=synthetic-project&step=script'],['GET','/production-line/inbox'],['GET','/production-line/import?project_id=synthetic-project'],['GET','/no-access'],['GET','/api/production-line?overview=1'],['GET','/api/production-line?project_id=synthetic-project&probe=1'],['GET','/api/production-line?project_id=synthetic-project&asset_id=a1'],
  ['POST','/api/production-line?project_id=synthetic-project'],['PUT','/api/production-line?project_id=synthetic-project&asset_id=a1'],['GET','/api/production-line/upload?project_id=synthetic-project&asset_id=a1'],['POST','/api/production-line/upload?project_id=synthetic-project&asset_id=a1'],['GET','/api/production-line/push'],['POST','/api/production-line/push'],['GET','/api/production-line/staged?project_id=synthetic-project']];
 for(const [method,url] of passes)equal((await through(reviewer,url,{method,headers:spoof,...(method==='GET'?{}:{body:'{}'})})).response.headers.get('x-middleware-next'),'1','a person is let through to '+method+' '+url+', where the route decides');
 for(const url of ['/?project=synthetic-project','/production-line/links','/production-line/export','/production-line/relay?project_id=synthetic-project','/trails','/trails/index.html']){
  const out=(await through(reviewer,url)).response;
  equal(new URL(out.headers.get('x-middleware-rewrite')).pathname,'/no-access','a page that is the owner\'s alone shows /no-access to a person: '+url);
  equal(out.headers.get('x-middleware-request-x-tsdpl-caller'),'person','/no-access knows it is showing a person: '+url);
 }
 const denied=[['GET','/api/production-line?project_id=synthetic-project&gate=1'],['GET','/api/production-line?project_id=synthetic-project&sources=1'],['GET','/api/production-line?project_id=synthetic-project&export=1'],['GET','/api/production-line?project_id=synthetic-project&probe=1&relay=1'],
  ['GET','/api/production-line/export?part=index'],['GET','/api/production-line/links'],['POST','/api/production-line/links'],['POST','/api/production-line/staged'],['PUT','/api/production-line/staged'],
  ['POST','/api/production-line/pair'],['GET','/api/state'],['POST','/api/ingest'],['GET','/api/trails'],['POST','/api/trails/report'],['POST','/mcp'],['DELETE','/api/production-line']];
 for(const [method,url] of denied){const out=(await through(reviewer,url,{method,headers:spoof,...(method==='GET'||method==='DELETE'?{}:{body:'{}'})})).response;equal([out.status,out.headers.get('x-middleware-next')],[403,null],'a person is refused at the proxy: '+method+' '+url);}
 // Not verified, not listed, or no list at all: no identity, as for any outsider.
 for(const [name,p] of [['unverified',proxy({env:renv,userId:'rev',user:{primaryEmailAddressId:'rp',emailAddresses:[{...rp,verification:{status:'unverified'}}]}})],['unlisted',proxy({env:renv,userId:'other',user:{primaryEmailAddressId:'o',emailAddresses:[{...rp,id:'o',emailAddress:'other@example.test'}]}})],['no list',proxy({env:{...renv,TSDPL_REVIEWERS:''},userId:'rev',user:{primaryEmailAddressId:'rp',emailAddresses:[rp]}})]]){
  equal((await through(p,'/api/production-line?project_id=synthetic-project',{headers:spoof})).request.headers.get('x-tsdpl-user-id'),null,name+' email gets no identity');
  equal(new URL((await through(p,'/production-line')).response.headers.get('x-middleware-rewrite')).pathname,'/no-access',name+' email sees /no-access');
 }
 // The owner and the producer tokens read as before with a list set.
 equal((await through(proxy({env:renv,userId:'pinned-owner'}),'/api/state')).request.headers.get('x-tsdpl-caller'),'owner','the owner is unchanged with a list set');
 equal((await through(reviewer,'/api/production-line',{headers:{...spoof,Authorization:'Bearer tsdpl_fixture_valid'}})).request.headers.get('x-tsdpl-caller'),'link','a producer token is read before any sign-in, unchanged');
 // Every route a person reaches decides for the commercial named, and every route that is the owner's alone refuses a person on its own.
 const src=file=>fs.readFileSync(path.join(root,file),'utf8');
 const main=src('app/api/production-line/route.ts');
 ok(/const url=new URL\(req\.url\),actor=identity\(req\);linkGate\(req,null\);personReads\(req,url\);/.test(main),'the production line GET refuses a person the gate, sources, export and relay reads');
 ok(/storage=storageFor\(mode,projectId\);\n  await personWrites\(req,projectId,typeof sent\.action==='string'\?sent\.action:''\);/.test(main),'the production line POST decides for the commercial named before any action');
 ok(/await personWrites\(req,projectId,'upload'\);/.test(main),'the production line PUT decides for the commercial named');
 ok((src('app/api/production-line/upload/route.ts').match(/await leadOnly\(req\);/g)||[]).length===2,'the upload route decides for the commercial named');
 ok(/await owner\(req,projectId\);/.test(src('app/api/production-line/staged/route.ts')),'the staged route decides for the commercial named');
 for(const file of ['app/api/production-line/export/route.ts'])ok(/if\(isPerson\(req\)\)/.test(src(file)),file+' refuses a person on its own');
 for(const file of ['app/production-line/links/page.tsx','app/production-line/export/page.tsx','app/production-line/relay/page.tsx'])ok(src(file).includes('requireOwnerPage(')&&!src(file).includes('requireUser('),file+' sends a person away on its own');
 ok(/if\(user\.person&&\(!policyFor\(projectId\)\|\|await leadOf\(projectId\)!==user\.userId\)\) redirect\('\/production-line\/inbox'\);/.test(src('app/production-line/import/page.tsx')),'the Import page takes a person only on a commercial he leads');
 ok(peopleLib.refusal('x').status===403,'the refusal is a 403');
}
for(const route of ['/api/production-line','/api/production-line/upload']){
 const req=(await through(anonymous,route,{headers:{...spoof,Authorization:'Bearer tsdpl_fixture_valid'}})).request;
 equal(req.headers.get('x-tsdpl-caller'),'link','producer identity retained on '+route);
 equal(req.headers.get('x-tsdpl-link-projects'),'synthetic-project','producer scope replaces forged scope');
 equal(req.headers.get('authorization'),null,'bearer not forwarded');
 equal(ownerAccess.ownerAccess(req).status,403,'producer is not an owner');
 equal((await through(anonymous,route,{headers:{Authorization:'Bearer tsdpl_fixture_invalid'}})).response.status,401,'invalid producer denied');
}
for(const route of ['/api/state','/api/ingest','/api/thread-ingest','/api/assets/id/content','/api/trails','/trails','/trails/index.html','/?project=synthetic-project','/api/production-line/export','/api/production-line/link-tokens','/api/production-line/ignored.png'])equal((await through(anonymous,route,{headers:{Authorization:'Bearer tsdpl_fixture_valid'}})).response.status,403,'producer scope denies '+route);
// The pages read who is asking from the same headers. A person's pages know they are one, and a page that is the owner's alone sends them to the home page
// before it reads anything.
let pageHeaders=clean.headers;
const auth=load('app/auth.ts',{'next/headers':{headers:async()=>pageHeaders},'next/navigation':{redirect(location){throw new Error('REDIRECT '+location);}}});
await assert.rejects(()=>auth.requireUser('/production-line'),/REDIRECT \/sign-in\?redirect_url=/);checks++;
pageHeaders=ownerRequest.headers;equal((await auth.getUser()).person,false,'the owner is not a person');
pageHeaders=reviewerHeaders;equal((await auth.getUser()).person,true,'a person\'s pages know they are one');
await assert.rejects(()=>auth.requireOwnerPage('/production-line/links'),/REDIRECT \/production-line\/inbox/);checks++;
// Local sign-in sets its cookie only on a loopback address, off Vercel, with TSDPL_LOCAL_AUTH=1.
{
 const route=e=>load('app/local-sign-in/route.ts',{'next/server':next,'../../lib/request-origin':requestOrigin},{process:{env:e}});
 const post=(r,url,headers={})=>r.POST(new next.NextRequest(new URL(url),{method:'POST',headers}));
 const on=await post(route({TSDPL_LOCAL_AUTH:'1'}),'http://127.0.0.1:3000/local-sign-in');
 equal([on.status,/tsdpl_local_auth=1/.test(on.headers.get('set-cookie')||'')],[303,true],'local sign-in sets the cookie on loopback');
 for(const [name,e,url,headers] of [['off',{},'http://127.0.0.1:3000/local-sign-in'],['on Vercel',{TSDPL_LOCAL_AUTH:'1',VERCEL:'1'},'http://127.0.0.1:3000/local-sign-in'],['not loopback',{TSDPL_LOCAL_AUTH:'1'},'https://example.test/local-sign-in']]){
  const out=await post(route(e),url,headers);equal([out.status,out.headers.get('set-cookie')],[404,null],'local sign-in refused '+name);
 }
 const cross=await post(route({TSDPL_LOCAL_AUTH:'1'}),'http://127.0.0.1:3000/local-sign-in',{origin:'https://evil.example'});
 equal([cross.status,cross.headers.get('set-cookie')],[403,null],'local sign-in refuses another origin');
}
console.log(`PASS: ${checks} owner authorization checks; actual proxy and page modules, synthetic identities; no hosted verification or credentials.`);
