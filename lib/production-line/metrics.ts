import {nodes,setAside,type Line} from './model';
import {gateFor,readGate,railFor,standingOf,plainText,type Gate,type GateStep,type Rail,type RailCell,type RailLook} from './gate';
import {spendWithSentBack,microOf,amountOf,SPEND_UNIT,type Amount} from './spend';
import {stillsAtOnce} from './rules';
import {cardOpening} from './cards';
// What the bar across a commercial shows, and the figures under it, worked out on read from the snapshot the review page already holds.
// The bar is built from the same gate and the same rail the page draws, so a segment can never say a step is open while a session's check reads it locked.
// Everything here is for reading. Nothing records or changes a decision, nothing opens work, and the rule that works out a step's state never reads any of it.
// frames stands in place of stills on a commercial moved to Frames: each shot's 3D frame and its still, counted together.
export type SegmentKey='pre'|'script'|'scene'|'voice'|'animatic'|'frames'|'stills'|'drafts'|'draft_cut'|'finals'|'music'|'endcard'|'final';
// How one step stands in a segment. waiting: his move. with_session: a file is there or on its way and the session has the next move. sent_back: he asked for changes.
// not_made: open, and nothing has been placed. locked: something above it has to be settled first. skipped: he marked it as not reviewed here.
export type BarState='approved'|'waiting'|'with_session'|'sent_back'|'not_made'|'locked'|'skipped';
// The seven counts of a segment add up to its total. words is its second line. first_step is what a tap opens: its first step that waits on him, or failing that its first step.
export type BarSegment={key:SegmentKey;label:string;step_ids:string[];total:number;approved:number;waiting:number;with_session:number;sent_back:number;not_made:number;locked:number;skipped:number;words:string;your_move:boolean;first_step:string};
// One shot in a row of tiles. look is one of the looks of the bar, so a tile is drawn with the marks the bar already has. version_id and mime name the file the tile is
// about; asset_id is there only while its bytes are stored, so a picture is never asked for that cannot be served.
export type BarTile={shot_id:string;name:string;step_id:string;state:BarState;state_words:string;look:RailLook;version_id:string|null;asset_id:string|null;mime:string|null};
// frames holds each shot's 3D frame on a commercial moved to Frames, beside its still in stills, and is empty on any other.
export type Bar={segments:BarSegment[];tiles:{frames?:BarTile[];stills:BarTile[];drafts:BarTile[];finals:BarTile[]}};
// Credits in HF. A figure is present only when it came to more than nothing: what sessions did not report is not known, and what is not known is never a zero.
export type LineCredits={spent?:Amount;kept?:Amount;sent_back?:Amount;at_risk?:Amount};
// How often a stage passed first time. decided counts its steps whose first decided file he approved or sent back, and approved_first those he approved. A stage with nothing decided is left out.
export type FirstPass={key:Exclude<SegmentKey,'pre'>;decided:number;approved_first:number};
// What his next approval opens. label is the session's own words when it reported them, and otherwise the steps the plan opens. cost is in HF, and only what a session reported.
// step_id names the step that approval is at, so the screen can say which file the figure belongs to and never leaves it to be taken for another's.
export type NextOpens={label:string;cost:Amount|null;step_id:string};
export type LineFigures={credits:LineCredits|null;first_pass:FirstPass[];next_opens:NextOpens|null};

type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const obj=(v:unknown):Obj=>isObj(v)?v:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown):string=>typeof v==='string'?v:'';
const own=(o:unknown,key:string):unknown=>isObj(o)&&Object.prototype.hasOwnProperty.call(o,key)?o[key]:undefined;
const EARLY=['script','scene','voice','animatic'],TAIL=['music','endcard','final'] as const;
export const SEGMENT_LABEL:Record<SegmentKey,string>={pre:'Pre-production',script:'Script',scene:'Scene',voice:'Voice',animatic:'Animatic',frames:'Frames',stills:'Stills',drafts:'480p drafts',draft_cut:'Draft cut',finals:'1080p finals',music:'Music',endcard:'End card',final:'Final cut'};
export const STATE_WORDS:Record<BarState,string>={approved:'Approved',waiting:'Your move',with_session:'With the session',sent_back:'Sent back',not_made:'Not made',locked:'Locked',skipped:'Skipped'};
const HELD=' · on hold';
// What a reference tile and the Stills segment say while a shot card is in play: it waits on him, he sent it back, or the session still owes it.
export const CARD_WORDS={waiting:'Card waiting on you',sent_back:'Card sent back',to_come:'With the session · card to come'} as const;

