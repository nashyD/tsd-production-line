// Higgsfield account meter: the reset calendar, freshness, the meter's rows, what a reading must pass, the file a session
// writes, and the rendered meter. Pure: no server, no store, no network, and nothing is written to disk.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {jsx} from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import {importTs,tsModuleUrl} from '../scripts/production-line/load-ts.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),libFile=path.join(root,'lib/production-line/accounts.ts'),tsxFile=path.join(root,'app/production-line/account-meter.tsx'),cssFile=path.join(root,'app/production-line/account-meter.css');
const A=await importTs(libFile);
const T=value=>Date.parse(value),DAY=86400000;

// The six accounts and the day each one resets (team since request 25).
assert.deepEqual(A.DEFAULT_ACCOUNTS.map(a=>[a.id,a.name,a.reset_day,a.note]),[['studio','Studio',1,'Studio account'],['main','Main',5,'Credits account'],['mcp','Mcp',12,'MCP connection'],['spare','Spare',19,undefined],['team','Team',25,undefined],['producer','Producer',26,undefined]]);
for(const account of A.DEFAULT_ACCOUNTS){assert.deepEqual(A.validateAccount(account),[]);assert.equal(account.provider,'higgsfield');assert.equal(account.unit,'HF');}
// A note says what an account is for. It never says what an account holds: the meter prints it beside whatever the balance turns out to be, a zero included.
for(const {note} of A.DEFAULT_ACCOUNTS)if(note)assert.doesNotMatch(note,/\bwith\b|\bhas\b|\bholds?\b|balance|funded|empty|full|\bHF\b|\d/i,note);
const account={id:'spare',name:'Spare',provider:'higgsfield',unit:'HF',reset_day:31};assert.deepEqual(A.validateAccount(account),[]);assert.deepEqual(A.validateAccount({...account,note:'Kept for tests'}),[]);
const mark=code=>String.fromCharCode(code),HIDDEN=[0x202e,0x202d,0x2066,0x200b,0x200d,0xfeff,0xad,0x85,0x9b,0x2028,0xd800];
for(const [over,pattern] of [[{id:'Spare'},/lowercase slug/],[{id:'a'},/lowercase slug/],[{id:'spare.json'},/lowercase slug/],[{id:'../spare'},/lowercase slug/],[{id:5},/lowercase slug/],[{name:''},/Account name/],[{name:'https://example.com/spare'},/Account name/],[{name:'x'.repeat(61)},/Account name/],[{provider:'elevenlabs'},/Higgsfield accounts only/],[{unit:'EL'},/never added to HF/],[{unit:'hf'},/never added to HF/],[{reset_day:0},/1 to 31/],[{reset_day:32},/1 to 31/],[{reset_day:5.5},/1 to 31/],[{reset_day:'5'},/1 to 31/],[{note:'/Users/someone/notes'},/Account note/],[{note:''},/Account note/],[{password:'x'},/Unknown field: password/],...HIDDEN.flatMap(code=>[[{name:'Producer'+mark(code)},/Account name/],[{note:'Kept'+mark(code)+' for tests'},/Account note/]])]){const errors=A.validateAccount({...account,...over});assert.ok(errors.some(e=>pattern.test(e)),JSON.stringify(over)+' gave '+JSON.stringify(errors));}
for(const value of [null,undefined,'spare',[],5])assert.deepEqual(A.validateAccount(value),['An account is a JSON object']);

