// The standing rules of one commercial, the likeness gate, versions kept beside a step and stills offered as options. Pure and local: no server, no files.
// Every rule is off until his own save turns it on for that commercial, a rule binds only work bought after that save, and nothing here decides anything for him.
import assert from 'node:assert/strict';
import {libs,world,T0,iso,sha,clone,HF} from './fixtures/wave2/world.mjs';
import {read} from './fixtures/wave2/build.mjs';
import {loadR19} from './fixtures/wave2/r19.mjs';
const L=await libs(),{model,gate:G,rules:R,candidates:K,spend:S,metrics:M,view:V}=L,r19=await loadR19();
const {rulesOf,rulesUnread,readRules,boundBy,cardCovers,exemptOnTurnOn,rulesAfter,rulesPreview,shownScore,fineFigure,besideOf,heldBackRounds,optionSetAt,pendingOptionsAt,stillsAtOnce,STANDING_RULES,RULE_NAMES,RULE_LIMITS,NO_SHOT_CARD}=R;
const AT='2026-10-08T12:30:00.000Z',BY='account-owner',stamp={set_at:AT,set_by:BY},sentences=new Set();
const cand=(w,more={})=>({via:'relay',produced_by:'session',tier:null,inputs:[],job:w.job(),unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,...more});
const scores=(...people)=>({likeness:{people:people.map(([name,...s])=>({name,scores:s}))}});

// 1. Reading the rules key.
{
 // Upscaled finals is the seventh, off until he turns it on; production-line-upscale holds what it does. The draft cut rule is the sixth, off for a new commercial until he turns it on; production-line-draft-cut holds what it does.
 assert.deepEqual(STANDING_RULES,{cards:false,lessons:true,likeness:{min_hundredths:800,tries:2},stills:{max:2},guard:false,draft_cut:false,upscale_finals:false});assert.deepEqual([...RULE_NAMES],['cards','lessons','likeness','stills','guard','draft_cut','upscale_finals']);
 for(const line of [{},{rules:undefined},null,undefined,'x'])assert.deepEqual([rulesOf(line),rulesUnread(line)],[null,false]);
 assert.deepEqual([rulesOf({rules:{}}),rulesUnread({rules:{}})],[null,false],'a key with no member left is no rule');
 const all={cards:{exempt:['s2'],...stamp},lessons:{...stamp},likeness:{min_hundredths:800,tries:2,...stamp},stills:{max:3,...stamp},guard:{...stamp},draft_cut:{...stamp},upscale_finals:{shots:['s1','s2'],face_shots:['s2'],...stamp}};
 // The card rule left the line on 2026-11-04: one on record is read for its form, so the record stays readable, and is left out.
 const {cards:_cards,...live}=all;assert.deepEqual(rulesOf({rules:all}),live);assert.notEqual(rulesOf({rules:all}).upscale_finals.shots,all.upscale_finals.shots,'rebuilt, never handed through');
 for(const name of RULE_NAMES)assert.deepEqual(rulesOf({rules:{[name]:all[name]}}),name==='cards'?null:{[name]:all[name]});
 assert.deepEqual(readRules({rules:{cards:all.cards}}),{rules:null,unread:false},'a card rule on record is no rule and no unreadable record');
 for(const [min,tries] of [[500,1],[1000,5]])assert.ok(rulesOf({rules:{likeness:{min_hundredths:min,tries,...stamp}}}));
 const broken=[null,[],'on',7,{cards:true},{cards:{...stamp}},{cards:{exempt:'all',...stamp}},{cards:{exempt:['a','a'],...stamp}},{cards:{exempt:Array.from({length:41},(_,i)=>'s'+i),...stamp}},{cards:{exempt:[],set_at:'never',set_by:BY}},{cards:{exempt:[],set_at:AT}},{cards:{exempt:[],set_at:AT,set_by:''}},{cards:{exempt:[],...stamp,extra:1}},
  {lessons:true},{lessons:{set_at:AT}},{likeness:{min_hundredths:499,tries:2,...stamp}},{likeness:{min_hundredths:1001,tries:2,...stamp}},{likeness:{min_hundredths:800.5,tries:2,...stamp}},{likeness:{min_hundredths:800,tries:0,...stamp}},{likeness:{min_hundredths:800,tries:6,...stamp}},{likeness:{min_hundredths:'800',tries:2,...stamp}},{likeness:{tries:2,...stamp}},
  {stills:{max:1,...stamp}},{stills:{max:4,...stamp}},{stills:{...stamp}},{guard:{set_at:AT,set_by:BY,mode:'enforce'}},{guard:null},{unknown:{...stamp}},{...all,later:{}}];
 for(const rules of broken){assert.deepEqual(readRules({rules}),{rules:null,unread:true},JSON.stringify(rules));assert.equal(rulesUnread({rules}),true);assert.equal(cardCovers({rules,shots:[{id:'s1',title:'x'}]},'s1'),false);}
 assert.deepEqual(RULE_LIMITS,{exempt:40,min_hundredths:{min:500,max:1000},tries:{min:1,max:5},set_by:200});
 // How many stills he takes at once: one until he turns stills at once on, read alike from his rules on the record and from the rules in the gate.
 for(const none of [null,undefined,{},{cards:all.cards},{stills:{}},{stills:{max:1}},{stills:{max:4}},{stills:{max:'3'}},{stills:null}])assert.equal(stillsAtOnce(none),1,JSON.stringify(none));
 assert.deepEqual([stillsAtOnce(rulesOf({rules:{stills:{max:2,...stamp}}})),stillsAtOnce(all),stillsAtOnce({stills:{max:3}}),stillsAtOnce({stills:{max:2}})],[2,3,3,2]);
 console.log('PASS: a line with no rules key has no rule; each rule is read in one strict form and rebuilt, and a card rule on record is read for its form and left out; a key with no member is no rule; and '+broken.length+' malformed keys each read as unreadable, never as a rule that is off');
}

// 2. When a rule binds a file.
{
 const before=iso(Date.parse(AT)-1),after=iso(Date.parse(AT)+1),job=(submitted_at,historic=false)=>({submitted_at,historic});
 assert.equal(boundBy(AT,job(after)),true,'a job submitted after the save');assert.equal(boundBy(AT,job(before)),false,'a job already on its way when he saved');assert.equal(boundBy(AT,job(AT)),false,'the same instant is not after');
 assert.equal(boundBy(AT,null),true,'a file with no job is bound from the save');assert.equal(boundBy(AT,undefined),true);assert.equal(boundBy(AT,job(after,true)),false,'work made before the loop is never bound');
 assert.equal(boundBy(AT,job('2026-10-08T14:30:00.001+02:00')),true,'the moment itself, whatever zone it is written in');assert.equal(boundBy(AT,job('2026-10-08T07:29:59.999-05:00')),false);
 for(const [set,submitted] of [['never',after],[AT,'soon'],['','']])assert.equal(boundBy(set,job(submitted)),true,'a time that cannot be read never lets a file past a rule');
 console.log('PASS: a rule binds a job submitted after his save and no job from before it; a file with no job is bound from the save; work made before the loop is never bound; and a time that cannot be read binds');
}

// 3. The card rule left the line on 2026-11-04: it is never turned on, and one a record from before holds covers no shot.
{
 const w=world(L,{shots:[{id:'a',title:'Shot A'},{id:'b',title:'Shot B'},{id:'c',title:'Shot C'},{id:'d',title:'Shot D'}]});w.early();
 w.put('a:reference',w.job());const b=w.put('b:reference');w.decide(b);w.put('b:clip',w.job(),{tier:'draft',inputs:[{node_id:'b:reference',sha256:b.hash}]});w.put('d:reference',w.job(),{beside:'held_back'});
 assert.deepEqual(exemptOnTurnOn(w.line,[]),['a','b','d'],'every shot whose still or clip holds any version, a version beside the step included');assert.deepEqual(exemptOnTurnOn(w.line,['b']),['a','d']);assert.deepEqual(exemptOnTurnOn(w.line,['a','b','d','c','nobody']),[]);
 assert.deepEqual(exemptOnTurnOn({shots:[],versions:[]},[]),[]);assert.deepEqual(exemptOnTurnOn(null,[]),[]);assert.deepEqual(exemptOnTurnOn(w.line,null),['a','b','d']);
 for(const id of ['a','b','c','d'])assert.equal(cardCovers(w.line,id),false,'the rule is off');
 // Turning it on is refused in one sentence, with or without shots ticked, and nothing moves.
 const refused={rules:null,changed:[],errors:['cards: '+NO_SHOT_CARD]};
 assert.deepEqual(rulesAfter(w.line,{cards:{on:true}},AT,BY),refused);assert.deepEqual(rulesAfter(w.line,{cards:{on:true,include:['b']}},AT,BY),refused);assert.deepEqual(rulesPreview(w.line,{cards:{on:true}}),[]);
 assert.throws(()=>w.rule({cards:{on:true}}),/^Error: cards: The shot card step left the line on 2026-11-04: stills are made directly and reviewed as stills, so no shot card is sent or needed$/);
 // A card rule on record from before covers nothing, binds nothing and reads as no rule at all; turning it off changes nothing.
 w.oldCardRule(['a']);assert.deepEqual([readRules(w.line),rulesUnread(w.line)],[{rules:null,unread:false},false]);for(const id of ['a','b','c','d','e'])assert.equal(cardCovers(w.line,id),false);
 assert.deepEqual(rulesAfter(w.line,{cards:{on:false}},AT,BY),{rules:null,changed:[],errors:[]});
 // His next save of another rule writes the rules as they read, without it.
 assert.deepEqual(rulesAfter(w.line,{guard:{on:true}},AT,BY),{rules:{guard:{...stamp}},changed:['guard'],errors:[]});
 const many=Array.from({length:40},(_,i)=>({id:'s'+i,title:'Shot '+i})),big={shots:many,versions:many.map(s=>({node_id:s.id+':reference'}))};assert.equal(exemptOnTurnOn(big,[]).length,40);assert.deepEqual(rulesAfter(big,{cards:{on:true}},AT,BY).errors,refused.errors);
 sentences.add(NO_SHOT_CARD+'.');
 console.log('PASS: the card rule is never turned on: the save is refused with "'+NO_SHOT_CARD+'" and changes nothing; a card rule a record from before holds is read as no rule, covers no shot and is left out at his next save');
}

