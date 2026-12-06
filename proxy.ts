import {NextResponse,type NextRequest,type NextFetchEvent} from 'next/server';
import {clerkMiddleware,clerkClient} from '@clerk/nextjs/server';
import {linkTokenFor} from './lib/production-line/link-tokens';
import {databaseBlocked,DATABASE_BLOCKED,DATABASE_BLOCKED_CODE} from './lib/production-line/database-words';
import {readPeople,personMay,PERSON,OWNER_ONLY,type Person} from './lib/production-line/people';

// SIGN-IN. The production line reads who is asking from one set of request headers, x-tsdpl-user-*. This proxy sets them, and nothing else may: every
// such header a request arrives with is removed first. Then exactly one of these:
// - A producer machine's token (Authorization: Bearer tsdpl_...), for `tsdpl link`: caller "link". The routes take from it only what the relay may send.
// - The owner, signed in with Clerk: caller "owner". The owner is the Clerk account whose verified primary email is TSDPL_OWNER_EMAIL (or whose user id
//   is TSDPL_OWNER_CLERK_ID). Every owner record is stored under TSDPL_OWNER_SUBJECT, so changing sign-in providers later keeps them the owner's.
// - A reviewer the owner lists in TSDPL_REVIEWERS, signed in with Clerk under that verified email: caller "person", under their own id.
//   They reach the pages and API paths a lead may use, and nothing else; each route then decides for the commercial named whether they are its lead.
// - Anyone else signed in with Clerk: no identity yet.
// - On a developer's machine only (TSDPL_LOCAL_AUTH=1, never on Vercel, loopback host): the local sign-in cookie, as the owner.
const OWNER_EMAIL=(process.env.TSDPL_OWNER_EMAIL||'').trim().toLowerCase();
const OWNER_SUBJECT=process.env.TSDPL_OWNER_SUBJECT||'owner';
const OWNER_NAME=process.env.TSDPL_OWNER_NAME||'Owner';
const LOCAL={id:'local_owner',email:'owner@localhost.test',name:process.env.TSDPL_OWNER_NAME||'Local owner'};
const LOOPBACK=new Set(['localhost','127.0.0.1','[::1]','::1']);
const clerkOn=()=>!!process.env.CLERK_SECRET_KEY&&!!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
const localOn=(req:NextRequest)=>process.env.TSDPL_LOCAL_AUTH==='1'&&!process.env.VERCEL&&LOOPBACK.has(req.nextUrl.hostname);