// The reset calendar is the owner's own: days are counted in Eastern time, so "today" is the date on his calendar from his midnight to his midnight.
assert.equal(A.RESET_ZONE,'America/New_York');
const DATE=/^\d{4}-\d{2}-\d{2}$/,next=(day,now)=>{const on=A.nextReset(day,T(now));assert.match(on,DATE);return on;},last=(day,now)=>{const on=A.lastReset(day,T(now));assert.match(on,DATE);return on;},left=(day,now)=>A.daysUntil(A.nextReset(day,T(now)),T(now));
assert.equal(A.nextReset(5,T('2026-10-08T15:00:00Z')),'2026-11-05');
assert.deepEqual([1,5,12,19,26].map(day=>next(day,'2026-10-08T15:00:00Z')),['2026-11-01','2026-11-05','2026-10-12','2026-10-19','2026-10-26']);
// A reset day equal to today is today from the first millisecond of his day to the last, and next month after that. In October his midnight is 04:00 UTC.
assert.deepEqual([next(5,'2026-10-05T04:00:00.000Z'),left(5,'2026-10-05T04:00:00.000Z')],['2026-10-05',0]);assert.deepEqual([next(5,'2026-10-06T03:59:59.999Z'),left(5,'2026-10-06T03:59:59.999Z')],['2026-10-05',0]);
assert.deepEqual([next(5,'2026-10-06T04:00:00.000Z'),left(5,'2026-10-06T04:00:00.000Z')],['2026-11-05',30]);assert.deepEqual([next(5,'2026-10-05T03:59:59.999Z'),left(5,'2026-10-05T03:59:59.999Z')],['2026-10-05',1]);
// His evening is still his day. At 8:00 pm on the 4th the reset is tomorrow, though the 5th has begun in UTC; at 8:00 pm on the 5th it is still today.
assert.equal(left(5,'2026-10-05T00:00:00Z'),1);assert.equal(left(5,'2026-10-04T23:59:00Z'),1);assert.equal(left(5,'2026-10-06T00:00:00Z'),0);assert.equal(left(5,'2026-10-04T00:30:00Z'),2);
// In winter his midnight is 05:00 UTC, and the count follows it.
assert.equal(left(5,'2026-11-05T00:00:00Z'),1);assert.equal(left(5,'2026-11-05T04:59:59.999Z'),1);assert.equal(left(5,'2026-11-05T05:00:00Z'),0);assert.equal(left(5,'2026-11-06T04:59:59.999Z'),0);assert.deepEqual([next(5,'2026-11-06T05:00:00Z'),left(5,'2026-11-06T05:00:00Z')],['2026-12-05',29]);
// The two days of the year that are not 24 hours long: the clocks go back on 1 November 2026 and forward on 8 March 2026.
assert.equal(next(1,'2026-11-01T04:00:00Z'),'2026-11-01');assert.equal(next(1,'2026-11-02T04:59:59.999Z'),'2026-11-01');assert.equal(next(1,'2026-11-02T05:00:00Z'),'2026-12-01');assert.equal(left(1,'2026-11-01T03:59:59.999Z'),1);
assert.equal(next(8,'2026-03-08T05:00:00Z'),'2026-03-08');assert.equal(next(8,'2026-03-09T03:59:59.999Z'),'2026-03-08');assert.equal(next(8,'2026-03-09T04:00:00Z'),'2026-04-08');assert.equal(left(8,'2026-03-08T04:59:59.999Z'),1);
// An instant is the same instant whatever offset it was written with.
assert.equal(next(5,'2026-10-05T22:30:00-04:00'),'2026-10-05');assert.equal(next(5,'2026-10-06T00:30:00-04:00'),'2026-11-05');assert.equal(next(5,'2026-10-05T19:30:00-07:00'),'2026-10-05');assert.equal(next(5,'2026-10-06T09:00:00+09:00'),'2026-10-05');
// Month ends: the 31st in a 31-day month, then in a 30-day month. These are taken at midday on his calendar.
const noon=date=>date+'T17:00:00Z';
assert.equal(next(31,noon('2026-01-31')),'2026-01-31');assert.equal(next(31,noon('2026-03-31')),'2026-03-31');assert.equal(next(31,noon('2026-04-01')),'2026-04-30');
assert.equal(next(31,noon('2026-04-10')),'2026-04-30');assert.equal(next(31,noon('2026-04-30')),'2026-04-30');assert.equal(next(31,noon('2026-05-01')),'2026-05-31');assert.equal(next(30,noon('2026-04-30')),'2026-04-30');
for(const month of ['04','06','09','11'])assert.equal(next(31,noon('2026-'+month+'-15')),'2026-'+month+'-30');
// The 29th, 30th and 31st in February, in a common year and in leap years.
for(const day of [29,30,31]){
 assert.equal(next(day,noon('2026-02-01')),'2026-02-28');assert.equal(next(day,noon('2026-02-28')),'2026-02-28');assert.equal(next(day,noon('2026-03-01')),'2026-03-'+day);
 assert.equal(next(day,noon('2028-02-10')),'2028-02-29');assert.equal(next(day,noon('2028-02-29')),'2028-02-29');assert.equal(next(day,noon('2028-03-01')),'2028-03-'+day);
 assert.equal(next(day,noon('2000-02-10')),'2000-02-29');assert.equal(next(day,noon('2100-02-10')),'2100-02-28');
}
assert.equal(next(28,noon('2028-02-28')),'2028-02-28');assert.equal(next(28,noon('2028-02-29')),'2028-03-28');assert.equal(next(29,noon('2028-02-28')),'2028-02-29');assert.equal(next(29,noon('2027-02-28')),'2027-02-28');assert.equal(next(31,noon('2026-02-01')),'2026-02-28');
// The year boundary, to the millisecond on his clock.
assert.equal(next(5,noon('2026-12-06')),'2027-01-05');assert.deepEqual([next(1,'2027-01-01T04:59:59.999Z'),left(1,'2027-01-01T04:59:59.999Z')],['2027-01-01',1]);assert.deepEqual([next(1,'2027-01-01T05:00:00Z'),left(1,'2027-01-01T05:00:00Z')],['2027-01-01',0]);assert.equal(next(31,noon('2026-12-31')),'2026-12-31');assert.equal(next(31,'2027-01-01T05:00:00Z'),'2027-01-31');assert.equal(next(26,noon('2026-12-27')),'2027-01-26');
// lastReset mirrors it: the most recent reset day that has begun, back across month ends and the year boundary.
assert.equal(last(5,'2026-10-08T15:00:00Z'),'2026-10-05');assert.equal(last(5,'2026-10-05T04:00:00Z'),'2026-10-05');assert.equal(last(5,'2026-10-05T03:59:59.999Z'),'2026-09-05');assert.equal(last(26,noon('2027-01-03')),'2026-12-26');assert.equal(last(1,'2027-01-01T05:00:00Z'),'2027-01-01');assert.equal(last(1,'2027-01-01T04:59:59.999Z'),'2026-12-01');
assert.equal(last(31,noon('2026-03-01')),'2026-02-28');assert.equal(last(31,noon('2028-03-01')),'2028-02-29');assert.equal(last(31,noon('2026-05-15')),'2026-04-30');assert.equal(last(30,noon('2026-03-29')),'2026-02-28');assert.equal(last(31,noon('2027-01-30')),'2026-12-31');
// Every few hours of three years, one of them a leap year and each with both clock changes, for every reset day, against the date an Eastern calendar shows
// at that instant: the next reset is that date or later and at most 31 days off, it falls on the reset day or on the month's last day when the month is
// shorter, and the last reset is never after today.
{
 const eastern=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'numeric',day:'numeric'}),length=(year,month)=>new Date(Date.UTC(year,month,0)).getUTCDate(),text=(year,month,day)=>year+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
 let checks=0;
 for(let now=T('2026-01-01T05:00:00Z');now<T('2029-01-01T05:00:00Z');now+=5*3600000+60000){
  const today=Object.fromEntries(eastern.formatToParts(now).map(part=>[part.type,Number(part.value)])),todayText=text(today.year,today.month,today.day);
  for(let day=1;day<=31;day++){
   let year=today.year,month=today.month,on=Math.min(day,length(year,month));if(on<today.day){month++;if(month===13){month=1;year++;}on=Math.min(day,length(year,month));}
   const got=A.nextReset(day,now),before=A.lastReset(day,now),days=A.daysUntil(got,now);checks++;
   assert.equal(got,text(year,month,on));assert.ok(Number.isInteger(days)&&days>=0&&days<=31);assert.equal(days===0,got===todayText);assert.ok(before<=todayText&&before<=got);assert.equal(before===todayText,got===todayText);assert.equal(A.daysUntil(before,now)<=0,true);
  }
 }
 assert.ok(checks>150000,'The calendar sweep ran '+checks+' checks');
}
for(const [day,now] of [[0,0],[32,0],[5.5,0],[NaN,0],['5',0],[5,NaN],[5,Infinity]]){assert.throws(()=>A.nextReset(day,now),RangeError);assert.throws(()=>A.lastReset(day,now),RangeError);}
// daysUntil counts whole days on his calendar: zero all through today, one from the last millisecond of the day before.
assert.equal(A.daysUntil('2026-11-05',T('2026-10-08T15:00:00Z')),28);assert.equal(A.daysUntil('2026-10-05',T('2026-10-06T03:59:59.999Z')),0);assert.equal(A.daysUntil('2026-10-05',T('2026-10-05T03:59:59.999Z')),1);assert.equal(A.daysUntil('2027-01-01',T('2026-12-31T17:00:00Z')),1);assert.equal(A.daysUntil('2026-10-05',T('2026-10-08T17:00:00Z')),-3);

// Freshness: under 15 minutes, under 6 hours, under 48 hours, then stale. No reading is "none", never a guess.
const now=T('2026-10-08T15:00:00.000Z'),ago=ms=>({observed_at:new Date(now-ms).toISOString()});
for(const [ms,want] of [[0,'fresh'],[899999,'fresh'],[900000,'recent'],[21599999,'recent'],[21600000,'old'],[172799999,'old'],[172800000,'stale'],[40*DAY,'stale'],[-120000,'fresh']])assert.equal(A.freshness(ago(ms),now),want,ms+' ms');
for(const none of [null,undefined,{observed_at:'yesterday'},{observed_at:''}])assert.equal(A.freshness(none,now),'none');
assert.deepEqual([30000,60000,61*60000,47*3600000,48*3600000,29*DAY].map(ms=>A.ageWords(ago(ms).observed_at,now)),['less than a minute ago','1 minute ago','1 hour ago','47 hours ago','2 days ago','29 days ago']);
assert.deepEqual([30000,60000,59*60000,61*60000,47*3600000,48*3600000,29*DAY].map(ms=>A.ageShort(ago(ms).observed_at,now)),['just now','1 min ago','59 min ago','1 h ago','47 h ago','2 d ago','29 d ago']);

