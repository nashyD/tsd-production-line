#!/usr/bin/env node
// MEASURE. The figures behind two claims a session gives with tsdpl offer, measured here with ffmpeg on the session's own Mac. tsdpl itself runs
// nothing and reads only files, so this is a separate script; the claim files it writes are what --picture-of and --upscale carry, and the Site checks each
// claim against the file it is given with. Nothing here talks to the Site, the relay or a provider.
//
//   picture: an end card re-read with only the narration new. The picture of the new file is decoded frame by frame and set against the end card on the page
//   now; every frame's hash has to match. The claim names that version and its bytes, the new file, the number of frames and a hash over the frames' hashes.
//   upscale: a clip's 1080p final made by upscaling the 480p draft he approved. The claim names the draft, the window of it taken, the provider's raw output
//   and the final by their SHA-256, with a hash over the window's frames. At a face shot (--face-mask or --face-box) it also gives how close the face in the
//   final is to a plain Lanczos scale of the same draft frames, as PSNR over the face's pixels in thousandths of a dB. His floor is 40 dB.
//   frame: a still lifted unchanged from a frame of a clip he approved. The clip's frames are counted, the chosen frame (the last by
//   default) is decoded at its own size and the PNG is decoded, both to the PNG's own pixel format, and their bytes compared. The report, and the command
//   list beside it, are what tsdpl review init --from-clip reads with --frame-report; nothing is written when the pixels differ. The same check proves the
//   PNG a paid end card's job started on: there the PNG is the job's input, and the end card's .mp4 is the file offered.
import fs from 'node:fs';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

export const USAGE=`measure: the figures behind tsdpl offer --picture-of and --upscale. Needs ffmpeg and ffprobe on PATH (or FFMPEG / FFPROBE).

  node <checkout>/scripts/production-line/measure.mjs picture <new end card> --was <the end card file on the page now> --version <its version id> --out <claim.json>
  node <checkout>/scripts/production-line/measure.mjs upscale <final> --draft <the approved 480p draft> --raw <the provider's output> --start <ms> --end <ms>
       [--face-mask <mask.png> | --face-box <x>,<y>,<w>,<h>] --out <claim.json>
  node <checkout>/scripts/production-line/measure.mjs frame <frame.png> --clip <the approved clip> [--frame last|<index from 0>] --out <frame-report.json>

picture passes only when every frame of the new file's picture is the old one's, so copy the video stream (-c:v copy) and change only the audio.
frame passes only when the PNG's pixels are the clip's own frame, decoded at its size with no scaling; it writes the report and <report>-commands.txt beside
it. Make the PNG with ffmpeg -i <clip> -vf "select=eq(n\\,<index>)" -fps_mode passthrough -frames:v 1 frame.png (ffmpeg 5.1 or later).
upscale: --start and --end are the window of the draft that was upscaled, in ms; the final runs that window to within a frame. At a face shot give the face's
area in the final's pixels, as a mask (white is face) or a box. The tool reads the face shots from tsdpl status ("face kept to a plain scale at ...").
Exit codes: 0 written, 1 a fault, 2 usage, 3 the files do not hold what the claim would say (nothing written).`;
const EXIT={ok:0,fault:1,usage:2,refused:3};
class Stop extends Error{constructor(code,message){super(message);this.code=code;}}
const usage=message=>new Stop(EXIT.usage,message+'\n\n'+USAGE);
const FFMPEG=process.env.FFMPEG||'ffmpeg',FFPROBE=process.env.FFPROBE||'ffprobe';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const FACE_FLOOR_MILLI_DB=40000,ONE_FRAME_MS=50,SAME_MILLI_DB=100000;

