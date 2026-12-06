// The two edges of the relay for the loop drill. The folder side: the interface the browser adapter in app/production-line/relay/relay-folder.ts
// gives the relay, over this Mac's file system. Every path starts at one real folder named tsdpl, is walked one checked name at a time, and no
// link is ever followed, opened or written through. The Site side: a count of what the relay hands its transport, each request named by what
// would go over the wire. LOCAL TOOL. It talks to nothing.
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {importTs} from './load-ts.mjs';
import {renameOver} from './rename-over.mjs';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
// The names the relay may ask for are the relay's own list. This file holds no second copy of it.
const {NAMES,plainName}=await importTs(path.join(repo,'app/production-line/relay/relay-core.ts'));
export const FOLDER_NAME='tsdpl';
class Outside extends Error {constructor(){super('Refusing a name that is not part of the tsdpl folder.');this.name='SecurityError';}}
const found=file=>{try {return fs.lstatSync(file);} catch(error) {if(error.code==='ENOENT'||error.code==='ENOTDIR') return null;throw error;}};
// Why a path cannot be the relay's folder, or null when it can: a real folder, named tsdpl, reached through no link.
export function folderProblem(root) {
  if(typeof root!=='string'||!root||path.basename(path.resolve(root))!==FOLDER_NAME) return 'Choose the folder named tsdpl inside the session\'s production folder. Any other folder is refused.';
  const stat=found(path.resolve(root));
  return !stat||stat.isSymbolicLink()||!stat.isDirectory()?'The tsdpl folder must be a real folder. A link to another place is refused.':null;
}
// THE WATCH ON WHAT LEAVES. The drill names each request the relay hands its transport by what would go over the wire: the method, the address,
// the names in the query, the headers and, for a write, the action and the fields of the body. This table is written here from the contract and
// takes nothing from the relay's own list, and the relay's label for a request is not believed: a request that is none of the thirteen shapes, or
// that is labelled as another shape than the one it is, is counted as outside. Two are the delivery reports: the revision of the gate the relay
// wrote into the folder, and the decisions the session's tool says it printed. The last two came with release 20: a shot card a session wrote,
// and a question it has for the owner. The check carries one of four words about the spend guard, always.
export const SHAPES=['probe','gate','sources','receipt','register','bytes','withdraw_candidate','relay_account_reading','relay_carried','relay_seen','relay_reopen','relay_card','relay_ask'];
const WRITE=['project_id','mode','action','event_id'],FIELDS={register:[...WRITE,'expected_revision','node_id','name','mime','sha256','size_bytes','duration_ms','candidate','reply'],withdraw_candidate:[...WRITE,'expected_revision','version_id','sha256'],relay_account_reading:[...WRITE,'reading'],relay_carried:[...WRITE,'line_revision','read_at'],relay_seen:[...WRITE,'decision_ids','seen_at'],
  relay_reopen:[...WRITE,'expected_revision','request_id','steps','his_words','said_at'],relay_card:[...WRITE,'expected_revision','shot_id','sha256','card','reply'],relay_ask:[...WRITE,'ask']};
