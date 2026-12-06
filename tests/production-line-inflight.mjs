// Release 20 on the lines that are already running. Pure and local: no server, no files but the fixtures.
// Three commercials shaped like the live ones, the gate bytes release 19's own rules give for each, and the proof that nothing already approved or placed moves:
// with no standing rule the gate is byte for byte what it was, with each rule on every step reads as it did, and no rule, card, lesson, claim, ask or version
// beside a step changes what the status rule gives. Then the two directions of skew: what an older reader makes of a gate that carries a new key.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {importTs} from '../scripts/production-line/load-ts.mjs';
import {build,text,read,FIXTURES,HERE} from './fixtures/wave2/build.mjs';
import {loadR19} from './fixtures/wave2/r19.mjs';
const here=path.dirname(fileURLToPath(import.meta.url)),lib=name=>importTs(path.join(here,'../lib/production-line',name));
const model=await lib('model.ts'),{gateFor,readGate,stampGate,mayProduce,mayOffer,railFor}=await lib('gate.ts'),{rulesAfter,rulesOf,STANDING_RULES,RULE_NAMES}=await lib('rules.ts'),{spendFor}=await lib('spend.ts'),{barFor}=await lib('metrics.ts'),{cardHash}=await lib('cards.ts');
const r19=await loadR19(),clone=value=>JSON.parse(JSON.stringify(value)),sha=value=>createHash('sha256').update(String(value)).digest('hex'),iso=ms=>new Date(ms).toISOString();
const golden=name=>fs.readFileSync(path.join(HERE,name+'.gate.r19.json'),'utf8'),snapshotOf=name=>read(name+'.snapshot.json');
const have=snapshot=>Object.fromEntries(snapshot.assets.map(asset=>[asset.id,asset.available]));
const statuses=snapshot=>Object.fromEntries(model.nodes(snapshot.line).map(node=>[node.id,model.statusFor(snapshot.line,node.id,have(snapshot))]));
// The snapshot as the Site would give it after a save: the steps worked out again from the line by the application's own rule.
const resnap=snapshot=>({...snapshot,steps:model.nodes(snapshot.line).map(node=>{const skip=model.activeSkip(snapshot.line,node.id);return {...node,...model.statusFor(snapshot.line,node.id,have(snapshot)),...(skip?{skip:{id:skip.id,reason:skip.reason,created_by:skip.created_by,created_at:skip.created_at}}:{})};})});
const AT='2026-10-08T12:30:00.000Z',BY='account-owner';
const withRules=(snapshot,changes,at=AT)=>{const next=clone(snapshot),after=rulesAfter(next.line,changes,at,BY);assert.deepEqual(after.errors,[]);if(after.rules)next.line.rules=after.rules;else delete next.line.rules;return resnap(next);};
// A gate with every key this release adds taken out again, for comparing with the gate from before.
const stripped=gate=>{const out=clone(gate);delete out.rules;delete out.lessons;delete out.asks;for(const step of out.steps){delete step.card;delete step.card_required;delete step.held_back;}return out;};
const ALL_ON={lessons:{on:true},likeness:{on:true},stills:{max:STANDING_RULES.stills.max},guard:{on:true}};
// Take 3s of release 20 that can still be turned on. The draft cut rule is the one rule that adds a step, so it is held to its own case
// below, and the card rule, which left the line on 2026-11-04, is set on the record there as a line from before holds it.
const RELEASE20=RULE_NAMES.filter(rule=>rule!=='draft_cut'&&rule!=='upscale_finals'&&rule!=='cards');

