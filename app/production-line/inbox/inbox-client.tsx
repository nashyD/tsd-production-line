'use client';
/* Links are plain anchors: full document navigation rechecks sign-in and avoids the deployed Vinext RSC prefetch failure. */
/* eslint-disable @next/next/no-img-element */
import {useCallback,useEffect,useRef,useState} from 'react';
import {Mark,MarkArt,Glyph,LOOK,cellLabel,tabTitle} from '../stage-rail';
import {plainText,STEP_ID,type RailLook,type Tier} from '../../../lib/production-line/gate';
import AccountSummary from '../account-summary';
import MobileReview from '../mobile-review';
import {accountEmail,balanceStatus,checkedAt,balanceSentence} from '../../../lib/production-line/account-summary';
import {meterFor,meterClock,meterSentence,resetShort,DEFAULT_ACCOUNTS,type Credits,type MeterRow,type Reading} from '../../../lib/production-line/accounts';
import {shownAmount} from '../../../lib/production-line/spend';
import {addressFor,readLastDecision,deliveryLine,relayQuiet,relaySilentSince,RELAY_NOTE_MS,type Progress} from '../../../lib/production-line/pending-save';
import {readRelayBeat,relayBeatWords} from '../relay/relay-folder';
import AccountsSheet,{openCommercial} from './accounts-sheet';
import AskCard,{readAsks,openAsks,askStep,type Ask} from '../ask-card';
import {guardView} from '../guard-card';
import {saveInboxAsk} from './ask-save';
import type {Refused,SaveRequest} from '../../../lib/production-line/pending-save';
import {handoffsReady,type HandoffMemo,type HandoffReady} from './handoff-ready';
import {answeredBuild,newerBuild,mayReload,typedOnPage,UPDATED_WORDS,RELOAD_LOOK_MS} from '../release-watch';
import {DATABASE_BLOCKED,DATABASE_BLOCKED_CODE} from '../../../lib/production-line/database-words';
import {RegistrationCard,readRegistrations,type InboxRegistration} from './registration-card';
import {newEventId} from '../../../lib/production-line/rollout';

// What re-opened approvals the Keep card lists: a new voice beneath clips, a re-approved scene or animatic above stills (2026-10-20), or both.
const keepStills=(items:readonly {step:string}[])=>items.filter(item=>item.step.endsWith(':reference')).length;
const keepLead=(items:readonly {step:string}[])=>{const s=keepStills(items);return !s?'A new voice re-opened':s===items.length?'A re-approved scene or animatic re-opened':'A re-approved voice, scene or animatic re-opened';};
const keepNoun=(items:readonly {step:string}[],many:boolean)=>{const s=keepStills(items);return !s?(many?'clips':'clip'):s===items.length?(many?'stills':'still'):(many?'files':'file');};
// The home page: what waits on him across every commercial. File and card rows link to review. A question is answered only by his own tap, with the same durable recovery marker as the review page. It also saves a balance he types in the accounts sheet. Everything a session or an import wrote reaches this
// screen as plain text in a text node.
export const REFRESH_MS=15000,RELAY_LIVE_MS=150000,FOLDER_LOOK_MS=60000;
// cost and opens: what a session reported for a file it placed. The charge of its job, and the quote of the one job it says approving opens. Each is a figure with its unit.
export type Waiting={kind?:'card';card_id?:string;step_id:string;title:string;version_id:string;number:number;tier:Tier;since:string|null;cost?:string;opens?:string;framing_exception?:true;framing_kind?:'placement_difference'};
export type RelaySeen={last_seen:string|null;last_carried:string|null};
// The private file route is addressed by the file's own ID. The read gives that address ready-made as url, and the ID beside it.
// A poster that carries neither cannot be shown.
export type Poster={version_id:string;mime:string;asset_id:string|null;url:string|null};
// figures: what the bar of the review page shows for the commercial, worked out on the Site: credits spent, kept and sent back, each an exact amount or not known,
// and how many decided files there are and how many of them passed first time. last_decision: the newest decision that stands, with how far it has got on its way
// to the session. Both are left out when the read does not carry them, and the card then says nothing of either.
export type Figures={spent:Credits|null;kept:Credits|null;sent_back:Credits|null;decided:number;first:number};
export type Decided={step_id:string;decision:'approved'|'changes_requested';at:number;progress:Progress};
// relay is left out when the read says nothing about a relay, and null when the Site has heard from no relay for the commercial.
// unread: the Site could not work this commercial's record out this time, so it gave its name and stage and no figures.
// frames is there for a commercial at review: whether it has moved to Frames, the revision it was read at and how many shots it has.
// keep is there where a new voice re-opened clips whose files he approved: the revision read and the clips one tap keeps.
export type Commercial={delivered?:true;lead?:{person_id:string;name:string};keep?:{revision:number;items:{step:string;version_id:string;title:string}[]};frames?:{moved:boolean;revision:number;shots:number};project_id:string;title:string;stage:string;waiting:Waiting[];waiting_count:number;asks?:Ask[];asks_open?:number;guard?:unknown;shots_done:number;shots_total:number;with_producer:number;rail:{id:string;look:RailLook}[];poster:Poster|null;holds:number;relay?:RelaySeen|null;unread?:true;figures?:Figures;last_decision?:Decided};
// registrations: new commercials drafted on his words that wait on his Approve. Only there when one waits.
export type Overview={server_time:string;account_readings:Reading[];commercials:Commercial[];unverified:boolean;registrations?:InboxRegistration[]};

