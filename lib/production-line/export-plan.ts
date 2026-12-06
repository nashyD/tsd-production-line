// THE EXPORT. Everything the Site keeps, read out whole into a folder the owner chooses:
// every row of every table as JSON lines, every stored file by its key, and a manifest that counts and hashes each one, so the new home can be checked
// against it before anything moves. Read only: nothing here writes to the Site.
// PURE: shared by the Site's export route, the export page and the tests.
export const EXPORT_FORMAT='tsdpl-export.v1',MANIFEST_FORMAT='tsdpl-export-manifest.v1';
export const EXPORT_LIMITS={rows:500,objects:500,name:120,key:1024} as const;
// SQLite's own tables and the platform's are never read.
export const skipTable=(name:string)=>/^(sqlite_|_cf_)/.test(name);
export const TABLE_NAME=/^[A-Za-z_][A-Za-z0-9_]{0,119}$/;
// Two values are written as a marker in place of what they hold. Both belong to this Site's address and cannot work anywhere else: the private key that
// signs this Site's push messages, and each device's push subscription made for it. The new home makes its own key, and the owner turns notifications
// on again there with one tap. The rows themselves, and every other column, are kept.
export const REDACTED:Readonly<Record<string,readonly string[]>>={production_line_push_settings:['private_key'],production_line_push_subscriptions:['subscription']};
export const REDACTED_MARK='[redacted: tied to this Site; the new home makes its own]';
export function redactRow(table:string,row:Record<string,unknown>):Record<string,unknown>{
 const hidden=REDACTED[table];if(!hidden)return row;
 const out={...row};for(const column of hidden)if(Object.prototype.hasOwnProperty.call(out,column)&&out[column]!==null)out[column]=REDACTED_MARK;return out;
}
// A stored object's key as a path under files/: each segment kept to plain characters, never "." or "..", never empty. A key that cannot be written
// safely is null, and the export says so in the manifest.
export function filePath(key:unknown):string|null{
 if(typeof key!=='string'||!key||key.length>EXPORT_LIMITS.key)return null;
 const parts=key.split('/');
 if(parts.some(p=>!p||p==='.'||p==='..'||!/^[A-Za-z0-9._@=+-]{1,200}$/.test(p)))return null;
 return 'files/'+parts.join('/');
}
// What the rows say each stored object should be: a row with r2_key names the object, with expected_sha256 and expected_size where it carries them.
export type Expectation={key:string;sha256:string|null;size:number|null;by:string};
export function expectationsOf(table:string,rows:readonly Record<string,unknown>[]):Expectation[]{
 return rows.flatMap(row=>typeof row.r2_key==='string'&&row.r2_key?[{key:row.r2_key,sha256:typeof row.expected_sha256==='string'&&/^[a-f0-9]{64}$/.test(row.expected_sha256)?row.expected_sha256:null,size:typeof row.expected_size==='number'?row.expected_size:null,by:table+':'+String(row.id??row.project_id??'?')}]:[]);
}
// One stored object as the export found it, beside what the rows expected. match is null when no row names the object or none gave a hash.
export type FileEntry={key:string;path:string|null;size:number;sha256:string|null;expected_sha256:string|null;expected_size:number|null;match:boolean|null;by:string[];problem:string|null};
export function judgeFile(key:string,size:number,sha256:string|null,expected:readonly Expectation[]):FileEntry{
 const mine=expected.filter(e=>e.key===key),hashes=[...new Set(mine.map(e=>e.sha256).filter((h):h is string=>!!h))],sizes=[...new Set(mine.map(e=>e.size).filter((s):s is number=>s!==null))];
 const want=hashes.length===1?hashes[0]:null,wantSize=sizes.length===1?sizes[0]:null,path=filePath(key);
 const problem=!path?'This key cannot be written as a file path':sha256===null?'The bytes could not be read':hashes.length>1?'Rows expect different hashes for this object':want&&want!==sha256?'The bytes differ from the SHA-256 the rows expect':wantSize!==null&&wantSize!==size?'The size differs from the size the rows expect':null;
 return {key,path,size,sha256,expected_sha256:want,expected_size:wantSize,match:want?want===sha256&&(wantSize===null||wantSize===size):null,by:mine.map(e=>e.by),problem};
}
// Rows that name an object the bucket does not hold.
export function missingObjects(expected:readonly Expectation[],keys:ReadonlySet<string>):Expectation[]{return expected.filter(e=>!keys.has(e.key));}
export type TableEntry={name:string;rows:number;file:string;sha256:string;redacted:string[]};
export type Manifest={format:typeof MANIFEST_FORMAT;site:string;started_at:string;finished_at:string;tables:TableEntry[];files:FileEntry[];missing:Expectation[];
 totals:{tables:number;rows:number;files:number;bytes:number;matched:number;unreferenced:number;problems:number};complete:boolean};
export function manifestOf(site:string,startedAt:string,finishedAt:string,tables:TableEntry[],files:FileEntry[],missing:Expectation[]):Manifest{
 const problems=files.filter(f=>f.problem).length+missing.length;
 return {format:MANIFEST_FORMAT,site,started_at:startedAt,finished_at:finishedAt,tables,files,missing,
  totals:{tables:tables.length,rows:tables.reduce((n,t)=>n+t.rows,0),files:files.length,bytes:files.reduce((n,f)=>n+f.size,0),matched:files.filter(f=>f.match===true).length,unreferenced:files.filter(f=>f.by.length===0).length,problems},complete:problems===0};
}
// One table's rows as JSON lines, in rowid order, one row per line.
export const jsonLines=(rows:readonly Record<string,unknown>[])=>rows.map(row=>JSON.stringify(row)).join('\n')+(rows.length?'\n':'');
