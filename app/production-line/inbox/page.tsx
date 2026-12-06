import type {Metadata} from 'next';
import {APP_NAME} from '../../../lib/brand';
import {requireUser} from '../../auth';
import {overview} from '../../../server/production-line/overview';
import {loadRegistered} from '../../../server/production-line/registration-store';
import InboxClient from './inbox-client';
import '../review.css';
import '../glass.css';
import './inbox.css';
export const dynamic='force-dynamic';
// The glass bar clears the phone's home indicator through safe-area insets, which need this.
export const viewport={width:'device-width',initialScale:1,viewportFit:'cover' as const};
export const metadata:Metadata={title:'Waiting on you · '+APP_NAME};
// What waits on the owner across every commercial. The page asks for sign-in exactly as the review page does and reads nothing before it.
// Then it builds the overview once, the same answer the screen's own read gets, so the first paint already has data. That answer names
// only the commercials the release lists. If it cannot be built here, the screen asks for it as soon as it opens.
export default async function Page() {
  const user=await requireUser('/production-line/inbox');
  let initial:unknown=null;
  try {await loadRegistered();initial=await overview();} catch { /* The screen reads it itself. */ }
  return <InboxClient key={user.userId} viewerId={user.userId} person={user.person} initial={initial}/>;
}
