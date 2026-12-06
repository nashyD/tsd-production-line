// Higgsfield account meter: what each account was last seen to hold, and when its credits reset.
// The app holds no provider login. A reading is a report of what one account showed, carried in from a
// producing session's own balance read or typed by the owner, and it always says who reported it and when.
// A reading is never a reservation or spend authority. The unit is Higgsfield credits, written HF; no other
// provider's credits are ever added to it.
import {unsafeText} from './evidence';

export type Account={id:string;name:string;provider:'higgsfield';unit:'HF';reset_day:number;note?:string;login?:string};
// Fixed precision, never a float: 2.45 HF is amount_minor 245 at scale 2.
export type Credits={amount_minor:number;scale:number};
// A reading carries a number, an optional plan name, a time and who reported it. It has no free field: nothing in it can hold a login.
export type Reading={account_id:string;credits:Credits;plan?:string;observed_at:string;reported_by:string;source:'balance_read'|'typed'};
// Higgsfield's balance read returns credits and a plan name and no reset date, so each reset day here is the owner's own.
// A note says what an account is for, in words that stay true whatever it holds. login is how the account is shown in the balance summary, such as
// the email it signs in with; it is a label only and the app never signs in with it.

const ACCOUNT_ID=/^[a-z0-9][a-z0-9_-]{1,39}$/,SESSION=/^session:[a-z0-9][a-z0-9-]{0,119}$/,MAX_SCALE=6,MAX_CREDITS=1000000,CLOCK_SKEW_MS=300000,DAY_MS=86400000,MAX_FILE_CHARS=2000;
const DATE=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
function iso(value:unknown):value is string {
  const m=typeof value==='string'?DATE.exec(value):null;if(!m) return false;
  const [year,month,day,hour,minute,second]=m.slice(1,7).map(Number);
  return month>=1&&month<=12&&day>=1&&day<=new Date(Date.UTC(year,month,0)).getUTCDate()&&hour<24&&minute<60&&second<60&&!Number.isNaN(Date.parse(value as string));
}
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
// Characters that draw nothing or change how the words beside them are drawn: controls of both ranges, format and direction marks, line separators and half pairs.
const UNPRINTABLE=/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
// One line of ordinary words: bounded, none of those characters, and nothing that leads back to a private file, an address or a credential.
const plain=(value:unknown,max:number):value is string=>typeof value==='string'&&!!value&&value===value.trim()&&value.length<=max&&!UNPRINTABLE.test(value)&&!unsafeText(value,max);
// A plan is the provider's short name for it, such as Ultra or Creator+. It is held to those characters alone, so it can carry no sentence, markup or login.
const PLAN=/^[A-Za-z0-9][A-Za-z0-9 +-]{0,29}$/,planName=(value:unknown):value is string=>typeof value==='string'&&PLAN.test(value)&&value===value.trim()&&!value.includes('  ');
const PLAIN=', without URLs, local paths or credentials';
const HF_ONLY='The unit is Higgsfield credits, written HF. Credits from another provider are a different unit and are never added to HF';
const unknownFields=(value:object,allowed:readonly string[])=>{const extra=Object.keys(value).filter(key=>!allowed.includes(key));return extra.length?'Unknown field'+(extra.length===1?'':'s')+': '+extra.map(key=>/^[\w-]{1,40}$/.test(key)?key:'a name that cannot be shown').join(', '):null;};

