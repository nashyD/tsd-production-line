// Lessons: standing rules in the owner's own words, the answers a session owes them, and what reaches a commercial's gate. Pure and local: no server, no files.
// A lesson approves nothing and refuses nothing. Keeping, revising or retiring one changes the gate of no commercial that has not turned its lessons on.
import assert from 'node:assert/strict';
import {libs,world,T0,iso,clone} from './fixtures/wave2/world.mjs';
import {read,FIXTURES} from './fixtures/wave2/build.mjs';
const L=await libs(),{gate:G,lessons:Le,candidates:K}=L,{LESSON_LIMITS,LESSON_FAMILIES,familiesFor,familyOf,foldLessons,gateLessons,validateAnswers,unanswered,lessonChecks}=Le;
const at=minutes=>iso(T0+minutes*60000),uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const add=(n,more={})=>({id:'req-add-'+n,project_id:'cove',kind:'add',lesson_id:uuid(n),number:n,words:'Lesson '+n+' in his own words',rule:null,scope:'all',family:'picture',from_ref:'note:'+uuid(900+n),created_at:at(n),...more});
const revise=(n,minutes,more={})=>({id:'req-revise-'+n+'-'+minutes,project_id:'cove',kind:'revise',lesson_id:uuid(n),number:null,words:null,rule:null,scope:null,family:null,from_ref:null,created_at:at(minutes),...more});
const retire=(n,minutes)=>({id:'req-retire-'+n,project_id:'cove',kind:'retire',lesson_id:uuid(n),number:null,words:null,rule:null,scope:null,family:null,from_ref:null,created_at:at(minutes)});

// 1. Which lessons a card or a file answers.
{
 assert.deepEqual(LESSON_LIMITS,{words:600,rule:140,all:16,per_commercial:8,sent:24,how:100,answers:24,from:200});assert.deepEqual([...LESSON_FAMILIES],['picture','sound','words','any']);
 const table={card:['picture','any'],reference:['picture','any'],scene:['picture','any'],animatic:['picture','any'],endcard:['picture','any'],clip:['picture','sound','any'],final:['picture','sound','any'],voice:['sound','any'],music:['sound','any'],script:['words','any']};
 for(const [role,families] of Object.entries(table))assert.deepEqual(familiesFor(role),families,role);
 assert.deepEqual(Object.fromEntries(Object.keys(table).map(role=>[role,familyOf(role)])),{card:'picture',reference:'picture',scene:'picture',animatic:'picture',endcard:'picture',clip:'any',final:'any',voice:'sound',music:'sound',script:'words'});
 for(const role of Object.keys(table))assert.ok(familiesFor(role).includes('any')&&familiesFor(role).includes(familyOf(role)),'a lesson kept at a step applies at that step');
 console.log('PASS: a card, a still, the scene, the animatic and the end card answer picture and any; a clip and the full cut answer picture, sound and any; voice and music answer sound and any; the script answers words and any; and a lesson kept from a note starts in the family of its step');
}

