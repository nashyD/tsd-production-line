// PLAYABLE IN HIS BROWSER. Chrome, Edge and Safari play H.264 in the Baseline, Main and High profiles only, and those are 4:2:0 by
// definition. A file in another profile, such as High 4:4:4 Predictive from a lossless x264 encode (-qp 0), shows "Preview unavailable" on his page, so the
// producer tool refuses to offer it and says how to re-encode it. The file is read box by box through the reader it is given: the movie's header boxes
// only, never the picture data, so a 100 MB clip costs a few kilobytes. A file that is not an MP4 or QuickTime movie, or holds no H.264 track, is left
// to the other checks: this rule speaks only to H.264 it can read.
// Widened in version 45 (2026-10-16): a video track in another codec is refused the same way. Every 1080p final from video_edit came back H.265 (HEVC) Main 10
// and needed an H.264 re-encode before his page would play it (one early commercial); HEVC, AV1, VP9, MPEG-4 Part 2 and ProRes are not played by all three.
export type ReadAt=(offset:number,length:number)=>Uint8Array;
export const PLAYABLE_PROFILES:Readonly<Record<number,string>>=Object.freeze({66:'Baseline',77:'Main',100:'High'});
const PROFILE_NAMES:Readonly<Record<number,string>>=Object.freeze({44:'CAVLC 4:4:4 Intra',88:'Extended',110:'High 10',118:'Multiview High',122:'High 4:2:2',128:'Stereo High',144:'High 4:4:4',244:'High 4:4:4 Predictive'});
export const REENCODE='ffmpeg -i <file> -c:v libx264 -crf 12 -profile:v high -pix_fmt yuv420p -movflags +faststart -c:a copy <new file>.mp4';
const CONTAINERS=new Set(['moov','trak','mdia','minf','stbl']);
// Sample entries of video in another codec, by the name the tool prints.
export const OTHER_VIDEO:Readonly<Record<string,string>>=Object.freeze({hvc1:'H.265 (HEVC)',hev1:'H.265 (HEVC)',av01:'AV1',vp09:'VP9',mp4v:'MPEG-4 Part 2',apco:'Apple ProRes',apcs:'Apple ProRes',apcn:'Apple ProRes',apch:'Apple ProRes',ap4h:'Apple ProRes 4444',ap4x:'Apple ProRes 4444 XQ'});
const name=(b:Uint8Array,at:number)=>String.fromCharCode(b[at],b[at+1],b[at+2],b[at+3]);
const u32=(b:Uint8Array,at:number)=>((b[at]<<24)>>>0)+(b[at+1]<<16)+(b[at+2]<<8)+b[at+3];
// Each H.264 profile, and each sample entry of video in another codec, found in the movie's sample descriptions. Empty when there is none to read.
export type VideoTracks={h264:number[];others:string[]};
export function h264Profiles(read:ReadAt,size:number):number[]{return videoTracks(read,size).h264;}
export function videoTracks(read:ReadAt,size:number):VideoTracks{
 const found:VideoTracks={h264:[],others:[]};
 // The top level is walked header by header, so mdat is stepped over unread. moov is read whole, and only it.
 for(let at=0,guard=0;at+8<=size&&guard<4096;guard++){
  const head=read(at,16);if(head.length<8)break;let length=u32(head,0),header=8;const type=name(head,4);
  if(length===1){if(head.length<16)break;length=u32(head,8)*4294967296+u32(head,12);header=16;}else if(length===0)length=size-at;
  if(length<header||at+length>size)break;
  if(type==='moov'&&length<=64*1024*1024)scan(read(at,length),header,length,found,0);
  at+=length;
 }
 return found;
}
function scan(b:Uint8Array,from:number,to:number,found:VideoTracks,depth:number){
 for(let at=from;at+8<=to&&depth<12;){
  const length=u32(b,at),type=name(b,at+4);if(length<8||at+length>to)return;
  if(CONTAINERS.has(type))scan(b,at+8,at+length,found,depth+1);
  // stsd: a full box, then its entry count, then the sample entries. A visual entry's own boxes begin 78 bytes into its body.
  else if(type==='stsd')for(let e=at+16,n=0;e+8<=at+length&&n<16;n++){const elen=u32(b,e),etype=name(b,e+4);if(elen<8||e+elen>at+length)break;if(etype==='avc1'||etype==='avc3')avcC(b,e+8+78,e+elen,found.h264);else if(Object.prototype.hasOwnProperty.call(OTHER_VIDEO,etype))found.others.push(etype);e+=elen;}
  at+=length;
 }
}
function avcC(b:Uint8Array,from:number,to:number,found:number[]){
 for(let at=from;at+8<=to;){const length=u32(b,at);if(length<8||at+length>to)return;if(name(b,at+4)==='avcC'&&length>=12){found.push(b[at+9]);return;}at+=length;}
}
// The refusal for a file his browser cannot play, in the words the tool prints. Null when every video track is H.264 in a profile it plays, or there is none.
export function playableProblem(read:ReadAt,size:number,mime:string):string|null{
 if(!/^video\/(mp4|quicktime)$/.test(mime))return null;
 const tracks=videoTracks(read,size),bad=tracks.h264.filter(p=>!(p in PLAYABLE_PROFILES)),other=[...new Set(tracks.others.map(type=>OTHER_VIDEO[type]))];
 if(!bad.length&&!other.length)return null;
 const words=bad.length?'H.264 '+[...new Set(bad)].map(p=>PROFILE_NAMES[p]||'profile '+p).join(', '):'';
 const said=other.length?(words?words+' and ':'')+other.join(', ')+', which Chrome, Edge and Safari do not all play':words+', which Chrome, Edge and Safari cannot play';
 return 'This video is '+said+', so it would show "Preview unavailable" on his page. Re-encode it to H.264 High, 4:2:0, and offer the new file: '+REENCODE;
}
