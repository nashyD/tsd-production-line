import type { Metadata, Viewport } from 'next';
import './globals.css';
import './production-line/sky.css';
import {Bodoni_Moda,Hanken_Grotesk,Martian_Mono} from 'next/font/google';
import {ClerkProvider} from '@clerk/nextjs';
import {APP_NAME,APP_SHORT_NAME,LOGO_URL} from '../lib/brand';
export const metadata:Metadata={title:APP_NAME,description:'Private review for AI-made commercials, one exact version at a time',robots:{index:false,follow:false},appleWebApp:{capable:true,title:APP_SHORT_NAME,statusBarStyle:'default'},icons:{icon:[{url:'/favicon.ico',sizes:'32x32'},{url:'/favicon.svg',type:'image/svg+xml'}],apple:'/production-line/tsd-apple-touch-icon.png'}};
// The three faces of the Daylight look, served from this Site itself: the interface, the display italic and the figures.
const sans=Hanken_Grotesk({subsets:['latin'],variable:'--tsdpl-sans',display:'swap'});
const display=Bodoni_Moda({subsets:['latin'],style:['italic'],axes:['opsz'],variable:'--tsdpl-display',display:'swap'});
const mono=Martian_Mono({subsets:['latin'],variable:'--tsdpl-mono',display:'swap'});
// The pale sky behind every page (app/production-line/sky.css), so the browser bar and an installed app's status bar match it.
export const viewport:Viewport={themeColor:'#e9f0f6'};
// The manifest link carries the sign-in cookie: a manifest fetched without it is refused (401). React places the link in the head.
// Clerk signs people in. Its provider sits inside the body, and only where the keys are set: a developer's machine runs without it.
// A logo set in NEXT_PUBLIC_TSDPL_LOGO_URL takes the place of the TSD mark through --tsdpl-logo (app/production-line/glass.css).
export default function Layout({children}:{children:React.ReactNode}){
 const page=<><link rel="manifest" href="/production-line/manifest.webmanifest" crossOrigin="use-credentials"/>{children}</>;
 return <html lang="en" className={sans.variable+' '+display.variable+' '+mono.variable}><body style={LOGO_URL?{['--tsdpl-logo' as string]:'url("'+LOGO_URL+'")'}:undefined}>{process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?<ClerkProvider signInUrl="/sign-in">{page}</ClerkProvider>:page}</body></html>;
}