function cleaned(req:NextRequest):Headers{
 const headers=new Headers(req.headers);
 // Only the headers this proxy sets are removed. A client's own headers, such as the page's X-TSDPL-Mode, pass as they are.
 for(const name of [...headers.keys()])if(name.startsWith('x-tsdpl-user-')||name==='x-tsdpl-caller'||name==='x-tsdpl-link-projects')headers.delete(name);
 return headers;
}
function as(headers:Headers,who:{id:string;email:string;name:string},caller:string){
 headers.set('x-tsdpl-user-id',who.id);headers.set('x-tsdpl-user-email',who.email);
 headers.set('x-tsdpl-user-full-name',encodeURIComponent(who.name));headers.set('x-tsdpl-user-full-name-encoding','percent-encoded-utf-8');
 headers.set('x-tsdpl-caller',caller);return headers;
}
const forward=(headers:Headers)=>NextResponse.next({request:{headers}});
// The owner is pinned by Clerk user id once TSDPL_OWNER_CLERK_ID is set. Until then, the verified primary email must match TSDPL_OWNER_EMAIL on every
// lookup. With neither set, nobody signed in with Clerk is the owner.
const owners=new Map<string,{owner:boolean;at:number}>();
async function isOwner(userId:string):Promise<boolean>{
 const set=process.env.TSDPL_OWNER_CLERK_ID;if(set)return userId===set;
 const known=owners.get(userId);if(known&&Date.now()-known.at<300000)return known.owner;
 const user=await (await clerkClient()).users.getUser(userId),primary=user.emailAddresses.find(e=>e.id===user.primaryEmailAddressId);
 const owner=!!OWNER_EMAIL&&!!primary&&primary.verification?.status==='verified'&&primary.emailAddress.toLowerCase()===OWNER_EMAIL;
 owners.set(userId,{owner,at:Date.now()});return owner;
}
// A listed person, by the verified primary email of their Clerk account. The list is read from the environment, so adding or removing one is a deploy.
const PEOPLE=readPeople(process.env.TSDPL_REVIEWERS);
const persons=new Map<string,{person:Person|null;at:number}>();
async function personOf(userId:string):Promise<Person|null>{
 if(!PEOPLE.size)return null;
 const known=persons.get(userId);if(known&&Date.now()-known.at<300000)return known.person;
 const user=await (await clerkClient()).users.getUser(userId),primary=user.emailAddresses.find(e=>e.id===user.primaryEmailAddressId);
 const person=primary&&primary.verification?.status==='verified'?PEOPLE.get(primary.emailAddress.toLowerCase())||null:null;
 persons.set(userId,{person,at:Date.now()});return person;
}
async function viaToken(req:NextRequest,headers:Headers):Promise<NextResponse|null>{
 if(!req.headers.get('authorization')?.startsWith('Bearer tsdpl_'))return null;
 // A token reaches the production line's own API and its upload route, and nothing else: no page, no export, no notification settings.
 if(!['/api/production-line','/api/production-line/upload','/api/production-line/staged'].includes(req.nextUrl.pathname))return NextResponse.json({error:'A producer token reaches the relay requests only.'},{status:403,headers:{'Cache-Control':'no-store'}});
 // A database whose plan is used up refuses the token's lookup too. The relay is told so in the routes' own words, with their code.
 let token:Awaited<ReturnType<typeof linkTokenFor>>;
 try{token=await linkTokenFor(req.headers.get('authorization'));}
 catch(error){if(databaseBlocked(error))return NextResponse.json({error:DATABASE_BLOCKED,code:DATABASE_BLOCKED_CODE},{status:503,headers:{'Cache-Control':'no-store'}});throw error;}
 if(!token)return NextResponse.json({error:'This producer token is not valid, has expired or was revoked. Ask the owner for a new one.'},{status:401,headers:{'Cache-Control':'no-store'}});
 as(headers,{id:'tsdpl-link:'+token.id,email:'link@tsdpl.invalid',name:token.label},'link');
 headers.set('x-tsdpl-link-projects',token.projects.join(','));headers.delete('authorization');
 return forward(headers);
}
const withClerk=clerkMiddleware(async(auth,req)=>{
 const headers=cleaned(req),token=await viaToken(req,headers);if(token)return token;
 const {userId}=await auth();
 if(userId&&await isOwner(userId))return forward(as(headers,{id:OWNER_SUBJECT,email:OWNER_EMAIL,name:OWNER_NAME},'owner'));
 const page=!req.nextUrl.pathname.startsWith('/api/')&&!req.nextUrl.pathname.startsWith('/sign-in')&&req.nextUrl.pathname!=='/no-access';
 // A listed person. A page that is the owner's alone is shown as /no-access, which says so; any other request answers 403 and reaches no route.
 const person=userId?await personOf(userId):null;
 if(person){
  as(headers,{id:person.id,email:person.email,name:person.name},PERSON);
  if(personMay(req.method,req.nextUrl))return forward(headers);
  if(page&&(req.method==='GET'||req.method==='HEAD'))return NextResponse.rewrite(new URL('/no-access',req.url),{request:{headers}});
  return NextResponse.json({error:OWNER_ONLY},{status:403,headers:{'Cache-Control':'no-store'}});
 }
 // Signed in, and not the owner: a page says so plainly, in place of sending them round to the sign-in form again. The API answers 401 as for anyone.
 if(userId&&page)return NextResponse.rewrite(new URL('/no-access',req.url),{request:{headers}});
 return forward(headers);
});
export default async function proxy(req:NextRequest,event:NextFetchEvent){
 if(clerkOn())return withClerk(req,event);
 const headers=cleaned(req),token=await viaToken(req,headers);if(token)return token;
 if(localOn(req)&&(req.cookies.get('tsdpl_local_auth')?.value==='1'))return forward(as(headers,LOCAL,'local'));
 return forward(headers);
}
// API aliases must never escape identity-header cleaning via a static-file suffix.
export const config={matcher:['/api/:path*','/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|webp|svg|ico|woff2?|css|js\\.map)$).*)']};