// 4. One save of the form.
{
 const line={shots:[{id:'a',title:'A'},{id:'b',title:'B'}],versions:[{node_id:'a:reference'}]},save=(on,changes,at=AT)=>rulesAfter(on,changes,at,BY);
 assert.deepEqual(save(line,{}),{rules:null,changed:[],errors:[]});
 const first=save(line,{lessons:{on:true},likeness:{on:true},stills:{max:2},guard:{on:true}});
 assert.deepEqual(first,{rules:{lessons:{...stamp},likeness:{min_hundredths:800,tries:2,...stamp},stills:{max:2,...stamp},guard:{...stamp}},changed:['lessons','likeness','stills','guard'],errors:[]});
 assert.equal(line.rules,undefined,'the line it was given is not written to');
 const on={...line,rules:first.rules},LATER='2026-10-09T09:00:00.000Z';
 // The same save again changes nothing and moves no time.
 assert.deepEqual(save(on,{lessons:{on:true},likeness:{on:true,min_hundredths:800,tries:2},stills:{max:2},guard:{on:true}},LATER),{rules:first.rules,changed:[],errors:[]});
 // A row that moves takes the time of that save, and the rows left alone keep theirs.
 const moved=save(on,{likeness:{on:true,min_hundredths:850},stills:{max:3}},LATER);assert.deepEqual(moved.changed,['likeness','stills']);assert.deepEqual(moved.rules.likeness,{min_hundredths:850,tries:2,set_at:LATER,set_by:BY});assert.deepEqual(moved.rules.stills,{max:3,set_at:LATER,set_by:BY});assert.deepEqual(moved.rules.lessons,first.rules.lessons);assert.deepEqual(moved.rules.guard,first.rules.guard);
 assert.deepEqual(save(on,{likeness:{on:true,tries:3}},LATER).rules.likeness,{min_hundredths:800,tries:3,set_at:LATER,set_by:BY});
 // Off, one at a time, and with none left the key goes.
 const off=save(on,{cards:{on:false},lessons:{on:false},likeness:{on:false},stills:{max:1},guard:{on:false}},LATER);assert.deepEqual(off,{rules:null,changed:['lessons','likeness','stills','guard'],errors:[]});
 assert.deepEqual(Object.keys(save(on,{stills:{max:1}},LATER).rules),['lessons','likeness','guard']);assert.deepEqual(save(line,{stills:{max:1},guard:{on:false},cards:{on:false}}),{rules:null,changed:[],errors:[]});
 // What cannot be saved, said for the row.
 for(const [changes,pattern] of [[{likeness:{on:true,min_hundredths:499}},/^likeness: the figure is from 5\.0 to 10\.0$/],[{likeness:{on:true,min_hundredths:1001}},/^likeness/],[{likeness:{on:true,tries:6}},/^likeness: the stop is after 1 to 5 rounds$/],[{likeness:{on:true,tries:0}},/^likeness/],[{stills:{max:4}},/^stills: one, two or three at once$/],[{stills:{}},/^stills/],[{cards:{on:'yes'}},/^cards: say whether it is on$/],[{cards:{on:true,include:['nobody']}},/^cards: The shot card step left the line on 2026-11-04/],[{cards:{on:true}},/^cards: The shot card step left the line on 2026-11-04/],[{guard:{}},/^guard/],[{lessons:1},/^lessons/]]){const out=save(on,changes);assert.ok(out.errors.length===1&&pattern.test(out.errors[0]),JSON.stringify(out.errors));assert.deepEqual([out.rules,out.changed],[first.rules,[]],'a save that cannot be made changes nothing');}
 assert.match(save({...line,rules:{cards:true}},{guard:{on:true}}).errors[0],/could not be read/);assert.match(rulesAfter(line,{guard:{on:true}},'now',BY).errors[0],/its time and who made it/);assert.match(rulesAfter(line,{guard:{on:true}},AT,'').errors[0],/who made it/);
 console.log('PASS: one save turns each rule on with its standing figures and stamps it; the same save again changes nothing and moves no time; a row that moves takes the time of that save alone; with every rule off the key is gone; and a save that cannot be made, the card rule turned on among them, says why and changes nothing');
}

// 5. What he reads before he saves.
{
 const mid=read('mid.snapshot.json').line,all={lessons:{on:true},likeness:{on:true},stills:{max:2},guard:{on:true}},preview=rulesPreview(mid,all);
 assert.deepEqual(preview.map(p=>p.rule),['lessons','likeness','stills','guard']);for(const p of preview)sentences.add(p.sentence);
 assert.equal(preview[0].sentence,'Your lessons are sent to this commercial\'s session, which answers each one on every file.');
 assert.equal(preview[1].sentence,'A still or a clip the session scores under 8.0 for a real person is kept beside its step and never waits on you. After 2 rounds held back the session stops and asks you.');
 assert.equal(preview[2].sentence,'A session may put up 2 stills at once for a shot, and one tap approves the one you want.');assert.equal(preview[3].sentence,'A paid check passes only while the spend guard is on in this commercial\'s session.');
 // The card rule is no row of the preview: turning it on cannot be saved, so it has none, and turning it off changes nothing.
 assert.deepEqual(rulesPreview(mid,{cards:{on:true,include:['m3']}}),[]);assert.deepEqual(rulesPreview(mid,{...all,cards:{on:true}}),[]);assert.deepEqual(rulesPreview(mid,{cards:{on:false}}),[]);
 assert.equal(mid.rules,undefined,'the preview is worked out on a copy');
 // Only the rows that would change are said, and each way.
 const fresh={shots:[{id:'a',title:'Opening'},{id:'b',title:'Close'}],versions:[]},on={...fresh,rules:rulesAfter(fresh,all,AT,BY).rules};assert.deepEqual(rulesPreview(on,all),[]);
 const off=rulesPreview(on,{cards:{on:false},lessons:{on:false},likeness:{on:false},stills:{max:1},guard:{on:false}});assert.deepEqual(off.map(p=>p.sentence),['Your lessons are no longer sent to this commercial\'s session.','Likeness scores no longer hold a file back.','A session puts up one still at a time.','Paid work no longer needs the spend guard.']);for(const p of off)sentences.add(p.sentence);
 assert.equal(rulesPreview(on,{likeness:{on:true,min_hundredths:775,tries:1}})[0].sentence,'A still or a clip the session scores under 7.75 for a real person is kept beside its step and never waits on you. After 1 round held back the session stops and asks you.');
 assert.deepEqual(rulesPreview(on,{likeness:{on:true,tries:9}}),[],'a save that cannot be made has no preview');
 for(const s of [...sentences,...rulesPreview(fresh,all).map(p=>p.sentence)]){assert.ok(/^[A-Z].*\.$/.test(s),s);assert.ok(!/, not /.test(s)&&!/undefined|NaN|null|shot card/.test(s)||s===NO_SHOT_CARD+'.',s);}
 console.log('PASS: the preview gives one sentence for each row a save would change and none for the rest, is worked out on a copy, says each rule being turned off, and has no row for the card rule, which cannot be turned on');
}