export function validateAccount(value:unknown):string[] {
  if(!record(value)) return ['An account is a JSON object'];
  const errors:string[]=[],extra=unknownFields(value,['id','name','provider','unit','reset_day','note','login']);if(extra) errors.push(extra);
  if(typeof value.id!=='string'||!ACCOUNT_ID.test(value.id)) errors.push('Account ID must be a lowercase slug of 2 to 40 letters, digits, hyphens or underscores');
  if(!plain(value.name,60)) errors.push('Account name must be plain text of at most 60 characters'+PLAIN);
  if(value.provider!=='higgsfield') errors.push('This meter covers Higgsfield accounts only');
  if(value.unit!=='HF') errors.push(HF_ONLY);
  if(typeof value.reset_day!=='number'||!Number.isInteger(value.reset_day)||value.reset_day<1||value.reset_day>31) errors.push('Reset day must be a whole number from 1 to 31');
  if(value.note!==undefined&&!plain(value.note,160)) errors.push('Account note must be plain text of at most 160 characters'+PLAIN);
  if(value.login!==undefined&&!(typeof value.login==='string'&&/^[^\s@]{1,64}@[^\s@]{1,190}$|^[A-Za-z0-9][A-Za-z0-9._ -]{0,59}$/.test(value.login))) errors.push('Account login must be an email address or a short plain name');
  return errors;
}
// The accounts the meter lists. Set NEXT_PUBLIC_TSDPL_ACCOUNTS to a JSON array of accounts to list your own, for example
//   [{"id":"main","name":"Main","provider":"higgsfield","unit":"HF","reset_day":1,"note":"Credits account","login":"you@example.com"}]
// Each entry is checked by validateAccount. A list that does not read is refused whole, and the one example account below is listed in its place.
export const EXAMPLE_ACCOUNTS:readonly Account[]=Object.freeze([Object.freeze({id:'main',name:'Main',provider:'higgsfield' as const,unit:'HF' as const,reset_day:1,note:'Example account. Set NEXT_PUBLIC_TSDPL_ACCOUNTS to list yours.'})]);
export function accountsFrom(raw:string|undefined):readonly Account[] {
  if(!raw) return EXAMPLE_ACCOUNTS;
  try {
    const list:unknown=JSON.parse(raw);
    if(Array.isArray(list)&&list.length&&list.length<=40&&list.every(a=>validateAccount(a).length===0)&&new Set(list.map(a=>(a as Account).id)).size===list.length) return Object.freeze(list.map(a=>Object.freeze({...(a as Account)})));
  } catch { /* Refused whole, below. */ }
  return EXAMPLE_ACCOUNTS;
}
export const DEFAULT_ACCOUNTS:readonly Account[]=accountsFrom(typeof process!=='undefined'?process.env.NEXT_PUBLIC_TSDPL_ACCOUNTS:undefined);
function creditsProblem(value:unknown):string|null {
  if(!record(value)||unknownFields(value,['amount_minor','scale'])) return 'Credits are written as amount_minor and scale and nothing else';
  const amount=value.amount_minor,scale=value.scale;
  if(typeof scale!=='number'||!Number.isInteger(scale)||scale<0||scale>MAX_SCALE) return 'Credit scale must be a whole number from 0 to '+MAX_SCALE;
  if(typeof amount!=='number'||!Number.isFinite(amount)) return 'Credits need a number in amount_minor';
  if(amount<0) return 'Credits cannot be negative';
  if(!Number.isSafeInteger(amount)) return 'Credits must be exact at the stated scale: amount_minor is a whole number, as 2.45 HF is amount_minor 245 at scale 2';
  if(amount>MAX_CREDITS*10**scale) return 'Credits are above the 1,000,000 HF this meter accepts';
  return null;
}
const READING_KEYS=['account_id','credits','plan','observed_at','reported_by','source'];
// Every problem with a reading, in plain words. An empty list means it can be stored and shown.
export function validateReading(value:unknown,accounts:readonly Account[]=DEFAULT_ACCOUNTS,now:number=Date.now()):string[] {
  if(!record(value)) return ['A reading is a JSON object'];
  const errors:string[]=[],extra=unknownFields(value,READING_KEYS),credits=creditsProblem(value.credits),by=value.reported_by,source=value.source;
  if(extra) errors.push(extra);
  if(typeof value.account_id!=='string'||!Array.isArray(accounts)||!accounts.some(account=>record(account)&&account.id===value.account_id)) errors.push('Unknown account. A reading names one of the listed Higgsfield accounts by its ID');
  if(credits) errors.push(credits);
  if(value.plan!==undefined&&!planName(value.plan)) errors.push('Plan is the short name of the plan, at most 30 characters: letters, digits, single spaces, + and -');
  if(!iso(value.observed_at)) errors.push('Observed time must be a full ISO 8601 time with its time zone');
  else if(!(Date.parse(value.observed_at)<=now+CLOCK_SKEW_MS)) errors.push('A reading cannot have been observed in the future');
  if(by!=='owner'&&(typeof by!=='string'||!SESSION.test(by))) errors.push('Reported by must be owner, or session: followed by the commercial ID');
  if(source!=='balance_read'&&source!=='typed') errors.push('Source must be balance_read or typed');
  else if(typeof by==='string'&&(by==='owner')!==(source==='typed')) errors.push('A typed balance comes from the owner, and a balance read comes from a session');
  return errors;
}

