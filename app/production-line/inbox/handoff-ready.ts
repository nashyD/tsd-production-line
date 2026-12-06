// Whether a finished hand-off waits in a hand-off folder this browser already keeps for a commercial. The home page asks so it can
// say "A hand-off is ready" and link to that commercial's import page. It reads and nothing else: the folder is opened only when the
// browser already lets this Site read it, so no prompt is ever raised from here, nothing is written to the folder, and the one request
// it makes is the same read of what is saved that the import page makes. A browser that keeps no folder, a phone for one, finds nothing.
import type {ImportState} from '../../../lib/production-line/import-plan';
import {browserStore,readAccess,recallFolder,type FolderStore} from '../folder-access';
import {leftToRecord,listHandoffs,readPlan} from '../import/handoff';

export type HandoffReady={project_id:string;handoffs:number;record:number};
export type ReadAnswer={status:number;json:unknown};
// What the last look found for one commercial, and what the folder held then. The same hand-offs are not compared with the Site again until this is old.
export type HandoffMemo=Map<string,{key:string;at:number;found:HandoffReady|null}>;
export const HANDOFF_RECHECK_MS=300000;
const API='/api/production-line?project_id=';

async function lookFor(projectId:string,viewerId:string,get:(path:string)=>Promise<ReadAnswer>,store:FolderStore|null,memo:HandoffMemo|undefined,now:number,fresh:boolean):Promise<HandoffReady|null> {
  const kept=await recallFolder(store,viewerId,projectId);if(!kept) return null;
  // Asked without a prompt. A folder the browser wants a click for is left alone; the import page is where that click is given.
  if(await readAccess(kept.folder)!=='granted') return null;
  const sound=(await listHandoffs(kept.folder,projectId)).filter(item=>item.ready&&!item.foreign&&!item.unread);
  if(!sound.length) {memo?.delete(projectId);return null;}
  const key=sound.map(item=>item.name+'|'+item.ready!.plan_sha256).join(','),last=memo?.get(projectId);
  if(last&&!fresh&&last.key===key&&now-last.at<HANDOFF_RECHECK_MS) return last.found;
  const plans=[];
  for(const item of sound) {try {const read=await readPlan(item,projectId);if(!Array.isArray(read)) plans.push(read.plan);} catch { /* It could not be read this time. It is looked at again on the next look. */ }}
  if(!plans.length) return null;
  // One read of what is saved serves every hand-off in the folder. An answer for another account, another workspace or another commercial is believed for nothing.
  const out=await get(API+encodeURIComponent(projectId)),state=out.json as (ImportState&{viewer_id?:unknown;mode?:unknown})|null;
  if(out.status!==200||!state||typeof state!=='object'||state.viewer_id!==viewerId||state.mode!=='pilot'||state.line?.project_id!==projectId||!Array.isArray(state.source_assets)) return null;
  let handoffs=0,record=0;
  for(const plan of plans) {const left=await leftToRecord(plan,state);if(left.record>0) {handoffs++;record+=left.record;}}
  const found=handoffs?{project_id:projectId,handoffs,record}:null;
  memo?.set(projectId,{key,at:now,found});
  return found;
}
// One answer per commercial that has something to record, in the order asked. A commercial that fails in any way is left out, and never takes the others with it.
export async function handoffsReady(viewerId:string,projectIds:readonly string[],get:(path:string)=>Promise<ReadAnswer>,options:{store?:FolderStore|null;memo?:HandoffMemo;now?:number;fresh?:boolean}={}):Promise<HandoffReady[]> {
  const store=options.store===undefined?browserStore():options.store,now=options.now??Date.now(),found:HandoffReady[]=[];
  if(!store) return found;
  for(const projectId of projectIds) {try {const one=await lookFor(projectId,viewerId,get,store,options.memo,now,options.fresh===true);if(one) found.push(one);} catch { /* Nothing is claimed for a folder that could not be read. */ }}
  return found;
}
