// One audio clock drives picture while narration is audible. Wall time covers silent lead/tail only.
export class PreviewClock {
 time=0;playing=false;private anchor=0;private anchorTime=0;private operation=0;private pending=false;
 constructor(readonly duration:number,private audio:HTMLAudioElement|null,private offset:number,private now:()=>number=()=>performance.now()/1000,private onBlocked:()=>void=()=>{}){}
 private audible(time:number){return !!this.audio&&time>=this.offset&&time<this.offset+this.audio.duration;}
 private reanchor(){this.anchor=this.now();this.anchorTime=this.time;}
 pause(){if(this.playing){const next=this.audible(this.time)&&this.audio?Math.max(0,this.audio.currentTime+this.offset):this.anchorTime+this.now()-this.anchor;this.time=Math.min(this.duration,this.audio&&this.time<this.offset?Math.min(next,this.offset):next);}this.operation++;this.pending=false;this.playing=false;this.audio?.pause();this.reanchor();}
 seek(time:number){this.pause();this.time=Math.max(0,Math.min(time,this.duration));if(this.audio)this.audio.currentTime=Math.max(0,Math.min(this.audio.duration,this.time-this.offset));this.reanchor();}
 async play(){
  if(this.playing||this.pending)return;
  if(this.time>=this.duration)this.seek(0);
  const op=++this.operation;this.pending=true;
  try{
   if(this.audio){const silent=!this.audible(this.time),muted=this.audio.muted;if(silent)this.audio.muted=true;this.audio.currentTime=Math.max(0,Math.min(this.audio.duration,this.time-this.offset));try{await this.audio.play();}finally{if(silent){this.audio.pause();this.audio.muted=muted;}}if(op!==this.operation){this.audio.pause();return;}}
   if(op===this.operation){this.playing=true;this.reanchor();}
  }finally{if(op===this.operation)this.pending=false;}
 }
 tick(){
  if(!this.playing)return this.time;
  if(this.audible(this.time)&&this.audio){
   if(this.audio.paused&&!this.audio.ended){this.pause();return this.time;}
   this.time=Math.max(0,this.audio.currentTime+this.offset);this.reanchor();
  }else{
   const before=this.time;this.time=this.anchorTime+this.now()-this.anchor;
   if(this.audio&&before<this.offset&&this.time>=this.offset){
    this.time=this.offset;this.reanchor();
    // A delayed play can still be blocked by browser policy. Pause visibly; never run silent picture ahead.
    void this.audio.play().catch(()=>{this.pause();this.onBlocked();});
   }
  }
  if(this.time>=this.duration){this.time=this.duration;this.pause();}
  return this.time;
 }
}