// 1. The fixtures are what the builder gives, and with no rule the gate of each is byte for byte the gate release 19 gave.
{
 const built=await build();
 for(const name of FIXTURES){
  const snapshot=snapshotOf(name);assert.equal(text(built[name]),fs.readFileSync(path.join(HERE,name+'.snapshot.json'),'utf8'),name+': the stored snapshot is the one the builder gives');
  assert.deepEqual(resnap(snapshot).steps,snapshot.steps,name+': the steps in the snapshot are the ones the status rule gives');
  const now=JSON.stringify(gateFor(snapshot,snapshot.server_time));
  assert.equal(now,golden(name),name+': the gate differs from the gate release 19 gave');
  assert.equal(JSON.stringify(r19.gate.gateFor(snapshot,snapshot.server_time)),golden(name),name+': the golden is release 19\'s own');
  assert.ok(readGate(JSON.parse(now))&&r19.gate.readGate(JSON.parse(now)),name+': both readers take it');
  assert.equal(JSON.stringify(readGate(JSON.parse(now))),JSON.stringify(r19.gate.readGate(JSON.parse(now))),name+': and read the same gate from it');
  for(const key of ['rules','cards'])assert.ok(!(key in snapshot.line),name+' carries no '+key+' key');
  assert.deepEqual(spendFor(snapshot),r19.spend.spendFor(snapshot),name+': spend is counted as it was');
 }
 const kinds=Object.fromEntries(FIXTURES.map(name=>[name,JSON.parse(golden(name))]));
 assert.ok(kinds.pilot.steps.filter(s=>s.state==='approved').length>=11&&kinds.pilot.steps.some(s=>s.tier==='draft'&&s.state==='approved'),'the pilot holds a history of approvals');
 assert.ok(kinds.stills.steps.filter(s=>s.role==='reference').every(s=>s.state==='approved')&&kinds.stills.steps.filter(s=>s.role==='clip'&&s.awaiting_decision).length===3&&kinds.stills.marks.length===4,'stills approved, clips waiting');
 assert.ok(kinds.mid.holds?.length===1&&kinds.mid.allocations?.length===1&&kinds.mid.steps.some(s=>s.held)&&kinds.mid.steps.every(s=>s.capped),'mid-production carries a hold and a cap');
 console.log('PASS: the three fixture lines rebuild to the same bytes, and with no standing rule gateFor gives each the exact bytes release 19 gave, read alike by both readers, with spend counted as before');
}