// 2. The lessons as they stand, folded from the rows.
{
 assert.deepEqual(foldLessons([]),[]);for(const none of [null,undefined,'x',{}])assert.deepEqual(foldLessons(none),[]);
 const rows=[add(1),add(2,{scope:'cove',family:'sound',from_ref:null}),add(3,{rule:'Camera side as scripted'})];
 assert.deepEqual(foldLessons(rows),[{id:uuid(1),n:1,words:'Lesson 1 in his own words',rule:null,scope:'all',family:'picture',from:'note:'+uuid(901),created_at:at(1),revised_at:null,retired_at:null},{id:uuid(2),n:2,words:'Lesson 2 in his own words',rule:null,scope:'cove',family:'sound',from:null,created_at:at(2),revised_at:null,retired_at:null},{id:uuid(3),n:3,words:'Lesson 3 in his own words',rule:'Camera side as scripted',scope:'all',family:'picture',from:'note:'+uuid(903),created_at:at(3),revised_at:null,retired_at:null}]);
 // His words are kept as typed, at their full length, and never cut.
 const long='é'.repeat(600);assert.equal(foldLessons([add(1,{words:long})])[0].words,long);assert.deepEqual(foldLessons([add(1,{words:'x'.repeat(601)})]),[]);
 // A revise row changes only what it carries: a column left null stays, and a rule of no characters takes the shorter line away.
 const revised=foldLessons([...rows,revise(1,10,{rule:'Shorter'}),revise(2,11,{scope:'all'}),revise(3,12,{family:'any'}),revise(3,13,{rule:''})]);
 assert.deepEqual(revised.map(l=>[l.n,l.rule,l.scope,l.family,l.revised_at]),[[1,'Shorter','all','picture',at(10)],[2,null,'all','sound',at(11)],[3,null,'all','any',at(13)]]);assert.equal(revised[0].words,'Lesson 1 in his own words','a revise never touches his words');
 assert.deepEqual(foldLessons([...rows,revise(1,10,{rule:'x'.repeat(141)})])[0].rule,null,'a rule line over 140 characters is not taken');assert.equal(foldLessons([...rows,revise(1,10,{family:'smell'})])[0].family,'picture');
 // Retire lands once, and nothing after it changes the lesson.
 const retired=foldLessons([...rows,retire(2,20),retire(2,25),revise(2,30,{rule:'Too late'})]);assert.deepEqual(retired.map(l=>[l.n,l.retired_at,l.rule]),[[1,null,null],[2,at(20),null],[3,null,'Camera side as scripted']]);
 // Rows are folded in the order they were written, whatever order they are handed over in.
 const shuffled=[retire(2,20),revise(1,10,{rule:'Shorter'}),add(3,{rule:'Camera side as scripted'}),add(1),revise(1,15,{rule:'Shorter still'}),add(2,{scope:'cove',family:'sound'})];assert.deepEqual(foldLessons(shuffled).map(l=>[l.n,l.rule,l.retired_at]),[[1,'Shorter still',null],[2,null,at(20)],[3,'Camera side as scripted',null]]);
 // What cannot be read is passed over: a second add for a lesson, a revise or retire of a lesson that was never added, and rows with no time, id, number, words or scope.
 const noise=[add(1,{words:'A second add under the same lesson id'}),revise(9,5,{rule:'for nobody'}),retire(9,6),{...add(4),created_at:'yesterday'},{...add(5),lesson_id:''},{...add(6),number:0},{...add(7),words:''},{...add(8),scope:''},{...add(9),kind:'adopt'},null,'row',42];
 assert.deepEqual(foldLessons([...rows,...noise]),foldLessons(rows));assert.equal(foldLessons([add(1,{family:'smell'})])[0].family,'any','a family that cannot be read applies everywhere');
 const frozen=JSON.stringify(rows);foldLessons(rows);assert.equal(JSON.stringify(rows),frozen);
 console.log('PASS: add, revise and retire rows fold into the lessons as they stand: his words kept as typed and never cut, a revise changing only what it carries, a retire landing once with nothing after it taken, rows folded in the order they were written, and a row that cannot be read passed over');
}

// 3. What one commercial's session is sent.
{
 const folded=foldLessons([add(1),add(2,{scope:'cove'}),add(3,{scope:'sampleA',rule:'For the other commercial'}),add(4,{rule:'Short line'}),add(5),retire(5,30),revise(1,40,{family:'any'})]);
 assert.deepEqual(gateLessons(folded,'cove'),[{n:1,id:uuid(1),text:'Lesson 1 in his own words',family:'any',since:at(40)},{n:2,id:uuid(2),text:'Lesson 2 in his own words',family:'picture',since:at(2)},{n:4,id:uuid(4),text:'Short line',family:'picture',since:at(4)}]);
 assert.deepEqual(gateLessons(folded,'sampleA').map(l=>[l.n,l.text]),[[1,'Lesson 1 in his own words'],[3,'For the other commercial'],[4,'Short line']]);assert.deepEqual(gateLessons(folded,'pilot').map(l=>l.n),[1,4]);
 assert.ok(gateLessons(folded,'cove').every(l=>Object.keys(l).join()==='n,id,text,family,since'),'no scope, no source and none of his longer words ride along');
 // At most 16 for every commercial and 8 for this one: 24 in all, the lowest numbers first.
 const many=foldLessons([...Array.from({length:20},(_,i)=>add(i+1)),...Array.from({length:12},(_,i)=>add(i+21,{scope:'cove'})),...Array.from({length:12},(_,i)=>add(i+41,{scope:'sampleA'}))]);
 const sent=gateLessons(many,'cove');assert.equal(sent.length,24);assert.deepEqual(sent.map(l=>l.n),[...Array.from({length:16},(_,i)=>i+1),...Array.from({length:8},(_,i)=>i+21)]);assert.equal(gateLessons(many,'pilot').length,16);
 // What cannot be read is passed over, and a scope called "all" is never mistaken for a commercial of that name.
 for(const none of [undefined,null,'x',{},42])assert.deepEqual(gateLessons(none,'cove'),[]);
 const odd=[...folded,{...folded[0],id:''},{...folded[0],n:1.5},{...folded[0],n:77,words:''},{...folded[0],n:78,family:'smell'},{...folded[0],n:79,created_at:'never'},{...folded[0],n:80,words:'x'.repeat(601)},null];assert.deepEqual(gateLessons(odd,'cove'),gateLessons(folded,'cove'));
 assert.deepEqual(gateLessons([{...folded[1],scope:'all'},{...folded[0],n:9,id:uuid(9),scope:'all-saints'}],'all').map(l=>l.n),[2]);
 assert.equal(gateLessons([{...folded[0]},{...folded[0],id:uuid(50)}],'cove').length,1,'one number is one lesson');
 console.log('PASS: a session is sent the active lessons for every commercial and for its own, the rule line where he wrote one and his words otherwise, at most 16 and 8, lowest number first, and never a lesson of another commercial, a retired one or one that cannot be read');
}

