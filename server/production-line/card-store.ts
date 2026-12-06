import {z} from 'zod';
import {database} from '../../lib/db';
import {RuleError,issueWords,LINE_LIMITS,type Line} from '../../lib/production-line/model';
import {holdOn,HELD} from '../../lib/production-line/gate';
import {rulesOf,rulesUnread,stillsAtOnce} from './rules-store';
import {NO_SHOT_CARD} from '../../lib/production-line/rules';

import {unprintable,validateCard,canonicalCard,cardHash,readCardEntry,cardOpening,cardState,cardApprovedAt,readAnswers,CARD_LIMITS,CARD_ROWS,type CardBody,type CardEntry,type CardRegistry,type CardVersion,type CardDecision,type CardRowKey,type CardState} from '../../lib/production-line/cards';
import {cardOpens} from '../../lib/production-line/review-view';
export {readAnswers,readCardEntry,cardOpening,cardOpens,cardState,cardApprovedAt};
export type {CardRegistry,CardState};

// Shot cards (retired 2026-11-04: prepareCard below refuses both actions with NO_SHOT_CARD). A session sent a card before it bought a still, the relay carries it in, and the owner approves it or sends it back with his own lines. A card is
// words and it is free. Placing one decides nothing, and his approval of one approves no step and ticks no criterion: the rule that works out a step's state
// never reads a card. The commercial's record holds a card's id, hash and figures and none of its text. The text is one row of its own, written by the same save.
export const cardActions:ReadonlySet<unknown>=new Set(['relay_card','decide_card']);
const TABLE='production_line_cards',LINES='production_lines';
const noTable=(error:unknown)=>error instanceof Error&&/no such table/i.test(error.message);
const NOT_READY='This release has not finished setting up storage for shot cards, so none can be taken yet. Nothing was saved, and the card is tried again.';
// The limits live with the record's other limits once the rules part is joined. Until then they are read with the values the contract gives.
const limits=LINE_LIMITS as typeof LINE_LIMITS&{card_bytes?:number;cards_per_shot?:number},CARD_BYTES=limits.card_bytes??120000,PER_SHOT=limits.cards_per_shot??CARD_LIMITS.versions;
const bytes=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
type Carded=Line&{cards?:CardRegistry};
const SHA256=/^[a-f0-9]{64}$/;
// The cards of one shot as the record holds them. A key that cannot be read is said as that, since a reader never guesses a card's state.
function entryOf(line:Line,shotId:string):CardEntry {
  const cards=(line as Carded).cards,read=cards&&Object.prototype.hasOwnProperty.call(cards,shotId)?readCardEntry(cards[shotId]):null;
  if(read==='unread') throw new RuleError(422,'The cards on record for this shot could not be read, so nothing was saved.');
  return read||{versions:[],decisions:[]};
}
// The cards of one shot for the readers beside this file. A shot with no card, or with cards that cannot be read, has none.
export const cardEntryAt=(line:Line,shotId:string):CardEntry|null=>{const cards=(line as Carded).cards,read=cards&&Object.prototype.hasOwnProperty.call(cards,shotId)?readCardEntry(cards[shotId]):null;return read&&read!=='unread'?read:null;};
// Since when the current card of a shot has waited on him: since it was placed, or since he last took his approval of it back.
export function cardWaitingSince(entry:CardEntry,current:CardVersion):string {
  const taken=entry.decisions.filter(d=>d.card_id===current.id&&d.sha256===current.sha256&&d.decision==='withdrawn').map(d=>d.created_at).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1);
  return taken&&Date.parse(taken)>Date.parse(current.placed_at)?taken:current.placed_at;
}
function store(line:Line,shotId:string,entry:CardEntry) {
  const cards={...((line as Carded).cards||{}),[shotId]:entry};
  if(bytes(cards)>CARD_BYTES) throw new RuleError(413,'This commercial has reached its capacity for shot cards and the decisions on them. Decisions and notes on files are untouched. Export the review history and ask the producer to extend storage.');
  (line as Carded).cards=cards;
}

const common={project_id:z.string(),mode:z.enum(['pilot','validation']),event_id:z.string(),expected_revision:z.number().int().nonnegative()};
const shot=z.string().regex(/^[a-zA-Z0-9-]{1,100}$/,'Name the shot by its id'),hash=z.string().regex(SHA256,'Give the SHA-256 of the exact card');
const relayed=z.object({...common,action:z.literal('relay_card'),shot_id:shot,sha256:hash,card:z.unknown(),reply:z.literal('receipt').optional()}).strict();
const decided=z.object({...common,action:z.literal('decide_card'),shot_id:shot,card_id:z.string().min(1).max(120),sha256:hash,decision:z.enum(['approved','changes_requested','withdrawn']),stills:z.number().int().min(1).max(CARD_LIMITS.stills).optional(),lines:z.array(z.object({row:z.string().max(20).optional(),text:z.string().max(4000)}).strict()).max(CARD_LIMITS.lines).optional()}).strict();