// 6. The likeness gate on one file.
{
 const verdict=K.likenessVerdict,people=(...list)=>({people:list.map(([name,...s])=>({name,scores:s}))});
 assert.deepEqual(verdict(people(['Dr. Reed',770,770,770]),800),{ok:false,worst:{name:'Dr. Reed',mean_hundredths:770}},'7.7, 7.7 and 7.7 is 2310 against 2400');
 assert.deepEqual(verdict(people(['Dr. Reed',800,800,799]),800),{ok:false,worst:{name:'Dr. Reed',mean_hundredths:799}},'2399 is under');assert.deepEqual(verdict(people(['Dr. Reed',800,800,800]),800),{ok:true,worst:{name:'Dr. Reed',mean_hundredths:800}},'2400 passes');
 assert.equal(verdict(people(['A',1000,1000,400]),800).ok,true,'the sum is the test');assert.equal(verdict(people(['A',1000,1000,399]),800).ok,false);
 assert.deepEqual(verdict(people(['Dr. Reed',850,800,870],['Jordan',790,800,800]),800),{ok:false,worst:{name:'Jordan',mean_hundredths:796}},'two people with one under');assert.equal(verdict(people(['Dr. Reed',850,800,870],['Jordan',800,800,800]),800).ok,true);
 assert.deepEqual(verdict({none:'Hands and a cup only'},800),{ok:true,worst:null});assert.deepEqual(verdict(null,800),{ok:false,worst:null},'no block does not pass');assert.deepEqual(verdict(undefined,800),{ok:false,worst:null});
 for(const block of [{},{people:[]},{people:[{name:'A',scores:[800,800]}]},{people:[{name:'A',scores:[800,800,800,800]}]},{people:[{name:'A',scores:[800,800,8.5]}]},{people:[{name:'A',scores:[800,800,1001]}]},{people:[{name:'',scores:[900,900,900]}]},{none:''},{none:'x',people:[]},'x',[]])assert.equal(verdict(block,800).ok,false,JSON.stringify(block));
 assert.equal(verdict(people(['A',900,900,900]),NaN).ok,false);
 // The mean on screen is cut down to one decimal and never rounded up: a take that failed never reads as his figure.
 assert.deepEqual([shownScore(800),shownScore(799),shownScore(770),shownScore(1000),shownScore(796),shownScore(0)],['8.0','7.9','7.7','10.0','7.9','0.0']);
 let failed=0;for(let gate=500;gate<=1000;gate+=5)for(const short of [1,2,3,29,30])for(const split of [[0,0,0],[100,-50,-50],[-200,100,100]]){
  const base=Math.floor((3*gate-short)/3),s=[base+split[0],base+split[1],3*gate-short-2*base-split[0]-split[1]];if(s.some(x=>x<0||x>1000))continue;
  const out=verdict(people(['Dr. Reed',...s]),gate);assert.equal(out.ok,false);assert.ok(out.worst.mean_hundredths<gate);
  const words=V.likenessWords({via:'relay',claims:{likeness:people(['Dr. Reed',...s])},beside:'held_back',held:{person:'Dr. Reed',mean_hundredths:out.worst.mean_hundredths,min_hundredths:gate},job:{charge:HF(275)}},null);
  assert.equal(words.state,'under');assert.ok(Number(words.worst.mean)<gate/100,'a failed take read '+words.worst.mean+' against '+gate);if(gate%10===0)assert.notEqual(words.people[0].mean,shownScore(gate));assert.ok(!words.line.includes('reports '+shownScore(gate+9)+' for'));failed++;
 }
 assert.ok(failed>1000);
 // A figure that is not a whole tenth is written with both decimals, and so are the scores beside it: at one decimal a take at 8.04 would read as a gate of 8.05.
 assert.deepEqual([shownScore(805,true),shownScore(804,true),shownScore(1000,true),shownScore(7,true),fineFigure(805),fineFigure(800),fineFigure(NaN)],['8.05','8.04','10.00','0.07',true,false,false]);
 let odd=0;for(let gate=501;gate<1000;gate++){if(gate%10===0)continue;for(const short of [1,2,3]){
  const sum=3*gate-short,s=[Math.floor(sum/3),Math.floor(sum/3),sum-2*Math.floor(sum/3)];if(s.some(x=>x>1000))continue;const out=verdict(people(['Dr. Reed',...s]),gate);assert.equal(out.ok,false);
  const words=V.likenessWords({via:'relay',claims:{likeness:people(['Dr. Reed',...s])},beside:'held_back',held:{person:'Dr. Reed',mean_hundredths:out.worst.mean_hundredths,min_hundredths:gate},job:null},null);
  assert.equal(words.gate,(gate/100).toFixed(2));assert.notEqual(words.worst.mean,words.gate,'a take that failed at '+sum+' read as the gate of '+gate);assert.ok(Number(words.worst.mean)<Number(words.gate));assert.ok(words.line.includes('reports '+words.worst.mean+' for Dr. Reed. Your gate is '+words.gate+'.'));odd++;
 }}
 assert.ok(odd>1300);assert.equal(V.likenessWords({via:'relay',claims:{likeness:people(['Dr. Reed',850,800,870])}},{likeness:{min_hundredths:805,tries:2,...stamp}}).line,'Likeness panel, as the session reports: 8.40 (8.50 · 8.00 · 8.70). Your gate is 8.05.');
 assert.match(rulesPreview({shots:[],versions:[]},{likeness:{on:true,min_hundredths:805}})[0].sentence,/scores under 8\.05 for a real person/);assert.match(rulesPreview({shots:[],versions:[]},{likeness:{on:true,min_hundredths:850}})[0].sentence,/scores under 8\.5 for a real person/);
 // What the Site refuses over the block, only when the rule binds the file.
 const w=world(L);w.early();w.tick(60000);const early=cand(w);
 assert.deepEqual(K.likenessRefusals(w.line,'w1:reference',cand(w)),[],'the rule is off');assert.deepEqual(K.besideFor(w.line,'w1:reference',cand(w,{claims:scores(['Dr. Reed',700,700,700])})),{beside:null,held:null});
 w.rule({likeness:{on:true}});w.tick(60000);
 const missing=K.likenessRefusals(w.line,'w1:reference',cand(w));assert.equal(missing.length,1);assert.match(missing[0],/^Report the likeness panel for this file: three scores for each real person in frame, or that nobody real is in it\. Offer the same file again with the scores$/);
 assert.deepEqual(K.likenessRefusals(w.line,'w1:reference',early),[],'a job from before the switch is taken as before');assert.deepEqual(K.likenessRefusals(w.line,'w1:reference',cand(w,{job:w.job(275,{historic:true})})),[]);assert.equal(K.likenessRefusals(w.line,'w1:reference',cand(w,{job:null})).length,1);
 assert.deepEqual(K.likenessRefusals(w.line,'w1:reference',cand(w,{claims:scores(['Dr. Reed',700,700,700])})),[],'a take under the figure is not refused: it is held back');assert.deepEqual(K.likenessRefusals(w.line,'w1:reference',cand(w,{claims:{likeness:{none:'Hands only'}}})),[]);
 for(const id of ['music','endcard','script'])assert.deepEqual(K.likenessRefusals(w.line,id,cand(w)),[],'the gate is at stills and clips only');assert.equal(K.likenessRefusals(w.line,'w1:clip',cand(w,{tier:'draft'})).length,1);
 // A card he approved before 2026-11-04 that names people asks for nothing more: the shot card step left the line, so the file's own block is all that is read.
 w.oldCardRule();const card=await w.card('w1',{people:['Dr. Reed','Jordan']});w.decideCard('w1',card,'approved');w.tick(60000);
 assert.deepEqual(K.likenessRefusals(w.line,'w1:reference',cand(w,{claims:{likeness:{none:'Nobody is in frame'}}})),[]);
 assert.deepEqual(K.likenessRefusals(w.line,'w1:reference',cand(w,{claims:scores(['dr. reed',850,850,850])})),[]);
 assert.deepEqual(K.likenessRefusals(w.line,'w1:clip',cand(w,{tier:'draft',claims:scores(['Jordan',850,850,850],['Dr. Reed',810,800,800])})),[]);assert.deepEqual(K.likenessRefusals(w.line,'w2:reference',cand(w,{claims:{likeness:{none:'Nobody'}}})),[],'a shot with no approved card is taken at the session\'s word');
 // Where the file goes.
 assert.deepEqual(K.besideFor(w.line,'w1:reference',cand(w,{claims:scores(['Dr. Reed',850,800,870],['Jordan',790,800,800])})),{beside:'held_back',held:{person:'Jordan',mean_hundredths:796,min_hundredths:800}});
 assert.deepEqual(K.besideFor(w.line,'w1:reference',cand(w,{claims:scores(['Dr. Reed',850,800,870],['Jordan',800,800,800])})),{beside:null,held:null});assert.deepEqual(K.besideFor(w.line,'w1:reference',cand(w,{claims:{likeness:{none:'Nobody'}}})),{beside:null,held:null});
 assert.deepEqual(K.besideFor(w.line,'w1:reference',{...early,claims:scores(['Dr. Reed',700,700,700])}),{beside:null,held:null},'a job from before the switch is never held back');assert.deepEqual(K.besideFor(w.line,'music',cand(w,{claims:scores(['Dr. Reed',700,700,700])})),{beside:null,held:null});
 console.log('PASS: a person passes at a sum of three times his figure and not one hundredth under; the lowest sum is the one reported; nobody real passes and no block does not; over '+(failed+odd)+' failed takes the mean on screen never reads as his figure, with a figure in whole tenths and with one that is not; a missing block is refused only where the rule binds the file, and a card he approved before 2026-11-04 asks for no score; and a take under the figure is held back with the person and the figures');
}