function parse(argv){
 const [command,file,...rest]=argv,flags={};
 for(let i=0;i<rest.length;i++){const a=rest[i];if(!a.startsWith('--'))throw usage('Unexpected '+JSON.stringify(a)+'.');const name=a.slice(2),value=rest[i+1];if(value===undefined||value.startsWith('--'))throw usage('--'+name+' takes a value.');flags[name]=value;i++;}
 return {command,file,flags};
}
const regular=(file,what)=>{if(!file)throw usage(what+' is missing.');let st;try{st=fs.statSync(file);}catch{throw new Stop(EXIT.fault,what+' was not found: '+file);}if(!st.isFile()||!st.size)throw new Stop(EXIT.fault,what+' is not a file with bytes: '+file);return path.resolve(file);};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function shaFile(file){const h=createHash('sha256'),fd=fs.openSync(file,'r'),buf=Buffer.alloc(1<<20);try{let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)h.update(buf.subarray(0,n));}finally{fs.closeSync(fd);}return h.digest('hex');}
const ms=(value,name)=>{const n=Number(value);if(!/^\d+$/.test(String(value))||!Number.isSafeInteger(n))throw usage('--'+name+' is a whole number of milliseconds.');return n;};
function run(cmd,args,binary=false){const r=spawnSync(cmd,args,{...(binary?{}:{encoding:'utf8'}),maxBuffer:64*1024*1024});if(r.error)throw new Stop(EXIT.fault,cmd+' could not run ('+r.error.message+'). Install ffmpeg, or set FFMPEG and FFPROBE.');if(r.status!==0)throw new Stop(EXIT.fault,cmd+' failed: '+String(r.stderr).trim().slice(-400));return r.stdout;}
export function probe(file){
 const j=JSON.parse(run(FFPROBE,['-v','error','-select_streams','v:0','-show_entries','stream=width,height:format=duration','-of','json',file]));
 const v=j.streams?.[0];if(!v)throw new Stop(EXIT.refused,'There is no picture in '+path.basename(file)+'.');
 return {width:v.width,height:v.height,duration_ms:Math.round(Number(j.format?.duration||0)*1000)};
}
// Each decoded frame's MD5, in order, as ffmpeg's framemd5 muxer prints it. A window is cut on the decoded frames, so it is exact whatever the keyframes.
export function frameHashes(file,window){
 const cut=window?['-vf','trim=start='+window.start_ms/1000+':end='+window.end_ms/1000+',setpts=PTS-STARTPTS']:[];
 return run(FFMPEG,['-v','error','-i',file,'-map','0:v:0',...cut,'-f','framemd5','-']).split('\n').filter(line=>line&&!line.startsWith('#')).map(line=>line.split(',').at(-1).trim());
}
const overHashes=hashes=>sha(hashes.join('\n'));

export function measurePicture(now,was,versionId){
 if(!UUID.test(versionId||''))throw usage('--version is the id of the end card version on the page now, as tsdpl status prints it.');
 const a=frameHashes(was),b=frameHashes(now);
 if(!a.length)throw new Stop(EXIT.refused,'The end card on the page has no frames to set against.');
 if(a.length!==b.length)throw new Stop(EXIT.refused,'The new end card has '+b.length+' frames and the one on the page '+a.length+'. Copy the video stream and change only the audio.');
 const at=a.findIndex((h,i)=>h!==b[i]);if(at>=0)throw new Stop(EXIT.refused,'The picture differs at frame '+(at+1)+' of '+a.length+'. Copy the video stream (-c:v copy) and change only the audio.');
 return {target:{version_id:versionId.toLowerCase(),sha256:shaFile(was)},now_sha256:shaFile(now),frames:a.length,picture_sha256:overHashes(a)};
}

