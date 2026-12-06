import type {Role} from './model';
import {readAnswers,CARD_LIMITS} from './cards';
// A lesson is a standing rule in the owner's own words, kept by his own tap. A session answers every lesson that applies on each card, at each check and on each
// file, and the page shows the answers beside the card and the file. A lesson approves nothing and refuses nothing: the Site never turns a file away over an answer.
// Everything here reads what it is given. Nothing in this file writes a lesson or a decision.
export const LESSON_LIMITS={words:600,rule:140,all:16,per_commercial:8,sent:24,how:CARD_LIMITS.how,answers:CARD_LIMITS.answers,from:200} as const;
export const LESSON_FAMILIES=['picture','sound','words','any'] as const;
export type LessonFamily=typeof LESSON_FAMILIES[number];
// One row of the lessons table. An add row carries everything. A revise row carries only what changed: a column left null stays as it was, and a rule of no
// characters takes the shorter line away again. A retire row carries nothing but the lesson it retires.
export type LessonRow={id:string;project_id:string;kind:'add'|'revise'|'retire';lesson_id:string;number:number|null;words:string|null;rule:string|null;scope:string|null;family:string|null;from_ref:string|null;created_at:string};
// words are his note as typed and are never cut. rule is his own shorter line when he wrote one. scope is 'all' or the id of the one commercial it is for.
export type Lesson={id:string;n:number;words:string;rule:string|null;scope:string;family:LessonFamily;from:string|null;created_at:string;revised_at:string|null;retired_at:string|null};
// What a session is sent: the rule line when he wrote one, and otherwise his words. since is when the lesson last changed.
export type GateLesson={n:number;id:string;text:string;family:LessonFamily;since:string};
// A session's answers, by lesson number. card lists the lessons the card named beside the file already answers, and only a file carries it.
export type LessonAnswers={followed:{n:number;how:string}[];not_followed:{n:number;how:string}[];na:number[];card?:number[]};
export type LessonCheck={n:number;text:string;state:'followed'|'not_followed'|'na'|'no_answer'|'added_later';how:string|null};

type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const isStamp=(v:unknown):v is string=>typeof v==='string'&&ISO.test(v)&&Number.isFinite(Date.parse(v));
const isFamily=(v:unknown):v is LessonFamily=>typeof v==='string'&&(LESSON_FAMILIES as readonly string[]).includes(v);

// Which lessons a card or a file answers. A card, a still, the scene, the animatic and the end card are pictures. A clip and the full cut are picture and sound.
// Voice and music are sound. The script is words. A lesson for any of it applies everywhere.
export function familiesFor(role:Role|'card'):LessonFamily[]{
 return role==='clip'||role==='final'?['picture','sound','any']:role==='voice'||role==='music'?['sound','any']:role==='script'?['words','any']:['picture','any'];
}
// The family a lesson starts in when he keeps a note written at a step: the one thing that step is, or any where the step is both picture and sound.
export function familyOf(role:Role|'card'):LessonFamily{const families=familiesFor(role);return families.length===2?families[0]:'any';}