// 7. A version beside a step: it is on record and counted, and it was never at the step.
{
 const w=world(L);w.early();w.rule({likeness:{on:true}});w.tick(60000);
 const still=w.put('w1:reference',w.job(275),{claims:scores(['Dr. Reed',850,850,850])}),pin={id:w.uuid(),node_id:'w1:reference',version_id:still.id,text:'Check the collar',blocking:false,start_ms:null,end_ms:null,x:.5,y:.5,created_by:'account-owner',created_at:w.tick(),resolved_at:null,resolved_by:null,resolution:null};w.line.notes.push(pin);
 const before={gate:clone(w.gate()),statuses:w.statuses(),bar:clone(M.barFor(w.snapshot())),current:{...w.line.current}},level=g=>({...g,line_revision:0,server_time:'',steps:g.steps.map(s=>{const x={...s};delete x.held_back;return x;})});
 const held=w.put('w1:reference',w.job(275),{beside:'held_back',held:{person:'Dr. Reed',mean_hundredths:770,min_hundredths:800},claims:scores(['Dr. Reed',770,770,770])});
 assert.equal(besideOf(w.line,held.id),'held_back');assert.equal(besideOf(w.line,still.id),null);assert.equal(besideOf(w.line,'nobody'),null);assert.equal(besideOf(null,held.id),null);
 assert.deepEqual(w.line.current,before.current,'the current version of every step is as it was');assert.deepEqual(w.statuses(),before.statuses);assert.deepEqual(level(w.gate()),level(before.gate),'the step\'s state, his notes and its current version in the gate are as they were');
 assert.equal(w.step('w1:reference').held_back,1);assert.deepEqual(clone(M.barFor(w.snapshot())),before.bar,'the bar is unchanged');assert.deepEqual([w.step('w1:reference').current.version_id,w.step('w1:reference').awaiting_decision],[still.id,true]);
 assert.equal(held.number,2);assert.equal(new Set(w.line.versions.filter(v=>v.node_id==='w1:reference').map(v=>v.number)).size,2,'numbering stays unique');
 assert.deepEqual(G.standingOf(w.line,w.node('w1:reference'),held.id).approved,false);assert.throws(()=>model.checkApproval(w.line,held,w.node('w1:reference').scopes,w.have,{}),/replaced/,'a stray tap cannot approve it');
 // Spend reads the take as not kept from the moment it is placed, and a cap counts it.
 let spend=S.spendFor(w.snapshot());assert.deepEqual(spend.by_step['w1:reference'],{spent:{amount_minor:550,scale:2},kept:{amount_minor:0,scale:2},not_kept:{amount_minor:275,scale:2},at_risk:{amount_minor:275,scale:2},bought_before_approval:{amount_minor:0,scale:2},attempts:2});
 (w.line.allocations??=[]).push({id:'cap-1',steps:['w1:reference'],cap:HF(1000),attempts:3,words:'Ten credits for shot one',set_at:iso(T0-7*3600000),set_by:BY,ended_at:null});
 spend=S.spendFor(w.snapshot());assert.deepEqual(spend.allocations[0],{id:'cap-1',cap:{amount_minor:1000,scale:2},spent:{amount_minor:550,scale:2},remaining:{amount_minor:450,scale:2},attempts_used:2});assert.deepEqual(w.gate().allocations[0].attempts_used,2);
 // The approved draft beneath a final, with a held-back draft and a held-back final in the list.
 w.decide(still);const inputs=[{node_id:'w1:reference',sha256:still.hash}],clip=w.node('w1:clip'),draftOf=()=>G.approvedDraftVersionOf(w.line,clip,w.statuses()['w1:clip'].state);
 const weak=w.put('w1:clip',w.job(1200),{tier:'draft',inputs,beside:'held_back'});assert.equal(draftOf(),null);
 const draft=w.put('w1:clip',w.job(1200),{tier:'draft',inputs});w.decide(draft);assert.deepEqual(draftOf(),{version_id:draft.id,sha256:draft.hash});
 const weakFinal=w.put('w1:clip',w.job(4800),{tier:'final',inputs:[...inputs,{node_id:'w1:clip',sha256:draft.hash}],beside:'held_back'});assert.deepEqual(draftOf(),{version_id:draft.id,sha256:draft.hash},'a held-back final leaves the approved draft current');
 const weakDraft=w.put('w1:clip',w.job(1200),{tier:'draft',inputs,beside:'held_back'});assert.deepEqual(draftOf(),{version_id:draft.id,sha256:draft.hash});
 const final=w.put('w1:clip',w.job(4800),{tier:'final',inputs:[...inputs,{node_id:'w1:clip',sha256:draft.hash}]});
 assert.deepEqual(draftOf(),{version_id:draft.id,sha256:draft.hash},'the newest draft beneath the final is the one he approved, whatever was held back between them');assert.equal(w.step('w1:clip').approved_draft_sha256,draft.hash);
 assert.equal(r19.gate.approvedDraftVersionOf(w.line,clip,w.statuses()['w1:clip'].state),null,'release 19 does not pass over the held-back draft, which is why going back is said in the rollout');
 const drafts=M.barFor(w.snapshot()).tiles.drafts.find(t=>t.shot_id==='w1');assert.deepEqual([drafts.state,drafts.version_id],['approved',draft.id],'and the bar\'s draft tile is the approved draft');
 assert.deepEqual(M.lineFigures(w.snapshot()).first_pass.find(f=>f.key==='drafts'),{key:'drafts',decided:1,approved_first:1},'a take he never saw is not a decided file');
 for(const v of [weak,weakFinal,weakDraft])assert.equal(besideOf(w.line,v.id),'held_back');assert.ok(final);
 // The Site's placement rule for his own file reads the step, and a version beside it is not in the way.
 assert.deepEqual(K.placementRefusals(w.line,'w2:reference',w.statuses()),[]);
 console.log('PASS: a take held back leaves line.current, every state, his notes in the gate and the bar as they were; it takes a version number of its own and cannot be approved by a stray tap; spend reads it as not kept and a cap counts it from the moment it is placed; and the approved draft is found beneath a final with a held-back draft and a held-back final in the list, where release 19 found none');
}

// 8. Rounds held back since his last word, and the stop.
{
 const w=world(L);w.early();w.tick(120000);const rounds=id=>heldBackRounds(w.line,id),held=(id,more={})=>w.put(id,w.job(275),{beside:'held_back',...more});
 held('w1:reference');assert.equal(rounds('w1:reference'),0,'with the rule off nothing is counted');assert.ok(!('held_back' in w.step('w1:reference')));
 w.rule({likeness:{on:true}});assert.equal(rounds('w1:reference'),0,'a take from before the rule is not a round under it');
 const check=(more={})=>G.mayProduce(w.file(),'w1:reference',w.ask(more));
 held('w1:reference');assert.equal(rounds('w1:reference'),1);assert.equal(w.step('w1:reference').held_back,1);assert.equal(check().code,'pass','one round held back is under his stop of two');
 held('w1:reference');assert.equal(rounds('w1:reference'),2);const stop=check();assert.deepEqual([stop.ok,stop.code],[false,'likeness_stop']);assert.equal(stop.reason,'The owner\'s likeness gate has held back 2 rounds at this step since he last spoke here, and he set the stop at 2. Stop and ask him before another is made. The count starts again when he decides on a take at this step, decides on the card of this shot, or changes his likeness rule.');sentences.add(stop.reason);
 assert.equal(check({quote:0}).code,'pass','a job that costs nothing is not stopped');assert.equal(G.mayOffer(w.file(),'w1:reference',{sha256:sha('f'),now:w.clock+46000,project_id:'fixture-world'}).code,'pass','and a finished file is still offered');
 assert.equal(rounds('w2:reference'),0);assert.equal(G.mayProduce(w.file(),'w2:reference',w.ask()).code,'pass','another shot is not stopped');
 // A set of options is one round, however many of its stills were held back.
 const set='11111111-1111-4111-8111-111111111111';w.rule({stills:{max:3}});w.rule({likeness:{on:true,tries:3}});assert.equal(rounds('w1:reference'),0,'a change to the rule starts the count again');
 held('w1:reference',{option:{set,lead:false}});held('w1:reference',{option:{set,lead:false}});held('w1:reference',{option:{set,lead:true}});assert.equal(rounds('w1:reference'),1);
 held('w1:reference',{option:{set:'22222222-2222-4222-8222-222222222222',lead:true}});held('w1:reference');assert.equal(rounds('w1:reference'),3);assert.equal(check().code,'likeness_stop');
 // An alternate beside the step is no round.
 w.put('w3:reference',w.job(),{beside:'alternate',option:{set,lead:false}});assert.equal(rounds('w3:reference'),0);
 // His decision on a version at the step starts the count again.
 const shown=w.put('w1:reference');assert.equal(rounds('w1:reference'),3,'putting a take up is not yet his word on it');w.decide(shown,'changes_requested','Still not him');assert.equal(rounds('w1:reference'),0);assert.ok(!('held_back' in w.step('w1:reference')));assert.equal(check().code,'pass');
 held('w1:reference');assert.equal(rounds('w1:reference'),1);
 // So does his decision on the shot's card, for the still and the clip of that shot and no other.
 const s2=w.put('w2:reference',w.job());w.decide(s2);held('w2:clip',{tier:'draft'});held('w2:clip',{tier:'draft'});held('w2:clip',{tier:'draft'});assert.equal(rounds('w2:clip'),3);assert.equal(w.step('w2:clip').held_back,3);
 assert.equal(G.mayProduce(w.file(),'w2:clip',w.ask({tier:'final',send:[{step:'w2:reference',sha256:s2.hash}]})).code,'likeness_stop');
 w.oldCardRule();const card=await w.card('w2');assert.equal(rounds('w2:clip'),3,'a card the session sent is not his word');w.decideCard('w2',card,'approved');assert.deepEqual([rounds('w2:clip'),rounds('w2:reference'),rounds('w1:reference')],[0,0,1]);
 // The gate's reader takes the count only with the rule on, only at a still or a clip, and only as a whole number of one or more.
 held('w2:clip',{tier:'draft'});const gate=w.gate();assert.ok(G.readGate(gate));
 for(const change of [g=>{delete g.rules.likeness;},g=>{g.steps.find(s=>s.id==='music').held_back=1;},g=>{g.steps.find(s=>s.id==='w2:clip').held_back=0;},g=>{g.steps.find(s=>s.id==='w2:clip').held_back=1.5;},g=>{g.steps.find(s=>s.id==='w2:clip').held_back='1';},g=>{g.rules.likeness.tries=6;},g=>{g.rules.likeness.min_hundredths=499;},g=>{g.rules.likeness.set_by='x';}]){const g=clone(gate);change(g);assert.equal(G.readGate(g),null);}
 w.rule({likeness:{on:false}});assert.ok(w.gate().steps.every(s=>!('held_back' in s)));assert.equal(rounds('w2:clip'),0);
 console.log('PASS: rounds held back are counted since his last word at the shot; a set of options is one round and an alternate is none; at his stop a paid check answers likeness_stop while a free job and an offer still pass; the count starts again after his decision on a version at the step, his decision on the shot\'s card and a change to the rule; and the reader takes the count only in a consistent form');
}