// Exact conversion from a written decimal, with no float arithmetic: "2199.75" and "2,199.75" are both 219975 at scale 2.
export function creditsFromText(text:string):Credits|null {
  const m=typeof text==='string'?/^(\d{1,7}|[1-9]\d{0,2}(?:,\d{3}){1,2})(?:\.(\d{1,6}))?$/.exec(text.trim()):null;if(!m) return null;
  const fraction=m[2]||'';return {amount_minor:Number(m[1].replaceAll(',','')+fraction),scale:fraction.length};
}
// A balance read arrives as a JSON number. It is taken only when its shortest decimal form has no more places than the scale, so nothing is ever rounded.
export function creditsFromNumber(value:number,scale:number):Credits|null {
  if(typeof value!=='number'||!Number.isFinite(value)||value<0||!Number.isInteger(scale)||scale<0||scale>MAX_SCALE) return null;
  const m=/^(\d{1,7})(?:\.(\d+))?$/.exec(String(value));if(!m||(m[2]||'').length>scale) return null;
  return {amount_minor:Number(m[1]+(m[2]||'').padEnd(scale,'0')),scale};
}
// Built from the digits of the whole amount, so the string shown is the amount stored: 219975 at scale 2 is "2,199.75".
export function formatCredits(credits:Credits):string {
  const digits=String(credits.amount_minor).padStart(credits.scale+1,'0'),whole=digits.slice(0,digits.length-credits.scale).replace(/\B(?=(\d{3})+(?!\d))/g,',');
  return credits.scale?whole+'.'+digits.slice(-credits.scale):whole;
}
// A fixed-width key of digits, so two amounts at different scales compare exactly as text.
const creditsKey=(credits:Credits)=>{const digits=String(credits.amount_minor).padStart(credits.scale+1,'0');return digits.slice(0,digits.length-credits.scale).padStart(16,'0')+(credits.scale?digits.slice(-credits.scale):'').padEnd(MAX_SCALE,'0');};
const order=(a:string,b:string)=>a<b?-1:a>b?1:0;

// Reset days are counted on the owner's own calendar, which is Eastern time. "Resets today" is true from his midnight to his midnight, on the
// day his calendar shows, through both clock changes of the year. The provider reports no reset hour, so a reset day is "today" for the whole of that day.
export const RESET_ZONE='America/New_York';
const ZONE_DATE=new Intl.DateTimeFormat('en-CA',{timeZone:RESET_ZONE,year:'numeric',month:'2-digit',day:'2-digit'});
// A calendar day is held as the UTC midnight of its date, so days subtract exactly and no hour is ever implied. Outside this file it is only ever the text YYYY-MM-DD.
const calendarDay=(ms:number)=>{const part=Object.fromEntries(ZONE_DATE.formatToParts(ms).map(p=>[p.type,Number(p.value)]));return Date.UTC(part.year,part.month-1,part.day);};
const dateText=(day:number)=>new Date(day).toISOString().slice(0,10),dayNumber=(date:string)=>Date.parse(date+'T00:00:00.000Z');
// A 29th, 30th or 31st falls on the last day of a month that is shorter. Month numbers past either end of the year roll into the next or the previous year.
const resetIn=(year:number,month:number,resetDay:number)=>Date.UTC(year,month,Math.min(resetDay,new Date(Date.UTC(year,month+1,0)).getUTCDate()));
function calendar(resetDay:number,now:number) {
  if(!Number.isInteger(resetDay)||resetDay<1||resetDay>31) throw new RangeError('Reset day must be a whole number from 1 to 31');
  if(!Number.isFinite(now)) throw new RangeError('The current time is not a valid time');
  const today=calendarDay(now),d=new Date(today),year=d.getUTCFullYear(),month=d.getUTCMonth();return {year,month,today,here:resetIn(year,month,resetDay)};
}
// The next date the credits reset, as YYYY-MM-DD on the owner's calendar. A reset day equal to today is today until his day is over.
export function nextReset(resetDay:number,now:number):string {const c=calendar(resetDay,now);return dateText(c.here>=c.today?c.here:resetIn(c.year,c.month+1,resetDay));}
// The most recent reset day that has begun, as YYYY-MM-DD on the owner's calendar. On a reset day this is today.
export function lastReset(resetDay:number,now:number):string {const c=calendar(resetDay,now);return dateText(c.here<=c.today?c.here:resetIn(c.year,c.month-1,resetDay));}
// Whole days on the owner's calendar from today to that date. Zero is today.
export const daysUntil=(date:string,now:number)=>Math.round((dayNumber(date)-calendarDay(now))/DAY_MS);

