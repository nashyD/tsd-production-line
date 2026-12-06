// The name and look this copy shows, from the environment at build time, so the server and the page agree.
// NEXT_PUBLIC_TSDPL_APP_NAME: the full name, in page titles, the sign-in page and the installed app (default "TSD Production Line").
// NEXT_PUBLIC_TSDPL_SHORT_NAME: the short name under an installed app's icon (default "TSD Review").
// NEXT_PUBLIC_TSDPL_TAGLINE: the line under the name on the sign-in page.
// NEXT_PUBLIC_TSDPL_LOGO_URL: an image to show in place of the TSD mark (an https URL or a path under public/, such as /logo.svg).
const read=(value:string|undefined,fallback:string,max:number)=>{const v=(value||'').trim();return v&&v.length<=max&&!/[<>\u0000-\u001f]/.test(v)?v:fallback;};
export const APP_NAME=read(process.env.NEXT_PUBLIC_TSDPL_APP_NAME,'TSD Production Line',60);
export const APP_SHORT_NAME=read(process.env.NEXT_PUBLIC_TSDPL_SHORT_NAME,'TSD Review',30);
export const APP_TAGLINE=read(process.env.NEXT_PUBLIC_TSDPL_TAGLINE,'Private review for AI-made commercials',120);
const logo=read(process.env.NEXT_PUBLIC_TSDPL_LOGO_URL,'',500);
export const LOGO_URL=/^(https:\/\/|\/)[^\s"'()\\]+$/.test(logo)?logo:'';