// 4. The answers a session writes.
{
 const good={followed:[{n:1,how:'camera on her left, as scripted'}],not_followed:[{n:2,how:'the chair cannot be hidden in a wide'}],na:[3]};
 for(const where of ['card','pass']){assert.deepEqual(validateAnswers(good,where),{answers:good,errors:[]});assert.match(validateAnswers({...good,card:[4]},where).errors[0],/^lessons: name only followed, not_followed, na$/);}
 assert.deepEqual(validateAnswers({...good,card:[4,5]},'candidate'),{answers:{...good,card:[4,5]},errors:[]});assert.match(validateAnswers(good,'candidate').errors[0],/^lessons: missing card$/);
 assert.deepEqual(validateAnswers({followed:[],not_followed:[],na:[]},'card').answers,{followed:[],not_followed:[],na:[]});
 const bad=(raw,pattern,where='card')=>{const out=validateAnswers(raw,where);assert.equal(out.answers,null);assert.ok(out.errors.some(e=>pattern.test(e)),JSON.stringify(out.errors));};
 bad({...good,na:[1]},/answer each lesson once/);bad({...good,card:[3]},/lessons\.card\.0: answer each lesson once/,'candidate');bad({followed:[{n:1,how:'a'},{n:1,how:'b'}],not_followed:[],na:[]},/answer each lesson once/);
 bad({followed:[{n:1,how:'x'.repeat(101)}],not_followed:[],na:[]},/^lessons\.followed\.0\.how: use 1 to 100/);bad({followed:[{n:1,how:''}],not_followed:[],na:[]},/followed\.0\.how/);assert.ok(validateAnswers({followed:[{n:1,how:'é'.repeat(100)}],not_followed:[],na:[]},'card').answers);
 for(const how of ['<b>yes</b>','see https://example.com/a','two\nlines',' padded','as in /Users/someone/notes.txt'])bad({followed:[],not_followed:[{n:1,how}],na:[]},/not_followed\.0\.how/);
 for(const n of [0,-1,1.5,'1',null,1e7])bad({followed:[],not_followed:[],na:[n]},/use the number of a lesson/);
 bad({followed:[{n:1}],not_followed:[],na:[]},/use the lesson number and how/);bad({followed:[{n:1,how:'a',also:1}],not_followed:[],na:[]},/use the lesson number and how/);bad({followed:'all',not_followed:[],na:[]},/followed: use a list/);
 for(const raw of [null,[],'x',7])bad(raw,/^lessons: use an object$/);
 assert.ok(validateAnswers({followed:[],not_followed:[],na:Array.from({length:24},(_,i)=>i+1)},'pass').answers);bad({followed:[],not_followed:[],na:Array.from({length:25},(_,i)=>i+1)},/answer at most 24 lessons/);bad({followed:[],not_followed:[],na:Array.from({length:20},(_,i)=>i+1),card:Array.from({length:5},(_,i)=>i+30)},/answer at most 24 lessons/,'candidate');
 console.log('PASS: answers are three lists on a card and at a check, with a fourth on a file naming what its card answers; a lesson is answered once across them; how is one plain line of at most 100 characters; and at most 24 lessons are answered');
}