export type Freshness='fresh'|'recent'|'old'|'stale'|'none';
export function freshness(reading:Pick<Reading,'observed_at'>|null|undefined,now:number):Freshness {
  const at=reading?Date.parse(reading.observed_at):NaN;if(!Number.isFinite(at)) return 'none';
  const age=Math.max(0,now-at);return age<900000?'fresh':age<21600000?'recent':age<172800000?'old':'stale';
}
export function ageWords(observedAt:string,now:number):string {
  const minutes=Math.floor(Math.max(0,now-Date.parse(observedAt))/60000),hours=Math.floor(minutes/60);
  return minutes<1?'less than a minute ago':minutes<60?minutes+' minute'+(minutes===1?'':'s')+' ago':hours<48?hours+' hour'+(hours===1?'':'s')+' ago':Math.floor(hours/24)+' days ago';
}
// The same age for a header chip, where there is room for a few characters.
export function ageShort(observedAt:string,now:number):string {
  const minutes=Math.floor(Math.max(0,now-Date.parse(observedAt))/60000),hours=Math.floor(minutes/60);
  return minutes<1?'just now':minutes<60?minutes+' min ago':hours<48?hours+' h ago':Math.floor(hours/24)+' d ago';
}

// One row of the meter. With no reading there is no number at all: credits is null and no_reading is true, never a zero.
// reset_passed: the newest reading was observed before the last reset day began, so its number is from before that reset.
// reset_day_reading: it was observed during the last reset day, and the hour of the reset is not known, so it may be from either side of it.
export type MeterRow={account_id:string;name:string;note:string|null;unit:'HF';no_reading:boolean;reading:Reading|null;credits:string|null;plan:string|null;age:string|null;age_short:string|null;reported_by:string|null;reporter:string|null;freshness:Freshness;next_reset_on:string;days_left:number;last_reset_on:string;reset_passed:boolean;reset_day_reading:boolean};
// Newest first. Readings observed at the same instant are ordered the same way whatever order they arrive in: a balance read
// before a typed number, then by reporter, then the lower amount first, then by scale and plan.
const newestFirst=(a:Reading,b:Reading)=>Date.parse(b.observed_at)-Date.parse(a.observed_at)||order(a.source,b.source)||order(a.reported_by,b.reported_by)||order(creditsKey(a.credits),creditsKey(b.credits))||a.credits.scale-b.credits.scale||order(a.plan||'',b.plan||'');
export const reporterWords=(reading:Pick<Reading,'reported_by'>)=>reading.reported_by==='owner'?'Typed by the owner':'Read by session '+reading.reported_by.replace(/^session:/,'');
// The meter shows only what a reading must pass to be stored: a stored row that fails any of those rules, or is dated after now, is passed over.
// A list that is no list, an account that is no account and a clock that is no time give fewer rows or none. Nothing here throws, so the meter can never take its page down.
export function meterFor(accounts:readonly Account[],readings:readonly Reading[],now:number):MeterRow[] {
  if(!Array.isArray(accounts)||!Number.isFinite(now)) return [];
  const listed=accounts.filter(account=>validateAccount(account).length===0),usable=(Array.isArray(readings)?readings:[]).filter(reading=>validateReading(reading,listed,now).length===0);
  return listed.map(account=>{
    const reading=usable.filter(r=>r.account_id===account.id).sort(newestFirst)[0]||null,next_reset_on=nextReset(account.reset_day,now),last_reset_on=lastReset(account.reset_day,now),at=reading?calendarDay(Date.parse(reading.observed_at)):NaN,reset=dayNumber(last_reset_on);
    return {account_id:account.id,name:account.name,note:account.note||null,unit:account.unit,no_reading:!reading,reading,credits:reading?formatCredits(reading.credits):null,plan:reading?.plan||null,age:reading?ageWords(reading.observed_at,now):null,age_short:reading?ageShort(reading.observed_at,now):null,reported_by:reading?.reported_by||null,reporter:reading?reporterWords(reading):null,freshness:freshness(reading,now),next_reset_on,days_left:daysUntil(next_reset_on,now),last_reset_on,reset_passed:at<reset,reset_day_reading:at===reset};
  });
}
// The clock a page hands to meterFor. A page's own clock can start before its data arrives; the meter's clock is never older than the server time of the data on screen.
export const meterClock=(pageNow:number,serverTime:string|null|undefined):number=>Math.max(Number.isFinite(pageNow)?pageNow:0,(typeof serverTime==='string'&&Date.parse(serverTime))||0);

