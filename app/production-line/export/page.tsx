import type {Metadata} from 'next';
import {APP_NAME} from '../../../lib/brand';
import {requireOwnerPage} from '../../auth';
import ExportClient from './export-client';
import '../review.css';
import '../glass.css';
export const dynamic='force-dynamic';
export const viewport={width:'device-width',initialScale:1,viewportFit:'cover' as const};
export const metadata:Metadata={title:'Export · '+APP_NAME};
// The owner's export of everything the Site keeps. Signed-in only. It reads and changes nothing until he taps the one button.
export default async function Page(){
  const user=await requireOwnerPage('/production-line/export');
  return <ExportClient key={user.userId}/>;
}
