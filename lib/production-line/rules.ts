// The standing rules the owner turns on for one commercial: his lessons sent to the session, the likeness gate, stills offered two or three at once, paid work
// that needs the spend guard, and the 480p draft cut watched whole before any 1080p final (which can no longer be turned on since 2026-10-27, when the 480p draft
// step left the line; one on record can be turned off). The shot card before the first still left the line on 2026-11-04 (NO_SHOT_CARD below). Each is off until his own save turns it on for that commercial, and each binds a
// session's file only when its job was submitted after that save. Everything here reads the record it is given: nothing in this file writes a rule or a decision,
// and the rule that works out a step's state never reads any of it.
export type RuleStamp={set_at:string;set_by:string};
export type CardsRule=RuleStamp&{exempt:string[]};
export type LikenessRule=RuleStamp&{min_hundredths:number;tries:number};
export type StillsRule=RuleStamp&{max:2|3};
// A member that is present is on. set_at is the moment the rule began to bind.
// draft_cut is the one rule that adds a step: while it is on, the commercial has a Draft cut · 480p step, and no 1080p final is bought or placed before he
// approves it. Like the others it binds only work submitted after it was turned on, so finals already bought or in flight are never stranded.
// upscale_finals (release B2, the owner 2026-10-22: two taps, the waiver once and then one accept): his standing waiver of the native-take rule for the shots it
// names. A clip's 1080p final made by an upscale job is taken only at a shot it covers, and at a face shot only with the face kept as a plain scale of his
// approved frames. Every other final is a native 1080p take, as the line has asked since 2026-10-16.
export type UpscaleRule=RuleStamp&{shots:string[];face_shots:string[]};
export type Rules={cards?:CardsRule;lessons?:RuleStamp;likeness?:LikenessRule;stills?:StillsRule;guard?:RuleStamp;draft_cut?:RuleStamp;upscale_finals?:UpscaleRule};
export const RULE_NAMES=['cards','lessons','likeness','stills','guard','draft_cut','upscale_finals'] as const;
export type RuleName=typeof RULE_NAMES[number];
export const RULE_LIMITS={exempt:40,min_hundredths:{min:500,max:1000},tries:{min:1,max:5},set_by:200} as const;
// What the form shows already ticked for a new commercial. Nothing is stored until he saves it.
export const STANDING_RULES={cards:false,lessons:true,likeness:{min_hundredths:800,tries:2},stills:{max:2},guard:false,draft_cut:false,upscale_finals:false} as const;
// The 480p draft step left the line on 2026-10-27 (the provider dropped its draft mode),
// so there is no draft cut to turn on. A save that asks for it is refused with this sentence; a draft cut rule already on record can still be turned off.
export const NO_DRAFT_CUT='The 480p draft cut left the line on 2026-10-27 with the 480p draft step: every clip is a 1080p take, so there is no draft cut to turn on. One already on record can be turned off';
// The shot card step left the line on 2026-11-04. Reading a card for every shot before its still took too long. So the card rule is never
// turned on, a cards key already on record is read for its form and binds nothing, and no still waits on a card. A card a session wrote is its own working note.
export const NO_SHOT_CARD='The shot card step left the line on 2026-11-04: stills are made directly and reviewed as stills, so no shot card is sent or needed';
// What his save of the form asks for. A row left out is left as it is. include names shots that already hold a file and are to need a card all the same.
export type RuleChanges={cards?:{on:boolean;include?:string[]};lessons?:{on:boolean};likeness?:{on:boolean;min_hundredths?:number;tries?:number};stills?:{max:1|2|3};guard?:{on:boolean};draft_cut?:{on:boolean};upscale_finals?:{on:boolean;shots?:string[];face_shots?:string[]}};