const GUARD=['on','watch','idle','none'],ASK=['format','ask_id','project_id','step','question','choices','recommended','created_at','session'];
const stamp=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)&&Number.isFinite(Date.parse(value));
const same=(a,b)=>a.length===b.length&&[...a].sort().join('\n')===[...b].sort().join('\n'),plainObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function shapeOf(request,project) {
  if(!plainObject(request)||typeof request.path!=='string'||!plainObject(request.headers)) return null;
  const cut=request.path.indexOf('?'),query=new URLSearchParams(cut<0?'':request.path.slice(cut+1)),names=[...query.keys()],headers=Object.keys(request.headers),own=project+':r:';
  if((cut<0?request.path:request.path.slice(0,cut))!=='/api/production-line'||query.get('project_id')!==project) return null;
  if(request.method==='GET') {
    if(request.body!==null||headers.length) return null;
    if(same(names,['project_id','probe','relay','guard'])&&query.get('probe')==='1'&&query.get('relay')==='1'&&GUARD.includes(query.get('guard'))) return 'probe';
    if(same(names,['project_id','gate'])&&query.get('gate')==='1') return 'gate';
    // The stored sources of the commercial, read for tsdpl/sources.json: ids, hashes, kinds and links, no bytes.
    if(same(names,['project_id','sources'])&&query.get('sources')==='1') return 'sources';
    return same(names,['project_id','request_id'])&&query.get('request_id').startsWith(own)&&query.get('request_id').length>own.length?'receipt':null;
  }
  if(request.method==='PUT') return same(names,['project_id','asset_id'])&&request.body instanceof Uint8Array&&same(headers,['Content-Type','X-TSDPL-Mode'])&&request.headers['X-TSDPL-Mode']==='pilot'?'bytes':null;
  if(request.method!=='POST'||!same(names,['project_id'])||typeof request.body!=='string'||!same(headers,['Content-Type'])||request.headers['Content-Type']!=='application/json') return null;
  let body;try {body=JSON.parse(request.body);} catch {return null;}
  if(!plainObject(body)||typeof body.action!=='string'||!Object.hasOwn(FIELDS,body.action)) return null;
  const given=Object.keys(body).filter(key=>!(body.action==='withdraw_candidate'&&key==='reason'));
  if(!same(given,FIELDS[body.action])||body.project_id!==project||body.mode!=='pilot'||typeof body.event_id!=='string'||!body.event_id.startsWith(own)||body.event_id.length<=own.length||body.event_id.length>160) return null;
  if(body.action==='register'&&(body.reply!=='receipt'||!plainObject(body.candidate)||body.candidate.via!=='relay')) return null;
  // A carried report is one whole revision and a time. A seen report is one to fifty decision ids, each once, and a time.
  if(body.action==='relay_carried'&&!(Number.isSafeInteger(body.line_revision)&&body.line_revision>=0&&stamp(body.read_at))) return null;
  if(body.action==='relay_seen'&&!(Array.isArray(body.decision_ids)&&body.decision_ids.length>=1&&body.decision_ids.length<=50&&body.decision_ids.every(id=>typeof id==='string'&&id.length>0&&id.length<=160)&&new Set(body.decision_ids).size===body.decision_ids.length&&stamp(body.seen_at))) return null;
  // A reopen goes under the one ID its request has, with a revision to save against, 1 to 12 steps each named once and never the full cut, his words as one
  // plain line of 5 to 500 characters, and a time. Nothing of a decision rides along: the fields are the list above and no others.
  if(body.action==='relay_reopen'&&!(typeof body.request_id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(body.request_id)&&body.event_id===own+'o'+body.request_id&&Number.isSafeInteger(body.expected_revision)&&body.expected_revision>=0&&Array.isArray(body.steps)&&body.steps.length>=1&&body.steps.length<=12&&body.steps.every(step=>typeof step==='string'&&/^(?:script|scene|voice|animatic|music|endcard|[A-Za-z0-9-]{1,100}:(?:frame|reference|clip))$/.test(step))&&new Set(body.steps).size===body.steps.length&&typeof body.his_words==='string'&&body.his_words.length>=5&&body.his_words.length<=500&&body.his_words===body.his_words.trim()&&!/[\u0000-\u001f\u007f-\u009f\u2028\u2029<>]/.test(body.his_words)&&typeof body.said_at==='string'&&Number.isFinite(Date.parse(body.said_at)))) return null;
  // A card is a shot, the hash of the card, the card and the short reply form, saved against one revision. A question is the nine fields of its file, for this commercial.
  if(body.action==='relay_card'&&!(body.reply==='receipt'&&Number.isSafeInteger(body.expected_revision)&&body.expected_revision>=0&&typeof body.shot_id==='string'&&/^[A-Za-z0-9-]{1,100}$/.test(body.shot_id)&&typeof body.sha256==='string'&&/^[a-f0-9]{64}$/.test(body.sha256)&&plainObject(body.card))) return null;
  if(body.action==='relay_ask'&&!(plainObject(body.ask)&&same(Object.keys(body.ask),ASK)&&body.ask.project_id===project&&body.ask.format==='tsdpl-ask.v1')) return null;
  return body.action;
}
// What a request looked like, in a few plain words, for the line that says one was outside. Nothing a session wrote is repeated.
const looked=request=>{
  if(!plainObject(request)) return 'something that is no request';
  const path=typeof request.path==='string'?request.path:'',cut=path.indexOf('?'),names=[...new URLSearchParams(cut<0?'':path.slice(cut+1)).keys()].map(name=>/^[a-z_]{1,30}$/.test(name)?name:'?').slice(0,8);
  let action='';if(typeof request.body==='string') try {const body=JSON.parse(request.body);if(plainObject(body)&&typeof body.action==='string'&&/^[a-z_]{1,40}$/.test(body.action)) action=' with action '+body.action;} catch {action=' with a body that is not JSON';}
  return (['GET','POST','PUT'].includes(request.method)?request.method:'another method')+' of '+(names.join(',')||'no query')+action+', labelled '+(SHAPES.includes(request.kind)?request.kind:'with no known label');
};
export function requestTally(project) {
  const tally={counts:Object.fromEntries(SHAPES.map(kind=>[kind,0])),total:0,outside:0,strays:[],
    // Counts one request and answers with its shape, or null when it is outside the thirteen or mislabelled.
    see(request) {
      const shape=shapeOf(request,project),fits=shape!==null&&request.kind===shape;tally.total++;
      if(fits) tally.counts[shape]++;else {tally.outside++;if(tally.strays.length<8) tally.strays.push(looked(request));}
      return fits?shape:null;
    }};
  return tally;
}

