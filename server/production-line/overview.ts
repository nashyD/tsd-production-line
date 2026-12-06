import {leads,people} from './leads';
import {database} from '../../lib/db';
import {listedIds,type RolloutStage} from '../../lib/production-line/rollout';
import {waitingRegistrations} from './registration-store';
import type {RegistrationView} from '../../lib/production-line/registrations';
import {seedLine,nodes,statusFor,activeSkip,framesOn,oneAnimatic,type Line,type Availability} from '../../lib/production-line/model';
import {keepableApprovals} from '../../lib/production-line/keep-approvals';
import {gateFor,railFor,type Tier,type RailLook} from '../../lib/production-line/gate';
import {waitingSince,reportedFigures} from '../../lib/production-line/candidates';
import type {Reading} from '../../lib/production-line/accounts';
import {rolloutFor,rolloutRows} from './rollout-store';
import {storageFor} from './store';
import {withRecords} from './candidate-store';
import {latestAccountReadings} from './account-store';
import {relayBeats,type RelayBeat} from './relay-beat';
import {lineFigures,type LineCredits,type FirstPass} from '../../lib/production-line/metrics';
import {lastDecisionOf,newestDecision,type LastDecision} from '../../lib/production-line/pending-save';
import {deliveryFor} from './delivery-store';
import {guardBeats,type GuardBeat} from './guard-beat';
import {openAsksByCommercial,type AskView} from './ask-store';
import {rulesOf,stillsAtOnce} from './rules-store';
import {cardEntryAt,cardState,cardWaitingSince,cardOpening,cardOpens} from './card-store';

// The home page's one read: where every commercial the release lists stands, and what waits on the owner. Each open
// commercial is its own gate projection, worked out from the saved record and the asset rows alone. No stored object is
// checked, so the reply is labelled unverified and nothing here can open work: a session reads only the verified gate.
// It carries step ids and titles, version ids and counts and, for a waiting file a session placed, the charge and the one
// quote that session reported. Of his decisions it carries one thing: the step, the kind and the time of the newest that
// stands, with how far it has got on its way to a session. No note, reason, file name, hash, source, job id, audit,
// decision id, account or viewer id leaves through it, a closed commercial gives its stage and nothing else, and the
// validation workspace is never read.
// waiting is in the order of the bar. since is when that version began to wait on him: when it was placed, or when he last took his approval of it back.
// cost and opens are present only on a file a session placed that reported them: the charge of its job, and the quote of the one job it says approving opens.
// figures: the credits and the first-pass counts the bar of the review page shows, worked out by the same rule from the same record. What an approval opens is left
// out, since that is a session's own words. last_decision: the newest decision that stands, as a step, what it was, when, and how far it has got on its way to a
// session. It carries no note, no version id and no decision id. Both are absent for a closed commercial and for one that could not be worked out.
export type OverviewFigures={credits:LineCredits|null;first_pass:FirstPass[]};
// Release 20. A shot card that waits on him is a row of its own, with kind "card": the reference step of its shot, the shot's name, the card's id and number, since
// when it has waited, and what approving it opens, in the words the review page uses: the stills the card asks for and never more than he takes at once, with the
// session's own quote only where it is the quote for exactly those stills. A file row carries no kind. waiting_count counts both. guard is what the relay last said of the spend guard in that commercial's session, or null. asks are the questions sessions
// have asked that are still open, in the form the review page reads them, and asks_open is how many. A question is not counted in waiting_count.
export type OverviewFile={step_id:string;title:string;version_id:string;number:number;tier:Tier;since:string;cost?:string;opens?:string;framing_exception?:true;framing_kind?:'placement_difference'};
export type OverviewCard={kind:'card';step_id:string;title:string;card_id:string;number:number;since:string;opens:string};
export type OverviewWaiting=OverviewFile|OverviewCard;
// frames is there for a commercial at review: whether it has moved to Frames, the revision of the record read, and how many shots it has. The home page's
// one tap moves each one that has not, at that revision.
// keep is there for a commercial at review where a new voice re-opened clips whose files he approved: the revision read and each clip
// the Keep approvals card offers, so the home page can keep them with one tap of his as the commercial's page does.
// lead: the person the owner made the lead of this commercial, by id and name; left out when the owner leads it.
// delivered: delivered under release H, listed as delivered with no figures of its own.
export type OverviewCommercial={delivered?:true;lead?:{person_id:string;name:string};keep?:{revision:number;items:{step:string;version_id:string;title:string}[]};frames?:{moved:boolean;revision:number;shots:number};project_id:string;title:string;stage:RolloutStage;waiting:OverviewWaiting[];waiting_count:number;shots_done:number;shots_total:number;with_producer:number;rail:{id:string;look:RailLook}[];poster:{version_id:string;asset_id:string;mime:string;url:string}|null;holds:number;relay:RelayBeat|null;guard:GuardBeat|null;asks_open:number;asks:AskView[];figures?:OverviewFigures;last_decision?:LastDecision|null;unread?:true};
// registrations: the new commercials drafted on his words that wait on his own Approve, with the commercial each came through. Only
// there when one waits, so a home page with none reads as before.
export type OverviewRegistration=RegistrationView&{via_title:string};
export type Overview={server_time:string;unverified:true;account_readings:Reading[];commercials:OverviewCommercial[];registrations?:OverviewRegistration[]};
const MAX_WAITING=40;
const closed=(project_id:string,title:string,stage:RolloutStage):OverviewCommercial=>({project_id,title,stage,waiting:[],waiting_count:0,shots_done:0,shots_total:0,with_producer:0,rail:[],poster:null,holds:0,relay:null,guard:null,asks_open:0,asks:[]});
type Beats={relay:RelayBeat|null;guard:GuardBeat|null;asks:AskView[]};
type AssetRow={id:string;stored:number;expected_sha256:string|null;expected_size:number|null};

