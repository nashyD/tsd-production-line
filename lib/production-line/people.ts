// PEOPLE AND LEADS. A person
// The owner lists in TSDPL_REVIEWERS signs in with Clerk under that verified email. On a commercial the owner has made him the lead of, he does everything the owner does
// there (approve, request changes, holds, marks, rules, the shot list, uploads, keep approvals, upscaled finals), each act recorded under his own id; on
// every other commercial he reads and changes nothing. A few acts stay the owner's alone everywhere: opening or closing a commercial, its setup, making leads,
// spending caps, producer Mac tokens, the export, the relay window and the notification keys. Whose commercial it is lives in production_line_leads
// (server/production-line/leads.ts), so the proxy cannot know it: the proxy lets a person through to the pages and API paths a lead may use, and every route
// decides for the commercial named, refusing what is not his. Spending has no limit of the PL's own (the owner's answer, 2026-10-23); caps stay the owner's tool.
export const PERSON='person';
export const VIEW_ONLY='You are not the lead of this commercial, so it is view only for you. Its lead makes every decision and change.';
export const OWNER_ONLY='Only the owner can do this.';
export type Person={id:string;email:string;name:string};

// TSDPL_REVIEWERS: "email=Name" entries, comma separated, e.g. "alex@example.com=Alex Kim". An entry that does not read is left out.
// The id is the PL's own, from the email, so his records stay his even if his Clerk account is ever made again.
export function readPeople(raw:string|undefined):Map<string,Person>{
 const out=new Map<string,Person>();
 for(const part of (raw||'').split(',')){
  const at=part.indexOf('='),email=(at<0?part:part.slice(0,at)).trim().toLowerCase(),name=(at<0?'':part.slice(at+1)).trim();
  if(!/^[^\s@,=]+@[^\s@,=]+\.[a-z]{2,}$/i.test(email)||email.length>200)continue;
  out.set(email,{id:'tsdpl-person:'+email,email,name:(name||email).replace(/[\u0000-\u001f\u007f]/g,'').slice(0,80)});
 }
 return out;
}
export const peopleList=(raw:string|undefined):Person[]=>[...readPeople(raw).values()];

// The pages a person may open and the API paths he may call at all. Which commercial is his is decided by the route; the proxy refuses everything else.
// The gate file, the stored sources list and a probe that notes the relay as seen are the relay's, and the export is the owner's.
const PAGES=new Set(['/','/production-line','/production-line/inbox','/production-line/import','/no-access']);
const NOT_FOR_PEOPLE=['gate','sources','export','relay'];
export function personMay(method:string,url:URL):boolean{
 const path=url.pathname.replace(/\/+$/,'')||'/',read=method==='GET'||method==='HEAD';
 if(path==='/sign-in'||path.startsWith('/sign-in/'))return true;
 if(!path.startsWith('/api/'))return read&&PAGES.has(path)&&!(path==='/'&&url.searchParams.has('project'));
 if(path==='/api/production-line')return read?!NOT_FOR_PEOPLE.some(key=>url.searchParams.has(key)):method==='POST'||method==='PUT';
 if(path==='/api/production-line/upload')return read||method==='POST';
 if(path==='/api/production-line/push')return read||method==='POST';
 if(path==='/api/production-line/staged')return read;
 return false;
}
export const isPerson=(req:Request)=>req.headers.get('x-tsdpl-caller')===PERSON;

// What a lead may not do even on his own commercial. relay_* requests are the producing session's, sent by its Mac's token. An act done on the owner's word
// in a session's chat is undone by the owner's own tap alone: its Undo may change the stage or the lead.
// decide_registration: a new commercial goes on the line only on the owner's own tap.
export const OWNER_ONLY_ACTIONS:ReadonlySet<string>=new Set(['set_rollout','set_lead','configure','set_allocation','end_allocation','undo_act','decide_registration','draft_registration','withdraw_registration','close_registration']);
export const leadMay=(action:string)=>!OWNER_ONLY_ACTIONS.has(action)&&!action.startsWith('relay_');
export type Role='owner'|'lead'|'viewer'|'link'|'none';
// Who the caller is on one commercial, given who leads it. The owner and a developer's Mac are the owner everywhere; a token is the relay.
export function roleOf(req:Request,lead:string|null):Role{
 const caller=req.headers.get('x-tsdpl-caller'),id=req.headers.get('x-tsdpl-user-id');
 if(!id)return 'none';
 if(caller==='owner'||caller==='local')return 'owner';
 if(caller==='link')return 'link';
 if(caller===PERSON)return lead&&lead===id?'lead':'viewer';
 return 'none';
}
export const refusal=(message:string,status=403)=>Response.json({error:message},{status,headers:{'Cache-Control':'private, no-store'}});
