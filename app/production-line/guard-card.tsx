'use client';
import './panels.css';
import {guardWords,GUARD_FRESH_MS} from '../../lib/production-line/review-view';
import {Glyph} from './stage-rail';

// THE SPEND GUARD CARD, at the top of Tools, Credits. The guard is a hook the owner installs in a producing session. It keeps one small file in that
// session's folder, the relay window reads the file and says one of four words with each check, and the Site keeps the last word with its time. This card
// says what that word was and how old it is. It is a report twice over: the session's own file, read by the relay. It starts no guard, stops none and decides
// nothing. Nothing in this file sends anything.
export type GuardBeat={state:string;seen_at:string};
// state: on (refusing, and reported lately), watching (recording and refusing nothing), none (no guard was ever reported, or the relay said there is none),
// quiet (a guard was reported and the word is old, or the guard has not run lately). short is the two words the relay line carries and phone is the same
// written out. since is how long ago the relay last said the word, or empty where that is not known.
export type GuardView={state:'on'|'watching'|'none'|'quiet';short:string;phone:string;card:string;since:string};
// A word from the relay about the guard is taken as current for this long, and only while the relay itself was heard from inside the same time.
export const GUARD_CURRENT_MS=GUARD_FRESH_MS;
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{},moment=(v:unknown)=>typeof v==='string'?Date.parse(v):NaN;
const ago=(ms:number):string=>{const s=Math.max(0,Math.round(ms/1000));return s<90?s+' s':s<5400?Math.round(s/60)+' min':s<129600?Math.round(s/3600)+' h':Math.round(s/86400)+' d';};
// A Claude Code hook report is never evidence that a Codex provider call was intercepted.
export function guardView(guard:unknown,relay:unknown,serverTime:unknown):GuardView{
 const view=guardWords(guard,relay,typeof serverTime==='string'?serverTime:''),now=moment(serverTime),seen=moment(obj(guard).seen_at);
 return {...view,since:Number.isFinite(now)&&Number.isFinite(seen)?ago(now-seen):''};
}
// The one command that installs the guard, with the commercial filled in. The two places written in capitals are his to fill: the folder this checkout is in
// and that session's production folder. They are plain words, so a command pasted as it stands fails in Terminal and installs nothing.
const PROJECT=/^[a-z0-9][a-z0-9-]{0,99}$/;
export const installCommand=(projectId:string):string=>PROJECT.test(projectId)?'node CHECKOUT/scripts/production-line/install-guard.mjs --session PRODUCTION_FOLDER --project '+projectId+' --mode watch':'';
// required: "Paid work needs the spend guard" is on for this commercial, so a session's paid check is refused while the guard is not reported as on.
export function requiredWords(view:GuardView,required:boolean):{text:string;care:boolean}|null{
 if(!required)return null;
 return {text:'The saved guard requirement remains active. '+(view.state==='on'?'A Claude Code hook was reported on.':'No current enforcing Claude Code hook is reported.')+' Codex protection is unavailable.',care:true};
}
const HEAD:Record<GuardView['state'],string>={on:'On',watching:'Watching',none:'No guard',quiet:'Quiet'};
type CardProps={guard:unknown;relay:unknown;serverTime:unknown;projectId:string;required?:boolean;copy?:(text:string)=>Promise<void>};
export default function GuardCard({guard,relay,serverTime,required=false}:CardProps){
 const view=guardView(guard,relay,serverTime),needed=requiredWords(view,required);
 return <section className={'lg-card lg-pn lg-pn-guard is-'+view.state} aria-label="Spend guard">
  <p className="lg-card-k">Spend guard · Claude Code experiment</p>
  <p className="lg-pn-fact"><span className={'lg-pn-word is-'+view.state}>{HEAD[view.state]}</span><span className="lg-pn-said">{view.card}</span></p>
  {needed&&<p className="lg-rv-care" role="status"><Glyph name="caution"/>{needed.text}</p>}
  <p className="lg-rv-quiet">Codex protection is unavailable. This report comes from a Claude Code hook file and cannot prove that a provider call was intercepted. No installation or rule change is needed for current Codex production.</p>
 </section>;
}