async function open(projectId:string,title:string,rollout:NonNullable<Awaited<ReturnType<typeof rolloutFor>>>,now:string,{relay,guard,asks}:Beats):Promise<OverviewCommercial> {
  const db=database(),storage=storageFor('pilot',projectId);
  const [lines,rows]=await db.batch<{data:string;revision:number}|AssetRow>([
    db.prepare(`SELECT data,revision FROM ${storage.lines} WHERE project_id=?`).bind(projectId),
    db.prepare(`SELECT id,r2_key IS NOT NULL AS stored,expected_sha256,expected_size FROM ${storage.assets} WHERE project_id=? AND stage_id LIKE ?`).bind(projectId,storage.assetPrefix+'%')
  ]);
  const row=lines.results[0] as {data:string;revision:number}|undefined,line:Line=row?{...JSON.parse(row.data),revision:row.revision}:seedLine(projectId);
  if(line.project_id!==projectId) return {...closed(projectId,title,rollout.stage),relay,guard,unread:true};
  withRecords(line);
  // A file counts as stored when its row names an object for the exact bytes of its version. The object itself is not looked at here.
  const versions=new Map(line.versions.map(version=>[version.asset_id,version])),available:Availability={};
  for(const asset of rows.results as AssetRow[]) {const version=versions.get(asset.id);available[asset.id]=!!asset.stored&&!!version&&asset.expected_sha256===version.hash&&asset.expected_size===version.size;}
  const steps=nodes(line).map(node=>{const skip=activeSkip(line,node.id);return {...node,...statusFor(line,node.id,available),...(skip?{skip:{created_at:skip.created_at}}:{})};});
  const gate=gateFor({mode:'pilot',rollout,line,steps},now),rail=railFor(gate.steps,line.shots,gate.marks),by=new Map(line.versions.map(version=>[version.id,version]));
  // The files that wait on him are the cells that are his move for their file. Once the bar also reads a waiting card as his move, the files are counted on
  // the bar as it reads without its cards, so a card is never listed as a file and a step with a card and a still both waiting is counted twice, once for each.
  const carded=gate.steps.some(step=>'card' in step||'card_required' in step),plain=carded?railFor(gate.steps.map(step=>{const {card:_card,card_required:_required,...rest}=step as typeof step&{card?:unknown;card_required?:unknown};void _card;void _required;return rest;}),line.shots,gate.marks):rail;
  const mine=plain.cells.filter(cell=>cell.whose_move==='owner'),current=(id:string)=>by.get(gate.steps.find(step=>step.id===id)?.current?.version_id||'');
  const fileAt=new Map(mine.flatMap((cell):[string,OverviewFile][]=>{const version=current(cell.id);return version?[[cell.id,{step_id:cell.id,title:cell.title,version_id:version.id,number:version.number,tier:cell.tier,since:waitingSince(line,version),...reportedFigures(line.candidates?.[version.id]),...(line.candidates?.[version.id]?.producer_review?.framing_exception?{framing_exception:true as const,...(line.candidates[version.id].producer_review!.framing_exception!.kind==='placement_difference'?{framing_kind:'placement_difference' as const}:{})}:{})}]]:[];}));
  // A shot card waits on him while the card rule is on, the commercial is at review and the newest card of the shot is undecided, or his approval of it was taken back.
  const atOnce=stillsAtOnce(rulesOf(line));
  const cardAt=new Map(rollout.stage==='review'&&rulesOf(line)?.cards?line.shots.flatMap((shot):[string,OverviewCard][]=>{
    const entry=cardEntryAt(line,shot.id),stands=entry?cardState(entry):null,card=stands?.current;if(!entry||!card||stands.state!=='waiting') return [];
    const opening=cardOpening(card,atOnce);
    return [[shot.id+':reference',{kind:'card',step_id:shot.id+':reference',title:shot.title,card_id:card.id,number:card.number,since:cardWaitingSince(entry,card),opens:cardOpens(opening.stills,opening.quote)}]];
  }):[]);
  // In the order of the bar, a shot's card before its still.
  const waiting=plain.cells.flatMap((cell):OverviewWaiting[]=>[...(cardAt.has(cell.id)?[cardAt.get(cell.id) as OverviewCard]:[]),...(fileAt.has(cell.id)?[fileAt.get(cell.id) as OverviewFile]:[])]).slice(0,MAX_WAITING);
  // One still for the tile: the first image that waits on him, or failing that the newest image he approved. Its bytes must be stored.
  const image=(id:string)=>{const version=current(id);return version&&/^image\/(png|jpeg|webp)$/.test(version.mime)&&available[version.asset_id]?version:undefined;};
  const still=mine.map(cell=>image(cell.id)).find(Boolean)||rail.cells.filter(cell=>cell.look==='approved').map(cell=>image(cell.id)).filter(Boolean).at(-1);
  // Neither of the two below can take the commercial down: one that cannot be worked out is left out, and the home page then says nothing of it.
  const more:{figures?:OverviewFigures;last_decision?:LastDecision|null}={};
  try {const {credits,first_pass}=lineFigures({mode:'pilot',rollout,line,steps,server_time:now});more.figures={credits,first_pass};} catch { /* Left out. */ }
  // The history rows saved since the newest decision say which revision it was saved at, so a decision the relay stopped short of is told from one it carried.
  try {
    const newest=newestDecision(line),since=newest?await db.prepare(`SELECT id,created_at FROM ${storage.events} WHERE project_id=? AND created_at>=(SELECT created_at FROM ${storage.events} WHERE id=? AND project_id=?) ORDER BY created_at,id`).bind(projectId,newest.id,projectId).all<{id:string;created_at:string}>():null;
    more.last_decision=newest?lastDecisionOf(line,await deliveryFor(projectId,line),since?.results||[]):null;
  } catch { /* Left out. */ }
  const done=rail.shots.filter(shot=>{const cells=[shot.reference,shot.clip].filter(cell=>!!cell);return cells.length>0&&cells.every(cell=>cell!.look==='approved');}).length;
  return {
    project_id:projectId,title,stage:rollout.stage,waiting,waiting_count:plain.counts.waiting_on_you+cardAt.size,shots_done:done,shots_total:rail.shots.length,
    // A step is the producer's move only while a session's file can be taken: at review, with the owner and the shot list saved and room left.
    // A marked step he sent back takes none, so the rail reads it as nobody's and it is not counted here.
    with_producer:gate.stage==='review'?rail.cells.filter(cell=>cell.whose_move==='producer').length:0,
    // A blocked step that waits on him is drawn as waiting, as it is on the review page.
    rail:rail.cells.map(cell=>({id:cell.id,look:cell.look==='blocked'&&cell.whose_move==='owner'?'waiting_on_you':cell.look})),
    poster:still?{version_id:still.id,asset_id:still.asset_id,mime:still.mime,url:'/api/production-line?project_id='+encodeURIComponent(projectId)+'&asset_id='+encodeURIComponent(still.asset_id)}:null,
    holds:gate.holds?.length||0,relay,guard,asks_open:asks.length,asks,...more,
    // A commercial on one Animatic keeps its Animatic, so the home page offers it no move to Frames.
    ...(rollout.stage==='review'&&!oneAnimatic(line)?{frames:{moved:framesOn(line),revision:line.revision,shots:line.shots.length}}:{}),
    ...(()=>{if(rollout.stage!=='review')return {};let items:{step:string;version_id:string;title:string}[]=[];try{items=keepableApprovals(line,available).map(k=>({step:k.step,version_id:k.version_id,title:k.title}));}catch{/* A record the rule cannot read offers nothing. */}return items.length?{keep:{revision:line.revision,items}}:{};})()
  };
}
export async function overview():Promise<Overview> {
  const db=database(),now=new Date().toISOString(),ids=listedIds(),commercials:OverviewCommercial[]=[];
  const projects=await db.prepare(`SELECT id,data FROM projects WHERE id IN (${ids.map(()=>'?').join(',')})`).bind(...ids).all<{id:string;data:string}>();
  const titles=new Map(projects.results.map(row=>[row.id,JSON.parse(row.data) as {title?:unknown;kind?:unknown}])),[beats,guards,asked,led,stages]=await Promise.all([relayBeats(),guardBeats(),openAsksByCommercial(Date.parse(now)),leads(),rolloutRows()]);
  const named=new Map([...people().values()].map(p=>[p.id,p.name])),leadOn=(id:string)=>led[id]?{lead:{person_id:led[id],name:named.get(led[id])||led[id]}}:{};
  // The order of the release's own list. A commercial it does not name is never listed, whatever the database holds.
  for(const id of ids) {
    const project=titles.get(id);if(!project||project.kind!=='film_commercial') continue;
    const title=typeof project.title==='string'?project.title:id,rollout=await rolloutFor(id,stages);
    // A delivered commercial waits on no one and is read on its own page: it is listed as delivered, with nothing worked out for it.
    if(rollout?.delivered) {commercials.push({...closed(id,title,rollout.stage),delivered:true});continue;}
    if(!rollout||rollout.stage==='disabled') {commercials.push({...closed(id,title,'disabled'),...leadOn(id)});continue;}
    // One commercial whose record cannot be worked out never hides the others. It says so and shows no figure of its own.
    // A question is answered at review only, so it is listed for a commercial at review only.
    const relay=beats.get(id)||null,guard=guards.get(id)||null,asks=rollout.stage==='review'?asked.get(id)||[]:[];
    try {commercials.push({...await open(id,title,rollout,now,{relay,guard,asks}),...leadOn(id)});} catch {commercials.push({...closed(id,title,rollout.stage),relay,guard,unread:true,...leadOn(id)});}
  }
  const waiting=(await waitingRegistrations()).map(r=>({...r,via_title:typeof titles.get(r.via)?.title==='string'?String(titles.get(r.via)?.title):r.via}));
  return {server_time:now,unverified:true,account_readings:await latestAccountReadings(),commercials,...(waiting.length?{registrations:waiting}:{})};
}
