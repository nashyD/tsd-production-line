import {createClient,type Client,type InStatement,type InValue,type ResultSet} from '@libsql/client';
// THE DATABASE ON VERCEL. The production line was written against Cloudflare D1: prepare, bind, then first, all or run, and batch
// for a save that must land whole. This adapter gives the same calls over libSQL (Turso on Vercel, a file on a developer's Mac), so every SQL statement,
// every migration and every compare-and-swap save stays exactly as it was written. A batch runs as one write transaction: all of it lands, or none of it.
export type SqlValue=string|number|bigint|boolean|null|ArrayBuffer|Uint8Array;
export type SqlMeta={changes:number;last_row_id:number;rows_read:number;rows_written:number;duration:number};
export type SqlResult<T=Record<string,unknown>>={results:T[];success:true;meta:SqlMeta};
// One row as a plain object keyed by column, the shape D1 hands back. A bigint that fits a JavaScript number is given as a number, as D1 gives it.
function rows<T>(set:ResultSet):T[]{
 return set.rows.map(row=>Object.fromEntries(set.columns.map((column,i)=>{const v=row[i];return [column,typeof v==='bigint'&&v<=BigInt(Number.MAX_SAFE_INTEGER)&&v>=BigInt(Number.MIN_SAFE_INTEGER)?Number(v):v];})) as T);
}
const meta=(set:ResultSet):SqlMeta=>({changes:set.rowsAffected,last_row_id:set.lastInsertRowid===undefined?0:Number(set.lastInsertRowid),rows_read:set.rows.length,rows_written:set.rowsAffected,duration:0});
const value=(v:unknown):InValue=>v===undefined?null:typeof v==='boolean'?(v?1:0):v instanceof ArrayBuffer?new Uint8Array(v):v as InValue;
export class SqlStatement{
 constructor(private readonly client:Client,readonly sql:string,readonly args:InValue[]=[]){}
 bind(...values:unknown[]):SqlStatement{return new SqlStatement(this.client,this.sql,values.map(value));}
 statement():InStatement{return {sql:this.sql,args:this.args};}
 async first<T=Record<string,unknown>>(column?:string):Promise<T|null>{const set=await this.client.execute(this.statement()),row=rows<Record<string,unknown>>(set)[0];return row===undefined?null:(column===undefined?row:row[column]) as T;}
 async all<T=Record<string,unknown>>():Promise<SqlResult<T>>{const set=await this.client.execute(this.statement());return {results:rows<T>(set),success:true,meta:meta(set)};}
 async run<T=Record<string,unknown>>():Promise<SqlResult<T>>{return this.all<T>();}
}
export class SqlDatabase{
 constructor(readonly client:Client){}
 prepare(sql:string):SqlStatement{return new SqlStatement(this.client,sql);}
 // All statements in one write transaction, in order. One that fails rolls back every one before it.
 async batch<T=Record<string,unknown>>(statements:SqlStatement[]):Promise<SqlResult<T>[]>{
  if(!statements.length)return [];
  const sets=await this.client.batch(statements.map(s=>s.statement()),'write');
  return sets.map(set=>({results:rows<T>(set),success:true as const,meta:meta(set)}));
 }
 async exec(sql:string):Promise<void>{await this.client.executeMultiple(sql);}
}
// Turso when TURSO_DATABASE_URL is set (the Marketplace integration sets it with its key, TURSO_DATABASE_TURSO_AUTH_TOKEN on tsdpl, else TURSO_AUTH_TOKEN). Otherwise a file in .data/ beside the app, for a
// developer's Mac and for the tests. TSDPL_DATABASE_URL overrides both, so a test can point at a throwaway file.
let shared:SqlDatabase|null=null;
export function sqlDatabase():SqlDatabase{
 if(shared)return shared;
 const url=process.env.TSDPL_DATABASE_URL||process.env.TURSO_DATABASE_URL||'file:.data/tsdpl.db';
 const authToken=process.env.TURSO_DATABASE_TURSO_AUTH_TOKEN||process.env.TURSO_AUTH_TOKEN;
 shared=new SqlDatabase(createClient({url,...(authToken&&!process.env.TSDPL_DATABASE_URL?{authToken}:{}),intMode:'bigint'}));
 return shared;
}
export function resetSqlDatabase(){shared?.client.close();shared=null;}
