import type {Metadata} from 'next';
import {APP_NAME} from '../../../lib/brand';
import {requireOwnerPage} from '../../auth';
import LinksClient from './links-client';
import '../review.css';
import '../glass.css';
import './links.css';
export const dynamic='force-dynamic';
export const viewport={width:'device-width',initialScale:1,viewportFit:'cover' as const};
export const metadata:Metadata={title:'Producer Macs · '+APP_NAME};
// The owner's producer tokens: one per producer Mac, for `tsdpl link`.
export default async function Page(){
  const user=await requireOwnerPage('/production-line/links');
  return <LinksClient key={user.userId}/>;
}
