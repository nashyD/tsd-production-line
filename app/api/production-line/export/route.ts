import {database,media,mediaStore} from '../../../../lib/db';
import {EXPORT_FORMAT,EXPORT_LIMITS,TABLE_NAME,skipTable,redactRow,REDACTED} from '../../../../lib/production-line/export-plan';
import {isPerson,OWNER_ONLY} from '../../../../lib/production-line/people';

// THE EXPORT. Everything the Site keeps, read out for the owner's export page: the list of tables with their row counts, one page of
// one table's rows at a time, one page of the stored objects' keys at a time, and one stored object's bytes. Read only: no row is written, no object is
// changed, nothing is cached. Signed-in only, like every read of the production line.
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
class Refused extends Error{status:number;constructor(status:number,message:string){super(message);this.status=status;}}
const identity=(req:Request)=>{if(!req.headers.get('x-tsdpl-user-id'))throw new Refused(401,'Sign in to export the production line');if(isPerson(req))throw new Refused(403,OWNER_ONLY);};
type Row=Record<string,unknown>;
// The tables the database holds now, by its own catalogue, so a table added later is exported without a change here.
async function tables():Promise<string[]>{
 const out=await database().prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all<{name:string}>();
 return (out.results||[]).map(r=>r.name).filter(name=>TABLE_NAME.test(name)&&!skipTable(name));
}
const quoted=(name:string)=>'"'+name+'"';
async function index(){
 const db=database(),names=await tables(),list=[];
 for(const name of names){
  const count=await db.prepare('SELECT COUNT(*) AS n FROM '+quoted(name)).first<{n:number}>();
  const columns=await db.prepare('SELECT name FROM pragma_table_info(?)').bind(name).all<{name:string}>();
  list.push({name,rows:count?.n??0,columns:(columns.results||[]).map(c=>c.name),redacted:[...(REDACTED[name]||[])]});
 }
 return {format:EXPORT_FORMAT,server_time:new Date().toISOString(),tables:list,limits:{rows:EXPORT_LIMITS.rows,objects:EXPORT_LIMITS.objects}};
}
// One page of a table, in rowid order. A cursor is "r<rowid>" after the last row sent. A table that has no rowid is paged by offset ("o<offset>") instead.
async function page(name:string,cursor:string){
 if(!(await tables()).includes(name))throw new Refused(404,'There is no such table to export');
 const db=database(),limit=EXPORT_LIMITS.rows;
 if(cursor===''||cursor.startsWith('r')){
  const after=cursor===''?-1:Number(cursor.slice(1));if(!Number.isSafeInteger(after))throw new Refused(400,'Use the cursor the last page gave');
  try{
   const out=await db.prepare('SELECT rowid AS "__export_rowid", * FROM '+quoted(name)+' WHERE rowid>? ORDER BY rowid LIMIT ?').bind(after,limit).all<Row>();
   const rows=out.results||[],last=rows.at(-1);
   return {name,rows:rows.map(({__export_rowid,...row})=>{void __export_rowid;return redactRow(name,row);}),next:rows.length===limit&&last?'r'+String(last.__export_rowid):null};
  }catch{if(cursor!=='')throw new Refused(409,'This table can no longer be paged by row. Start it again');}
 }
 const offset=cursor===''?0:Number(cursor.slice(1));if(!Number.isSafeInteger(offset)||offset<0)throw new Refused(400,'Use the cursor the last page gave');
 const out=await db.prepare('SELECT * FROM '+quoted(name)+' LIMIT ? OFFSET ?').bind(limit,offset).all<Row>(),rows=out.results||[];
 return {name,rows:rows.map(row=>redactRow(name,row)),next:rows.length===limit?'o'+String(offset+limit):null};
}
// One page of the stored objects' keys and sizes, in the store's own order.
async function objects(cursor:string){
 const listed=await media().list({limit:EXPORT_LIMITS.objects,...(cursor?{cursor}:{})});
 return {objects:listed.objects.map(o=>({key:o.key,size:o.size,uploaded:o.uploaded.toISOString()})),next:listed.truncated?listed.cursor:null};
}
// One stored object's bytes, whole, as they are stored.
async function object(key:string){
 // On Vercel a stored object is fetched straight from the private Blob store at a signed address, since a function answers at most 4.5 MB.
 const signed=await mediaStore().readUrl(key);if(signed)return new Response(null,{status:302,headers:{Location:signed,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
 const found=await media().get(key);if(!found)throw new Refused(404,'There is no stored object with this key');
 return new Response(found.body,{headers:{'Content-Type':'application/octet-stream','Content-Length':String(found.size),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'attachment'}});
}
export async function GET(req:Request){
 try{
  identity(req);
  const url=new URL(req.url),part=url.searchParams.get('part')||'',keys=[...url.searchParams.keys()];
  const only=(allowed:string[])=>{if(keys.some(k=>!allowed.includes(k))||new Set(keys).size!==keys.length)throw new Refused(400,'Unknown export request');};
  if(part==='index'){only(['part']);return json(await index());}
  if(part==='table'){only(['part','name','cursor']);const name=url.searchParams.get('name')||'';if(!TABLE_NAME.test(name))throw new Refused(400,'Name the table to export');return json(await page(name,url.searchParams.get('cursor')||''));}
  if(part==='objects'){only(['part','cursor']);return json(await objects(url.searchParams.get('cursor')||''));}
  if(part==='object'){only(['part','key']);const key=url.searchParams.get('key')||'';if(!key||key.length>EXPORT_LIMITS.key)throw new Refused(400,'Name the stored object by its key');return await object(key);}
  throw new Refused(400,'Unknown export request');
 }catch(error){
  const status=error instanceof Refused?error.status:503,message=error instanceof Refused?error.message:'Private storage is temporarily unavailable. Try again.';
  if(!(error instanceof Refused))console.error('Production line export',error instanceof Error?error.message:'failed');
  return json({error:message},status);
 }
}