// The words the meter shows. They live here so the full meter, the header chips and a screen reader's sentence always agree.
export const ordinal=(n:number)=>n+(n%100>=11&&n%100<=13?'th':['th','st','nd','rd'][n%10]||'th');
const dayOf=(date:string)=>ordinal(Number(date.slice(8,10)));
// The row says how long is left. The date itself is in the sentence, where there is room for it.
export const resetWords=(row:Pick<MeterRow,'days_left'>)=>row.days_left<=0?'resets today':'resets in '+row.days_left+' day'+(row.days_left===1?'':'s');
export const resetShort=(row:Pick<MeterRow,'days_left'>)=>row.days_left<=0?'resets today':'resets in '+row.days_left+' d';
export const planWords=(plan:string)=>/plan$/i.test(plan)?plan:plan+' plan';
// What must be said about the number beside it. A reading from the reset day itself needs no extra words while the row already says "resets today".
export function readingFlags(row:MeterRow):string[] {
  return [...(row.reset_passed?['read before the reset on the '+dayOf(row.last_reset_on)]:[]),...(row.reset_day_reading&&row.days_left>0?['read on the reset day, the '+dayOf(row.last_reset_on)]:[]),...(row.freshness==='stale'?['stale reading']:[])];
}
export function meterSentence(row:MeterRow):string {
  const reset=row.days_left<=0?'Resets today.':'Resets in '+row.days_left+' day'+(row.days_left===1?'':'s')+', on the '+dayOf(row.next_reset_on)+'.';
  const name=row.name+(row.note?' ('+row.note+')':'');
  if(row.no_reading) return name+': no reading yet. '+reset;
  return name+': '+row.credits+' HF left'+(row.plan?' on the '+planWords(row.plan):'')+'. '+reset+' '+row.reporter+' '+row.age+'.'+(row.reset_passed?' Read before the reset on the '+dayOf(row.last_reset_on)+'.':'')+(row.reset_day_reading&&row.days_left>0?' Read on the reset day, the '+dayOf(row.last_reset_on)+'.':'')+(row.freshness==='stale'?' This reading is stale.':'');
}

