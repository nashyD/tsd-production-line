import {sqlDatabase} from '../../lib/storage/sql';
import {RuleError} from '../../lib/production-line/model';
import {readPeople,roleOf,type Person,type Role} from '../../lib/production-line/people';

// WHO LEADS EACH COMMERCIAL. The owner makes a listed person the lead of a commercial, or takes it back, with one tap on its page. Each
// change is a row of its own, never rewritten, so the history says who led what and since when, and who set it; the newest row for a commercial is its
// lead, and an empty person means the owner leads it. It belongs to no commercial's record: setting a lead moves no revision and changes no step, decision or file.
let ready:Promise<void>|null=null;
async function table(){ready??=sqlDatabase().exec('CREATE TABLE IF NOT EXISTS production_line_leads (id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL, person_id TEXT NOT NULL, set_at TEXT NOT NULL, set_by TEXT NOT NULL)').then(()=>undefined);await ready;}
export const people=():Map<string,Person>=>readPeople(process.env.TSDPL_REVIEWERS);
const listed=(id:string)=>[...people().values()].some(p=>p.id===id);
// The lead of one commercial: a listed person's id, or null when the owner leads it. A person no longer listed leads nothing.
export async function leadOf(projectId:string):Promise<string|null>{
 await table();
 const row=await sqlDatabase().prepare('SELECT person_id FROM production_line_leads WHERE project_id=? ORDER BY set_at DESC, id DESC LIMIT 1').bind(projectId).first<{person_id:string}>();
 return row?.person_id&&listed(row.person_id)?row.person_id:null;
}
// Every commercial's lead at once, for the home page.
export async function leads():Promise<Record<string,string>>{
 await table();
 const rows=(await sqlDatabase().prepare('SELECT project_id,person_id,set_at,id FROM production_line_leads ORDER BY set_at ASC, id ASC').all<{project_id:string;person_id:string}>()).results||[];
 const out:Record<string,string>={};for(const row of rows){if(row.person_id&&listed(row.person_id))out[row.project_id]=row.person_id;else delete out[row.project_id];}
 return out;
}
export async function roleOn(req:Request,projectId:string):Promise<Role>{
 const caller=req.headers.get('x-tsdpl-caller');
 return roleOf(req,caller==='person'?await leadOf(projectId):null);
}
// What the page shows beside a commercial: its lead by name, and the people the owner may choose from (his own pick is "The owner").
export async function leadView(projectId:string):Promise<{lead:{person_id:string;name:string}|null;people:{id:string;name:string}[]}>{
 const lead=await leadOf(projectId),list=[...people().values()];
 return {lead:lead?{person_id:lead,name:list.find(p=>p.id===lead)?.name||lead}:null,people:list.map(p=>({id:p.id,name:p.name}))};
}
// The owner's tap. person_id null gives the commercial back to him. The request id is the row's id, so the same tap sent again saves once.
export async function setLead(projectId:string,personId:string|null,by:string,at:string,eventId:string):Promise<{lead:string|null;saved:boolean}>{
 if(personId!==null&&!listed(personId))throw new RuleError(400,'That person is not on the list the owner keeps. Add them first.');
 await table();
 const same=await sqlDatabase().prepare('SELECT project_id,person_id FROM production_line_leads WHERE id=?').bind(eventId).first<{project_id:string;person_id:string}>();
 if(same){if(same.project_id!==projectId||same.person_id!==(personId||''))throw new RuleError(409,'That request ID was already used for a different action');return {lead:personId,saved:false};}
 if((await leadOf(projectId))===personId)throw new RuleError(409,personId?'That person already leads this commercial. Nothing was changed.':'You already lead this commercial. Nothing was changed.');
 await sqlDatabase().prepare('INSERT INTO production_line_leads (id,project_id,person_id,set_at,set_by) VALUES (?,?,?,?,?)').bind(eventId,projectId,personId||'',at,by).run();
 return {lead:personId,saved:true};
}
