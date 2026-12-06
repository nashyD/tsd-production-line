// The spending cap rule a session's check applies, alone. Pure and local: no server, no files. The cap is the owner's credit limit for a wave, and the
// session's check is the only place it is applied, so the check counts with the quote what the folder has already committed and the gate cannot know yet.
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const {mayProduce,mayOffer,readGateFile}=await importTs(path.join(path.dirname(fileURLToPath(import.meta.url)),'../lib/production-line/gate.ts'));
const T0=Date.parse('2026-10-08T12:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),H=c=>c.repeat(64),LONG_AGO=iso(T0-3600000),PROJECT='sample-a',reasons=new Set();
// A commercial at review with two shots. Both references and the music are open; everything above them was approved an hour ago.
let IDS=false;
function hand(){
 const step=(id,title,role,depends_on,state,more={})=>({id,title,role,shot_id:null,depends_on,state,reasons:[],tier:null,historic:false,withdrawn:false,awaiting_decision:false,current:null,approved_sha256:null,approved_at:null,approved_draft_sha256:null,decisions:[],notes:[],...more});
 // A decision is named by the Site's own id for it wherever this tree's strict reader takes one, so the fixture stays a gate file under either reading.
 const ok=(id,title,role,deps,h)=>step(id,title,role,deps,'approved',{current:{version_id:'v-'+id,number:1,sha256:H(h),name:id+'.bin'},approved_sha256:H(h),approved_at:LONG_AGO,decisions:[{...(IDS?{id:'00000000-0000-4000-8000-0000000000'+h+h}:{}),decision:'approved',scopes:['all'],note:'',at:LONG_AGO}]});
 const shot=id=>[step(id+':reference','Shot '+id+' · photographic reference','reference',['animatic'],'ready',{shot_id:id}),step(id+':clip','Shot '+id+' · native clip','clip',[id+':reference','voice'],'locked',{shot_id:id})];
 return {format:'tsdpl-gate.v1',project_id:PROJECT,stage:'review',review_since:iso(T0-7200000),line_revision:41,plan_version:3,server_time:iso(T0-10000),marks:[],steps:[ok('script','Script','script',[],'a'),ok('scene','3D scene & camera paths','scene',['script'],'b'),ok('voice','Early voice proof','voice',['script'],'c'),ok('animatic','Full animatic','animatic',['script','scene','voice'],'d'),...shot('one'),...shot('two'),step('music','Music & mix proof','music',['script'],'ready'),ok('endcard','End card','endcard',['script'],'f'),step('final','Full cut · final review','final',['animatic','one:clip','two:clip','music','endcard'],'locked')],checked_at:iso(T0-5000),read_at:iso(T0-10000),answers:[]};
}
IDS=!!readGateFile({...hand(),steps:hand().steps.map(s=>({...s,decisions:s.decisions.map(d=>({id:'00000000-0000-4000-8000-000000000001',...d}))}))});
const amount=(credits,scale=2)=>({amount_minor:Math.round(credits*10**scale),scale});
// One active cap as the gate lists it: the three figures agree, as the strict reader demands.
const cap=(steps,limit,spent=0,more={})=>({id:'cap-'+(steps==='all'?'all':steps.join('+')),steps,cap:{...amount(limit),unit:'HF'},attempts:null,words:'The first wave',set_at:LONG_AGO,spent:amount(spent),remaining:amount(Math.max(0,limit-spent)),attempts_used:0,...more});
const under=(...caps)=>{const gate=hand();return {...gate,steps:gate.steps.map(s=>caps.some(c=>c.steps==='all'||c.steps.includes(s.id))?{...s,capped:true}:s),allocations:caps};};
const ask=(more={})=>({quote:2.75,send:[],now:T0,project_id:PROJECT,...more});
function check(gate,step,more,code){
 assert.ok(readGateFile(gate),'The fixture is not a gate file the strict reader takes');const out=mayProduce(gate,step,ask(more));
 assert.equal(out.code,code,out.verdict_line);assert.equal(out.ok,code==='pass');assert.ok(!/[\r\n]/.test(out.verdict_line));reasons.add(out.reason);return out;
}

// 1. With nothing committed the rule is what it was: the quote against what remains, and a paid job against the attempts left.
{
 const wave=under(cap('all',3));
 assert.equal(check(wave,'one:reference',{},'pass').reason,'Open for one job of 2.75 credits.');check(wave,'one:reference',{quote:3},'pass');
 assert.equal(check(wave,'one:reference',{quote:3.01},'over_cap').reason,'This job is quoted at 3.01 credits and 3 HF remain of the 3 HF the owner allowed for "The first wave". Ask him before spending more.');
 for(const committed of [undefined,[]])assert.equal(check(under(cap('all',3,2.75)),'two:reference',{committed},'over_cap').reason,'This job is quoted at 2.75 credits and 0.25 HF remain of the 3 HF the owner allowed for "The first wave". Ask him before spending more.');
 assert.equal(check(under(cap('all',30,0,{attempts:1,attempts_used:1})),'one:reference',{},'over_cap').reason,'The one attempt the owner allowed for "The first wave" is used. Ask him before making another.');
 assert.equal(check(under(cap('all',30,0,{attempts:2,attempts_used:2})),'one:reference',{},'over_cap').reason,'All 2 attempts the owner allowed for "The first wave" are used. Ask him before making another.');
 check(hand(),'one:reference',{quote:11.99},'pass');
 console.log('PASS: with nothing committed a quote is measured against what remains and a paid job against the attempts left, in the sentences the rule has always used');
}

// 2. CAP-1. A cap of 3 HF with one attempt gives one pass. What the folder has already committed is counted with the quote, at every step the cap covers.
{
 const wave=under(cap('all',3,0,{attempts:1})),first=[{step:'one:reference',credits:2.75}];
 check(wave,'one:reference',{},'pass');
 // The pass just given at one step is counted at the next, and at the same step when a retake is asked for.
 const second=check(wave,'two:reference',{committed:first},'over_cap');
 assert.equal(second.reason,'This job is quoted at 2.75 credits, and 2.75 HF already has a pass or is on its way to the owner under this cap. Together that is more than the 3 HF that remain of the 3 HF the owner allowed for "The first wave". Ask him before spending more.');
 assert.match(second.verdict_line,/^check two:reference · gate revision 41 · verified \S+ · refused \(over_cap\) · This job is quoted at 2\.75 credits, and 2\.75 HF already has a pass /);
 check(wave,'one:reference',{committed:first},'over_cap');check(wave,'music',{committed:first,quote:.26},'over_cap');
 // Credits fit and the one attempt is taken: the attempts sentence says where it went.
 assert.equal(check(wave,'two:reference',{committed:first,quote:.25},'over_cap').reason,'The one attempt the owner allowed for "The first wave" is taken: 0 reported and 1 with a pass or on its way to him. Ask him before making another.');
 assert.equal(check(under(cap('all',30,2.75,{attempts:3,attempts_used:1})),'music',{quote:1,committed:[...first,{step:'two:reference',credits:2.75}]},'over_cap').reason,'All 3 attempts the owner allowed for "The first wave" are taken: 1 reported and 2 with a pass or on their way to him. Ask him before making another.');
 check(under(cap('all',30,2.75,{attempts:3,attempts_used:1})),'music',{quote:1,committed:first},'pass');
 // With no attempts limit the sum alone decides, to the millionth of a credit and with no drift from adding fractions.
 const open=under(cap('all',3));
 check(open,'two:reference',{committed:first,quote:.25},'pass');check(open,'two:reference',{committed:first,quote:.250001},'over_cap');
 check(under(cap('all',1)),'music',{quote:.7,committed:[{step:'one:reference',credits:.1},{step:'two:reference',credits:.2}]},'pass');check(under(cap('all',1)),'music',{quote:.700001,committed:[{step:'one:reference',credits:.1},{step:'two:reference',credits:.2}]},'over_cap');
 // Eight stills checked before any is generated: the wave stops where the cap does.
 const stills=n=>Array.from({length:n},()=>({step:'one:reference',credits:2.75}));check(under(cap('all',22)),'two:reference',{committed:stills(7)},'pass');check(under(cap('all',22)),'two:reference',{committed:stills(8)},'over_cap');
 // After the file is placed and the gate is read again the job is in what was spent, and the folder no longer lists it: nothing is counted twice.
 const placed=under(cap('all',3,2.75));check(placed,'two:reference',{quote:.25},'pass');check(placed,'two:reference',{quote:.26},'over_cap');
 console.log('PASS: a cap of 3 HF with one attempt gives one pass: a pass already given and a file on its way are counted with the quote at every step the cap covers, toward the credits and toward the attempts, exactly');
}

// 3. Only what a cap covers counts under it, and each cap is measured alone.
{
 const one=cap(['one:reference'],3),first=[{step:'one:reference',credits:2.75}];
 // A cap over one step is not touched by a pass at another, and a step the cap does not name is not held by it.
 check(under(one),'one:reference',{committed:[{step:'two:reference',credits:2.75},{step:'music',credits:9}]},'pass');check(under(one),'two:reference',{committed:first},'pass');check(under(one),'one:reference',{committed:first},'over_cap');
 // A step cap and a cap over everything: the tighter one for what it covers, the wide one for everything.
 const both=under(one,{...cap('all',10),words:'The whole film'});
 assert.match(check(both,'one:reference',{quote:1,committed:first},'over_cap').reason,/the 3 HF that remain of the 3 HF the owner allowed for "The first wave"/);
 check(both,'two:reference',{quote:7.25,committed:first},'pass');assert.match(check(both,'two:reference',{quote:7.26,committed:first},'over_cap').reason,/the 10 HF that remain of the 10 HF the owner allowed for "The whole film"/);
 // A step the commercial no longer has is still counted under a cap over everything: the credits were committed while it stood.
 check(under(cap('all',3)),'two:reference',{committed:[{step:'gone:reference',credits:2.75}]},'over_cap');
 console.log('PASS: a pass or a file at a step counts only under the caps that cover that step, and under two caps each is measured with its own share');
}

// 4. A job that costs nothing is never stopped by a cap, and a committed amount of nothing uses no attempt.
{
 const spent=under(cap('all',3,3,{attempts:1,attempts_used:1})),much=[{step:'one:reference',credits:500}];
 check(spent,'two:reference',{quote:0},'pass');check(spent,'two:reference',{quote:0,committed:much},'pass');check(spent,'two:reference',{quote:0,committed:[{step:'one:reference',credits:null}]},'pass');
 check(under(cap('all',3,0,{attempts:1})),'two:reference',{quote:1,committed:[{step:'one:reference',credits:0},{step:'music',credits:0}]},'pass');
 console.log('PASS: a job that costs nothing passes whatever is committed, and free work already on its way uses no attempt');
}

// 5. CAP-2. A quote carries its unit. A cap is counted in HF and measures only a quote in HF.
{
 const wave=under(cap('all',30));
 assert.equal(check(wave,'music',{quote:800,fresh:true},'over_cap').reason,'This job is quoted at 800 credits and 30 HF remain of the 30 HF the owner allowed for "The first wave". Ask him before spending more.');
 check(wave,'music',{quote:800,unit:'HF',fresh:true},'over_cap');check(wave,'music',{quote:800,unit:'ELEVENLABS',fresh:true},'pass');check(wave,'music',{quote:11,unit:'ELEVENLABS'},'pass');
 // The other rules still stand for a quote in another unit: a large job needs a fresh read, and nothing committed is counted against it.
 check(wave,'music',{quote:800,unit:'ELEVENLABS'},'needs_fresh');check(under(cap('all',3,3,{attempts:1,attempts_used:1})),'music',{quote:5,unit:'ELEVENLABS',committed:[{step:'one:reference',credits:2.75}]},'pass');
 for(const unit of ['hf','Hf','','E','ELEVEN LABS','X'.repeat(21),'1HF',7,null,['HF']])assert.equal(check(wave,'music',{quote:1,unit},'locked').reason,'Name the unit of the quote in capitals, such as HF or ELEVENLABS.');
 check(hand(),'music',{quote:1,unit:'hf'},'locked');
 console.log('PASS: a quote in another provider\'s credits is never measured against a cap in HF, a bare quote is in HF as before, and a unit that is not one is refused');
}

// 6. What cannot be read never opens work. A list that is not one, an entry with no step, an amount below nothing or not a number: refused.
{
 const wave=under(cap('all',30));
 for(const committed of ['none',{},7,null,[null],['one:reference'],[{credits:1}],[{step:7,credits:1}],Array.from({length:4001},()=>({step:'music',credits:0}))])assert.equal(check(wave,'one:reference',{committed},'locked').reason,'What this folder has already committed could not be read as a list of steps and credits.');
 for(const credits of [null,undefined,'2.75',-1,NaN,Infinity,{}]){
  const out=check(wave,'one:reference',{committed:[{step:'two:reference',credits}]},'pass_used');
  assert.equal(out.reason,'What this folder already has a pass for or has on its way at two:reference could not be read. Offer the file the last job there made, which clears the record. With nothing to offer, stop and tell the owner. Until then nothing can be counted under the cap he set for "The first wave".');
 }
 // An amount that cannot be read at a step the cap does not cover holds nothing under it.
 check(under(cap(['one:reference'],30)),'one:reference',{committed:[{step:'two:reference',credits:null}]},'pass');
 // An amount too large to count is over every cap, and a step id from a file is printed as plain text.
 check(wave,'one:reference',{quote:1,committed:[{step:'music',credits:1e300}]},'over_cap');
 const sly=check(wave,'one:reference',{committed:[{step:'two'+String.fromCharCode(0x202e,27)+'[2J:reference',credits:null}]},'pass_used');assert.doesNotMatch(sly.verdict_line,/[\p{Cc}\p{Cf}]/u);
 // His words come last in each sentence, so the longest words a cap can carry never push what the session has to do off the end of the line.
 for(const committed of [[{step:'x'.repeat(100)+':reference',credits:null}],[{step:'two:reference',credits:2.75}]]){const long=mayProduce(under({...cap('all',3,0,{attempts:1}),words:'w'.repeat(300)}),'one:reference',ask({committed}));assert.match(long.verdict_line,/(stop and tell the owner\. Until then|Together that is more than the 3 HF that remain)/);assert.ok(long.verdict_line.includes('w'.repeat(40)));}
 console.log('PASS: a committed list that cannot be read, or an amount that cannot be counted at a step the cap covers, refuses the check');
}

// 6b. A paid file that was refused and not offered again is still a job that was paid for. The folder hands it over marked as refused, it is counted like
// any other commitment, toward the credits and the attempts, and the sentence says what it is so the session knows what clears it.
{
 const wave=under(cap('all',3,0)),refused=[{step:'one:reference',credits:2.75,refused:true}],both=[{step:'music',credits:.25},...refused];
 assert.equal(check(wave,'two:reference',{committed:refused},'over_cap').reason,'This job is quoted at 2.75 credits, and under this cap 2.75 HF was paid for a file that was refused. Together that is more than the 3 HF that remain of the 3 HF the owner allowed for "The first wave". Ask him before spending more.');
 assert.equal(check(wave,'two:reference',{committed:both,quote:.01},'over_cap').reason,'This job is quoted at 0.01 credits, and 0.25 HF already has a pass or is on its way to the owner under this cap, and 2.75 HF was paid for a file that was refused. Together that is more than the 3 HF that remain of the 3 HF the owner allowed for "The first wave". Ask him before spending more.');
 check(wave,'two:reference',{committed:refused,quote:.25},'pass');check(wave,'two:reference',{committed:refused,quote:0},'pass');check(under(cap(['two:reference'],3)),'two:reference',{committed:refused},'pass');
 // It takes an attempt like any paid job, and the sentence counts it apart.
 assert.equal(check(under(cap('all',30,0,{attempts:1})),'two:reference',{committed:refused,quote:1},'over_cap').reason,'The one attempt the owner allowed for "The first wave" is taken: 0 reported and 1 paid for a file that was refused. Ask him before making another.');
 assert.equal(check(under(cap('all',30,2.75,{attempts:3,attempts_used:1})),'two:reference',{committed:both,quote:1},'over_cap').reason,'All 3 attempts the owner allowed for "The first wave" are taken: 1 reported, 1 with a pass or on its way to him and 1 paid for a file that was refused. Ask him before making another.');
 // With the longest words a cap can carry, the longest of these sentences still ends with what the session has to do.
 for(const committed of [refused,both]){const long=mayProduce(under({...cap('all',3,0,{attempts:1}),words:'w'.repeat(300)}),'two:reference',ask({committed,quote:.25}));assert.match(long.verdict_line,/Ask him before (spending more|making another)\.$/);reasons.add(long.reason);}
 assert.match(mayProduce(under({...cap('all',3),words:'w'.repeat(300)}),'two:reference',ask({committed:[{step:'music',credits:9999.25},{step:'one:reference',credits:9999.75,refused:true}],quote:9999.75})).verdict_line,/Ask him before spending more\.$/);
 // The mark is true or it is nothing: any other value reads as a pass or a file on its way, which counts the same amount.
 for(const mark of [false,undefined,null,'yes',1])assert.match(check(wave,'two:reference',{committed:[{step:'one:reference',credits:2.75,refused:mark}]},'over_cap').reason,/already has a pass or is on its way to the owner under this cap\. Together/);
 console.log('PASS: a paid file that was refused and not offered again is counted toward the credits and the attempts like any commitment, and the sentence names it');
}

// 7. The cap rule changes nothing else. A step that is not open stays closed whatever is committed, an offer never reads any of it, and with no cap it is not read at all.
{
 const wave=under(cap('all',30)),junk='not a list';
 check(wave,'one:clip',{tier:'draft',committed:junk},'locked');check(wave,'script',{committed:junk},'locked');check({...wave,stage:'intake'},'music',{committed:junk},'wrong_stage');
 const offered=mayOffer(wave,'one:reference',{sha256:H('9'),now:T0,project_id:PROJECT,committed:junk,unit:'hf'});assert.equal(offered.code,'pass',offered.verdict_line);
 // With no cap over the step there is nothing to add up, so the amounts are never looked at.
 check(hand(),'one:reference',{committed:[{step:'two:reference',credits:null},{step:'music',credits:1e300}]},'pass');check(under(cap(['music'],1)),'one:reference',{committed:[{step:'music',credits:500}]},'pass');
 // His words are printed as plain text on one line.
 const rlo=String.fromCharCode(0x202e),named=check(under({...cap('all',3),words:'The'+rlo+' wave'}),'two:reference',{committed:[{step:'one:reference',credits:2.75}]},'over_cap');assert.match(named.reason,/the owner allowed for "The wave"\. Ask him/);
 console.log('PASS: the cap rule comes after the step\'s own rules, never stops an offer and reads nothing when no cap covers the step');
}

// 8. Plain words.
for(const text of reasons)assert.doesNotMatch(text,/, not |, rather than /i,text);
console.log('PASS: '+reasons.size+' distinct sentences from the cap rule and the rules around it read as plain sentences');