// 2. Each rule turned on with its defaults: every step reads as it did, line.current and every decision are as they were, and the gate differs by the new keys alone.
{
 let checked=0;
 for(const name of FIXTURES){
  const before=snapshotOf(name),was=statuses(before);
  for(const [rule,changes] of [...RELEASE20.map(rule=>[rule,{[rule]:ALL_ON[rule]}]),['all five',ALL_ON]]){
   const after=withRules(before,changes),on=rulesOf(after.line);assert.ok(on,name+': '+rule+' is on');
   assert.deepEqual(statuses(after),was,name+': '+rule+' moved a step');assert.deepEqual(after.steps,before.steps);
   assert.deepEqual(after.line.current,before.line.current);assert.deepEqual(after.line.decisions,before.line.decisions);assert.deepEqual(after.line.versions,before.line.versions);assert.deepEqual(after.line.notes,before.line.notes);assert.deepEqual(after.line.candidates,before.line.candidates);
   const gate=gateFor(after,after.server_time);assert.ok(readGate(gate),name+': the gate with '+rule+' on reads');
   assert.equal(JSON.stringify(stripped(gate)),golden(name),name+': '+rule+' changed more of the gate than its own keys');
   assert.deepEqual(spendFor(after),spendFor(before));assert.equal(JSON.stringify(barFor(after)?.segments.map(s=>[s.key,s.approved,s.total])),JSON.stringify(barFor(before)?.segments.map(s=>[s.key,s.approved,s.total])),name+': no approved count moved on the bar');
   checked++;
  }
  // The draft cut adds its own step and nothing else: every step that was there reads as it did, and the gate differs by its rule and that one step. Since
  // 2026-10-27 the rule can no longer be turned on, so it is set on the record here as a line from before holds it.
  {const after=resnap((()=>{const next=clone(before);next.line.rules={...(next.line.rules||{}),draft_cut:{set_at:AT,set_by:BY}};return next;})()),now=statuses(after);assert.ok(now.draft_cut,name+': the draft cut is a step');assert.deepEqual(Object.fromEntries(Object.entries(now).filter(([id])=>id!=='draft_cut')),was,name+': the draft cut moved a step');
   const gate=gateFor(after,after.server_time);assert.ok(readGate(gate),name+': the gate with the draft cut on reads');const bare=stripped(gate);bare.steps=bare.steps.filter(step=>step.id!=='draft_cut');assert.equal(JSON.stringify(bare),golden(name),name+': the draft cut changed more of the gate than its rule and its step');}
  // The card rule left the line on 2026-11-04: one on record from before binds nothing, so the gate is byte for byte the gate with no rule, and no step asks for a card.
  const cards=resnap((()=>{const next=clone(before);next.line.rules={...(next.line.rules||{}),cards:{exempt:[],set_at:AT,set_by:BY}};return next;})()),gate=gateFor(cards,cards.server_time);
  assert.equal(JSON.stringify(gate),golden(name),name+': a card rule on record changed the gate');for(const step of gate.steps)assert.ok(!('card' in step)&&!('card_required' in step),name+' '+step.id);
  // What a session's check answers at a step that holds a version is what it answered before, for a paid and a free quote.
  const stamp=g=>stampGate(g,iso(Date.parse(before.server_time)+60000),iso(Date.parse(before.server_time)+50000)),ask=step=>({quote:2.75,fresh:true,now:Date.parse(before.server_time)+61000,project_id:before.line.project_id,...(step.role==='clip'?{tier:'draft',send:[{step:step.shot_id+':reference',sha256:sha('x')}]}:{})});
  const old=stamp(gateFor(before,before.server_time)),next=stamp(gate);
  for(const step of gate.steps){
   const a=mayProduce(old,step.id,ask(step)),b=mayProduce(next,step.id,ask(step));
   if(step.card_required)assert.ok(a.ok?b.code==='needs_card':b.code===a.code||b.code==='needs_card',name+' '+step.id+': a covered still asks for its card');else assert.deepEqual([b.code,b.reason],[a.code,a.reason],name+' '+step.id+': the check moved');
   const file={sha256:sha('offer'),now:ask(step).now,project_id:before.line.project_id,...(step.role==='clip'?{tier:'draft',send:ask(step).send}:{}),submitted_at:iso(Date.parse(AT)-1000)};
   assert.deepEqual(mayOffer(next,step.id,file).code,mayOffer(old,step.id,file).code,name+' '+step.id+': a file from a job submitted before the switch is offered as before');
  }
 }
 assert.equal(checked,FIXTURES.length*(RELEASE20.length+1));
 console.log('PASS: on each of the three lines every rule was turned on with its defaults, alone and together ('+checked+' saves): no state, reason, approved criterion, current version, decision, note, record or spend figure moved, the gate changed by its new keys alone, a card rule on record from before leaves the gate byte for byte as it was, and a session\'s check at every step answers as before');
}

