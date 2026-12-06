import {after} from 'next/server';
import {listedIds} from '../../../../lib/production-line/rollout';
import {loadRegistered} from '../../../../server/production-line/registration-store';
import {requestPairing,collectPairing,PairError} from '../../../../lib/production-line/link-pairing';
import {notifyOwnerPairing} from '../../../../server/production-line/push-pairing';

// PAIRING, the Mac's side. POST asks for a token for named commercials; GET, with the device code in X-TSDPL-Pair, collects it once the owner has approved.
// Neither needs a sign-in: a request grants nothing until the owner approves it on his own page, and only the Mac holding the device code can collect it.
// The device code travels in a header, never in the address, so no log or history keeps it.
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(req:Request){
 let body:Record<string,unknown>;try{body=await req.json() as Record<string,unknown>;}catch{return json({error:'Use a JSON request'},400);}
 const projects=Array.isArray(body.projects)?body.projects.filter((p):p is string=>typeof p==='string'):[];
 try{
  await loadRegistered();const {pairing,device}=await requestPairing(typeof body.label==='string'?body.label.trim():'',projects,listedIds());
  after(()=>notifyOwnerPairing(pairing).catch(()=>{/* An alert that fails leaves the request waiting on the page. */}));
  return json({device,code:pairing.code,expires_at:pairing.expires_at,interval:3},201);
 }catch(error){if(error instanceof PairError)return json({error:error.message},error.status);return json({error:'The request could not be saved. Try again.'},503);}
}
export async function GET(req:Request){
 try{
  const out=await collectPairing(req.headers.get('x-tsdpl-pair')||'');
  if(out.status==='approved')return json({status:'approved',token:out.secret,token_id:out.token.id,label:out.token.label,projects:out.token.projects,expires_at:out.token.expires_at});
  const code={pending:202,denied:403,expired:410,delivered:410,unknown:404}[out.status];
  return json({status:out.status},code);
 }catch{return json({error:'Not collected. Ask again in a moment.'},503);}
}
