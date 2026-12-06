#!/usr/bin/env node
// Apply the drizzle migrations to the libSQL database the app uses: Turso when TURSO_DATABASE_URL is set, else the local file (TSDPL_DATABASE_URL, or
// file:.data/tsdpl.db). Each file is applied once, in name order, in one transaction, and recorded in d1_migrations, the same table and columns wrangler
// kept on the Site, so a database loaded from the Site's export already lists the migrations it has.
//   node scripts/vercel/migrate.mjs [--dry-run]
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createClient} from '@libsql/client';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),dir=path.join(repo,'drizzle'),dry=process.argv.includes('--dry-run');
const url=process.env.TSDPL_DATABASE_URL||process.env.TURSO_DATABASE_URL||'file:'+path.join(repo,'.data/tsdpl.db');
if(url.startsWith('file:'))fs.mkdirSync(path.dirname(url.slice(5)),{recursive:true});
const authToken=process.env.TURSO_DATABASE_TURSO_AUTH_TOKEN||process.env.TURSO_AUTH_TOKEN;
const client=createClient({url,...(authToken&&!process.env.TSDPL_DATABASE_URL?{authToken}:{})});
if(!dry)await client.execute('CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)');
const exists=(await client.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='d1_migrations'")).rows.length>0;
const done=new Set(exists?(await client.execute('SELECT name FROM d1_migrations')).rows.map(r=>String(r.name)):[]);
const files=fs.readdirSync(dir).filter(name=>/^\d{4}_.+\.sql$/.test(name)).sort();
let applied=0;
for(const name of files){
 if(done.has(name))continue;
 const statements=fs.readFileSync(path.join(dir,name),'utf8').split(/-->\s*statement-breakpoint/).map(s=>s.trim()).filter(Boolean);
 if(dry){console.log('would apply '+name+' ('+statements.length+' statements)');continue;}
 await client.batch([...statements,{sql:'INSERT INTO d1_migrations (name) VALUES (?)',args:[name]}],'write');
 console.log('applied '+name);applied++;
}
console.log((dry?'dry run · ':'')+applied+' applied · '+done.size+' already there · '+url.replace(/\/\/[^@]*@/,'//'));
client.close();
