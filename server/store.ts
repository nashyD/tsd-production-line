import {database} from '../lib/db';
// The project records the production line reads: one row per commercial in `projects`, holding its title and owner. A commercial listed in
// lib/production-line/rollout.ts with a title gets its record on first read (server/production-line/registered-project.ts).
export type Project={id:string;title:string;kind:string;owner:string;revision:number;status:string;summary:string;next_action:string;source_timestamp:string;updated_at:string;source_note?:string};
export class AppError extends Error {constructor(public status:number,message:string){super(message)}}
export function makeProject(id:string,title:string,kind:string,owner:string):Project{
 const now=new Date().toISOString();
 return {id,title,kind,owner,revision:1,status:'queued',summary:'Brief needed',next_action:'Set the owner and shot list.',source_timestamp:now,updated_at:now};
}
export async function project(id:string):Promise<Project>{
 const r=await database().prepare('SELECT data,revision FROM projects WHERE id=?').bind(id).first<{data:string,revision:number}>();
 if(!r)throw new AppError(404,'Project not found');
 return {...JSON.parse(r.data),revision:r.revision};
}
export function text(v:unknown,name:string,max=10000){if(typeof v!=='string'||!v.trim()||v.length>max)throw new AppError(400,`${name} is required (maximum ${max} characters)`);return v.trim();}
