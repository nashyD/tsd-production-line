// A DATABASE THAT REFUSES EVERY STATEMENT. On 2026-10-28 the Turso Free plan's 500 million rows read a month ran out and every read
// was answered "BLOCKED: Operation was blocked: SQL read operations are forbidden (reads are blocked, do you need to upgrade your plan?)". The Site
// answered with a sentence about the rollout stage and the token lookup with a bare 500, so it took a log dig to see why. Now every answer says this, with
// this code, and the page, the relay window and the producer tool show it as it is. Import-free: the proxy, the routes and the relay all read it.
export const DATABASE_BLOCKED='The PL database is blocked: its Turso plan is used up, so it refuses every read. Nothing is lost. Raising the plan brings it back, so tell the owner.';
export const DATABASE_BLOCKED_CODE='database_blocked';
// The refusal as libSQL hands it over: the code BLOCKED, or those words in the message. A plan limit on writes reads the same way.
export function databaseBlocked(error:unknown,depth=0):boolean{
 const e=error as {code?:unknown;message?:unknown;cause?:unknown}|null|undefined;if(!e||typeof e!=='object'||depth>3)return false;
 const words=typeof e.message==='string'?e.message:'';
 return e.code==='BLOCKED'||/\bBLOCKED\b|operations are forbidden|upgrade your plan/.test(words)||databaseBlocked(e.cause,depth+1);
}
