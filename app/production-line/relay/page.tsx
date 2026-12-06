import type {Metadata} from 'next';
import {APP_NAME} from '../../../lib/brand';
import {redirect} from 'next/navigation';
import {requireOwnerPage} from '../../auth';
import {policyFor} from '../../../lib/production-line/rollout';
import {project} from '../../../server/store';
import RelayClient from './relay-client';
import RelayHub from './relay-hub';
import {listedIds} from '../../../lib/production-line/rollout';
import {loadRegistered} from '../../../server/production-line/registration-store';
import {rolloutFor} from '../../../server/production-line/rollout-store';
import '../review.css';
import '../glass.css';
import './relay.css';
export const dynamic='force-dynamic';
// The glass bar clears the phone's home indicator through safe-area insets, which need this.
export const viewport={width:'device-width',initialScale:1,viewportFit:'cover' as const};
export const metadata:Metadata={title:'Relay · '+APP_NAME};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const query=await searchParams,raw=query.project_id,projectId=typeof raw==='string'?raw:'',back=new URLSearchParams();let validation=false;
  for(const [name,value] of Object.entries(query)) {
    if(name.toLowerCase()==='validation') {validation=true;continue;}
    for(const item of Array.isArray(value)?value:value===undefined?[]:[value]) back.append(name,item);
  }
  const here='/production-line/relay'+(back.toString()?'?'+back:'');
  // The relay serves the real workspace of one commercial. An address that names the validation workspace in any form,
  // with any value, is sent to the same address without it before anything is read.
  if(validation) redirect(here);
  const user=await requireOwnerPage(here);await loadRegistered();
  if(raw===undefined){
    const projects=[];
    for(const id of listedIds()){
      const rollout=await rolloutFor(id);if(!rollout||rollout.stage==='disabled')continue;
      let title=id;try{title=(await project(id)).title;}catch{/* Use the exact ID. */}
      projects.push({id,title});
    }
    return <RelayHub viewerId={user.userId} projects={projects}/>;
  }
  // One answer for a malformed, unknown or unlisted ID, so the page never says which it was.
  if(!policyFor(projectId)) return <div className="line-app line-refined lg relay-page"><main className="lg-main"><section className="lg-hand relay-unavailable"><h1 className="lg-h1">Not available here</h1><p className="lg-lede">There is no relay at this address. Open the production line and choose a commercial from there.</p><p><a className="lg-link" href="/production-line">Open the production line</a></p></section></main></div>;
  let title='';
  try {title=(await project(projectId)).title;} catch { /* The window names the commercial by its ID. */ }
  // Real workspace only: the relay never asks for the validation workspace.
  return <RelayClient key={user.userId+':'+projectId} projectId={projectId} viewerId={user.userId} title={title}/>;
}