// A stream read whole frames at a time.
function frames(args,size){
 const child=spawn(FFMPEG,args,{stdio:['ignore','pipe','pipe']});let err='';child.stderr.on('data',d=>{err+=d;});
 const done=new Promise(resolve=>child.on('close',code=>resolve(code)));
 const it=child.stdout[Symbol.asyncIterator]();let held=Buffer.alloc(0),ended=false;
 return {async next(){while(held.length<size&&!ended){const r=await it.next();if(r.done)ended=true;else held=held.length?Buffer.concat([held,r.value]):r.value;}if(held.length<size)return null;const f=held.subarray(0,size);held=held.subarray(size);return f;},
  async close(){child.stdout.destroy();child.kill();await done;},async finish(){const code=await done;if(code!==0&&code!==null)throw new Stop(EXIT.fault,'ffmpeg failed: '+err.trim().slice(-400));}};
}
export function faceMask(width,height,{mask,box}){
 if(mask){const raw=run(FFMPEG,['-v','error','-i',mask,'-vf','scale='+width+':'+height+':flags=neighbor,format=gray','-frames:v','1','-f','rawvideo','-'],true);if(raw.length!==width*height)throw new Stop(EXIT.fault,'The mask could not be read as one picture.');return raw;}
 const m=/^(\d+),(\d+),(\d+),(\d+)$/.exec(box||'');if(!m)throw usage('--face-box is <x>,<y>,<w>,<h> in the final\'s pixels.');
 const [x,y,w,h]=m.slice(1).map(Number);if(!w||!h||x+w>width||y+h>height)throw usage('--face-box lies outside the final\'s '+width+'x'+height+' picture.');
 const out=Buffer.alloc(width*height);for(let r=y;r<y+h;r++)out.fill(255,r*width+x,r*width+x+w);return out;
}
// PSNR over the face's pixels between the final and a plain Lanczos scale of the same window of the draft, frame for frame, in thousandths of a dB.
export async function facePsnr(final,draft,window,size,mask){
 const {width,height}=size,bytes=width*height*3,face=[];for(let i=0;i<mask.length;i++)if(mask[i]>127)face.push(i);
 if(!face.length)throw usage('The face area holds no pixels.');
 const a=frames(['-v','error','-i',final,'-map','0:v:0','-f','rawvideo','-pix_fmt','rgb24','-'],bytes);
 const b=frames(['-v','error','-i',draft,'-map','0:v:0','-vf','trim=start='+window.start_ms/1000+':end='+window.end_ms/1000+',setpts=PTS-STARTPTS,scale='+width+':'+height+':flags=lanczos','-f','rawvideo','-pix_fmt','rgb24','-'],bytes);
 let sum=0,count=0,n=0;
 try{for(;;){const fa=await a.next(),fb=await b.next();if(!fa||!fb)break;n++;for(const p of face){const o=p*3;for(let c=0;c<3;c++){const d=fa[o+c]-fb[o+c];sum+=d*d;}}count+=face.length*3;}}
 finally{await a.close();await b.close();}
 if(!n)throw new Stop(EXIT.refused,'There were no frames to compare.');
 const mse=sum/count;return {frames:n,psnr_milli_db:mse===0?SAME_MILLI_DB:Math.min(SAME_MILLI_DB,Math.round(10*Math.log10(255*255/mse)*1000))};
}
export async function measureUpscale(final,{draft,raw,start_ms,end_ms,mask,box}){
 if(end_ms<=start_ms)throw usage('--end comes after --start.');
 const d=probe(draft),f=probe(final),window={start_ms,end_ms};
 if(end_ms>d.duration_ms+ONE_FRAME_MS)throw new Stop(EXIT.refused,'The window runs past the end of the draft ('+end_ms+' ms of '+d.duration_ms+').');
 if(Math.abs(f.duration_ms-(end_ms-start_ms))>ONE_FRAME_MS)throw new Stop(EXIT.refused,'The final runs '+f.duration_ms+' ms and the window '+(end_ms-start_ms)+' ms. Trim the final to the window.');
 const win=frameHashes(draft,window),made=frameHashes(final).length;if(!win.length)throw new Stop(EXIT.refused,'The window holds no frames of the draft.');
 if(Math.abs(made-win.length)>1)throw new Stop(EXIT.refused,'The final has '+made+' frames and the window '+win.length+'. Upscale at the draft\'s frame rate, frame for frame.');
 const claim={from_draft_sha256:shaFile(draft),window,window_sha256:overHashes(win),raw_sha256:shaFile(raw),final_sha256:shaFile(final)};
 if(mask||box){const m=faceMask(f.width,f.height,{mask,box}),p=await facePsnr(final,draft,window,f,m);claim.face={mask_sha256:sha(m),method:'lanczos',psnr_milli_db:p.psnr_milli_db};
  if(p.psnr_milli_db<FACE_FLOOR_MILLI_DB)process.stderr.write('Note: the face is '+(p.psnr_milli_db/1000).toFixed(1)+' dB from a plain scale, under his 40 dB floor. The Site will refuse this final at a face shot.\n');}
 return claim;
}

