// The origin a request was sent to, as the browser saw it: the host it asked for, and its scheme. A browser's Origin header is compared with this for every
// write, so a page on any other site cannot write here. On Vercel the platform sets x-forwarded-host and x-forwarded-proto; a local dev server may name
// itself "localhost" in the request URL while the browser asked for 127.0.0.1, so the URL alone is not trusted for this.
export function requestOrigin(req:Request):string{
 const url=new URL(req.url),host=(req.headers.get('x-forwarded-host')||req.headers.get('host')||url.host).split(',')[0].trim(),proto=(req.headers.get('x-forwarded-proto')||url.protocol.replace(/:$/,'')).split(',')[0].trim();
 return proto+'://'+host;
}