// 5. Which lessons are still unanswered, and what the page draws.
{
 const lessons=[{n:1,id:uuid(1),text:'Camera side as scripted',family:'picture',since:at(1)},{n:2,id:uuid(2),text:'No music under the first line',family:'sound',since:at(2)},{n:3,id:uuid(3),text:'Her name is spelled Sample B',family:'words',since:at(3)},{n:4,id:uuid(4),text:'Nothing that reads as stock',family:'any',since:at(4)},{n:5,id:uuid(5),text:'Keep the window behind her',family:'picture',since:at(50)}];
 const none={followed:[],not_followed:[],na:[]},ns=list=>list.map(l=>l.n);
 assert.deepEqual(ns(unanswered(lessons,familiesFor('card'))),[1,4,5]);assert.deepEqual(ns(unanswered(lessons,familiesFor('clip'))),[1,2,4,5]);assert.deepEqual(ns(unanswered(lessons,familiesFor('music'))),[2,4]);assert.deepEqual(ns(unanswered(lessons,familiesFor('script'))),[3,4]);
 assert.deepEqual(ns(unanswered(lessons,familiesFor('reference'),none,null,undefined)),[1,4,5]);
 // Any of the three answers speaks to a lesson: not followed is an answer, and so is "does not apply".
 const card={followed:[{n:1,how:'on her left'}],not_followed:[{n:4,how:'the plant is a stock plant'}],na:[]};assert.deepEqual(ns(unanswered(lessons,familiesFor('card'),card)),[5]);assert.deepEqual(ns(unanswered(lessons,familiesFor('card'),card,{followed:[],not_followed:[],na:[5]})),[]);
 // At a check the lessons the approved card answers need no second answer, and one newer than the card is answered on the check.
 assert.deepEqual(ns(unanswered(lessons,familiesFor('reference'),{followed:[{n:5,how:'window kept'}],not_followed:[],na:[]},card)),[]);
 // On a file, the card list names the lessons its card answers.
 assert.deepEqual(ns(unanswered(lessons,familiesFor('reference'),{followed:[{n:5,how:'window kept'}],not_followed:[],na:[],card:[1,4]})),[]);assert.deepEqual(ns(unanswered(lessons,familiesFor('clip'),{...none,card:[1,4]})),[2,5]);
 assert.deepEqual(unanswered([],familiesFor('clip')),[]);assert.deepEqual(unanswered(lessons,[]),[]);
 // The page: each lesson that applies with the session's answer, a gap as a gap, and a lesson that came after the file said as that.
 const checks=lessonChecks(lessons,familiesFor('reference'),{followed:[{n:1,how:'on her left'}],not_followed:[],na:[]},{followed:[{n:1,how:'card said left'}],not_followed:[{n:4,how:'the plant is a stock plant'}],na:[]},at(30));
 assert.deepEqual(checks,[{n:1,text:'Camera side as scripted',state:'followed',how:'on her left'},{n:4,text:'Nothing that reads as stock',state:'not_followed',how:'the plant is a stock plant'},{n:5,text:'Keep the window behind her',state:'added_later',how:null}]);
 assert.deepEqual(lessonChecks(lessons,familiesFor('reference'),null,null,at(60)).map(c=>c.state),['no_answer','no_answer','no_answer'],'a gap is drawn as a gap');
 assert.deepEqual(lessonChecks(lessons,familiesFor('clip'),{followed:[],not_followed:[],na:[2]},undefined,at(60)).map(c=>[c.n,c.state]),[[1,'no_answer'],[2,'na'],[4,'no_answer'],[5,'no_answer']]);
 assert.equal(lessonChecks(lessons,familiesFor('reference'),null,null,at(50))[2].state,'no_answer','a lesson of the same instant is not later');assert.equal(lessonChecks(lessons,familiesFor('reference'),null,null,null)[2].state,'no_answer','with no time for the file nothing is called later');
 assert.equal(lessonChecks(lessons,familiesFor('reference'),{followed:[{n:5,how:'answered all the same'}],not_followed:[],na:[]},null,at(30))[2].state,'followed','an answer stands whenever the lesson was added');
 console.log('PASS: the unanswered lessons are those of the step\'s families that no answer speaks to, with the card\'s answers and a file\'s card list standing in; and the page gets one line for each lesson that applies: followed, not followed, does not apply, no answer, or added after the file was made');
}

