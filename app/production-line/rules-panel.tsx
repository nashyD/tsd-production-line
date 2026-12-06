'use client';
import {useState} from 'react';
import './panels.css';
import {Glyph,Refusal} from './stage-rail';
import {plainText} from '../../lib/production-line/gate';
import {readRules as readCanonicalRules,rulesPreview,type Rules,type RuleChanges,type RuleName,type RulePreview} from '../../lib/production-line/rules';
import {refusedAt,type Refused} from '../../lib/production-line/pending-save';

// THE STANDING RULES FORM, in Tools, Settings, under the owner and the shot list. Four rows, each off until he turns it on for this commercial with his own
// save (the shot card row left with the step on 2026-11-04 and is never drawn): his lessons sent to the session, the likeness gate, stills two or three at once, and paid work that needs the
// spend guard. "Review changes" says in one sentence per row what the save would do, worked out on a copy of the record he is looking at, and "Save rules"
// sends the one request. Nothing here saves by itself, and saving a rule approves nothing and moves no step.
export type {Rules,RuleChanges,RuleName,RulePreview} from '../../lib/production-line/rules';
// The ship switch behind each row. A row is offered only while its switch reads true. A rule that is already on can always be turned off.
export type Switches={cards?:boolean;lessons_to_sessions?:boolean;likeness?:boolean;options?:boolean;guard_required?:boolean;draft_cut?:boolean;upscale_finals?:boolean};
export const RULE_SWITCH:Readonly<Record<RuleName,keyof Switches>>={cards:'cards',lessons:'lessons_to_sessions',likeness:'likeness',stills:'options',guard:'guard_required',draft_cut:'draft_cut',upscale_finals:'upscale_finals'};
export const RULE_ROWS:Readonly<Record<RuleName,string>>={cards:'Shot card before the first still',lessons:'Send my lessons to this session',likeness:'Likeness gate',stills:'Stills at once',guard:'Paid work needs the spend guard',draft_cut:'Draft cut · 480p before 1080p finals',upscale_finals:'Upscaled finals'};
// What the form shows already ticked for a commercial that holds no file and has no rule yet. Nothing is stored until he saves.
export const STANDING={cards:false,lessons:true,likeness:false,min:'8.0',tries:2,stills:2 as 1|2|3,guard:false} as const;
export const ALWAYS='Sessions need the tool from this release and the relay window reloaded. A session on an older tool reads its gate as unreadable and is held until its checkout is updated. Nothing already approved or placed changes.';

