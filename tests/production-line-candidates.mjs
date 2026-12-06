// What a session attaches to a file it offers, and the reasons the server refuses to place it. Pure and local.
// Nothing here can approve: the suite proves decisions and notes are untouched over many random sequences.
import assert from 'node:assert/strict';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const lib=name=>importTs(path.join(path.dirname(fileURLToPath(import.meta.url)),'../lib/production-line',name));
const model=await lib('model.ts'),{unsafeText}=await lib('evidence.ts'),{gateFor,mayOffer,mayProduce,readGate,stampGate,approvedDraftOf,approvedDraftVersionOf,NO_DRAFT}=await lib('gate.ts'),{validateCandidate,candidateRefusals,placementRefusals,boughtBeforeApproval,waitingSince,reportedFigures,CANDIDATE_LIMITS,CLAIM_LIMITS,OWNER_UPLOAD}=await lib('candidates.ts');
import {loadR19} from './fixtures/wave2/r19.mjs';
const r19=await loadR19();
const T0=Date.parse('2026-10-08T12:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),clone=value=>JSON.parse(JSON.stringify(value));
const freeze=value=>{if(value&&typeof value==='object'){Object.freeze(value);for(const v of Object.values(value))freeze(v);}return value;};
assert.deepEqual(CANDIDATE_LIMITS,{inputs:12,unlocks:3,checks:6,addresses:20,questions:6,bytes:28390});assert.deepEqual(CLAIM_LIMITS,{claim_bytes:3000,people:4,name:60,none:160,how:100,answers:24});assert.deepEqual(OWNER_UPLOAD,{via:'owner',tier:null,withdrawn_at:null});
// The commercial entered review two hours before T0. A job submitted before that is work made before the loop.
const REVIEW_SINCE=iso(T0-7200000),BEFORE='2026-10-08T09:00:00Z',AFTER='2026-10-08T11:58:00Z';

// 1. Shape, bounds and plain text.
const HF=(amount_minor)=>({amount_minor,scale:2,unit:'HF'});
const good=()=>({via:'relay',produced_by:'sampleA-commercial',tier:'draft',inputs:[{node_id:'I-w:reference',sha256:sha('still')},{node_id:'voice',sha256:sha('voice')}],job:{provider:'higgsfield',account_ref:'main credits workspace',job_id:'9f2c1a7e-1111-4222-8333-444455556666',model:'Seedance 2.5 480p',submitted_at:'2026-10-08T11:58:00Z',charge:HF(1200),historic:false},unlocks:[{label:'1080p final of this shot',quote:HF(4800)}],checks:[{name:'likeness panel',result:'8.4 of 10 across three blind reviewers',could_perceive:'aligned face crops from the start frame',could_not_perceive:'motion, voice and anything outside the crops',advisory:true}],addresses_note_ids:['00000000-0000-4000-8000-000000000001'],open_questions:['Is the bar sign allowed in frame?'],gate_seen:{line_revision:41,plan_version:3,checked_at:'2026-10-08T11:59:55.000Z'}});
const valid=raw=>{const out=validateCandidate(raw);assert.deepEqual(out.errors,[]);assert.ok(out.candidate);return out.candidate;};
const invalid=(raw,where)=>{const out=validateCandidate(raw);assert.equal(out.candidate,null,'Accepted: '+String(JSON.stringify(raw)).slice(0,200));assert.ok(out.errors.length>0);if(where)assert.ok(out.errors.some(e=>e.startsWith(where+':')||e.startsWith(where+'.')),where+' not named in '+out.errors.join(' | '));for(const e of out.errors)assert.doesNotMatch(e,/LEAK|, not /);return out.errors;};
const change=fn=>{const c=good();fn(c);return c;};
{
 const raw=freeze(good()),out=valid(raw);assert.deepEqual(out,raw);assert.notEqual(out,raw,'The result is rebuilt, never the caller\'s own object');assert.notEqual(out.job,raw.job);assert.notEqual(out.inputs,raw.inputs);
 assert.deepEqual(Object.keys(out),['via','produced_by','tier','inputs','job','unlocks','checks','addresses_note_ids','open_questions','gate_seen']);
 // The smallest candidate: free work with nothing attached.
 valid({via:'relay',produced_by:'s',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null});
 valid(change(c=>{c.tier='final';}));valid(change(c=>{c.tier=null;}));valid(change(c=>{c.job.historic=true;}));valid(change(c=>{c.job.charge=HF(0);}));valid(change(c=>{c.job.submitted_at='2026-10-08T07:58:00.250-04:00';}));
 for(const junk of [null,undefined,0,'x',[],[good()],true])invalid(junk,'candidate');
 // Unknown keys are refused at every level, including the ones only the server may set.
 invalid(change(c=>{c.bought_before_approval=false;}),'candidate');invalid(change(c=>{c.withdrawn_at=null;}),'candidate');invalid(change(c=>{c.approved=true;}),'candidate');invalid(change(c=>{c.decision='approved';}),'candidate');
 invalid(change(c=>{c.inputs[0].approved=true;}),'inputs.0');invalid(change(c=>{c.job.confirmed=true;}),'job');invalid(change(c=>{c.job.charge.confirmed=true;}),'job.charge');invalid(change(c=>{c.unlocks[0].approved=true;}),'unlocks.0');invalid(change(c=>{c.unlocks[0].quote.note='x';}),'unlocks.0.quote');invalid(change(c=>{c.checks[0].passed=true;}),'checks.0');invalid(change(c=>{c.checks[0].score=10;}),'checks.0');invalid(change(c=>{c.gate_seen.approved=true;}),'gate_seen');
 invalid(JSON.parse('{"__proto__":{"via":"relay"},"via":"relay","produced_by":"s","tier":null,"inputs":[],"job":null,"unlocks":[],"checks":[],"addresses_note_ids":[],"open_questions":[],"gate_seen":null}'),'candidate');
 // An unknown field is named without echoing what it held.
 assert.ok(invalid(change(c=>{c['LEAK https://example.com/x']='LEAK';}),'candidate').every(e=>!/example|https/.test(e)));
 for(const key of Object.keys(good())){const c=good();delete c[key];invalid(c,'candidate');}
 for(const key of Object.keys(good().job)){const c=good();delete c.job[key];invalid(c,'job');}
 // Enumerations and identifiers.
 for(const via of ['owner','session','Relay','',null])invalid(change(c=>{c.via=via;}),'via');
 for(const tier of ['Draft','preview','',0,false,undefined])invalid(change(c=>{c.tier=tier;}),'tier');
 for(const id of ['','I-w','I-w:draft','../script','script ','shot one:clip','x'.repeat(101)+':clip',5,null])invalid(change(c=>{c.inputs[0].node_id=id;}),'inputs.0.node_id');
 for(const hash of ['','abc',sha('x').toUpperCase(),sha('x')+'0',sha('x').slice(1),5,null])invalid(change(c=>{c.inputs[0].sha256=hash;}),'inputs.0.sha256');
 invalid(change(c=>{c.inputs.push({node_id:'voice',sha256:sha('again')});}),'inputs');
 for(const id of ['','note-1','00000000-0000-4000-8000-00000000000','LEAK',5,null])invalid(change(c=>{c.addresses_note_ids=[id];}),'addresses_note_ids.0');
 invalid(change(c=>{c.addresses_note_ids=[c.addresses_note_ids[0],c.addresses_note_ids[0]];}),'addresses_note_ids');
 for(const provider of ['','Higgsfield','h','higgs field','-x',5])invalid(change(c=>{c.job.provider=provider;}),'job.provider');
 for(const job of ['','job id','job/1','x'.repeat(161),5,null])invalid(change(c=>{c.job.job_id=job;}),'job.job_id');
 for(const when of ['','yesterday','2026-10-08','2026-10-08T11:58:00','2026-13-45T99:00:00Z',1759924680000,null])invalid(change(c=>{c.job.submitted_at=when;}),'job.submitted_at');
 for(const historic of ['false',0,null,undefined])invalid(change(c=>{c.job.historic=historic;}),'job.historic');
 for(const charge of [null,12,'12',{amount_minor:12,scale:2},{amount_minor:-1,scale:2,unit:'HF'},{amount_minor:1.5,scale:2,unit:'HF'},{amount_minor:1e13,scale:2,unit:'HF'},{amount_minor:12,scale:7,unit:'HF'},{amount_minor:12,scale:2,unit:'hf'},{amount_minor:12,scale:2,unit:'HF credits'},{amount_minor:'12',scale:2,unit:'HF'}])invalid(change(c=>{c.job.charge=charge;}),'job.charge');
 invalid(change(c=>{c.unlocks[0].quote=12;}),'unlocks.0.quote');invalid(change(c=>{c.gate_seen={line_revision:-1,plan_version:3,checked_at:'2026-10-08T11:59:55.000Z'};}),'gate_seen.line_revision');invalid(change(c=>{c.gate_seen.checked_at='just now';}),'gate_seen.checked_at');
 // A check is always advisory and always says what it could and could not perceive.
 for(const advisory of [false,'true',1,null])invalid(change(c=>{c.checks[0].advisory=advisory;}),'checks.0.advisory');
 for(const key of ['name','result','could_perceive','could_not_perceive','advisory']){const c=good();delete c.checks[0][key];invalid(c,'checks.0');}
 // Bounds on every list.
 const many=(n,item)=>Array.from({length:n},(_,i)=>item(i));
 valid(change(c=>{c.unlocks=many(3,i=>({label:'Next job '+i,quote:HF(100)}));}));invalid(change(c=>{c.unlocks=many(4,i=>({label:'Next job '+i,quote:HF(100)}));}),'unlocks');
 valid(change(c=>{c.checks=many(6,()=>good().checks[0]);}));invalid(change(c=>{c.checks=many(7,()=>good().checks[0]);}),'checks');
 const noteId=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
 valid(change(c=>{c.addresses_note_ids=many(20,noteId);}));invalid(change(c=>{c.addresses_note_ids=many(21,noteId);}),'addresses_note_ids');
 valid(change(c=>{c.open_questions=many(6,i=>'Question '+i);}));invalid(change(c=>{c.open_questions=many(7,i=>'Question '+i);}),'open_questions');
 // The shape takes as many inputs as a draft cut names (64); a job at any other step is held to twelve when it is placed (production-line-draft-cut).
 valid(change(c=>{c.inputs=many(64,i=>({node_id:'shot-'+i+':clip',sha256:sha(i)}));}));invalid(change(c=>{c.inputs=many(65,i=>({node_id:'shot-'+i+':clip',sha256:sha(i)}));}),'inputs');
 for(const key of ['inputs','unlocks','checks','addresses_note_ids','open_questions'])for(const junk of [null,{},'x',5])invalid(change(c=>{c[key]=junk;}),key);
 // Every text field is bounded, on one line, and free of URLs, paths and credential shapes.
 const fields=[['produced_by',60,(c,v)=>{c.produced_by=v;}],['job.account_ref',160,(c,v)=>{c.job.account_ref=v;}],['job.model',120,(c,v)=>{c.job.model=v;}],['unlocks.0.label',120,(c,v)=>{c.unlocks[0].label=v;}],['checks.0.name',80,(c,v)=>{c.checks[0].name=v;}],['checks.0.result',200,(c,v)=>{c.checks[0].result=v;}],['checks.0.could_perceive',300,(c,v)=>{c.checks[0].could_perceive=v;}],['checks.0.could_not_perceive',300,(c,v)=>{c.checks[0].could_not_perceive=v;}],['open_questions.0',300,(c,v)=>{c.open_questions[0]=v;}]];
 const unsafe=['see https://example.com/take','file:///Users/x/take.png','/Users/someone/renders/take.png','~/renders/take.png','./out/take.png','www.example.com','key sk-abcdefghijklmnop1234','Bearer abcdefghijkl0123456789','password: hunter2-long'];
 for(const text of unsafe)assert.ok(unsafeText(text,300),'Fixture is not unsafe: '+text);
 for(const [where,max,set] of fields){
  valid(change(c=>set(c,'a'.repeat(max))));invalid(change(c=>set(c,'a'.repeat(max+1))),where);
  for(const text of unsafe.filter(t=>t.length<=max))assert.ok(invalid(change(c=>set(c,text)),where).some(e=>/URLs, local paths or access credentials/.test(e)));
  for(const text of ['',' ','  padded','padded ','two\nlines','tab\there','bell'+String.fromCharCode(7),'esc'+String.fromCharCode(27)+'[2J','sep'+String.fromCharCode(0x2028)+'x',5,null,{},['x']])invalid(change(c=>set(c,text)),where);
  // Controls of the second range, direction overrides, zero-width marks and half pairs draw nothing and can redraw the words beside them on the owner's screen.
  for(const code of [0x9b,0x85,0x202e,0x202d,0x2066,0x200b,0x200d,0xfeff,0xad,0x2029,0xd800])invalid(change(c=>set(c,'plain'+String.fromCharCode(code)+'words')),where);
  for(const fine of ['Sample A bar · take 2','naïve café','ok 😀'])valid(change(c=>set(c,fine)));
 }
 // The pattern-bound fields cannot carry a host name or a key either.
 assert.ok(invalid(change(c=>{c.job.provider='www.example.com';}),'job.provider'));assert.ok(invalid(change(c=>{c.job.job_id='sk-abcdefghijklmnop1234';}),'job.job_id'));
 console.log('PASS: candidate shape is strict at every level, each list is bounded, every text field is bounded plain text, and the fields only the server may set are refused from a session');
}

// The largest description a session can attach, with the largest version beside it, fits in the room the gate keeps free before it reads full.
{
 const W=n=>'語'.repeat(n),step=i=>('s'.repeat(99)+i).slice(-100)+':reference',digits=i=>String(i%10).repeat(64),amount={amount_minor:1e12,scale:6,unit:'A'+'B'.repeat(19)},id=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),bytes=value=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
 const largest=valid({via:'relay',produced_by:W(60),tier:'final',inputs:Array.from({length:12},(_,i)=>({node_id:step(i),sha256:digits(i)})),job:{provider:'p'.repeat(60),account_ref:W(160),job_id:'j'.repeat(160),model:W(120),submitted_at:'2026-10-08T11:58:00.000+14:00',charge:amount,historic:false},unlocks:Array.from({length:3},()=>({label:W(120),quote:amount})),checks:Array.from({length:6},()=>({name:W(80),result:W(200),could_perceive:W(300),could_not_perceive:W(300),advisory:true})),addresses_note_ids:Array.from({length:20},(_,i)=>id(i)),open_questions:Array.from({length:6},()=>W(300)),gate_seen:{line_revision:Number.MAX_SAFE_INTEGER,plan_version:Number.MAX_SAFE_INTEGER,checked_at:'2026-10-08T11:59:55.000+14:00'}});
 const record=bytes({[id(1)]:{...largest,bought_before_approval:false,withdrawn_at:'2026-10-08T11:59:55.000Z'}}),version=bytes({id:id(1),node_id:step(1),number:300,asset_id:id(2),name:W(240),hash:digits(1),size:100*1024*1024,mime:'video/quicktime',duration_ms:14400000,input_versions:Object.fromEntries(Array.from({length:12},(_,i)=>[step(i),id(i)])),created_at:'2026-10-08T11:59:55.000Z',created_by:'x'.repeat(200)});
 assert.ok(record>25000&&record+version<=model.LINE_LIMITS.placement_bytes,'The largest file a session can place takes '+(record+version)+' bytes, more than the room the gate keeps free');

 // RELEASE 20. A candidate may also carry claims and an option. Without them it validates, and stores, to the bytes it always did.
 for(const raw of [good(),largest,change(c=>{c.job=null;c.tier=null;c.inputs=[];c.unlocks=[];c.checks=[];c.addresses_note_ids=[];c.open_questions=[];c.gate_seen=null;})]){
  const now=validateCandidate(raw),was=r19.candidates.validateCandidate(raw);assert.equal(JSON.stringify(now.candidate),JSON.stringify(was.candidate),'a candidate with neither key is the candidate release 19 stored');assert.deepEqual(now.errors,was.errors);
  assert.ok(!('claims' in now.candidate)&&!('option' in now.candidate),'an absent key stays absent');
 }
 assert.ok(bytes(largest)<=CANDIDATE_LIMITS.bytes,'the largest candidate release 19 took ('+bytes(largest)+' bytes) is under the byte limit, so nothing that validated before is turned away');
 assert.equal(r19.candidates.validateCandidate({...good(),claims:{card:{sha256:sha('c')}}}).candidate,null,'release 19 refuses a candidate with a key it does not know');assert.equal(r19.candidates.validateCandidate({...good(),option:{set:'11111111-1111-4111-8111-111111111111',lead:true}}).candidate,null);
 // The claims block, each part alone and all together, rebuilt field by field in one order.
 const SET='11111111-1111-4111-8111-111111111111',guard={pass_at:'2026-10-08T11:57:30.000Z',used_at:'2026-10-08T11:58:00.000Z',quote:HF(275),prompt_matched:true},people=[{name:'Dr. Reed',scores:[850,800,870]},{name:'Jordan',scores:[810,820,800]}];
 const full={guard,lessons:{card:[7],na:[3],not_followed:[{how:'the chair cannot be hidden in a wide',n:2}],followed:[{n:1,how:'camera on her left'}]},likeness:{people},card:{sha256:sha('card')}};
 const out=valid({...good(),tier:null,inputs:[],option:{lead:false,set:SET},claims:full});
 assert.deepEqual(Object.keys(out),['via','produced_by','tier','inputs','job','unlocks','checks','addresses_note_ids','open_questions','gate_seen','claims','option']);assert.deepEqual(Object.keys(out.claims),['card','likeness','lessons','guard']);assert.deepEqual(Object.keys(out.claims.lessons),['followed','not_followed','na','card']);assert.deepEqual(out.option,{set:SET,lead:false});assert.deepEqual(out.claims,{card:full.card,likeness:{people},lessons:{followed:full.lessons.followed,not_followed:[{n:2,how:'the chair cannot be hidden in a wide'}],na:[3],card:[7]},guard});
 assert.notEqual(out.claims,full);assert.notEqual(out.claims.likeness.people,people);
 for(const [key,value] of Object.entries(full))assert.deepEqual(valid({...good(),claims:{[key]:value}}).claims,{[key]:key==='lessons'?out.claims.lessons:value},'claims.'+key+' alone');
 assert.deepEqual(valid({...good(),claims:{likeness:{none:'Hands and a cup only'}}}).claims,{likeness:{none:'Hands and a cup only'}});assert.deepEqual(valid({...good(),claims:{guard:{...guard,prompt_matched:null}}}).claims.guard.prompt_matched,null);
 const claim=(claims,where)=>invalid({...good(),claims},where),sayNo=(option,where)=>invalid({...good(),option},where);
 claim({},'claims');claim(null,'claims');claim([],'claims');claim({approved:true},'claims');claim({card:{sha256:sha('c')},beside:'alternate'},'claims');
 claim({card:{sha256:'short'}},'claims.card.sha256');claim({card:{}},'claims.card');claim({card:{sha256:sha('c'),number:2}},'claims.card');
 // Likeness: one to four people, each named once with exactly three whole scores from 0 to 1000, or the session's word that nobody real is in frame. Never both.
 claim({likeness:{}},'claims.likeness');claim({likeness:{people:[]}},'claims.likeness.people');claim({likeness:{people:Array.from({length:5},(_,i)=>({name:'P'+i,scores:[800,800,800]}))}},'claims.likeness.people');
 for(const scores of [[800,800],[800,800,800,800],[8.5,8,8.7],[800,800,1001],[800,800,-1],['800',800,800],null])claim({likeness:{people:[{name:'Dr. Reed',scores}]}},'claims.likeness.people.0.scores');
 claim({likeness:{people:[{name:'',scores:[800,800,800]}]}},'claims.likeness.people.0.name');claim({likeness:{people:[{name:'x'.repeat(61),scores:[800,800,800]}]}},'claims.likeness.people.0.name');claim({likeness:{people:[{name:'<b>Dr</b>',scores:[800,800,800]}]}},'claims.likeness.people.0.name');
 claim({likeness:{people:[{name:'Dr. Reed',scores:[800,800,800]},{name:'dr. reed',scores:[900,900,900]}]}},'claims.likeness.people');claim({likeness:{people:[{name:'Dr. Reed',scores:[800,800,800],passed:true}]}},'claims.likeness.people.0');
 claim({likeness:{none:''}},'claims.likeness.none');claim({likeness:{none:'x'.repeat(161)}},'claims.likeness.none');claim({likeness:{none:'see https://example.com/x'}},'claims.likeness.none');claim({likeness:{none:'Nobody',people:[]}},'claims.likeness');claim({likeness:{none:'Nobody',ok:true}},'claims.likeness');
 assert.ok(valid({...good(),claims:{likeness:{people:Array.from({length:4},(_,i)=>({name:'語'.repeat(59)+i,scores:[0,1000,500]}))}}}));
 // Lessons: the four lists, a number once across them, at most 24.
 claim({lessons:{followed:[],not_followed:[],na:[]}},'claims.lessons');claim({lessons:{followed:[{n:1,how:'a'}],not_followed:[],na:[],card:[1]}},'claims.lessons.card.0');claim({lessons:{followed:[{n:1,how:'x'.repeat(101)}],not_followed:[],na:[],card:[]}},'claims.lessons.followed.0.how');claim({lessons:{followed:[],not_followed:[],na:Array.from({length:25},(_,i)=>i+1),card:[]}},'claims.lessons');claim({lessons:{followed:[{n:1,how:'<i>yes</i>'}],not_followed:[],na:[],card:[]}},'claims.lessons.followed.0.how');
 // The guard's record: two times, a quote and whether the prompt matched. No tool input, no prompt and no path has a place in it.
 claim({guard:{...guard,prompt_matched:'yes'}},'claims.guard.prompt_matched');claim({guard:{...guard,pass_at:'soon'}},'claims.guard.pass_at');claim({guard:{...guard,quote:2.75}},'claims.guard.quote');claim({guard:{...guard,prompt:'A woman at a desk'}},'claims.guard');claim({guard:{pass_at:guard.pass_at}},'claims.guard');
 // The option: a version 4 UUID for the set, and whether this still is the lead.
 for(const lead of [true,false])assert.deepEqual(valid({...good(),option:{set:SET,lead}}).option,{set:SET,lead});
 sayNo({set:SET},'option');sayNo({set:SET,lead:'yes'},'option.lead');sayNo({set:'set-1',lead:true},'option.set');sayNo({set:'ABCDEF12-1111-4111-8111-111111111111',lead:true},'option.set');assert.ok(valid({...good(),option:{set:'abcdef12-1111-4111-8111-111111111111',lead:true}}));sayNo({set:'11111111-1111-1111-8111-111111111111',lead:true},'option.set');sayNo({set:SET,lead:true,letter:'B'},'option');sayNo(null,'option');
 // What only the server sets is refused from a session, in a candidate and inside its claims.
 for(const key of ['beside','held','no_guard_record'])invalid({...good(),[key]:key==='held'?{person:'x',mean_hundredths:900,min_hundredths:800}:key==='beside'?'held_back':true},'candidate');
 // ROOM, in bytes with three-byte text. The claims block is at most 3,000 bytes as stored.
 const how=(n,chars,text='語')=>({followed:Array.from({length:n},(_,i)=>({n:999900+i,how:text.repeat(chars)})),not_followed:[],na:[],card:[]}),widest={card:{sha256:digits(3)},likeness:{people:Array.from({length:4},(_,i)=>({name:W(59)+i,scores:[1000,1000,1000]}))},guard:{pass_at:'2026-10-08T11:59:55.000+14:00',used_at:'2026-10-08T11:59:55.000+14:00',quote:amount,prompt_matched:false}};
 let most=0;for(const count of [5,6,7,12,24])for(let chars=1;chars<=100;chars++){const claims={...widest,lessons:how(count,chars)},size=bytes({card:claims.card,likeness:claims.likeness,lessons:claims.lessons,guard:claims.guard});if(size<=CLAIM_LIMITS.claim_bytes){valid({...good(),claims});most=Math.max(most,size);}else assert.match(invalid({...good(),claims},'claims')[0],/^claims: keep the claims under 3000 bytes$/);}
 assert.ok(most>2950&&most<=3000,'the largest claims block that validates takes '+most+' bytes');
 assert.match(invalid({...good(),claims:{lessons:how(24,100)}},'claims')[0],/keep the claims under 3000 bytes/);assert.ok(valid({...good(),claims:{lessons:how(24,90,'h')}}),'24 answers of 90 plain letters fit');
 assert.match(invalid({...good(),claims:{lessons:how(24,100,'h'),likeness:widest.likeness}},'claims')[0],/keep the claims under 3000 bytes/,'24 answers at their full 100 letters with four people do not: the tool says so and the session shortens them');
 // The largest candidate that validates, with its version and everything the server adds beside it, fits the room the gate keeps free.
 const slim=k=>({...largest,open_questions:largest.open_questions.map((q,i)=>i===0?W(300-k):q)});let biggest=null;
 for(const claims of [{card:widest.card},{likeness:{none:W(100)}},{likeness:{people:[{name:W(60),scores:[1000,1000,1000]}]}},{card:widest.card,likeness:{none:W(40)}}]){const c=validateCandidate({...largest,claims,option:{set:SET,lead:false}});if(c.candidate&&(!biggest||bytes(c.candidate)>bytes(biggest)))biggest=c.candidate;else if(!c.candidate)assert.match(c.errors[0],/^candidate: keep the whole description, with its claims, under 28390 bytes$/);}
 for(let k=0;k<=300;k+=5){const c=validateCandidate({...slim(k),claims:{...widest,lessons:how(5,89)},option:{set:SET,lead:false}});if(c.candidate){assert.ok(bytes(c.candidate)<=CANDIDATE_LIMITS.bytes);if(bytes(c.candidate)>bytes(biggest))biggest=c.candidate;}}
 for(let wide=0;wide<=120;wide++)for(let pad=0;pad<3;pad++){const c=validateCandidate({...largest,claims:{card:widest.card,likeness:{none:W(wide)+'x'.repeat(pad+1)}},option:{set:SET,lead:false}});if(c.candidate&&bytes(c.candidate)>bytes(biggest))biggest=c.candidate;}
 assert.ok(biggest&&bytes(biggest)>CANDIDATE_LIMITS.bytes-8&&bytes(biggest)<=CANDIDATE_LIMITS.bytes,'the largest candidate found takes '+(biggest&&bytes(biggest))+' bytes');
 const beside={beside:'held_back',held:{person:W(60),mean_hundredths:1000,min_hundredths:1000},no_guard_record:true},stored=bytes({[id(1)]:{...biggest,bought_before_approval:false,withdrawn_at:'2026-10-08T11:59:55.000Z',...beside}});
 assert.ok(stored+version<=model.LINE_LIMITS.placement_bytes,'the largest file a session can place with claims takes '+(stored+version)+' bytes of '+model.LINE_LIMITS.placement_bytes);assert.ok(model.LINE_LIMITS.placement_bytes-stored-version<64,'and the limit is not looser than it has to be');
 // A 40-shot commercial with two stills, a 480p draft and a 1080p final for each shot, each with the claims a real session writes, fits the room descriptions have.
 const lessonsOf=n=>({followed:Array.from({length:n},(_,i)=>({n:i+1,how:'camera on her left as the script says, window kept behind her — vérifié'})),not_followed:[],na:[n+1,n+2,n+3],card:[n+4,n+5]});
 const real=(shot,kind)=>({...valid({via:'relay',produced_by:'cove-commercial',tier:kind==='draft'||kind==='final'?kind:null,inputs:kind==='still'?[]:[{node_id:shot+':reference',sha256:sha(shot)},...(kind==='final'?[{node_id:shot+':clip',sha256:sha(shot+'d')}]:[])],job:{provider:'higgsfield',account_ref:'main credits workspace',job_id:'9f2c1a7e-1111-4222-8333-'+sha(shot+kind).slice(0,12),model:kind==='still'?'GPT Image 2.5 Sunburst':'Seedance 2.5 '+(kind==='final'?'1080p':'480p'),submitted_at:'2026-10-08T11:58:00Z',charge:HF(kind==='still'?275:kind==='draft'?1800:7200),historic:false},unlocks:[{label:kind==='final'?'the full cut':'the next job for this shot',quote:HF(1800)}],checks:[{name:'likeness panel',result:'8.4 of 10 across three blind reviewers, lowest 8.0',could_perceive:'aligned face crops from the frame at full size',could_not_perceive:'motion, voice and anything outside the crops',advisory:true},{name:'continuity',result:'wardrobe and props match the approved still',could_perceive:'the frame set beside the approved reference',could_not_perceive:'sound and timing',advisory:true}],addresses_note_ids:[id(7),id(8)],open_questions:['Is the bar sign allowed in frame, or should it be covered?'],gate_seen:{line_revision:412,plan_version:3,checked_at:'2026-10-08T11:59:55.000Z'},claims:{card:{sha256:sha('card '+shot)},likeness:{people:[{name:'Dr. Reed',scores:[850,800,870]},{name:'Sample A Märtens',scores:[810,820,800]}]},lessons:lessonsOf(12),guard:{pass_at:'2026-10-08T11:57:30.000Z',used_at:'2026-10-08T11:58:00.000Z',quote:HF(275),prompt_matched:true}},...(kind==='still'?{option:{set:SET,lead:true}}:{})}),bought_before_approval:false,withdrawn_at:null});
 const registry={};let n=0;for(let s=1;s<=40;s++)for(const kind of ['still','still','draft','final'])registry[id(1000+(++n))]=real('shot-'+String(s).padStart(2,'0'),kind);
 assert.equal(Object.keys(registry).length,160);assert.ok(bytes(registry)<=model.LINE_LIMITS.candidate_bytes-model.LINE_LIMITS.placement_bytes,'160 files with their claims take '+bytes(registry)+' bytes of the '+model.LINE_LIMITS.candidate_bytes+' descriptions may take, and the gate still reads review');
 const each=Math.round(bytes(registry)/160);assert.ok(each>1800&&each<3200,'one such record is about '+each+' bytes');
 console.log('PASS: a candidate with no claims and no option is the candidate release 19 stored, byte for byte; claims and the option are rebuilt field by field in one order and refused in every other form; the claims block is held to 3,000 bytes and the whole candidate to '+CANDIDATE_LIMITS.bytes+'; the largest file a session can place, with claims and what the server adds beside it, takes '+(stored+version)+' of the '+model.LINE_LIMITS.placement_bytes+' bytes the gate keeps free; and a 40-shot commercial of 160 files with their claims takes '+bytes(registry)+' of the '+model.LINE_LIMITS.candidate_bytes+' bytes descriptions may take');
}

