import {carryAlone,type LockManagerLike,type Relay,type Remembered,type RelayView} from './relay-core';

// A shared connection owns each project's existing lock for its entire lifetime. Old project windows
// cannot alternate with it between turns. All cycles run through one queue and never overlap.
export type HubItem={id:string;state:'waiting'|'elsewhere'|'connected'|'paused'|'error';error:string;view:RelayView|null};
export type HubDeps={ids:readonly string[];locks:LockManagerLike;start:(id:string,memory:Remembered)=>Promise<Relay>;valid:()=>Promise<boolean>;ready?:(id:string)=>Promise<boolean>;
 memories?:Record<string,Remembered>;save:(id:string,memory:Remembered)=>Promise<boolean>;changed?:(items:HubItem[])=>void;now?:()=>number;stallMs?:number};
export function createRelayHub(deps:HubDeps){
 const now=deps.now||Date.now;
 const entries=deps.ids.map(id=>({id,state:'waiting' as HubItem['state'],error:'',relay:null as Relay|null,acquiring:false,release:null as (()=>void)|null,done:null as Promise<unknown>|null}));
 let stopped=false,running=false,pending:Promise<void>|null=null,active:typeof entries[number]|null=null,lastPulse=0,blocked=false;
 const snapshot=():HubItem[]=>entries.map(e=>({id:e.id,state:e.state,error:e.error,view:e.relay?.view()||null}));
 const show=()=>deps.changed?.(snapshot());
 function acquire(e:typeof entries[number]){
  if(stopped||e.acquiring||e.release)return;e.acquiring=true;
  e.done=carryAlone(deps.locks,e.id,async()=>{
   if(stopped)return;
   await new Promise<void>(resolve=>{e.release=resolve;e.state='connected';show();});
  }).then(held=>{if(!held&&!stopped)e.state='elsewhere';}).catch(()=>{e.state='error';e.error='The browser could not lock this commercial.';}).finally(()=>{e.acquiring=false;e.release=null;show();});
 }
 async function turn(){
  for(const e of entries){
   if(stopped||blocked)return;
   active=e;lastPulse=now();
   if(!await deps.valid()){blocked=true;entries.forEach(x=>x.relay?.abandon());e.state='error';e.error='The saved connection changed or storage cannot be read. Reconnect before continuing.';show();return;}
   if(stopped||blocked)return;
   if(deps.ready&&!await deps.ready(e.id)){if(e.relay){await e.relay.hold('paused');e.relay=null;}e.state='paused';e.error='Paused in the existing project relay.';active=null;show();continue;}
   acquire(e);if(!e.release){active=null;continue;}
   try{
    if(!e.relay)e.relay=await deps.start(e.id,deps.memories?.[e.id]||{readings:{}});
    if(stopped||blocked){e.relay.abandon();return;}
    active=e;lastPulse=now();show();await e.relay.cycle();lastPulse=now();
    if(stopped||blocked)return;
    if(!await deps.valid()||!await deps.save(e.id,e.relay.remembered()).catch(()=>false)){blocked=true;e.relay.abandon();e.state='error';e.error='Connection storage is unavailable. Reconnect before continuing.';show();return;}
    if(stopped||blocked)return;e.state='connected';e.error='';active=null;show();
   }catch(error){active=null;e.state='error';e.error=error instanceof Error?error.message:'This commercial could not be carried.';e.relay?.abandon();e.relay=null;show();}
  }
 }
 return {
  tick(){
   if(stopped||blocked)return;
   if(running){
    void active?.relay?.beat().catch(()=>undefined);
    const pulse=active?.relay?.view().pulse_at;if(pulse!==null&&pulse!==undefined)lastPulse=Math.max(lastPulse,pulse);
    if(active&&now()-lastPulse>(deps.stallMs??90000)){blocked=true;active.relay?.abandon();active.state='error';active.error='This transfer stopped responding. The connection is paused; reload to recover from its existing receipt.';show();}
    return;
   }
   running=true;pending=turn().catch(error=>{blocked=true;entries.forEach(e=>e.relay?.abandon());if(active){active.state='error';active.error=error instanceof Error?error.message:'The connection could not be checked.';}show();}).finally(()=>{running=false;pending=null;});
  },
  nudge(){entries.forEach(e=>e.relay?.nudge());},
  view:snapshot,
  async stop(){
   stopped=true;entries.forEach(e=>e.relay?.abandon());
   // Abandon cancels network work and prevents further normal writes. Never release a project lock
   // while a stuck folder operation can still finish; a page unload releases its browser locks.
   const inFlight=active;
   // Idle projects are held immediately even when another project's folder call is stuck.
   for(const e of entries.filter(e=>e!==inFlight)){if(e.relay)await e.relay.hold('let_go').catch(()=>undefined);e.release?.();}
   const heldActive=inFlight?.relay?.hold('let_go').catch(()=>undefined);
   try{if(pending)await pending;}finally{await heldActive;inFlight?.release?.();await Promise.all(entries.map(e=>e.done));}
  },
 };
}
