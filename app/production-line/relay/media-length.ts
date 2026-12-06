// The length of a clip or a sound, read from its own bytes. PURE: no DOM, no network and no import, so the same code runs in the
// relay window, in a test and in the drill. A relay window usually sits behind another tab, where the browser will not load a media
// element, so the length of the common files is read here from their headers: the movie header of an MP4, MOV or M4A and the format
// and data chunks of a WAV. Only the few bytes of each header are asked for, never the whole file.
// The review page lets the owner approve only when its own player's length is within max(250 ms, 1%) of the saved one, so a reader
// here answers only where the header states the length outright. Anything else is null, which means "not known from the bytes":
// a movie written in fragments, whose header states at most its first piece, and a WAV whose format chunk disagrees with itself.

// A file as something that hands out a few of its bytes at a time. A Blob's slice fits, and so does an array already in memory.
export type ByteSource={size:number;read(start:number,end:number):Promise<Uint8Array>|Uint8Array};
export const sourceOf=(bytes:Uint8Array):ByteSource=>({size:bytes.byteLength,read:(start,end)=>bytes.subarray(start,end)});
export const MAX_LENGTH_MS=4*60*60*1000;
const whole=(ms:number):number|null=>Number.isSafeInteger(ms)&&ms>0&&ms<=MAX_LENGTH_MS?ms:null;
async function take(source:ByteSource,start:number,length:number):Promise<DataView|null>{
 if(!Number.isSafeInteger(start)||start<0||length<=0||start+length>source.size)return null;
 const bytes=await source.read(start,start+length);
 return bytes&&bytes.byteLength===length?new DataView(bytes.buffer,bytes.byteOffset,length):null;
}
const word=(view:DataView,at:number)=>String.fromCharCode(view.getUint8(at),view.getUint8(at+1),view.getUint8(at+2),view.getUint8(at+3));
// Eight bytes as one whole number, or null when it is too large to hold exactly.
const long=(view:DataView,at:number):number|null=>{const high=view.getUint32(at),low=view.getUint32(at+4);return high>0x1fffff?null:high*4294967296+low;};

// MP4, MOV and M4A. The file is a row of boxes, each led by its size and a four-letter name. The movie box may sit at the very end,
// after all the media, so the row is walked box by box and only each box's first bytes are read.
type Box={name:string;body:number;end:number};
async function boxAt(source:ByteSource,at:number,limit:number):Promise<Box|null>{
 const head=await take(source,at,8);if(!head||at+8>limit)return null;
 let size:number|null=head.getUint32(0),body=at+8;const name=word(head,4);
 // A size of 1 says the real size follows in eight bytes; a size of 0 says the box runs to the end.
 if(size===1){const wide=await take(source,at+8,8);if(!wide)return null;size=long(wide,0);body=at+16;}
 else if(size===0)size=limit-at;
 if(size===null||size<body-at||at+size>limit)return null;
 return {name,body,end:at+size};
}
async function find(source:ByteSource,from:number,limit:number,name:string):Promise<Box|null>{
 for(let at=from,seen=0;at+8<=limit&&seen<4096;seen++){const box=await boxAt(source,at,limit);if(!box)return null;if(box.name===name)return box;at=box.end;}
 return null;
}
export async function movieLength(source:ByteSource):Promise<number|null>{
 const movie=await find(source,0,source.size,'moov');if(!movie)return null;
 // The movie box is walked to its end. A file written in fragments says so in a box of its own, mvex, and its header then states the length
 // of the first piece at most. A box that cannot be read leaves that open, so it is no length either.
 let header:Box|null=null;
 for(let at=movie.body,seen=0;at+8<=movie.end;seen++){
  const box=seen<4096?await boxAt(source,at,movie.end):null;if(!box||box.name==='mvex')return null;
  if(box.name==='mvhd'&&!header)header=box;at=box.end;
 }
 if(!header)return null;
 const first=await take(source,header.body,1),version=first?.getUint8(0);
 // Version 0 keeps its times in four bytes each, version 1 in eight. After two times come the units per second and the length in those units.
 if(version===0){
  const view=header.end-header.body>=20?await take(source,header.body+12,8):null;if(!view)return null;
  const scale=view.getUint32(0),units=view.getUint32(4);
  // A length of all ones, or of nothing, says the header does not know: a file written in fragments keeps its length elsewhere.
  return scale&&units&&units!==0xffffffff?whole(Math.round(units*1000/scale)):null;
 }
 if(version===1){
  const view=header.end-header.body>=32?await take(source,header.body+20,12):null;if(!view)return null;
  const scale=view.getUint32(0),units=long(view,4);
  return scale&&units?whole(Math.round(units*1000/scale)):null;
 }
 return null;
}

