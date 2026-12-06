// A producer token kept on the computer that runs `tsdpl link`. On a Mac or Linux the file is the token, readable by this
// user alone, and a file others can read is refused with the command that fixes it. On Windows the file holds the token encrypted for this Windows user
// (DPAPI), never the token itself, and reads back only here. Synthetic tokens in a temporary folder; nothing leaves this computer.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {saveSecret,readSecret,DPAPI} from '../scripts/production-line/secret-file.mjs';

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-secret-')),file=path.join(dir,'nested','synthetic.token'),token='tsdpl_'+'S'.repeat(43);
const refused=[];const refuse=line=>{refused.push(line);throw new Error('refused');};
try{
 assert.equal(readSecret(path.join(dir,'missing.token'),refuse),'','no file reads as no token');
 saveSecret(file,token);
 const text=fs.readFileSync(file,'utf8');
 assert.equal(readSecret(file,refuse),token,'the token reads back');
 if(process.platform==='win32'){
  assert.ok(text.startsWith(DPAPI)&&!text.includes(token),'on Windows the file holds the token encrypted, never the token');
  fs.writeFileSync(file,DPAPI+'bm90IGEgcHJvdGVjdGVkIGJsb2I=\n');
  assert.throws(()=>readSecret(file,refuse),/refused/);assert.match(refused.at(-1),/could not be read by this Windows user/);
 }else{
  assert.equal(text,token+'\n','elsewhere the file is the token');
  assert.equal(fs.statSync(file).mode&0o777,0o600,'readable by this user alone');
  fs.chmodSync(file,0o644);
  assert.throws(()=>readSecret(file,refuse),/refused/);assert.match(refused.at(-1),/can be read by other users of this computer\. Run: chmod 600 /);
  fs.writeFileSync(file,DPAPI+'AAAA\n',{mode:0o600});fs.chmodSync(file,0o600);
  assert.throws(()=>readSecret(file,refuse),/refused/);assert.match(refused.at(-1),/was saved on Windows and can be read there only/);
 }
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('PASS: on '+process.platform+' a producer token is saved '+(process.platform==='win32'?'encrypted for this Windows user and reads back only here':'readable by this user alone, and a file others can read, or one saved on Windows, is refused with what fixes it'));
