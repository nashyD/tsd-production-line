import {APP_NAME,APP_SHORT_NAME} from '../../../lib/brand';
// The installed app's manifest, named from the brand settings (lib/brand.ts). The icons are the files in public/production-line/; replace them to rebrand.
export const dynamic='force-static';
export function GET(){
 const icon=(file:string,sizes:string,purpose:string)=>({src:'/production-line/'+file,sizes,type:'image/png',purpose});
 return Response.json({id:'/production-line/inbox',name:APP_NAME,short_name:APP_SHORT_NAME,description:'Private review for AI-made commercials',start_url:'/production-line/inbox',scope:'/production-line',display:'standalone',background_color:'#e9f0f6',theme_color:'#e9f0f6',
  icons:[icon('tsd-icon-192.png','192x192','any'),icon('tsd-icon-512.png','512x512','any'),icon('tsd-icon-maskable-192.png','192x192','maskable'),icon('tsd-icon-maskable-512.png','512x512','maskable'),icon('tsd-badge-96.png','96x96','monochrome')]},
  {headers:{'Content-Type':'application/manifest+json','Cache-Control':'private, max-age=300'}});
}