export function drillFolder(root) {
  const problem=folderProblem(root);if(problem) throw new Error(problem);
  const home=fs.realpathSync(path.resolve(root));
  // A folder that is missing is null, and so is anything that is a file or a link where a folder was asked for.
  function dir(names) {
    let here=home;
    for(const name of names) {here=path.join(here,name);const stat=found(here);if(!stat||!stat.isDirectory()) return null;}
    return here;
  }
  async function list(names,most=2000) {
    const folder=dir(names),out=[];if(!folder) return out;
    for(const entry of fs.readdirSync(folder,{withFileTypes:true})) {out.push({name:entry.name,kind:entry.isFile()?'file':entry.isDirectory()?'folder':'other'});if(out.length>=most) break;}
    return out;
  }
  async function open(names,name,limit) {
    const folder=dir(names);if(!folder) return null;
    const file=path.join(folder,name),stat=found(file);if(!stat||!stat.isFile()) return null;
    if(stat.size>limit) return {size:stat.size,bytes:null};
    // A file that changes while it is read is reported as it was found: the relay compares size and hash with the packet.
    try {return {size:stat.size,bytes:new Uint8Array(fs.readFileSync(file))};} catch {return null;}
  }
  // Written to a hidden copy beside the target and swapped in, as the browser does, so a reader sees the old file or the new one.
  async function write(names,name,text) {
    const folder=dir(names);if(!folder) throw new Error('The folder to write into is missing.');
    const swap=path.join(folder,'.'+name+'.'+randomUUID()+'.swap');
    try {fs.writeFileSync(swap,text,{flag:'wx'});renameOver(swap,path.join(folder,name));} catch(error) {fs.rmSync(swap,{force:true});throw error;}
  }
  const step=name=>{if(typeof name!=='string'||!NAMES.step_folder.test(name)) throw new Outside();return name;};
  const packet=name=>{if(!plainName(name)) throw new Outside();return name;};
  const named=(name,pattern)=>{if(typeof name!=='string'||!pattern.test(name)) throw new Outside();return name;};
  return {
    listOutbox:async stepFolder=>list(stepFolder===undefined?['outbox']:['outbox',step(stepFolder)]),
    listPacket:async(stepFolder,packetFolder)=>list(['outbox',step(stepFolder),packet(packetFolder)]),
    openPacketFile:async(stepFolder,packetFolder,name,limit)=>open(['outbox',step(stepFolder),packet(packetFolder)],name==='CANDIDATE.json'||name==='CARD.json'||name==='RECEIPT.json'||name==='REFUSAL.json'?name:named(name,NAMES.stored),limit),
    writeGate:async text=>write([],'GATE.json',text),
    // The stored sources beside the gate, written whole the same way. The session's tool reads it; nothing else writes it.
    writeSources:async text=>write([],'sources.json',text),
    writeRegistrations:async text=>write([],'registrations.json',text),
    writeReply:async(stepFolder,packetFolder,name,text)=>{if(name!=='RECEIPT.json'&&name!=='REFUSAL.json') throw new Outside();return write(['outbox',step(stepFolder),packet(packetFolder)],name,text);},
    listRequests:async()=>list(['requests']),
    openRequest:async(name,limit)=>open(['requests'],named(name,NAMES.request),limit),
    removeRequest:async name=>{const file=named(name,NAMES.request),folder=dir(['requests']);if(folder&&found(path.join(folder,file))?.isFile()) fs.rmSync(path.join(folder,file),{force:true});},
    writeAnswer:async(name,text)=>write(['requests'],named(name,NAMES.answer),text),
    listReadings:async()=>list(['accounts']),
    openReading:async(name,limit)=>open(['accounts'],named(name,NAMES.reading),limit),
    // The acknowledgements the session's tool leaves. They are listed and read, and nothing is ever written or removed there.
    listSeen:async()=>list(['seen'],5000),
    openSeen:async(name,limit)=>open(['seen'],named(name,NAMES.seen),limit),
    // The one file the spend guard's hook keeps for the relay. Its log beside it is never opened, and nothing is written under guard.
    openGuardState:async limit=>open(['guard'],'STATE.json',limit),
    // The questions a session left for the owner. They are listed and read, and nothing is ever written or removed there.
    listAsks:async()=>list(['asks']),
    openAsk:async(name,limit)=>open(['asks'],named(name,NAMES.ask),limit),
  };
}