// 6. Lessons and gates.
{
 const lesson=(n,more={})=>({id:uuid(n),n,words:'Lesson '+n+' in his own words',rule:null,scope:'all',family:'picture',from:null,created_at:at(n),revised_at:null,retired_at:null,...more});
 // On the three lines in flight: with lessons not sent to the session, no lesson kept, revised or retired changes one byte of the gate.
 for(const name of FIXTURES){const snapshot=read(name+'.snapshot.json'),golden=JSON.stringify(G.gateFor(snapshot,snapshot.server_time));for(const lessons of [[],[lesson(1)],[lesson(1,{rule:'Shorter',revised_at:at(9)})],[lesson(1,{retired_at:at(9)})],Array.from({length:30},(_,i)=>lesson(i+1)),null,'x'])assert.equal(JSON.stringify(G.gateFor({...snapshot,lessons},snapshot.server_time)),golden,name);}
 const w=world(L,{project:'cove'});w.early();const level=g=>JSON.stringify({...g,line_revision:0,server_time:''}),plain=level(w.gate());
 w.lessons=[lesson(1),lesson(2,{scope:'sampleA'}),lesson(3,{scope:'cove',rule:'Short line',family:'sound'}),lesson(4,{retired_at:at(20)})];assert.equal(level(w.gate()),plain,'the rule is off');
 // With the rule on, the lessons in scope are in this commercial's gate at the next read, and no other key moves.
 w.rule({lessons:{on:true}});let gate=w.gate();
 assert.deepEqual(gate.lessons,[{n:1,id:uuid(1),text:'Lesson 1 in his own words',family:'picture',since:at(1)},{n:3,id:uuid(3),text:'Short line',family:'sound',since:at(3)}]);assert.deepEqual(gate.rules,{lessons:{since:w.line.rules.lessons.set_at}});assert.ok(G.readGate(gate));
 const without=clone(gate);delete without.lessons;delete without.rules;assert.equal(level(without),plain);
 assert.ok(!JSON.stringify(gate).includes('Lesson 3 in his own words'),'where he wrote a rule line his longer words are not sent');
 const other=world(L,{project:'sampleA'});other.early();other.lessons=[lesson(1),lesson(2,{scope:'sampleA'}),lesson(3,{scope:'cove'})];other.rule({lessons:{on:true}});assert.deepEqual(other.gate().lessons.map(l=>l.n),[1,2]);
 // With the rule on and no lesson in scope the key is absent, and the gate reads.
 w.lessons=[lesson(2,{scope:'sampleA'}),lesson(4,{retired_at:at(20)})];gate=w.gate();assert.ok(!('lessons' in gate)&&'rules' in gate&&G.readGate(gate));w.lessons=undefined;assert.ok(!('lessons' in w.gate()));w.lessons='broken';assert.ok(!('lessons' in w.gate())&&G.readGate(w.gate()),'a lessons list that cannot be read locks nothing');
 // The reader takes the list only with the rule on, non-empty, each number and id once, and each lesson in its one form.
 w.lessons=Array.from({length:30},(_,i)=>lesson(i+1,{scope:i<20?'all':'cove'}));gate=w.gate();assert.equal(gate.lessons.length,24);assert.ok(G.readGate(gate));
 for(const [what,change] of Object.entries({'lessons with the rule off':g=>{delete g.rules;},'an empty list':g=>{g.lessons=[];},'a number twice':g=>{g.lessons[1].n=g.lessons[0].n;},'an id twice':g=>{g.lessons[1].id=g.lessons[0].id;},'25 lessons':g=>{g.lessons.push({...g.lessons[0],n:99,id:uuid(99)});},'words over 600':g=>{g.lessons[0].text='x'.repeat(601);},'no words':g=>{g.lessons[0].text='';},'an unknown family':g=>{g.lessons[0].family='smell';},'no time':g=>{g.lessons[0].since='';},'an extra key':g=>{g.lessons[0].scope='all';},'a list that is not one':g=>{g.lessons={};}})){const g=clone(gate);change(g);assert.equal(G.readGate(g),null,'the reader took '+what);}
 // Nothing about a lesson opens or locks work, at a check or at the Site.
 const asked=w.ask(),with24=G.mayProduce(w.file(),'w1:reference',asked);w.lessons=[];const with0=G.mayProduce(w.file(),'w1:reference',asked);assert.deepEqual([with24.code,with0.code],['pass','pass']);
 const cand={via:'relay',produced_by:'session',tier:null,inputs:[],job:w.job(),unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null},offered={sha256:'a'.repeat(64),review_since:iso(T0-8*3600000)};
 assert.deepEqual(K.candidateRefusals(w.line,'w1:reference',cand,w.statuses(),offered),[],'a file with no answer at all is placed');assert.deepEqual(K.candidateRefusals(w.line,'w1:reference',{...cand,claims:{lessons:{followed:[],not_followed:[{n:1,how:'could not'}],na:[],card:[]}}},w.statuses(),offered),[],'and so is one that says a lesson was not followed');
 console.log('PASS: on the three lines in flight no lesson kept, revised or retired changes a byte of the gate while lessons are not sent there; with the rule on the lessons in scope are in that commercial\'s gate and absent from another\'s, as the rule line where he wrote one; the reader takes the list only in a consistent form; and no lesson, answered or not, opens, locks or refuses anything');
}
