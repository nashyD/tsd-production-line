// A stored result proves a reservation exists; it never grants another provider submission.
// Fresh dispatch authority is sent only in the original successful CAS response and is never persisted.
export function replayVoiceResult<T extends Record<string,unknown>>(result:T):T {
 if(!result||typeof result!=='object'||Array.isArray(result))return result;
 const permit=result.permit;
 if(!permit||typeof permit!=='object'||Array.isArray(permit))return result;
 return {...result,permit:{...permit,dispatch_once:false,replayed:true}};
}