// A card the relay carries in for a session. It is refused before anything is saved, in the words the session will read. Placing a card decides nothing.
async function prepareRelayCard(raw:Record<string,unknown>,line:Line,now:string,eventId:string) {
  const parsed=relayed.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,db=database();
  // With no table for its words a card has nowhere to live, so nothing is committed and the relay tries the same packet again.
  try {await db.prepare(`SELECT 1 FROM ${TABLE} LIMIT 1`).first();} catch(error) {if(noTable(error)) throw new RuleError(503,NOT_READY);throw error;}
  if(rulesUnread(line)) throw new RuleError(422,'The standing rules of this commercial could not be read, so no card is taken until the owner saves them again.');
  if(!rulesOf(line)?.cards) throw new RuleError(422,'Shot cards are not turned on for this commercial, so the card was not taken.');
  if(!line.shots.length||!line.owner.trim()||line.owner==='Owner assignment pending') throw new RuleError(422,'Save the owner and shot list first');
  if(!line.shots.some(s=>s.id===b.shot_id)) throw new RuleError(422,'This commercial has no shot with that id, so the card was not taken.');
  const {card,errors}=validateCard(b.card);if(!card) throw new RuleError(400,errors.join('; '));
  if(await cardHash(card)!==b.sha256) throw new RuleError(400,'The card does not match the SHA-256 it was sent under, so it was not taken.');
  const entry=entryOf(line,b.shot_id),current=entry.versions.at(-1);
  if(current?.sha256===b.sha256) throw new RuleError(409,'This exact card is already the current card of this shot.');
  if(!current&&card.revises) throw new RuleError(422,'This is the first card of this shot, so it replaces none. Send it with nothing under "revises".');
  if(current&&card.revises?.sha256!==current.sha256) throw new RuleError(422,`A later card names the card it replaces by its exact hash. The current card of this shot is v${current.number}.`);
  if(entry.versions.length>=PER_SHOT) throw new RuleError(422,`This shot already holds ${PER_SHOT} cards, which is as many as a shot takes. Tell the owner before sending another.`);
  // His hold on the shot's reference stops a card there as it stops a still.
  const hold=holdOn(line,b.shot_id+':reference');if(hold) throw new RuleError(422,HELD+hold.reason);
  const version:CardVersion={id:crypto.randomUUID(),number:(current?.number||0)+1,sha256:b.sha256,placed_at:now,by:card.produced_by,stills:card.stills,quote:card.quote,people:[...card.people]},revision=line.revision;
  store(line,b.shot_id,{versions:[...entry.versions,version],decisions:entry.decisions});
  return {
    details:{shot_id:b.shot_id,card_id:version.id,number:version.number,sha256:version.sha256,via:'relay',creates_review_decision:false,approves_no_step:true},result:{card_id:version.id,number:version.number},
    // The words of the card are written only if this save is the one that lands.
    extra:(d1:D1Database)=>[d1.prepare(`INSERT INTO ${TABLE} (id,project_id,shot_id,number,sha256,body,event_id,created_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM ${LINES} WHERE project_id=? AND revision=? AND last_event_id=?)`).bind(version.id,line.project_id,b.shot_id,version.number,version.sha256,canonicalCard(card),eventId,now,line.project_id,revision+1,eventId)]
  };
}
const CARD_ROW_KEYS:readonly string[]=CARD_ROWS.map(row=>row.key);
// The owner's word on one exact card: approve it, send it back with his own lines, or take an approval back. It is his alone, and it approves no step.
function prepareDecideCard(raw:Record<string,unknown>,line:Line,actor:string,now:string,eventId:string) {
  const parsed=decided.safeParse(raw);if(!parsed.success) throw new RuleError(400,issueWords(parsed.error.issues));
  const b=parsed.data,entry=entryOf(line,b.shot_id),current=entry.versions.at(-1),named=entry.versions.find(v=>v.id===b.card_id);
  if(!current||!named) throw new RuleError(404,'That card was not found for this shot.');
  if(named.id!==current.id) throw new RuleError(409,'A newer card replaced this one. Read the current card.');
  if(current.sha256!==b.sha256) throw new RuleError(409,'That hash does not match the current card. Read the current card before deciding.');
  if(entry.decisions.length>=CARD_LIMITS.decisions) throw new RuleError(422,`This shot already holds ${CARD_LIMITS.decisions} decisions on its cards, which is as many as it takes. Export the review history and ask the producer before adding another.`);
  const stands=cardState(entry),decision:CardDecision={id:eventId,card_id:current.id,sha256:current.sha256,decision:b.decision,actor,created_at:now};
  if(b.decision!=='approved'&&b.stills!==undefined) throw new RuleError(400,'The number of stills is given with an approval.');
  if(b.decision!=='changes_requested'&&b.lines!==undefined&&b.lines.length) throw new RuleError(400,'Lines are added when requesting changes.');
  if(b.decision==='approved') {
    // How many stills an approval opens is his number, and never more than the card asked for or than he allows at once for this commercial.
    const stills=b.stills??current.stills,most=stillsAtOnce(rulesOf(line));
    if(stills>current.stills) throw new RuleError(422,`This card asks for ${current.stills} still${current.stills===1?'':'s'}, so an approval cannot open ${stills}.`);
    if(stills>most) throw new RuleError(422,most===1?`This commercial takes one still at a time and this approval would open ${stills}. Lower the number to one, or allow more stills at once in the standing rules.`:`This commercial takes ${most} stills at once and this approval would open ${stills}. Lower the number.`);
    if(stands.state==='approved'&&stands.stills===stills) throw new RuleError(409,'This card is already approved. Nothing was changed.');
    if(stills<current.stills) decision.stills=stills;
  } else if(b.decision==='changes_requested') {
    if(!b.lines?.length) throw new RuleError(400,'Say what to change, in at least one line.');
    decision.lines=b.lines.map((said,i)=>{
      const words=said.text.trim();
      if(!words||words.length>CARD_LIMITS.line||unprintable(words)) throw new RuleError(400,`Line ${i+1}: write 1 to ${CARD_LIMITS.line} characters on one line.`);
      if(said.row!==undefined&&!CARD_ROW_KEYS.includes(said.row)) throw new RuleError(400,`Line ${i+1}: that is not a row of a shot card.`);
      return {...(said.row!==undefined?{row:said.row as CardRowKey}:{}),text:words};
    });
  } else if(stands.state!=='approved') throw new RuleError(422,'Nothing on this card is approved, so there is nothing to take back.');
  const after:CardEntry={versions:entry.versions,decisions:[...entry.decisions,decision]};store(line,b.shot_id,after);
  return {details:{shot_id:b.shot_id,card_id:current.id,sha256:current.sha256,decision:b.decision,...(decision.stills!==undefined?{stills:decision.stills}:{}),...(decision.lines?{lines:decision.lines}:{}),approves_no_step:true},result:{decision_id:eventId,card_id:current.id,state:cardState(after).state}};
}
export async function prepareCard(raw:Record<string,unknown>,line:Line,actor:string,now:string,eventId:string):Promise<{details:unknown;result:Record<string,unknown>;extra?:(db:D1Database)=>D1PreparedStatement[]}> {
  // The shot card step left the line on 2026-11-04. No card is taken from a session and none is decided, in one sentence, before anything is read or saved.
  // The cards already on record stay as they are, read by nobody on his page.
  if(raw.action==='relay_card'||raw.action==='decide_card') throw new RuleError(422,NO_SHOT_CARD+'.');
  return raw.action==='relay_card'?prepareRelayCard(raw,line,now,eventId):prepareDecideCard(raw,line,actor,now,eventId);
}
// One card's words, for the page. The record names the card and its hash, and the row has to agree with both.
export async function readCard(projectId:string,cardId:string) {
  const db=database(),stored=await db.prepare(`SELECT data FROM ${LINES} WHERE project_id=?`).bind(projectId).first<{data:string}>(),cards:unknown=stored?(JSON.parse(stored.data) as {cards?:unknown}).cards:undefined;
  for(const [shot_id,raw] of Object.entries(cards&&typeof cards==='object'&&!Array.isArray(cards)?cards:{})) {
    const entry=readCardEntry(raw),version=entry&&entry!=='unread'?entry.versions.find(v=>v.id===cardId):undefined;if(!version) continue;
    let row:{body:string;sha256:string}|null;
    try {row=await db.prepare(`SELECT body,sha256 FROM ${TABLE} WHERE id=? AND project_id=? AND shot_id=?`).bind(cardId,projectId,shot_id).first<{body:string;sha256:string}>();} catch(error) {if(noTable(error)) throw new RuleError(503,NOT_READY);throw error;}
    if(!row||row.sha256!==version.sha256) throw new RuleError(404,'The words of that card are not in storage.');
    return {card_id:version.id,shot_id,number:version.number,sha256:version.sha256,body:JSON.parse(row.body) as CardBody};
  }
  throw new RuleError(404,'That card was not found in this commercial.');
}
