// REGISTERING A COMMERCIAL WITHOUT A RELEASE. A new build for every new commercial was too slow, so
// then "Yes, file it" to a list kept in the database with a one-tap approval on his page. A producing session drafts a new commercial on his words, as an act
// carried by the link of a commercial its token already holds; the Site keeps the draft, and nothing about it is open until his own signed-in tap approves it.
// An approved draft is read beside PROJECT_POLICY in rollout.ts, with the same fields a registration there carries. Read by this one rule in the session's
// tool, the Site and the page, so the three never disagree. Import-free, so suites load it as it is.
export const REGISTRATION_LIMITS={title:120,owner:80,shots:40,shot_id:40,shot_title:120,lines:6,line:400,open_per_carrier:3} as const;
export type RegistrationShot={id:string;title:string};
// What a session drafts: the commercial's title, who owns it, whether it has speech, its first shot list. His words and their time are the act's own.
export type RegistrationDraft={title:string;owner:string;speech_required:boolean;shots:RegistrationShot[]};
// taken_back and delivered: an approved commercial he took back while nothing was offered on it, or marked Delivered, with his own tap.
export type RegistrationState='draft'|'changes_requested'|'approved'|'withdrawn'|'taken_back'|'delivered';
export const CLOSE_AS=['taken_back','delivered'] as const;
export type CloseAs=typeof CLOSE_AS[number];
// A registration whose commercial is on the line by his approval, and so may still be taken back or marked Delivered: the relay reads its file again now and then.
export const stillOpen=(state:unknown):boolean=>state==='approved';
// One draft as the page and the session read it. project_id is the id the Site gave the new commercial; via is the commercial it was drafted through.
export type RegistrationView={project_id:string;version:number;state:RegistrationState;draft:RegistrationDraft;his_words:string;said_at:string;via:string;drafted_by:string;drafted_at:string;decided_by:string|null;decided_at:string|null;lines:string[];closed_at:string|null};
const isObj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const SHOT_ID=/^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/;
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// One plain line: no line break, no markup or link, nothing a screen would draw as something other than text.
function lineFault(v:unknown,name:string,max:number):string|null{
 if(typeof v!=='string')return name+': one plain line';
 const t=v.trim();if(!t||t.length>max)return name+': 1 to '+max+' characters';
 if(t!==v)return name+': no space at either end';
 if(/[\r\n\u2028\u2029]/.test(t))return name+': one line';
 if(/<[a-z!/]|\[[^\]]*\]\([^)]*\)|https?:\/\//i.test(t))return name+': plain words, with no markup or links';
 if(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(t))return name+': characters that draw nothing are not taken';
 return null;
}
// A draft read field by field. Refused whole with the reasons, never half read.
export function validateDraft(raw:unknown):{draft:RegistrationDraft|null;errors:string[]}{
 const errors:string[]=[];
 if(!isObj(raw))return {draft:null,errors:['registration: one object with title, owner, speech_required and shots']};
 const keys=['title','owner','speech_required','shots'],extra=Object.keys(raw).filter(k=>!keys.includes(k)),missing=keys.filter(k=>!Object.prototype.hasOwnProperty.call(raw,k));
 if(extra.length)errors.push('registration: '+extra.join(', ')+(extra.length===1?' is':' are')+' not part of a registration');
 if(missing.length)errors.push('registration: missing '+missing.join(', '));
 for(const [k,max] of [['title',REGISTRATION_LIMITS.title],['owner',REGISTRATION_LIMITS.owner]] as const){const why=lineFault(raw[k],k,max);if(why)errors.push(why);}
 if(raw.owner==='Owner assignment pending')errors.push('owner: name the person who owns it');
 if(typeof raw.speech_required!=='boolean')errors.push('speech_required: true or false');
 const shots=raw.shots;
 if(!Array.isArray(shots)||!shots.length||shots.length>REGISTRATION_LIMITS.shots)errors.push('shots: 1 to '+REGISTRATION_LIMITS.shots+' shots, each {"id","title"}');
 else{
  const seen=new Set<string>();
  shots.forEach((shot,i)=>{
   if(!isObj(shot)||Object.keys(shot).length!==2||typeof shot.id!=='string'||!('title' in shot)){errors.push('shots.'+i+': {"id","title"} and nothing else');return;}
   if(!SHOT_ID.test(shot.id))errors.push('shots.'+i+'.id: letters, digits and hyphens, up to '+REGISTRATION_LIMITS.shot_id+', starting with a letter or digit');
   else if(seen.has(shot.id.toLowerCase()))errors.push('shots.'+i+'.id: '+shot.id+' is named twice');
   seen.add(String(shot.id).toLowerCase());
   const why=lineFault(shot.title,'shots.'+i+'.title',REGISTRATION_LIMITS.shot_title);if(why)errors.push(why);
  });
 }
 if(errors.length)return {draft:null,errors};
 const r=raw as Record<string,unknown>;
 return {draft:{title:r.title as string,owner:r.owner as string,speech_required:r.speech_required as boolean,shots:(shots as RegistrationShot[]).map(s=>({id:s.id,title:s.title}))},errors:[]};
}
// His lines when he asks for changes: one to six, each one plain line.
export function linesFault(lines:unknown):string|null{
 if(!Array.isArray(lines)||!lines.length||lines.length>REGISTRATION_LIMITS.lines)return 'Say what to change, in 1 to '+REGISTRATION_LIMITS.lines+' lines';
 for(const [i,line] of lines.entries()){const why=lineFault(line,'Line '+(i+1),REGISTRATION_LIMITS.line);if(why)return why;}
 return null;
}
// What a session asks for, in one place: a first draft, or a revised one naming the draft it replaces after he asked for changes.
export type DraftBody={registration:RegistrationDraft;revises:string|null};
export function draftBodyFaults(body:unknown):string[]{
 if(!isObj(body))return ['body: {"registration": {...}} with "revises" when it replaces a draft he sent back'];
 const extra=Object.keys(body).filter(k=>k!=='registration'&&k!=='revises');if(extra.length)return ['body: '+extra.join(', ')+' is not part of a draft'];
 if(body.revises!==undefined&&body.revises!==null&&!(typeof body.revises==='string'&&UUID.test(body.revises)))return ['revises: the id of the draft he sent back'];
 return validateDraft(body.registration).errors;
}
