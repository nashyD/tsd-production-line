import {database} from '../../lib/db';

// What the relay window of a commercial last said of the spend guard in its session's folder. The relay's check carries one of four words: on (the guard
// refuses and ran in the last five minutes), watch (it records and refuses nothing), idle (its state file is older) and none (no state file that can be
// read). The word is the relay's own reading of a file in the session's folder, so it is a report: it opens no work, no rule of a step reads it, and a
// database that has not received the table yet has no word to show. Only a relay window of this release sends the word, so a row under three minutes old
// also says that such a window is asking for this commercial. The row is read first and written only when it is missing, a minute old or says another word.
export const GUARD_WORDS=['on','watch','idle','none'] as const;
export type GuardWord=typeof GUARD_WORDS[number];
export type GuardBeat={state:GuardWord;seen_at:string};
export const isGuardWord=(value:unknown):value is GuardWord=>typeof value==='string'&&(GUARD_WORDS as readonly string[]).includes(value);
// A relay window of this release counts as asking while its last word is younger than this.
export const GUARD_FRESH_MS=180000;
const TABLE='production_line_guard_beats',BEAT_MS=60000;
const noTable=(error:unknown)=>error instanceof Error&&/no such table/i.test(error.message);
const read=(row:{state:string;seen_at:string}|null|undefined):GuardBeat|null=>row&&isGuardWord(row.state)&&Number.isFinite(Date.parse(row.seen_at))?{state:row.state,seen_at:row.seen_at}:null;
// Never fails the check it rides on: a word that cannot be written is only a line the page does not show.
// known: the row as the relay's check has just read it (null when there is none), so the read is not made twice. Without it the row is read here.
export async function guardSeen(projectId:string,word:GuardWord,now:number=Date.now(),known?:{state:string;seen_at:string}|null) {
  try {
    const db=database(),due=new Date(now-BEAT_MS).toISOString(),row=known!==undefined?known:await db.prepare(`SELECT state,seen_at FROM ${TABLE} WHERE project_id=?`).bind(projectId).first<{state:string;seen_at:string}>();
    if(row&&row.state===word&&row.seen_at>due) return;
    // The same test again in the write, so two checks that both read an old row leave one time and never move it backwards.
    await db.prepare(`INSERT INTO ${TABLE} (project_id,state,seen_at) VALUES (?,?,?) ON CONFLICT(project_id) DO UPDATE SET state=excluded.state,seen_at=excluded.seen_at WHERE ${TABLE}.seen_at<=? OR (${TABLE}.state<>excluded.state AND ${TABLE}.seen_at<=excluded.seen_at)`).bind(projectId,word,new Date(now).toISOString(),due).run();
  } catch {/* The next check writes it. */}
}
export async function guardBeat(projectId:string):Promise<GuardBeat|null> {
  try {return read(await database().prepare(`SELECT state,seen_at FROM ${TABLE} WHERE project_id=?`).bind(projectId).first<{state:string;seen_at:string}>());}
  catch(error) {if(noTable(error)) return null;throw error;}
}
export async function guardBeats():Promise<Map<string,GuardBeat>> {
  try {
    const rows=await database().prepare(`SELECT project_id,state,seen_at FROM ${TABLE}`).all<{project_id:string;state:string;seen_at:string}>(),out=new Map<string,GuardBeat>();
    for(const row of rows.results) {const beat=read(row);if(beat) out.set(row.project_id,beat);}
    return out;
  } catch(error) {if(noTable(error)) return new Map();throw error;}
}
// Whether a relay window of this release asked for this commercial in the last three minutes. Unknown reads as no.
export const relayOfThisRelease=(beat:GuardBeat|null,now:number=Date.now())=>!!beat&&now-Date.parse(beat.seen_at)<GUARD_FRESH_MS;
