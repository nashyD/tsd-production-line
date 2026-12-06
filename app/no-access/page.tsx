import {SignOutButton} from '@clerk/nextjs';
import {getUser} from '../auth';
import '../production-line/glass.css';
import '../auth.css';
import {APP_NAME} from '../../lib/brand';
// Someone signed in who is not the owner. Roles for other producers come after the move; until then the production line is his alone.
export const dynamic='force-dynamic';
// A reviewer lands here on a page that is the owner's alone, and is told so with the way back to what he may read.
export default async function Page(){
 const viewer=(await getUser())?.person===true;
 return <div className="line-app line-refined lg auth-page"><div className="lg-ambient" aria-hidden="true"/><main className="auth-main">
  <div className="auth-brand"><span className="auth-mark" aria-hidden="true"/><p className="auth-name">{APP_NAME}</p></div>
  <div className="auth-card">{viewer?<><h1>This page is the owner&apos;s alone</h1><p>You can read every commercial on the production line, and work on the ones the owner made you the lead of.</p><p><a className="lg-link" href="/production-line/inbox">Back to the production line</a></p></>:<><h1>This production line is private</h1><p>You are signed in, and this account has no access yet. Ask the owner to add you.</p></>}
   {process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY&&<SignOutButton redirectUrl="/sign-in"><button type="button" className="lg-btn lg-btn--sm"><span className="lg-btn-t"><span>Sign out</span></span></button></SignOutButton>}</div>
 </main></div>;
}