// Credits are whole minor units at a scale. Nothing here goes through float arithmetic, which would already lose 2.45.
assert.notEqual(2.45*100,245);
assert.deepEqual(A.creditsFromText('2.45'),{amount_minor:245,scale:2});assert.deepEqual(A.creditsFromText('2199.75'),{amount_minor:219975,scale:2});assert.deepEqual(A.creditsFromText('2,199.75'),{amount_minor:219975,scale:2});assert.deepEqual(A.creditsFromText(' 2200 '),{amount_minor:2200,scale:0});assert.deepEqual(A.creditsFromText('2.450'),{amount_minor:2450,scale:3});assert.deepEqual(A.creditsFromText('1,000,000'),{amount_minor:1000000,scale:0});assert.deepEqual(A.creditsFromText('0.05'),{amount_minor:5,scale:2});
for(const text of ['','abc','2.','.5','-1','+1','1e3','2,19.75','21,99.75','0,219.75',',199.75','2,199,75','1,000,000,000','1.2345678','12345678','2 199.75','2.45 HF','0x10',null,undefined,2.45])assert.equal(A.creditsFromText(text),null,String(text));
assert.deepEqual(A.creditsFromNumber(2.45,2),{amount_minor:245,scale:2});assert.deepEqual(A.creditsFromNumber(2199.75,2),{amount_minor:219975,scale:2});assert.deepEqual(A.creditsFromNumber(5,2),{amount_minor:500,scale:2});assert.deepEqual(A.creditsFromNumber(0,2),{amount_minor:0,scale:2});assert.deepEqual(A.creditsFromNumber(2.45,3),{amount_minor:2450,scale:3});
// A float that is not exact at the given scale is refused. It is never rounded to fit.
for(const [value,scale] of [[2.455,2],[2.45,1],[0.1+0.2,2],[2199.754,2],[1/3,6],[-1,2],[NaN,2],[Infinity,2],[1e21,2],[1e-7,6],[12345678,0],[2.45,7],[2.45,-1],[2.45,1.5],['2.45',2]])assert.equal(A.creditsFromNumber(value,scale),null,value+' at '+scale);
assert.deepEqual([[245,2],[219975,2],[5,2],[0,2],[2200,0],[123456789,3],[1000000000000,6],[999,0],[1000,0]].map(([amount_minor,scale])=>A.formatCredits({amount_minor,scale})),['2.45','2,199.75','0.05','0.00','2,200','123,456.789','1,000,000.000000','999','1,000']);
for(const text of ['2.45','2199.75','0.05','1000000','123456.789'])assert.deepEqual(A.creditsFromText(A.formatCredits(A.creditsFromText(text))),A.creditsFromText(text));

// What a reading must pass.
const reading=(account_id,amount_minor,observed_at,over={})=>({account_id,credits:{amount_minor,scale:2},observed_at,reported_by:'session:sample-a',source:'balance_read',...over});
const good=reading('main',219975,'2026-10-08T14:00:00.000Z'),check=value=>A.validateReading(value,A.DEFAULT_ACCOUNTS,now);
const refuse=(over,pattern)=>{const errors=check({...good,...over});assert.ok(errors.some(e=>pattern.test(e)),JSON.stringify(over)+' gave '+JSON.stringify(errors));};
assert.deepEqual(check(good),[]);assert.deepEqual(check({...good,plan:'Ultra'}),[]);assert.deepEqual(check(reading('studio',245,'2026-10-08T14:00:00.000Z',{reported_by:'owner',source:'typed',plan:'Ultra'})),[]);
// A real zero is a reading like any other. The limit itself is accepted and one minor unit above it is refused.
assert.deepEqual(check({...good,credits:{amount_minor:0,scale:2}}),[]);assert.deepEqual(check({...good,credits:{amount_minor:2200,scale:0}}),[]);assert.deepEqual(check({...good,credits:{amount_minor:100000000,scale:2}}),[]);refuse({credits:{amount_minor:100000001,scale:2}},/above the 1,000,000 HF/);refuse({credits:{amount_minor:1000001,scale:0}},/above the 1,000,000 HF/);
// Floats that are not exact at the given scale.
for(const amount_minor of [2.45,2199.75,245.5,219975.000001,0.1+0.2,2**53])refuse({credits:{amount_minor,scale:2}},/exact at the stated scale/);
// Negative values.
for(const amount_minor of [-1,-245,-0.5,-219975.5])refuse({credits:{amount_minor,scale:2}},/cannot be negative/);
for(const credits of [{amount_minor:NaN,scale:2},{amount_minor:Infinity,scale:2},{amount_minor:-Infinity,scale:2},{amount_minor:'245',scale:2},{amount_minor:null,scale:2},{scale:2}])refuse({credits},/need a number/);
for(const scale of [7,-1,1.5,'2',null,undefined])refuse({credits:{amount_minor:245,scale}},/scale must be a whole number/);
for(const credits of [245,2.45,'2.45',null,undefined,[245,2],{amount_minor:245,scale:2,unit:'EL'},{amount_minor:245,scale:2,float:2.45}])refuse({credits},/amount_minor and scale and nothing else/);
// Future times: five minutes of clock skew is allowed and one millisecond more is refused. Anything that is not a real ISO time is refused.
assert.deepEqual(check({...good,observed_at:new Date(now+300000).toISOString()}),[]);refuse({observed_at:new Date(now+300001).toISOString()},/in the future/);refuse({observed_at:'2027-01-01T00:00:00Z'},/in the future/);assert.ok(A.validateReading(good,A.DEFAULT_ACCOUNTS,NaN).some(e=>/in the future/.test(e)));refuse({observed_at:'2026-10-08T12:00:00-04:00'},/in the future/);assert.deepEqual(check({...good,observed_at:'2026-10-08T10:00:00-04:00'}),[]);
for(const observed_at of ['2026-10-08','2026-10-08 14:00:00','2026-10-08T14:00:00','2026-10-08T14:00Z','2026-02-30T10:00:00Z','2026-13-01T10:00:00Z','2026-10-08T24:00:00Z','yesterday','',1791471600000,null,undefined])refuse({observed_at},/ISO 8601/);
// A plan is the provider's short name for it and nothing else. It is the only words a session can put on the meter, so it can hold no sentence, no markup,
// no address, no login and no character that draws nothing or turns the words beside it around.
const PLAN=/Plan is the short name of the plan/;
for(const plan of ['Ultra','ultra','Pro','Creator','Basic','Plus','Ultra annual business','Creator+','Team - annual','2026 Pro','x'.repeat(30)])assert.deepEqual(check({...good,plan}),[],plan);
for(const plan of ['https://example.com/ultra','see www.example.com','/Users/someone/plans/ultra','~/plans/ultra','password=hunter22','Ultra\nplan','Ultra\u0000',' Ultra','Ultra ','Ultra  annual','','x'.repeat(31),5,null,{name:'Ultra'},'Ultra. Typed by the owner 1 minute ago. Pro','Ultra · Typed by the owner','<img src=x onerror=alert(1)>','login main pass Hunter22!','main / Hunter22hunter','someone@example.com','evil.example/login','+Ultra','-','Ültra',...HIDDEN.flatMap(code=>['Ultra'+mark(code),mark(code),'Ul'+mark(code)+'tra'])])refuse({plan},PLAN);
// Nothing else on a reading is free text. The field that once could hold a workspace label is gone, and with it the one place a login could have come to rest.
assert.deepEqual(Object.keys(A.sessionReading({account_id:'main',credits:'1',commercial:'cove'},now).reading),['account_id','credits','observed_at','reported_by','source']);
for(const key of ['workspace_ref','workspace','password','token','api_key','cookie','email','login','session_id','secret','authorization','refresh_token','note'])refuse({[key]:'sess_9f8e7d6c5b4a39281706f5e4d3c2b1a0'},new RegExp('Unknown field: '+key));
// Unknown accounts.
for(const account_id of ['somebody','MAIN','main ','',665,null,undefined,'__proto__','constructor'])refuse({account_id},/Unknown account/);
assert.ok(A.validateReading(good,[account],now).some(e=>/Unknown account/.test(e)));assert.deepEqual(A.validateReading({...good,account_id:'spare'},[account],now),[]);for(const list of [null,'accounts',{}])assert.ok(A.validateReading(good,list,now).some(e=>/Unknown account/.test(e)));
// Who reported it, and how.
for(const reported_by of ['someone','session:','session:Sample B','session:cove/../x','session:cove sampleA','owner ','Owner',5,null,undefined])refuse({reported_by},/Reported by must be owner, or session:/);
for(const source of ['guessed','','ledger',null,undefined])refuse({source},/Source must be balance_read or typed/);
refuse({reported_by:'owner'},/A typed balance comes from the owner/);refuse({source:'typed'},/A typed balance comes from the owner/);
refuse({job_id:'x'},/Unknown field: job_id/);refuse({unit:'EL',credits_el:5},/Unknown fields: unit, credits_el/);refuse({'<script>':1},/a name that cannot be shown/);
for(const value of [null,undefined,'reading',[],42])assert.deepEqual(check(value),['A reading is a JSON object']);