// THE FRAME CHECK. Both sides are decoded to the PNG's own pixel format, so a grey PNG of a colour clip would compare equal: a colour
// clip's frame is an RGB or RGBA PNG. ffprobe counts the frames by decoding them, so the index is exact whatever the container says.
const PNG_SIGNATURE=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),PNG_CHANNELS={0:'gray',2:'rgb',4:'gray_alpha',6:'rgba'};
const RAW_FORMAT={rgb:{8:'rgb24',16:'rgb48be'},rgba:{8:'rgba',16:'rgba64be'},gray:{8:'gray',16:'gray16be'},gray_alpha:{8:'ya8',16:'ya16be'}};
export function pngFormat(file){
 const fd=fs.openSync(file,'r');try{const head=Buffer.alloc(33);if(fs.readSync(fd,head,0,33,0)<33||!head.subarray(0,8).equals(PNG_SIGNATURE)||head.toString('latin1',12,16)!=='IHDR')return null;
  const channels=PNG_CHANNELS[head[25]];return channels?{width:head.readUInt32BE(16),height:head.readUInt32BE(20),bit_depth:head[24],channels}:null;}finally{fs.closeSync(fd);}
}
// The program a name runs: itself when it is a path, else the first file of that name on PATH.
function located(name){
 if(path.isAbsolute(name))return fs.realpathSync(name);
 for(const dir of String(process.env.PATH||'').split(path.delimiter).filter(Boolean))for(const file of process.platform==='win32'?[name+'.exe',name]:[name]){try{const at=path.join(dir,file);if(fs.statSync(at).isFile())return fs.realpathSync(at);}catch{}}
 throw new Stop(EXIT.fault,name+' was not found on PATH. Install ffmpeg, or set FFMPEG and FFPROBE.');
}
export function measureFrame(png,{clip,frame}){
 const format=pngFormat(png);if(!format)throw usage('The frame is offered as the PNG it was decoded to, and '+path.basename(png)+' is not an RGB or grey PNG this check can read.');
 const pix=RAW_FORMAT[format.channels]?.[format.bit_depth];if(!pix)throw usage('The PNG is '+format.bit_depth+'-bit '+format.channels+', which this check does not decode.');
 const probed=JSON.parse(run(FFPROBE,['-v','error','-select_streams','v:0','-count_frames','-show_entries','stream=nb_read_frames,width,height,pix_fmt','-of','json',clip])),stream=probed.streams?.[0];
 if(!stream)throw new Stop(EXIT.refused,'There is no picture in '+path.basename(clip)+'.');
 const count=Number(stream.nb_read_frames);if(!Number.isSafeInteger(count)||count<1)throw new Stop(EXIT.refused,'ffprobe found no frames in '+path.basename(clip)+'.');
 if(!/^(gray|ya)/.test(String(stream.pix_fmt||''))&&!/^rgb/.test(format.channels))throw usage('The clip is in colour ('+stream.pix_fmt+') and the PNG is '+format.channels.replace('_',' ')+'. Decode the frame to an RGB PNG, as ffmpeg does by default.');
 const index=frame===undefined||frame==='last'?count-1:/^\d{1,7}$/.test(String(frame))?Number(frame):NaN;
 if(!Number.isSafeInteger(index))throw usage('--frame is last or the frame index counted from 0.');
 if(index>=count)throw usage('--frame '+index+' is past the last frame of the clip, which has '+count+' (counted from 0, the last is '+(count-1)+').');
 const frameArgs=['-v','error','-nostdin','-i',clip,'-map','0:v:0','-vf','select=eq(n\\,'+index+')','-fps_mode','passthrough','-frames:v','1','-f','rawvideo','-pix_fmt',pix,'-'],pngArgs=['-v','error','-nostdin','-i',png,'-f','rawvideo','-pix_fmt',pix,'-'];
 const a=run(FFMPEG,frameArgs,true),b=run(FFMPEG,pngArgs,true);
 if(!a.length||!a.equals(b))throw new Stop(EXIT.refused,'The pixels of '+path.basename(png)+' ('+format.width+' × '+format.height+') differ from frame '+index+' of '+path.basename(clip)+' ('+stream.width+' × '+stream.height+'). Decode that frame again with no scaling, for example ffmpeg -i <clip> -vf "select=eq(n\\,'+index+')" -fps_mode passthrough -frames:v 1 frame.png. Nothing was written.');
 const version=(/ffmpeg version \S*?(\d[0-9A-Za-z.+-]{0,30})/.exec(run(FFMPEG,['-version']))||[])[1]||'0',named=args=>args.map(arg=>arg===clip?path.basename(clip):arg===png?path.basename(png):/[()\\,]/.test(arg)?'"'+arg+'"':arg).join(' ');
 return {report:{format:'tsdpl-frame-check.v1',checked_at:new Date().toISOString(),clip:{file:path.basename(clip),sha256:shaFile(clip),frame_count:count,width:Number(stream.width),height:Number(stream.height),pix_fmt:String(stream.pix_fmt||'')},
  frame:{index,last:index===count-1},png:{file:path.basename(png),sha256:shaFile(png),...format},raw:{pix_fmt:pix,clip_frame_sha256:sha(a),png_sha256:sha(b)},ffmpeg:{version,binary_sha256:shaFile(located(FFMPEG))},pixels_match:true},
  commands:['frame check of '+path.basename(png)+' against '+path.basename(clip)+', ffmpeg '+version,'ffprobe '+named(['-v','error','-select_streams','v:0','-count_frames','-show_entries','stream=nb_read_frames,width,height,pix_fmt','-of','json',clip]),
   'ffmpeg '+named(frameArgs)+'   (sha256 of the bytes: '+sha(a)+')','ffmpeg '+named(pngArgs)+'   (sha256 of the bytes: '+sha(b)+')','to write the PNG again: ffmpeg -v error -i '+path.basename(clip)+' -map 0:v:0 -vf "select=eq(n\\,'+index+')" -fps_mode passthrough -frames:v 1 -c:v png frame.png']};
}
async function main(argv){
 const {command,file,flags}=parse(argv);
 if(!command||command==='help'||command==='--help')throw usage('Name picture, upscale or frame.');
 const out=flags.out?path.resolve(flags.out):null;if(!out)throw usage('--out names the claim file to write.');
 let claim;
 if(command==='picture'){const allowed=['was','version','out'];for(const k of Object.keys(flags))if(!allowed.includes(k))throw usage('picture takes --was, --version and --out.');claim=measurePicture(regular(file,'The new end card'),regular(flags.was,'--was, the end card on the page now,'),flags.version);}
 else if(command==='upscale'){const allowed=['draft','raw','start','end','face-mask','face-box','out'];for(const k of Object.keys(flags))if(!allowed.includes(k))throw usage('upscale takes --draft, --raw, --start, --end, --face-mask or --face-box, and --out.');
  if(flags['face-mask']&&flags['face-box'])throw usage('Give the face as a mask or a box, not both.');
  claim=await measureUpscale(regular(file,'The final'),{draft:regular(flags.draft,'--draft, the approved 480p draft,'),raw:regular(flags.raw,'--raw, the provider\'s output,'),start_ms:ms(flags.start,'start'),end_ms:ms(flags.end,'end'),mask:flags['face-mask']?regular(flags['face-mask'],'--face-mask'):undefined,box:flags['face-box']});}
 else if(command==='frame'){const allowed=['clip','frame','out'];for(const k of Object.keys(flags))if(!allowed.includes(k))throw usage('frame takes --clip, --frame and --out.');
  // The command list goes beside the report, named after it, and the report names it with its hash.
  const {report,commands}=measureFrame(regular(file,'The frame PNG'),{clip:regular(flags.clip,'--clip, the approved clip,'),frame:flags.frame}),list=out.replace(/\.json$/i,'')+'-commands.txt';
  fs.writeFileSync(list,commands.join('\n')+'\n',{flag:'w'});claim={...report,commands:{file:path.basename(list),sha256:shaFile(list)}};}
 else throw usage('Unknown command '+JSON.stringify(command)+'.');
 fs.writeFileSync(out,JSON.stringify(claim,null,2)+'\n',{flag:'w'});
 process.stdout.write('written · '+command+' · '+out+(command==='frame'?' · '+(claim.frame.last?'the last frame':'frame '+claim.frame.index)+' of '+claim.clip.frame_count+', the PNG\'s pixels are that frame exactly; give it to tsdpl review init --from-clip with --frame-report':command==='picture'?' · '+claim.frames+' frames, the same picture':' · window '+claim.window.start_ms+' to '+claim.window.end_ms+' ms'+(claim.face?' · face '+(claim.face.psnr_milli_db/1000).toFixed(1)+' dB':''))+'\n');
}
// Run as a command when this is the file node was started with, on a Mac and on Windows alike: the two real paths compared, as tsdpl.mjs
// does. A file URL built by hand from argv[1] matched only a Mac path, so on Windows every command printed nothing and exited 0. Imported, it runs nothing.
const direct=(()=>{try {return !!process.argv[1]&&fs.realpathSync(process.argv[1])===fs.realpathSync(fileURLToPath(import.meta.url));} catch {return false;}})();
if(direct){
 main(process.argv.slice(2)).then(()=>process.exit(EXIT.ok),error=>{process.stderr.write((error instanceof Stop?error.message:'measure failed: '+(error?.stack||error))+'\n');process.exit(error instanceof Stop?error.code:EXIT.fault);});
}