type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const obj=(v:unknown):Obj=>isObj(v)?v:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown):string=>typeof v==='string'?v:'';
const own=(o:unknown,key:string):unknown=>isObj(o)&&Object.prototype.hasOwnProperty.call(o,key)?o[key]:undefined;
const exact=(o:Obj,keys:readonly string[])=>Object.keys(o).length===keys.length&&keys.every(key=>Object.prototype.hasOwnProperty.call(o,key));
const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const isStamp=(v:unknown):v is string=>typeof v==='string'&&ISO.test(v)&&Number.isFinite(Date.parse(v));
const int=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
const stamped=(o:Obj)=>isStamp(o.set_at)&&typeof o.set_by==='string'&&o.set_by.length>0&&o.set_by.length<=RULE_LIMITS.set_by;

// Take 3s key of a line, read strictly. unread is true when the key is there and cannot be read as rules: a reader then takes the answer that refuses.
export function readRules(line:unknown):{rules:Rules|null;unread:boolean}{
 const raw=own(line,'rules');if(raw===undefined)return {rules:null,unread:false};
 if(!isObj(raw)||Object.keys(raw).some(key=>!(RULE_NAMES as readonly string[]).includes(key)))return {rules:null,unread:true};
 const out:Rules={},bad={rules:null,unread:true};
 // A cards key from before 2026-11-04 is read for its form, so a record that holds one is never unreadable, and is then left out: the card rule binds nothing.
 if(raw.cards!==undefined){const c=raw.cards;if(!isObj(c)||!exact(c,['exempt','set_at','set_by'])||!stamped(c)||!Array.isArray(c.exempt)||c.exempt.length>RULE_LIMITS.exempt||c.exempt.some(id=>typeof id!=='string'||!id||id.length>100)||new Set(c.exempt).size!==c.exempt.length)return bad;}
 if(raw.lessons!==undefined){const l=raw.lessons;if(!isObj(l)||!exact(l,['set_at','set_by'])||!stamped(l))return bad;out.lessons={set_at:l.set_at as string,set_by:l.set_by as string};}
 if(raw.likeness!==undefined){const k=raw.likeness;if(!isObj(k)||!exact(k,['min_hundredths','tries','set_at','set_by'])||!stamped(k)||!int(k.min_hundredths,RULE_LIMITS.min_hundredths.min,RULE_LIMITS.min_hundredths.max)||!int(k.tries,RULE_LIMITS.tries.min,RULE_LIMITS.tries.max))return bad;out.likeness={min_hundredths:k.min_hundredths,tries:k.tries,set_at:k.set_at as string,set_by:k.set_by as string};}
 if(raw.stills!==undefined){const s=raw.stills;if(!isObj(s)||!exact(s,['max','set_at','set_by'])||!stamped(s)||!(s.max===2||s.max===3))return bad;out.stills={max:s.max,set_at:s.set_at as string,set_by:s.set_by as string};}
 if(raw.guard!==undefined){const g=raw.guard;if(!isObj(g)||!exact(g,['set_at','set_by'])||!stamped(g))return bad;out.guard={set_at:g.set_at as string,set_by:g.set_by as string};}
 if(raw.draft_cut!==undefined){const d=raw.draft_cut;if(!isObj(d)||!exact(d,['set_at','set_by'])||!stamped(d))return bad;out.draft_cut={set_at:d.set_at as string,set_by:d.set_by as string};}
 if(raw.upscale_finals!==undefined){const u=raw.upscale_finals,ids=(v:unknown)=>Array.isArray(v)&&v.length<=RULE_LIMITS.exempt&&v.every(id=>typeof id==='string'&&!!id&&id.length<=100)&&new Set(v).size===v.length;
  if(!isObj(u)||!exact(u,['shots','face_shots','set_at','set_by'])||!stamped(u)||!ids(u.shots)||!ids(u.face_shots)||!(u.shots as string[]).length||(u.face_shots as string[]).some(id=>!(u.shots as string[]).includes(id)))return bad;
  out.upscale_finals={shots:[...u.shots as string[]],face_shots:[...u.face_shots as string[]],set_at:u.set_at as string,set_by:u.set_by as string};}
 return {rules:Object.keys(out).length?out:null,unread:false};
}
// Take 3s that are on for this commercial, or null when none is. A rules key that cannot be read also gives null, and rulesUnread says so: the gate then comes
// out in a form its reader refuses, and a session's file is refused at the Site.
export const rulesOf=(line:unknown):Rules|null=>readRules(line).rules;
export const rulesUnread=(line:unknown):boolean=>readRules(line).unread;
// How many stills he takes at once for one shot: two or three where he turned stills at once on, and one otherwise. It reads his rules as the record holds them
// and as the gate carries them, so the session's check, the Site's refusal of an approval and every screen take the same number.
export const stillsAtOnce=(rules:{stills?:{max?:unknown}}|null|undefined):1|2|3=>{const max=rules?.stills?.max;return max===2||max===3?max:1;};
// A rule binds a session's file when its job was submitted after the rule was turned on. A file with no job is bound from that moment, and work offered as made
// before the loop is never bound. The owner's own uploads and placements are never asked.
export function boundBy(setAt:string,job:{submitted_at:string;historic?:boolean}|null|undefined):boolean{
 if(!job)return true;if(job.historic===true)return false;
 const since=Date.parse(setAt),submitted=Date.parse(job.submitted_at);return !Number.isFinite(since)||!Number.isFinite(submitted)||submitted>since;
}
const shotIds=(line:unknown):string[]=>arr(own(line,'shots')).flatMap(shot=>{const id=own(shot,'id');return typeof id==='string'&&id?[id]:[];});
// The card rule covers a shot when it is on and the shot is not one he left as it was. Since 2026-11-04 it is on nowhere, so it covers no shot.
export function cardCovers(line:unknown,shotId:string):boolean{const cards=rulesOf(line)?.cards;return !!cards&&shotIds(line).includes(shotId)&&!cards.exempt.includes(shotId);}
// The shots left as they are when he turns the card rule on: every shot whose reference or clip holds any version at that moment, less the ones he ticked to include.
// That keeps a new prerequisite from appearing above a step that already holds a version.
export function exemptOnTurnOn(line:unknown,include:string[]):string[]{
 const holding=new Set(arr(own(line,'versions')).map(v=>str(own(v,'node_id')))),ticked=new Set(Array.isArray(include)?include:[]);
 return shotIds(line).filter(id=>(holding.has(id+':reference')||holding.has(id+':clip'))&&!ticked.has(id)).slice(0,RULE_LIMITS.exempt);
}
// Take 3s after one save of the form, worked out on what the line holds. changed names the rows that moved, and with none the save changes nothing.
// A row that moves takes the moment of the save as its set_at, so a file whose job was already submitted is taken as before. errors is why the save cannot be made.
export function rulesAfter(line:unknown,changes:RuleChanges,at:string,by:string):{rules:Rules|null;changed:RuleName[];errors:string[]}{
 const read=readRules(line),now:Rules={...(read.rules||{})},changed:RuleName[]=[],errors:string[]=[],c=obj(changes),stamp={set_at:at,set_by:by};
 if(read.unread)errors.push('The standing rules of this commercial could not be read');
 if(!isStamp(at)||!by)errors.push('A save of the rules needs its time and who made it');
 const on=(v:unknown,row:string):boolean|null=>{if(!isObj(v)||typeof v.on!=='boolean'){errors.push(row+': say whether it is on');return null;}return v.on;};
 // The card rule is never turned on (NO_SHOT_CARD). It reads as off everywhere, so a save that turns it off changes nothing.
 if(c.cards!==undefined){const want=on(c.cards,'cards');if(want===true)errors.push('cards: '+NO_SHOT_CARD);}
 if(c.lessons!==undefined){const want=on(c.lessons,'lessons');if(want===true&&!now.lessons){now.lessons={...stamp};changed.push('lessons');}else if(want===false&&now.lessons){delete now.lessons;changed.push('lessons');}}
 if(c.likeness!==undefined){
  const want=on(c.likeness,'likeness'),min=own(c.likeness,'min_hundredths'),tries=own(c.likeness,'tries');
  if(want===true){
   const min_hundredths=min===undefined?now.likeness?.min_hundredths??STANDING_RULES.likeness.min_hundredths:min,rounds=tries===undefined?now.likeness?.tries??STANDING_RULES.likeness.tries:tries;
   if(!int(min_hundredths,RULE_LIMITS.min_hundredths.min,RULE_LIMITS.min_hundredths.max))errors.push('likeness: the figure is from 5.0 to 10.0');
   else if(!int(rounds,RULE_LIMITS.tries.min,RULE_LIMITS.tries.max))errors.push('likeness: the stop is after 1 to 5 rounds');
   else if(!now.likeness||now.likeness.min_hundredths!==min_hundredths||now.likeness.tries!==rounds){now.likeness={min_hundredths,tries:rounds,...stamp};changed.push('likeness');}
  }else if(want===false&&now.likeness){delete now.likeness;changed.push('likeness');}
 }
 if(c.stills!==undefined){
  const max=own(c.stills,'max');
  if(!(max===1||max===2||max===3))errors.push('stills: one, two or three at once');
  else if(max===1){if(now.stills){delete now.stills;changed.push('stills');}}
  else if(now.stills?.max!==max){now.stills={max,...stamp};changed.push('stills');}
 }
 if(c.guard!==undefined){const want=on(c.guard,'guard');if(want===true&&!now.guard){now.guard={...stamp};changed.push('guard');}else if(want===false&&now.guard){delete now.guard;changed.push('guard');}}
 if(c.draft_cut!==undefined){const want=on(c.draft_cut,'draft_cut');if(want===true&&!now.draft_cut)errors.push('draft_cut: '+NO_DRAFT_CUT);else if(want===false&&now.draft_cut){delete now.draft_cut;changed.push('draft_cut');}}
 if(c.upscale_finals!==undefined){
  const want=on(c.upscale_finals,'upscale_finals'),shots=shotIds(line),given=own(c.upscale_finals,'shots'),faces=own(c.upscale_finals,'face_shots');
  const named=(v:unknown)=>v===undefined||(Array.isArray(v)&&v.length<=RULE_LIMITS.exempt&&v.every(id=>typeof id==='string'&&shots.includes(id))&&new Set(v).size===v.length);
  if(!named(given)||!named(faces))errors.push('upscale_finals: name shots of this commercial, each once');
  else if(want===true){
   // With no shots named it covers every shot; the face shots are those he names, and each must be one it covers.
   const covered=given===undefined?(now.upscale_finals?.shots??shots):given as string[],face=faces===undefined?(now.upscale_finals?.face_shots??[]):faces as string[];
   if(!covered.length)errors.push('upscale_finals: name at least one shot');
   else if(face.some(id=>!covered.includes(id)))errors.push('upscale_finals: a face shot must be one the waiver covers');
   else if(!now.upscale_finals||JSON.stringify(now.upscale_finals.shots)!==JSON.stringify(covered)||JSON.stringify(now.upscale_finals.face_shots)!==JSON.stringify(face)){now.upscale_finals={shots:[...covered],face_shots:[...face],...stamp};changed.push('upscale_finals');}
  }else if(want===false&&now.upscale_finals){delete now.upscale_finals;changed.push('upscale_finals');}
 }
 return errors.length?{rules:read.rules,changed:[],errors}:{rules:Object.keys(now).length?now:null,changed,errors};
}
// A panel score in whole hundredths as it is written on the screen: cut down to one decimal and never rounded up, so 7.99 reads 7.9. With fine it is written
// with both decimals. That is how his figure and the scores beside it are written when the figure is not a whole tenth, such as 8.05: at one decimal a take
// that failed at 8.04 would read as the figure it failed.
export const shownScore=(hundredths:number,fine=false):string=>Number.isFinite(hundredths)&&hundredths>=0?fine?(Math.floor(hundredths)/100).toFixed(2):(Math.floor(hundredths/10)/10).toFixed(1):'?';
// Whether a likeness figure needs both decimals to be told from the scores just under it.
export const fineFigure=(min_hundredths:number):boolean=>Number.isFinite(min_hundredths)&&min_hundredths%10!==0;
const listed=(names:string[])=>names.length<2?names.join(''):names.slice(0,-1).join(', ')+' and '+names.at(-1);
// One sentence for each row his save would change, worked out on a copy of the record, for him to read before he saves. For the card rule it also names the shots
// that will wait for a card and the shots left as they are, so the form can offer a tick for each.
export type RulePreview={rule:RuleName;sentence:string;covered?:string[];exempt?:string[]};
export function rulesPreview(line:unknown,changes:RuleChanges):RulePreview[]{
 const after=rulesAfter(line,changes,'2000-01-01T00:00:00.000Z','preview');if(after.errors.length)return [];
 const rules=after.rules||{},titles=new Map(arr(own(line,'shots')).map(shot=>[str(own(shot,'id')),str(own(shot,'title'))||str(own(shot,'id'))])),named=(ids:string[])=>listed(ids.map(id=>titles.get(id)||id));
 return after.changed.map((rule):RulePreview=>{
  if(rule==='cards'){
   if(!rules.cards)return {rule,sentence:'No shot card is needed before a still. Cards already sent stay on record.'};
   const exempt=rules.cards.exempt,covered=shotIds(line).filter(id=>!exempt.includes(id));
   const sentence=!covered.length&&!exempt.length?'Cards for every shot, once the shot list is saved.':!covered.length?'Every shot already holds a file, so none waits for a card. Tick a shot to include it.':!exempt.length?(covered.length===1?`Cards for ${named(covered)}. It holds no file yet.`:`Cards for all ${covered.length} shots. None holds a file yet.`):`Cards for ${named(covered)}, which hold${covered.length===1?'s':''} no file yet. ${named(exempt)} already hold${exempt.length===1?'s':''} a file and stay${exempt.length===1?'s':''} as ${exempt.length===1?'it is':'they are'}.`;
   return {rule,sentence,covered,exempt};
  }
  if(rule==='lessons')return {rule,sentence:rules.lessons?'Your lessons are sent to this commercial\'s session, which answers each one on every file.':'Your lessons are no longer sent to this commercial\'s session.'};
  if(rule==='likeness')return {rule,sentence:rules.likeness?`A still or a clip the session scores under ${shownScore(rules.likeness.min_hundredths,fineFigure(rules.likeness.min_hundredths))} for a real person is kept beside its step and never waits on you. After ${rules.likeness.tries} round${rules.likeness.tries===1?'':'s'} held back the session stops and asks you.`:'Likeness scores no longer hold a file back.'};
  if(rule==='stills')return {rule,sentence:rules.stills?`A session may put up ${rules.stills.max} stills at once for a shot, and one tap approves the one you want.`:'A session puts up one still at a time.'};
  if(rule==='upscale_finals'){const u=rules.upscale_finals;return {rule,sentence:u?`An upscaled 1080p final is taken for ${named(u.shots)}${u.face_shots.length?`, with the face kept as a plain scale of your approved frames on ${named(u.face_shots)}`:''}. One tap on the review page then accepts the ones that wait. Every other final is a native 1080p take.`:'Every 1080p final is a native take again. Upscaled finals already placed stay on record.'};}
  if(rule==='draft_cut')return {rule,sentence:rules.draft_cut?'Once every clip\'s 480p draft is approved, the session puts the whole commercial together in 480p for you to watch. No 1080p final is bought before you approve that draft cut. Finals already bought stay as they are.':'1080p finals no longer wait on a 480p draft cut. A draft cut already on record stays in the history.'};
  return {rule,sentence:rules.guard?'A paid check passes only while the spend guard is on in this commercial\'s session.':'Paid work no longer needs the spend guard.'};
 });
}