// WAV. After the twelve-byte lead comes a row of chunks, each led by a four-letter name and its size. The format chunk says how many
// bytes one moment of sound takes and how many moments a second holds; the data chunk's size is the sound itself.
const PLAIN_SOUND=[1,3,6,7];
export async function waveLength(source:ByteSource):Promise<number|null>{
 const lead=await take(source,0,12);if(!lead||word(lead,0)!=='RIFF'||word(lead,8)!=='WAVE')return null;
 let rate=0,frame=0;
 for(let at=12,seen=0;at+8<=source.size&&seen<4096;seen++){
  const head=await take(source,at,8);if(!head)return null;
  const name=word(head,0),size=head.getUint32(4,true);
  if(name==='fmt '){
   const format=size>=16?await take(source,at+8,Math.min(size,26)):null;if(!format)return null;
   let kind=format.getUint16(0,true);
   // The extensible form keeps the real kind of sound further in.
   if(kind===0xfffe){if(format.byteLength<26)return null;kind=format.getUint16(24,true);}
   if(!PLAIN_SOUND.includes(kind))return null;
   rate=format.getUint32(4,true);frame=format.getUint16(12,true);
   // One moment of plain sound takes its channels times the bytes of one sample. A player works the length out from those two, so a
   // chunk whose stated size for one moment is anything else would give another length here than there.
   const channels=format.getUint16(2,true),bits=format.getUint16(14,true);
   if(!channels||!bits||bits%8||frame!==channels*bits/8)return null;
  }else if(name==='data'){
   if(!rate||!frame)return null;
   // A file written as a stream may state a size it could not know. The sound then runs to the end of the file.
   const left=source.size-(at+8),bytes=size===0xffffffff||size>left?left:size;
   return whole(Math.round(Math.floor(bytes/frame)*1000/rate));
  }
  at+=8+size+size%2;
 }
 return null;
}
// The length in whole milliseconds, or null when these bytes do not state it in a form read here.
export async function lengthFromBytes(source:ByteSource,mime:string):Promise<number|null>{
 try{
  if(mime==='video/mp4'||mime==='video/quicktime'||mime==='audio/mp4')return await movieLength(source);
  if(mime==='audio/wav')return await waveLength(source);
 }catch{/* Bytes that cannot be walked state no length. */}
 return null;
}

// MP3, for a length the browser's audio decoder gave. Chrome's player takes the length of an MP3 from the count its encoder left in
// the first frame (Xing, Info or VBRI). With no count it works the length out from the size of the file and its bit rate, which
// is right only when the rate never changes. So a decoded length stands when the count is there, or when the file's size at the
// first frame's rate comes to the same length. Otherwise the two would differ and the owner could not approve the file.
const MP3_KBPS=[[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320],[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160]];
export async function mp3Holds(source:ByteSource,decodedMs:number):Promise<boolean>{
 let at=0;const tag=await take(source,0,10);
 // A tag in front of the sound gives its own size, seven bits to a byte.
 if(tag&&word(tag,0).startsWith('ID3'))at=10+((tag.getUint8(6)&127)<<21|(tag.getUint8(7)&127)<<14|(tag.getUint8(8)&127)<<7|tag.getUint8(9)&127)+(tag.getUint8(5)&16?10:0);
 const lead=await take(source,at,Math.min(2048,source.size-at));if(!lead)return false;
 for(let i=0;i+4<=lead.byteLength;i++){
  const b1=lead.getUint8(i+1),b2=lead.getUint8(i+2),version=b1>>3&3,rate=b2>>4;
  // A frame of layer III starts with eleven set bits, then names its version, its bit rate and its sample rate.
  if(lead.getUint8(i)!==0xff||(b1&0xe0)!==0xe0||version===1||(b1>>1&3)!==1||rate===0||rate===15||(b2>>2&3)===3)continue;
  for(let j=i+4;j+4<=Math.min(lead.byteLength,i+200);j++){const name=word(lead,j);if(name==='Xing'||name==='Info'||name==='VBRI')return true;}
  const estimate=(source.size-at-i)*8/MP3_KBPS[version===3?0:1][rate];
  return Math.abs(estimate-decodedMs)<=Math.max(125,decodedMs*.005);
 }
 return false;
}

// HOW THE RELAY WINDOW MEASURES. A number is the length. Null is a definite no: the browser's own player opened the file and could
// not read it, so it could not be reviewed here either. 'front' and 'later' both mean "not now": the window has to be in front
// for this kind of file, or the player did not answer in time. Neither is ever a refusal.
// In front, the player answers. Behind another window, the header answers where it states the length outright, the audio decoder
// may answer for sound, and everything else waits for the front.
export type Measured=number|null|'front'|'later';
export type Measurer={
 // Whether the window is showing. A media element loads only then.
 visible():boolean;
 // The browser's own player, as the review page uses it.
 element(bytes:Uint8Array,mime:string):Promise<Measured>;
 // The browser's audio decoder, which also works while the window is behind another. Null when it could not decode.
 decode?(bytes:Uint8Array,mime:string):Promise<number|null>;
};
// Sound larger than this is not decoded in the background: decoding holds the whole sound in memory.
export const DECODE_LIMIT_BYTES=25*1024*1024;
export async function measureLength(bytes:Uint8Array,mime:string,how:Measurer):Promise<Measured>{
 // While the window is showing, the player is asked first and its answer stands: its length is the one the owner's own player will give,
 // and a file it cannot open could not be reviewed, whatever its header states. Only a window behind another reads the bytes.
 if(how.visible())return how.element(bytes,mime);
 const stated=await lengthFromBytes(sourceOf(bytes),mime);
 if(stated!==null)return stated;
 if(mime.startsWith('audio/')&&how.decode&&bytes.byteLength<=DECODE_LIMIT_BYTES){
  const decoded=await how.decode(bytes,mime).catch(()=>null);
  if(typeof decoded==='number'&&whole(decoded)!==null&&(mime!=='audio/mpeg'||await mp3Holds(sourceOf(bytes),decoded).catch(()=>false)))return decoded;
 }
 return 'front';
}