// 3. Property: random rules, cards, lessons, asks, claims and versions beside a step never change what the status rule gives any step.
{
 let seed=20261008;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;},pick=list=>list[Math.floor(rnd()*list.length)],maybe=p=>rnd()<p;
 const uuid=()=>{const h=sha('id '+rnd()+rnd());return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};
 const junk=()=>pick([null,0,'x',[],{},{cards:true},{cards:{exempt:'all'}},{likeness:{min_hundredths:99}},{unknown:{}},{stills:{max:9,set_at:AT,set_by:BY}}]);
 let runs=0,unread=0,beside=0,cardsMade=0;
 for(let round=0;round<240;round++){
  const name=pick(FIXTURES),base=snapshotOf(name),was=statuses(base),next=clone(base),line=next.line,shots=line.shots.map(s=>s.id);
  if(maybe(.15)){line.rules=junk();unread++;}
  else{const changes={};for(const rule of RELEASE20)if(maybe(.6))changes[rule]=rule==='stills'?{max:pick([1,2,3])}:rule==='likeness'?{on:maybe(.8),min_hundredths:500+Math.floor(rnd()*501),tries:1+Math.floor(rnd()*5)}:rule==='cards'?{on:maybe(.8),include:shots.filter(()=>maybe(.3))}:{on:maybe(.8)};const after=rulesAfter(line,changes,AT,BY);assert.deepEqual(after.errors,[]);if(after.rules)line.rules=after.rules;}
  // Cards with decisions of every kind, readable and not.
  if(maybe(.7)){line.cards={};for(const shot of shots)if(maybe(.5)){const versions=[],decisions=[];let at=Date.parse(AT);for(let n=1;n<=1+Math.floor(rnd()*3);n++){const card={id:uuid(),number:n,sha256:sha('card '+rnd()),placed_at:iso(at+=60000),by:'session',stills:1+Math.floor(rnd()*3),quote:maybe(.8)?{amount_minor:275*n,scale:2,unit:'HF'}:null,people:maybe(.5)?['Fixture Person']:[]};versions.push(card);cardsMade++;for(let d=0;d<Math.floor(rnd()*3);d++){const decision=pick(['approved','changes_requested','withdrawn']);decisions.push({id:uuid(),card_id:card.id,sha256:card.sha256,decision,...(decision==='changes_requested'?{lines:[{row:'camera',text:'Other side of the desk'}]}:{}),actor:BY,created_at:iso(at+=30000)});}}line.cards[shot]=maybe(.08)?{versions:'broken'}:{versions,decisions};}}
  // Versions beside a step, with claims and options on them, and claims on records that are already there.
  for(const shot of shots)for(const role of ['reference','clip'])if(maybe(.35)){
   const id=shot+':'+role,node=model.nodes(line).find(n=>n.id===id),v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-beside-'+round+'-'+id,name:'beside.bin',hash:sha('beside '+rnd()),size:10,mime:role==='clip'?'video/mp4':'image/png',duration_ms:role==='clip'?6000:null,input_versions:model.dependencies(line,node),created_at:iso(Date.parse(AT)+Math.floor(rnd()*600000)),created_by:'account-owner'};
   line.versions.push(v);next.assets.push({id:v.asset_id,available:true});beside++;
   line.candidates[v.id]={via:'relay',produced_by:'session',tier:role==='clip'?pick(['draft','final']):null,inputs:[],job:{provider:'higgsfield',account_ref:'main',job_id:'beside-'+round+'-'+beside,model:'m',submitted_at:AT,charge:{amount_minor:275,scale:2,unit:'HF'},historic:false},unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,claims:{likeness:{people:[{name:'Fixture Person',scores:[700+Math.floor(rnd()*300),800,790]}]}},...(role==='reference'&&maybe(.5)?{option:{set:uuid(),lead:false}}:{}),bought_before_approval:false,withdrawn_at:null,beside:role==='clip'||maybe(.5)?'held_back':'alternate',held:{person:'Fixture Person',mean_hundredths:770,min_hundredths:800}};
  }
  for(const id of Object.keys(line.candidates))if(line.candidates[id].via==='relay'&&maybe(.3))line.candidates[id].claims={lessons:{followed:[{n:1,how:'kept the camera on the left'}],not_followed:[],na:[2],card:[]},guard:{pass_at:AT,used_at:AT,quote:{amount_minor:275,scale:2,unit:'HF'},prompt_matched:pick([true,false,null])}};
  next.lessons=maybe(.7)?Array.from({length:Math.floor(rnd()*30)},(_,i)=>({id:uuid(),n:i+1,words:'Keep the camera on the side the script says',rule:maybe(.3)?'Camera side as scripted':null,scope:maybe(.7)?'all':line.project_id,family:pick(['picture','sound','words','any']),from:null,created_at:AT,revised_at:null,retired_at:maybe(.2)?AT:null})):pick([undefined,null,'x']);
  next.asks=maybe(.5)?Array.from({length:Math.floor(rnd()*5)},()=>({ask_id:uuid(),step:maybe(.5)?pick(shots)+':reference':null,question:'Keep the second chair hidden?',choices:[{key:'a',label:'Keep it hidden',note:''},{key:'b',label:'Show it',note:'one more still'}],recommended:'a',session:'session',created_at:AT,answer:maybe(.4)?{key:'a',label:'Keep it hidden',at:AT}:null,dismissed_at:null})):undefined;
  assert.deepEqual(statuses(next),was,name+' round '+round+': the status rule read something new');
  assert.deepEqual(next.line.current,base.line.current);assert.deepEqual(next.line.decisions,base.line.decisions);
  // The gate is always one both of this release's functions agree on: it reads, or it is refused whole.
  const gate=gateFor(resnap(next),next.server_time),readable=readGate(gate);
  if(readable)assert.equal(JSON.stringify(readable),JSON.stringify(gate),'what the strict reader returns is what was written');
  else assert.ok(next.line.rules!==undefined||next.line.cards!==undefined,'only a rules or cards key that cannot be read makes a gate unreadable');
  for(const step of gate.steps){const old=JSON.parse(golden(name)).steps.find(s=>s.id===step.id);for(const key of ['state','reasons','approved_sha256','approved_at','approved_draft_sha256','awaiting_decision','current','tier','decisions','notes'])assert.deepEqual(step[key],old[key],name+' '+step.id+' '+key);}
  spendFor(next);barFor(next);railFor(gate.steps,line.shots,gate.marks);runs++;
 }
 assert.ok(unread>10&&beside>200&&cardsMade>200);
 console.log('PASS: over '+runs+' random lines ('+unread+' with rules that cannot be read, '+cardsMade+' cards, '+beside+' versions beside a step, with lessons, asks and claims) the status rule gave every step the state, reasons and approved criteria it gave before, no current version or decision moved, and every step of the gate kept its state, its approvals and its current version');
}

