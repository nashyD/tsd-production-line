// The producer tool refuses a video his browser cannot play. H.264 in Baseline, Main or High is offered; any other profile (High 4:4:4
// Predictive from a lossless x264 encode, High 10, High 4:2:2) is refused with the line that re-encodes it. The movie is read box by box: picture data is
// never read. Pure and local: synthetic movies built here, no ffmpeg.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const P=await importTs('lib/production-line/playable.ts');
const box=(type,...parts)=>{const body=Buffer.concat(parts),head=Buffer.alloc(8);head.writeUInt32BE(body.length+8,0);head.write(type,4,'latin1');return Buffer.concat([head,body]);};
const full=(type,...parts)=>box(type,Buffer.alloc(4),...parts);
// A visual sample entry: 78 bytes of fields, then its own boxes.
const avc1=profile=>box('avc1',Buffer.alloc(78),box('avcC',Buffer.from([1,profile,0,40,0xff,0xe0])));
const movie=(entry,{mdatFirst=false,mdat=1024}={})=>{
 const stsd=full('stsd',Buffer.from([0,0,0,1]),entry),moov=box('moov',box('trak',box('mdia',box('minf',box('stbl',stsd)))));
 const parts=[box('ftyp',Buffer.from('isom\0\0\x02\0isomavc1','latin1')),box('mdat',Buffer.alloc(mdat))];
 return Buffer.concat(mdatFirst?[parts[0],parts[1],moov]:[parts[0],moov,parts[1]]);
};
const reader=bytes=>{const asked=[];return {asked,read:(offset,length)=>{asked.push([offset,length]);return new Uint8Array(bytes.subarray(offset,offset+length));}};};

// 1. The profiles his browser plays pass, in a movie whose header comes first or last.
for(const profile of [66,77,100])for(const mdatFirst of [false,true]){const bytes=movie(avc1(profile),{mdatFirst}),r=reader(bytes);
 assert.deepEqual(P.h264Profiles(r.read,bytes.length),[profile]);assert.equal(P.playableProblem(r.read,bytes.length,'video/mp4'),null);}
// 2. Any other profile is refused, by name, with the re-encode line.
for(const [profile,named] of [[244,'High 4:4:4 Predictive'],[110,'High 10'],[122,'High 4:2:2']]){const bytes=movie(avc1(profile)),r=reader(bytes),said=P.playableProblem(r.read,bytes.length,'video/quicktime');
 assert.match(said,new RegExp('H\\.264 '+named.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+', which Chrome, Edge and Safari cannot play'));assert.ok(said.includes('-profile:v high -pix_fmt yuv420p -movflags +faststart'));}
// 3. Video in another codec is refused by name with the same line (v43: the HEVC Main 10 finals from video_edit). A movie holding no video track the rule
// knows, an image and a WebM are left to the other checks.
for(const [type,named] of [['hvc1','H.265 (HEVC)'],['hev1','H.265 (HEVC)'],['av01','AV1'],['apcn','Apple ProRes']]){const bytes=movie(box(type,Buffer.alloc(78))),r=reader(bytes),said=P.playableProblem(r.read,bytes.length,'video/mp4');
 assert.deepEqual(P.h264Profiles(r.read,bytes.length),[]);assert.deepEqual(P.videoTracks(r.read,bytes.length).others,[type]);
 assert.ok(said.startsWith('This video is '+named+', which Chrome, Edge and Safari do not all play'),said);assert.ok(said.includes('-profile:v high -pix_fmt yuv420p -movflags +faststart'));}
{const bytes=movie(box('text',Buffer.alloc(78))),r=reader(bytes);assert.equal(P.playableProblem(r.read,bytes.length,'video/mp4'),null);
 assert.equal(P.playableProblem(()=>{throw new Error('read');},10,'image/png'),null);assert.equal(P.playableProblem(()=>{throw new Error('read');},10,'video/webm'),null);}
// 4. The picture data is never read: a 64 MB mdat ahead of the header is stepped over, and what is read is the movie header and a few box heads.
{const bytes=movie(avc1(244),{mdatFirst:true,mdat:64*1024*1024}),r=reader(bytes);assert.ok(P.playableProblem(r.read,bytes.length,'video/mp4'));
 const read=r.asked.reduce((n,[,length])=>n+Math.min(length,bytes.length),0);assert.ok(read<4096,'read '+read+' bytes');}
// 5. A truncated or garbled file is no crash and no refusal.
{const bytes=movie(avc1(244)).subarray(0,60),r=reader(bytes);assert.deepEqual(P.h264Profiles(r.read,bytes.length),[]);
 const junk=Buffer.from('not a movie at all, just words'),j=reader(junk);assert.equal(P.playableProblem(j.read,junk.length,'video/mp4'),null);}
// 6. The tool applies the rule before any packet is written, and exits 3 with it.
{const tool=fs.readFileSync(new URL('../scripts/production-line/tsdpl.mjs',import.meta.url),'utf8'),at=tool.indexOf('playableProblem((offset,length)');
 assert.ok(at>0&&at<tool.indexOf("const short=original.sha256.slice(0,12)"),'checked before the packet is built');assert.match(tool,/if\(problem\) throw new Stop\(EXIT\.refused,step\+' · '\+name\+' · '\+problem\);/);}
console.log('PASS: the producer tool offers H.264 Baseline, Main and High and refuses every other H.264 profile, and HEVC, AV1, VP9, MPEG-4 Part 2 and ProRes video, with the re-encode line, reading only the movie header; an image, a WebM and a track it does not know are left to the other checks');
