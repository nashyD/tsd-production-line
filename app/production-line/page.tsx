import {redirect} from 'next/navigation';
import {readLine,audit,type LineData,type ReviewMode} from '../../server/production-line/store';
import {rolloutFor,rolloutHistory} from '../../server/production-line/rollout-store';
import {relayBeat} from '../../server/production-line/relay-beat';
import {project} from '../../server/store';
import {PILOT_PROJECT} from '../../lib/production-line/model';
import {policyFor} from '../../lib/production-line/rollout';
import {loadRegistered} from '../../server/production-line/registration-store';
import {readAddress,addressFor} from '../../lib/production-line/pending-save';
import {requireUser} from '../auth';
import {leadView} from '../../server/production-line/leads';
import {actsOf} from '../../server/production-line/acts-store';
import ProductionLine,{LineUnavailable} from './production-line';
import type {RolloutStatus} from './review-chrome';
// CONTRACT B. Where his decisions have got to is read from the delivery store, so the first paint carries the same delivery block as every later read.
import {deliveryFor as deliveryFromStore} from '../../server/production-line/delivery-store';
export const dynamic='force-dynamic';
// The glass bar clears the phone's home indicator through safe-area insets, which need this.
export const viewport={width:'device-width',initialScale:1,viewportFit:'cover' as const};
type Query={validation?:string|string[];project_id?:string|string[];step?:string|string[];v?:string|string[]};
export default async function Page({searchParams}:{searchParams:Promise<Query>}) {
  const query=await searchParams,named=query.project_id!==undefined;
  // No project_id opens the pilot where this copy lists one (the test suite's), and the list of every commercial otherwise.
  // A repeated, empty or oversized value names nothing.
  if(!named&&!policyFor(PILOT_PROJECT)) redirect('/production-line/inbox');
  const projectId=!named?PILOT_PROJECT:typeof query.project_id==='string'&&query.project_id.length<=120?query.project_id:'';
  // A step and an exact version may be named by their IDs. Both are checked for shape here and against the commercial's own records on the page,
  // and both stay in the address through sign-in, so a link from a session's push still opens the version it names.
  const at=readAddress(query),here={project_id:named?projectId:undefined,step:at.step,version:at.version};
  await loadRegistered();const policy=policyFor(projectId),wantsValidation=query.validation==='1',real=addressFor(here);
  const user=await requireUser(addressFor({...here,validation:wantsValidation}));
  // The validation workspace exists only where the release policy names it. Nothing is read first.
  if(policy&&wantsValidation&&!policy.validation) redirect(real);
  // Unlisted and unknown IDs get one screen. Nothing is looked up for them, so the page cannot say which it was.
  if(!policy) return <LineUnavailable/>;
  const mode:ReviewMode=wantsValidation?'validation':'pilot';
  let initial:LineData|null=null,closed:RolloutStatus|null=null,title='';
  try {title=(await project(projectId)).title;} catch { /* The client names the commercial by its ID. */ }
  try {
    // A listed commercial that is not enabled shows its stage and history only. Its workflow is never read.
    const rollout=await rolloutFor(projectId);
    if(rollout?.stage==='disabled') closed={project_id:projectId,project_title:title||projectId,rollout,history:await rolloutHistory(projectId),server_time:new Date().toISOString()};
    else {
      const data=await readLine(projectId,mode);
      // The first paint also says what the Site last heard from the relay of the real workspace and where his decisions have got to, as every later read does,
      // so the relay line and the delivery line are right before the page has asked for anything. If either cannot be read here, the page's own first read brings it.
      let heard:{relay?:unknown;delivery?:unknown;acts?:unknown}={};
      if(mode==='pilot') try {heard={relay:await relayBeat(projectId),delivery:await deliveryFromStore(projectId,data.line)};} catch { /* Left out, and read by the page. */ }
      // The acts done on his word in a session's chat (release G2), as every later read lists them.
      if(mode==='pilot') try {heard={...heard,acts:await actsOf(projectId)};} catch { /* Left out, and read by the page. */ }
      initial={...data,audit:await audit(projectId,mode),viewer_id:user.userId,...heard,...await leadView(projectId)};
    }
  } catch { /* The UI shows an explicit unavailable state and rereads. */ }
  return <ProductionLine key={[user.userId,projectId,mode].join('|')} initial={initial} initialRollout={closed} viewerId={user.userId} person={user.person} projectId={projectId} projectTitle={title} pilot={projectId===PILOT_PROJECT} mode={mode} initialStep={at.step} initialVersion={at.version}/>;
}
