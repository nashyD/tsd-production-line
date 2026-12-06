// RELOAD ON RELEASE. A tab opened before a release kept running its old page code and held an Approve on an animatic, so an open page reloads itself
// when a new release is live. Every answer of the production-line route names the
// build that made it. A page whose own build is another one is running code from before a release, so it takes no decision on it and reloads itself as soon
// as nothing would be lost: no save on its way or waiting to be retried, no words or marks being written, nothing playing.
export const BUILD_HEADER='X-TSDPL-Build';
// The build this code was made in, written in by next.config.ts. A copy run outside a deployment has none and never reloads.
export const OWN_BUILD:string=process.env.TSDPL_BUILD||'';
export const newerBuild=(answered:string|null|undefined,own:string=OWN_BUILD):boolean=>!!own&&!!answered&&answered!==own;
// The build an answer names. An answer without headers names none.
export const answeredBuild=(answer:{headers?:{get?:unknown}}|null|undefined):string|null=>{const get=answer?.headers?.get;return typeof get==='function'?(get.call(answer!.headers,BUILD_HEADER) as string|null):null;};
// A poll of his page that finds nothing moved is answered 304. It carries the time it was answered and the relay's and the guard's
// latest heartbeat, which move on their own, so the page shows them as fresh as a full read would.
export const SERVER_TIME_HEADER='X-TSDPL-Server-Time',BEATS_HEADER='X-TSDPL-Beats';
// The tag an answer names and the time a 304 was answered at, read as answeredBuild reads the build: an answer without headers names neither.
const header=(answer:{headers?:{get?:unknown}}|null|undefined,name:string):string|null=>{const get=answer?.headers?.get;return typeof get==='function'?(get.call(answer!.headers,name) as string|null):null;};
export const answeredTag=(answer:{headers?:{get?:unknown}}|null|undefined)=>header(answer,'ETag'),answeredAt=(answer:{headers?:{get?:unknown}}|null|undefined)=>header(answer,SERVER_TIME_HEADER);
export function answeredBeats(answer:{headers?:{get?:unknown}}|null|undefined):{relay:unknown;guard:unknown}|null{
 const get=answer?.headers?.get;if(typeof get!=='function')return null;
 try{const said=JSON.parse(String(get.call(answer!.headers,BEATS_HEADER)||''));return said&&typeof said==='object'&&!Array.isArray(said)?{relay:said.relay??null,guard:said.guard??null}:null;}catch{return null;}
}
export type ReloadState={saving:boolean;waiting:boolean;writing:boolean;playing:boolean};
export const mayReload=(s:ReloadState):boolean=>!s.saving&&!s.waiting&&!s.writing&&!s.playing;
// Words typed into any text box on the page count as words being written, so a reload never drops them.
export function typedOnPage(doc:Pick<Document,'querySelectorAll'>|null=typeof document==='undefined'?null:document):boolean{
 if(!doc)return false;
 for(const el of Array.from(doc.querySelectorAll('textarea,input[type="text"],input:not([type])')))if(((el as HTMLInputElement).value||'').trim())return true;
 return false;
}
export const UPDATED_WORDS='The Production Line was updated. This page reloads itself as soon as nothing you are doing would be lost.';
// How often a page that knows of a newer build looks again whether it may reload.
export const RELOAD_LOOK_MS=3000;
