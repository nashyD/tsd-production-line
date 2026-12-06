import {database} from '../../lib/db';
import {policyFor} from '../../lib/production-line/rollout';
import {makeProject} from '../store';
// A commercial registered in rollout.ts with its title, and never made on the workbench, gets its project record the first time the line reads it: the
// same record and "project created" event the workbench writes, attributed to the release that registered it. It never overwrites a record that exists,
// and a failure here changes nothing (the read that follows reports the missing record as before).
const done=new Set<string>();
export async function ensureRegisteredProject(projectId:string):Promise<void>{
 const policy=policyFor(projectId);if(!policy?.title||done.has(projectId))return;
 try{
  const db=database();
  if(!await db.prepare('SELECT id FROM projects WHERE id=?').bind(projectId).first()){
   const p={...makeProject(projectId,policy.title,'film_commercial','Owner assignment pending'),source_note:'Registered by a PL release'};
   await db.batch([
    db.prepare('INSERT OR IGNORE INTO projects (id,data,revision,last_event_id,updated_at) VALUES (?,?,?,?,?)').bind(p.id,JSON.stringify(p),1,'create:'+p.id,p.updated_at),
    db.prepare('INSERT OR IGNORE INTO events (id,project_id,kind,actor,data,created_at) VALUES (?,?,?,?,?,?)').bind('create:'+p.id,p.id,'project_created','release:registration',JSON.stringify({title:p.title,kind:p.kind}),p.updated_at)
   ]);
  }
  done.add(projectId);
 }catch{/* Left for the next read to try again. */}
}
