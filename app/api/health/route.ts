// A health check for a load balancer or an uptime monitor. It reads no saved state and needs no sign-in.
export const dynamic='force-dynamic';
export function GET(){return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}});}
export function HEAD(){return new Response(null,{status:200,headers:{'Cache-Control':'no-store'}});}
