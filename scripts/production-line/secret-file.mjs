// A SECRET KEPT ON THIS COMPUTER: a producer token or Vercel's bypass, written once and read by `tsdpl link`.
// On a Mac or Linux the file is the secret itself, readable by this user alone (0600),. Windows has no such mode: every file
// reads as open to all there, so the file holds the secret encrypted for this Windows user with DPAPI (through the PowerShell every Windows ships), and
// only this user on this computer can read it back. A copy of the file is useless anywhere else.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

export const DPAPI='dpapi:';
const windows=process.platform==='win32';
// The secret goes in on stdin and comes back on stdout, never on a command line another process could read.
const powershell=(script,input)=>execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{input,encoding:'utf8',stdio:['pipe','pipe','pipe'],windowsHide:true}).trim();
const PROTECT="Add-Type -AssemblyName System.Security;$s=[Console]::In.ReadToEnd().Trim();[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($s),$null,'CurrentUser'))";
const UNPROTECT="Add-Type -AssemblyName System.Security;$s=[Console]::In.ReadToEnd().Trim();[Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($s),$null,'CurrentUser'))";

export function saveSecret(file,secret){
 fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
 if(windows){fs.writeFileSync(file,DPAPI+powershell(PROTECT,secret)+'\n');return;}
 fs.writeFileSync(file,secret+'\n',{mode:0o600});fs.chmodSync(file,0o600);
}
// The secret, or '' when there is no file. A Mac file others can read is refused with the one command that fixes it.
export function readSecret(file,refuse){
 let text;try{text=fs.readFileSync(file,'utf8').trim();}catch(error){if(error?.code==='ENOENT')return '';throw error;}
 if(text.startsWith(DPAPI)){
  if(!windows)refuse(file+' was saved on Windows and can be read there only. Save it again on this computer.');
  try{return powershell(UNPROTECT,text.slice(DPAPI.length));}catch{refuse(file+' could not be read by this Windows user. Save it again.');}
 }
 if(!windows&&(fs.statSync(file).mode&0o077))refuse(file+' can be read by other users of this computer. Run: chmod 600 '+file);
 return text;
}
export const savedWords=windows?'saved for this Windows user only':'owner-only';