// 9. Stills as options.
{
 const w=world(L);w.early();w.rule({stills:{max:2}});w.tick(60000);const SET='33333333-3333-4333-8333-333333333333',offered=tag=>({sha256:sha('option '+tag),review_since:iso(T0-8*3600000)});
 const refusals=(id,c,tag='x')=>K.candidateRefusals(w.line,id,c,w.statuses(),offered(tag)),option=(lead,set=SET)=>({option:{set,lead}});
 assert.equal(optionSetAt(w.line,'w1:reference'),null);
 // The alternate comes first, is taken at an open step, and stands beside it: the step stays open for the lead.
 assert.deepEqual(refusals('w1:reference',cand(w,option(false))),[]);assert.deepEqual(K.besideFor(w.line,'w1:reference',cand(w,option(false))),{beside:'alternate',held:null});assert.deepEqual(K.besideFor(w.line,'w1:reference',cand(w,option(true))),{beside:null,held:null});
 const job=w.job(550),b=w.put('w1:reference',job,{beside:'alternate',...option(false)});
 assert.deepEqual([w.statuses()['w1:reference'].state,w.line.current['w1:reference']],['ready',undefined],'the step stays open');assert.deepEqual(optionSetAt(w.line,'w1:reference'),{set:SET,lead:null,alternates:[b.id]},'an option is here and its lead is not');
 assert.equal(G.mayOffer(w.file(),'w1:reference',{sha256:sha('lead'),now:w.clock+46000,project_id:'fixture-world'}).code,'pass');assert.deepEqual(refusals('w1:reference',cand(w,option(true))),[]);
 // One job that made two stills is one charge, at risk while the set waits on him.
 const a=w.put('w1:reference',job,option(true));assert.deepEqual(optionSetAt(w.line,'w1:reference'),{set:SET,lead:a.id,alternates:[b.id]});
 let spend=S.spendFor(w.snapshot());assert.deepEqual([spend.totals.spent,spend.totals.at_risk,spend.by_step['w1:reference'].attempts],[{amount_minor:550,scale:2},{amount_minor:550,scale:2},1]);
 // Two jobs, one for each still: the alternate reads at risk while its lead waits on him.
 const w2a=w.job(275),w2b=w.job(275),alt=w.put('w2:reference',w2b,{beside:'alternate',...option(false,'44444444-4444-4444-8444-444444444444')}),lead=w.put('w2:reference',w2a,option(true,'44444444-4444-4444-8444-444444444444'));
 spend=S.spendFor(w.snapshot());assert.deepEqual(spend.by_step['w2:reference'],{spent:{amount_minor:550,scale:2},kept:{amount_minor:0,scale:2},not_kept:{amount_minor:0,scale:2},at_risk:{amount_minor:550,scale:2},bought_before_approval:{amount_minor:0,scale:2},attempts:2});assert.equal(besideOf(w.line,alt.id),'alternate');
 assert.deepEqual(r19.spend.spendFor(w.snapshot()).by_step['w2:reference'].not_kept,{amount_minor:275,scale:2},'release 19 read the alternate as not kept at once');
 // A late alternate, with the lead of its set waiting: still taken, where any other file is refused.
 assert.deepEqual(refusals('w2:reference',cand(w,option(false,'44444444-4444-4444-8444-444444444444'))),[]);assert.match(refusals('w2:reference',cand(w))[0],/already holds a version waiting/);assert.match(refusals('w2:reference',cand(w,option(false,SET)))[0],/already holds a version waiting/,'an alternate of another set is an ordinary file');assert.match(refusals('w2:reference',cand(w,option(true,'44444444-4444-4444-8444-444444444444')))[0],/already holds a version waiting/,'a second lead replaces, so it waits');
 // He approves the lead: its alternate is not kept, and a late alternate of that set is still stored.
 w.decide(lead);spend=S.spendFor(w.snapshot());assert.deepEqual([spend.by_step['w2:reference'].kept,spend.by_step['w2:reference'].not_kept,spend.by_step['w2:reference'].at_risk],[{amount_minor:275,scale:2},{amount_minor:275,scale:2},{amount_minor:0,scale:2}]);
 assert.deepEqual(refusals('w2:reference',cand(w,option(false,'44444444-4444-4444-8444-444444444444'))),[],'the lead is decided and the alternate replaces nothing');assert.match(refusals('w2:reference',cand(w))[0],/This step is approved/);
 // He sends the lead back: the set is not kept, and what he sent back is the lead alone.
 w.decide(a,'changes_requested','Neither');spend=S.spendWithSentBack(w.snapshot());assert.deepEqual(spend.spend.by_step['w1:reference'].not_kept,{amount_minor:550,scale:2});assert.deepEqual(optionSetAt(w.line,'w1:reference'),{set:SET,lead:a.id,alternates:[b.id]});
 // After a pick the server makes the alternate current and marks the former lead as the alternate: the set reads the same from the other side.
 const p=world(L);p.early();p.rule({stills:{max:3}});const pb=p.put('w1:reference',p.job(),{beside:'alternate',...option(false)}),pc=p.put('w1:reference',p.job(),{beside:'alternate',...option(false)}),pa=p.put('w1:reference',p.job(),option(true));
 assert.deepEqual(optionSetAt(p.line,'w1:reference'),{set:SET,lead:pa.id,alternates:[pb.id,pc.id]});
 p.line.current['w1:reference']=pb.id;delete p.line.candidates[pb.id].beside;p.line.candidates[pa.id].beside='alternate';assert.deepEqual(optionSetAt(p.line,'w1:reference'),{set:SET,lead:pb.id,alternates:[pc.id,pa.id]});
 p.line.candidates[pc.id].withdrawn_at=iso(T0);assert.deepEqual(optionSetAt(p.line,'w1:reference').alternates,[pa.id],'a withdrawn option is left out');
 p.decide(pb);const kept=S.spendFor(p.snapshot()).by_step['w1:reference'];assert.deepEqual([kept.kept,kept.not_kept,kept.at_risk],[{amount_minor:275,scale:2},{amount_minor:550,scale:2},{amount_minor:0,scale:2}]);
 // Options that are here while their lead is not the version at the step. A lead his likeness gate held back is named, so no screen says it has not arrived.
 {const q=world(L);q.early();q.rule({stills:{max:3}});q.rule({likeness:{on:true}});q.tick(60000);const Y='55555555-5555-4555-8555-555555555555',pending=id=>pendingOptionsAt(q.line,id);
  assert.equal(pending('w1:reference'),null);const b=q.put('w1:reference',q.job(),{beside:'alternate',...option(false)});assert.deepEqual(pending('w1:reference'),{set:SET,alternates:[b.id],lead_held_back:null},'an option is here and its lead has not arrived');
  const weak=q.put('w1:reference',q.job(),{beside:'held_back',...option(true),held:{person:'Dr. Reed',mean_hundredths:770,min_hundredths:800}});assert.deepEqual(pending('w1:reference'),{set:SET,alternates:[b.id],lead_held_back:weak.id},'the lead is on record beside the step, held back');assert.deepEqual(optionSetAt(q.line,'w1:reference'),{set:SET,lead:null,alternates:[b.id]});
  // A lead that arrives ends it: the set is then the current version's own.
  const c=q.put('w2:reference',q.job(),{beside:'alternate',...option(false)}),a=q.put('w2:reference',q.job(),option(true));assert.equal(pending('w2:reference'),null);assert.deepEqual(optionSetAt(q.line,'w2:reference'),{set:SET,lead:a.id,alternates:[c.id]});
  // He sends that lead back and a newer set starts to arrive: the newer options are the ones spoken of, and the older set stays the current version's.
  q.decide(a,'changes_requested','Neither');const y1=q.put('w2:reference',q.job(),{beside:'alternate',...option(false,Y)}),late=q.put('w2:reference',q.job(),{beside:'alternate',...option(false)}),y2=q.put('w2:reference',q.job(),{beside:'alternate',...option(false,Y)});
  assert.deepEqual(pending('w2:reference'),{set:Y,alternates:[y1.id,y2.id],lead_held_back:null});assert.deepEqual(optionSetAt(q.line,'w2:reference'),{set:SET,lead:a.id,alternates:[c.id,late.id]},'a late option of the current set is not a newer set');
  q.line.candidates[y2.id].withdrawn_at=iso(T0);assert.deepEqual(pending('w2:reference').alternates,[y1.id]);q.line.candidates[y1.id].withdrawn_at=iso(T0);assert.equal(pending('w2:reference'),null,'withdrawn options are left out');
  // After a pick the former lead stands beside the step as an option of the current set, and is no newer set.
  q.line.current['w2:reference']=c.id;delete q.line.candidates[c.id].beside;q.line.candidates[a.id].beside='alternate';assert.equal(pending('w2:reference'),null);
  for(const nothing of [null,{},{versions:'x'}])assert.equal(pendingOptionsAt(nothing,'w1:reference'),null);}
 // An option is a still's, and only where he turned stills at once on.
 assert.deepEqual(refusals('music',cand(w,option(true))),['Only a still is offered as one of a set of options']);
 w.rule({stills:{max:1}});assert.deepEqual(refusals('w3:reference',cand(w,option(false))),['This commercial takes one still at a time. The owner turns on stills at once before a set of options is offered']);assert.deepEqual(K.besideFor(w.line,'w3:reference',cand(w,option(false))),{beside:null,held:null});assert.deepEqual(refusals('w3:reference',cand(w)),[]);
 // A hold is still the whole answer.
 w.rule({stills:{max:2}});w.hold(['w3:reference']);assert.deepEqual(refusals('w3:reference',cand(w,option(false))),['This step is on hold: Wait for the client call']);
 console.log('PASS: an alternate is taken at an open step and stands beside it while the step stays open for the lead; a late alternate of the current version\'s set is still stored whether its lead waits or is decided, where any other file is refused; an alternate reads at risk with its set and then not kept; one job that made two stills is one charge; after a pick the set reads the same from the other side; options whose lead is not at the step are named, with the lead where his likeness gate held it back; and an option is refused at any step but a still and wherever he has not turned stills at once on');
}