// 2. Refusals, each alone. Shot S2a is built through the application's own rules.
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';
function world(shots=[{id:'I-w',title:'Aftermath insert'},{id:'B-w',title:'Blue at the bar'}],speech=true){
 const line=model.seedLine('sample-a','Owner');line.revision=41;line.speech_required=speech;line.shots=shots;line.candidates={};const have={},marks=new Set();let n=0,clock=T0-3600000;
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0');
 const put=(id,stored)=>{const role=node(id).role,v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash:sha('bytes '+(++n)),size:100,mime:media(role),duration_ms:media(role).startsWith('image')||role==='script'?null:5000,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=1000),created_by:'owner'};line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]=stored?{tier:null,withdrawn_at:null,bought_before_approval:false,...stored}:{...OWNER_UPLOAD};return v;};
 const decide=(v,decision='approved',scopes=node(v.node_id).scopes,note='')=>{if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});const d={id:'d'+(++n),version_id:v.id,hash:v.hash,decision,scopes,note,actor:'owner',created_at:iso(clock+=1000),watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}};line.decisions.push(d);return d;};
 const note=(v,patch={})=>{const x={id:uuid(),node_id:v.node_id,version_id:v.id,text:'Fix this',blocking:true,start_ms:null,end_ms:null,x:null,y:null,created_by:'owner',created_at:iso(clock+=1000),resolved_at:null,resolved_by:null,resolution:null,...patch};line.notes.push(x);return x;};
 const resolve=x=>Object.assign(x,{resolved_at:iso(clock+=1000),resolved_by:'owner',resolution:'Fixed'});
 // The owner's mark. Where the application knows the mark it is recorded the application's way. On a tree that does not know it yet,
 // the steps below are opened the only way that tree allows and the marked step's state is then written by hand, which is all these rules read.
 const settle=id=>{for(const dep of node(id).depends_on)settle(dep);if(model.statusFor(line,id,have).state!=='approved')decide(put(id));};
 const mark=id=>{if(model.activeSkip)(line.skips??=[]).push({id:uuid(),node_id:id,reason:'Reviewed before this app',created_by:'owner',created_at:iso(clock+=1000),withdrawn_at:null});else{settle(id);marks.add(id);}};
 const status=id=>{const own=model.statusFor(line,id,have);return marks.has(id)?{...own,state:'skipped'}:own;};
 const statuses=()=>Object.fromEntries(model.nodes(line).map(x=>[x.id,status(x.id)]));
 const marked=id=>status(id).state==='skipped'||(model.activeSkip?!!model.activeSkip(line,id):marks.has(id));
 const snapshot=()=>({mode:'pilot',rollout:{project_id:'sample-a',stage:'review',updated_at:REVIEW_SINCE},line,steps:model.nodes(line).map(x=>({...x,...status(x.id),...(marked(x.id)?{skip:{created_at:iso(T0-7200000)}}:{})}))});
 // The file the relay would write: read five minutes into its own clock's future and confirmed 40 seconds later.
 const gate=()=>gateFor(snapshot(),iso(clock+5000)),file=()=>stampGate(gate(),iso(clock+345000),iso(clock+305000))||{...gate(),checked_at:iso(clock+345000),read_at:iso(clock+305000),answers:[]};
 const ask=more=>({now:clock+345000,project_id:'sample-a',...more});
 const current=id=>line.versions.find(v=>v.id===line.current[id]);
 return {line,have,node,put,decide,note,resolve,mark,status,statuses,snapshot,gate,file,ask,current,state:id=>status(id).state};
}
const job=(historic=false,submitted_at=historic?BEFORE:AFTER)=>({provider:'higgsfield',account_ref:'main credits workspace',job_id:'job-1',model:'Seedance 2.5',submitted_at,charge:HF(1200),historic});
const cand=(more={})=>valid({via:'relay',produced_by:'sampleA-commercial',tier:null,inputs:[],job:job(),unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,...more});
const said=new Set();let files=0;
const offerOf=(w,candidate,sha256)=>w.ask({tier:candidate.tier,send:candidate.inputs.map(i=>({step:i.node_id,sha256:i.sha256})),sha256,historic:candidate.job?.historic===true,submitted_at:candidate.job?candidate.job.submitted_at:null});
// The server's refusals and the gate rule the tool applies must agree on every case in this suite. Each offer is of a new file unless a case says which.
function refusals(w,step,candidate,sha256=sha('a new file '+(++files))){
 const before=JSON.stringify(w.line),frozen=freeze(clone(candidate)),out=candidateRefusals(w.line,step,frozen,w.statuses(),{sha256,review_since:REVIEW_SINCE});
 assert.equal(JSON.stringify(w.line),before,'candidateRefusals changed the line');for(const reason of out){assert.equal(typeof reason,'string');said.add(reason);}
 const gate=w.gate();assert.ok(readGate(gate),'The projection of this line is not a readable gate');
 const verdict=mayOffer(w.file(),step,offerOf(w,candidate,sha256));assert.notEqual(verdict.code,'stale_gate',verdict.verdict_line);
 assert.equal(verdict.ok,out.length===0,'The tool and the server disagree at '+step+': '+verdict.verdict_line+' | '+out.join(' | '));
 return out;
}
const only=(w,step,candidate,pattern,sha256)=>{const out=refusals(w,step,candidate,sha256);assert.equal(out.length,1,'Expected one refusal, got: '+out.join(' | '));assert.match(out[0],pattern);};
const none=(w,step,candidate,sha256)=>assert.deepEqual(refusals(w,step,candidate,sha256),[]);
{
 const w=world();const up={};for(const id of ['script','scene','voice']){up[id]=w.put(id);w.decide(up[id]);}
 // Nothing upstream is in the way of the script's dependents, and free work with no job is placed like any other.
 none(w,'animatic',cand());none(w,'animatic',cand({job:null}));none(w,'music',cand());
 // A locked step: a prerequisite that is neither approved nor marked.
 only(w,'I-w:reference',cand(),/^Approve Full animatic first$/);
 up.animatic=w.put('animatic');only(w,'I-w:reference',cand(),/^Approve Full animatic first$/);
 w.decide(up.animatic,'changes_requested',undefined,'Too slow');only(w,'I-w:reference',cand(),/^Approve Full animatic first$/);
 up.animatic=w.put('animatic');w.decide(up.animatic);none(w,'I-w:reference',cand());
 only(w,'nowhere:reference',cand(),/no step with that id/);
 // A second undecided version at the step, until the first is withdrawn.
 const still=w.put('I-w:reference',{});only(w,'I-w:reference',cand(),/waiting for the owner's decision/);
 w.line.candidates[still.id].withdrawn_at=iso(T0);none(w,'I-w:reference',cand());w.line.candidates[still.id].withdrawn_at=null;
 // Sent back with a must-fix pin: the retake is open. Once the retake is placed the step waits on the owner again, though it still reads blocked.
 w.decide(still,'changes_requested',undefined,'Wrong venue');const pin=w.note(still,{x:.4,y:.3});assert.equal(w.state('I-w:reference'),'blocked');none(w,'I-w:reference',cand());
 const retake=w.put('I-w:reference',{});assert.equal(w.state('I-w:reference'),'blocked');only(w,'I-w:reference',cand(),/waiting for the owner's decision/);
 // Replacing an approved version.
 w.resolve(pin);w.decide(retake);only(w,'I-w:reference',cand(),/^This step is approved\. A new version would replace an approved one$/);only(w,'script',cand({job:null}),/would replace an approved one/);
 // A draft or final tier on any step other than a clip.
 only(w,'B-w:reference',cand({tier:'draft'}),/^Only a clip can be offered as a draft or a final$/);only(w,'B-w:reference',cand({tier:'final'}),/^Only a clip/);only(w,'music',cand({tier:'draft'}),/^Only a clip/);
 // A clip names the approved reference it was made from, by the approved hash.
 const start={node_id:'I-w:reference',sha256:retake.hash},voice={node_id:'voice',sha256:up.voice.hash};
 none(w,'I-w:clip',cand({tier:'final',inputs:[start]}));none(w,'I-w:clip',cand({tier:'final',inputs:[start,voice]}));
 // No 480p draft is placed any more (2026-10-27): a draft is refused in one sentence, whatever else it names.
 only(w,'I-w:clip',cand({tier:'draft',inputs:[start]}),/^The 480p draft step left the line on 2026-10-27/);only(w,'I-w:clip',cand({tier:'draft',inputs:[start],job:job(true)}),/^The 480p draft step left the line/);
 only(w,'I-w:clip',cand({tier:'final',inputs:[]}),/^Name the approved reference this clip was made from$/);only(w,'I-w:clip',cand({tier:'final',inputs:[voice]}),/^Name the approved reference/);
 only(w,'I-w:clip',cand({tier:'final',inputs:[{node_id:'I-w:reference',sha256:still.hash}]}),/^The input named for Aftermath insert · photographic reference differs from the version the owner approved$/);
 only(w,'I-w:clip',cand({tier:'final',inputs:[start,{node_id:'voice',sha256:sha('other voice')}]}),/^The input named for Early voice proof differs/);
 only(w,'I-w:clip',cand({tier:'final',inputs:[start,{node_id:'script',sha256:up.script.hash}]}),/^Script is not a prerequisite of this step/);
 only(w,'I-w:clip',cand({tier:'final',inputs:[start,{node_id:'B-w:reference',sha256:retake.hash}]}),/is not a prerequisite of this step/);
 only(w,'I-w:clip',cand({tier:'final',inputs:[start,{node_id:'I-w:clip',sha256:retake.hash}]}),/^A 1080p first take names no draft of its own/);
 // A new clip is tagged. Work made before the loop may arrive untagged and says so.
 only(w,'I-w:clip',cand({inputs:[start]}),/^Tag a new clip as the 1080p final$/);only(w,'I-w:clip',cand({inputs:[start],job:null}),/^Tag a new clip/);none(w,'I-w:clip',cand({inputs:[start],job:job(true)}));
 // "Made before the loop" is the session's own word. It holds only for a job submitted before this commercial entered review, by the server's record of that time.
 none(w,'I-w:clip',cand({inputs:[start],job:job(true,REVIEW_SINCE)}));
 for(const when of [iso(T0-7199999),AFTER,'2027-10-08T11:58:00Z'])only(w,'I-w:clip',cand({inputs:[start],job:job(true,when)}),/^Only a job submitted before this commercial entered review is offered as made before the loop$/);
 only(w,'I-w:clip',cand({tier:'final',inputs:[start],job:job(true,AFTER)}),/^Only a job submitted before/);only(w,'B-w:reference',cand({job:job(true,AFTER)}),/^Only a job submitted before/);none(w,'B-w:reference',cand({job:job(true)}));
 for(const review_since of [null,undefined,'','this morning',5])assert.deepEqual(candidateRefusals(w.line,'I-w:clip',cand({inputs:[start],job:job(true)}),w.statuses(),{sha256:sha('old clip'),review_since}),['Only a job submitted before this commercial entered review is offered as made before the loop']);
 // The file offered is named by its SHA-256 and is never one of the files it was made from.
 only(w,'I-w:clip',cand({tier:'final',inputs:[start]}),/^The file offered is the same file as one of its inputs$/,retake.hash);only(w,'I-w:clip',cand({tier:'final',inputs:[start,voice]}),/^The file offered is the same file/,up.voice.hash);
 for(const offered of [undefined,null,{},{sha256:'abc',review_since:REVIEW_SINCE},{sha256:sha('x').toUpperCase(),review_since:REVIEW_SINCE},{review_since:REVIEW_SINCE}])assert.deepEqual(candidateRefusals(w.line,'I-w:clip',cand({tier:'final',inputs:[start]}),w.statuses(),offered),['Name the SHA-256 of the exact file offered']);
 // Draft, then final. The final over its approved draft is the single replacement of an approved version.
 // 1080p first (2026-10-20): a clip with no draft on record takes a 1080p final as its first take, from the same inputs, naming no draft of its own.
 none(w,'I-w:clip',cand({tier:'final',inputs:[start]}));only(w,'I-w:clip',cand({tier:'final',inputs:[start,{node_id:'I-w:clip',sha256:sha('no such draft')}]}),/^A 1080p first take names no draft of its own/);
 const draft=w.put('I-w:clip',{tier:'draft'});assert.deepEqual(refusals(w,'I-w:clip',cand({tier:'final',inputs:[start,{node_id:'I-w:clip',sha256:draft.hash}]})),['This step already holds a version waiting for the owner\'s decision. Withdraw it before offering another','A 1080p final needs the 480p draft of this clip approved first']);
 w.decide(draft);const own={node_id:'I-w:clip',sha256:draft.hash};
 none(w,'I-w:clip',cand({tier:'final',inputs:[start,own]}));
 // The approved draft itself is never its own final, whether or not it is named as the input.
 only(w,'I-w:clip',cand({tier:'final',inputs:[start,own]}),/^The file offered is the same file as one of its inputs$/,draft.hash);
 assert.deepEqual(candidateRefusals(w.line,'I-w:clip',cand({tier:'final',inputs:[start]}),w.statuses(),{sha256:draft.hash,review_since:REVIEW_SINCE}),['Name the approved draft this final was made from, by its exact hash','The file offered is the same file as one of its inputs']);
 only(w,'I-w:clip',cand({tier:'final',inputs:[start]}),/^Name the approved draft this final was made from, by its exact hash$/);
 only(w,'I-w:clip',cand({tier:'final',inputs:[start,{node_id:'I-w:clip',sha256:sha('another draft')}]}),/^Name the approved draft/);
 assert.deepEqual(refusals(w,'I-w:clip',cand({tier:'draft',inputs:[start]})),[NO_DRAFT,'This step is approved. A new version would replace an approved one']);only(w,'I-w:clip',cand({inputs:[start],job:job(true)}),/would replace an approved one/);
 // An approved draft never opens the final cut.
 for(const id of ['B-w:reference','music','endcard']){const v=w.put(id);w.decide(v);}
 const other=w.put('B-w:clip',{tier:'draft'});w.decide(other);
 assert.deepEqual(refusals(w,'final',cand({job:null})),['Aftermath insert · native clip is approved as a 480p draft only, and its 1080p final has to be approved first','Blue at the bar · native clip is approved as a 480p draft only, and its 1080p final has to be approved first']);
 // The final is placed over the draft; sent back, it is retaken from the same approved draft; approved, the step is finished.
 const final=w.put('I-w:clip',{tier:'final'});w.decide(final,'changes_requested',undefined,'Hands flicker');none(w,'I-w:clip',cand({tier:'final',inputs:[start,own]}));only(w,'I-w:clip',cand({tier:'draft',inputs:[start]}),/^The 480p draft step left the line/);
 const final2=w.put('I-w:clip',{tier:'final'});w.decide(final2);only(w,'I-w:clip',cand({tier:'final',inputs:[start,own]}),/would replace an approved one/);
 const bfinal=w.put('B-w:clip',{tier:'final'});w.decide(bfinal);none(w,'final',cand({job:null}));
 console.log('PASS: each refusal fires alone (locked step, second undecided version, replacing an approved version, tier on a step that is no clip, missing or mismatched reference, untagged new clip), and the final over its approved draft is the one replacement allowed');
}
// The owner takes back the approval of a draft that a final already stands over. From then that draft backs no final: the server refuses one, the tool's
// check reads locked, and a new draft is open. An older draft he approved before it never stands in for it.
{
 const w=world([{id:'I-w',title:'Aftermath insert'}]);for(const id of ['script','scene','voice','animatic','I-w:reference']){const v=w.put(id);w.decide(v);}
 const clip=w.node('I-w:clip'),still=w.current('I-w:reference'),start={node_id:'I-w:reference',sha256:still.hash},sent=[{step:'I-w:reference',sha256:still.hash}],named=()=>approvedDraftVersionOf(w.line,clip,w.state('I-w:clip'));
 const check=(tier,draft)=>mayProduce(w.file(),'I-w:clip',w.ask({quote:2,tier,send:draft?[...sent,{step:'I-w:clip',sha256:draft.hash}]:sent})).code,gateDraft=()=>{const g=w.gate();assert.ok(readGate(g));return g.steps.find(s=>s.id==='I-w:clip').approved_draft_sha256;};
 assert.equal(named(),null);const first=w.put('I-w:clip',{tier:'draft'});assert.equal(named(),null);w.decide(first);assert.deepEqual(named(),{version_id:first.id,sha256:first.hash});assert.equal(approvedDraftOf(w.line,clip,w.state('I-w:clip')),first.hash);
 const own={node_id:'I-w:clip',sha256:first.hash},final=w.put('I-w:clip',{tier:'final'});assert.deepEqual(named(),{version_id:first.id,sha256:first.hash});assert.equal(gateDraft(),first.hash);
 only(w,'I-w:clip',cand({tier:'final',inputs:[start,own]}),/waiting for the owner's decision/);
 // The take-back is one decision on the draft. The final is still the current version and still waits on him.
 w.decide(first,'withdrawn');assert.equal(named(),null);assert.equal(gateDraft(),null);assert.equal(w.state('I-w:clip'),'review');
 w.decide(final,'changes_requested',undefined,'Hands flicker');assert.equal(w.state('I-w:clip'),'changes_requested');
 // Read as the gate reads it, the draft he took back no longer stands beneath anything: no final is made from it, and a 1080p first take, naming no draft, is open. A new draft is refused (2026-10-27).
 only(w,'I-w:clip',cand({tier:'final',inputs:[start,own]}),/^A 1080p first take names no draft of its own/);assert.equal(check('final',first),'input_mismatch');none(w,'I-w:clip',cand({tier:'final',inputs:[start]}));assert.equal(check('final'),'pass');
 only(w,'I-w:clip',cand({tier:'draft',inputs:[start]}),/^The 480p draft step left the line/);assert.equal(check('draft'),'locked');
 // A second draft is approved and its final arrives. The first draft is approved again in the record of this test, as a draft he never took back would be.
 w.line.decisions=w.line.decisions.filter(d=>!(d.version_id===first.id&&d.decision==='withdrawn'));
 const second=w.put('I-w:clip',{tier:'draft'});w.decide(second);const final2=w.put('I-w:clip',{tier:'final'});assert.deepEqual(named(),{version_id:second.id,sha256:second.hash});
 w.decide(second,'withdrawn');w.decide(final2,'changes_requested',undefined,'Still flickers');assert.equal(named(),null,'an older approved draft stood in for the one he took back');assert.equal(gateDraft(),null);
 for(const draft of [first,second]){only(w,'I-w:clip',cand({tier:'final',inputs:[start,{node_id:'I-w:clip',sha256:draft.hash}]}),/^A 1080p first take names no draft of its own/);assert.equal(check('final',draft),'input_mismatch');}
 console.log('PASS: the approval of a draft beneath a final that is not approved can be taken back; from then no final is placed or opened from it, a 1080p first take naming no draft is open while a new draft is refused, and no older approved draft stands in for it');
}
// "Bought before approval" is stamped when a session's file is placed: its job was reported as submitted before the newest approval or mark the step rests
// on, all the way up. A step locked from further up is locked, so a job submitted then is flagged like one submitted before its own reference was approved.
{
 const bought=(w,submitted_at,tier='draft')=>boughtBeforeApproval(w.snapshot(),w.node('I-w:clip'),{tier,job:job(false,submitted_at)},iso(T0)),after=d=>iso(Date.parse(d.created_at)+500),before=d=>iso(Date.parse(d.created_at)-500);
 const build=()=>{const w=world([{id:'I-w',title:'Aftermath insert'}]),v={},ok={};for(const id of ['script','scene','voice','animatic','I-w:reference']){v[id]=w.put(id);ok[id]=w.decide(v[id]);}return {w,v,ok,honest:after(ok['I-w:reference'])};};
 // A job submitted once everything above the clip was approved carries no stamp. One submitted before its reference was approved does. Free work and work made before the loop never do.
 {const {w,ok,honest}=build();assert.equal(bought(w,honest),false);assert.equal(bought(w,before(ok['I-w:reference'])),true);assert.equal(bought(w,before(ok.script)),true);
  for(const none of [null,job(true,before(ok.script))])assert.equal(boughtBeforeApproval(w.snapshot(),w.node('I-w:clip'),{tier:'draft',job:none},iso(T0)),false);}
 // He took an approval further up back and gave it again after the job was submitted. The clip read locked in between, and the reference keeps its old approval time.
 for(const id of ['animatic','script']){const {w,v,honest}=build();w.decide(v[id],'withdrawn');assert.equal(w.state('I-w:clip'),'locked');w.decide(v[id]);assert.deepEqual([w.state('I-w:reference'),w.state('I-w:clip')],['approved','ready']);assert.equal(bought(w,honest),true,id);}
 // The same when he held a step further up with a must-fix note and resolved it, and when he sent that step back and approved it again.
 {const {w,v,honest}=build(),pin=w.note(v.animatic,{start_ms:0});assert.equal(w.state('I-w:clip'),'locked');w.resolve(pin);assert.equal(w.state('I-w:clip'),'ready');assert.equal(bought(w,honest),true);}
 {const {w,v,honest}=build();w.decide(v.animatic,'changes_requested',undefined,'Hold everything');w.decide(v.animatic);assert.equal(w.state('I-w:clip'),'ready');assert.equal(bought(w,honest),true);}
 // A line that begins review past its early steps: the animatic and the voice are marked, and the script and the scene hold nothing. A mark stands on its
 // own, so nothing above it is asked for, and an honest job carries no stamp.
 {const w=world([{id:'I-w',title:'Aftermath insert'}]);w.mark('voice');w.mark('animatic');const ok=w.decide(w.put('I-w:reference'));assert.deepEqual([w.state('script'),w.state('scene'),w.state('I-w:clip')],['ready','locked','ready']);
  assert.equal(bought(w,after(ok)),false);assert.equal(bought(w,before(ok)),true);assert.equal(bought(w,iso(T0-7200001)),true,'a job submitted before the marks were set');}
 // A direct prerequisite whose approval time cannot be read counts as early. A time that cannot be read further up is passed over.
 {const {w,ok,honest}=build();ok.animatic.created_at='this morning';assert.equal(bought(w,honest),false);ok['I-w:reference'].created_at='this morning';assert.equal(bought(w,iso(T0)),true);}
 // A 1080p final also rests on the approval of its draft, whether that draft is the current version or sits beneath a final he sent back.
 {const {w}=build(),draft=w.put('I-w:clip',{tier:'draft'}),ok=w.decide(draft);assert.equal(bought(w,before(ok),'final'),true);assert.equal(bought(w,after(ok),'final'),false);
  const final=w.put('I-w:clip',{tier:'final'});w.decide(final,'changes_requested',undefined,'Hands flicker');assert.equal(bought(w,before(ok),'final'),true);assert.equal(bought(w,after(ok),'final'),false);}
 console.log('PASS: bought before approval is stamped from every approval and mark a step rests on, all the way up; a mark stands on its own; an honest job on a fully approved line and on a line that begins past its early steps carries no stamp');
}
// What the home page may say beside a waiting file: since when it has waited, the charge the session reported for it and, when the session names exactly
// one job that approving would open, that job's quote. Each figure is the one on record with its own unit. Nothing is added up or converted.
{
 const w=world([{id:'I-w',title:'Aftermath insert'}]);for(const id of ['script','scene','voice','animatic']){const v=w.put(id);w.decide(v);}
 const still=w.put('I-w:reference',{});assert.equal(waitingSince(w.line,still),still.created_at);
 // An approval of part of it changes nothing. A take-back makes it wait again from that moment, and the newest take-back counts.
 w.decide(still,'approved',['realism']);assert.equal(waitingSince(w.line,still),still.created_at);w.decide(still);const first=w.decide(still,'withdrawn');assert.equal(w.state('I-w:reference'),'review');assert.equal(waitingSince(w.line,still),first.created_at);
 w.decide(still);const second=w.decide(still,'withdrawn');assert.equal(waitingSince(w.line,still),second.created_at);
 // A take-back of other bytes, or one whose time cannot be read, is passed over.
 const other=w.put('I-w:reference',{});assert.equal(waitingSince(w.line,other),other.created_at);second.created_at='just now';assert.equal(waitingSince(w.line,still),first.created_at);first.created_at=iso(Date.parse(still.created_at)-1000);assert.equal(waitingSince(w.line,still),still.created_at);
 const record=(more={})=>({...cand({job:{...job(),charge:HF(275)},unlocks:[{label:'480p draft of this shot',quote:HF(1200)}]}),bought_before_approval:false,withdrawn_at:null,...more});
 assert.deepEqual(reportedFigures(record()),{cost:'2.75 HF',opens:'12 HF'});assert.deepEqual(reportedFigures(record({job:null})),{opens:'12 HF'});assert.deepEqual(reportedFigures(record({unlocks:[]})),{cost:'2.75 HF'});
 // Two jobs to open are never added up, and a charge in another unit keeps that unit.
 assert.deepEqual(reportedFigures(record({unlocks:[{label:'Draft',quote:HF(1200)},{label:'Voice',quote:HF(300)}]})),{cost:'2.75 HF'});
 assert.deepEqual(reportedFigures(record({job:{...job(),charge:{amount_minor:420,scale:2,unit:'USD'}},unlocks:[{label:'Draft',quote:{amount_minor:5,scale:0,unit:'ELEVEN_CHARS'}}]})),{cost:'4.2 USD',opens:'5 ELEVEN_CHARS'});
 // The owner's own file has neither, and a figure that cannot be read is left out.
 for(const none of [OWNER_UPLOAD,{...OWNER_UPLOAD,placed_from:{version_id:'x',sha256:sha('x')}},null,undefined,'record',[],{}])assert.deepEqual(reportedFigures(none),{});
 for(const charge of [null,{amount_minor:2.5,scale:0,unit:'HF'},{amount_minor:-1,scale:0,unit:'HF'},{amount_minor:1,scale:9,unit:'HF'},{amount_minor:1,scale:0,unit:'<b>HF</b>'},{amount_minor:1,scale:0,unit:'hf'},{amount_minor:1,scale:0},'2.75 HF'])assert.deepEqual(reportedFigures(record({job:{...job(),charge},unlocks:[{label:'Draft',quote:charge}]})),{},JSON.stringify(charge));
 assert.deepEqual(reportedFigures({...record(),via:'owner'}),{});assert.deepEqual(reportedFigures(record({unlocks:'12 HF'})),{cost:'2.75 HF'});
 console.log('PASS: a waiting file waits from when it was placed or from his last take-back of it; the charge and the single quote a session reported are given as recorded, never added up, and left out when they cannot be read');
}
// A marked prerequisite satisfies the lock, is never an approval and can never be named as an input.
{
 const w=world();for(const id of ['script','scene']){const v=w.put(id);w.decide(v);}
 w.mark('voice');assert.equal(w.state('voice'),'skipped');const animatic=w.put('animatic');w.decide(animatic);const still=w.put('I-w:reference');w.decide(still);
 const start={node_id:'I-w:reference',sha256:still.hash};
 none(w,'I-w:clip',cand({tier:'final',inputs:[start]}));
 only(w,'I-w:clip',cand({tier:'final',inputs:[start,{node_id:'voice',sha256:sha('a voice file')}]}),/^Early voice proof is marked as not reviewed here, so it cannot be named as an input$/);
 // Nothing is offered at a marked step: it would sit unseen.
 only(w,'voice',cand({job:null}),/^This step is marked as not reviewed here/);
 // A file at a marked step that the owner sent back: the step reads changes requested and what waits on it is held. It is still marked, so a session's
 // file is refused there, in the server's rule and in the tool's alike. Placed, it would return the step to "not reviewed here" and lift his request with no decision from him.
 if(model.activeSkip){
  const s=world();const script=s.put('script');s.decide(script);s.mark('scene');const own=s.put('scene');assert.equal(s.state('scene'),'skipped');
  s.decide(own,'changes_requested',undefined,'The camera path is wrong');assert.deepEqual([s.state('scene'),s.state('animatic')],['changes_requested','locked']);
  only(s,'scene',cand({job:null}),/^This step is marked as not reviewed here\. The owner withdraws the mark before a version is offered for it$/);
  assert.equal(mayProduce(s.file(),'scene',s.ask({quote:2})).code,'locked');assert.match(mayProduce(s.file(),'scene',s.ask({quote:2})).reason,/marked this step as not reviewed here/);
  // The same step sent back with a must-fix note reads blocked, and is refused the same way.
  const b=world();const first=b.put('script');b.decide(first);b.mark('scene');const held=b.put('scene');b.decide(held,'changes_requested',undefined,'Again');b.note(held,{start_ms:1000});assert.equal(b.state('scene'),'blocked');
  only(b,'scene',cand({job:null}),/^This step is marked as not reviewed here/);assert.equal(mayProduce(b.file(),'scene',b.ask({quote:2})).code,'locked');
  // Once he withdraws the mark the retake is open, as at any step he sent back.
  s.line.skips[0].withdrawn_at=iso(T0);assert.equal(s.state('scene'),'changes_requested');none(s,'scene',cand({job:null}));assert.equal(mayProduce(s.file(),'scene',s.ask({quote:2})).code,'pass');
 }
 // The mark is not an approval of anything: no step reads approved because of it, and no decision was written.
 if(model.activeSkip)assert.equal(w.line.decisions.filter(d=>w.line.versions.find(v=>v.id===d.version_id).node_id==='voice').length,0);assert.notEqual(w.state('voice'),'approved');
 console.log('PASS: a marked prerequisite satisfies the lock, cannot be named as an input and is never an approval; a marked step takes no candidate');
}

// The step's own state is read, never assumed: unknown is refused, locked is locked, and a clip whose tier is not on record is relied on for nothing.
{
 const w=world([{id:'I-w',title:'Aftermath insert'}]),up={};for(const id of ['script','scene','voice','animatic','I-w:reference']){up[id]=w.put(id);w.decide(up[id]);}
 const start={node_id:'I-w:reference',sha256:up['I-w:reference'].hash},offered={sha256:sha('one new file'),review_since:REVIEW_SINCE},told=(step,candidate,statuses)=>{const out=candidateRefusals(w.line,step,candidate,statuses,offered);for(const reason of out)said.add(reason);return out;};
 // The caller's statuses lack the step, or carry its state in another spelling. Neither is read as open: a new version over the approved reference is refused either way.
 const UNREAD=['The state of this step could not be read, so nothing is placed'],lacking={...w.statuses()};delete lacking['I-w:reference'];
 assert.deepEqual(told('I-w:reference',cand(),w.statuses()),['This step is approved. A new version would replace an approved one']);assert.deepEqual(told('I-w:reference',cand(),lacking),UNREAD);assert.deepEqual(told('I-w:reference',cand(),{}),UNREAD);
 for(const state of ['Approved','APPROVED','approved ','held','done','',undefined,null,5,{}])assert.deepEqual(told('I-w:reference',cand(),{...w.statuses(),'I-w:reference':{state,reasons:[]}}),UNREAD,String(state));
 const waiting=w.put('I-w:clip',{tier:'final'});assert.equal(w.state('I-w:clip'),'review');only(w,'I-w:clip',cand({tier:'final',inputs:[start]}),/waiting for the owner's decision/);
 assert.deepEqual(told('I-w:clip',cand({tier:'final',inputs:[start]}),{...w.statuses(),'I-w:clip':{state:'Review',reasons:[]}}),UNREAD);
 // A step the application reads as locked takes no version, whatever its prerequisites show. The reason given is the application's own.
 w.decide(waiting);const final=w.put('I-w:clip',{tier:'final'});w.decide(final);for(const id of ['music','endcard']){const v=w.put(id);w.decide(v);}
 none(w,'final',cand({job:null}));const orMark='Approve 3D scene & camera paths here or mark it as not reviewed here';
 assert.deepEqual(told('final',cand({job:null}),{...w.statuses(),final:{state:'locked',reasons:[orMark]}}),['This step is locked: '+orMark]);assert.deepEqual(told('final',cand({job:null}),{...w.statuses(),final:{state:'locked',reasons:[]}}),['This step is locked']);assert.deepEqual(told('final',cand({job:null}),{...w.statuses(),final:{state:'locked'}}),['This step is locked']);
 assert.deepEqual(told('music',cand({job:null}),{...w.statuses(),music:{state:'locked',reasons:['A hold the owner placed','It covers this step']}}),['This step is locked: A hold the owner placed; It covers this step']);
 // The full cut waits on every early step, approved here or marked, though only the animatic is its direct prerequisite.
 const early=more=>({...w.statuses(),animatic:{state:'skipped',reasons:[]},...more});
 assert.deepEqual(told('final',cand({job:null}),early({scene:{state:'review',reasons:[]}})),['Approve 3D scene & camera paths here or mark it as not reviewed here first']);assert.deepEqual(told('final',cand({job:null}),early({scene:{state:'skipped',reasons:[]}})),[]);
 assert.deepEqual(told('final',cand({job:null}),early({scene:{state:'ready',reasons:[]},voice:{state:'changes_requested',reasons:[]},final:{state:'locked',reasons:[orMark]}})),['Approve 3D scene & camera paths here or mark it as not reviewed here first','Approve Early voice proof here or mark it as not reviewed here first']);
 // Where the application knows the owner's mark, the same shape is built through its own status rule, and the tool's rule and the server's agree on it.
 if(model.activeSkip){
  const t=world([{id:'I-w',title:'Aftermath insert'}]),script=t.put('script');t.decide(script);t.mark('voice');t.mark('animatic');const ref=t.put('I-w:reference');t.decide(ref);const d=t.put('I-w:clip',{tier:'draft'});t.decide(d);const f=t.put('I-w:clip',{tier:'final'});t.decide(f);for(const id of ['music','endcard']){const v=t.put(id);t.decide(v);}
  assert.deepEqual([t.state('final'),t.state('scene'),t.state('animatic')],['locked','ready','skipped']);only(t,'final',cand({job:null}),/^Approve 3D scene & camera paths here or mark it as not reviewed here first$/);
 }
 // The tier of a clip is read from the record beside its version. With no record the clip is relied on for nothing, and nothing is placed over it.
 const registry=w.line.candidates;w.line.candidates={...registry};delete w.line.candidates[final.id];
 assert.deepEqual(told('final',cand({job:null}),w.statuses()),['The tier of Aftermath insert · native clip is not on record, so it cannot be relied on']);
 assert.ok(told('I-w:clip',cand({tier:'final',inputs:[start]}),w.statuses()).includes('The tier of the version now at this step is not on record, so nothing is placed over it'));
 assert.equal(readGate(w.gate()),null);assert.equal(mayOffer(w.file(),'final',offerOf(w,cand({job:null}),offered.sha256)).code,'stale_gate');
 delete w.line.candidates;assert.deepEqual(told('final',cand({job:null}),w.statuses()),['The tier of Aftermath insert · native clip is not on record, so it cannot be relied on']);w.line.candidates=registry;none(w,'final',cand({job:null}));
 console.log('PASS: a step whose own state is unknown takes nothing, a step the application reads as locked is locked, the full cut waits on every early step, and a clip with no tier on record is relied on for nothing');
}

// The owner's hold: nothing a session offers is placed at a held step, and the hold is the whole answer there. It stops nothing else.
const holdOn=(steps,more={})=>({id:'00000000-0000-4000-8000-0000000000c1',steps,reason:'Wait for the client call on Shot 9',set_at:iso(T0-60000),set_by:'owner',lifted_at:null,...more});
{
 const w=world(),up={};for(const id of ['script','scene','voice','animatic']){up[id]=w.put(id);w.decide(up[id]);}
 const HELD=/^This step is on hold: Wait for the client call on Shot 9$/;none(w,'I-w:reference',cand());
 w.line.holds=[holdOn(['I-w:reference','I-w:clip'])];only(w,'I-w:reference',cand(),HELD);none(w,'B-w:reference',cand());none(w,'music',cand());
 // A held step that is also locked, or offered wrongly, gives the hold as its one reason.
 only(w,'I-w:clip',cand({tier:'draft'}),HELD);only(w,'I-w:reference',cand({tier:'final',inputs:[{node_id:'music',sha256:sha('x')}]}),HELD);
 w.line.holds=[holdOn('all')];for(const id of ['I-w:reference','B-w:reference','music','final'])only(w,id,cand({job:null}),HELD);
 // Lifted, it stops nothing. Two holds on one step give the first one's words.
 w.line.holds=[holdOn('all',{lifted_at:iso(T0)})];none(w,'I-w:reference',cand());
 w.line.holds=[holdOn(['music']),holdOn(['music'],{id:'00000000-0000-4000-8000-0000000000c2',reason:'A second reason'})];only(w,'music',cand(),HELD);none(w,'I-w:reference',cand());
 // A hold that cannot be read is read as a hold, never as none: the server refuses and the gate cannot be read at all.
 for(const bad of ['x',[null],[holdOn('all',{lifted_at:undefined})],[holdOn([])],[holdOn('all',{reason:''})]]){w.line.holds=bad;const out=candidateRefusals(w.line,'I-w:reference',cand(),w.statuses(),{sha256:sha('a file'),review_since:REVIEW_SINCE});assert.equal(out.length,1);assert.match(out[0],/^This step is on hold: /);said.add(out[0]);assert.equal(readGate(w.gate()),null);assert.equal(mayOffer(w.file(),'I-w:reference',offerOf(w,cand(),sha('a file'))).code,'stale_gate');}
 // A hold is never a decision and never part of a step's state.
 delete w.line.holds;const plain=JSON.stringify(w.statuses());w.line.holds=[holdOn('all')];assert.equal(JSON.stringify(w.statuses()),plain);assert.equal(w.line.decisions.length,4);
 console.log('PASS: a held step takes nothing a session offers and gives the hold as its one reason, in the owner\'s words; other steps are untouched; a lifted hold stops nothing; a hold that cannot be read still refuses; a hold changes no state');
}
// The owner's own placement of bytes the commercial already stores: a locked step takes nothing, a session's undecided file comes first, and no hold stops him.
{
 const w=world(),up={},placed=(id,statuses=w.statuses())=>{const before=JSON.stringify(w.line),out=placementRefusals(w.line,id,statuses);assert.equal(JSON.stringify(w.line),before,'placementRefusals changed the line');for(const reason of out)said.add(reason);return out;};
 assert.deepEqual(placed('I-w:reference'),['Approve Full animatic first']);assert.deepEqual(placed('script'),[]);assert.deepEqual(placed('nowhere'),['This commercial has no step with that id']);
 for(const id of ['script','scene','voice','animatic']){up[id]=w.put(id);w.decide(up[id]);}
 assert.deepEqual(placed('I-w:reference'),[]);assert.deepEqual(placed('I-w:clip'),['Approve Aftermath insert · photographic reference first']);assert.deepEqual(placed('final'),['Approve Aftermath insert · native clip first','Approve Blue at the bar · native clip first','Approve Music & mix proof first','Approve End card first']);
 // His own upload that still waits on him is replaced as an upload replaces it. A file a session placed is decided or withdrawn first.
 const mine=w.put('I-w:reference');assert.equal(w.state('I-w:reference'),'review');assert.deepEqual(placed('I-w:reference'),[]);
 const theirs=w.put('I-w:reference',{via:'relay'}),WAITING=['A file the session placed at this step is still waiting for your decision. Decide on it, or have it withdrawn, before placing another'];assert.deepEqual(placed('I-w:reference'),WAITING);
 w.line.candidates[theirs.id].withdrawn_at=iso(T0);assert.deepEqual(placed('I-w:reference'),[]);w.line.candidates[theirs.id].withdrawn_at=null;
 w.decide(theirs,'changes_requested',undefined,'Again');assert.deepEqual(placed('I-w:reference'),[]);const next=w.put('I-w:reference',{via:'relay'});assert.deepEqual(placed('I-w:reference'),WAITING);w.decide(next);
 // Over a version he has approved he may place, as he may upload. A clip approved as a draft only still locks the full cut.
 assert.deepEqual(placed('I-w:reference'),[]);assert.deepEqual(placed('script'),[]);assert.ok(mine.id!==next.id);
 // The same holds while the stored bytes of that approved version read as missing. It does not wait on him: he approved it, and no session can withdraw it.
 // An undecided file of a session whose bytes are missing still comes first.
 {const missing={...w.statuses(),'I-w:reference':{state:'upload_needed',reasons:['The complete original file has not been verified in private storage']}};assert.deepEqual(placed('I-w:reference',missing),[]);
  const b=world();for(const id of ['script','scene','voice','animatic']){const v=b.put(id);b.decide(v);}b.put('I-w:reference',{via:'relay'});assert.deepEqual(placementRefusals(b.line,'I-w:reference',{...b.statuses(),'I-w:reference':missing['I-w:reference']}),WAITING);}
 // A step whose state cannot be read takes nothing, and a step the application reads as locked is locked.
 assert.deepEqual(placed('I-w:clip',{}),['The state of this step could not be read, so nothing is placed']);assert.deepEqual(placed('music',{...w.statuses(),music:{state:'locked',reasons:['Something the application knows']}}),['This step is locked: Something the application knows']);
 // No hold stops the owner: the same answers with every step on hold.
 const free=['script','music','I-w:reference','I-w:clip','B-w:reference','final'].map(id=>placed(id));w.line.holds=[holdOn('all')];assert.deepEqual(['script','music','I-w:reference','I-w:clip','B-w:reference','final'].map(id=>placed(id)),free);
 console.log('PASS: the owner places stored bytes over his own upload and over a version he has decided; a locked step takes nothing, a file a session placed that still waits on him comes first, and a hold never stops him');
}

// 3. Nothing in the candidate rules can approve or change a decision: random sequences against the application's own status rule.
function rng(seed){return ()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
{
 let offers=0,placed=0,refused=0,owner=0,spendChecks=0,opened=0;const fired=new Set();
 const KINDS=[[/^The 480p draft step left the line on 2026-10-27/,'draft refused'],[/^A 1080p first take names no draft of its own/,'first take names a draft of its own'],[/^This step is locked/,'own state locked'],[/^The state of this step could not be read/,'own state unknown'],[/is not on record/,'tier unknown'],[/^Only a job submitted before this commercial entered review/,'not made before the loop'],[/^The file offered is the same file as one of its inputs$/,'own input offered'],[/^Name the SHA-256 of the exact file offered$/,'file unnamed'],[/^Approve .* first$/,'locked'],[/is approved as a 480p draft only/,'draft only'],[/^Only a clip can be offered/,'tier on another step'],[/^Tag a new clip/,'untagged clip'],[/^This step is marked as not reviewed here/,'marked step'],[/waiting for the owner's decision/,'second undecided'],[/would replace an approved one$/,'replace approved'],[/^A 1080p final needs/,'final with no draft'],[/^Name the approved draft/,'draft unnamed'],[/^A step is named as its own input/,'own input'],[/is not a prerequisite of this step/,'no prerequisite'],[/is marked as not reviewed here, so it cannot be named as an input$/,'marked input'],[/differs from the version the owner approved$/,'hash differs'],[/^Name the approved reference/,'reference unnamed'],[/no step with that id/,'unknown step'],[/^This step is on hold: /,'on hold']];
 for(let run=0;run<60;run++){
  const random=rng(run*7919+17),pick=list=>list[Math.floor(random()*list.length)],chance=p=>random()<p;
  const w=world(chance(.5)?[{id:'s1',title:'One'}]:[{id:'s1',title:'One'},{id:'s2',title:'Two'},{id:'s3',title:'Three'}],chance(.8)),ids=()=>model.nodes(w.line).map(n=>n.id);
  const approvedSet=()=>new Set(ids().filter(id=>w.state(id)==='approved'));
  if(chance(.3))w.mark(pick(['script','scene','animatic']));
  for(let turn=0;turn<120;turn++){
   const roll=random();
   // Now and then the owner puts a hold on one step, or lifts every hold.
   if(chance(.04)){if(chance(.6))(w.line.holds??=[]).push(holdOn([pick(ids())],{id:'00000000-0000-4000-9000-'+String(run*1000+turn).padStart(12,'0')}));else for(const hold of w.line.holds||[])hold.lifted_at??=iso(T0);}
   if(roll<.5){
    // A session offers. Half the time it does what the protocol asks at a step that looks open, then sometimes gets one thing wrong;
    // the other half it offers at any step, with any tier and inputs that are right, wrong, marked, its own, or no prerequisite at all.
    const gate=w.gate(),settled=id=>['approved','skipped'].includes(w.state(id)),openSteps=ids().filter(id=>w.node(id).depends_on.every(settled)&&w.state(id)!=='approved'&&w.state(id)!=='skipped');
    let step,tier,inputs=[];
    if(chance(.5)&&openSteps.length){
     step=pick(openSteps);const node=w.node(step),mine=gate.steps.find(x=>x.id===step);tier=node.role==='clip'?'final':null;
     for(const dep of node.depends_on)if(w.state(dep)==='approved')inputs.push({node_id:dep,sha256:w.current(dep).hash});
     if(tier==='final'&&mine.approved_draft_sha256)inputs.push({node_id:step,sha256:mine.approved_draft_sha256});
     if(chance(.25)){const slip=pick(['hash','drop','tier','self']);if(slip==='hash'&&inputs.length)pick(inputs).sha256=sha('wrong '+random());else if(slip==='drop')inputs.pop();else if(slip==='tier')tier=pick([null,'draft','final']);else if(!inputs.some(i=>i.node_id===step))inputs.push({node_id:step,sha256:w.current(step)?.hash||sha('own')});}
    }else{
     step=pick(ids());const node=w.node(step);tier=pick([null,null,'draft','draft','final']);
     for(const dep of node.depends_on)if(chance(.75)){const v=w.current(dep);inputs.push({node_id:dep,sha256:v&&chance(.85)?v.hash:sha('wrong '+random())});}
     if(chance(.3)){const mine=gate.steps.find(x=>x.id===step);inputs.push({node_id:step,sha256:mine.approved_draft_sha256&&chance(.85)?mine.approved_draft_sha256:w.current(step)?.hash||sha('own '+random())});}
     if(chance(.08)){const stray=pick(ids().filter(id=>id!==step&&!node.depends_on.includes(id)));if(stray&&!inputs.some(i=>i.node_id===stray))inputs.push({node_id:stray,sha256:w.current(stray)?.hash||sha('stray')});}
    }
    // Before anything is offered: whenever the spend rule passes for a step, a new file made with the same inputs is one the server would place.
    const verdict=mayProduce(w.file(),step,w.ask({quote:1,tier,send:inputs.map(i=>({step:i.node_id,sha256:i.sha256}))}));spendChecks++;assert.notEqual(verdict.code,'stale_gate',verdict.verdict_line);
    if(verdict.ok){opened++;assert.deepEqual(candidateRefusals(w.line,step,cand({tier,inputs,job:job()}),w.statuses(),{sha256:sha('made by that job '+run+' '+turn),review_since:REVIEW_SINCE}),[],'The gate opened spend the server would refuse to place: '+verdict.verdict_line);}
    // One job in five says it was made before the loop, and a third of those were submitted after the commercial entered review. One offer in twelve is of a file it names as an input.
    const candidate=cand({tier,inputs,job:chance(.15)?null:chance(.2)?job(true,chance(.33)?AFTER:BEFORE):job()}),offered=inputs.length&&chance(.08)?pick(inputs).sha256:sha('offered '+run+' '+turn);
    const decisions=JSON.stringify(w.line.decisions),notes=JSON.stringify(w.line.notes),before=approvedSet(),out=refusals(w,step,candidate,offered);offers++;
    for(const reason of out){const kinds=KINDS.filter(([pattern])=>pattern.test(reason));assert.equal(kinds.length,1,'A refusal of no known kind, or of two: '+reason);fired.add(kinds[0][1]);}
    if(out.length)refused++;
    else{w.put(step,{...candidate});placed++;}
    // Whatever was offered, placed or refused: the owner's record is byte for byte what it was, and no step became approved.
    assert.equal(JSON.stringify(w.line.decisions),decisions);assert.equal(JSON.stringify(w.line.notes),notes);
    for(const id of approvedSet())assert.ok(before.has(id),id+' became approved through a candidate (run '+run+', turn '+turn+')');
    if(!out.length)assert.notEqual(w.state(step),'approved','A placed candidate reads approved');
   }else if(roll<.9){
    // The owner decides, the only way anything becomes approved.
    const open=ids().filter(id=>['review','changes_requested'].includes(model.statusFor(w.line,id,w.have).state)&&id!=='final');if(!open.length)continue;const v=w.current(pick(open));
    if(chance(.8))w.decide(v);else{w.decide(v,'changes_requested',undefined,'Again');if(chance(.5))w.note(v,{blocking:chance(.7)});}owner++;
   }else if(roll<.95){const openNotes=w.line.notes.filter(x=>!x.resolved_at);if(openNotes.length)w.resolve(pick(openNotes));}
   else{const waiting=ids().filter(id=>w.gate().steps.find(s=>s.id===id).awaiting_decision);if(waiting.length){const v=w.current(pick(waiting));(w.line.candidates[v.id]??={tier:null,bought_before_approval:false}).withdrawn_at=iso(T0);}}
  }
 }
 assert.ok(offers>2000&&placed>300&&refused>800&&owner>300&&opened>200,`Too little happened: ${offers} offers, ${placed} placed, ${refused} refused, ${owner} owner decisions, ${opened} spend checks passed`);
 for(const kind of ['on hold','not made before the loop','own input offered','locked','tier on another step','untagged clip','marked step','second undecided','replace approved','draft refused','own input','no prerequisite','marked input','hash differs','reference unnamed'])assert.ok(fired.has(kind),'The random runs never reached: '+kind);
 for(const reason of said)assert.doesNotMatch(reason,/, not |, rather than |[.]$/,reason);
 console.log(`PASS: over ${offers} random offers (${placed} placed, ${refused} refused) between ${owner} owner decisions, decisions and notes were never touched, no step became approved through a candidate, the tool's gate rule and the server's refusals agreed every time, and of ${spendChecks} spend checks the ${opened} that passed never opened a step the server would refuse`);
}
