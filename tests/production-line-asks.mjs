// One-tap questions: the file a session writes, how an ask stands, and what the gate carries of his answer. Pure and local: no server, no files.
// An ask is a question and his answer to it. It approves no file, opens no step and gives no spending authority the gate does not already give.
import assert from 'node:assert/strict';
import {libs,world,T0,iso,sha,clone} from './fixtures/wave2/world.mjs';
import {read,FIXTURES} from './fixtures/wave2/build.mjs';
const L=await libs(),{gate:G,asks:A}=L,{ASK_FORMAT,ASK_LIMITS,ASK_KEYS,validateAsk,askView,askState,askViews,gateAsks,askRefusal}=A;
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),at=minutes=>iso(T0+minutes*60000);
const file=(more={})=>({format:'tsdpl-ask.v1',ask_id:uuid(1),project_id:'cove',step:'s3:reference',question:'The second chair is hidden behind the plant. Keep it that way?',choices:[{key:'a',label:'Keep it hidden',note:''},{key:'b',label:'Show the chair',note:'one more still, 2.75 HF'}],recommended:'a',created_at:at(0),session:'cove session',...more});
const ok=raw=>{const out=validateAsk(raw);assert.deepEqual(out.errors,[]);return out.ask;},bad=(raw,pattern)=>{const out=validateAsk(raw);assert.equal(out.ask,null);assert.ok(out.errors.some(e=>pattern.test(e)),'expected '+pattern+' in '+JSON.stringify(out.errors));};

// 1. The file, at every limit.
{
 assert.equal(ASK_FORMAT,'tsdpl-ask.v1');assert.deepEqual([...ASK_KEYS],['a','b','c']);assert.deepEqual(ASK_LIMITS,{question:300,label:80,note:120,choices_min:2,choices_max:3,session:60,open:3,per_step:1,settled_ms:86400000,listed:40});
 const base=file();assert.deepEqual(ok(base),base);assert.notEqual(ok(base),base);
 ok(file({step:null,recommended:null}));ok(file({choices:[{key:'a',label:'é'.repeat(80),note:'é'.repeat(120)},{key:'b',label:'B',note:''},{key:'c',label:'C',note:''}],recommended:'c'}));ok(file({question:'é'.repeat(300),session:'s'.repeat(60)}));
 for(const step of ['script','scene','voice','animatic','music','endcard','final','shot-7:clip'])ok(file({step}));
 bad(file({question:'x'.repeat(301)}),/^question: use 1 to 300/);bad(file({question:''}),/^question/);bad(file({session:'s'.repeat(61)}),/^session/);bad(file({session:''}),/^session/);
 bad(file({choices:[{key:'a',label:'x'.repeat(81),note:''},{key:'b',label:'B',note:''}]}),/^choices\.0\.label/);bad(file({choices:[{key:'a',label:'A',note:'x'.repeat(121)},{key:'b',label:'B',note:''}]}),/^choices\.0\.note/);bad(file({choices:[{key:'a',label:'',note:''},{key:'b',label:'B',note:''}]}),/^choices\.0\.label/);
 // Two or three choices, keyed a, b and c in that order, each with its own label.
 bad(file({choices:[{key:'a',label:'Only one',note:''}]}),/^choices: give two or three choices/);bad(file({choices:['a','b','c','d'].map(key=>({key,label:key,note:''}))}),/^choices: give two or three choices/);bad(file({choices:'yes or no'}),/^choices/);
 bad(file({choices:[{key:'b',label:'B',note:''},{key:'a',label:'A',note:''}]}),/key the choices a, b and c in that order/);bad(file({choices:[{key:'a',label:'Same',note:''},{key:'b',label:'same',note:''}]}),/give each choice its own label/);
 bad(file({choices:[{key:'a',label:'A'},{key:'b',label:'B',note:''}]}),/^choices\.0: use a key, a label and a note/);bad(file({choices:[{key:'a',label:'A',note:'',approve:true},{key:'b',label:'B',note:''}]}),/^choices\.0/);
 bad(file({recommended:'c'}),/^recommended: name one of the choices, or null/);bad(file({recommended:'yes'}),/^recommended/);
 // Every string passes the rule a candidate's words pass.
 for(const hostile of ['<b>bold</b>','see https://example.com/x','in /Users/someone/notes.txt','two\nlines',' padded','zero​width','token=abcd1234efgh5678']){bad(file({question:hostile}),/^question/);bad(file({choices:[{key:'a',label:hostile,note:''},{key:'b',label:'B',note:''}]}),/^choices\.0\.label/);bad(file({choices:[{key:'a',label:'A',note:hostile},{key:'b',label:'B',note:''}]}),/^choices\.0\.note/);bad(file({session:hostile}),/^session/);}
 // The shape is closed: an ask carries no action, no address and no answer.
 bad({...file(),answer:{key:'a'}},/^ask: one field is not part of an ask/);bad({...file(),action:'review',node_id:'final'},/2 fields are not part of an ask/);for(const key of Object.keys(file())){const less=file();delete less[key];bad(less,new RegExp('^ask: missing '+key));}
 bad(file({format:'tsdpl-ask.v2'}),/^format/);bad(file({ask_id:'not-a-uuid'}),/^ask_id/);bad(file({ask_id:uuid(1).toUpperCase().replace('0000','ABCD')}),/^ask_id/);bad(file({project_id:''}),/^project_id/);bad(file({project_id:'../other'}),/^project_id/);
 bad(file({step:'s3:draft'}),/^step: use a step id, or null/);bad(file({step:'__proto__'}),/^step/);bad(file({step:''}),/^step/);bad(file({created_at:'yesterday'}),/^created_at/);
 for(const raw of [null,undefined,'ask',[],7])bad(raw,/^ask: use an object/);
 console.log('PASS: an ask is taken at every limit and refused one past it; it has two or three choices keyed a, b and c with their own labels; every string is one plain line with no markup, URL, path or credential; and the shape is closed, so an ask carries no action and no answer');
}

