import {NextResponse,type NextRequest} from 'next/server';
import {requestOrigin} from '../../lib/request-origin';
// LOCAL SIGN-IN, for a developer's machine with no Clerk keys. With TSDPL_LOCAL_AUTH=1, off Vercel and on a loopback address only, a POST here sets the
// local sign-in cookie that proxy.ts reads as the owner, then opens the production line. Anywhere else it answers 404 and sets nothing.
const LOOPBACK=new Set(['localhost','127.0.0.1','[::1]','::1']);
export const dynamic='force-dynamic';
export function POST(req:NextRequest){
 if(process.env.TSDPL_LOCAL_AUTH!=='1'||process.env.VERCEL||!LOOPBACK.has(req.nextUrl.hostname))return new NextResponse('Not found',{status:404});
 // The origin the browser asked for (a dev server may call itself localhost while the browser asked for 127.0.0.1), so the cookie and the redirect agree.
 const here=requestOrigin(req),origin=req.headers.get('origin');if(origin&&origin!==here)return new NextResponse('Cross-site sign-in is refused',{status:403});
 const res=NextResponse.redirect(new URL('/production-line',here),303);
 res.cookies.set('tsdpl_local_auth','1',{httpOnly:true,sameSite:'lax',path:'/',maxAge:60*60*24*30});
 return res;
}