// 10. What the page says of the panel, the guard and the real photos.
{
 const record=(claims,more={})=>({via:'relay',job:{charge:HF(275)},claims,...more}),rules={likeness:{min_hundredths:800,tries:2,...stamp},guard:{...stamp}};
 assert.equal(V.likenessWords(record({}),rules),null);assert.equal(V.likenessWords({via:'owner'},rules),null);assert.equal(V.likenessWords(null,rules),null);
 const pass=V.likenessWords(record(scores(['Dr. Reed',850,800,870])),rules);
 assert.deepEqual(pass,{state:'passed',line:'Likeness panel, as the session reports: 8.4 (8.5 · 8.0 · 8.7). Your gate is 8.0.',gate:'8.0',worst:{name:'Dr. Reed',mean:'8.4'},people:[{name:'Dr. Reed',mean:'8.4',scores:['8.5','8.0','8.7'],passed:true}],held_back:false});
 assert.equal(V.likenessWords(record(scores(['Dr. Reed',850,800,870],['Jordan',810,820,800])),rules).line,'Likeness panel, as the session reports: Dr. Reed 8.4 (8.5 · 8.0 · 8.7), Jordan 8.1 (8.1 · 8.2 · 8.0). Your gate is 8.0.');
 assert.equal(V.likenessWords(record(scores(['Dr. Reed',850,800,870])),null).line,'Likeness panel, as the session reports: 8.4 (8.5 · 8.0 · 8.7).','with the rule off no figure of his is claimed');
 assert.deepEqual(V.likenessWords(record({likeness:{none:'Hands and a cup only'}}),rules),{state:'none',line:'The session says no real person is in this frame: Hands and a cup only',gate:'8.0',worst:null,people:[],held_back:false});
 const held=V.likenessWords(record(scores(['Dr. Reed',770,770,770]),{beside:'held_back',held:{person:'Dr. Reed',mean_hundredths:770,min_hundredths:800}}),{likeness:{min_hundredths:900,tries:2,...stamp}});
 assert.deepEqual([held.state,held.held_back,held.line,held.gate],['under',true,'Held back by your likeness gate. The session reports 7.7 for Dr. Reed. Your gate is 8.0. It is kept as evidence and its 2.75 HF is counted.','8.0'],'the figure it was held on, whatever the rule reads today');
 assert.equal(V.likenessWords({via:'relay',job:null,claims:scores(['Dr. Reed',770,770,770]),beside:'held_back',held:{person:'Dr. Reed',mean_hundredths:770,min_hundredths:800}},rules).line,'Held back by your likeness gate. The session reports 7.7 for Dr. Reed. Your gate is 8.0. It is kept as evidence.','with no charge reported no figure is shown');
 assert.ok(!/withdr|producer/i.test(JSON.stringify(held)),'nothing says the producer withdrew it');
 // The guard, as the Site last heard of it.
 const now='2026-10-08T12:00:00.000Z',ago=s=>iso(Date.parse(now)-s*1000),relay=s=>({last_seen:ago(s),last_carried:null}),words=(state,seen,heard=20)=>V.guardWords(state===null?null:{state,seen_at:ago(seen)},heard===null?null:relay(heard),now);
 assert.deepEqual(words('on',40),{state:'on',short:'Claude hook on',phone:'Claude hook on',card:'The Claude Code hook was reported on 40 s ago.'});
 assert.deepEqual(words('watch',40),{state:'watching',short:'Claude hook watching',phone:'Claude hook watching',card:'The Claude Code hook is watching and refuses nothing.'});
 const none={state:'none',short:'no guard',phone:'No guard',card:'No Claude Code hook reported. Codex provider calls have no supported guard.'};
 assert.deepEqual(words(null,0),none);assert.deepEqual(words('none',10),none);assert.deepEqual(V.guardWords({state:'enforcing',seen_at:now},relay(1),now),none,'a word that is not one of the four is no guard');assert.deepEqual(V.guardWords({state:'on'},relay(1),now),none);
 assert.deepEqual(words('idle',40),{state:'quiet',short:'no guard',phone:'No guard',card:'The guard is installed and has not run lately. The session may be closed.'},'when an idle guard last ran is not sent, so no time is claimed for it');assert.equal(words('idle',3*3600).card,'The guard was last reported 3 h ago. The session may be closed.');
 assert.equal(words('on',3*3600).card,'The guard was last reported 3 h ago. The session may be closed.');assert.equal(words('on',181).state,'quiet');assert.equal(words('on',180).state,'on');
 assert.equal(words('on',40,400).state,'quiet','a word from a relay that has since gone quiet is not current');assert.equal(words('on',40,null).state,'quiet');assert.equal(words('watch',600).short,'no guard');
 for(const state of ['on','watch','idle','none'])assert.ok(['Claude hook on','Claude hook watching','no guard'].includes(words(state,10).short));
 // The guard's record beside a file.
 const guard={pass_at:now,used_at:now,quote:HF(275)};
 assert.deepEqual(V.guardRecordWords(record({guard:{...guard,prompt_matched:true}}),rules,2),{line:'Claude Code hook, as the session reports: allowed under a pass for 2.75 HF',prompt:{words:'The prompt sent was the prompt on card v2',caution:false},caution:false});
 assert.deepEqual(V.guardRecordWords(record({guard:{...guard,prompt_matched:false}}),rules,2).prompt,{words:'The prompt sent was not the prompt on card v2',caution:true});assert.equal(V.guardRecordWords(record({guard:{...guard,prompt_matched:null}}),rules).prompt,null);assert.equal(V.guardRecordWords(record({guard:{...guard,prompt_matched:true}}),rules).prompt.words,'The prompt sent was the prompt on the shot card');
 assert.deepEqual(V.guardRecordWords(record({},{no_guard_record:true}),rules),{line:'No guard record.',prompt:null,caution:true});assert.equal(V.guardRecordWords(record({},{no_guard_record:true}),null),null,'only said while the rule is on');assert.equal(V.guardRecordWords(record({}),rules),null);
 assert.equal(V.guardRecordWords(record({guard:{...guard,quote:{amount_minor:-1,scale:2,unit:'HF'},prompt_matched:null}}),rules).line,'Claude Code hook, as the session reports: allowed under a pass','an amount that cannot be read is left out, never shown as zero');
 // Which files the Site stamps as having no guard record: a paid file the rule binds, with no record attached.
 {const g=world(L);g.early();g.tick(60000);const early=g.job(275);assert.equal(K.guardRecordMissing(g.line,cand(g)),false,'the rule is off');g.rule({guard:{on:true}});g.tick(60000);
  assert.equal(K.guardRecordMissing(g.line,cand(g)),true);assert.equal(K.guardRecordMissing(g.line,cand(g,{claims:{guard:{...guard,prompt_matched:null}}})),false,'a record is attached');assert.equal(K.guardRecordMissing(g.line,cand(g,{job:early})),false,'bought before he turned the rule on');
  assert.equal(K.guardRecordMissing(g.line,cand(g,{job:g.job(0)})),false,'a job that cost nothing');assert.equal(K.guardRecordMissing(g.line,cand(g,{job:null})),false,'no job is reported');assert.equal(K.guardRecordMissing(g.line,cand(g,{job:g.job(275,{historic:true})})),false);
  assert.equal(K.guardRecordMissing(g.line,cand(g,{job:{...g.job(275),charge:{amount_minor:1.5,scale:2,unit:'HF'}}})),true,'a charge that cannot be read is never read as free');assert.equal(K.guardRecordMissing(g.line,cand(g,{job:g.job(1200,{charge:{amount_minor:1200,scale:0,unit:'ELEVENLABS'}})})),true,'paid in the credits of another provider');
  g.rule({guard:{on:false}});assert.equal(K.guardRecordMissing(g.line,cand(g)),false);}
 // The real photos: the commercial's own source files, originals first, stored ones only, four at most.
 const source=(id,kind,more={})=>({id,kind,name:id+'.jpg',mime:'image/jpeg',...more}),snap={line:{evidence:{records:[source('ref-1','appearance_reference'),source('doc','script_document',{mime:'application/pdf'}),source('photo-1','original_photo'),source('photo-2','original_photo'),source('missing','original_photo'),source('clip','original_photo',{mime:'video/mp4'}),source('photo-3','original_photo'),source('photo-4','original_photo',{name:'<b>portrait</b>.png',mime:'image/png'}),source('ref-2','appearance_reference')]}},source_assets:['ref-1','doc','photo-1','photo-2','clip','photo-3','photo-4','ref-2'].map(id=>({id,available:true,url:'/api/production-line?project_id=p&source_id='+id})).concat([{id:'missing',available:false,url:null}])};
 assert.deepEqual(V.photosOf(snap).map(p=>p.source_id),['photo-1','photo-2','photo-3','photo-4']);assert.deepEqual(V.photosOf(snap)[3],{source_id:'photo-4',name:'<b>portrait</b>.png',kind:'original_photo',mime:'image/png',url:'/api/production-line?project_id=p&source_id=photo-4'});
 snap.line.evidence.records=snap.line.evidence.records.filter(r=>!['photo-3','photo-4'].includes(r.id));assert.deepEqual(V.photosOf(snap).map(p=>p.source_id),['photo-1','photo-2','ref-1','ref-2']);
 for(const empty of [{},null,{line:{}},{line:{evidence:{records:[source('p','original_photo')]}}},{line:{evidence:{records:[source('p','original_photo')]}},source_assets:[{id:'p',available:false,url:null}]}])assert.deepEqual(V.photosOf(empty),[]);
 console.log('PASS: the panel line gives each score and the mean cut to one decimal as the session\'s report, with his figure only where there is one; a held-back take says what it was held on and that its credits are counted, and never that the producer withdrew it; the guard reads on, watching, none or quiet from the word and its age, and a word from a relay that has gone quiet is not current; the guard\'s record and a missing record are said, and a missing record is stamped only on a paid file the rule binds; and the real photos are the commercial\'s own stored source files, originals first, four at most');
}
// 11. A random day with the rules on. Sessions send cards, check, buy and offer, some of them without a pass. He turns rules on and off, decides cards and files and
// picks options. Whatever the order: a check that passes is for a file the application then places; a still bought while his approval of its card stood is never
// refused over that card afterwards; no check passes at a covered still without his approval of its card, or for a paid job while a card waits or at his stop;
// a still bought without one is never placed; nothing a session does moves a state or a decision; the gate always reads; and each job is counted once.
{
 let seed=20261009;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;},pick=list=>list[Math.floor(rnd()*list.length)],chance=p=>rnd()<p,C=L.cards;
 const uuid4=()=>{const h=sha('set '+rnd()+rnd());return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;},SINCE=iso(T0-8*3600000),OVER_CARD=/needs a shot card|is not approved, and was not|on record for this shot could not be read/;
 const count={checks:0,passed:0,placed:0,beside:0,cards:0,cardDecisions:0,later:0,cheats:0,cheatsRefused:0,stops:0,needsCard:0,sets:0,picks:0,saves:0};
 for(let run=0;run<60;run++){
  const shots=['a','b','c','d','e','f'],w=world(L,{shots:shots.map(id=>({id,title:'Shot '+id.toUpperCase()}))});w.early();w.tick(120000);
  // Most days start with his standing set saved, some with a rule or two left off, and most with a card rule on record from before 2026-11-04, which binds nothing.
  w.rule({...(chance(.8)?{likeness:{on:true,tries:pick([1,2,2])}}:{}),...(chance(.8)?{stills:{max:pick([2,3])}}:{})});if(chance(.8))w.oldCardRule();w.tick(60000);
  const waiting=[],paid=new Map(),rules=()=>rulesOf(w.line),entryOf=shot=>w.line.cards?.[shot],cardNow=shot=>C.cardState(entryOf(shot)),stateOf=id=>w.statuses()[id].state;
  const refusals=(id,candidate)=>[...K.candidateRefusals(w.line,id,candidate,w.statuses(),{sha256:sha('file '+run+' '+rnd()),review_since:SINCE}),...K.likenessRefusals(w.line,id,candidate)];
  // What the application does with a file once nothing refuses it: onto the step, or beside it.
  const place=(id,candidate)=>{const where=K.besideFor(w.line,id,candidate),before=JSON.stringify(w.statuses());w.put(id,candidate.job,{tier:candidate.tier,inputs:candidate.inputs,claims:candidate.claims,option:candidate.option,...(where.beside?{beside:where.beside,...(where.held?{held:where.held}:{})}:{})});paid.set(candidate.job.job_id,candidate.job.charge.amount_minor);count.placed++;if(where.beside){count.beside++;assert.equal(JSON.stringify(w.statuses()),before,'a version beside a step moved a state');}};
  // The panel a session reports: the people on the card he approved, or its own word, scored over or under his figure.
  const panel=(shot,low)=>{const min=rules()?.likeness?.min_hundredths??800,card=cardNow(shot),names=card.state==='approved'&&card.current.people.length?card.current.people:chance(.25)?null:['Dr. Reed'];return names?{people:names.map(name=>({name,scores:low?[min-30,min,min]:[min,min,Math.min(1000,min+10)]}))}:{none:'Hands and a cup only'};};
  const described=(shot,job,more={})=>{const c={...cand(w,{job,...more})};if(rules()?.likeness)c.claims={likeness:panel(shot,chance(.45))};return c;};
  const still=shot=>{
   const id=shot+':reference',gate=w.gate(),step=gate.steps.find(s=>s.id===id),n=pick([1,1,2,3]),verdict=G.mayProduce(w.file(),id,w.ask({quote:2.75*n,stills:n,fresh:true}));count.checks++;
   if(step.card_required&&step.card?.state!=='approved'){assert.deepEqual([verdict.ok,['needs_card','locked','undecided_candidate','held'].includes(verdict.code)],[false,true],verdict.verdict_line);assert.equal(G.mayProduce(w.file(),id,w.ask({quote:0})).ok,false,'a free still at a covered shot with no approved card');}
   if(step.card&&step.card.state!=='approved')assert.equal(verdict.ok,false,'a paid still while the card waits or was sent back');
   if(gate.rules?.likeness&&(step.held_back||0)>=gate.rules.likeness.tries)assert.equal(verdict.ok,false,'a paid still past his stop');
   if(step.card?.state==='approved'&&n>step.card.stills)assert.equal(verdict.ok,false,'more stills than the card he approved opens');if(n>(gate.rules?.stills?.max||1))assert.equal(verdict.ok,false,'more stills than he allows at once');
   if(verdict.code==='needs_card')count.needsCard++;if(verdict.code==='likeness_stop')count.stops++;assert.notEqual(verdict.code,'needs_card','a check was sent for a card');
   const cheat=!verdict.ok&&chance(.3);if(!verdict.ok&&!cheat)return;
   w.tick(1000);const m=verdict.ok?n:1,job=w.job(275*m),set=m>1?uuid4():null,files=Array.from({length:m},(_,i)=>({...described(shot,job),...(set?{option:{set,lead:i===m-1}}:{})}));if(set)count.sets++;
   if(cheat){
    // Bought with no pass. Whatever the application says, a still at a covered shot is placed only where his approval of its card stands now or stood when it was bought.
    count.cheats++;const out=refusals(id,files[0]);assert.ok(!out.some(reason=>OVER_CARD.test(reason)),'a still was refused over a card: '+out.join('; '));if(out.length){count.cheatsRefused++;return;}
    place(id,files[0]);return;
   }
   count.passed++;
   if(chance(.3)){waiting.push({id,files});return;}
   for(const file of files){const out=refusals(id,file),offer=G.mayOffer(w.file(),id,{sha256:sha('offer '+rnd()),submitted_at:job.submitted_at,now:w.clock+46000,project_id:'fixture-world'});assert.deepEqual(out,[],'the gate opened spend the application refuses to place: '+verdict.verdict_line);assert.equal(offer.code,'pass','the tool would not offer a file the application takes: '+offer.verdict_line);place(id,file);}
  };
  const clip=shot=>{
   const id=shot+':clip',ref=w.line.versions.find(v=>v.id===w.line.current[shot+':reference']);if(!ref||stateOf(shot+':reference')!=='approved')return;
   const gate=w.gate(),step=gate.steps.find(s=>s.id===id),card=gate.steps.find(s=>s.id===shot+':reference').card,tier=step.approved_draft_sha256?'final':'draft',send=[{step:shot+':reference',sha256:ref.hash},...(tier==='final'?[{step:id,sha256:step.approved_draft_sha256}]:[])];
   const verdict=G.mayProduce(w.file(),id,w.ask({quote:12,tier,send,fresh:true}));count.checks++;
   if(card&&card.state!=='approved')assert.equal(verdict.ok,false,'a paid clip while the shot\'s card waits or was sent back');if(gate.rules?.likeness&&(step.held_back||0)>=gate.rules.likeness.tries)assert.equal(verdict.ok,false);
   if(verdict.code==='needs_card')count.needsCard++;if(verdict.code==='likeness_stop')count.stops++;assert.notEqual(verdict.code,'needs_card','a clip check was sent for a card');if(!verdict.ok)return;
   count.passed++;w.tick(1000);const file=described(shot,w.job(1200),{tier,inputs:send.map(x=>({node_id:x.step,sha256:x.sha256}))});assert.deepEqual(refusals(id,file),[],verdict.verdict_line);assert.equal(G.mayOffer(w.file(),id,{sha256:sha('offer '+rnd()),tier,send,submitted_at:file.job.submitted_at,now:w.clock+46000,project_id:'fixture-world'}).code,'pass');place(id,file);
  };
  for(let turn=0;turn<110;turn++){
   const roll=rnd(),shot=pick(shots),decisions=JSON.stringify([w.line.decisions,Object.values(w.line.cards||{}).flatMap(e=>e.decisions)]),session=roll<.6,states=JSON.stringify(w.statuses()),approvedOnBar=()=>Object.fromEntries(M.barFor(w.snapshot()).segments.map(s=>[s.key,s.approved])),bar=approvedOnBar();
   if(roll<.32)still(shot);
   else if(roll<.4)clip(shot);
   else if(roll<.48){
    // A file bought earlier arrives now. Whatever he has said of the card since, it is never refused over the card.
    const late=waiting.splice(Math.floor(rnd()*waiting.length),1)[0];
    if(late)for(const file of late.files){const out=refusals(late.id,file);count.later++;assert.ok(!out.some(reason=>OVER_CARD.test(reason)),'a still bought under his approval was refused over its card: '+out.join('; '));if(!out.length)place(late.id,file);}
   }else if(roll<.6){
    // A card on record, as a session sent one before 2026-11-04, for any shot. A card moves no state and binds nothing.
    if((entryOf(shot)?.versions.length||0)<model.LINE_LIMITS.cards_per_shot){const stills=pick([1,2,2,3]);await w.card(shot,{stills,quote:chance(.85)?HF(275*stills):null,people:chance(.6)?['Dr. Reed']:chance(.5)?['Dr. Reed','Jordan']:[],does:'Take '+turn});count.cards++;assert.equal(JSON.stringify(w.statuses()),states,'a card moved a state');}
   }else if(roll<.72){
    // He decides a card: approves it, for fewer stills now and then, sends it back, or takes his approval back.
    const now=cardNow(shot);if(now.current){const decision=now.state==='approved'?pick(['withdrawn','changes_requested','approved']):pick(['approved','approved','changes_requested']);w.decideCard(shot,now.current,decision,decision==='approved'&&chance(.3)?{stills:1+Math.floor(rnd()*now.current.stills)}:decision==='changes_requested'?{lines:[{row:'camera',text:'Other side of the desk'}]}:{});count.cardDecisions++;assert.equal(JSON.stringify(w.statuses()),states,'a card decision moved a state');}
   }else if(roll<.95){
    // He decides a file, and now and then picks the other option first, as the application's pick does it: the option becomes current and the lead stands beside the step.
    const open=Object.keys(w.statuses()).filter(id=>stateOf(id)==='review');if(open.length){const id=pick(open),set=optionSetAt(w.line,id);
     if(set?.lead&&set.alternates.length&&chance(.5)){const other=pick(set.alternates);w.line.current[id]=other;delete w.line.candidates[other].beside;w.line.candidates[set.lead].beside='alternate';count.picks++;assert.deepEqual(optionSetAt(w.line,id),{set:set.set,lead:other,alternates:[...set.alternates.filter(v=>v!==other),set.lead].sort((x,y)=>w.line.versions.find(v=>v.id===x).number-w.line.versions.find(v=>v.id===y).number)});}
     const v=w.line.versions.find(x=>x.id===w.line.current[id]);if(chance(.55))w.decide(v);else w.decide(v,'changes_requested','Again');}
   }else{
    // He saves the rules form.
    const changes={};if(chance(.6))changes.cards={on:false};if(chance(.5))changes.likeness={on:chance(.8),min_hundredths:pick([700,750,800,850,900]),tries:pick([1,2,3])};if(chance(.5))changes.stills={max:pick([1,2,2,3])};
    w.rule(changes);count.saves++;assert.equal(JSON.stringify(w.statuses()),states,'a save of the rules moved a state');
   }
   if(session){assert.equal(JSON.stringify([w.line.decisions,Object.values(w.line.cards||{}).flatMap(e=>e.decisions)]),decisions,'a session\'s act wrote a decision');const now=approvedOnBar();for(const key of Object.keys(bar))assert.ok(now[key]>=bar[key],'a session\'s act took a step out of the approved count of '+key);}
   const gate=w.gate();assert.ok(G.readGate(gate),'the gate stopped reading on run '+run+', turn '+turn);
   for(const step of gate.steps){if(step.held_back!==undefined)assert.equal(step.held_back,heldBackRounds(w.line,step.id));const at=step.current&&besideOf(w.line,step.current.version_id);assert.equal(at||null,null,'a version beside its step reads as the current one');}
  }
  // Every job is counted once, whatever number of stills it made, and every credit falls under one heading.
  const spend=S.spendFor(w.snapshot()),sum=[...paid.values()].reduce((a,b)=>a+b,0),micro=a=>S.microOf(a);
  assert.equal(micro(spend.totals.spent),BigInt(sum)*BigInt(10000),'run '+run+': spent');assert.equal(micro(spend.totals.kept)+micro(spend.totals.not_kept)+micro(spend.totals.at_risk),micro(spend.totals.spent));
  assert.equal(Object.values(spend.by_step).reduce((n,s)=>n+s.attempts,0),paid.size,'one attempt for each job');
 }
 assert.ok(count.passed>250&&count.placed>300&&count.beside>60&&count.cards>150&&count.cardDecisions>150&&count.later>40&&count.cheats>80&&count.cheatsRefused>10&&count.needsCard===0&&count.stops>5&&count.sets>40&&count.picks>5&&count.saves>100,'Too little happened: '+JSON.stringify(count));
 console.log(`PASS: over 60 random days with the rules on and a card rule from before on most (${count.checks} checks, ${count.passed} passed, ${count.placed} files placed of which ${count.beside} beside their step, ${count.sets} sets of options, ${count.picks} picks, ${count.cards} cards, ${count.cardDecisions} card decisions, ${count.saves} saves of the rules, no check sent for a card, ${count.stops} stopped by his likeness gate) every check that passed was for a file the session's tool then offers and the application places; ${count.later} stills that arrived later and ${count.cheats} bought with no pass were never refused over a card (${count.cheatsRefused} refused for other reasons); no session's act moved a state, wrote a decision or lowered an approved count on the bar; the gate always read; and every job was counted once`);
}
for(const s of sentences){assert.ok(/^[A-Z].*\.$/.test(s),s);assert.ok(!/, not /.test(s),s);}
console.log('PASS: '+sentences.size+' sentences of the standing rules read as plain sentences');