// 2. One ask as the page reads it, from a row of the table and from the snapshot's own form.
{
 const row=(more={})=>({id:uuid(1),project_id:'cove',step:'s3:reference',question:'Keep the chair hidden?',choices:JSON.stringify([{key:'a',label:'Keep it hidden',note:''},{key:'b',label:'Show the chair',note:'2.75 HF'}]),recommended:'a',session:'cove session',created_at:at(0),answered_at:null,answer_key:null,answered_by:null,dismissed_at:null,...more});
 const open={ask_id:uuid(1),step:'s3:reference',question:'Keep the chair hidden?',choices:[{key:'a',label:'Keep it hidden',note:''},{key:'b',label:'Show the chair',note:'2.75 HF'}],recommended:'a',session:'cove session',created_at:at(0),answer:null,dismissed_at:null};
 assert.deepEqual(askView(row()),open);assert.deepEqual(askView(open),open,'the snapshot\'s own form reads to itself');
 const answered=askView(row({answered_at:at(5),answer_key:'b',answered_by:'account-owner'}));assert.deepEqual(answered,{...open,answer:{key:'b',label:'Show the chair',at:at(5)}});assert.deepEqual(askView(answered),answered);
 assert.ok(!('answered_by' in answered)&&!('project_id' in answered),'no account id and nothing about another commercial');
 assert.deepEqual(askView(row({dismissed_at:at(6)})),{...open,dismissed_at:at(6)});
 assert.deepEqual(askView(row({answered_at:at(5),answer_key:'a',dismissed_at:at(6)})),{...open,answer:{key:'a',label:'Keep it hidden',at:at(5)}},'an ask that reads both answered and dismissed is answered: his answer stands');
 assert.equal(askView(row({step:null})).step,null);assert.equal(askView(row({recommended:'c'})).recommended,null);assert.equal(askView(row({recommended:null})).recommended,null);
 for(const broken of [row({id:'x'}),row({choices:'not json'}),row({choices:'[]'}),row({choices:JSON.stringify([{key:'a',label:'A',note:''}])}),row({choices:JSON.stringify([{key:'b',label:'B',note:''},{key:'a',label:'A',note:''}])}),row({question:''}),row({question:'x'.repeat(301)}),row({created_at:'never'}),row({step:'nowhere:else'}),row({answer_key:'c',answered_at:at(5)}),row({answer_key:'a',answered_at:null}),row({answer_key:'a',answered_at:'soon'}),row({dismissed_at:'soon'}),null,'row',[]])assert.equal(askView(broken),null,JSON.stringify(broken)?.slice(0,90));
 // 3. How it stands at a moment.
 const settled=row({answered_at:at(5),answer_key:'a'}),gone=row({dismissed_at:at(6)}),day=24*60;
 assert.equal(askState(row(),at(1)),'open');assert.equal(askState(row(),at(10*day)),'open','an open ask stays open however long it waits');
 assert.equal(askState(settled,at(6)),'answered');assert.equal(askState(settled,at(5+day)),'answered');assert.equal(askState(settled,iso(T0+5*60000+86400001)),'aged');assert.equal(askState(gone,at(7)),'dismissed');assert.equal(askState(gone,at(7+day)),'aged');
 assert.equal(askState(settled,T0+360000),'answered');assert.equal(askState(settled,new Date(T0+360000)),'answered');for(const now of [null,undefined,'now',NaN])assert.equal(askState(settled,now),null);assert.equal(askState({id:'x'},at(1)),null);
 // The list for one commercial: open ones and those settled in the last day, oldest first, each read or left out.
 const rows=[row({id:uuid(3),created_at:at(3)}),row({id:uuid(1),created_at:at(1),answered_at:at(4),answer_key:'a'}),row({id:uuid(2),created_at:at(2),dismissed_at:at(4)}),row({id:uuid(4),created_at:at(0),answered_at:at(1),answer_key:'b'}),{id:'broken'}];
 assert.deepEqual(askViews(rows,at(10)).map(v=>v.ask_id),[uuid(4),uuid(1),uuid(2),uuid(3)]);assert.deepEqual(askViews(rows,at(2+day)).map(v=>v.ask_id),[uuid(1),uuid(2),uuid(3)],'the oldest answer has aged out');assert.deepEqual(askViews(rows,at(10+day)).map(v=>v.ask_id),[uuid(3)]);
 for(const none of [null,undefined,'x',{}])assert.deepEqual(askViews(none,at(1)),[]);assert.equal(askViews(Array.from({length:60},(_,i)=>row({id:uuid(100+i),created_at:at(i)})),at(100)).length,ASK_LIMITS.listed);
 // An open ask is never pushed off the list by a day of answered ones: the open ones are kept and the newest settled fill the room left.
 const busy=[row({id:uuid(200),created_at:at(0)}),...Array.from({length:45},(_,i)=>row({id:uuid(201+i),created_at:at(1+i),answered_at:at(2+i),answer_key:'a'})),row({id:uuid(299),step:null,created_at:at(50)})],listed=askViews(busy,at(60)).map(v=>v.ask_id);
 assert.equal(listed.length,ASK_LIMITS.listed);assert.equal(listed[0],uuid(200),'the oldest ask is open and still listed');assert.equal(listed.at(-1),uuid(299));assert.deepEqual(listed.slice(1,-1),Array.from({length:38},(_,i)=>uuid(201+7+i)),'the 38 newest answers fill the room left');
 assert.deepEqual(gateAsks(busy,at(60)).filter(a=>!a.answer&&!a.dismissed).map(a=>a.ask_id),[uuid(200),uuid(299)]);
 // An ask met twice is listed once, and the reading with his answer stands, so a gate never carries one id twice.
 const twice=askViews([row(),row({answered_at:at(5),answer_key:'b'}),row({dismissed_at:at(6)}),row()],at(10));assert.equal(twice.length,1);assert.deepEqual(twice[0].answer,{key:'b',label:'Show the chair',at:at(5)});assert.equal(askViews([row({dismissed_at:at(6)}),row()],at(10))[0].dismissed_at,at(6));
 assert.deepEqual(gateAsks(rows,at(10)),[{ask_id:uuid(4),step:'s3:reference',answer:{key:'b',label:'Show the chair',at:at(1)},dismissed:false},{ask_id:uuid(1),step:'s3:reference',answer:{key:'a',label:'Keep it hidden',at:at(4)},dismissed:false},{ask_id:uuid(2),step:'s3:reference',answer:null,dismissed:true},{ask_id:uuid(3),step:'s3:reference',answer:null,dismissed:false}]);
 // One thing at a time: a fourth open ask, and a second at one step, are not asked.
 assert.equal(askRefusal([],'s3:reference'),null);assert.equal(askRefusal([{step:'s1:reference'},{step:null}],'s3:reference'),null);assert.equal(askRefusal([{step:null},{step:null}],null),null,'two questions about the whole commercial may be open');
 assert.equal(askRefusal([{step:'s3:reference'}],'s3:reference'),'A question at this step is still open. Ask one thing at a time.');assert.equal(askRefusal([{step:'s1:clip'},{step:null},{step:'s2:clip'}],'s3:reference'),'Three questions for this commercial are still open. Wait for an answer before asking another.');assert.equal(askRefusal([{step:null},{step:null},{step:null}],null),'Three questions for this commercial are still open. Wait for an answer before asking another.');
 console.log('PASS: an ask reads the same from a row of the table and from the snapshot, with his answer as the key, the label as it was asked and the time, and no account id; one that cannot be read is left out; it stands open until he answers or dismisses it and ages out a day after; and a fourth open ask or a second at one step is not asked');
}

