import {ALLOWED} from '../../app/production-line/relay/relay-core';
// WHAT A PRODUCER TOKEN MAY ASK. Exactly the requests the relay sends, read from the relay's own list of shapes, for a commercial the
// token names: the probe, the gate, the stored sources, a receipt, and the relay's own writes (placing an offered file and its bytes, withdrawing one, its
// delivery reports, reopens and shot-list changes on the owner's quoted words, cards, questions, readings and voice batches). Never a decision, an
// approval, taking one back, pairing or an Undo. A hold, a cap, a rule, a stage and the other acts of his page go only inside relay_act, on his quoted words
//, which the Site unwraps and holds to every rule the act has. The upload of a file's bytes is two requests on Vercel (a signed address, then
// the check of what arrived), and both are tied to an asset the token's own register created.
export type LinkAsk={method:string;url:URL;action:string|null};
const sameSet=(a:readonly string[],b:readonly string[])=>a.length===b.length&&[...a].sort().join('\n')===[...b].sort().join('\n');
export function linkMay(ask:LinkAsk,projects:readonly string[]):string|null{
 const project=ask.url.searchParams.get('project_id')||'';
 if(!projects.includes(project))return 'This producer token is not for this commercial.';
 if(ask.url.pathname==='/api/production-line/upload')return ask.method==='GET'||ask.method==='POST'?null:'Not a request a producer Mac makes.';
 // A staged hand-off (2026-10-20): the link puts a hand-off that waits for the owner on the Site, READY.json and plan, then each copy's bytes. It never reads one back.
 if(ask.url.pathname==='/api/production-line/staged'){
  const keys=[...new Set(ask.url.searchParams.keys())];
  if(ask.method==='POST'&&ask.action==='stage_handoff'&&sameSet(keys,['project_id']))return null;
  if(ask.method==='GET'&&sameSet(keys,['project_id','name','saved']))return null;
  if(ask.method==='PUT'&&(sameSet(keys,['project_id','name','sha256'])||sameSet(keys,['project_id','name','sha256','finalize'])))return null;
  return 'Not a request a producer Mac makes.';
 }
 if(ask.url.pathname!=='/api/production-line')return 'Not a request a producer Mac makes.';
 const keys=[...new Set(ask.url.searchParams.keys())];
 // A guides-only hand-off (2026-10-20): recording a 3D scene or a 3D guide as the import page records it, and then its bytes. What may be recorded is
 // held to linkSourceRefusal on the record itself, and the bytes only of a source this token recorded. A staged hand-off his word opened
 // records its claims, notes and provider figures the same way; the Site holds each to an item of that plan (server/production-line/import-word.ts).
 if(ask.method==='POST'&&['record_source','record_source_claim','source_note','record_provider_observation'].includes(String(ask.action))&&sameSet(keys,['project_id']))return null;
 if(ask.method==='PUT'&&(sameSet(keys,['project_id','source_id'])||sameSet(keys,['project_id','source_id','finalize'])))return null;
 for(const shape of Object.values(ALLOWED)){
  if(shape.method!==ask.method)continue;
  // The bytes of an offered file may also be checked in place after a direct upload (finalize=1), as on Vercel.
  const query=shape.body==='bytes'?[...shape.query,...(keys.includes('finalize')?['finalize']:[])]:shape.query;
  const fits=shape.method==='GET'?keys.every(k=>query.includes(k))&&query.slice(0,2).every(k=>keys.includes(k)):sameSet(keys,query);
  if(fits&&(shape.action===null||shape.action===ask.action))return null;
 }
 return 'Not a request a producer Mac makes.';
}

// GUIDES-ONLY HAND-OFFS (2026-10-20, so the owner does not tap Import for every hand-off). A producer's paired
// link records a hand-off by itself only when every file in it is a 3D scene or a 3D guide, so his Import tap is spent only where a person's words, a
// receipt or a provider's figures come in. The server holds each record to that rule whatever the link says: a scene stands alone, and a guide is
// linked to a 3D scene this commercial already stores. Nothing recorded this way approves anything; it is the same record the Import page makes.
export const LINK_SOURCE_KINDS:readonly string[]=['scene_project','structural_guide'];
export function linkSourceRefusal(body:Record<string,unknown>,records:readonly {id:string;kind:string}[]):string|null{
 if(typeof body.kind!=='string'||!LINK_SOURCE_KINDS.includes(body.kind))return 'A producer Mac records only a 3D scene or a 3D guide by itself. Anything else waits for the owner\'s Import tap.';
 const related=Array.isArray(body.related_ids)?body.related_ids:[];
 if(body.kind==='scene_project')return related.length?'A 3D scene a producer Mac records by itself stands alone. Link the guides to it instead.':null;
 const scene=(id:unknown)=>records.some(r=>r.id===id&&r.kind==='scene_project');
 return related.length&&related.every(scene)?null:'A 3D guide a producer Mac records by itself must be linked to a 3D scene this commercial stores.';
}
// The bytes of a source go up only for a scene or guide this same token recorded.
export const linkSourceBytesRefusal=(source:{kind:string;recorded_by?:string}|undefined,caller:string):string|null=>
 !source||source.recorded_by!==caller||!LINK_SOURCE_KINDS.includes(source.kind)?'A producer Mac sends only the bytes of a 3D scene or guide it recorded itself.':null;