type FileRow={id:string;number:number;asset_id:string;mime:string};
type View={gate:Gate;rail:Rail;line:Obj;by:Map<string,GateStep>;cells:Map<string,RailCell>;scopes:Map<string,string[]>;shots:{id:string;title:string}[];files:Map<string,FileRow>;stored:Set<string>};
// Null when the gate cannot be read for this line. The page then draws the bar as it did before, and no figure is worked out from a reading that cannot be trusted.
function viewOf(snapshot:unknown):View|null{
 try{
  const s=obj(snapshot),line=obj(s.line),shots=arr(line.shots).map(obj).filter(shot=>str(shot.id)&&typeof shot.title==='string').map(shot=>({id:str(shot.id),title:str(shot.title)}));
  const gate=gateFor(snapshot,typeof s.server_time==='string'?s.server_time:'1970-01-01T00:00:00.000Z');if(!readGate(gate))return null;
  const rail=railFor(gate.steps,shots,gate.marks),files=new Map<string,FileRow>();
  for(const raw of arr(line.versions)){const v=obj(raw);if(str(v.id)&&typeof v.number==='number')files.set(str(v.id),{id:str(v.id),number:v.number,asset_id:str(v.asset_id),mime:str(v.mime)});}
  const stored=new Set(arr(s.assets).map(obj).filter(asset=>asset.available===true&&str(asset.id)).map(asset=>str(asset.id)));
  const scopes=new Map(arr(s.steps).map(obj).map(step=>[str(step.id),arr(step.scopes).filter((scope):scope is string=>typeof scope==='string')] as [string,string[]]));
  return {gate,rail,line,by:new Map(gate.steps.map(step=>[step.id,step])),cells:new Map(rail.cells.map(cell=>[cell.id,cell])),scopes,shots,files,stored};
 }catch{return null;}
}
// A blocked step that waits on him is drawn as waiting, as the bar draws it.
const shown=(cell:RailCell):RailLook=>cell.look==='blocked'&&cell.whose_move==='owner'?'waiting_on_you':cell.look;
// How a step stands, read from its cell of the bar. What waits on him comes first, whatever else is true of the step.
function stateOf(cell:RailCell,step:GateStep):BarState{
 // A still he approved stays approved while a newer card for its shot waits on him. The card is his move, and nothing a session sends takes a step out of the approved count.
 if(cell.whose_move==='owner'&&!(cell.card==='waiting'&&cell.look==='approved'))return 'waiting';
 // A card the session still owes, or one he sent back, is with the session whatever the step holds.
 if(cell.card==='to_come')return 'with_session';if(cell.card==='sent_back'&&cell.look==='changes_requested')return 'sent_back';
 if(cell.look==='approved'||cell.look==='draft_approved')return 'approved';
 if(cell.look==='not_reviewed_here')return 'skipped';
 if(cell.look==='changes_requested')return 'sent_back';
 if(cell.look==='with_producer')return step.current?'with_session':'not_made';
 // A blocked step with a retake open is the session's. Held by a step above it, it is locked until that step is settled.
 if(cell.look==='blocked')return cell.whose_move==='producer'?'with_session':'locked';
 return 'locked';
}
// card is there on a still whose shot card is in play. file is false on a still that waits on him for its card alone, with no file to decide.
type Item={step_id:string;state:BarState;look:RailLook;version_id:string|null;held:boolean;card?:'waiting'|'sent_back'|'to_come';file?:false};
const plain=(cell:RailCell,step:GateStep):Item=>({step_id:step.id,state:stateOf(cell,step),look:shown(cell),version_id:step.current?.version_id||null,held:step.held===true,...(cell.card?{card:cell.card}:{}),...(cell.card==='waiting'&&!step.awaiting_decision&&step.state!=='review'?{file:false as const}:{})});
// The versions of one step, oldest first, each with the tier on record beside it.
// beside: the version was never the current one of its step, as a take held back under his likeness gate or an option that is not the lead.
type Take={id:string;number:number;hash:string;tier:'draft'|'final'|null;beside:boolean};
function versionsAt(view:View,stepId:string):Take[]{
 return arr(view.line.versions).flatMap((raw):Take[]=>{const v=obj(raw),record=obj(own(view.line.candidates,str(v.id))),tier=record.tier;return v.node_id===stepId&&str(v.id)&&str(v.hash)&&typeof v.number==='number'?[{id:str(v.id),number:v.number,hash:str(v.hash),tier:tier==='draft'||tier==='final'?tier:null,beside:record.beside==='held_back'||record.beside==='alternate'}]:[];}).sort((a,b)=>a.number-b.number);
}
// A clip is one step that holds two files in turn, so it is read twice. As a draft: its current version while that is the 480p draft, and once a later file stands
// there, the newest draft beneath it, which counts when his approval of those bytes still stands. A draft beneath that he sent back reads sent back: he reviewed
// it and turned it down. A shot whose clip came with no draft, or whose draft was never decided or had its approval taken back, reads skipped here.
function asDraft(view:View,cell:RailCell,step:GateStep):Item{
 if(!step.current||step.tier==='draft')return plain(cell,step);
 const number=step.current.number,beneath=versionsAt(view,step.id).filter(v=>v.number<number&&v.tier==='draft'&&!v.beside).at(-1),scopes=view.scopes.get(step.id)||[];
 const said=beneath?standingOf(view.line,{id:step.id,role:step.role,depends_on:step.depends_on,scopes},beneath.id):null,approved=!!beneath&&(step.approved_draft_sha256===beneath.hash||said?.approved===true),back=!approved&&said?.rejected===true;
 return {step_id:step.id,state:approved?'approved':back?'sent_back':'skipped',look:approved?'draft_approved':back?'changes_requested':'not_reviewed_here',version_id:beneath?.id||null,held:step.held===true};
}
// Whether this clip went the draft route: a 480p draft is its version now, stands approved beneath its version, or was placed there at any time. Since
// 2026-10-27 no clip takes one, so a new commercial's clips never read this way; a record from before reads as it did.
const draftedAt=(view:View,step:GateStep):boolean=>step.tier==='draft'||!!step.approved_draft_sha256||versionsAt(view,step.id).some(v=>v.tier==='draft');
// As a final. A clip with no draft on record (every clip since 2026-10-27) is read as it stands: open and not made, with the session, waiting on him, or locked
// above. On the draft route it is locked until a draft is approved, open and not made once one is, and from then on whatever stands at the step. A clip
// placed with no tier is read as the finished clip.
function asFinal(view:View,cell:RailCell,step:GateStep):Item{
 if((step.current&&step.tier!=='draft')||!draftedAt(view,step))return plain(cell,step);
 const open=!!step.current&&cell.look==='draft_approved';
 return {step_id:step.id,state:open?'not_made':'locked',look:open?'with_producer':'locked',version_id:null,held:step.held===true};
}
const COUNTED:BarState[]=['approved','waiting','with_session','sent_back','not_made','locked','skipped'];
function segment(key:SegmentKey,items:Item[],one:boolean):BarSegment{
 const count=Object.fromEntries(COUNTED.map(state=>[state,items.filter(item=>item.state===state).length])) as Record<BarState,number>,total=items.length;
 // One step says how it stands. A row of shots says how many are approved once anything there is decided or waits, and before that the nearest thing to say.
 // Stills whose cards wait on him, with no file of theirs waiting, are said as that: nothing there is to be looked at but the card.
 const cards=items.filter(item=>item.card==='waiting'&&item.file===false).length,files=items.filter(item=>item.state==='waiting'&&item.file!==false).length;
 const words=cards&&!files?(cards===1?CARD_WORDS.waiting:cards+' cards waiting on you'):one?STATE_WORDS[items[0].state]:count.skipped===total?STATE_WORDS.skipped:count.locked===total?STATE_WORDS.locked:count.approved||count.waiting?count.approved+' of '+total+' approved':count.sent_back?count.sent_back+' sent back':count.with_session?count.with_session+' in the making':count.not_made?STATE_WORDS.not_made:STATE_WORDS.locked;
 // A card that waits on him is his move in the segment whatever its still reads, and the step a tap opens.
 const his=(item:Item)=>item.state==='waiting'||(item.card==='waiting'&&item.file===false);
 return {key,label:SEGMENT_LABEL[key],step_ids:items.map(item=>item.step_id),total,...count,words,your_move:items.some(his),first_step:(items.find(his)||items[0]).step_id};
}
export function barFor(snapshot:unknown):Bar|null{
 const view=viewOf(snapshot);if(!view)return null;
 const item=(id:string)=>{const cell=view.cells.get(id),step=view.by.get(id);return cell&&step?plain(cell,step):null;},each=(ids:readonly string[])=>ids.flatMap(id=>item(id)||[]);
 const early=each(EARLY),segments:BarSegment[]=[];
 // The four early steps fold into one quiet segment only when every one of them reads as not reviewed here. One he approved or sent back is in play, and each is then shown.
 if(early.length&&early.every(e=>e.state==='skipped'))segments.push(segment('pre',early,false));
 else for(const e of early)segments.push(segment(e.step_id as SegmentKey,[e],true));
 // One row for each column of the bar, so a shot is never drawn twice and the tiles stand in the order of the bar.
 const rows=view.rail.shots.map(shot=>{
  const still=shot.reference&&view.by.get(shot.reference.id),take=shot.clip&&view.by.get(shot.clip.id);
  const frame=shot.frame?view.by.get(shot.frame.id):undefined;
  return {shot,frame:shot.frame&&frame?plain(shot.frame,frame):null,still:shot.reference&&still?plain(shot.reference,still):null,draft:shot.clip&&take?asDraft(view,shot.clip,take):null,final:shot.clip&&take?asFinal(view,shot.clip,take):null,drafted:!!take&&draftedAt(view,take)};
 });
 const tile=(shot:{id:string;title:string},at:Item):BarTile=>{
  const file=at.version_id?view.files.get(at.version_id):undefined;
  return {shot_id:shot.id,name:plainText(shot.title,120),step_id:at.step_id,state:at.state,state_words:(at.card==='waiting'&&at.file===false?CARD_WORDS.waiting:at.card==='to_come'?CARD_WORDS.to_come:at.card==='sent_back'&&at.state==='sent_back'?CARD_WORDS.sent_back:STATE_WORDS[at.state]+(at.state==='approved'&&file?' v'+file.number:''))+(at.held?HELD:''),look:at.look,version_id:file?.id||null,asset_id:file&&view.stored.has(file.asset_id)?file.asset_id:null,mime:file?.mime||null};
 };
 const tiles:Bar['tiles']={stills:[],drafts:[],finals:[]};
 // On a commercial moved to Frames one stage holds each shot's 3D frame and its still, frame first, and says how many of each stand approved.
 const framed=rows.some(row=>!!row.frame);
 if(framed){
  const items=rows.flatMap(row=>[...(row.frame?[row.frame]:[]),...(row.still?[row.still]:[])]),made=segment('frames',items,false),of=(list:Item[])=>list.filter(item=>item.state==='approved').length;
  const frames=rows.flatMap(row=>row.frame?[row.frame]:[]),stills=rows.flatMap(row=>row.still?[row.still]:[]),fa=of(frames),total=frames.length;
  if(items.length)segments.push({...made,words:/card/i.test(made.words)?made.words:'3D '+(fa===total?String(total):fa+' of '+total)+' · stills '+of(stills)});
  tiles.frames=rows.flatMap(row=>row.frame?[tile(row.shot,row.frame)]:[]);
 }
 // The Drafts row and the draft cut are drawn only for a commercial that has a 480p draft or a draft cut on record (2026-10-27). Every other commercial
 // goes from its stills to its 1080p finals, and no empty Drafts row stands between them.
 const drafted=rows.some(row=>row.drafted)||view.by.has('draft_cut');
 for(const [key,from] of [['stills','still'],['drafts','draft'],['finals','final']] as const){
  if(key==='drafts'&&!drafted)continue;
  const items=rows.flatMap(row=>row[from]?[{shot:row.shot,at:row[from] as Item}]:[]);
  if(items.length&&!(framed&&key==='stills'))segments.push(segment(key,items.map(x=>x.at),false));tiles[key]=items.map(x=>tile(x.shot,x.at));
  // The 480p draft cut stands between the drafts it is made from and the finals it opens, while the commercial has the step.
  const cut=key==='drafts'?item('draft_cut'):null;if(cut)segments.push(segment('draft_cut',[cut],true));
 }
 for(const e of each(TAIL))segments.push(segment(e.step_id as SegmentKey,[e],true));
 return {segments,tiles};
}
// The step the page opens on: the first that waits on him; failing that the first that is a session's move and holds a file, as a still he sent back does; failing
// that the first that holds a file at all; failing that the first empty step a session may make; and failing that the first step. An open step with nothing placed
// is a session's move too, and it is passed over while any step holds a file, so what he opens on is never an empty step while his files sit elsewhere. Null when
// the gate cannot be read. The review page applies the same order in its own openingStep, which also has an answer where the gate cannot be read.
export function openingStepFor(snapshot:unknown):string|null{
 const view=viewOf(snapshot);if(!view)return null;const cells=view.rail.cells,has=(cell:RailCell)=>!!str(own(view.line.current,cell.id));
 return (cells.find(cell=>cell.whose_move==='owner')||cells.find(cell=>cell.whose_move==='producer'&&has(cell))||cells.find(has)||cells.find(cell=>cell.whose_move==='producer')||cells[0])?.id||null;
}