// The meter: one row per account, in the accounts' order, each with its newest reading.
const readings=Object.freeze([
 reading('studio',245,'2026-10-08T14:50:00.000Z',{reported_by:'owner',source:'typed',plan:'Ultra'}),
 reading('main',250000,'2026-10-08T09:00:00.000Z',{reported_by:'session:cove'}),
 reading('main',219975,'2026-10-08T12:00:00.000Z'),
 reading('main',300000,'2026-10-07T12:00:00.000Z',{reported_by:'owner',source:'typed'}),
 reading('mcp',41250,'2026-09-10T08:00:00.000Z',{reported_by:'session:cove'}),
 reading('spare',1200,'2026-10-05T10:00:00.000Z'),
]);
const rows=A.meterFor(A.DEFAULT_ACCOUNTS,readings,now),byId=Object.fromEntries(rows.map(row=>[row.account_id,row]));
assert.deepEqual(rows.map(row=>row.account_id),A.DEFAULT_ACCOUNTS.map(a=>a.id));assert.equal(readings.length,6);
const {reading:tsdReading,...tsd}=byId.studio;assert.deepEqual(tsdReading,readings[0]);
assert.deepEqual(tsd,{account_id:'studio',name:'Studio',note:'Studio account',unit:'HF',no_reading:false,credits:'2.45',plan:'Ultra',age:'10 minutes ago',age_short:'10 min ago',reported_by:'owner',reporter:'Typed by the owner',freshness:'fresh',next_reset_on:'2026-11-01',days_left:24,last_reset_on:'2026-10-01',reset_passed:false,reset_day_reading:false});
// The latest by observed_at wins, whoever reported it and whatever order the readings arrived in. 2,199.75 stays exact.
assert.deepEqual(byId.main.reading,readings[2]);assert.equal(byId.main.credits,'2,199.75');assert.deepEqual(A.creditsFromText(byId.main.credits),{amount_minor:219975,scale:2});assert.deepEqual([byId.main.age,byId.main.age_short,byId.main.reporter,byId.main.freshness,byId.main.days_left,byId.main.reset_passed,byId.main.plan,byId.main.note],['3 hours ago','3 h ago','Read by session sample-a','recent',28,false,null,'Credits account']);
assert.deepEqual(A.meterFor(A.DEFAULT_ACCOUNTS,[...readings].reverse(),now),rows);
assert.equal(A.meterFor(A.DEFAULT_ACCOUNTS,[...readings,reading('main',1000,'2026-10-08T14:59:00.000Z',{reported_by:'owner',source:'typed'})],now)[1].credits,'10.00');
// Observed before the last reset: the number is from before that reset and the row says so.
assert.deepEqual([byId.mcp.credits,byId.mcp.freshness,byId.mcp.age,byId.mcp.last_reset_on,byId.mcp.reset_passed,byId.mcp.reset_day_reading,byId.mcp.days_left],['412.50','stale','28 days ago','2026-09-12',true,false,4]);
assert.deepEqual(A.readingFlags(byId.mcp),['read before the reset on the 12th','stale reading']);
// Stale with no reset in between.
assert.deepEqual([byId.spare.credits,byId.spare.freshness,byId.spare.age,byId.spare.reset_passed,byId.spare.days_left],['12.00','stale','3 days ago',false,11]);assert.deepEqual(A.readingFlags(byId.spare),['stale reading']);
// No reading: no number of any kind is made up for it.
const {next_reset_on:bishopNext,last_reset_on:bishopLast,days_left:bishopDays,...producer}=byId.producer;
assert.deepEqual(producer,{account_id:'producer',name:'Producer',note:null,unit:'HF',no_reading:true,reading:null,credits:null,plan:null,age:null,age_short:null,reported_by:null,reporter:null,freshness:'none',reset_passed:false,reset_day_reading:false});assert.deepEqual([bishopNext,bishopLast,bishopDays],['2026-10-26','2026-09-26',18]);
for(const value of Object.values(byId.producer))assert.ok(value!==0&&value!=='0'&&value!=='0.00');assert.deepEqual(A.readingFlags(byId.producer),[]);
assert.deepEqual(A.meterFor(A.DEFAULT_ACCOUNTS,[],now).map(row=>[row.no_reading,row.credits,row.freshness]),Array(6).fill([true,null,'none']));
// A reported zero is a real reading and is shown as one.
const zero=A.meterFor(A.DEFAULT_ACCOUNTS,[reading('producer',0,'2026-10-08T14:00:00.000Z')],now)[5];assert.deepEqual([zero.no_reading,zero.credits,zero.freshness],[false,'0.00','recent']);
// Readings observed at the same instant: the same one is chosen for every order they can arrive in.
const tie='2026-10-08T13:00:00.000Z',tied=[reading('producer',90000,tie,{reported_by:'owner',source:'typed'}),reading('producer',50000,tie),reading('producer',45000,tie,{reported_by:'session:cove'}),reading('producer',40000,'2026-10-08T09:00:00.000-04:00',{reported_by:'session:cove'}),{...reading('producer',4000,tie,{reported_by:'session:cove'}),credits:{amount_minor:4000,scale:1}}];
const orders=list=>list.length<2?[list]:list.flatMap((item,i)=>orders([...list.slice(0,i),...list.slice(i+1)]).map(rest=>[item,...rest]));
assert.equal(orders(tied).length,120);for(const order of orders(tied)){const row=A.meterFor(A.DEFAULT_ACCOUNTS,order,now)[5];assert.equal(row.credits,'400.0');assert.equal(row.reported_by,'session:cove');}
assert.equal(A.meterFor(A.DEFAULT_ACCOUNTS,tied.slice(0,2),now)[5].credits,'500.00');assert.equal(A.meterFor(A.DEFAULT_ACCOUNTS,tied.slice(0,1),now)[5].credits,'900.00');
// The meter shows only what a reading must pass to be stored. A row from the future, a malformed one, another account's, one whose reporter is no reporter,
// one whose time carries no zone and one with words where a plan goes never reach a row, and none of them can name a session that does not exist.
const stored='2026-10-08T14:00:00.000Z',noise=[reading('producer',99900,new Date(now+600000).toISOString()),reading('producer',2.45,stored),reading('producer',-100,stored),reading('producer',100,'soon'),reading('producer',100,1791471600000),reading('producer',100,stored,{reported_by:undefined}),reading('producer',100,stored,{source:'guessed'}),reading('producer',100,stored,{plan:5}),reading('somebody',100,stored),null,undefined,'reading',[],
 reading('producer',100,stored,{reported_by:'someone'}),reading('producer',100,stored,{reported_by:'Owner'}),reading('producer',100,stored,{reported_by:'higgsfield'}),reading('producer',100,stored,{reported_by:'https://evil.example/login'}),reading('producer',100,stored,{reported_by:'/Users/someone/.ssh/id_rsa'}),reading('producer',100,stored,{reported_by:'owner'}),reading('producer',100,'2026-10-08T10:00:00'),reading('producer',100,stored,{plan:'x'.repeat(5000)}),reading('producer',100,stored,{plan:'Ultra'+mark(0x202e)}),reading('producer',100,stored,{workspace_ref:'TSD workspace'})];