// A VERSION BESIDE A STEP. A take the likeness gate held back, and an option that is not the lead, each have a version, stored bytes and a job, and were never
// made the current version of their step. The record beside the version says which. Nothing here decides anything.
export type Beside='held_back'|'alternate';
const recordOf=(line:unknown,versionId:string):Obj=>obj(own(own(line,'candidates'),versionId));
export function besideOf(line:unknown,versionId:string):Beside|null{const beside=recordOf(line,versionId).beside;return beside==='held_back'||beside==='alternate'?beside:null;}
const setOf=(record:Obj):string=>{const set=obj(record.option).set;return typeof set==='string'&&set?set:'';};
// The rounds held back at a step since the owner's last word at its shot: his newest decision on a version at that step, his newest card decision for the shot,
// or the moment the likeness rule was last set. A set of options is one round. Nought when the rule is off.
export function heldBackRounds(line:unknown,stepId:string):number{
 const likeness=rulesOf(line)?.likeness;if(!likeness)return 0;
 const at=arr(own(line,'versions')).map(obj).filter(v=>v.node_id===stepId&&str(v.id)),ids=new Set(at.map(v=>str(v.id))),shot=stepId.includes(':')?stepId.slice(0,stepId.lastIndexOf(':')):'';
 const words=[Date.parse(likeness.set_at),...arr(own(line,'decisions')).map(obj).filter(d=>ids.has(str(d.version_id))).map(d=>Date.parse(str(d.created_at))),...arr(obj(own(own(line,'cards'),shot)).decisions).map(d=>Date.parse(str(obj(d).created_at)))].filter(Number.isFinite);
 const since=Math.max(...words),rounds=new Set<string>();
 for(const v of at){const record=recordOf(line,str(v.id));if(record.beside==='held_back'&&Date.parse(str(v.created_at))>since)rounds.add(setOf(record)||'one:'+str(v.id));}
 return rounds.size;
}
// The set of options at a step: the set the current version belongs to, with the options that stand beside it. Failing that, a set whose options arrived after the
// current version and whose lead has not, with lead null. Null when the step has no such set. Withdrawn options are left out.
export function optionSetAt(line:unknown,stepId:string):{set:string;lead:string|null;alternates:string[]}|null{
 const at=arr(own(line,'versions')).map(obj).filter(v=>v.node_id===stepId&&str(v.id)).sort((a,b)=>Number(a.number)-Number(b.number)),current=at.find(v=>v.id===own(own(line,'current'),stepId));
 const beside=(set:string)=>at.filter(v=>{const record=recordOf(line,str(v.id));return v!==current&&record.beside==='alternate'&&setOf(record)===set&&!str(record.withdrawn_at);}).map(v=>str(v.id));
 const mine=current?setOf(recordOf(line,str(current.id))):'';if(current&&mine)return {set:mine,lead:str(current.id),alternates:beside(mine)};
 const later=at.filter(v=>(!current||Number(v.number)>Number(current.number))&&recordOf(line,str(v.id)).beside==='alternate'&&!str(recordOf(line,str(v.id)).withdrawn_at)).at(-1),set=later?setOf(recordOf(line,str(later.id))):'';
 return set?{set,lead:null,alternates:beside(set)}:null;
}
// Options kept beside a step that are not of the current version's set: a newer set whose stills are here while its lead is not the version at the step. That is
// the set a screen speaks of when it says an option is here and its lead is not. lead_held_back names that set's lead where his likeness gate held it back, so no
// screen says a lead "has not arrived" while it is on record beside the step. Null when there is no such set. Withdrawn options are left out.
export function pendingOptionsAt(line:unknown,stepId:string):{set:string;alternates:string[];lead_held_back:string|null}|null{
 const at=arr(own(line,'versions')).map(obj).filter(v=>v.node_id===stepId&&str(v.id)).sort((a,b)=>Number(a.number)-Number(b.number)),current=at.find(v=>v.id===own(own(line,'current'),stepId)),mine=current?setOf(recordOf(line,str(current.id))):'';
 const waits=(v:Obj)=>{const record=recordOf(line,str(v.id)),set=setOf(record);return record.beside==='alternate'&&!str(record.withdrawn_at)&&!!set&&set!==mine&&(!current||Number(v.number)>Number(current.number));};
 const newest=at.filter(waits).at(-1);if(!newest)return null;
 const set=setOf(recordOf(line,str(newest.id))),lead=at.find(v=>{const record=recordOf(line,str(v.id));return record.beside==='held_back'&&setOf(record)===set&&obj(record.option).lead===true;});
 return {set,alternates:at.filter(v=>waits(v)&&setOf(recordOf(line,str(v.id)))===set).map(v=>str(v.id)),lead_held_back:lead?str(lead.id):null};
}
