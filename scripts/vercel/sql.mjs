#!/usr/bin/env node
// The local store, for tests and drills only: what `wrangler d1 execute DB --local --command <sql> --json` gave on the Site's tree, against the libSQL file
// this tree's app reads (TSDPL_DATABASE_URL, or file:.data/tsdpl.db). One result per statement, in wrangler's own JSON shape, so every suite reads it as before.
// Refuses a Turso URL: this never touches a hosted database.
//   node scripts/vercel/sql.mjs --command "<sql>[; <sql> ...]" [--json]
//   node scripts/vercel/sql.mjs --delete-object <key>      (the stored file and its verified record, from the local folder store)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createClient} from '@libsql/client';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),args=process.argv.slice(2);
const url=process.env.TSDPL_DATABASE_URL||'file:'+path.join(repo,'.data/tsdpl.db');
if(!url.startsWith('file:')){console.error('sql.mjs works on the local libSQL file only.');process.exit(2);}
const client=createClient({url});
// Statements split on semicolons outside quotes and comments.
function split(sql){
 const out=[];let cur='',q=null;
 for(let i=0;i<sql.length;i++){
  const c=sql[i];
  if(q){cur+=c;if(c===q){if(sql[i+1]===q){cur+=sql[++i];}else q=null;}continue;}
  if(c==="'"||c==='"'||c==='`'){q=c;cur+=c;continue;}
  if(c==='-'&&sql[i+1]==='-'){while(i<sql.length&&sql[i]!=='\n')i++;continue;}
  if(c===';'){if(cur.trim())out.push(cur.trim());cur='';continue;}
  cur+=c;
 }
 if(cur.trim())out.push(cur.trim());return out;
}
const plain=v=>typeof v==='bigint'?(v<=BigInt(Number.MAX_SAFE_INTEGER)&&v>=BigInt(Number.MIN_SAFE_INTEGER)?Number(v):v.toString()):v instanceof Uint8Array||v instanceof ArrayBuffer?Array.from(new Uint8Array(v)):v;
const del=args.indexOf('--delete-object');
if(del>=0){
 const key=String(args[del+1]||'').replace(/^site-creator-r2\//,''),root=path.resolve(repo,process.env.TSDPL_MEDIA_DIR||'.data/media');
 if(!key||key.split('/').some(p=>p===''||p==='.'||p==='..')){console.error('Name the stored object by its key.');process.exit(2);}
 fs.rmSync(path.join(root,...key.split('/')),{force:true});
 await client.execute({sql:'DELETE FROM media_objects WHERE key=?',args:[key]}).catch(()=>{});
 console.log(JSON.stringify([{results:[],success:true,meta:{changes:1}}]));client.close();process.exit(0);
}
const at=args.indexOf('--command');if(at<0||typeof args[at+1]!=='string'){console.error('Usage: sql.mjs --command "<sql>" [--json]');process.exit(2);}
const out=[];
for(const statement of split(args[at+1])){
 const set=await client.execute(statement);
 out.push({results:set.rows.map(row=>Object.fromEntries(set.columns.map((c,i)=>[c,plain(row[i])]))),success:true,meta:{changes:set.rowsAffected,last_row_id:set.lastInsertRowid===undefined?0:Number(set.lastInsertRowid),rows_read:set.rows.length,rows_written:set.rowsAffected}});
}
console.log(JSON.stringify(out,null,2));client.close();