// 4. The gate.
{
 const ask=(n,more={})=>({ask_id:uuid(n),step:'w1:reference',question:'Keep the SECRET-QUESTION chair hidden?',choices:[{key:'a',label:'Keep it hidden',note:'SECRET-NOTE'},{key:'b',label:'Show the chair',note:''}],recommended:'a',session:'SECRET-SESSION',created_at:iso(T0-5*3600000),answer:null,dismissed_at:null,...more});
 // On the three lines in flight, with no ask there is no key, and an ask adds its own key and nothing else.
 for(const name of FIXTURES){const snapshot=read(name+'.snapshot.json'),golden=JSON.stringify(G.gateFor(snapshot,snapshot.server_time));for(const asks of [undefined,[],null,'x',[{id:'broken'}]])assert.equal(JSON.stringify(G.gateFor({...snapshot,asks},snapshot.server_time)),golden,name);
  const one=G.gateFor({...snapshot,asks:[ask(1,{step:null})]},snapshot.server_time);assert.ok(G.readGate(one));const less=clone(one);delete less.asks;assert.equal(JSON.stringify(less),golden,name);}
 const w=world(L);w.early();const now=()=>iso(w.clock),level=g=>JSON.stringify({...g,line_revision:0,server_time:''}),plain=level(w.gate());
 assert.ok(!('asks' in w.gate()));w.asks=[];assert.ok(!('asks' in w.gate()));
 w.asks=[ask(1),ask(2,{step:'w9:reference'}),ask(3,{step:null,answer:{key:'b',label:'Show the chair',at:iso(w.clock-60000)}}),ask(4,{step:'w2:clip',dismissed_at:iso(w.clock-60000)}),ask(5,{answer:{key:'a',label:'Keep it hidden',at:iso(w.clock-90000000)}})];
 let gate=w.gate();
 assert.deepEqual(gate.asks,[{ask_id:uuid(1),step:'w1:reference',answer:null,dismissed:false},{ask_id:uuid(2),step:null,answer:null,dismissed:false},{ask_id:uuid(3),step:null,answer:{key:'b',label:'Show the chair',at:iso(w.clock-60000)},dismissed:false},{ask_id:uuid(4),step:'w2:clip',answer:null,dismissed:true}],'an ask at a step this commercial no longer has names none, and one settled over a day ago is gone');
 assert.ok(G.readGate(gate));assert.deepEqual(clone(G.readGate(gate)),clone(gate));assert.ok(now());
 const text=JSON.stringify(gate);for(const secret of ['SECRET-QUESTION','SECRET-NOTE','SECRET-SESSION','recommended'])assert.ok(!text.includes(secret),secret+' is in the gate');
 const without=clone(gate);delete without.asks;assert.equal(level(without),plain,'an ask adds its own key and moves no other');assert.ok(!('rules' in gate));
 // An ask, open or answered, changes no verdict at any step.
 const bare=world(L);bare.early();for(const step of gate.steps){const a={quote:2.75,now:w.clock+46000,project_id:'fixture-world',...(step.role==='clip'?{tier:'draft',send:[{step:step.shot_id+':reference',sha256:sha('x')}]}:{})};
  assert.deepEqual([G.mayProduce(w.file(),step.id,a).code,G.mayProduce(w.file(),step.id,a).reason],[G.mayProduce(bare.file(),step.id,{...a,now:bare.clock+46000}).code,G.mayProduce(bare.file(),step.id,{...a,now:bare.clock+46000}).reason],step.id);
  assert.equal(G.mayOffer(w.file(),step.id,{...a,sha256:sha('f')}).code,G.mayOffer(bare.file(),step.id,{...a,sha256:sha('f'),now:bare.clock+46000}).code);}
 assert.deepEqual(w.statuses(),bare.statuses());
 // The strict reader.
 for(const [what,change] of Object.entries({'an empty list':g=>{g.asks=[];},'an id twice':g=>{g.asks[1].ask_id=g.asks[0].ask_id;},'a step of another commercial':g=>{g.asks[0].step='cove-shot:reference';},'a step that is no step':g=>{g.asks[0].step='everything';},'an id that is no uuid':g=>{g.asks[0].ask_id='ask-1';},'an answer that is also dismissed':g=>{g.asks[2].dismissed=true;},'an unknown key':g=>{g.asks[2].answer.key='d';},'no label':g=>{g.asks[2].answer.label='';},'a label over 80':g=>{g.asks[2].answer.label='x'.repeat(81);},'no time':g=>{g.asks[2].answer.at='';},'the question':g=>{g.asks[0].question='Keep it?';},'a missing key':g=>{delete g.asks[0].dismissed;},'dismissed as a word':g=>{g.asks[0].dismissed='no';},'an extra key in the answer':g=>{g.asks[2].answer.by='owner';},'41 asks':g=>{g.asks=Array.from({length:41},(_,i)=>({ask_id:uuid(500+i),step:null,answer:null,dismissed:false}));},'a list that is not one':g=>{g.asks={};}})){const g=clone(gate);change(g);assert.equal(G.readGate(g),null,'the reader took '+what);}
 const forty=clone(gate);forty.asks=Array.from({length:40},(_,i)=>({ask_id:uuid(500+i),step:null,answer:null,dismissed:false}));assert.ok(G.readGate(forty));
 console.log('PASS: with no ask the gate carries no asks key and is byte for byte as it was on the three lines in flight; an ask that is open or was settled in the last day is listed with his answer and never with the question\'s own words; an ask at a step that has left the plan names none; no ask changes a verdict at any step; and the strict reader takes the list only in a consistent form');
}
