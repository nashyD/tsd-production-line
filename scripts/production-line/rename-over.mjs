// PUTTING A FILE IN PLACE. The producer tool and its link write a file whole beside its place and then rename it over the
// old one, so a reader sees the old file or the new one and never half of one. On a Mac or Linux that rename always lands. On Windows it is refused for a
// moment while another program has the old file open: the session's tool reading the gate the link is replacing, or the virus scanner looking at a file
// just written. So on Windows the rename is tried again for up to two seconds before the error is let through; elsewhere it is the plain rename.
import fs from 'node:fs';

const BUSY=new Set(['EPERM','EACCES','EBUSY']),pause=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
export function renameOver(from,to){
 if(process.platform!=='win32'){fs.renameSync(from,to);return;}
 for(let tries=0;;tries++){
  try{fs.renameSync(from,to);return;}
  catch(error){if(!BUSY.has(error?.code)||tries>=40)throw error;pause(50);}
 }
}