// 4. Skew, old against new: a gate that carries any one of the new keys cannot be read by release 19's reader, so a tool or a relay window that was not updated reads it as locked.
{
 const base=snapshotOf('mid'),stamps=[iso(Date.parse(base.server_time)+60000),iso(Date.parse(base.server_time)+50000)],now=Date.parse(base.server_time)+61000;
 const body={produced_by:'session',says:'',does:'She sets the cup down',framing:'Medium close',camera:{side:'subject_left',words:''},lens:'50mm',hidden:[],then:'She looks up',people:[],risks:[],prompt:{model:'gpt-image-2.5',text:'A woman at a desk'},stills:2,quote:{amount_minor:550,scale:2,unit:'HF'},lessons:{followed:[],not_followed:[],na:[]},revises:null,questions:[],gate_seen:null},hash=await cardHash(body);
 const card=shot=>({[shot]:{versions:[{id:'00000000-0000-4000-8000-00000000c001',number:1,sha256:hash,placed_at:AT,by:'session',stills:2,quote:body.quote,people:[]}],decisions:[]}});
 const held=snapshot=>{const next=clone(snapshot),v={...next.line.versions.find(x=>x.node_id==='m3:reference'),id:'00000000-0000-4000-8000-00000000b001',number:2,hash:sha('held'),created_at:iso(Date.parse(AT)+60000)};next.line.versions.push(v);next.line.candidates[v.id]={...next.line.candidates[next.line.current['m3:reference']],beside:'held_back'};return next;};
 const lesson={id:'00000000-0000-4000-8000-00000000d001',n:1,words:'Camera on the side the script says',rule:null,scope:'all',family:'picture',from:null,created_at:AT,revised_at:null,retired_at:null};
 const ask={ask_id:'00000000-0000-4000-8000-00000000a001',step:'m6:reference',question:'Keep the second chair hidden?',choices:[{key:'a',label:'Keep it hidden',note:''},{key:'b',label:'Show it',note:''}],recommended:null,session:'session',created_at:AT,answer:null,dismissed_at:null};
 const cases={
  'rules':[withRules(base,{guard:{on:true}}),g=>'rules' in g],
  'lessons':[{...withRules(base,{lessons:{on:true}}),lessons:[lesson]},g=>'lessons' in g],
  'asks':[{...base,asks:[ask]},g=>'asks' in g&&!('rules' in g)],
  'step.held_back':[resnap(held(withRules(base,{likeness:{on:true}},iso(Date.parse(AT)-3600000)))),g=>g.steps.some(s=>s.held_back===1)]
 };
 for(const [key,[snapshot,carries]] of Object.entries(cases)){
  const gate=gateFor(snapshot,snapshot.server_time);assert.ok(carries(gate),'this gate carries '+key);
  const file=stampGate(gate,...stamps);assert.ok(file&&readGate(gate),key+': this release reads its own gate');
  assert.equal(r19.gate.readGate(gate),null,key+': release 19\'s reader took a gate with a key it does not know');assert.equal(r19.gate.stampGate(gate,...stamps),null,key+': an older relay window would stamp it');
  for(const step of gate.steps){const verdict=r19.gate.mayProduce(file,step.id,{quote:0,now,project_id:base.line.project_id,tier:step.role==='clip'?'draft':undefined});assert.deepEqual([verdict.ok,verdict.code],[false,'stale_gate'],key+' '+step.id+': an older tool opened work');assert.equal(r19.gate.mayOffer(file,step.id,{sha256:sha('f'),now,project_id:base.line.project_id}).code,'stale_gate');}
 }
 // Since 2026-11-04 no gate carries a card or a card requirement: a card rule and an undecided card on record from before leave the gate as release 19 wrote
 // it, so even a tool that was not updated reads it.
 {const next=clone(base);next.line.rules={cards:{exempt:[],set_at:AT,set_by:BY}};next.line.cards=card('m6');const g=gateFor(resnap(next),base.server_time);assert.equal(JSON.stringify(g),golden('mid'));assert.ok(r19.gate.readGate(g),'release 19\'s reader takes it');}
 // The other way round: this release reads every gate release 19 writes.
 for(const name of FIXTURES)assert.ok(readGate(JSON.parse(golden(name))));
 console.log('PASS: a gate that carries any one of '+Object.keys(cases).join(', ')+' is unreadable to release 19\'s own reader and relay stamp, so a tool that was not updated reads every step as locked, and this release reads every gate release 19 writes');
}

