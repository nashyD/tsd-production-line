import {SignIn} from '@clerk/nextjs';
import '../../production-line/glass.css';
import '../../auth.css';
import {APP_NAME,APP_TAGLINE} from '../../../lib/brand';
// Sign-in: Clerk's own form, dressed in the production line's colours, under the mark. Where this copy has no Clerk keys
// (a developer's machine), the local sign-in cookie stands in.
export const dynamic='force-dynamic';
const appearance={
 variables:{colorPrimary:'#ffffff',colorPrimaryForeground:'#0b0d0e',colorBackground:'#0e1622',colorForeground:'#f6f7f8',colorMutedForeground:'#a8b2be',colorNeutral:'#ffffff',
  colorInput:'#0a111b',colorInputForeground:'#f6f7f8',colorRing:'#a8d1ed',colorDanger:'#ffab9b',colorSuccess:'#63e6a4',colorWarning:'#f8dca3',borderRadius:'6px',
  fontFamily:'Inter,-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif',fontSize:'15px'},
 elements:{cardBox:{boxShadow:'inset 0 0 0 1px rgba(168,209,237,.12),0 1px 1px rgba(0,0,0,.35),0 24px 56px -24px rgba(0,0,0,.95)',borderRadius:'8px'},footer:{background:'transparent'}},
};
export default function Page(){
 const keyed=!!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
 const local=process.env.TSDPL_LOCAL_AUTH==='1'&&!process.env.VERCEL;
 return <div className="line-app line-refined lg auth-page"><div className="lg-ambient" aria-hidden="true"/><main className="auth-main">
  <div className="auth-brand"><span className="auth-mark" aria-hidden="true"/><p className="auth-name">{APP_NAME}</p><p className="auth-sub">{APP_TAGLINE}</p></div>
  {keyed?<SignIn appearance={appearance}/>:<div className="auth-card"><h1>Sign-in is not set up on this copy</h1>{local?<><p>This is a developer&apos;s copy with local sign-in on. You sign in as the owner.</p><form method="post" action="/local-sign-in"><button type="submit" className="lg-btn lg-btn--sm"><span className="lg-btn-t"><span>Sign in locally</span></span></button></form></>:<p>Set CLERK_SECRET_KEY and NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY to sign in. On a developer&apos;s machine, set TSDPL_LOCAL_AUTH=1 to sign in locally.</p>}</div>}
 </main></div>;
}