// The lessons as they stand, folded from the rows of the table in the order they were written. A row that cannot be read is passed over, and so is a revise or a
// retire row for a lesson with no add row. Sorted by number.
export function foldLessons(rows:unknown):Lesson[]{
 const all=new Map<string,Lesson>(),ordered=(Array.isArray(rows)?rows:[]).filter((row):row is Obj=>isObj(row)&&isStamp(row.created_at)&&typeof row.lesson_id==='string'&&!!row.lesson_id).map((row,i)=>({row,i})).sort((a,b)=>Date.parse(a.row.created_at as string)-Date.parse(b.row.created_at as string)||a.i-b.i);
 for(const {row} of ordered){
  const id=row.lesson_id as string,at=row.created_at as string,had=all.get(id);
  if(row.kind==='add'){
   if(had||typeof row.number!=='number'||!Number.isSafeInteger(row.number)||row.number<1||typeof row.words!=='string'||!row.words||row.words.length>LESSON_LIMITS.words||typeof row.scope!=='string'||!row.scope)continue;
   all.set(id,{id,n:row.number,words:row.words,rule:typeof row.rule==='string'&&row.rule&&row.rule.length<=LESSON_LIMITS.rule?row.rule:null,scope:row.scope,family:isFamily(row.family)?row.family:'any',from:typeof row.from_ref==='string'&&row.from_ref?row.from_ref:null,created_at:at,revised_at:null,retired_at:null});
  }else if(row.kind==='revise'&&had&&!had.retired_at){
   if(typeof row.rule==='string'&&row.rule.length<=LESSON_LIMITS.rule)had.rule=row.rule||null;if(typeof row.scope==='string'&&row.scope)had.scope=row.scope;if(isFamily(row.family))had.family=row.family;had.revised_at=at;
  }else if(row.kind==='retire'&&had&&!had.retired_at)had.retired_at=at;
 }
 return [...all.values()].sort((a,b)=>a.n-b.n);
}
// The lessons one commercial's session is sent: the active ones for every commercial and the active ones for this commercial, at most 16 and 8, lowest number first.
// It takes the folded list, as the snapshot carries it. An entry that cannot be read is passed over: nothing about a lesson ever opens or locks work.
export function gateLessons(lessons:unknown,projectId:string):GateLesson[]{
 const read=(Array.isArray(lessons)?lessons:[]).flatMap((raw):(GateLesson&{scope:string})[]=>{
  if(!isObj(raw)||raw.retired_at)return [];const {id,n,words,rule,scope,family,created_at,revised_at}=raw,text=typeof rule==='string'&&rule?rule:words;
  return typeof id==='string'&&!!id&&id.length<=120&&typeof n==='number'&&Number.isSafeInteger(n)&&n>=1&&typeof text==='string'&&!!text&&text.length<=LESSON_LIMITS.words&&typeof scope==='string'&&isFamily(family)&&isStamp(created_at)?[{n,id,text,family,since:isStamp(revised_at)?revised_at:created_at,scope}]:[];
 }).sort((a,b)=>a.n-b.n);
 const one=new Set<number>(),unique=read.filter(lesson=>!one.has(lesson.n)&&!!one.add(lesson.n)),strip=({n,id,text,family,since}:GateLesson)=>({n,id,text,family,since});
 return [...unique.filter(lesson=>lesson.scope==='all').slice(0,LESSON_LIMITS.all),...unique.filter(lesson=>lesson.scope!=='all'&&lesson.scope===projectId).slice(0,LESSON_LIMITS.per_commercial)].sort((a,b)=>a.n-b.n).map(strip);
}
// The answers a session wrote, read strictly. On a card and at a check they are the three lists. On a file a fourth list, card, names the lessons the card beside it answers.
export function validateAnswers(raw:unknown,where:'card'|'candidate'|'pass'):{answers:LessonAnswers|null;errors:string[]}{
 const errors:string[]=[],answers=readAnswers(raw,'lessons',(path,why)=>{if(errors.length<40)errors.push(path+': '+why);},where==='candidate'?'card':null);
 return errors.length?{answers:null,errors}:{answers,errors};
}
const answered=(answers:(LessonAnswers|null|undefined)[]):Map<number,{state:'followed'|'not_followed'|'na';how:string|null}>=>{
 const out=new Map<number,{state:'followed'|'not_followed'|'na';how:string|null}>();
 for(const a of answers){if(!a)continue;for(const x of a.followed||[])if(!out.has(x.n))out.set(x.n,{state:'followed',how:x.how});for(const x of a.not_followed||[])if(!out.has(x.n))out.set(x.n,{state:'not_followed',how:x.how});for(const n of a.na||[])if(!out.has(n))out.set(n,{state:'na',how:null});}
 return out;
};
// The lessons of these families that none of the answers given speaks to. The tool names each one and refuses a card, a check or an offer that leaves one out.
export function unanswered(lessons:GateLesson[],families:LessonFamily[],...answers:(LessonAnswers|null|undefined)[]):GateLesson[]{
 const said=answered(answers),named=new Set(answers.flatMap(a=>a?.card||[]));
 return lessons.filter(lesson=>families.includes(lesson.family)&&!said.has(lesson.n)&&!named.has(lesson.n));
}
// What the page draws beside a card or a file: one line for each lesson that applies, with the session's answer, a gap as a gap, and a lesson that changed
// after the file was made said as that. answers are the file's own, and cardAnswers those of the card beside it, which stand in where the file gives none.
export function lessonChecks(lessons:GateLesson[],families:LessonFamily[],answers:LessonAnswers|null|undefined,cardAnswers:LessonAnswers|null|undefined,placedAt:string|null):LessonCheck[]{
 const said=answered([answers,cardAnswers]),placed=isStamp(placedAt)?Date.parse(placedAt):NaN;
 return lessons.filter(lesson=>families.includes(lesson.family)).map(lesson=>{
  const answer=said.get(lesson.n);if(answer)return {n:lesson.n,text:lesson.text,state:answer.state,how:answer.how};
  return {n:lesson.n,text:lesson.text,state:Number.isFinite(placed)&&Date.parse(lesson.since)>placed?'added_later' as const:'no_answer' as const,how:null};
 });
}
