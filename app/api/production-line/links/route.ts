import {listedIds,policyFor} from '../../../../lib/production-line/rollout';
import {loadRegistered} from '../../../../server/production-line/registration-store';
import {issueLinkToken,linkTokens,revokeLinkToken} from '../../../../lib/production-line/link-tokens';
import {pendingPairings,decidePairing} from '../../../../lib/production-line/link-pairing';
import {requestOrigin} from '../../../../lib/request-origin';

// PRODUCER TOKENS, the owner's side. The owner makes one for a producer's Mac and the commercials it works on, sees it once, and revokes it
// with one tap. Only he may: signed in as the owner (or the local owner on a developer's Mac), from his own page. A token itself can never reach this route.
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
function owner(req:Request):string|null{const caller=req.headers.get('x-tsdpl-caller');return caller==='owner'||caller==='local'?req.headers.get('x-tsdpl-user-id'):null;}
export async function GET(req:Request){
 if(!owner(req))return json({error:'Only the owner manages producer tokens'},403);
 await loadRegistered();return json({tokens:await linkTokens(),commercials:listedIds(),pairings:await pendingPairings()});
}
export async function POST(req:Request){
 const by=owner(req);if(!by)return json({error:'Only the owner manages producer tokens'},403);
 if(req.headers.get('origin')!==requestOrigin(req))return json({error:'Manage producer tokens from the signed-in production line page.'},403);
 let body:Record<string,unknown>;try{body=await req.json() as Record<string,unknown>;}catch{return json({error:'Use a JSON request'},400);}
 if(body.action==='issue'){
  const projects=Array.isArray(body.projects)?body.projects.filter((p):p is string=>typeof p==='string'):[];
  await loadRegistered();if(projects.some(p=>!policyFor(p)))return json({error:'Name only commercials this production line holds'},400);
  try{const {token,secret}=await issueLinkToken(typeof body.label==='string'?body.label.trim():'',projects,by);return json({token,secret});}
  catch(error){return json({error:error instanceof Error?error.message:'The token could not be made'},400);}
 }
 if(body.action==='revoke'&&typeof body.id==='string')return json({revoked:await revokeLinkToken(body.id)});
 // A Mac that asked with `link.mjs pair`: one tap lets it collect its own token; the token is never shown here.
 if((body.action==='approve_pairing'||body.action==='deny_pairing')&&typeof body.id==='string'){
  const done=await decidePairing(body.id,body.action==='approve_pairing',by);
  return done?json({decided:true}):json({error:'That request has already been answered or has run out. Ask the producer to run pair again.'},409);
 }
 return json({error:'Unknown request'},400);
}