const some=(a:Amount):Amount|undefined=>{const value=microOf(a);return value!==null&&value>BigInt(0)?a:undefined;};
// The first file at a step that he decided: approved in full, or sent back. A file he never decided, such as one its session withdrew, is passed over.
// One he began to approve and that was then replaced did not pass. The file now at the step leaves it undecided until he has decided that file in full.
function firstDecided(view:View,versions:{id:string;hash:string}[],scopes:string[],currentId:string):'approved'|'sent_back'|null{
 for(const v of versions){
  const said=arr(view.line.decisions).filter(d=>!setAside(d)).map(obj).filter(d=>d.version_id===v.id&&d.hash===v.hash),latest=new Map<string,string>();if(!said.length)continue;
  for(const d of said)for(const scope of arr(d.scopes))if(typeof scope==='string')latest.set(scope,str(d.decision));
  if(said.some(d=>d.decision==='changes_requested'))return 'sent_back';
  if(scopes.length>0&&scopes.every(scope=>latest.get(scope)==='approved'))return 'approved';
  if(v.id===currentId)return null;
  if(said.some(d=>d.decision==='approved'))return 'sent_back';
 }
 return null;
}
const SHORT:Record<string,string>={script:'the script',scene:'the scene',voice:'the voice proof',animatic:'the animatic',music:'the music',endcard:'the end card',final:'the full cut'};
function nextOpens(view:View):NextOpens|null{
 const cell=view.rail.cells.find(c=>c.whose_move==='owner'),step=cell&&view.by.get(cell.id),marked=new Set(view.gate.marks.map(mark=>mark.step));
 const settled=(id:string)=>{const d=view.by.get(id);return !!d&&(d.state==='skipped'||(d.state==='approved'&&!(d.role==='clip'&&d.tier==='draft')));};
 // A shot card that waits on him, with no file of its step to decide: approving it opens the stills the card asks for, at the card's own quote when that is in HF.
 // That is said only where the still is otherwise open. Behind a step that is not settled, under a hold, or at a still he has already approved, his approval of
 // the card opens no purchase yet, and nothing is claimed.
 if(cell?.card==='waiting'&&step?.card&&!step.awaiting_decision&&step.state!=='review'){
  if(step.state==='approved'||step.state==='locked'||step.held===true||marked.has(step.id)||!step.depends_on.every(settled))return null;
  // His approval opens the stills the card asks for and never more than he allows at once, which is one until he turns stills at once on. The quote is the
  // session's own for all the stills the card asks for together, so where fewer are opened it is no figure for them, and none is given.
  const name=plainText(view.shots.find(s=>s.id===step.shot_id)?.title||'',120),{stills,quote}=cardOpening(step.card,stillsAtOnce(view.gate.rules));
  const cost=quote?.unit===SPEND_UNIT&&(microOf(quote)||BigInt(0))>BigInt(0)?{amount_minor:quote.amount_minor,scale:quote.scale}:null;return {label:(stills===1?'the still':stills+' stills')+' for '+name,cost,step_id:step.id};
 }
 if(!step?.current)return null;
 // What the session that placed the file said approving it opens. Quotes are added only when every one is in HF, and a sum that came to nothing is left out.
 const record=obj(own(view.line.candidates,step.current.version_id)),unlocks=record.via==='relay'?arr(record.unlocks).map(obj).filter(u=>str(u.label)):[];
 if(unlocks.length){
  const quotes=unlocks.map(u=>obj(u.quote).unit===SPEND_UNIT?microOf(u.quote):null),sum=quotes.every(q=>q!==null)?quotes.reduce<bigint>((total,q)=>total+(q as bigint),BigInt(0)):BigInt(0);
  return {label:plainText(unlocks.map(u=>str(u.label)).join(', '),400),cost:sum>BigInt(0)?amountOf(sum):null,step_id:step.id};
 }
 // Failing that, what the plan opens: a draft he approves (on a record from before 2026-10-27) opens its final, and any other approval opens each step that waits on nothing else.
 const shot=(id:string|null)=>plainText(view.shots.find(s=>s.id===id)?.title||'',120);
 if(step.role==='clip'&&step.tier==='draft')return {label:'the 1080p final for '+shot(step.shot_id),cost:null,step_id:step.id};
 const opened=view.gate.steps.filter(d=>d.depends_on.includes(step.id)&&!d.current&&d.held!==true&&!marked.has(d.id)&&d.depends_on.every(id=>id===step.id||settled(id)));
 if(!opened.length)return null;
 // A 3D frame he approves opens its shot's still, which waits on it without being one of its inputs.
 if(step.role==='frame'){const still=view.by.get(step.shot_id+':reference');return still&&!still.current&&still.held!==true?{label:'the still for '+shot(step.shot_id),cost:null,step_id:step.id}:null;}
 const name=(d:GateStep)=>d.role==='reference'?'the still for '+shot(d.shot_id):d.role==='clip'?'the 1080p final for '+shot(d.shot_id):SHORT[d.id]||plainText(d.title,120);
 const kinds=new Set(opened.map(d=>d.role)),label=opened.length===1?name(opened[0]):kinds.size===1&&kinds.has('reference')?opened.length+' stills':kinds.size===1&&kinds.has('clip')?opened.length+' clips':opened.length<=4?opened.map(name).join(', '):opened.length+' steps';
 return {label,cost:null,step_id:step.id};
}
export function lineFigures(snapshot:unknown):LineFigures{
 const view=viewOf(snapshot),{spend,sent_back}=spendWithSentBack(snapshot),totals=spend.totals;
 // With nothing reported in HF, what was spent is not known, and no figure is given.
 const spent=some(totals.spent),kept=some(totals.kept),back=some(sent_back),risk=some(totals.at_risk);
 const credits:LineCredits|null=spent?{spent,...(kept?{kept}:{}),...(back?{sent_back:back}:{}),...(risk?{at_risk:risk}:{})}:null;
 if(!view)return {credits,first_pass:[],next_opens:null};
 let plan:{id:string;role:string;scopes:string[]}[]=[];try{plan=nodes(view.line as unknown as Line);}catch{plan=[];}
 const tally=new Map<FirstPass['key'],FirstPass>(),note=(key:FirstPass['key'],how:'approved'|'sent_back'|null)=>{if(!how)return;const at=tally.get(key)||{key,decided:0,approved_first:0};tally.set(key,at);at.decided++;if(how==='approved')at.approved_first++;};
 for(const node of plan){
  const all=versionsAt(view,node.id),current=str(own(view.line.current,node.id));
  if(node.role==='clip'){note('drafts',firstDecided(view,all.filter(v=>v.tier==='draft'),node.scopes,current));note('finals',firstDecided(view,all.filter(v=>v.tier!=='draft'),node.scopes,current));}
  else note(node.role==='reference'?'stills':node.role==='frame'?'frames':node.id as FirstPass['key'],firstDecided(view,all,node.scopes,current));
 }
 const order:FirstPass['key'][]=['script','scene','voice','animatic','frames','stills','drafts','draft_cut','finals','music','endcard','final'];
 return {credits,first_pass:order.flatMap(key=>tally.get(key)||[]),next_opens:nextOpens(view)};
}