type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v),obj=(v:unknown):Obj=>isObj(v)?v:{},arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[],has=(o:object,key:string)=>Object.prototype.hasOwnProperty.call(o,key);
const words=(v:unknown,max:number)=>typeof v==='string'?plainText(v,max).trim():'',count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:0,time=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))?v:null;
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/,tierOf=(v:unknown):Tier=>v==='draft'||v==='final'?v:null,lookOf=(v:unknown):RailLook=>typeof v==='string'&&has(LOOK,v)?v as RailLook:'locked';
const readRelay=(o:Obj):{relay?:RelaySeen|null}=>!has(o,'relay')?{}:{relay:isObj(o.relay)?{last_seen:time(o.relay.last_seen),last_carried:time(o.relay.last_carried)}:null};
// A figure is taken only as the Site writes one: digits, then its unit. Anything else is left out whole, so a cost is never cut short and never shown without its unit.
const FIGURE=/^\d[\d,]*(\.\d+)? [A-Z][A-Z0-9_]{1,19}$/,figure=(v:unknown)=>typeof v==='string'&&v.length<=40&&FIGURE.test(v)?v:'';
const API='/api/production-line?';
// An amount is an exact whole number of minor units at a scale. Anything else is not known, and what is not known is never drawn.
const amount=(v:unknown):Credits|null=>{const a=obj(v),minor=a.amount_minor,scale=a.scale;return typeof minor==='number'&&Number.isSafeInteger(minor)&&minor>=0&&typeof scale==='number'&&Number.isInteger(scale)&&scale>=0&&scale<=6?{amount_minor:minor,scale}:null;};
// The figures as the rule gives them: {credits: {spent, kept, sent_back}, first_pass: [{decided, approved_first}]}. The rate is counted across every stage, from rows that add up.
function readFigures(raw:unknown):Figures|null{
 if(!isObj(raw))return null;const credits=obj(raw.credits);let decided=0,first=0;
 for(const item of arr(raw.first_pass).slice(0,20)){const row=obj(item),all=row.decided,passed=row.approved_first;if(typeof all==='number'&&typeof passed==='number'&&Number.isSafeInteger(all)&&Number.isSafeInteger(passed)&&passed>=0&&all>=passed){decided+=all;first+=passed;}}
 return {spent:amount(credits.spent),kept:amount(credits.kept),sent_back:amount(credits.sent_back),decided,first};
}
// The address of a poster is taken from the read only when it is this Site's own file read for this same commercial, by one plain ID.
const fileRead=(projectId:string,url:unknown):string|null=>{const own=API+'project_id='+encodeURIComponent(projectId)+'&';return typeof url==='string'&&url.startsWith(own)&&/^(asset_id|version_id)=[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/.test(url.slice(own.length))?url:null;};

// THE READ. GET /api/production-line?overview=1, taken field by field. A field the read does not carry gets the value that shows
// nothing, so a build that is older or newer than this page never takes it down. A commercial with no usable ID is left out.
function readCommercial(raw:unknown):Commercial|null{
 const c=obj(raw),project_id=typeof c.project_id==='string'&&ID.test(c.project_id)?c.project_id:'';if(!project_id)return null;
 const waiting=arr(c.waiting).flatMap((item):Waiting[]=>{
  const w=obj(item);if(typeof w.step_id!=='string'||!STEP_ID.test(w.step_id))return [];
  if(w.kind==='card')return typeof w.card_id==='string'&&ID.test(w.card_id)?[{kind:'card',card_id:w.card_id,step_id:w.step_id,title:words(w.title,400),version_id:'',number:count(w.number),tier:null,since:time(w.since),opens:words(w.opens,200)}]:[];
  const cost=figure(w.cost),opens=figure(w.opens);return typeof w.version_id==='string'&&ID.test(w.version_id)?[{step_id:w.step_id,title:words(w.title,400),version_id:w.version_id,number:count(w.number),tier:tierOf(w.tier),since:time(w.since),...(cost?{cost}:{}),...(opens?{opens}:{}),...(w.framing_exception===true?{framing_exception:true as const}:{}),...(w.framing_exception===true&&w.framing_kind==='placement_difference'?{framing_kind:'placement_difference' as const}:{})}]:[];
 }).slice(0,200);
 const shown=obj(c.poster),poster=typeof shown.version_id==='string'&&ID.test(shown.version_id)&&typeof shown.mime==='string'?{version_id:shown.version_id,mime:shown.mime.slice(0,120),asset_id:typeof shown.asset_id==='string'&&ID.test(shown.asset_id)?shown.asset_id:null,url:fileRead(project_id,shown.url)}:null;
 const rail=arr(c.rail).flatMap(item=>{const cell=obj(item);return typeof cell.id==='string'&&STEP_ID.test(cell.id)?[{id:cell.id,look:lookOf(cell.look)}]:[];}).slice(0,200);
 const k=obj(c.keep),keep=Number.isSafeInteger(k.revision)&&(k.revision as number)>=0?{revision:k.revision as number,items:arr(k.items).flatMap(item=>{const o=obj(item);return typeof o.step==='string'&&STEP_ID.test(o.step)&&typeof o.version_id==='string'&&o.version_id.length>0&&o.version_id.length<=120?[{step:o.step,version_id:o.version_id,title:words(o.title,200)||o.step}]:[];}).slice(0,120)}:null;
 const figures=readFigures(c.figures),last=readLastDecision(c.last_decision),f=obj(c.frames),frames=typeof f.moved==='boolean'&&Number.isSafeInteger(f.revision)&&(f.revision as number)>=0?{moved:f.moved,revision:f.revision as number,shots:count(f.shots)}:null;
 const l=obj(c.lead),lead=typeof l.person_id==='string'&&l.person_id.startsWith('tsdpl-person:')&&l.person_id.length<=220?{person_id:l.person_id,name:words(l.name,80)||l.person_id}:null;
 return {...(lead?{lead}:{}),...(keep&&keep.items.length?{keep}:{}),...(frames?{frames}:{}),project_id,title:words(c.title,200)||project_id,asks:openAsks(readAsks(c.asks)),asks_open:count(c.asks_open),...(has(c,'guard')?{guard:c.guard}:{}),stage:typeof c.stage==='string'?c.stage.slice(0,20):'',waiting,waiting_count:Math.max(count(c.waiting_count),waiting.length),shots_done:count(c.shots_done),shots_total:count(c.shots_total),with_producer:count(c.with_producer),rail,poster,holds:count(c.holds),...readRelay(c),...(c.unread===true?{unread:true as const}:{}),...(c.delivered===true?{delivered:true as const}:{}),...(figures?{figures}:{}),...(last?{last_decision:last}:{})};
}
export function readOverview(raw:unknown):Overview|null{
 if(!isObj(raw)||!Array.isArray(raw.commercials))return null;
 const registrations=readRegistrations(raw.registrations);
 return {server_time:time(raw.server_time)||'',account_readings:arr(raw.account_readings) as Reading[],commercials:raw.commercials.flatMap(item=>readCommercial(item)||[]).slice(0,40),unverified:raw.unverified===true||raw.commercials.some(item=>obj(item).unverified===true),...(registrations.length?{registrations}:{})};
}

// build: the build that answered, where the answer named one (release-watch.ts). updated: it is newer than this page's own.
type Answer={status:number;json:unknown;build?:string|null};
export type Loaded=({ok:true;overview:Overview}|{ok:false;problem:'signed_out'|'offline'|'blocked'})&{updated?:true};
async function ask(path:string):Promise<Answer>{
 try{
  // Redirects are never followed: a signed-out read is reported as signed out.
  const response=await fetch(path,{cache:'no-store',credentials:'same-origin',redirect:'manual'});
  if(response.type==='opaqueredirect')return {status:401,json:null};
  let parsed:unknown=null;try{parsed=await response.json();}catch{/* An answer that is not JSON is reported by its status. */}
  return {status:response.status,json:parsed,build:answeredBuild(response)};
 }catch{return {status:0,json:null};}
}
// One read. An answer this page cannot read is treated as no answer: it keeps what it last read and says it could not check.
export async function loadOverview(get:(path:string)=>Promise<Answer>=ask):Promise<Loaded>{
 const first=await get(API+'overview=1'),updated=newerBuild(first.build)?{updated:true as const}:{};
 if(first.status===401)return {ok:false,problem:'signed_out',...updated};
 // A database whose plan is used up refuses every read. The page says so in the Site's words, in place of offline.
 if(first.status===503&&isObj(first.json)&&first.json.code===DATABASE_BLOCKED_CODE)return {ok:false,problem:'blocked',...updated};
 const overview=first.status===200?readOverview(first.json):null;
 return overview?{ok:true,overview,...updated}:{ok:false,problem:'offline',...updated};
}

// THE WORDS.
export const headlineWords=(waiting:number)=>waiting===0?'Nothing waits on you':waiting===1?'1 thing waits on you':waiting+' things wait on you';
export function waited(ms:number):string{const minutes=Math.floor(Math.max(0,ms)/60000),hours=Math.floor(minutes/60);return minutes<1?'less than a minute':minutes<60?minutes+' min':hours<48?hours+' h':Math.floor(hours/24)+' d';}
// "Shot 2 · Reference": a shot is named by its place in the bar, as the review page names it.
export function stepName(stepId:string,rail:{id:string}[]):string{
 const cut=stepId.indexOf(':');if(cut<0)return cellLabel({id:stepId,title:stepId});
 const shots=[...new Set(rail.filter(cell=>cell.id.includes(':')).map(cell=>cell.id.slice(0,cell.id.indexOf(':'))))],number=shots.indexOf(stepId.slice(0,cut))+1;
 return 'Shot'+(number?' '+number:'')+' · '+(stepId.endsWith(':clip')?'Clip':stepId.endsWith(':frame')?'3D frame':'Reference');
}
const TIER:Record<string,string>={draft:'480p draft',final:'1080p final'};
export const stageWords=(stage:string)=>stage==='intake'?'Evidence intake · review is not open':stage==='disabled'?'Not enabled':'Not open for review';
// What he can do at a commercial that is not in review, in one plain line.
export const DELIVERED_WORDS='Delivered. Read only: open it to read every step, file, note and decision.';
export const quietWords=(stage:string,delivered=false)=>delivered?DELIVERED_WORDS:stage==='intake'?'At evidence intake. Open it to move it to review.':stage==='disabled'?'Not enabled. Open it to move it to evidence intake.':'Not open for review.';
// A commercial the Site could not work out this time. Nothing is known about what waits there, so nothing is said about it but that.
export const UNREAD='Could not be read just now';
export type Said={moving:boolean;text:string};
// What the Site last heard from a commercial's relay. Nothing is said for a relay that has never checked in.
export function relayWords(relay:RelaySeen|null|undefined,now:number):Said|null{
 const seen=relay?.last_seen?Date.parse(relay.last_seen):NaN;if(!Number.isFinite(seen))return null;
 return now-seen<=RELAY_LIVE_MS?{moving:true,text:'Relay seen '+waited(now-seen)+' ago'}:{moving:false,text:'No relay · last seen '+waited(now-seen)+' ago'};
}
// What a tile says under its number: a caution when the number may no longer be true, and otherwise when the account resets.
export function tileNote(row:MeterRow):{care:boolean;glyph:string;text:string}{
 if(row.no_reading)return {care:false,glyph:'',text:resetShort(row)};
 if(row.reset_passed)return {care:true,glyph:'caution',text:'Read before the reset'};
 if(row.freshness==='old'||row.freshness==='stale')return {care:true,glyph:'clock',text:'Old reading · '+row.age_short};
 return {care:false,glyph:'',text:resetShort(row)};
}
// A relay window in this same browser leaves a note each turn. The page looks for it wherever the Site has heard nothing from that commercial's relay,
// which is also what the Site answers before the table that keeps the heartbeat exists. What the Site has heard comes first, so a phone and the Mac agree.
export function ownBeats(commercials:readonly Commercial[],read:(projectId:string)=>Said|null):Record<string,Said>{
 return Object.fromEntries(commercials.flatMap(c=>{const said=c.stage!=='disabled'&&!c.relay?.last_seen?read(c.project_id):null;return said?[[c.project_id,said] as const]:[];}));
}
// The figures in one line, as the bar of the review page says them: "Spent 27.5 HF · kept 22 · sent back 5.5 · 5 of 8 passed first time". Each amount is the one
// stored, written by the spend rule's own shownAmount as the bar writes it. A figure that is not known is left out. With no spend on record nothing is said of credits, and what was kept or sent back when that
// came to nothing is said as none. The rate is said once three files have been decided.
export function figuresWords(f:Figures|null|undefined):string{
 if(!f)return '';const parts:string[]=[],some=(a:Credits|null):a is Credits=>!!a&&a.amount_minor>0;
 if(some(f.spent)){parts.push('Spent '+shownAmount(f.spent)+' HF');if(f.kept)parts.push(some(f.kept)?'kept '+shownAmount(f.kept):'kept none');if(f.sent_back)parts.push(some(f.sent_back)?'sent back '+shownAmount(f.sent_back):'none sent back');}
 if(f.decided>=3)parts.push((f.first||'none')+' of '+f.decided+' passed first time');
 return parts.join(' · ');
}
export const relayAddress=(projectId:string)=>'/production-line/relay?project_id='+encodeURIComponent(projectId),importAddress=(projectId:string)=>'/production-line/import?project_id='+encodeURIComponent(projectId);

// THE VIEW. Plain values worked out from the overview and the clock, so the screen can be drawn and checked without a browser.
type Cell={id:string;look:RailLook};
export type Row={ask?:true;key:string;href:string;name:string;label:string;sub:string;age:string;at:number|null};
// figures: the one line of figures, or empty. delivery: where the newest decision has got to, as a caution when nothing is carrying it.
export type Card={project_id:string;title:string;href:string;count:number;rows:Row[];asks:Ask[];guard:string;more:number;sub:string;figures:string;delivery:{text:string;care:boolean}|null;next:string;rail:{lead:Cell[];shots:Cell[][];tail:Cell[]};poster:{src:string;video:boolean}|null;has_poster:boolean;holds:number;relay:Said|null;relay_href:string;unread:boolean;setup:boolean};
// A commercial that is not in review: where it stands, what he can do there, and the pages that do it. import_href is empty for a closed commercial, which takes nothing.
export type Quiet={project_id:string;title:string;href:string;words:string;import_href:string;relay_href:string;relay:Said|null;unread:boolean};
export type ReadyRow={project_id:string;href:string;words:string;sub:string};
export type View={loaded:boolean;count:number;headline:string;lede:string;tab:string;cards:Card[];quiet:Quiet[];handoffs:ReadyRow[];first:Row|null;button:{words:string;sub:string}|null;meters:MeterRow[];relay:{moving:boolean;lead:string;rest:string}|null;unverified:boolean};
const LEAD=['script','scene','voice','animatic'],PRODUCERS:RailLook[]=['with_producer','changes_requested','draft_approved','blocked'],order=(a:number|null,b:number|null)=>a===b?0:a===null?1:b===null?-1:a-b;
// served: the Site's own time of this read. What the Site stamped is measured against it, so the clock of the phone plays no part.
function cardOf(c:Commercial,now:number,beat:Said|null,served:string):Card{
 const rows=c.waiting.map((item):Row=>{
  const label=stepName(item.step_id,c.rail),at=item.since?Date.parse(item.since):null;
  // Keep the shot title visible beside reported cost and what approving it opens, so the exact waiting file can be found by name.
  const figures=[item.cost||'',item.opens?'opens '+item.opens:''].filter(Boolean).join(' · ');
  return {key:c.project_id+'|'+item.step_id+'|'+(item.card_id||item.version_id),href:addressFor({project_id:c.project_id,step:item.step_id,...(item.kind==='card'?{}:{version:item.version_id})}),name:label+' · '+(item.kind==='card'?'Card v'+item.number:item.tier?TIER[item.tier]:'v'+item.number),label,sub:[item.framing_exception?'Framing exception · '+(item.framing_kind==='placement_difference'?'placement differs from the guide':'tighter than the guide'):'',item.title&&item.title.toLowerCase()!==label.toLowerCase()?item.title:'',figures].filter(Boolean).join(' · '),age:at===null?'':now-at<60000?'now':waited(now-at),at};
 });
 // Nothing is with the producer while the commercial takes no file from a session: the Site answers 0 then, and no next step is named from the bar alone.
 const asks=c.asks||[],questionRows:Row[]=asks.map(a=>({ask:true,key:c.project_id+'|ask|'+a.ask_id,href:addressFor({project_id:c.project_id,step:askStep(a,c.rail)}),name:a.question,label:'Question from '+(a.session||'the session'),sub:'',age:'',at:time(a.created_at)?Date.parse(a.created_at):null}));
 const fileCount=Math.max(c.waiting_count,rows.length),total=fileCount+Math.max(c.asks_open||0,asks.length),held=c.with_producer?c.with_producer+' with the producer':'',next=c.with_producer?c.rail.find(cell=>PRODUCERS.includes(cell.look)):undefined;
 // The compact rail is the bar in small: the early steps, one column per shot with its reference over its clip, then the finish.
 const shots=new Map<string,Cell[]>();for(const cell of c.rail)if(cell.id.includes(':')){const shot=cell.id.slice(0,cell.id.indexOf(':'));shots.set(shot,[...(shots.get(shot)||[]),cell]);}
 const drawn={lead:c.rail.filter(cell=>LEAD.includes(cell.id)),shots:[...shots.values()].map(pair=>[...pair].sort((a,b)=>Number(a.id.endsWith(':clip'))-Number(b.id.endsWith(':clip')))),tail:c.rail.filter(cell=>!LEAD.includes(cell.id)&&!cell.id.includes(':'))};
 // The address the read gives is used as it is. A read that gives the file's ID alone is addressed by that ID.
 const src=c.poster&&/^(image|video)\//.test(c.poster.mime)?c.poster.url||(c.poster.asset_id?API+'project_id='+encodeURIComponent(c.project_id)+'&asset_id='+encodeURIComponent(c.poster.asset_id):''):'';
 // Where the newest decision has got to, in the review page's own words. The relay is quiet by the same rule as there; a relay window running in this browser is alive.
 // A Site that sends this line notes its relay at the pace of this release. Where the read does not show the decision was left behind, it is called undelivered
 // only when the Site has heard from no relay since it was saved.
 const last=c.unread?undefined:c.last_decision,went=last?deliveryLine(last.progress,!beat?.moving&&relayQuiet(c.relay,served,null,now,RELAY_NOTE_MS),Date.parse(served),relaySilentSince(c.relay,last.at,RELAY_NOTE_MS)):null;
 return {project_id:c.project_id,title:c.title,href:addressFor({project_id:c.project_id}),count:total,rows:[...rows,...questionRows],asks,guard:c.guard===undefined?'':guardView(c.guard,c.relay,served).short,more:total-rows.length-asks.length,figures:c.unread?'':figuresWords(c.figures),delivery:last&&went?{text:stepName(last.step_id,c.rail)+(last.decision==='approved'?' approved':' sent back')+' · '+went.text,care:went.state==='closed'}:null,sub:c.unread?UNREAD:c.shots_total?c.shots_done+' of '+c.shots_total+' shots done'+(held?' · '+held:''):held||'No shot list yet',next:next?stepName(next.id,c.rail):'',rail:drawn,poster:src?{src,video:c.poster!.mime.startsWith('video/')}:null,has_poster:!!c.poster,holds:c.holds,relay:relayWords(c.relay,now)||beat,relay_href:relayAddress(c.project_id),unread:c.unread===true,
  // With no shot list a commercial in review takes no file from a session: its gate reads as set-up until the owner and the shot list are saved.
  setup:!c.unread&&c.shots_total===0&&c.with_producer===0};
}
export function inboxView(overview:Overview|null,now:number,beats:Record<string,Said>={},ready:readonly HandoffReady[]=[]):View{
 const all=overview?.commercials||[],oldestOf=(card:Card)=>card.rows.reduce<number|null>((at,row)=>order(row.at,at)<0?row.at:at,null);
 // What waits comes first, oldest first. Then what could not be checked. Then what is known to have nothing waiting.
 const cards=all.filter(c=>c.stage==='review').map(c=>cardOf(c,now,beats[c.project_id]||null,overview?.server_time||new Date(now).toISOString())).sort((a,b)=>Number(b.count>0)-Number(a.count>0)||Number(b.unread)-Number(a.unread)||order(oldestOf(a),oldestOf(b)));
 const rows=cards.flatMap(card=>card.rows),count=cards.reduce((sum,card)=>sum+card.count,0)+(overview?.registrations?.length||0),first=[...rows].sort((a,b)=>order(a.at,b.at))[0]||null,producer=all.filter(c=>c.stage==='review').reduce((sum,c)=>sum+c.with_producer,0);
 // The top bar: a relay that has stopped is named first. One that runs and waits for its window to be in front is never called no relay.
 const known=cards.filter(card=>card.relay),still=known.filter(card=>!card.relay?.moving),down=still.filter(card=>card.relay?.text.startsWith('No relay')),asks=still.filter(card=>!down.includes(card)),named=(list:Card[])=>' · '+list[0].title+(list.length>1?' and '+(list.length-1)+' more':'');
 // A commercial that could not be read is named before anything is called nothing, and a count that may be short is never passed off as a whole one:
 // the heading and the browser tab both say so.
 const lost=all.filter(c=>c.unread),who=lost.length===1?lost[0].title:lost.length+' commercials';
 // Which commercial holds the oldest, said only when more than one has something waiting.
 const holder=first&&cards.filter(card=>card.count>0).length>1?cards.find(card=>card.rows.includes(first)):undefined;
 return {loaded:!!overview,count,headline:!overview?'Checking what waits on you':!lost.length?headlineWords(count):count?headlineWords(count)+', and '+who+' could not be checked':'Could not check '+who,
  lede:!overview?'':count&&first&&first.at!==null?'The oldest has waited '+waited(now-first.at)+(holder?', in '+holder.title:'')+'.':count?'':lost.length?(lost.length===1?'It':'They')+' could not be read just now, so what waits there is not known.':!all.length?'No commercial is listed for this account.':producer?(producer===1?'1 step is':producer+' steps are')+' with the producer.':'',
  tab:!overview?tabTitle(0,'Waiting on you'):lost.length?'('+(count?count+'+':'?')+') '+tabTitle(0,'Waiting on you'):count?tabTitle(count,'Waiting on you'):tabTitle(0,'Nothing waiting'),cards,
  quiet:all.filter(c=>c.stage!=='review').map(c=>({project_id:c.project_id,title:c.title,href:addressFor({project_id:c.project_id}),words:c.unread?UNREAD+'. Open it to check.':quietWords(c.stage,c.delivered===true),import_href:c.stage==='intake'&&!c.delivered?importAddress(c.project_id):'',relay_href:c.stage==='intake'&&!c.delivered?relayAddress(c.project_id):'',relay:c.stage==='intake'&&!c.delivered?relayWords(c.relay,now)||beats[c.project_id]||null:null,unread:c.unread===true})),
  // A hand-off is offered only for a commercial that is open right now. The words are the import page's own: so many items to record.
  handoffs:ready.flatMap((found):ReadyRow[]=>{const c=all.find(one=>one.project_id===found.project_id&&!one.delivered&&(one.stage==='intake'||one.stage==='review'));return c&&found.handoffs>0&&found.record>0?[{project_id:c.project_id,href:importAddress(c.project_id),words:found.handoffs===1?'A hand-off is ready':found.handoffs+' hand-offs are ready',sub:found.record+(found.record===1?' item':' items')+' to record for '+c.title}]:[];}),
  first,button:first?count===1?{words:'Review it',sub:first.label}:{words:'Review all '+count,sub:'starts with '+first.label}:null,
  meters:meterFor(DEFAULT_ACCOUNTS,overview?.account_readings||[],now),
  relay:!known.length?null:down.length?{moving:false,lead:'No relay',rest:named(down)}:asks.length?{moving:false,lead:'Relay window needed',rest:named(asks)}:{moving:true,lead:known.length===1?'Relay on':'Relays on',rest:known.length===1?'':' · '+known.length+' commercials'},unverified:!!overview?.unverified};
}

// THE SCREEN.
function Thumb({card}:{card:Card}){
 const [failed,setFailed]=useState(''),poster=card.poster,drawn=useRef<HTMLImageElement|HTMLVideoElement|null>(null),src=poster?.src||'';
 // The first paint comes from the server, so a picture can fail before this screen is there to hear it. It is looked at once, when the screen takes over.
 useEffect(()=>{const node=drawn.current;if(!node||!src)return;const broken=node instanceof HTMLImageElement?node.complete&&!node.naturalWidth:!!node.error;if(broken)queueMicrotask(()=>setFailed(src));},[src]);
 if(!poster||failed===poster.src)return <span className="lg-thumb lg-thumb--none"><span>{card.has_poster||card.unread?'No preview':'No frames yet'}</span></span>;
 return <span className="lg-thumb">{poster.video?<video ref={node=>{drawn.current=node;}} src={poster.src+'#t=0.1'} muted playsInline preload="metadata" aria-label={'Latest frame from '+card.title} onError={()=>setFailed(poster.src)}/>:<img ref={node=>{drawn.current=node;}} src={poster.src} alt={'Latest frame from '+card.title} decoding="async" onError={()=>setFailed(poster.src)}/>}</span>;
}
// The link to a commercial's relay window. It says what was last heard from that relay, and says nothing about one that has never checked in.
// Each commercial's relay opens in a window of its own, so opening one never takes another's window away from it.
function RelayLink({projectId,title,href,relay}:{projectId:string;title:string;href:string;relay:Said|null}){
 return relay?<a className={'lg-relay inbox-relay'+(relay.moving?'':' is-down')} href={href} target={'tsdpl-relay-'+projectId} aria-label={relay.text+'. Open the relay window for '+title}>{relay.text}</a>
  :<a className="lg-link inbox-relay" href={href} target={'tsdpl-relay-'+projectId} aria-label={'Open the relay window for '+title}>Open its relay window</a>;
}
// ready: the commercials whose remembered hand-off folder holds something to record. sheet: the accounts sheet is open.
// moving: the commercials still being moved to Frames by his one tap, and moveNotice what that tap came to.
export type ScreenState={registering?:string;registerNotice?:string;keeping?:string;keepNotice?:string;moving?:boolean;moveNotice?:string;overview:Overview|null;now:number;problem:''|'signed_out'|'offline'|'blocked';checked:number|null;beats:Record<string,Said>;ready?:readonly HandoffReady[];sheet?:boolean;askBusy?:string;askRefused?:Refused|null;askRecovery?:{project:string;text:string}|null;askNotice?:string};
export type ScreenActions={decideRegistration?(r:InboxRegistration,decision:'approved'|'changes_requested',lines?:string[]):Promise<void>;keep?(projectId:string):Promise<void>;moveAll?():Promise<void>;openAccounts():void;closeAccounts():void;saved(readings:Reading[],serverTime:string|null):void;answerAsk?(projectId:string,payload:Record<string,unknown>,success:string):Promise<unknown>};
const clock=(ms:number)=>new Date(ms).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'});
// person: the id of a person the owner lists, who works only on the commercials the owner made him the lead of; null for the owner himself.
// updated: a newer build of the Production Line is live, and the page says so until it reloads itself (release-watch.ts).
export function InboxScreen({state,actions,person=null,updated=false}:{state:ScreenState;actions?:ScreenActions;person?:string|null;updated?:boolean}){
 const leadOf=(id:string)=>state.overview?.commercials.find(c=>c.project_id===id)?.lead||null,mine=(id:string)=>!person||leadOf(id)?.person_id===person;
 const led=person?(state.overview?.commercials||[]).filter(c=>c.lead?.person_id===person).length:0;
 const view=inboxView(state.overview,meterClock(state.now,state.overview?.server_time),state.beats,state.ready),relay=view.relay;
 return <div className="line-app line-refined lg inbox-page">
  <div className="lg-ambient" aria-hidden="true"/>
  <header className="lg-top"><nav className="lg-rail lg-rail--home lg-glass" aria-label="Production Line">
   <div className="lg-rail-id"><span className="lg-switch lg-switch--plain"><span>Production Line</span></span></div>
   <div className="lg-rail-side">{relay&&<span className={'lg-relay'+(relay.moving?'':' is-down')} role="status" title={relay.lead+relay.rest}><span className="lg-relay-t">{relay.lead}{relay.rest&&<span className="lg-word">{relay.rest}</span>}</span></span>}</div>
  </nav></header>
  <main className="lg-main">
   <div className="lg-headrow"><div className="lg-pagehead"><h1 className="lg-h1">{view.headline}</h1>{view.lede&&<p className="lg-lede">{view.lede}</p>}</div>
    {view.handoffs.length>0&&<div className="inbox-handoffs">{view.handoffs.map(row=><a className="lg-rowlink" href={row.href} key={row.project_id}><Glyph name="layers"/><span><b>{row.words}</b><small>{row.sub}</small></span><Glyph name="next"/></a>)}</div>}
   </div>
   {person&&<div className="lg-banner is-info" role="status"><Glyph name="caution"/><span>{led?<><b>You lead {led===1?'1 commercial':led+' commercials'} here.</b> The others are view only for you; the owner makes every decision there.</>:<><b>View only.</b> The owner has not made you the lead of a commercial yet. Open any of them to read it.</>}</span></div>}
   {updated&&<div className="lg-banner is-info" role="status"><Glyph name="caution"/><span>{UPDATED_WORDS}</span><button type="button" className="lg-btn lg-btn--sm" onClick={()=>window.location.reload()}><span className="lg-btn-t"><span>Reload now</span></span></button></div>}
   {state.problem==='signed_out'&&<div className="lg-banner" role="alert"><Glyph name="caution"/><span><b>Signed out.</b> Reload this page and sign in to see what waits on you.</span><a className="lg-btn lg-btn--sm" href="/production-line/inbox"><span className="lg-btn-t"><span>Reload</span></span></a></div>}
   {state.problem==='blocked'&&<div className="lg-banner" role="alert"><Glyph name="caution"/><span><b>The database is blocked.</b> {DATABASE_BLOCKED}{view.loaded&&state.checked?' Showing what was read at '+clock(state.checked)+'.':''} It checks again every 15 seconds.</span></div>}
   {state.problem==='offline'&&<div className="lg-banner" role="status"><Glyph name="caution"/><span><b>{view.loaded?'Offline.':'This page could not check just now.'}</b> {view.loaded&&state.checked?'Showing what was read at '+clock(state.checked)+'. It checks again every 15 seconds.':'It checks again every 15 seconds.'}</span></div>}
   {state.askNotice&&<p className="lg-banner" role="status">{state.askNotice}</p>}
   {state.moveNotice&&<p className="lg-banner" role="status">{state.moveNotice}</p>}
   {/* FRAMES: every commercial at review that still has Scene and Animatic moves with one tap. */}
   {unmoved(state.overview).length>0&&<section className="lg-card inbox-frames" aria-label="Move to Frames"><p className="lg-card-k"><Glyph name="layers"/>Frames</p>
    <p className="lg-sub">{unmoved(state.overview).length===1?'1 commercial still has':unmoved(state.overview).length+' commercials still have'} Scene and Animatic videos. Moving gives every shot its 3D frame beside its still. Every still keeps its state and every approval stays.</p>
    <button type="button" className="lg-btn lg-btn--sm" disabled={!actions?.moveAll||!!person||!!state.problem||!!state.moving} onClick={()=>{void actions?.moveAll?.();}}><span className="lg-btn-t"><span>{state.moving?'Moving…':unmoved(state.overview).length===1?'Move it to Frames':'Move all '+unmoved(state.overview).length+' to Frames'}</span></span></button></section>}
   {state.registerNotice&&<p className="lg-banner" role="status">{state.registerNotice}</p>}
   {/* NEW COMMERCIALS: each goes on the line only on his own tap here. A person the owner lists sees them and cannot decide. */}
   {(state.overview?.registrations||[]).map(r=><RegistrationCard key={r.project_id+':'+r.version} r={r} blocked={!actions?.decideRegistration||!!person||!!state.problem||(!!state.registering&&state.registering!==r.project_id)} busy={state.registering===r.project_id} onDecide={(decision,lines)=>{void actions?.decideRegistration?.(r,decision,lines);}}/>)}
   {state.keepNotice&&<p className="lg-banner" role="status">{state.keepNotice}</p>}
   {/* KEEP APPROVALS: where a new voice re-opened clips whose files he approved, the same one tap as on the commercial's own page. */}
   {keepable(state.overview).map(c=>{const n=c.keep!.items.length,names=c.keep!.items.slice(0,4).map(item=>item.title).join(', ')+(n>4?' and '+(n-4)+' more':'');
    return <section className="lg-card inbox-keep" key={'keep-'+c.project_id} aria-label={'Keep approvals · '+c.title}><p className="lg-card-k"><Glyph name="check"/>Keep approvals · {c.title}</p>
     <p className="lg-sub">{keepLead(c.keep!.items)} {n===1?'1 '+keepNoun(c.keep!.items,false):n+' '+keepNoun(c.keep!.items,true)} whose files you approved: {names}. One tap keeps {n===1?'it':'them'} as you gave {n===1?'it':'them'}. To untick one, open the commercial.</p>
     <div className="inbox-keep-row"><button type="button" className="lg-btn lg-btn--sm" disabled={!actions?.keep||!mine(c.project_id)||!!state.problem||!!state.keeping} onClick={()=>{void actions?.keep?.(c.project_id);}}><span className="lg-btn-t"><span>{state.keeping===c.project_id?'Keeping…':n===1?'Keep 1 approval':'Keep '+n+' approvals'}</span></span></button><a className="lg-link" href={addressFor({project_id:c.project_id})}>Open the commercial</a></div></section>;})}
   {state.askRecovery&&<p className="lg-banner" role="status">{state.askRecovery.text} <a className="lg-link" href={addressFor({project_id:state.askRecovery.project})}>Check saved result</a></p>}
   {view.cards.length>0&&<div className="lg-wgrid">{view.cards.map(card=><article className="lg-wcard" key={card.project_id}>
    <Thumb card={card}/>
    <div className="lg-wcard-head"><h2 className="lg-wcard-name"><a className="inbox-open" href={card.href}>{card.title}</a></h2>{card.count?<span className="lg-waitpill" aria-label={card.count+' waiting on you'}>{card.count}<span className="lg-only-desk">&nbsp;waiting</span></span>:!card.unread&&<span className="lg-waitpill is-zero lg-only-desk">Nothing waiting</span>}</div>
    <p className={'lg-wcard-s'+(card.unread?' is-care':'')}>{card.sub}</p>
    {leadOf(card.project_id)&&<p className="inbox-line"><span className="lg-rv-quiet">{leadOf(card.project_id)!.person_id===person?'You lead this commercial':'Led by '+leadOf(card.project_id)!.name}</span></p>}
    {card.figures&&<p className="inbox-figs">{card.figures}</p>}
    <p className="inbox-line">{card.delivery&&<span className={'inbox-delivery'+(card.delivery.care?' is-care':'')} role={card.delivery.care?'status':undefined}>{card.delivery.text}</span>}{card.guard&&<span className="lg-rv-quiet">{card.guard}</span>}<RelayLink projectId={card.project_id} title={card.title} href={card.relay_href} relay={card.relay}/>{card.holds>0&&<span className="lg-tag is-care">{card.holds===1?'1 hold on sessions':card.holds+' holds on sessions'}</span>}</p>
    {card.rail.lead.length+card.rail.shots.length+card.rail.tail.length>0&&<div className="lg-minirail" aria-hidden="true">
     {card.rail.lead.length>0&&<span className="inbox-group">{card.rail.lead.map(cell=><Mark key={cell.id} look={cell.look} size="sm"/>)}</span>}
     {card.rail.shots.length>0&&<span className="inbox-group">{card.rail.lead.length>0&&<i/>}{card.rail.shots.map(pair=><span className="inbox-shot" key={pair[0].id}>{pair.map(cell=><span key={cell.id} className={'lg-mark '+LOOK[cell.look].mark+' lg-mark--sm'}><MarkArt look={cell.look} lane/></span>)}</span>)}</span>}
     {card.rail.tail.length>0&&<span className="inbox-group">{card.rail.lead.length+card.rail.shots.length>0&&<i/>}{card.rail.tail.map(cell=><Mark key={cell.id} look={cell.look} size="sm"/>)}</span>}
    </div>}
    {card.rows.filter(row=>!row.ask).map(row=><a className="lg-wrow" href={row.href} key={row.key}><Mark look="waiting_on_you"/><span><span className="lg-wrow-n">{row.name}</span>{row.sub&&<span className="lg-wrow-s">{row.sub}</span>}</span><span className="lg-wrow-age">{row.age}</span><Glyph name="next"/></a>)}
    {card.asks.map(question=><AskCard key={question.ask_id} ask={question} blocked={!actions?.answerAsk||!mine(card.project_id)||!!state.problem||!!state.askBusy||state.askRecovery?.project===card.project_id} refused={state.askRefused} send={(payload,success)=>actions?.answerAsk?.(card.project_id,payload,success)||Promise.resolve(null)}/>)}
    {card.more>0&&<a className="lg-wrow" href={card.href}><Mark look="waiting_on_you"/><span><span className="lg-wrow-n">{card.more} more waiting</span><span className="lg-wrow-s">Open the commercial to see them</span></span><span className="lg-wrow-age"/><Glyph name="next"/></a>}
    {card.unread&&<a className="lg-wrow inbox-check is-care" href={card.href}><Glyph name="caution"/><span><span className="lg-wrow-n">Open it to check</span><span className="lg-wrow-s">What waits there is not known</span></span><span className="lg-wrow-age"/><Glyph name="next"/></a>}
    {card.count===0&&card.setup&&<a className="lg-wrow inbox-check" href={card.href}><Glyph name="tools"/><span><span className="lg-wrow-n">Save the owner and the shot list</span><span className="lg-wrow-s">No file can be placed here until then. Tools, then Settings</span></span><span className="lg-wrow-age"/><Glyph name="next"/></a>}
    {card.count===0&&!card.unread&&!card.setup&&<p className="lg-empty"><b>Nothing waits on you here.</b>{card.next?'Next from the producer: '+card.next+'.':''}</p>}
   </article>)}</div>}
   {view.quiet.length>0&&<section className="inbox-quiet" aria-label="Not in review"><h2 className="inbox-quiet-k">Not in review</h2>{view.quiet.map(c=><div className="inbox-quiet-item" key={c.project_id}>
    <a className="lg-rowlink" href={c.href}><span><b>{c.title}</b><small>{c.words}</small></span><Glyph name="next"/></a>
    {c.import_href&&<p className="inbox-line"><a className="lg-link inbox-relay" href={c.import_href}>Bring files in</a><RelayLink projectId={c.project_id} title={c.title} href={c.relay_href} relay={c.relay}/></p>}
   </div>)}</section>}
   {/* What waits on him comes first. The balances, and the phone and notification set-up he does once, follow it. */}
   {view.meters.length>0&&<AccountSummary rows={view.meters} unavailable={!!state.problem}/>}
   {view.meters.length>0&&<section className="lg-meters" aria-label="Higgsfield accounts">{view.meters.map(row=>{return <button type="button" key={row.account_id} className={'lg-meter'+(row.no_reading?' is-missing':'')} aria-haspopup="dialog" aria-label={balanceSentence(row,!!state.problem)+' Open the accounts.'} onClick={actions?.openAccounts}>
    <span className="lg-meter-n">{accountEmail(row)}</span>
    {row.no_reading?<span className="lg-meter-v">No reading yet</span>:<span className="lg-meter-v">{row.credits} <small>HF</small></span>}
    <span className={'lg-meter-s'+(row.freshness!=='fresh'||state.problem?' is-care':'')}>{balanceStatus(row,!!state.problem)}</span>
    <span className="lg-meter-checked">{row.reading?.source==='typed'?'Entered: ':'Checked: '}<time dateTime={row.reading?.observed_at}>{checkedAt(row)}</time></span>
   </button>;})}</section>}
   <MobileReview/>
   {view.unverified&&<p className="inbox-foot">These counts come from the saved record. Each file is checked in storage when you open it.</p>}
   {view.first&&view.button&&<div className="lg-bottom"><div className="lg-bar lg-glass" role="group" aria-label="Start reviewing" hidden={!!state.sheet}><div className="lg-bar-row"><a className="lg-btn lg-btn--primary lg-btn--wide" href={view.first.href}><span className="lg-btn-t"><span>{view.button.words}</span><span className="lg-btn-2">{view.button.sub}</span></span></a></div></div></div>}
  </main>
  {state.sheet&&actions&&<AccountsSheet rows={view.meters} target={openCommercial(state.overview?.commercials||[])} online={state.problem!=='offline'&&state.problem!=='blocked'} onClose={actions.closeAccounts} onSaved={actions.saved}/>}
 </div>;
}

// The commercials at review that have a shot list and have not moved to Frames.
export const keepable=(overview:Overview|null)=>(overview?.commercials||[]).filter(c=>c.stage==='review'&&!c.unread&&!!c.keep?.items.length);
export const unmoved=(overview:Overview|null)=>(overview?.commercials||[]).filter(c=>c.stage==='review'&&!c.unread&&c.frames&&!c.frames.moved&&c.frames.shots>0);
// initial: what the overview read answers, built by the server page for the signed-in owner, so the first paint has data. It is read
// here field by field like any other answer. Without it the page asks as soon as it opens.
export default function InboxClient({viewerId,person=false,initial=null}:{viewerId:string;person?:boolean;initial?:unknown}){
 const [state,setState]=useState<ScreenState>(()=>{const first=readOverview(initial);return {overview:first,now:Date.parse(first?.server_time||'')||0,problem:'',checked:null,beats:{},ready:[],sheet:false};});
 const answerBusy=useRef(false),busy=useRef(false),looking=useRef(false),memo=useRef<HandoffMemo>(new Map()),anew=useRef(true),looked=useRef(0);
 // A look into the hand-off folders this browser already keeps. It reads only, never raises a prompt, and never holds the overview up.
 // The folders are looked into once a minute, and at once on arriving at this tab or coming back to it.
 const look=useCallback(async(open:string[])=>{
  const fresh=anew.current;if(looking.current||(!fresh&&Date.now()-looked.current<FOLDER_LOOK_MS))return;looking.current=true;
  try{anew.current=false;const ready=await handoffsReady(viewerId,open,ask,{memo:memo.current,fresh});looked.current=Date.now();setState(held=>({...held,ready}));}catch{/* Nothing is claimed about a folder that could not be looked at. */}finally{looking.current=false;}
 },[viewerId]);
 // A newer build answered: the page reloads itself once nothing would be lost.
 const [updated,setUpdated]=useState(false);
 const refresh=useCallback(async()=>{
  if(busy.current)return;busy.current=true;
  try{
   const out=await loadOverview(),now=Date.now();if(out.updated)setUpdated(true);
   const beats=out.ok?ownBeats(out.overview.commercials,id=>relayBeatWords(readRelayBeat(viewerId,id),now)):null;
   setState(held=>out.ok?{...held,overview:out.overview,now,problem:'',checked:now,beats:beats||{}}:{...held,now,problem:out.problem});
   if(out.ok)void look(out.overview.commercials.filter(c=>c.stage==='intake'||c.stage==='review').map(c=>c.project_id));
  }finally{busy.current=false;}
 },[viewerId,look]);
 useEffect(()=>{
  const seen=()=>{if(document.visibilityState==='visible')void refresh();};
  // Coming back to this tab, what is saved may have moved in another one, so the hand-off folders are compared with it again.
  const back=()=>{anew.current=true;seen();};
  queueMicrotask(()=>{void refresh();});const timer=setInterval(seen,REFRESH_MS);
  document.addEventListener('visibilitychange',back);window.addEventListener('online',seen);
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',back);window.removeEventListener('online',seen);};
 },[refresh]);
 // The browser tab says how many things wait on him, so a tab left open still tells him.
 const tab=inboxView(state.overview,meterClock(state.now,state.overview?.server_time)).tab;
 useEffect(()=>{document.title=tab;},[tab]);
 const moveBusy=useRef(false),keepBusy=useRef(false);
 useEffect(()=>{if(!updated)return;const look=()=>{if(mayReload({saving:answerBusy.current||moveBusy.current||keepBusy.current,waiting:false,writing:typedOnPage(),playing:false}))window.location.reload();};look();const timer=setInterval(look,RELOAD_LOOK_MS);return()=>clearInterval(timer);},[updated]);
 // The one way this page writes to a commercial: a POST of one owner tap to its own address, and a read of that request's receipt.
 const ioFor=(projectId:string)=>{const endpoint=API+'project_id='+encodeURIComponent(projectId);return {
  post:async(request:SaveRequest)=>{const response=await fetch(endpoint,{method:'POST',credentials:'same-origin',redirect:'manual',signal:AbortSignal.timeout(30000),headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});return {status:response.status,json:await response.json() as unknown};},
  receipt:async(eventId:string)=>{const response=await fetch(endpoint+'&request_id='+encodeURIComponent(eventId),{cache:'no-store',credentials:'same-origin',redirect:'manual',signal:AbortSignal.timeout(10000)});return response.ok?response.json():null;}
 };};
 const registerBusy=useRef(false);
 const actions:ScreenActions={
  // His tap on a new commercial: one save to the commercial it came through. Sent again it is the same decision; a reply that is lost is read on the next refresh.
  decideRegistration:async(r,decision,lines)=>{
   if(registerBusy.current)return;registerBusy.current=true;setState(held=>({...held,registering:r.project_id,registerNotice:''}));
   let said='';
   try{
    const request={project_id:r.via,mode:'pilot',event_id:newEventId(r.via),action:'decide_registration',registration_id:r.project_id,version:r.version,decision,...(lines?{lines}:{})};
    const out=await ioFor(r.via).post(request as unknown as SaveRequest),reply=obj(out.json);
    said=out.status>=200&&out.status<300?(decision==='approved'?r.title+' is on the line, in review.':r.title+': sent back to the session with your note.'):r.title+': not saved. '+(typeof reply.error==='string'?words(reply.error,300):'Try again.');
   }catch{said=r.title+': not confirmed. It is read again in a moment.';}
   finally{registerBusy.current=false;setState(held=>({...held,registering:undefined,registerNotice:said}));await refresh();}
  },
  // His one tap moves every commercial at review that has not moved, one after another, each by its own save. One that is refused or not confirmed is named and the rest go on.
  // His one tap on a Keep approvals tile keeps every clip it lists for that commercial, at the revision the home page read. Unticking stays on the commercial's page.
  keep:async projectId=>{
   const c=keepable(state.overview).find(x=>x.project_id===projectId);if(!c?.keep||keepBusy.current)return;keepBusy.current=true;setState(held=>({...held,keeping:projectId,keepNotice:''}));
   let said='';
   try{
    const n=c.keep.items.length,out=await saveInboxAsk(localStorage,viewerId,projectId,{action:'keep_approvals',expected_revision:c.keep.revision,steps:c.keep.items.map(item=>({step:item.step,version_id:item.version_id}))},ioFor(projectId));
    said=out.kind==='saved'?c.title+': '+(n===1?'1 approval kept.':n+' approvals kept.'):c.title+': nothing was kept. '+(out.kind==='refused'?out.refused.text:out.text);
   }finally{keepBusy.current=false;setState(held=>({...held,keeping:undefined,keepNotice:said}));await refresh();}
  },
  moveAll:async()=>{
   if(moveBusy.current)return;moveBusy.current=true;setState(held=>({...held,moving:true,moveNotice:''}));
   const said:string[]=[];let moved=0;
   try{
    for(const c of unmoved(state.overview)){
     const out=await saveInboxAsk(localStorage,viewerId,c.project_id,{action:'move_to_frames',expected_revision:c.frames!.revision},ioFor(c.project_id));
     if(out.kind==='saved')moved++;else said.push(c.title+': '+(out.kind==='refused'?out.refused.text:out.text));
    }
   }finally{moveBusy.current=false;setState(held=>({...held,moving:false,moveNotice:(moved?(moved===1?'1 commercial moved to Frames.':moved+' commercials moved to Frames.'):'')+(said.length?' Not moved: '+said.join(' · '):'')}));await refresh();}
  },
  answerAsk:async(projectId,payload,success)=>{
   if(answerBusy.current)return null;answerBusy.current=true;setState(held=>({...held,askBusy:projectId,askRefused:null,askNotice:''}));
   try{
    const out=await saveInboxAsk(localStorage,viewerId,projectId,payload,ioFor(projectId));
    setState(held=>({...held,askRefused:out.kind==='refused'?out.refused:null,askRecovery:out.kind==='unconfirmed'?{project:projectId,text:out.text}:null,askNotice:out.kind==='saved'?success:''}));
    await refresh();return out.kind==='saved'?out:null;
   }finally{answerBusy.current=false;setState(held=>({...held,askBusy:''}));}
  },
  openAccounts:()=>setState(held=>({...held,sheet:true})),closeAccounts:()=>setState(held=>({...held,sheet:false})),
  // A balance he typed is shown at once, from the readings the Site sent back with its answer.
  saved:(readings,serverTime)=>setState(held=>held.overview?{...held,overview:{...held.overview,account_readings:readings,server_time:time(serverTime)||held.overview.server_time},now:Math.max(held.now,Date.now())}:held),
 };
 // A person the owner lists taps only on the commercials he leads: the screen draws the rest off, and the server refuses him too.
 return <InboxScreen state={state} actions={actions} person={person?viewerId:null} updated={updated}/>;
}