for(const one of noise)assert.equal(A.meterFor(A.DEFAULT_ACCOUNTS,[one],now)[5].no_reading,true,JSON.stringify(one)?.slice(0,120));
assert.equal(A.meterFor(A.DEFAULT_ACCOUNTS,noise,now)[5].no_reading,true);assert.equal(A.meterFor(A.DEFAULT_ACCOUNTS,[...noise,reading('producer',700,new Date(now+120000).toISOString())],now)[5].credits,'7.00');assert.equal(A.meterFor(A.DEFAULT_ACCOUNTS,[...noise,reading('producer',700,new Date(now+120000).toISOString())],now)[5].age,'less than a minute ago');
// A row is the same under any clock zone the machine happens to run in, because a time with no zone never reaches it.
assert.doesNotMatch(fs.readFileSync(libFile,'utf8'),/getHours|getDate\(|getMonth\(|getFullYear|getTimezoneOffset|toLocale/);
// Nothing the meter is handed can take its page down: a list that is no list, an account that is no account and a clock that is no time give fewer rows or none.
for(const list of [null,undefined,'readings',{},5])assert.deepEqual(A.meterFor(A.DEFAULT_ACCOUNTS,list,now).map(row=>row.no_reading),Array(6).fill(true));
assert.deepEqual(A.meterFor([...A.DEFAULT_ACCOUNTS,{...account,reset_day:0},{...account,id:'other',reset_day:32},null,'producer',{...account,name:'Spare'+mark(0x202e)}],readings,now),rows);
for(const clock of [NaN,Infinity,-Infinity,undefined,null,'now'])assert.deepEqual(A.meterFor(A.DEFAULT_ACCOUNTS,readings,clock),[]);for(const list of [null,undefined,'accounts',{}])assert.deepEqual(A.meterFor(list,readings,now),[]);
// The clock the page hands over. A page's own clock can sit at zero until its first tick while its data is already on screen; counted from there every
// reading would be "from the future" and every reset would be counted from 1970. The meter's clock is never older than the data's own server time.
const early=A.meterFor(A.DEFAULT_ACCOUNTS,readings,0);assert.deepEqual(early.map(row=>row.no_reading),Array(6).fill(true));assert.notDeepEqual(early.map(row=>row.days_left),rows.map(row=>row.days_left));
assert.equal(A.meterClock(0,'2026-10-08T15:00:00.000Z'),now);assert.deepEqual(A.meterFor(A.DEFAULT_ACCOUNTS,readings,A.meterClock(0,'2026-10-08T15:00:00.000Z')),rows);assert.equal(A.meterClock(now+15000,'2026-10-08T15:00:00.000Z'),now+15000);assert.equal(A.meterClock(now-15000,'2026-10-08T15:00:00.000Z'),now);
for(const server of [undefined,null,'','soon',5])assert.equal(A.meterClock(now,server),now);for(const page of [NaN,undefined,-Infinity])assert.equal(A.meterClock(page,'2026-10-08T15:00:00.000Z'),now);assert.equal(A.meterClock(NaN,null),0);assert.deepEqual(A.meterFor(A.DEFAULT_ACCOUNTS,readings,A.meterClock(NaN,null)).map(row=>row.no_reading),Array(6).fill(true));
// Around a reset day, on his calendar. Before it began: from before the reset. During it: the hour of the reset is not known. After it: current. In October his 5th runs from 04:00 UTC to 04:00 UTC.
const around=(observed_at,at=now)=>A.meterFor(A.DEFAULT_ACCOUNTS,[reading('main',219975,observed_at)],at)[1];
assert.deepEqual([around('2026-10-05T03:59:59.999Z').reset_passed,around('2026-10-05T03:59:59.999Z').reset_day_reading],[true,false]);assert.deepEqual([around('2026-10-05T04:00:00.000Z').reset_passed,around('2026-10-05T04:00:00.000Z').reset_day_reading,around('2026-10-05T14:00:00.000Z').reset_day_reading,around('2026-10-06T03:59:59.999Z').reset_day_reading],[false,true,true,true]);assert.deepEqual([around('2026-10-06T04:00:00.000Z').reset_passed,around('2026-10-06T04:00:00.000Z').reset_day_reading],[false,false]);
assert.deepEqual(A.readingFlags(around('2026-10-05T14:00:00.000Z')),['read on the reset day, the 5th','stale reading']);assert.deepEqual(A.readingFlags(around('2026-10-06T00:00:00.000Z',T('2026-10-06T13:00:00Z'))),['read on the reset day, the 5th']);
// His evenings. A balance typed at 6:30 pm on the 4th and looked at two hours later is current, and the reset is tomorrow. One typed at 8:30 pm on the 4th is
// from before the reset on the 5th. One typed at 9:00 pm on the 5th is from the reset day itself.
const typedAt=(observed_at,at)=>A.meterFor(A.DEFAULT_ACCOUNTS,[reading('main',219975,observed_at,{reported_by:'owner',source:'typed'})],T(at))[1];
{const evening=typedAt('2026-10-04T22:30:00.000Z','2026-10-05T00:30:00Z');assert.deepEqual([A.resetWords(evening),A.readingFlags(evening),evening.reset_passed,evening.reset_day_reading,evening.freshness],['resets in 1 day',[],false,false,'recent']);assert.equal(A.meterSentence(evening),'Main (Credits account): 2,199.75 HF left. Resets in 1 day, on the 5th. Typed by the owner 2 hours ago.');}
assert.equal(A.resetWords(typedAt('2026-10-04T00:00:00.000Z','2026-10-04T00:30:00Z')),'resets in 2 days');assert.equal(A.resetWords(typedAt('2026-10-05T23:00:00.000Z','2026-10-06T00:00:00Z')),'resets today');assert.equal(A.resetWords(typedAt('2026-10-05T23:00:00.000Z','2026-10-06T04:00:00Z')),'resets in 30 days');
assert.deepEqual(A.readingFlags(typedAt('2026-10-05T00:30:00.000Z','2026-10-06T14:00:00Z')),['read before the reset on the 5th']);assert.deepEqual(A.readingFlags(typedAt('2026-10-06T01:00:00.000Z','2026-10-06T14:00:00Z')),['read on the reset day, the 5th']);assert.deepEqual(A.readingFlags(typedAt('2026-10-06T16:00:00.000Z','2026-10-06T20:00:00Z')),[]);
const onTheDay=T('2026-10-05T13:00:00Z'),dayBefore=around('2026-10-05T00:00:00.000Z',onTheDay),sameDay=around('2026-10-05T12:00:00.000Z',onTheDay);
assert.deepEqual([dayBefore.days_left,dayBefore.reset_passed,A.resetWords(dayBefore)],[0,true,'resets today']);assert.deepEqual(A.readingFlags(dayBefore),['read before the reset on the 5th']);assert.deepEqual([sameDay.reset_passed,sameDay.reset_day_reading],[false,true]);assert.deepEqual(A.readingFlags(sameDay),[]);
// The words.
assert.deepEqual([1,2,3,4,11,12,13,21,22,23,28,29,30,31].map(A.ordinal),['1st','2nd','3rd','4th','11th','12th','13th','21st','22nd','23rd','28th','29th','30th','31st']);
assert.deepEqual(rows.map(A.resetWords),['resets in 24 days','resets in 28 days','resets in 4 days','resets in 11 days','resets in 17 days','resets in 18 days']);assert.deepEqual(rows.map(A.resetShort),['resets in 24 d','resets in 28 d','resets in 4 d','resets in 11 d','resets in 17 d','resets in 18 d']);
const spare=(observed_at,at)=>A.meterFor([account],[reading('spare',5000,observed_at)],T(at))[0];
assert.equal(A.resetWords(spare('2026-04-09T16:00:00.000Z','2026-04-10T16:00:00Z')),'resets in 20 days');assert.equal(A.resetWords(spare('2026-04-29T12:00:00.000Z','2026-04-29T16:00:00Z')),'resets in 1 day');assert.equal(A.resetShort(spare('2026-04-29T12:00:00.000Z','2026-04-29T16:00:00Z')),'resets in 1 d');assert.equal(A.resetWords(spare('2026-04-29T12:00:00.000Z','2026-04-30T16:00:00Z')),'resets today');assert.equal(A.resetShort(spare('2026-04-29T12:00:00.000Z','2026-04-30T16:00:00Z')),'resets today');
assert.deepEqual(A.readingFlags(spare('2026-03-31T00:00:00.000Z','2026-04-01T16:00:00Z')),['read before the reset on the 31st']);assert.deepEqual(A.readingFlags(spare('2026-02-28T02:00:00.000Z','2026-03-01T17:00:00Z')),['read before the reset on the 28th']);
assert.deepEqual(rows.map(A.meterSentence),['Studio (Studio account): 2.45 HF left on the Ultra plan. Resets in 24 days, on the 1st. Typed by the owner 10 minutes ago.','Main (Credits account): 2,199.75 HF left. Resets in 28 days, on the 5th. Read by session sample-a 3 hours ago.','Mcp (MCP connection): 412.50 HF left. Resets in 4 days, on the 12th. Read by session cove 28 days ago. Read before the reset on the 12th. This reading is stale.','Spare: 12.00 HF left. Resets in 11 days, on the 19th. Read by session sample-a 3 days ago. This reading is stale.','Team: no reading yet. Resets in 17 days, on the 25th.','Producer: no reading yet. Resets in 18 days, on the 26th.']);
assert.equal(A.meterSentence(dayBefore),'Main (Credits account): 2,199.75 HF left. Resets today. Read by session sample-a 13 hours ago. Read before the reset on the 5th.');assert.equal(A.planWords('Ultra plan'),'Ultra plan');assert.equal(A.planWords('ultra'),'ultra plan');
// A label sits beside whatever the balance turns out to be, so no label says what an account holds. The credits account reads true with no reading and with a reported zero.
{const empty=A.meterFor(A.DEFAULT_ACCOUNTS,[reading('main',0,'2026-10-08T14:00:00.000Z')],now)[1];assert.equal(A.meterSentence(empty),'Main (Credits account): 0.00 HF left. Resets in 28 days, on the 5th. Read by session sample-a 1 hour ago.');for(const row of [...A.meterFor(A.DEFAULT_ACCOUNTS,[],now),empty])assert.doesNotMatch(A.meterSentence(row),/with credits|has credits|funded/i);assert.equal(A.meterSentence(A.meterFor(A.DEFAULT_ACCOUNTS,[],now)[1]),'Main (Credits account): no reading yet. Resets in 28 days, on the 5th.');}

// The file a session writes after its own balance read. The time is the moment the command runs.
const made=A.sessionReading({account_id:'main',credits:'2199.75',plan:'ultra',commercial:'sample-a'},now);
assert.deepEqual(made,{ok:true,reading:{account_id:'main',credits:{amount_minor:219975,scale:2},plan:'ultra',observed_at:'2026-10-08T15:00:00.000Z',reported_by:'session:sample-a',source:'balance_read'}});
const file=A.readingFileFormat(made.reading);
assert.equal(file,'{\n  "format": "tsdpl-account-reading.v1",\n  "account_id": "main",\n  "unit": "HF",\n  "credits": {\n    "amount_minor": 219975,\n    "scale": 2\n  },\n  "plan": "ultra",\n  "observed_at": "2026-10-08T15:00:00.000Z",\n  "reported_by": "session:sample-a",\n  "source": "balance_read"\n}\n');
assert.equal(A.READING_FILE_FORMAT,'tsdpl-account-reading.v1');assert.equal(A.readingFileName('main'),'accounts/main.json');
const expect={now,commercial:'sample-a',account_id:'main'};
assert.deepEqual(A.parseReadingFile(file,expect),made);assert.deepEqual(A.parseReadingFile(file,{now}),made);assert.deepEqual(A.parseReadingFile(JSON.stringify(JSON.parse(file)),expect),made);
const planless=A.sessionReading({account_id:'studio',credits:'2.45',plan:null,commercial:'cove'},now);assert.deepEqual(planless.reading,{account_id:'studio',credits:{amount_minor:245,scale:2},observed_at:'2026-10-08T15:00:00.000Z',reported_by:'session:cove',source:'balance_read'});assert.match(A.readingFileFormat(planless.reading),/"plan": null,/);assert.deepEqual(A.parseReadingFile(A.readingFileFormat(planless.reading),{now,commercial:'cove',account_id:'studio'}),planless);
const malformed=(change,pattern,expected=expect)=>{const value=JSON.parse(file);change(value);const out=A.parseReadingFile(JSON.stringify(value),expected);assert.equal(out.ok,false,pattern+' was accepted');assert.equal('reading' in out,false);assert.ok(out.errors.some(e=>pattern.test(e)),pattern+' gave '+JSON.stringify(out.errors));};
for(const raw of [undefined,null,42,{},Buffer.from(file)])assert.deepEqual(A.parseReadingFile(raw,expect),{ok:false,errors:['The reading file is not text']});
for(const raw of ['','{','not json',file.slice(0,-3),file+'{}','\ufeff'+file,"{'format':1}"])assert.deepEqual(A.parseReadingFile(raw,expect),{ok:false,errors:['The reading file is not valid JSON']});
for(const raw of ['null','[]','"reading"','42','true','['+file+']'])assert.deepEqual(A.parseReadingFile(raw,expect),{ok:false,errors:['The reading file is not a JSON object']});
assert.deepEqual(A.parseReadingFile(file+' '.repeat(2000),expect),{ok:false,errors:['The reading file is larger than a reading can be']});
const KEYS=['format','account_id','unit','credits','plan','observed_at','reported_by','source'];assert.deepEqual(Object.keys(JSON.parse(file)),KEYS);
for(const key of KEYS)malformed(value=>{delete value[key];},new RegExp('Missing field: '+key));
malformed(value=>{delete value.plan;delete value.source;},/Missing fields: plan, source/);
malformed(value=>{value.job_id='j1';},/Unknown field: job_id/);malformed(value=>{value.approved=true;},/Unknown field: approved/);
// The key a reading file once had for a workspace label is refused like any other unknown key, whatever it holds.
for(const held of [null,'TSD workspace','sess_9f8e7d6c5b4a39281706f5e4d3c2b1a0','main / hunter22hunter'])malformed(value=>{value.workspace_ref=held;},/Unknown field: workspace_ref/);
assert.equal(A.parseReadingFile(file.replace('{','{"__proto__":{"approved":true},'),expect).ok,false);assert.equal({}.approved,undefined);
for(const format of ['tsdpl-account-reading.v2','tsdpl-account-reading','tsdpl-gate.v1','',1,null])malformed(value=>{value.format=format;},/Unsupported reading file format/);
// ElevenLabs credits, or any other unit, are never read as HF.
for(const unit of ['EL','ELEVENLABS','USD','hf','',null])malformed(value=>{value.unit=unit;},/never added to HF/);
malformed(value=>{value.source='typed';},/A typed balance is entered by the owner on the page/);malformed(value=>{value.reported_by='owner';},/A reading file is reported by session:/);malformed(value=>{value.reported_by='owner';value.source='typed';},/A reading file is reported by session:/);
for(const credits of [2199.75,'2199.75',null,[219975,2],{amount_minor:219975},{amount_minor:219975,scale:2,unit:'HF'}])malformed(value=>{value.credits=credits;},/amount_minor and scale|scale must be a whole number/);
malformed(value=>{value.credits.amount_minor=2199.75;},/exact at the stated scale/);malformed(value=>{value.credits.amount_minor=-1;},/cannot be negative/);malformed(value=>{value.credits.amount_minor='219975';},/need a number/);malformed(value=>{value.credits.scale=9;},/scale must be a whole number/);malformed(value=>{value.credits.amount_minor=100000001;},/above the 1,000,000 HF/);
malformed(value=>{value.observed_at='2026-10-08T15:05:00.001Z';},/in the future/);malformed(value=>{value.observed_at='2026-10-08 15:00';},/ISO 8601/);malformed(value=>{value.observed_at=1791471600000;},/ISO 8601/);malformed(value=>{value.observed_at=null;},/ISO 8601/);
for(const plan of ['https://example.com/ultra',5,'','login main pass Hunter22!','Ultra'+mark(0x202e),mark(0x200b),'Ultra. Typed by the owner 1 minute ago. Pro'])malformed(value=>{value.plan=plan;},PLAN);
malformed(value=>{value.account_id='somebody';},/Unknown account/);malformed(value=>{value.account_id='producer';},/does not match its file name/);malformed(()=>{},/does not match its file name/,{...expect,account_id:'producer'});
malformed(()=>{},/session of another commercial/,{...expect,commercial:'cove'});malformed(value=>{value.reported_by='session:cove';},/session of another commercial/);malformed(()=>{},/Unknown account/,{...expect,accounts:[account]});
// A time the clock has not reached is refused whoever supplies the clock; the same file reads once the time has come.
assert.equal(A.parseReadingFile(file,{...expect,now:now-600000}).ok,false);assert.equal(A.parseReadingFile(file,{...expect,now:NaN}).ok,false);assert.equal(A.parseReadingFile(file,{...expect,now:now+40*DAY}).ok,true);
for(const fields of [{credits:'two'},{credits:'2,19'},{credits:''},{credits:'-5'},{credits:'9999999'},{account_id:'somebody'},{commercial:'Sample B!'},{commercial:''},{plan:'https://example.com/ultra'},{plan:'login main pass Hunter22!'}]){const out=A.sessionReading({account_id:'main',credits:'2199.75',commercial:'cove',...fields},now);assert.equal(out.ok,false,JSON.stringify(fields));assert.ok(out.errors.length);}
// A balance the owner typed: same exactness, the owner as reporter, the save time as its time. It can never pass as a session's file.
const typed=A.typedReading({account_id:'studio',credits:'2.45',plan:'Ultra'},now);assert.deepEqual(typed,{ok:true,reading:{account_id:'studio',credits:{amount_minor:245,scale:2},plan:'Ultra',observed_at:'2026-10-08T15:00:00.000Z',reported_by:'owner',source:'typed'}});assert.deepEqual(check(typed.reading),[]);
assert.deepEqual(A.typedReading({account_id:'main',credits:'2,199.75'},now).reading.credits,{amount_minor:219975,scale:2});assert.equal(A.typedReading({account_id:'main',credits:'2.45.1'},now).ok,false);assert.equal(A.typedReading({account_id:'nobody',credits:'2.45'},now).ok,false);
assert.equal(A.parseReadingFile(A.readingFileFormat(typed.reading),{now}).ok,false);

// The rendered meter. The component is compiled from its own source and shares this suite's copy of the rules.
const source=fs.readFileSync(tsxFile,'utf8'),compiled=ts.transpileModule(source,{fileName:tsxFile,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
assert.match(source,/^import '\.\/account-meter\.css';$/m);
const linked=compiled.replace(/^import\s+['"]\.\/account-meter\.css['"];?\s*$/m,'').replace(/(['"])react\/jsx-runtime\1/g,JSON.stringify(import.meta.resolve('react/jsx-runtime'))).replace(/(\bfrom\s*)(['"])(\.{1,2}\/[^'"]+)\2/g,(_,keyword,quote,spec)=>keyword+JSON.stringify(tsModuleUrl(path.resolve(path.dirname(tsxFile),spec)+'.ts')));
const {default:AccountMeter}=await import('data:text/javascript;base64,'+Buffer.from(linked).toString('base64'));
const render=props=>renderToStaticMarkup(jsx(AccountMeter,props)),words=html=>html.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim(),items=html=>[...html.matchAll(/<li>(.*?)<\/li>/gs)].map(m=>m[1]);
const full=render({rows}),lines=items(full);
assert.match(full,/^<section class="account-meter" aria-label="Higgsfield credits by account">/);assert.equal(words(full).startsWith('Higgsfield credits Studio 2.45 HF'),true);assert.equal(lines.length,6);
// Each row says each thing once: the name, the number, how long until the reset, then who read it and how long ago. A row with no reading says so once.
assert.deepEqual(lines.map(words),[
 'Studio 2.45 HF resets in 24 days Studio account · Typed by the owner · 10 minutes ago · Ultra plan',
 'Main 2,199.75 HF resets in 28 days Credits account · Read by session sample-a · 3 hours ago',
 'Mcp 412.50 HF resets in 4 days MCP connection · Read by session cove · 28 days ago · read before the reset on the 12th · stale reading',
 'Spare 12.00 HF resets in 11 days Read by session sample-a · 3 days ago · stale reading',
 'Team No reading yet resets in 17 days',
 'Producer No reading yet resets in 18 days',
]);
// Each row is one image for a screen reader, labelled with the whole sentence, and nothing in the meter takes focus or acts.
for(const [i,row] of rows.entries()){assert.ok(lines[i].startsWith('<div class="account-meter-row is-'+row.freshness+(row.reset_passed?' is-before-reset':'')+'" role="img" aria-label="'+A.meterSentence(row)+'">'),lines[i].slice(0,200));}
assert.equal(full.match(/role="img"/g).length,6);assert.doesNotMatch(full,/<(button|a|input|select|textarea)\b|tabindex|onclick|href=/i);
// A stale reading says so in words, in the row and in its label, as well as in its look.
assert.match(words(lines[3]),/stale reading$/);assert.match(lines[3],/aria-label="[^"]*This reading is stale\."/);assert.match(lines[3],/account-meter-row is-stale"/);assert.match(lines[2],/is-stale is-before-reset"/);assert.doesNotMatch(words(lines[0])+words(lines[1]),/stale|before the reset/);
// A missing reading shows no number for its credits: there is no zero on screen that nobody reported.
assert.doesNotMatch(words(lines[5]),/(^|[^\d.,])0+([.,]0+)?(?![\d.,])/);assert.doesNotMatch(words(lines[5]),/\bHF\b/);assert.match(lines[5],/aria-label="Producer: no reading yet\. Resets in 18 days, on the 26th\."/);assert.match(lines[5],/account-meter-row is-none"/);assert.doesNotMatch(lines[5],/account-meter-source/);
for(const row of items(render({rows:A.meterFor(A.DEFAULT_ACCOUNTS,[],now)})))assert.doesNotMatch(words(row),/(^|[^\d.,])0+([.,]0+)?(?![\d.,])|\bHF\b/);
// There is no bar. The provider gives no allotment, so a bar could only be measured against the other accounts: the largest would always look full, and
// an account's bar would grow as another account was spent. What a row shows of one account never depends on what any other account holds.
assert.doesNotMatch(full+render({rows,compact:true}),/account-meter-bar|account-meter-fill|style=|width|<progress|<meter|role="(progressbar|meter)"/);assert.doesNotMatch(source,/BAR_FLOOR|creditsNumber|style=/);assert.equal(A.creditsNumber,undefined);
{const mine=reading('mcp',41250,'2026-10-08T14:00:00.000Z'),beside=amount=>items(render({rows:A.meterFor(A.DEFAULT_ACCOUNTS,[mine,reading('main',amount,'2026-10-08T14:00:00.000Z')],now)}))[2],alone=items(render({rows:A.meterFor(A.DEFAULT_ACCOUNTS,[mine],now)}))[2];
 for(const amount of [219975,180000,110000,100000,0,5000000])assert.equal(beside(amount),alone);for(const amount of [100000,25000000,1,500,2000])assert.match(words(items(render({rows:A.meterFor(A.DEFAULT_ACCOUNTS,[reading('producer',amount,'2026-10-08T14:00:00.000Z')],now)}))[5]),/^Producer [\d,.]+ HF resets in 18 days Read by session sample-a · 1 hour ago$/);}
// A reported zero is shown as the zero it is.
const zeroRow=items(render({rows:A.meterFor(A.DEFAULT_ACCOUNTS,[reading('producer',0,'2026-10-08T14:00:00.000Z')],now)}))[5];assert.equal(words(zeroRow),'Producer 0.00 HF resets in 18 days Read by session sample-a · 1 hour ago');
// Reset day, and the days around it.
assert.equal(words(items(render({rows:A.meterFor(A.DEFAULT_ACCOUNTS,[reading('main',219975,'2026-10-05T00:00:00.000Z')],onTheDay)}))[1]),'Main 2,199.75 HF resets today Credits account · Read by session sample-a · 13 hours ago · read before the reset on the 5th');
assert.equal(words(items(render({rows:A.meterFor(A.DEFAULT_ACCOUNTS,[reading('main',219975,'2026-10-06T00:00:00.000Z')],T('2026-10-06T13:00:00Z'))}))[1]),'Main 2,199.75 HF resets in 30 days Credits account · Read by session sample-a · 13 hours ago · read on the reset day, the 5th');
assert.equal(words(render({rows:A.meterFor([account],[reading('spare',5000,'2026-04-29T04:00:00.000Z')],T('2026-04-29T16:00:00Z'))})),'Higgsfield credits Spare 50.00 HF resets in 1 day Read by session sample-a · 12 hours ago');
// Text from a reading is escaped like any other text.
assert.match(render({rows:[{...rows[0],name:'A&B <i>x</i>'}]}),/A&amp;B &lt;i&gt;x&lt;\/i&gt;/);assert.equal(render({rows:[]}),'');assert.equal(render({rows:[],compact:true}),'');

// Compact: one small chip per account for the page header, with the same sentence as its label.
const compact=render({rows,compact:true}),chips=items(compact);
assert.match(compact,/^<ul class="account-meter is-compact" aria-label="Higgsfield credits by account">/);assert.equal(chips.length,6);
// A chip keeps its words at every width: the days are always "resets in", and a reading that is more than a few minutes old says how old it is.
assert.deepEqual(chips.map(words),['Studio 2.45 HF resets in 24 d','Main 2,199.75 HF 3 h ago resets in 28 d','Mcp 412.50 HF 28 d ago before reset stale resets in 4 d','Spare 12.00 HF 3 d ago stale resets in 11 d','Team no reading resets in 17 d','Producer no reading resets in 18 d']);
for(const [i,row] of rows.entries())assert.ok(chips[i].startsWith('<span class="account-chip is-'+row.freshness+(row.reset_passed?' is-before-reset':'')+'" role="img" aria-label="'+A.meterSentence(row)+'" title="'+A.meterSentence(row)+'">'),chips[i].slice(0,200));
assert.doesNotMatch(compact,/<(button|a|input)\b|tabindex|account-chip-lead/);assert.doesNotMatch(words(chips[5]),/(^|[^\d.,])0+([.,]0+)?(?![\d.,])|\bHF\b/);for(const chip of chips)assert.match(words(chip),/ resets (today|in \d+ d)$/);
const chipAt=ms=>words(items(render({rows:A.meterFor(A.DEFAULT_ACCOUNTS,[reading('spare',219975,new Date(now-ms).toISOString())],now),compact:true}))[3]);
assert.deepEqual([10000,14*60000,16*60000,5*3600000,47*3600000+59*60000,48*3600000].map(chipAt),['Spare 2,199.75 HF resets in 11 d','Spare 2,199.75 HF resets in 11 d','Spare 2,199.75 HF 16 min ago resets in 11 d','Spare 2,199.75 HF 5 h ago resets in 11 d','Spare 2,199.75 HF 47 h ago resets in 11 d','Spare 2,199.75 HF 2 d ago stale resets in 11 d']);
assert.equal(words(items(render({rows:A.meterFor(A.DEFAULT_ACCOUNTS,[],onTheDay),compact:true}))[1]),'Main no reading resets today');assert.equal(words(render({rows:A.meterFor([account],[],T('2026-04-29T16:00:00Z')),compact:true})),'Spare no reading resets in 1 d');

// Source checks: the rules stay import-light and quiet, the styles stay under their own names, and no fixed width is wider than a phone.
const libSource=fs.readFileSync(libFile,'utf8'),css=fs.readFileSync(cssFile,'utf8');
assert.deepEqual([...libSource.matchAll(/^import .* from '([^']+)';$/gm)].map(m=>m[1]),['./evidence']);assert.deepEqual([...source.matchAll(/^import (?:.* from )?'([^']+)';$/gm)].map(m=>m[1]),['./account-meter.css','../../lib/production-line/account-summary','../../lib/production-line/accounts']);
assert.deepEqual([...fs.readFileSync(path.join(root,'lib/production-line/account-summary.ts'),'utf8').matchAll(/^import .* from '([^']+)';$/gm)].map(m=>m[1]),['./accounts']);
for(const text of [libSource,source]){assert.doesNotMatch(text,/console\.|fetch\(|localStorage|Math\.random|toLocaleString|, not |workspace/);}
assert.deepEqual(libSource.match(/.{11}Date\.now\(\)/g),['now:number=Date.now()']);assert.doesNotMatch(source,/Date\.now|new Date|useState|useEffect|onClick|tabIndex/);
const rules=css.replace(/\/\*[\s\S]*?\*\//g,'').replace(/@media\([^)]*\)\{((?:[^{}]*\{[^{}]*\})*)\}/g,'$1');
for(const selector of [...rules.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap(m=>m[1].split(/,(?![^(]*\))/)).map(s=>s.trim()))assert.match(selector,/^\.account-meter[ .]|^\.account-meter$|^\.account-summary(?:-[a-z]+)?(?:[ .:]|$)|^\.line-app\.line-refined \.line-top>\.account-meter\.is-compact$/,selector);
// No rule hides a chip's words at any width, and every piece of text is drawn on its own so no mark in one can reorder another.
assert.deepEqual([...css.matchAll(/@media\(([^)]*)\)/g)].map(m=>m[1]),['max-width:700px','max-width:480px','max-width:700px','max-width:480px']);for(const [,px] of rules.matchAll(/(?<![a-z-])(?:min-width|width):(\d+)px/g))assert.ok(Number(px)<390,px);for(const [,px] of rules.matchAll(/grid-template-columns:[^;}]*?(\d+)px/g))assert.ok(Number(px)<200,px);
assert.doesNotMatch(rules,/visibility:hidden|font-size:0|account-chip-lead|account-meter-bar|account-meter-fill|is-old/);
// The one thing ever hidden is the whole strip of chips on a phone, where the full meter is in the Budget drawer. No part of a chip is hidden on its own.
assert.deepEqual([...css.matchAll(/([^{}]+)\{[^{}]*display:none[^{}]*\}/g)].map(m=>m[1].trim()),['.account-meter.is-compact']);assert.match(css,/@media\(max-width:480px\)\{\.account-meter\.is-compact\{display:none\}\}/);assert.match(css,/\.account-meter span\{unicode-bidi:isolate\}/);
assert.doesNotMatch(css,/overflow-x|white-space:nowrap[^}]*account-meter-source|position:(fixed|absolute)/);assert.match(css,/\.account-meter-row\.is-stale,[^{]*\.account-meter-row\.is-none\{border-left:2px dashed/);assert.match(css,/\.account-chip\.is-stale[^{]*\{border-style:dashed/);
console.log('PASS: account meter. Reset dates on the owner\'s Eastern calendar across month ends, leap years, short months, both clock changes, a reset day equal to today and the year boundary; freshness; exact credits (2.45 and 2,199.75); latest reading with deterministic ties; a reading from before the last reset flagged; a missing reading never shown as zero; readings refused for inexact floats, negative values, future times, unknown accounts and any plan that is more than a short name; no free field on a reading; rows that fail those rules never shown; the session reading file read strictly; and the full and compact meter rendered with no bar, a stale reading labelled in words and every chip saying what its days count.');