type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v),obj=(v:unknown):Obj=>isObj(v)?v:{},arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[],str=(v:unknown)=>typeof v==='string'?v:'';
const whole=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
// Use the same strict reader as the Site. An unread record stays visibly blocked.
export function readRules(line:unknown):{rules:Rules;unread:boolean}{const read=readCanonicalRules(line);return {...read,rules:read.rules||{}};}
// The shots of the commercial, with whether each already holds a file at its reference or its clip. A shot that holds one is left as it is when the card
// rule is turned on, unless he ticks it.
export type Shot={id:string;title:string;number:number;holds:boolean};
export function shotsOf(line:unknown,steps?:unknown):Shot[]{
 const holding=new Set(arr(obj(line).versions).map(v=>str(obj(v).node_id))),titled=new Map(arr(steps).map(s=>[str(obj(s).shot_id),str(obj(s).title)] as const));
 return arr(obj(line).shots).flatMap((item,i):Shot[]=>{const s=obj(item),id=str(s.id);return id?[{id,title:plainText(str(s.title)||titled.get(id)||id,160).trim(),number:i+1,holds:holding.has(id+':reference')||holding.has(id+':clip')}]:[];});
}
// A likeness figure as he types it, 5.0 to 10.0, in whole hundredths. Null when it is not one.
export function figureOf(typed:string):number|null{
 const m=/^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(typed.trim());if(!m)return null;
 const hundredths=Number(m[1])*100+Number((m[2]||'').padEnd(2,'0'));return hundredths>=500&&hundredths<=1000?hundredths:null;
}
// The figure as it is written: one decimal, and both where it is not a whole tenth, so 8.05 never reads as 8.0.
export const figureWords=(hundredths:number)=>hundredths%10===0?(hundredths/100).toFixed(1):(hundredths/100).toFixed(2);
// What the form holds while he edits it.
// upscale: the waiver for upscaled finals, with the shots it covers and the shots whose face is kept as a plain scale of his approved frames.
export type Draft={cards:boolean;include:string[];lessons:boolean;likeness:boolean;min:string;tries:number;stills:1|2|3;guard:boolean;upscale:boolean;upscale_shots:string[];upscale_faces:string[]};
// The form as it opens. A commercial with no rule and no file is new: its rows are pre-set to his standing set and one save keeps them. Any other
// commercial opens on what is saved for it, which is every row off until he has saved one.
export function draftOf(line:unknown):Draft{
 const {rules}=readRules(line),fresh=obj(line).rules===undefined&&arr(obj(line).versions).length===0&&arr(obj(line).shots).length>0;
 const up={upscale:!!rules.upscale_finals,upscale_shots:rules.upscale_finals?.shots??shotsOf(line).map(shot=>shot.id),upscale_faces:rules.upscale_finals?.face_shots??[]};
 if(fresh)return {cards:STANDING.cards,include:[],lessons:STANDING.lessons,likeness:STANDING.likeness,min:STANDING.min,tries:STANDING.tries,stills:STANDING.stills,guard:STANDING.guard,...up};
 return {cards:!!rules.cards,include:[],lessons:!!rules.lessons,likeness:!!rules.likeness,min:figureWords(rules.likeness?.min_hundredths??800),tries:rules.likeness?.tries??STANDING.tries,stills:rules.stills?.max??1,guard:!!rules.guard,...up};
}
const offered=(name:RuleName,switches:Switches|null|undefined)=>obj(switches)[RULE_SWITCH[name]]===true;
// The rows his save would change, as the one request names them. A row that reads as it is saved is left out, and so is a row whose feature is held back
// in this release, unless the change turns it off. errors is why the form cannot be saved as typed.
export function changesOf(line:unknown,draft:Draft,switches:Switches|null|undefined):{changes:RuleChanges;errors:string[]}{
 const {rules}=readRules(line),changes:RuleChanges={},errors:string[]=[],may=(name:RuleName,on:boolean)=>!on||offered(name,switches);
 const exempt=rules.cards?.exempt||[],ticked=draft.include.filter(id=>rules.cards?exempt.includes(id):shotsOf(line).some(shot=>shot.id===id&&shot.holds));
 if(draft.cards!==!!rules.cards){if(may('cards',draft.cards))changes.cards={on:draft.cards,...(draft.cards&&ticked.length?{include:ticked}:{})};}
 else if(draft.cards&&ticked.length&&may('cards',true))changes.cards={on:true,include:ticked};
 if(draft.lessons!==!!rules.lessons&&may('lessons',draft.lessons))changes.lessons={on:draft.lessons};
 if(draft.likeness){
  const min=figureOf(draft.min),tries=whole(draft.tries,1,5)?draft.tries:null;
  if(min===null)errors.push('The likeness figure is a number from 5.0 to 10.0');else if(tries===null)errors.push('The likeness gate stops after 1 to 5 rounds');
  else if((!rules.likeness||rules.likeness.min_hundredths!==min||rules.likeness.tries!==tries)&&may('likeness',true))changes.likeness={on:true,min_hundredths:min,tries};
 }else if(rules.likeness)changes.likeness={on:false};
 if(draft.stills!==(rules.stills?.max??1)&&may('stills',draft.stills>1))changes.stills={max:draft.stills};
 if(draft.guard!==!!rules.guard&&may('guard',draft.guard))changes.guard={on:draft.guard};
 if(draft.upscale){
  const ids=shotsOf(line).map(shot=>shot.id),shots=ids.filter(id=>draft.upscale_shots.includes(id)),faces=ids.filter(id=>draft.upscale_faces.includes(id)&&shots.includes(id)),was=rules.upscale_finals;
  if(!shots.length)errors.push('Tick at least one shot for upscaled finals');
  else if((!was||JSON.stringify(was.shots)!==JSON.stringify(shots)||JSON.stringify(was.face_shots)!==JSON.stringify(faces))&&may('upscale_finals',true))changes.upscale_finals={on:true,shots,face_shots:faces};
 }else if(rules.upscale_finals)changes.upscale_finals={on:false};
 return {changes,errors};
}
const listed=(names:string[])=>names.length<2?names.join(''):names.slice(0,-1).join(', ')+' and '+names.at(-1);
const shotWords=(shots:Shot[],lead=false)=>(lead?shots.length===1?'Shot ':'Shots ':shots.length===1?'shot ':'shots ')+listed(shots.map(shot=>String(shot.number)));
// The application owns both the change calculation and its preview. Names match the shots in the rail.
export function previewRules(line:unknown,changes:RuleChanges,steps?:unknown):RulePreview[]{
 const named={...obj(line),shots:shotsOf(line,steps).map(shot=>({id:shot.id,title:'Shot '+shot.number}))};
 return rulesPreview(named,changes);
}
// The one request. Null while nothing would change.
export function rulesRequest(changes:RuleChanges,confirmOldRelay=false):Record<string,unknown>|null{
 return Object.keys(changes).length?{action:'set_rules',changes,...(confirmOldRelay?{confirm_old_relay:true}:{})}:null;
}
// The Site asks once more when no relay window of this release has asked for the commercial in the last three minutes. It says so with a code of its own,
// and where the page keeps only the sentence, by how the sentence begins.
export const oldRelayRefusal=(refused:Refused|null|undefined):boolean=>!!refused&&refused.action==='set_rules'&&((refused as Refused&{code?:unknown}).code==='old_relay'||/^No relay window of this release has asked/.test(refused.text));
const clock=(iso:string)=>new Date(Date.parse(iso)).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'});
// What the relay window last said of the spend guard, beside the row that depends on it. The word is given with the time it was said and never as the present.
export function guardSaid(guard:unknown):string{
 const g=obj(guard),word=g.state==='on'?'guard on':g.state==='watch'?'guard watching':g.state==='idle'?'the guard has not run lately':g.state==='none'?'no guard':'';
 return word&&typeof g.seen_at==='string'&&Number.isFinite(Date.parse(g.seen_at))?'The relay window last reported “'+word+'” at '+clock(g.seen_at)+'.':'No spend guard has been reported for this commercial.';
}
type Send=(payload:Record<string,unknown>,success:string)=>Promise<unknown>;
type Preview=(line:unknown,changes:RuleChanges)=>RulePreview[];
// WHAT THE FORM HOLDS, as plain values, and what each tap does to it. reviewing: he pressed "Review changes" and is reading what the save would do.
export type RulesState={draft:Draft;reviewing:boolean};
// draft_cut is the draft cut's own row: one tap turns it on or off with no review step, since the row itself says what the tap does. anyway is that tap sent
// again with his word that the relay window and the session's checkout are on this release, after the Site asked for it.
export type RulesTap={kind:'set';patch:Partial<Draft>}|{kind:'review'|'back'|'save'|'anyway'}|{kind:'draft_cut';on:boolean;anyway?:boolean};
export const CUT_ON='The 480p draft cut is on for this commercial. No 1080p final is bought before you approve it.',CUT_OFF='The 480p draft cut is off for this commercial.';
export const SAVED='Standing rules saved for this commercial. They bind work a session starts from now on.';
// Whether the commercial can take rules yet: the owner and the shot list are saved. The Site refuses a save before that.
export const rulesReady=(line:unknown):boolean=>{const owner=str(obj(line).owner).trim();return arr(obj(line).shots).length>0&&!!owner&&owner!=='Owner assignment pending';};
// One tap. Changing a row goes back to the rows, so the sentences he saves on are always the ones he read. "Save rules" is the one request, and it is there
// only after "Review changes". "Turn on anyway" is the same request with his word that the relay window and the session's checkout are on this release, and
// it is taken only after the Site has asked for it.
export function rulesTap(state:RulesState,tap:RulesTap,line:unknown,switches:Switches|null|undefined,refused?:Refused|null):{state:RulesState;send?:{payload:Record<string,unknown>;success:string}}{
 if(tap.kind==='draft_cut'){
  const now=!!readRules(line).rules.draft_cut;if(!rulesReady(line)||tap.on===now||(tap.on&&!offered('draft_cut',switches))||(tap.anyway&&!oldRelayRefusal(refused)))return {state};
  return {state,send:{payload:rulesRequest({draft_cut:{on:tap.on}},tap.anyway===true)!,success:tap.on?CUT_ON:CUT_OFF}};
 }
 if(tap.kind==='set'){const only=Object.keys(tap.patch).every(key=>key==='include');return {state:{draft:{...state.draft,...tap.patch},reviewing:only&&state.reviewing}};}
 if(tap.kind==='back')return {state:{...state,reviewing:false}};
 const {changes,errors}=changesOf(line,state.draft,switches),ok=rulesReady(line)&&!errors.length&&Object.keys(changes).length>0;
 if(tap.kind==='review')return {state:{...state,reviewing:ok}};
 const payload=ok&&(tap.kind==='anyway'?oldRelayRefusal(refused):state.reviewing)?rulesRequest(changes,tap.kind==='anyway'):null;
 return payload?{state,send:{payload,success:SAVED}}:{state};
}
// preview: the application's own rule for the sentences, where the page hands it in. Left out, this file's own is used.
type ScreenProps={line:unknown;steps?:unknown;guard?:unknown;switches?:Switches|null;blocked:boolean;refused?:Refused|null;preview?:Preview;state:RulesState;tap:(tap:RulesTap)=>void};
export function RulesScreen({line,steps,guard,switches,blocked,refused,preview,state,tap}:ScreenProps){
 const {rules,unread}=readRules(line),shots=shotsOf(line,steps),{draft,reviewing}=state,set=(patch:Partial<Draft>)=>tap({kind:'set',patch}),{changes,errors}=changesOf(line,draft,switches),request=rulesRequest(changes);
 const sentences=request&&!errors.length?(()=>{const given=preview?.(line,changes);return given&&given.length?given:previewRules(line,changes,steps);})():[];
 const ready=rulesReady(line),said=refusedAt(refused,'set_rules'),again=oldRelayRefusal(refused)&&!!request&&ready&&!errors.length;
 // A row is drawn while its feature is part of this release, and also while its rule is on, so that he can always turn it off.
 const shown=(name:RuleName)=>offered(name,switches)||!!rules[name],fixed=(name:RuleName)=>!offered(name,switches);
 // The shots a tick can add to the card rule: the ones left as they are now, or the ones that would be on turning it on.
 const tickable=draft.cards?shots.filter(shot=>rules.cards?rules.cards.exempt.includes(shot.id):shot.holds):[],figure=figureOf(draft.min);
 // One tick for each shot that already holds a file: ticked, a new still there needs an approved card as well.
 const ticks=tickable.length>0?<span className="lg-pn-include" role="group" aria-label="Shots that already hold a file">{tickable.map(shot=><label key={shot.id} className="lg-pn-tick"><input type="checkbox" name="include" value={shot.id} checked={draft.include.includes(shot.id)} onChange={e=>set({include:e.currentTarget.checked?[...draft.include,shot.id]:draft.include.filter(id=>id!==shot.id)})}/><span>Shot {shot.number}{shot.title&&shot.title!==shot.id?' · '+shot.title:''} · needs a card too</span></label>)}</span>:null;
 const tick=(name:RuleName,label:string,checked:boolean,onChange:(on:boolean)=>void,more?:React.ReactNode,note?:string)=>shown(name)&&<div className="lg-pn-row" key={name}>
  <label className="lg-pn-tick"><input type="checkbox" name={name} checked={checked} disabled={fixed(name)&&!checked} onChange={e=>onChange(e.currentTarget.checked)}/><span>{label}</span></label>
  {more}{fixed(name)&&<p className="lg-rv-quiet">Not part of this release yet. It can be turned off and stays off.</p>}{note&&<p className="lg-rv-quiet">{note}</p>}
 </div>;
 const left=rules.cards?shots.filter(shot=>rules.cards!.exempt.includes(shot.id)):[];
 // The draft cut's row says what its one tap does, worked out by the application on a copy of the record: on, or off.
 const cutSentence=(preview?.(line,{draft_cut:{on:!rules.draft_cut}})||previewRules(line,{draft_cut:{on:!rules.draft_cut}},steps))[0]?.sentence||'',cutAgain=oldRelayRefusal(refused)&&!rules.draft_cut&&ready;
 return <form className="lg-card lg-pn-form" aria-label="Standing rules for this commercial" onSubmit={e=>{e.preventDefault();tap({kind:reviewing?'save':'review'});}}>
  <p className="lg-card-k">Standing rules for this commercial</p>
  <p className="lg-rv-quiet">Each rule is off until you turn it on here, and binds only work a session starts after you save.</p>
  {unread&&<p className="lg-rv-care" role="status"><Glyph name="caution"/>The standing rules saved for this commercial could not be read, so its sessions are held. Set the rows as you want them and save: that save replaces what is there.</p>}
  {!ready&&<p className="lg-rv-care" role="status">Save the owner and the shot list above first. The card rule names shots.</p>}
  <div className="lg-pn-rows">
   {tick('cards',RULE_ROWS.cards,draft.cards,on=>set({cards:on,include:[]}),!reviewing&&rules.cards&&draft.cards?ticks:undefined,left.length?shotWords(left,true)+(left.length===1?' is':' are')+' left as '+(left.length===1?'it is':'they are')+'.':undefined)}
   {tick('lessons',RULE_ROWS.lessons,draft.lessons,on=>set({lessons:on}))}
   {tick('likeness',RULE_ROWS.likeness+' · '+(figure===null?draft.min.trim()||'?':figureWords(figure))+' from three reviewers · stop after '+draft.tries+(draft.tries===1?' round':' rounds'),draft.likeness,on=>set({likeness:on}),draft.likeness&&!fixed('likeness')?<div className="lg-pn-fields">
    <label>Figure, 5.0 to 10.0<input name="min" aria-label="Likeness figure, 5.0 to 10.0" inputMode="decimal" value={draft.min} maxLength={5} autoComplete="off" onChange={e=>set({min:e.currentTarget.value})}/></label>
    <label>Stop after<select name="tries" aria-label="Rounds held back before the session stops" value={draft.tries} onChange={e=>set({tries:Number(e.currentTarget.value)})}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n===1?'1 round':n+' rounds'}</option>)}</select></label>
   </div>:undefined)}
   {shown('stills')&&<div className="lg-pn-row" key="stills"><p className="lg-pn-rowk">{RULE_ROWS.stills} · one, two or three</p>
    <div className="lg-pn-choices" role="radiogroup" aria-label="Stills at once">{([1,2,3] as const).map(n=><label key={n} className="lg-pn-tick"><input type="radio" name="stills" value={n} checked={draft.stills===n} disabled={fixed('stills')&&n>1&&draft.stills!==n} onChange={()=>set({stills:n})}/><span>{n===1?'One':n===2?'Two':'Three'}</span></label>)}</div>
    {fixed('stills')&&<p className="lg-rv-quiet">Not part of this release yet. It can be set back to one.</p>}
   </div>}
   {tick('guard',RULE_ROWS.guard,draft.guard,on=>set({guard:on}),undefined,guardSaid(guard))}
   {tick('upscale_finals',RULE_ROWS.upscale_finals,draft.upscale,on=>set({upscale:on}),draft.upscale&&!fixed('upscale_finals')?<span className="lg-pn-include" role="group" aria-label="Shots whose 1080p final may be upscaled">{shots.map(shot=><span key={shot.id} className="lg-pn-tick">
    <label className="lg-pn-tick"><input type="checkbox" name="upscale_shots" value={shot.id} checked={draft.upscale_shots.includes(shot.id)} onChange={e=>set(e.currentTarget.checked?{upscale_shots:[...draft.upscale_shots,shot.id]}:{upscale_shots:draft.upscale_shots.filter(id=>id!==shot.id),upscale_faces:draft.upscale_faces.filter(id=>id!==shot.id)})}/><span>Shot {shot.number}{shot.title&&shot.title!==shot.id?' · '+shot.title:''}</span></label>
    {draft.upscale_shots.includes(shot.id)&&<label className="lg-pn-tick"><input type="checkbox" name="upscale_faces" value={shot.id} checked={draft.upscale_faces.includes(shot.id)} onChange={e=>set({upscale_faces:e.currentTarget.checked?[...draft.upscale_faces,shot.id]:draft.upscale_faces.filter(id=>id!==shot.id)})}/><span>face kept as a plain scale</span></label>}
   </span>)}</span>:undefined,'An upscaled final was a clip\'s approved 480p draft upscaled. The 480p draft step left the line on 2026-10-27, so this waiver can only be turned off now; finals already placed under it stay on record.')}
   {shown('draft_cut')&&<div className="lg-pn-row" key="draft_cut"><p className="lg-pn-rowk">{RULE_ROWS.draft_cut} · {rules.draft_cut?'on':'off'}</p>
    <p className="lg-rv-quiet">{cutSentence}</p>
    <p className="lg-pn-actions"><button type="button" className={'lg-btn lg-btn--sm'+(rules.draft_cut?'':' lg-btn--primary')} disabled={blocked||!ready||(!rules.draft_cut&&fixed('draft_cut'))} onClick={()=>tap({kind:'draft_cut',on:!rules.draft_cut})}><span className="lg-btn-t"><span>{rules.draft_cut?'Turn off the draft cut':'Turn on the draft cut'}</span></span></button>
     {cutAgain&&<button type="button" className="lg-btn lg-btn--sm" disabled={blocked} onClick={()=>tap({kind:'draft_cut',on:true,anyway:true})}><span className="lg-btn-t"><span>Turn on the draft cut anyway</span></span></button>}</p>
    {!rules.draft_cut&&fixed('draft_cut')&&<p className="lg-rv-quiet">Not part of this release yet.</p>}
   </div>}
  </div>
  <p className="lg-rv-quiet lg-pn-always">{ALWAYS}</p>
  {errors.length>0&&<ul className="lg-rv-errors" role="alert">{errors.map(e=><li key={e}>{e}</li>)}</ul>}
  {reviewing&&sentences.length>0&&<div className="lg-pn-preview" role="status" aria-label="What this save changes">
   <p className="lg-card-k">What this save changes</p>
   <ul className="lg-pn-sentences">{sentences.map(row=><li key={row.rule}><b>{RULE_ROWS[row.rule as RuleName]||row.rule}.</b> {row.sentence}
    {row.rule==='cards'&&changes.cards?.on&&ticks}
    {row.rule==='guard'&&changes.guard?.on&&obj(guard).state!=='on'&&<span className="lg-pn-warn">{guardSaid(guard)} Until it reads guard on, a session’s paid check is refused.</span>}
   </li>)}</ul>
  </div>}
  <Refusal said={said}/>
  {again&&<p className="lg-pn-actions"><button type="button" className="lg-btn lg-btn--sm" disabled={blocked} onClick={()=>tap({kind:'anyway'})}><span className="lg-btn-t"><span>Turn on anyway</span></span></button><span className="lg-rv-quiet">The same save, sent once more with your word that the relay window and the session’s checkout are on this release.</span></p>}
  <p className="lg-pn-actions">
   {reviewing?<><button type="submit" className="lg-btn lg-btn--sm lg-btn--primary" disabled={blocked||!request||!ready||errors.length>0}><span className="lg-btn-t"><span>{blocked?'Check your last save first':'Save rules'}</span></span></button><button type="button" className="lg-link" onClick={()=>tap({kind:'back'})}>Back to the rows</button></>
    :<button type="submit" className="lg-btn lg-btn--sm" disabled={!request||!ready||errors.length>0}><span className="lg-btn-t"><span>{request?'Review changes':'Nothing to save'}</span></span></button>}
  </p>
 </form>;
}
type PanelProps={line:unknown;steps?:unknown;guard?:unknown;switches?:Switches|null;blocked:boolean;send:Send;refused?:Refused|null;preview?:Preview};
function RulesForm({send,...rest}:PanelProps){
 const [state,setState]=useState<RulesState>(()=>({draft:draftOf(rest.line),reviewing:false}));
 const tap=(one:RulesTap)=>{
  const out=rulesTap(state,one,rest.line,rest.switches,rest.refused);if(out.send&&rest.blocked)return;
  setState(out.state);
  if(out.send)void send(out.send.payload,out.send.success).then(saved=>{if(saved)setState(was=>({...was,reviewing:false}));});
 };
 return <RulesScreen {...rest} state={state} tap={tap}/>;
}
// The form starts again from what is saved whenever the saved rules change, as after his own save. A refusal changes nothing saved, so what he set stays.
export default function RulesPanel(props:PanelProps){
 const {rules,unread}=readRules(props.line);
 return <section className="lg-pn lg-pn-rules" aria-label="Standing rules"><RulesForm key={JSON.stringify([rules,unread])} {...props}/></section>;
}
