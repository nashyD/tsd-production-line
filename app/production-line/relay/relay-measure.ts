import {measureLength,type Measured} from './media-length';
// The browser's side of reading a file's length in the relay window. While the window is showing, the browser's own player is asked,
// as the review page asks it, and its error is the definite no. Chrome loads no media element in a window that is behind another, so
// there the header readers in media-length.ts answer for MP4, MOV, M4A and WAV, and sound can also be decoded. Nothing here talks to the Site.
const ELEMENT_WAIT_MS=15000,DECODE_RATE=8000;
const visible=()=>document.visibilityState==='visible';
function element(bytes:Uint8Array,mime:string):Promise<Measured>{
 return new Promise(resolve=>{
  if(!visible()){resolve('front');return;}
  const el=document.createElement(mime.startsWith('audio/')?'audio':'video'),url=URL.createObjectURL(new Blob([bytes as BlobPart],{type:mime}));
  // The player's own error is a definite no. No answer in time, or a window that went behind another meanwhile, is "not now".
  const done=(value:Measured)=>{clearTimeout(timer);document.removeEventListener('visibilitychange',hidden);URL.revokeObjectURL(url);el.removeAttribute('src');el.load();resolve(value);};
  const hidden=()=>{if(!visible())done('front');},timer=setTimeout(()=>done(visible()?'later':'front'),ELEMENT_WAIT_MS);
  document.addEventListener('visibilitychange',hidden);
  el.onloadedmetadata=()=>{const ms=Math.round(el.duration*1000);done(Number.isSafeInteger(ms)&&ms>0?ms:null);};el.onerror=()=>done(null);el.preload='metadata';el.src=url;
 });
}
// Decoded at a low rate, which keeps the length and takes a fraction of the memory. The decoder empties the buffer it is given, so it gets a copy.
async function decode(bytes:Uint8Array):Promise<number|null>{
 const scope=window as unknown as {OfflineAudioContext?:typeof OfflineAudioContext;webkitOfflineAudioContext?:typeof OfflineAudioContext},Context=scope.OfflineAudioContext||scope.webkitOfflineAudioContext;
 if(!Context)return null;
 const sound=await new Context(1,1,DECODE_RATE).decodeAudioData(bytes.slice().buffer),ms=Math.round(sound.duration*1000);
 return Number.isSafeInteger(ms)&&ms>0?ms:null;
}
// The length of a clip or a sound in whole milliseconds, or why it is not known now. See Measured.
export const measure=(bytes:Uint8Array,mime:string):Promise<Measured>=>measureLength(bytes,mime,{visible,element,decode});
// The two browser readers on their own, so a check in a real browser can set each beside the header readers.
export const browserReaders={element,decode};
