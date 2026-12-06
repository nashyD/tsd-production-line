// THE FULL CUT'S EDIT LIST FROM THE CUT'S OWN EDL (a hand-built assembly JSON kept getting its container field wrong). `tsdpl assembly --from-edl` turns the edit decision list the cut was rendered from (the commercial skill's assemble.py JSON: shots, overlays and
// audio, in seconds) into the edit list `tsdpl offer final --assembly` takes. Every clip, the music and the end card is named by the step whose approved
// file has the same SHA-256 as the file the EDL used, or by the session's --map where the EDL used another rendering of it. The export's size, frame rate,
// codecs, sample rate, channels and length are read from the export's own header, the length the way the relay reads it, so the Site's check that the
// export matches its assembly holds. Loudness and peak are the session's measurements (media_check.py), given in its words. PURE: no files, no clock.
export type ReadAt=(offset:number,length:number)=>Uint8Array;
export type ExportSpec={width:number;height:number;fps:24|25|30|60;container:'video/mp4';video_codec:'h264';audio_codec:'aac';sample_rate_hz:44100|48000;channels:1|2};
export type EdlStep={id:string;role:string;state:string;tier:string|null;current:{version_id:string;sha256:string}|null};
export type EdlItem={step:string;start_ms:number;duration_ms:number;trim_in_ms:number;transition_ms:number;gain_milli_db:number};
export type EdlList={spec:ExportSpec&{label:string;loudness_milli_lufs:number;peak_milli_dbfs:number;duration_ms:number};items:EdlItem[];provenance:string};
const name=(b:Uint8Array,at:number)=>String.fromCharCode(b[at],b[at+1],b[at+2],b[at+3]);
const u16=(b:Uint8Array,at:number)=>(b[at]<<8)+b[at+1];
const u32=(b:Uint8Array,at:number)=>((b[at]<<24)>>>0)+(b[at+1]<<16)+(b[at+2]<<8)+b[at+3];
type Track={handler:string;width:number;height:number;timescale:number;format:string;delta:number;rate:number;channels:number};
// The movie box is read whole (it is small) and walked for each track's handler, size, time scale, first sample entry and first sample duration.
function tracksOf(read:ReadAt,size:number):Track[]|null{
 let moov:Uint8Array|null=null;
 for(let at=0,guard=0;at+8<=size&&guard<4096;guard++){
  const head=read(at,16);if(head.length<8)return null;let length=u32(head,0),header=8;
  if(length===1){if(head.length<16)return null;length=u32(head,8)*4294967296+u32(head,12);header=16;}else if(length===0)length=size-at;
  if(length<header||at+length>size)return null;
  if(name(head,4)==='moov'){if(length>64*1024*1024)return null;moov=read(at,length);break;}
  at+=length;
 }
 if(!moov)return null;
 const tracks:Track[]=[],kids=(from:number,to:number,each:(type:string,body:number,end:number)=>void)=>{for(let at=from;at+8<=to;){const length=u32(moov!,at);if(length<8||at+length>to)return;each(name(moov!,at+4),at+8,at+length);at+=length;}};
 kids(8,moov.length,(type,body,end)=>{
  if(type!=='trak')return;const t:Track={handler:'',width:0,height:0,timescale:0,format:'',delta:0,rate:0,channels:0};
  const walk=(from:number,to:number):void=>kids(from,to,(k,b,e)=>{
   if(k==='mdia'||k==='minf'||k==='stbl')walk(b,e);
   else if(k==='tkhd'){t.width=Math.round(u32(moov!,e-8)/65536);t.height=Math.round(u32(moov!,e-4)/65536);}
   else if(k==='hdlr')t.handler=name(moov!,b+8);
   else if(k==='mdhd')t.timescale=moov![b]===1?u32(moov!,b+20):u32(moov!,b+12);
   else if(k==='stsd'&&b+16<=e){t.format=name(moov!,b+12);if(b+8+36<=e){t.channels=u16(moov!,b+8+8+16);t.rate=Math.round(u32(moov!,b+8+8+24)/65536);}}
   else if(k==='stts'&&b+16<=e&&u32(moov!,b+4)>0)t.delta=u32(moov!,b+12);
  });
  walk(body,end);tracks.push(t);
 });
 return tracks;
}
// What the export is, from its header: an MP4 with one H.264 picture and one AAC sound, at one of the frame rates and sample rates the Site takes.
export function readExportSpec(read:ReadAt,size:number):{spec:ExportSpec}|{problem:string}{
 const tracks=tracksOf(read,size);if(!tracks)return {problem:'The export is not an MP4 whose header this tool can read'};
 const video=tracks.find(t=>t.handler==='vide'),audio=tracks.find(t=>t.handler==='soun');
 if(!video||!audio)return {problem:'The export needs one picture track and one sound track'};
 if(video.format!=='avc1'&&video.format!=='avc3')return {problem:'The export\'s picture is not H.264 (it is '+(video.format||'unknown')+'). Re-encode it to H.264'};
 if(audio.format!=='mp4a')return {problem:'The export\'s sound is not AAC (it is '+(audio.format||'unknown')+')'};
 const fps=video.timescale&&video.delta?Math.round(video.timescale/video.delta):0;
 if(![24,25,30,60].includes(fps))return {problem:'The export runs at '+(fps||'an unreadable number of')+' frames a second; the Site takes 24, 25, 30 or 60'};
 if(audio.rate!==44100&&audio.rate!==48000)return {problem:'The export\'s sound is at '+audio.rate+' Hz; the Site takes 44100 or 48000'};
 if(audio.channels!==1&&audio.channels!==2)return {problem:'The export\'s sound has '+audio.channels+' channels; the Site takes 1 or 2'};
 if(!video.width||!video.height||video.width%2||video.height%2)return {problem:'The export\'s picture is '+video.width+' x '+video.height+'; the Site takes even sizes'};
 return {spec:{width:video.width,height:video.height,fps:fps as ExportSpec['fps'],container:'video/mp4',video_codec:'h264',audio_codec:'aac',sample_rate_hz:audio.rate as 44100|48000,channels:audio.channels as 1|2}};
}
const isObj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const ms=(seconds:number)=>Math.round(seconds*1000);
// The EDL's files, as the tool will hash them. Null when the EDL is not one assemble.py writes.
// A shot is a clip ({src, in, dur}) or a still held on screen ({still, dur}, an end card plate). An overlay may give dur or end, or neither and run to the
// end of the export. The bed is edl.music ({src, in, at, gain_db, ...}), which runs from `at` to the end; audio lines are the clips' own sound.
const shotFile=(s:Record<string,unknown>)=>typeof s.src==='string'?s.src:typeof s.still==='string'?s.still:null;
export function edlFiles(edl:unknown):string[]|null{
 if(!isObj(edl)||!Array.isArray(edl.shots)||!edl.shots.length)return null;
 const files=new Set<string>();
 for(const s of edl.shots){if(!isObj(s)||!shotFile(s)||(s.in!==undefined&&!num(s.in))||!num(s.dur)||(s.dur as number)<=0)return null;files.add(shotFile(s)!);}
 for(const o of Array.isArray(edl.overlays)?edl.overlays:[]){if(!isObj(o)||typeof o.png!=='string'||!num(o.start)||(o.dur!==undefined&&!num(o.dur))||(o.end!==undefined&&!num(o.end)))return null;files.add(o.png);}
 for(const a of Array.isArray(edl.audio)?edl.audio:[]){if(!isObj(a)||typeof a.src!=='string'||!num(a.in)||!num(a.out)||!num(a.at))return null;files.add(a.src);}
 if(edl.music!==undefined&&edl.music!==null){const m=edl.music;if(!isObj(m)||typeof m.src!=='string'||(m.in!==undefined&&!num(m.in))||(m.at!==undefined&&!num(m.at)))return null;files.add(m.src);}
 return [...files];
}
// The edit list. hashes: each EDL file's SHA-256. map: the session's --map, file to step, for a file that is another rendering of the approved one.
export function assemblyFromEdl(edl:unknown,hashes:ReadonlyMap<string,string>,steps:readonly EdlStep[],map:ReadonlyMap<string,string>,spec:ExportSpec,durationMs:number,said:{label:string;loudness_milli_lufs:number;peak_milli_dbfs:number;edl_name:string;edl_sha256:string}):{list:EdlList}|{problems:string[]}{
 const files=edlFiles(edl);if(!files||!isObj(edl))return {problems:['The EDL is not one the commercial skill\'s assemble.py reads: shots with src, in and dur; overlays with png, start and dur; audio with src, in, out and at']};
 const problems:string[]=[],approved=(s:EdlStep)=>s.state==='approved'&&!!s.current&&!(s.role==='clip'&&s.tier==='draft');
 const stepFor=(file:string):EdlStep|null=>{const named=map.get(file);if(named)return steps.find(s=>s.id===named)||null;const sha=hashes.get(file);return steps.find(s=>approved(s)&&s.current!.sha256===sha)||null;};
 for(const [file,id] of map){const s=steps.find(x=>x.id===id);if(!s)problems.push('--map names '+id+', and the gate has no such step');else if(!approved(s))problems.push('--map names '+id+', which is not approved'+(s.role==='clip'&&s.tier==='draft'?' as a 1080p final':''));if(!files.includes(file))problems.push('--map names '+file+', which the EDL does not use');}
 if(problems.length)return {problems};
 const items:EdlItem[]=[],shots=edl.shots as Record<string,unknown>[];let cum=0;
 for(const [i,s] of shots.entries()){
  const file=shotFile(s)!,dur=s.dur as number,step=stepFor(file),start=ms(cum),end=ms(cum+dur);cum+=dur;
  if(!step||(step.role!=='clip'&&step.role!=='endcard')){problems.push('Shot '+(i+1)+' of the EDL ('+file.split(/[\\/]/).pop()+') is no approved clip or end card of this commercial by its SHA-256. Name it with --map <file>=<step> if it is another rendering of one');continue;}
  items.push({step:step.id,start_ms:start,duration_ms:end-start,trim_in_ms:typeof s.in==='number'?ms(s.in):0,transition_ms:0,gain_milli_db:0});
 }
 // The end card laid over the picture: an overlay whose file is the approved end card. Its overlap with the shot under it is its transition.
 if(!items.some(i=>steps.find(s=>s.id===i.step)?.role==='endcard')){
  const card=(Array.isArray(edl.overlays)?edl.overlays as {png:string;start:number;dur?:number;end?:number}[]:[]).map(o=>({o,step:stepFor(o.png)})).filter(x=>x.step?.role==='endcard').at(-1);
  if(!card)problems.push('The EDL has no shot or overlay that is the approved end card. Name its file with --map <file>=endcard');
  else{
   // An overlay with no dur or end runs to the end of the export, and one that would run past it stops there, as the render cuts it.
   const before=items.at(-1),start=ms(card.o.start),until=typeof card.o.dur==='number'?ms(card.o.start+card.o.dur):typeof card.o.end==='number'?ms(card.o.end):durationMs,end=Math.min(until,durationMs),prior=before?before.start_ms+before.duration_ms:0;
   items.push({step:card.step!.id,start_ms:start,duration_ms:end-start,trim_in_ms:0,transition_ms:Math.max(0,prior-start),gain_milli_db:0});
  }
 }
 // The music: each audio line whose file is the approved music. A clip's own sound under its shot is part of that clip.
 const music=(Array.isArray(edl.audio)?edl.audio as {src:string;in:number;out:number;at:number;gain_db?:number}[]:[]).filter(a=>stepFor(a.src)?.role==='music');
 for(const a of music){const start=ms(a.at),end=ms(a.at+(a.out-a.in));items.push({step:stepFor(a.src)!.id,start_ms:start,duration_ms:end-start,trim_in_ms:ms(a.in),transition_ms:0,gain_milli_db:Math.round((typeof a.gain_db==='number'?a.gain_db:0)*1000)});}
 // The bed under edl.music runs from `at` to the end of the export, at assemble.py's own -16 dB unless it says otherwise.
 const bed=isObj(edl.music)?edl.music as {src:string;in?:number;at?:number;gain_db?:number}:null,bedStep=bed?stepFor(bed.src):null;
 if(bed&&bedStep?.role==='music'){const start=ms(bed.at??0);items.push({step:bedStep.id,start_ms:start,duration_ms:Math.max(0,durationMs-start),trim_in_ms:ms(bed.in??0),transition_ms:0,gain_milli_db:Math.round((typeof bed.gain_db==='number'?bed.gain_db:-16)*1000)});}
 if(!items.some(i=>steps.find(s=>s.id===i.step)?.role==='music'))problems.push('Neither the EDL\'s music nor any of its audio lines is the approved music file by its SHA-256. Name its file with --map <file>=music');
 const picture=items.filter(i=>steps.find(s=>s.id===i.step)?.role!=='music'),last=picture.at(-1);
 if(last&&last.start_ms+last.duration_ms!==durationMs)problems.push('The EDL\'s picture ends at '+(last.start_ms+last.duration_ms)+' ms and the export at '+durationMs+' ms. Offer the export this EDL rendered');
 if(problems.length)return {problems};
 const clips=picture.filter(i=>steps.find(s=>s.id===i.step)?.role==='clip').length;
 return {list:{spec:{label:said.label,...spec,loudness_milli_lufs:said.loudness_milli_lufs,peak_milli_dbfs:said.peak_milli_dbfs,duration_ms:durationMs},items,
  provenance:'Built by tsdpl assembly from '+said.edl_name+' (SHA-256 '+said.edl_sha256.slice(0,12)+'): '+clips+(clips===1?' clip':' clips')+', the music and the end card, each the approved file by its SHA-256'+(map.size?' or as the session mapped it ('+[...map.values()].join(', ')+')':'')+'. Size, frame rate, codecs and length read from the export\'s own header; loudness and peak as the session measured them'}};
}