type Made={ok:true;reading:Reading}|{ok:false;errors:string[]};
function made(fields:{account_id:string;credits:string;plan?:string|null},reported_by:string,source:Reading['source'],now:number,accounts:readonly Account[]):Made {
  const credits=creditsFromText(fields.credits);if(!credits) return {ok:false,errors:['Write the credits as digits with at most 6 decimal places, such as 2199.75']};
  const reading:Reading={account_id:fields.account_id,credits,...(fields.plan?{plan:fields.plan}:{}),observed_at:new Date(now).toISOString(),reported_by,source},errors=validateReading(reading,accounts,now);
  return errors.length?{ok:false,errors}:{ok:true,reading};
}
// A balance the owner typed on the page. Its time is the moment it is saved.
export const typedReading=(fields:{account_id:string;credits:string;plan?:string|null},now:number,accounts:readonly Account[]=DEFAULT_ACCOUNTS)=>made(fields,'owner','typed',now,accounts);
// What a session records straight after its own balance read. Its time is the moment the command runs; a session never types one.
export const sessionReading=(fields:{account_id:string;credits:string;plan?:string|null;commercial:string},now:number,accounts:readonly Account[]=DEFAULT_ACCOUNTS)=>made(fields,'session:'+fields.commercial,'balance_read',now,accounts);

// The file a session writes as tsdpl/accounts/<account id>.json, one per account, replaced by each newer reading.
// Every key is always present; plan is null when the balance read gave none.
export const READING_FILE_FORMAT='tsdpl-account-reading.v1';
export type ReadingFile={format:typeof READING_FILE_FORMAT;account_id:string;unit:'HF';credits:Credits;plan:string|null;observed_at:string;reported_by:string;source:'balance_read'};
const FILE_KEYS=['format','account_id','unit','credits','plan','observed_at','reported_by','source'];
export const readingFileName=(accountId:string)=>'accounts/'+accountId+'.json';
export function readingFileFormat(reading:Reading):string {
  return JSON.stringify({format:READING_FILE_FORMAT,account_id:reading.account_id,unit:'HF',credits:{amount_minor:reading.credits.amount_minor,scale:reading.credits.scale},plan:reading.plan??null,observed_at:reading.observed_at,reported_by:reading.reported_by,source:reading.source},null,2)+'\n';
}
// Strict: exactly the keys above, this format, HF, a session's own balance read, and every rule a reading must pass.
// The relay also says which commercial's folder and which file name it read, so a file cannot speak for another session or account.
export function parseReadingFile(raw:unknown,expect:{accounts?:readonly Account[];now?:number;commercial?:string;account_id?:string}={}):Made {
  if(typeof raw!=='string') return {ok:false,errors:['The reading file is not text']};
  if(raw.length>MAX_FILE_CHARS) return {ok:false,errors:['The reading file is larger than a reading can be']};
  let value:unknown;try {value=JSON.parse(raw);} catch {return {ok:false,errors:['The reading file is not valid JSON']};}
  if(!record(value)) return {ok:false,errors:['The reading file is not a JSON object']};
  const errors:string[]=[],missing=FILE_KEYS.filter(key=>!Object.prototype.hasOwnProperty.call(value,key)),extra=unknownFields(value,FILE_KEYS);
  if(missing.length) errors.push('Missing field'+(missing.length===1?'':'s')+': '+missing.join(', '));
  if(extra) errors.push(extra);
  if(value.format!==READING_FILE_FORMAT) errors.push('Unsupported reading file format. This build reads '+READING_FILE_FORMAT);
  if(value.unit!=='HF') errors.push(HF_ONLY);
  if(value.source!=='balance_read') errors.push('A session reports a balance it read from its own account. A typed balance is entered by the owner on the page');
  if(typeof value.reported_by!=='string'||!SESSION.test(value.reported_by)) errors.push('A reading file is reported by session: followed by the commercial ID');
  else if(expect.commercial!==undefined&&value.reported_by!=='session:'+expect.commercial) errors.push('This reading file is reported by the session of another commercial');
  if(expect.account_id!==undefined&&value.account_id!==expect.account_id) errors.push('The account in this reading file does not match its file name');
  const reading={account_id:value.account_id,credits:value.credits,...(value.plan===null||value.plan===undefined?{}:{plan:value.plan}),observed_at:value.observed_at,reported_by:value.reported_by,source:value.source};
  errors.push(...validateReading(reading,expect.accounts,expect.now));
  return errors.length?{ok:false,errors:[...new Set(errors)]}:{ok:true,reading:{...reading,credits:{...(reading.credits as Credits)}} as Reading};
}
