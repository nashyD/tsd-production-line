'use client';
import {extrasOf,cutDown,fineGate,worstMean,own,list,obj,amountWords,Glyph,type Extras,type RulesView} from './context-strip';

// HELD BACK. A take a session reports under his likeness gate is stored beside its step as evidence. It waits on nobody: it is in no count, no sweep and no
// row of the home page, and it can never be approved by a stray tap, because it was never the version at the step. Its step carries one quiet line. Show opens
// a covered panel that says what it is, "Show me this one" draws it and writes nothing, and "Put this up for review" is his own action, which makes it a
// new version at the step that waits on him like any other. Nothing here says a producer withdrew it: nobody did.
export type HeldTake={id:string;number:number;person:string;mean:string|null;gate:string|null;cost:string|null;tier:'draft'|'final'|null;mime:string;stored:boolean};
// The figure the Site wrote beside the take when it held it back, and failing that the lowest mean of the panel the session reported. Both are written the way
// the gate it was held under is written, so a take never reads as the figure it failed.
const fineOf=(x:Extras)=>fineGate(x.held?.min),gateOf=(x:Extras):string|null=>x.held&&x.held.min!==null?cutDown(x.held.min,fineOf(x)):null;
const figureOf=(x:Extras):string|null=>x.held&&x.held.mean!==null?cutDown(x.held.mean,fineOf(x)):worstMean(x.likeness,fineOf(x));
export function heldTakes(line:unknown,stepId:string|undefined,available:Record<string,boolean>={}):HeldTake[]{
 if(!stepId)return [];
 return list(own(line,'versions')).flatMap((item):HeldTake[]=>{const v=obj(item),id=typeof v.id==='string'?v.id:'',x=v.node_id===stepId?extrasOf(line,id):null;
  if(!x||x.beside!=='held_back'||typeof v.number!=='number')return [];const asset=typeof v.asset_id==='string'?v.asset_id:'';
  return [{id,number:v.number,person:x.held?.person||'',mean:figureOf(x),gate:gateOf(x),cost:amountWords(x.charge),tier:x.tier,mime:typeof v.mime==='string'?v.mime:'',stored:available[asset]===true&&!x.withdrawn}];}).sort((a,b)=>a.number-b.number);
}
// The one held-back take a version on screen is, if it is one.
export const heldTakeAt=(takes:readonly HeldTake[],versionId:string|undefined):HeldTake|null=>takes.find(t=>t.id===versionId)||null;
// A version he put up himself from a held-back take: the take it came from, so its bar can say he asked to see it.
export function putUpFrom(line:unknown,versionId:string|undefined):{mean:string|null;gate:string|null}|null{
 const from=extrasOf(line,versionId)?.placed_from,x=from?extrasOf(line,from):null;return x&&x.beside==='held_back'?{mean:figureOf(x),gate:gateOf(x)}:null;
}
export const underGateWords=(mean:string|null)=>'Under your likeness gate'+(mean?': '+mean:'')+'. You asked to see it.';
// "v2 · held back · 7.7", as a list of versions names it.
export const heldLabel=(take:Pick<HeldTake,'number'|'mean'>)=>'v'+take.number+' · held back'+(take.mean?' · '+take.mean:'');
const takeWords=(t:HeldTake)=>[t.mean,t.cost].filter(Boolean).join(' · ');
export const heldLineWords=(takes:readonly HeldTake[])=>takes.length+' take'+(takes.length===1?'':'s')+' held back under your likeness gate'+(takes.length===1&&takeWords(takes[0])?' · '+takeWords(takes[0]):'');
// The quiet line on the step. With one take it is one line and one Show. With several, each has its own.
export function HeldLine({takes,onShow}:{takes:readonly HeldTake[];onShow:(id:string)=>void}){
 if(!takes.length)return null;
 return <div className="lg-rv-held" role="group" aria-label="Held back under your likeness gate"><p className="lg-rv-heldline"><span>{heldLineWords(takes)}</span>{takes.length===1&&<button type="button" className="lg-link" aria-label={'Show the take held back, version '+takes[0].number} onClick={()=>onShow(takes[0].id)}>Show</button>}</p>
  {takes.length>1&&<ul className="lg-rv-heldlist">{takes.map(t=><li key={t.id}><span>{['v'+t.number,takeWords(t)].filter(Boolean).join(' · ')}</span><button type="button" className="lg-link" aria-label={'Show the take held back, version '+t.number} onClick={()=>onShow(t.id)}>Show</button></li>)}</ul>}</div>;
}
// What the covered panel says. The gate named is the one the take was held under, and failing that his figure as it stands now.
export function heldCoverWords(take:HeldTake,rules:RulesView):string{
 const gate=take.gate||(rules.likeness?.min?cutDown(rules.likeness.min,fineGate(rules.likeness.min)):null);
 return 'Held back by your likeness gate.'+(take.mean?' The session reports '+take.mean+(take.person?' for '+take.person:'')+'.':'')+(gate?' Your gate is '+gate+'.':'')+' It is kept as evidence'+(take.cost?' and its '+take.cost+' is counted.':'.');
}
// The panel that stands where the take would be drawn. It holds words and one button, and no picture: the take is drawn only after his tap, which writes nothing.
export function HeldCover({take,rules,onShow,onBack}:{take:HeldTake;rules:RulesView;onShow:()=>void;onBack?:()=>void}){
 return <div className="lg-card lg-rv-empty lg-rv-heldcover" role="group" aria-label={'Version '+take.number+', held back'}><span className="lg-rv-emptyicon"><Glyph name="hold" size={28}/></span><p className="lg-card-k">v{take.number} · held back</p>
  <h2 className="lg-title">Not shown until you ask</h2><p className="lg-sub">{heldCoverWords(take,rules)}</p>
  {take.stored?<button type="button" className="lg-btn lg-btn--sm" onClick={onShow}><span className="lg-btn-t"><span>Show me this one</span></span></button>:<p className="lg-rv-quiet">Its file is not stored, so there is nothing to show.</p>}
  {onBack&&<button type="button" className="lg-btn lg-btn--sm lg-btn--quiet" onClick={onBack}><span className="lg-btn-t"><span>Back to the step</span></span></button>}</div>;
}
// The one request that puts a held-back take up for review: its stored bytes become a new version at the step, as his own placement, with the take's tier at a clip.
export const putUpRequest=(stepId:string,take:Pick<HeldTake,'id'|'tier'>,clip:boolean):Record<string,unknown>=>({action:'place_existing',node_id:stepId,from:{version_id:take.id},...(clip&&take.tier?{tier:take.tier}:{})});
// The bar of a held-back take he is looking at. It decides nothing about the take: the one action puts it up as a new version, which he then decides like any other.
type HeldBarProps={take:HeldTake;shown:boolean;busy:boolean;blocked:boolean;onPutUp:()=>void;onBack:()=>void;currentNumber:number|null};
export function HeldBar({take,shown,busy,blocked,onPutUp,onBack,currentNumber}:HeldBarProps){
 return <div className="lg-bar lg-glass lg-over-media" role="group" aria-label="A take held back">
  <p className="lg-bar-status" role="status"><Glyph name="hold"/><span>{heldLabel(take)}</span></p>
  <p className="lg-bar-line">{shown?'It waits on nobody. Putting it up makes it a new version for you to decide.':'Held back under your likeness gate. It waits on nobody.'}</p>
  <div className="lg-bar-row"><button type="button" className="lg-btn" onClick={onBack}><span className="lg-btn-t"><span>{currentNumber?'Back to v'+currentNumber:'Back to the step'}</span></span></button>
   {shown&&<button type="button" className="lg-btn lg-btn--primary" disabled={blocked||!take.stored} onClick={onPutUp}><span className="lg-btn-t"><span>{busy?'Putting it up…':'Put this up for review'}</span></span></button>}</div>
 </div>;
}