// 5. The record keeps rules and cards as two optional keys within their limits, and the rule file loads nothing at run time but the final cut. The rest of
// this check once held the rule file to verified reopen 19.1's line for line. Later releases changed the step model on purpose (the MP4 end card, 38's draft
// cut, which reads line.rules.draft_cut and a step set beside, and 41's Frames), so that freeze is retired. The Vercel move keeps model.ts as live v41 has it.
{
 const now=fs.readFileSync(path.join(here,'../lib/production-line/model.ts'),'utf8').split('\n'),remark=text=>text.trimStart().startsWith('//');
 assert.ok(now.includes("import type {Rules} from './rules';")&&now.includes("import type {CardRegistry} from './cards';"),'the rule file names the two record types by type only');
 const record=now.find(text=>text.startsWith('export type Line = {schema')),limits=now.find(text=>text.startsWith('export const LINE_LIMITS={'));
 assert.ok(record?.includes('rules?:Rules;cards?:CardRegistry;'),'the record carries rules and cards as optional keys');assert.ok(limits?.includes('card_bytes:120000,cards_per_shot:8'),'the cards key keeps its two limits');
 const imports=now.filter(text=>/^import /.test(text)&&!/^import type /.test(text)).map(text=>text.match(/from '([^']+)'/)[1]);assert.deepEqual(imports,['./final-cut'],'the rule file loads nothing of this release when it runs');
 for(const word of ['rulesOf','readRules','cardState','.cards','lessons','claims','asks'])assert.ok(!now.filter(text=>!remark(text)&&!text.startsWith('import type')&&!text.startsWith('export type Line')).join('\n').includes(word),'the rule file reads '+word);
 console.log('PASS: the record keeps rules and cards as optional keys within their limits, and the rule file loads nothing at run time but the final cut and reads no card, lesson, claim or ask');
}
