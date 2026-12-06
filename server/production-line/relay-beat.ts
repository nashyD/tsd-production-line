import {database} from '../../lib/db';

// When the relay window of a commercial was last seen asking, and when it last placed a file. The relay's own check
// carries relay=1 and the row is written at most once every 20 seconds, so a phone can tell whether the relay on the Mac is
// alive. It is two times per commercial and nothing else: it opens no work, it is never read by any rule, and a
// database that has not received the table yet simply has no beat to show. The relay asks every few seconds, so the
// row is read first and written only when it is missing or 20 seconds old: a check is a read, and three a minute are a write.
// The review screen calls the relay closed once it has not been seen for 60 seconds. A beat written once a minute would be up to a minute old while the
// relay runs, so that line would come and go on a phone. At 20 seconds a relay that is running is never read as closed.
export type RelayBeat={last_seen:string;last_carried:string|null};
const TABLE='production_line_relay_beats',BEAT_MS=20000;
const noTable=(error:unknown)=>error instanceof Error&&/no such table/i.test(error.message);
// Never fails the request it rides on: a heartbeat that cannot be written is only a line the phone does not show.
async function quietly(write:()=>Promise<unknown>) {try {await write();} catch {/* The next check writes it. */}}
// known: the row as the relay's check has just read it (null when there is none), so the read is not made twice. Without it the row is read here.
export const relaySeen=(projectId:string,now:number=Date.now(),known?:{last_seen:string}|null)=>quietly(async()=>{
  const db=database(),due=new Date(now-BEAT_MS).toISOString(),row=known!==undefined?known:await db.prepare(`SELECT last_seen FROM ${TABLE} WHERE project_id=?`).bind(projectId).first<{last_seen:string}>();
  if(row&&row.last_seen>due) return;
  // The same test again in the write, so two checks that both read an old row leave one time and never move it backwards.
  await db.prepare(`INSERT INTO ${TABLE} (project_id,last_seen,last_carried) VALUES (?,?,NULL) ON CONFLICT(project_id) DO UPDATE SET last_seen=excluded.last_seen WHERE ${TABLE}.last_seen<=?`).bind(projectId,new Date(now).toISOString(),due).run();
});
export const relayCarried=(projectId:string,now:number=Date.now())=>quietly(()=>database().prepare(`INSERT INTO ${TABLE} (project_id,last_seen,last_carried) VALUES (?,?,?) ON CONFLICT(project_id) DO UPDATE SET last_seen=excluded.last_seen,last_carried=excluded.last_carried`).bind(projectId,new Date(now).toISOString(),new Date(now).toISOString()).run());
export async function relayBeat(projectId:string):Promise<RelayBeat|null> {
  try {const row=await database().prepare(`SELECT last_seen,last_carried FROM ${TABLE} WHERE project_id=?`).bind(projectId).first<RelayBeat>();return row?{last_seen:row.last_seen,last_carried:row.last_carried}:null;}
  catch(error) {if(noTable(error)) return null;throw error;}
}
export async function relayBeats():Promise<Map<string,RelayBeat>> {
  try {const rows=await database().prepare(`SELECT project_id,last_seen,last_carried FROM ${TABLE}`).all<RelayBeat&{project_id:string}>();return new Map(rows.results.map(row=>[row.project_id,{last_seen:row.last_seen,last_carried:row.last_carried}]));}
  catch(error) {if(noTable(error)) return new Map();throw error;}
}
