import type {Metadata} from 'next';
import {APP_NAME} from '../../../lib/brand';
import {redirect} from 'next/navigation';
import {requireUser} from '../../auth';
import {leadOf} from '../../../server/production-line/leads';
import {policyFor} from '../../../lib/production-line/rollout';
import {loadRegistered} from '../../../server/production-line/registration-store';
import ImportClient from './import-client';
import '../review.css';
import '../glass.css';
import './import.css';
export const dynamic='force-dynamic';
// The glass bar clears the phone's home indicator through safe-area insets, which need this.
export const viewport={width:'device-width',initialScale:1,viewportFit:'cover' as const};
export const metadata:Metadata={title:'Import · '+APP_NAME};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const query=await searchParams,raw=query.project_id,projectId=typeof raw==='string'?raw:'',back=new URLSearchParams();let validation=false;
  for(const [name,value] of Object.entries(query)) {
    if(name.toLowerCase()==='validation') {validation=true;continue;}
    for(const item of Array.isArray(value)?value:value===undefined?[]:[value]) back.append(name,item);
  }
  const here='/production-line/import'+(back.toString()?'?'+back:'');
  // Imports always go to the real workspace. An address that names the validation workspace in any form,
  // with any value, is sent to the same address without it before anything is read.
  if(validation) redirect(here);
  const user=await requireUser(here);await loadRegistered();
  // A person imports only into a commercial the owner made him the lead of.
  if(user.person&&(!policyFor(projectId)||await leadOf(projectId)!==user.userId)) redirect('/production-line/inbox');
  // One answer for a missing, malformed, unknown or unlisted ID, so the page never says which it was.
  if(!policyFor(projectId)) return <div className="line-app line-refined lg import-page"><main className="lg-main"><section className="lg-hand import-unavailable"><h1 className="lg-h1">Not available here</h1><p className="lg-lede">There is no import at this address. Open the production line and choose a commercial from there.</p><p><a className="lg-link" href="/production-line">Open the production line</a></p></section></main></div>;
  // Real workspace only: the client never asks for the validation workspace.
  return <ImportClient key={user.userId+':'+projectId} projectId={projectId} viewerId={user.userId}/>;
}
