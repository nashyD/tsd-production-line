// A final over 32 MB goes to Blob in parts (2026-10-22: a 34 MB final was refused with "The uploaded file was not found, or it does not match the
// registered version"). The real @vercel/blob client runs here against a Blob API that exists only on this Mac's loopback, so the bytes each path sends
// can be put back together and hashed. The relay hands sendBytes a plain Uint8Array (drill-folder.mjs reads files that way), and the SDK's multipart path
// reads such a value as text. sendBytes now hands the SDK a Blob, which it streams as it is. No hosted service, credential or network beyond 127.0.0.1.
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHash,randomBytes} from 'node:crypto';
import {importTs} from '../scripts/production-line/load-ts.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const parts=new Map(),stored=new Map();let creates=0,singles=0;
const server=http.createServer(async(req,res)=>{
 const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks),url=new URL(req.url,'http://127.0.0.1'),reply=(json,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(json));};
 // The app's own route that signs a client upload, as handleUpload answers it.
 if(url.pathname==='/api/production-line/upload')return reply({type:'blob.generate-client-token',clientToken:'vercel_blob_client_teststore_'+Buffer.from(JSON.stringify({pathname:'tsdpl-incoming/x',validUntil:Date.now()+60000})).toString('base64')});
 const pathname=url.searchParams.get('pathname')||'',action=req.headers['x-mpu-action'];
 if(action==='create'){creates++;parts.set('u1',[]);return reply({key:pathname,uploadId:'u1'});}
 if(action==='upload'){parts.get(String(req.headers['x-mpu-upload-id'])).push({n:Number(req.headers['x-mpu-part-number']),body});return reply({etag:'e'+req.headers['x-mpu-part-number']});}
 const meta=p=>({url:'http://127.0.0.1/'+p,downloadUrl:'http://127.0.0.1/'+p+'?download=1',pathname:p,contentType:'video/mp4',contentDisposition:'inline'});
 if(action==='complete'){const list=parts.get(String(req.headers['x-mpu-upload-id'])).sort((a,b)=>a.n-b.n);stored.set(decodeURIComponent(String(req.headers['x-mpu-key'])),Buffer.concat(list.map(p=>p.body)));return reply(meta(decodeURIComponent(String(req.headers['x-mpu-key']))));}
 if(req.method==='PUT'){singles++;stored.set(pathname,body);return reply(meta(pathname));}
 reply({error:{code:'not_found',message:'Unknown request '+req.method+' '+url.pathname}},404);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
process.env.VERCEL_BLOB_API_URL=origin;
try{
 const {upload}=await import('@vercel/blob/client'),{sendBytes,MULTIPART_FROM}=await importTs('lib/production-line/upload-client.ts');
 assert.equal(MULTIPART_FROM,32*1024*1024);
 // A 34 MB final as the relay holds it: a plain Uint8Array copied out of the file's bytes, never a Node Buffer.
 const final=new Uint8Array(randomBytes(34*1024*1024)),digest=sha(final);assert.ok(!Buffer.isBuffer(final));
 // What the app answers: where the bytes go, then the check of what arrived.
 const app=async(url,init)=>{const u=new URL(url);if(u.searchParams.get('finalize')==='1'){const got=stored.get('tsdpl-incoming/project/asset/sha256-'+digest);return Response.json(got&&sha(got)===digest?{asset_id:'asset',available:true}:{error:'The uploaded file was not found, or it does not match the registered version. Upload the original file again.'},{status:got&&sha(got)===digest?200:422});}
  return Response.json({via:'blob',pathname:'tsdpl-incoming/project/asset/sha256-'+digest,size:final.byteLength,mime:'video/mp4'});};
 // 1. The fault itself, held here so a later SDK that fixes it is noticed: handed the plain Uint8Array, the SDK's multipart path does not send those bytes.
 {stored.clear();await upload('tsdpl-incoming/raw',final,{access:'private',handleUploadUrl:origin+'/api/production-line/upload',contentType:'video/mp4',multipart:true});
  const sent=stored.get('tsdpl-incoming/raw');assert.ok(sent,'The multipart upload stored nothing');
  if(sha(sent)===digest)console.log('NOTE: this @vercel/blob streams a plain Uint8Array correctly in multipart; sendBytes hands it a Blob either way');
  else assert.notEqual(sent.byteLength,final.byteLength,'A plain Uint8Array sent in parts arrived with other bytes of the same length');}
 // 2. Through sendBytes, as the relay and `tsdpl link` send it: in parts, and the bytes that arrive are the file, so the app's check passes.
 {stored.clear();creates=0;const reply=await sendBytes({projectId:'project',kind:'asset',id:'asset'},final,'video/mp4',{fetch:app,base:origin,upload});
  assert.equal(creates,1,'A file over 32 MB did not go up in parts');assert.equal(reply.status,200,JSON.stringify(reply.json));assert.deepEqual(reply.json,{asset_id:'asset',available:true});
  assert.equal(sha(stored.get('tsdpl-incoming/project/asset/sha256-'+digest)),digest);}
 // 3. A small file goes in one request and arrives whole too, from a Uint8Array and from a Blob.
 for(const given of [new Uint8Array(randomBytes(3*1024*1024)),new Blob([randomBytes(2*1024*1024)])]){
  stored.clear();singles=0;const bytes=given instanceof Blob?new Uint8Array(await given.arrayBuffer()):given,want=sha(bytes);
  const small=async(url,init)=>{const u=new URL(url);if(u.searchParams.get('finalize')==='1')return Response.json(sha(stored.get('tsdpl-incoming/s')||Buffer.alloc(0))===want?{available:true}:{error:'mismatch'},{status:sha(stored.get('tsdpl-incoming/s')||Buffer.alloc(0))===want?200:422});return Response.json({via:'blob',pathname:'tsdpl-incoming/s'});};
  const reply=await sendBytes({projectId:'project',kind:'asset',id:'s'},given,'video/mp4',{fetch:small,base:origin,upload});assert.equal(reply.status,200);assert.equal(singles,1);}
 console.log('PASS: a 34 MB final handed over as the relay holds it goes up in parts and arrives as the exact file, so the app\'s SHA-256 check passes; a small file arrives whole in one request; the SDK\'s handling of a plain Uint8Array in parts is held to what was found');
}finally{server.close();}
