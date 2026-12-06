// The shot card: what a session sent before it bought a still, how a card on record stands, and, since the step left the line on 2026-11-04, that nothing reads
// one to hold a still back. Pure and local: no server, no files.
// A card is words. It is free, it approves no step, and nothing in these rules lets a session decide on one.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {libs,world,cardBody,T0,iso,sha,clone,HF} from './fixtures/wave2/world.mjs';
const L=await libs(),{model,gate:G,cards:C,candidates:K,metrics:M,view:V}=L;
const {validateCard,canonicalCard,cardHash,cardState,cardApprovedAt,cardOpening,readCardEntry,CARD_FORMAT,CARD_LIMITS,CAMERA_SIDES,CARD_ROWS,CAMERA_SIDE_WORDS}=C;
const ok=body=>{const out=validateCard(body);assert.deepEqual(out.errors,[],JSON.stringify(out.errors));assert.ok(out.card);return out.card;},bad=(body,pattern)=>{const out=validateCard(body);assert.equal(out.card,null);assert.ok(out.errors.some(e=>pattern.test(e)),'expected '+pattern+' in '+JSON.stringify(out.errors));return out.errors;};
const reasons=new Set(),said=verdict=>{reasons.add(verdict.reason);return verdict;};

// 1. The body, at every limit.
{
 assert.equal(CARD_FORMAT,'tsdpl-card.v1');assert.deepEqual([...CAMERA_SIDES],['front','subject_left','subject_right','behind','over_left_shoulder','over_right_shoulder','top_down','low_angle','other']);
 assert.deepEqual(CARD_ROWS.map(r=>r.label),['SAYS','DOES','CAMERA','HIDDEN','THEN','WHO','RISKS','LESSONS']);assert.deepEqual(Object.keys(CAMERA_SIDE_WORDS),[...CAMERA_SIDES]);
 assert.deepEqual([model.LINE_LIMITS.card_bytes,model.LINE_LIMITS.cards_per_shot,CARD_LIMITS.versions,CARD_LIMITS.bytes],[120000,8,8,16000]);
 const base=cardBody();assert.deepEqual(ok(base),base,'a valid card comes back field for field');assert.notEqual(ok(base),base);
 // Every one-line text: taken at its limit, refused one past it, and refused with a space at an end, a line break, a character that draws nothing, markup, a URL, a path or a credential.
 const texts=[['produced_by',60,1],['says',600,0],['does',400,1],['framing',160,1],['lens',80,0],['then',240,0]];
 for(const [key,max,min] of texts){
  ok(cardBody({[key]:'é'.repeat(max)}));bad(cardBody({[key]:'x'.repeat(max+1)}),new RegExp('^'+key+': use '+min+' to '+max));
  if(min)bad(cardBody({[key]:''}),new RegExp('^'+key+':'));else ok(cardBody({[key]:''}));
  for(const hostile of [' leading','trailing ','two\nlines','zero​width','right‮left'])bad(cardBody({[key]:hostile}),new RegExp('^'+key+': use '));
  for(const hostile of ['<b>bold</b>','a &lt; b','<!-- note'])bad(cardBody({[key]:hostile}),new RegExp('^'+key+': use plain words with no markup'));
  for(const hostile of ['see https://example.com/x','saved at /Users/someone/still.png','in ~/Desktop/cards','token=abcd1234efgh5678'])bad(cardBody({[key]:hostile}),new RegExp('^'+key+': use plain words without URLs'));
 }
 ok(cardBody({camera:{side:'top_down',words:'é'.repeat(160)}}));bad(cardBody({camera:{side:'top_down',words:'x'.repeat(161)}}),/^camera\.words/);bad(cardBody({camera:{side:'left',words:''}}),/^camera\.side: use one of front/);bad(cardBody({camera:{side:'front'}}),/^camera: missing words/);
 for(const side of CAMERA_SIDES)ok(cardBody({camera:{side,words:''}}));
 ok(cardBody({hidden:[]}));ok(cardBody({hidden:Array.from({length:4},(_,i)=>({what:'é'.repeat(160),why:'ö'.repeat(240-1)+i}))}));bad(cardBody({hidden:Array.from({length:5},()=>({what:'a',why:'b'}))}),/^hidden: list at most 4/);bad(cardBody({hidden:[{what:'x'.repeat(161),why:'b'}]}),/^hidden\.0\.what/);bad(cardBody({hidden:[{what:'a',why:''}]}),/^hidden\.0\.why/);bad(cardBody({hidden:[{what:'a'}]}),/^hidden\.0: missing why/);
 ok(cardBody({people:[]}));ok(cardBody({people:['A','B','C','é'.repeat(60)]}));bad(cardBody({people:['A','B','C','D','E']}),/^people: list at most 4/);bad(cardBody({people:['x'.repeat(61)]}),/^people\.0/);bad(cardBody({people:['Dr. Reed','dr. reed']}),/^people: name each person once/);
 ok(cardBody({risks:Array.from({length:6},(_,i)=>'r'.repeat(199)+i)}));bad(cardBody({risks:Array.from({length:7},()=>'r')}),/^risks: list at most 6/);bad(cardBody({risks:['x'.repeat(201)]}),/^risks\.0/);
 ok(cardBody({questions:Array.from({length:4},(_,i)=>'q'.repeat(299)+i)}));bad(cardBody({questions:Array.from({length:5},()=>'q')}),/^questions: list at most 4/);bad(cardBody({questions:['x'.repeat(301)]}),/^questions\.0/);
 for(const stills of [1,2,3])ok(cardBody({stills}));for(const stills of [0,4,1.5,'2',null])bad(cardBody({stills}),/^stills: use a whole number from 1 to 3/);
 ok(cardBody({quote:null}));ok(cardBody({quote:{amount_minor:825,scale:2,unit:'HF'}}));bad(cardBody({quote:{amount_minor:-1,scale:2,unit:'HF'}}),/^quote\.amount_minor/);bad(cardBody({quote:{amount_minor:1,scale:7,unit:'HF'}}),/^quote\.scale/);bad(cardBody({quote:{amount_minor:1,scale:2,unit:'hf'}}),/^quote\.unit/);bad(cardBody({quote:{amount_minor:1,scale:2}}),/^quote: missing unit/);bad(cardBody({quote:5.5}),/^quote: use an object/);
 // The prompt alone may hold line breaks, up to 4,000 characters, and nothing else is let through in it.
 ok(cardBody({prompt:{model:'m'.repeat(120),text:'line one\nline two\n\nline four'}}));ok(cardBody({prompt:{model:'GPT Image 2.5',text:'é'.repeat(3000)}}));ok(cardBody({prompt:{model:'m',text:'x'.repeat(4000)}}));
 bad(cardBody({prompt:{model:'m',text:'x'.repeat(4001)}}),/^prompt\.text: use 1 to 4000 characters, with no space/);assert.deepEqual(validateCard(cardBody({prompt:{model:'m',text:'tab\there'}})).errors,['prompt.text: use 1 to 4000 characters, with no space at either end and no tab or other control character (line breaks are allowed)'],'a prompt refused for a tab is told so');bad(cardBody({prompt:{model:'m'.repeat(121),text:'x'}}),/^prompt\.model/);bad(cardBody({prompt:{model:'two\nlines',text:'x'}}),/^prompt\.model/);
 for(const text of ['<img src=x onerror=alert(1)>','a frame like https://example.com/ref.png','as in /Users/someone/refs/desk.png','carriage\rreturn','tab\there','bell\u0007','\nleading break','trailing break\n'])bad(cardBody({prompt:{model:'m',text}}),/^prompt\.text/);
 // Lessons answered on the card.
 ok(cardBody({lessons:{followed:[{n:1,how:'é'.repeat(100)}],not_followed:[{n:2,how:'cannot hide the chair in this framing'}],na:[3,4]}}));
 bad(cardBody({lessons:{followed:[{n:1,how:'x'.repeat(101)}],not_followed:[],na:[]}}),/^lessons\.followed\.0\.how/);bad(cardBody({lessons:{followed:[{n:1,how:'a'}],not_followed:[],na:[1]}}),/^lessons\.na\.0: answer each lesson once/);bad(cardBody({lessons:{followed:[{n:0,how:'a'}],not_followed:[],na:[]}}),/use the number of a lesson/);bad(cardBody({lessons:{followed:[],not_followed:[]}}),/^lessons: missing na/);bad(cardBody({lessons:{followed:[],not_followed:[],na:[],card:[1]}}),/^lessons: name only followed, not_followed, na/);bad(cardBody({lessons:{followed:[{n:1,how:'a',extra:1}],not_followed:[],na:[]}}),/^lessons\.followed\.0/);
 ok(cardBody({lessons:{followed:[],not_followed:[],na:Array.from({length:24},(_,i)=>i+1)}}));bad(cardBody({lessons:{followed:[],not_followed:[],na:Array.from({length:25},(_,i)=>i+1)}}),/^lessons: answer at most 24 lessons/);
 // A revised card names the card it replaces.
 ok(cardBody({revises:{sha256:sha('before'),changed:'c'.repeat(300),addresses_note_ids:Array.from({length:20},(_,i)=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0'))}}));
 bad(cardBody({revises:{sha256:'nope',changed:'c',addresses_note_ids:[]}}),/^revises\.sha256/);bad(cardBody({revises:{sha256:sha('b'),changed:'',addresses_note_ids:[]}}),/^revises\.changed/);bad(cardBody({revises:{sha256:sha('b'),changed:'c',addresses_note_ids:['x']}}),/^revises\.addresses_note_ids\.0/);bad(cardBody({revises:{sha256:sha('b'),changed:'c',addresses_note_ids:Array.from({length:21},(_,i)=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0'))}}),/list at most 20/);
 ok(cardBody({gate_seen:{line_revision:41,plan_version:3,checked_at:'2026-10-08T12:00:00.000Z'}}));bad(cardBody({gate_seen:{line_revision:41,plan_version:3,checked_at:'yesterday'}}),/^gate_seen\.checked_at/);
 // The shape is closed, and nothing the caller added rides along.
 bad({...cardBody(),approved:true},/^card: one field is not part of a card/);bad({...cardBody(),a:1,b:2},/2 fields are not part of a card/);for(const key of Object.keys(cardBody())){const less=cardBody();delete less[key];bad(less,new RegExp('^card: missing '+key));}
 for(const raw of [null,undefined,'card',[],42])bad(raw,/^card: use an object/);
 const proto=JSON.parse('{"__proto__":{"approved":true}}');bad({...cardBody(),...proto},/./);
 // The whole body is at most 16,000 bytes in canonical form, counted in bytes.
 const big=cardBody({says:'é'.repeat(600),does:'é'.repeat(400),prompt:{model:'m',text:'x'.repeat(4000)},hidden:Array.from({length:4},()=>({what:'é'.repeat(160),why:'é'.repeat(240)})),risks:Array.from({length:6},(_,i)=>'é'.repeat(199)+i)});
 ok(big);assert.ok(new TextEncoder().encode(canonicalCard(big)).byteLength<=CARD_LIMITS.bytes&&new TextEncoder().encode(canonicalCard(big)).byteLength>12000);
 // Every field at its limit in plain letters fits, so the byte limit only ever turns away a card for its multi-byte text.
 const full=cardBody({produced_by:'p'.repeat(60),says:'s'.repeat(600),does:'d'.repeat(400),framing:'f'.repeat(160),camera:{side:'over_right_shoulder',words:'w'.repeat(160)},lens:'l'.repeat(80),hidden:Array.from({length:4},(_,i)=>({what:'h'.repeat(159)+i,why:'y'.repeat(240)})),then:'t'.repeat(240),people:Array.from({length:4},(_,i)=>'n'.repeat(59)+i),risks:Array.from({length:6},(_,i)=>'r'.repeat(199)+i),prompt:{model:'m'.repeat(120),text:'x'.repeat(4000)},stills:3,quote:{amount_minor:1e12,scale:6,unit:'A'+'B'.repeat(19)},lessons:{followed:Array.from({length:24},(_,i)=>({n:999900+i,how:'h'.repeat(100)})),not_followed:[],na:[]},revises:{sha256:sha('r'),changed:'c'.repeat(300),addresses_note_ids:Array.from({length:20},(_,i)=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0'))},questions:Array.from({length:4},(_,i)=>'q'.repeat(299)+i),gate_seen:{line_revision:Number.MAX_SAFE_INTEGER,plan_version:Number.MAX_SAFE_INTEGER,checked_at:'2026-10-08T12:00:00.000+00:00'}});
 ok(full);assert.ok(new TextEncoder().encode(canonicalCard(full)).byteLength<=CARD_LIMITS.bytes,'a card with every field at its limit takes '+new TextEncoder().encode(canonicalCard(full)).byteLength+' bytes');
 const over=cardBody({says:'漢'.repeat(600),does:'漢'.repeat(400),prompt:{model:'m',text:'漢'.repeat(4000)},then:'漢'.repeat(240)});assert.ok(new TextEncoder().encode(canonicalCard(over)).byteLength>CARD_LIMITS.bytes);bad(over,/^card: keep the whole card under 16000 bytes/);
 console.log('PASS: a card is taken at every limit and refused one past it; every text is one plain line except the prompt, which keeps its line breaks; markup, a URL, a local path, a credential shape and characters that draw nothing are refused everywhere, the prompt included; the shape is closed and the whole body is held to 16,000 bytes');
}

// 2. One hash for one card, whoever works it out.
{
 const body=cardBody({says:'Ça va — “très” bien 漢字',lessons:{followed:[{n:2,how:'left side'}],not_followed:[],na:[1]}}),canonical=canonicalCard(body),hash=await cardHash(body);
 assert.match(hash,/^[a-f0-9]{64}$/);assert.equal(hash,createHash('sha256').update(Buffer.from(canonical,'utf8')).digest('hex'),'the hash is the SHA-256 of the canonical UTF-8 text');
 assert.ok(!/\s"|:\s/.test(canonical.replace(/"(?:[^"\\]|\\.)*"/g,'""')),'no space between tokens');
 const keys=text=>[...text.matchAll(/"([a-z_0-9]+)":/g)].map(m=>m[1]);assert.deepEqual(keys(canonical).slice(0,3),['camera','side','words']);
 // The same card with its keys in another order, at every depth, is the same text and the same hash.
 const shuffle=value=>Array.isArray(value)?value.map(shuffle):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).reverse().map(key=>[key,shuffle(value[key])])):value;
 const other=shuffle(body);assert.notEqual(JSON.stringify(other),JSON.stringify(body));assert.equal(canonicalCard(other),canonical);assert.equal(await cardHash(other),hash);assert.equal(await cardHash(ok(other)),hash,'and so is the card validateCard rebuilds');
 assert.equal(await cardHash(JSON.parse(JSON.stringify(body))),hash,'a card that went through JSON hashes the same');
 // Any change is another card. The order of a list is part of the card.
 const seen=new Set([hash]);for(const change of [{says:'We open at nine.'},{stills:1},{quote:HF(551)},{quote:null},{camera:{side:'subject_right',words:'just off her shoulder'}},{people:[]},{prompt:{model:'GPT Image 2.5',text:'A woman at a desk, morning light\nMedium close, 50mm '.trim()+'.'}},{risks:['Hands at the cup','Reflection in the window']},{hidden:[]}]){const h=await cardHash(cardBody({...body,...change}));assert.ok(!seen.has(h));seen.add(h);}
 assert.notEqual(await cardHash(cardBody({risks:['a','b']})),await cardHash(cardBody({risks:['b','a']})));
 // WebCrypto is what the Worker and the browser relay have, and what this ran on.
 assert.equal(typeof globalThis.crypto?.subtle?.digest,'function');
 console.log('PASS: the canonical form sorts keys at every depth with no space, the hash is the SHA-256 of its UTF-8 bytes worked out with WebCrypto, it is the same under any key order and after a trip through JSON, and any change to the card is another hash');
}

// 3. How a card stands: none, waiting, sent back, approved, taken back, replaced.
{
 const w=world(L);w.early();
 assert.deepEqual(cardState(undefined),{current:null,state:'none',approved_at:null,stills:0,quote:null,lines:[]});assert.equal(cardState(null).state,'none');assert.equal(cardState({versions:[],decisions:[]}).state,'none');
 const v1=await w.card('w1'),entry=()=>w.line.cards.w1;
 assert.deepEqual(cardState(entry()),{current:{id:v1.id,number:1,sha256:v1.sha256,placed_at:v1.placed_at,by:v1.by,stills:2,quote:HF(550),people:['Dr. Reed']},state:'waiting',approved_at:null,stills:2,quote:HF(550),lines:[]});
 const before=iso(w.clock);
 const back=w.decideCard('w1',v1,'changes_requested',{lines:[{row:'camera',text:'Other side of the desk'},{text:'And she is standing in the script'}]});
 assert.deepEqual([cardState(entry()).state,cardState(entry()).lines],['changes_requested',[{row:'camera',text:'Other side of the desk'},{text:'And she is standing in the script'}]]);
 // A revised card is a new card: his words on the one before no longer speak for it.
 const v2=await w.card('w1',{camera:{side:'subject_right',words:''},revises:{sha256:v1.sha256,changed:'Camera moved to her right',addresses_note_ids:[back.id]}});
 assert.deepEqual([cardState(entry()).state,cardState(entry()).current.number,cardState(entry()).lines],['waiting',2,[]]);
 const yes=w.decideCard('w1',v2,'approved');assert.deepEqual([cardState(entry()).state,cardState(entry()).approved_at,cardState(entry()).stills],['approved',yes.created_at,2]);
 const taken=w.decideCard('w1',v2,'withdrawn');assert.deepEqual([cardState(entry()).state,cardState(entry()).approved_at],['waiting',null]);
 // Approved again for fewer stills than the card asked for: the quote that stands open is for that many, and never more than the figure he read.
 const fewer=w.decideCard('w1',v2,'approved',{stills:1});assert.deepEqual([cardState(entry()).state,cardState(entry()).stills,cardState(entry()).quote],['approved',1,HF(275)]);
 for(const [minor,stills,asked,want] of [[550,1,2,275],[825,2,3,550],[825,1,3,275],[1000,1,3,334],[1000,2,3,667],[1,1,2,1],[550,2,2,550]]){const e={versions:[{...clone(v2),stills:asked,quote:HF(minor)}],decisions:[{...clone(fewer),stills}]};assert.equal(cardState(e).quote.amount_minor,want,minor+' for '+stills+' of '+asked);}
 assert.equal(cardState({versions:[clone(v2)],decisions:[{...clone(fewer),stills:3}]}).stills,2,'an approval never opens more stills than the card asked for');
 // A decision on another card, or on other bytes, is not a decision on this one.
 assert.equal(cardState({versions:[clone(v2)],decisions:[{...clone(yes),card_id:v1.id}]}).state,'waiting');assert.equal(cardState({versions:[clone(v2)],decisions:[{...clone(yes),sha256:sha('other')}]}).state,'waiting');
 // An entry that cannot be read is no card, and the strict reading says which.
 for(const broken of [{versions:'x',decisions:[]},{versions:[{...clone(v1),sha256:'short'}],decisions:[]},{versions:[clone(v2),clone(v1)],decisions:[]},{versions:[clone(v1)],decisions:[{...clone(yes),decision:'maybe'}]},{versions:[{...clone(v1),stills:4}],decisions:[]},{versions:[clone(v1)],decisions:[{...clone(back),lines:[{row:'nonsense',text:'x'}]}]},{versions:Array.from({length:9},(_,i)=>({...clone(v1),id:'c'+i,number:i+1})),decisions:[]},[],'x',7]){assert.equal(readCardEntry(broken),'unread',JSON.stringify(broken).slice(0,80));assert.equal(cardState(broken).state,'none');}
 assert.equal(readCardEntry(undefined),null);assert.equal(readCardEntry({versions:[],decisions:[]}),null);
 // 4. Whether the card read approved at one moment.
 const at=d=>d.created_at,minus=(time,ms=1)=>iso(Date.parse(time)-ms),plus=(time,ms=1)=>iso(Date.parse(time)+ms);
 assert.equal(cardApprovedAt(entry(),before),false,'before any decision');assert.equal(cardApprovedAt(entry(),at(back)),false,'when it was sent back');assert.equal(cardApprovedAt(entry(),minus(at(yes))),false,'the instant before the approval');
 assert.equal(cardApprovedAt(entry(),at(yes)),true,'at the approval');assert.equal(cardApprovedAt(entry(),minus(at(taken))),true,'until it was taken back');assert.equal(cardApprovedAt(entry(),at(taken)),false,'from the take-back');assert.equal(cardApprovedAt(entry(),minus(at(fewer))),false);assert.equal(cardApprovedAt(entry(),plus(at(fewer),86400000)),true,'and from the second approval on');
 assert.equal(cardApprovedAt(entry(),minus(v1.placed_at)),false,'before any card was sent');
 for(const moment of [null,undefined,'','yesterday',42])assert.equal(cardApprovedAt(entry(),moment),false);assert.equal(cardApprovedAt(null,at(yes)),false);assert.equal(cardApprovedAt({versions:'x'},at(yes)),false);
 // A card approved, then replaced by a newer card that waits: it read approved while it was current.
 const v3=await w.card('w1',{does:'She stands'});assert.equal(cardState(entry()).state,'waiting');assert.equal(cardApprovedAt(entry(),minus(v3.placed_at)),true);assert.equal(cardApprovedAt(entry(),v3.placed_at),false);
 console.log('PASS: a card reads none, waiting, sent back with his lines, approved and waiting again after a take-back; a revised card starts undecided; an approval for fewer stills opens that many at a quote that is never above the figure he read; an entry that cannot be read is no card; and whether a card read approved at a moment is answered for the instants before and after each decision');
}

// The shot card step left the line on 2026-11-04. Sections 5 to 8
// hold what that means: a card rule and cards on record from before bind nothing, no gate carries a card, and no check, candidate, cell or figure reads one.
// 5. The gate carries no card. Its strict reader still takes the one form a Site from before wrote with a card in it, and refuses every other.
{
 const w=world(L);w.early();w.put('w2:reference',w.job());const level=g=>JSON.stringify({...g,line_revision:0,server_time:''}),plain=level(w.gate());
 const v1=await w.card('w1');assert.equal(level(w.gate()),plain,'a card on record adds nothing to the gate');
 w.oldCardRule(['w2']);assert.equal(level(w.gate()),plain,'nor does a card rule on record');
 w.decideCard('w1',v1,'changes_requested',{lines:[{row:'camera',text:'Other side of the desk'},{text:'She is standing in the script'}]});
 const v2=await w.card('w1',{camera:{side:'subject_right',words:''}}),yes=w.decideCard('w1',v2,'approved',{stills:1});await w.card('w2',{stills:1,quote:HF(275)});
 let gate=w.gate();assert.equal(level(gate),plain,'nor any card or his decision on one');assert.ok(!('rules' in gate)&&gate.steps.every(s=>!('card' in s)&&!('card_required' in s)));assert.ok(G.readGate(gate));
 assert.ok(!JSON.stringify(gate).includes('She sets the cup down')&&!JSON.stringify(gate).includes('morning light'),'the card\'s own words are never in the gate');
 // A cards key that cannot be read is read by nothing now, so the gate stays readable. A rules key that cannot be read still makes the whole gate unreadable.
 for(const broken of [[],'x',{w1:{versions:'x',decisions:[]}},{w3:{versions:[{id:'c'}],decisions:[]}}]){const s=w.snapshot();s.line={...s.line,cards:broken};assert.ok(G.readGate(G.gateFor(s,s.server_time)),JSON.stringify(broken));}
 for(const broken of [null,[],'on',{cards:true},{cards:{exempt:[],set_at:'never',set_by:'x'}},{likeness:{min_hundredths:400,tries:2,set_at:iso(T0),set_by:'x'}},{stills:{max:1,set_at:iso(T0),set_by:'x'}},{guard:{set_at:iso(T0)}},{tomorrow:{}}]){const s=w.snapshot();s.line={...s.line,rules:broken};const g=G.gateFor(s,s.server_time);assert.ok('rules' in g);assert.equal(G.readGate(g),null,JSON.stringify(broken));assert.equal(G.mayProduce(G.stampGate(g,iso(w.clock+45000),iso(w.clock+5000)),'w3:reference',w.ask()).code,'stale_gate');}
 // A gate a Site from before wrote with a card in it.
 gate=clone(gate);gate.rules={cards:{since:iso(T0)}};const ref=id=>gate.steps.find(s=>s.id===id);
 ref('w1:reference').card={id:v2.id,number:2,sha256:v2.sha256,state:'approved',approved_at:yes.created_at,stills:1,quote:HF(275),lines:[]};ref('w1:reference').card_required=true;ref('w3:reference').card_required=true;
 assert.ok(G.readGate(gate));assert.deepEqual(JSON.parse(JSON.stringify(G.readGate(gate))),JSON.parse(JSON.stringify(gate)),'the reader returns the gate it was given');
 const spoil=(change)=>{const g=clone(gate);change(g,g.steps.find(s=>s.id==='w1:reference'),g.steps.find(s=>s.id==='w1:clip'));return G.readGate(g);};
 for(const [what,change] of Object.entries({
  'a card with the card rule off':g=>{delete g.rules;},'a required card with the card rule off':(g,s)=>{delete s.card;g.rules={stills:{max:2}};},
  'a card on a clip':(g,s,c)=>{c.card=s.card;},'card_required on a clip':(g,s,c)=>{c.card_required=true;},'card_required that is not true':(g,s)=>{s.card_required=false;},
  'an approved card with no time':(g,s)=>{s.card.approved_at=null;},'a waiting card with an approval time':(g,s)=>{s.card.state='waiting';},'lines on an approved card':(g,s)=>{s.card.lines=['x'];},
  'no stills':(g,s)=>{s.card.stills=0;},'four stills':(g,s)=>{s.card.stills=4;},'a ninth card':(g,s)=>{s.card.number=9;},'a short hash':(g,s)=>{s.card.sha256='abc';},'an unknown state':(g,s)=>{s.card.state='none';},
  'a quote with no unit':(g,s)=>{s.card.quote={amount_minor:275,scale:2};},'an extra key on the card':(g,s)=>{s.card.body='words';},'a missing key on the card':(g,s)=>{delete s.card.lines;},'seven lines':(g,s)=>{s.card.state='changes_requested';s.card.approved_at=null;s.card.lines=Array.from({length:7},()=>'x');},
  'an empty rules key':g=>{g.rules={};},'an unknown rule':g=>{g.rules.cards_v2={since:g.rules.cards.since};},'a rule with no time':g=>{g.rules.cards={};},'a rule with an extra key':g=>{g.rules.cards.exempt=[];}
 }))assert.equal(spoil(change),null,'the reader took '+what);
 // Turning the rule off changes nothing: it reads as off already.
 assert.deepEqual(L.rules.rulesAfter(w.line,{cards:{on:false}},iso(w.clock),'account-owner').changed,[]);
 console.log('PASS: no gate carries a card: a card rule, cards and his decisions on them on record leave the gate byte for byte as it was, a cards key that cannot be read is read by nothing, a rules key that cannot be read still refuses, and the strict reader takes only the one form a Site from before wrote with a card in it');
}

// 6. What a session's check and offer are told: never anything about a card.
{
 const w=world(L);w.early();w.tick(120000);
 const check=(id,more={})=>said(G.mayProduce(w.file(),id,w.ask(more))),soon=(id,more={})=>said(G.mayProduce(w.file(10000),id,w.ask(more)));
 const r2=w.put('w2:reference',w.job());w.decide(r2);w.tick(60000);w.oldCardRule(['w2']);
 // No card, a waiting card, one he sent back and one he approved: the still is open for any quote, a free job included, and his approval of a card settles nothing.
 for(const quote of [0,2.75,48])assert.equal(check('w1:reference',{quote,fresh:true}).code,'pass');
 const v1=await w.card('w1');for(const quote of [0,2.75])assert.equal(check('w1:reference',{quote}).code,'pass');
 w.decideCard('w1',v1,'changes_requested',{lines:[{row:'camera',text:'Other side of the desk'}]});assert.equal(check('w1:reference').code,'pass');
 const v2=await w.card('w1',{camera:{side:'subject_right',words:''}});w.decideCard('w1',v2,'approved',{stills:1});assert.equal(soon('w1:reference').code,'pass','his approval of a card settles nothing');
 // How many stills at once is his number alone, whatever a card asked for or he approved, and the quote is the session's own.
 assert.equal(check('w1:reference',{stills:2,quote:5.5}).reason,'This check asks for 2 stills and this commercial takes one still at a time. The owner turns on stills at once in Standing rules.');
 w.rule({stills:{max:2}});w.tick(1000);assert.equal(check('w1:reference',{stills:2,quote:5.51}).code,'pass','above the quote on the card he approved for one still');
 assert.equal(check('w1:reference',{stills:3,quote:8.25}).reason,'This check asks for 3 stills and the owner allows 2 at once for this commercial.');
 for(const stills of [0,4,1.5,'2',null])assert.equal(check('w1:reference',{stills}).reason,'Say how many stills this check is for: one, two or three.');
 // The clip of a shot whose card waits or was sent back is open, and so is the clip of a shot whose card is its only one.
 const s1=w.put('w1:reference',w.job());w.decide(s1);w.tick(31000);const clipAsk={tier:'final',quote:12,fresh:true,send:[{step:'w1:reference',sha256:s1.hash}]};
 const v3=await w.card('w1',{does:'She stands instead'});assert.equal(check('w1:clip',clipAsk).code,'pass');w.decideCard('w1',v3,'changes_requested',{lines:[{text:'Keep her seated'}]});assert.equal(check('w1:clip',clipAsk).code,'pass');
 await w.card('w2',{stills:1,quote:HF(275)});assert.equal(check('w2:clip',{tier:'final',quote:12,fresh:true,send:[{step:'w2:reference',sha256:r2.hash}]}).code,'pass');
 // Every lock that was there before still comes first: a hold, a step locked behind the animatic.
 w.hold(['w1:clip']);assert.equal(check('w1:clip',clipAsk).code,'held');
 const locked=world(L);locked.oldCardRule();assert.equal(G.mayProduce(locked.file(),'w1:reference',locked.ask()).code,'locked');assert.match(G.mayProduce(locked.file(),'w1:reference',locked.ask()).reason,/Full animatic/);
 // An offer is never held for a card, whenever its job was submitted, with a card on record or none.
 const o=world(L);o.early();o.tick(60000);const offer=(id,more={})=>said(G.mayOffer(o.file(),id,{sha256:sha('still'),now:o.clock+46000,project_id:'fixture-world',...more}));o.oldCardRule();
 for(const submitted_at of [iso(o.clock-60000),iso(o.clock+1000),null])assert.equal(offer('w1:reference',{submitted_at}).code,'pass',String(submitted_at));
 await o.card('w1');assert.equal(offer('w1:reference',{submitted_at:iso(o.clock+1000)}).code,'pass');
 console.log('PASS: a check at a still answers pass with no card, a waiting card, a card he sent back and one he approved, for any quote, and his approval of a card settles nothing; the stills at once are his number alone and the quote the session\'s own; the clip of any shot is open whatever its card reads; every earlier lock still comes first; and an offer is never held for a card');
}

// 7. The Site's side: candidateRefusals never refuses a still over a card.
{
 const w=world(L);w.early();w.tick(60000);
 const cand=(more={})=>({via:'relay',produced_by:'session',tier:null,inputs:[],job:w.job(),unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,...more}),offered={sha256:sha('new still'),review_since:iso(T0-8*3600000)};
 const refusals=(id,c)=>K.candidateRefusals(w.line,id,c,w.statuses(),offered);
 w.oldCardRule();w.tick(60000);
 assert.deepEqual(refusals('w1:reference',cand()),[],'no card');assert.deepEqual(refusals('w1:reference',cand({job:null})),[],'no card and no job');
 const v1=await w.card('w1');w.tick(60000);assert.deepEqual(refusals('w1:reference',cand()),[],'a waiting card');
 w.decideCard('w1',v1,'changes_requested',{lines:[{text:'On reflection, the other side'}]});w.tick(60000);assert.deepEqual(refusals('w1:reference',cand()),[],'a card he sent back');
 const v2=await w.card('w1',{does:'x'});w.decideCard('w1',v2,'approved');w.tick(60000);w.decideCard('w1',v2,'withdrawn');w.tick(60000);assert.deepEqual(refusals('w1:reference',cand()),[],'an approval he took back');
 // A cards entry that cannot be read is read by nothing; a rules key that cannot be read still refuses.
 const kept=w.line.cards;w.line.cards={w1:{versions:'x',decisions:[]}};assert.deepEqual(refusals('w1:reference',cand()),[]);w.line.cards=kept;
 const rules=w.line.rules;w.line.rules={cards:true};assert.deepEqual(refusals('w1:reference',cand()),['The standing rules of this commercial could not be read, so nothing is placed']);w.line.rules=rules;
 assert.deepEqual(K.placementRefusals(w.line,'w1:reference',w.statuses()),[]);assert.deepEqual(K.placementRefusals(w.line,'w3:reference',w.statuses()),[]);
 // The stamp "bought before approval" reads no card.
 const b=world(L);b.early();b.tick(120000);b.oldCardRule();b.tick(60000);const node=b.node('w1:reference'),stamp=job=>K.boughtBeforeApproval(b.snapshot(),node,{job,tier:null},iso(b.clock));
 const early=b.job();assert.equal(stamp(early),false,'no card is approved, and none is asked about');const c1=await b.card('w1');b.decideCard('w1',c1,'approved');b.tick(60000);b.decideCard('w1',c1,'changes_requested',{lines:[{text:'x'}]});
 assert.deepEqual([stamp(early),stamp(b.job())],[false,false]);
 console.log('PASS: a still is never refused over a card: with no card, a waiting card, a card he sent back and an approval he took back it is placed; a cards entry that cannot be read is read by nothing while a rules key that cannot be read still refuses; his own placement is never asked; and the bought-before-approval stamp reads no card');
}

// 8. The bar: no card is anybody's move. A card on record leaves every cell, segment, tile and figure as its step reads.
{
 const w=world(L),rail=()=>{const g=w.gate();return G.railFor(g.steps,w.line.shots,g.marks);},cell=id=>rail().cells.find(c=>c.id===id);
 const bar=()=>M.barFor(w.snapshot()),stills=()=>bar().segments.find(s=>s.key==='stills'),tiles=()=>JSON.stringify(bar().tiles.stills),figures=()=>JSON.stringify(M.lineFigures(w.snapshot()).next_opens);
 const was={rail:JSON.stringify(rail()),stills:JSON.stringify(stills()),tiles:tiles(),opening:M.openingStepFor(w.snapshot()),next:figures()};
 w.oldCardRule();const v1=await w.card('w1');await w.card('w2',{stills:1,quote:null});w.decideCard('w1',v1,'changes_requested',{lines:[{text:'Other side'}]});await w.card('w3');
 assert.deepEqual({rail:JSON.stringify(rail()),stills:JSON.stringify(stills()),tiles:tiles(),opening:M.openingStepFor(w.snapshot()),next:figures()},was,'a card rule and cards on record moved the rail, the bar or the figures');
 assert.ok(rail().cells.every(c=>!('card' in c)));assert.ok(!/card/i.test(stills().words)&&!/card/i.test(tiles()));
 // Open, with a still waiting and a card waiting beside it: the still is what waits on him, and the card is nothing.
 w.early();const s1=w.put('w1:reference',w.job());await w.card('w1',{does:'z'});
 assert.deepEqual([cell('w1:reference').look,cell('w1:reference').whose_move,'card' in cell('w1:reference')],['waiting_on_you','owner',false]);assert.ok(!/card/i.test(stills().words));
 w.decide(s1);assert.deepEqual([cell('w1:reference').look,cell('w1:reference').whose_move],['approved','nobody']);
 w.hold(['w3:reference']);assert.ok(!('card' in cell('w3:reference')));assert.equal(cell('w3:reference').whose_move,'nobody');
 // What a card on record would open is still read the one way, for a record that holds one: the stills asked for and never more than he takes at once.
 const three={stills:3,quote:HF(825)};assert.deepEqual([cardOpening(three,3),cardOpening(three,2),cardOpening(three,1),cardOpening({stills:1,quote:HF(275)},3),cardOpening({stills:2,quote:null},2)],[{stills:3,asked:3,quote:HF(825)},{stills:2,asked:3,quote:null},{stills:1,asked:3,quote:null},{stills:1,asked:1,quote:HF(275)},{stills:2,asked:2,quote:null}]);
 for(const odd of [0,-1,1.5,NaN,undefined,'2'])assert.deepEqual(cardOpening(three,odd),{stills:1,asked:3,quote:null},'a number of stills at once that cannot be read opens one');
 console.log('PASS: a card rule and cards on record, waiting or sent back, leave the rail, the Stills segment, its tiles, the opening step and the figures line exactly as they were; with a still and a card both waiting the still alone is his move; a hold makes the session\'s move nobody\'s; and what a card on record opens is read one way');
}

// 9. Room in the record, in bytes with multi-byte text.
{
 const bytes=value=>new TextEncoder().encode(JSON.stringify(value)).byteLength,id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),wide='漢';
 const largestVersion={id:id(1),number:8,sha256:sha('c'),placed_at:'2026-10-08T12:00:00.000+00:00',by:wide.repeat(60),stills:3,quote:{amount_minor:999999999999,scale:6,unit:'A'+'B'.repeat(19)},people:Array.from({length:4},(_,i)=>wide.repeat(59)+i)};
 const largestDecision={id:'r'.repeat(160),card_id:id(1),sha256:sha('c'),decision:'changes_requested',stills:3,lines:Array.from({length:6},()=>({row:'lessons',text:wide.repeat(400)})),actor:'a'.repeat(60),created_at:'2026-10-08T12:00:00.000+00:00'};
 assert.notEqual(readCardEntry({versions:[largestVersion],decisions:[largestDecision]}),'unread');assert.equal(readCardEntry({versions:[largestVersion],decisions:[{...largestDecision,id:'r'.repeat(161)}]}),'unread','his decision is kept under the id of his request, at most 160 characters');assert.ok(bytes(largestVersion)<1300&&bytes(largestDecision)<7900,'one card takes at most '+bytes(largestVersion)+' bytes of the record and one decision '+bytes(largestDecision));
 // A 40-shot commercial with a history a real one could have: every shot's card sent back once with two lines, revised and approved, and one shot in four revised once more.
 const cards={};for(let s=0;s<40;s++){const versions=[],decisions=[];for(let n=1;n<=(s%4?2:3);n++){versions.push({id:id(s*10+n),number:n,sha256:sha('card '+s+' '+n),placed_at:'2026-10-08T12:00:00.000Z',by:'claude-code session',stills:2,quote:HF(550),people:['Dr. Reed','Sample A Märtens']});decisions.push(n===1?{id:id(5000+s*10+n),card_id:id(s*10+n),sha256:sha('card '+s+' '+n),decision:'changes_requested',lines:[{row:'camera',text:'Camera is on the wrong side of the desk for this line'},{text:'She is standing in the script, and the cup is in her left hand — keep that'}],actor:'account-owner-0001',created_at:'2026-10-08T12:10:00.000Z'}:{id:id(5000+s*10+n),card_id:id(s*10+n),sha256:sha('card '+s+' '+n),decision:'approved',actor:'account-owner-0001',created_at:'2026-10-08T12:20:00.000Z'});}cards['shot-'+String(s+1).padStart(2,'0')]={versions,decisions};}
 for(const entry of Object.values(cards))assert.notEqual(readCardEntry(entry),'unread');
 assert.ok(bytes(cards)<=model.LINE_LIMITS.card_bytes,'a 40-shot commercial with '+Object.values(cards).reduce((n,e)=>n+e.versions.length,0)+' cards takes '+bytes(cards)+' bytes');
 // At the limits of count the key does not fit, which is why the Site measures it before it takes a card: 8 cards for each of 40 shots, each approved, pass the limit.
 const full={};for(let s=0;s<40;s++)full['shot-'+s]={versions:Array.from({length:8},(_,n)=>({id:id(s*10+n),number:n+1,sha256:sha('c'+s+n),placed_at:'2026-10-08T12:00:00.000Z',by:'claude-code session',stills:2,quote:HF(550),people:['Dr. Reed']})),decisions:Array.from({length:8},(_,n)=>({id:id(9000+s*10+n),card_id:id(s*10+n),sha256:sha('c'+s+n),decision:'approved',actor:'account-owner-0001',created_at:'2026-10-08T12:20:00.000Z'}))};
 assert.ok(bytes(full)>model.LINE_LIMITS.card_bytes&&bytes(full)<model.LINE_LIMITS.card_bytes*2);
 const room=model.LINE_LIMITS.line_bytes-model.LINE_LIMITS.candidate_bytes-model.LINE_LIMITS.card_bytes;assert.ok(room>=700000,'with the cards key and the descriptions at their limits '+room+' bytes of the record are left for versions, decisions and notes');
 console.log('PASS: in bytes, with three-byte text: one card takes under 1,300 bytes of the record and one decision under 7,900; a 40-shot commercial with every card sent back once and approved ('+bytes(cards)+' bytes) fits card_bytes; 320 approved cards do not, so the key is measured before a card is taken; and with cards and descriptions at their limits '+room+' bytes of the record remain');
}

// 10. What the page draws from a card.
{
 const body=cardBody({lessons:{followed:[{n:4,how:'camera on her left, as scripted'}],not_followed:[{n:9,how:'the chair cannot be hidden in a wide'}],na:[7]}}),rows=V.cardRows(body);
 assert.deepEqual(rows.map(r=>r.label),CARD_ROWS.map(r=>r.label));assert.deepEqual(rows.map(r=>r.key),CARD_ROWS.map(r=>r.key));assert.ok(rows.every(r=>r.changed===false&&Array.isArray(r.lines)&&typeof r.empty==='string'));
 const by=Object.fromEntries(rows.map(r=>[r.key,r]));
 assert.deepEqual(by.says.lines,['We open at eight.']);assert.deepEqual(by.camera.lines,['Subject\'s left · just off her shoulder','Medium close, eye level','50mm']);assert.deepEqual(by.hidden.lines,['The second chair: It is behind the plant in the script']);assert.equal(by.hidden.tinted,true);assert.equal(rows.filter(r=>r.tinted).length,1);
 assert.deepEqual(by.who.lines,['Dr. Reed']);assert.deepEqual(by.lessons.lines,['Lesson 4 · followed · camera on her left, as scripted','Lesson 7 · does not apply','Lesson 9 · not followed · the chair cannot be hidden in a wide']);
 const bare=V.cardRows(cardBody({says:'',hidden:[],people:[],then:'',risks:[],lens:'',camera:{side:'front',words:''}}));assert.deepEqual(bare.map(r=>r.lines.length),[0,1,2,0,0,0,0,0]);assert.equal(bare[0].empty,'Nothing is said in this shot');assert.equal(bare[5].empty,'Nobody real is in frame');
 // A revised card: the rows that differ say so, and only those.
 const revised=cardBody({camera:{side:'subject_right',words:'just off her shoulder'},people:['Dr. Reed','Jordan']}),changed=V.cardRows(revised,cardBody());assert.deepEqual(changed.filter(r=>r.changed).map(r=>r.key),['camera','who']);assert.deepEqual(V.cardRows(cardBody(),cardBody()).filter(r=>r.changed),[]);
 assert.deepEqual(V.cardPromptLine(body),{line:'The prompt that will be sent · 51 characters · GPT Image 2.5',changed:false});assert.equal(V.cardPromptLine(cardBody({prompt:{model:'GPT Image 2.5',text:'Another'}}),body).changed,true);
 assert.equal(V.cardOpens(2,HF(550)),'2 stills · 5.5 HF');assert.equal(V.cardOpens(1,HF(275)),'1 still · 2.75 HF');assert.equal(V.cardOpens(3,null),'3 stills · no quote given');assert.ok(!/ 0 HF/.test(V.cardOpens(2,null)));
 // Session text comes out as the text it is, for the page to draw as text.
 const hostile=V.cardRows({...cardBody(),does:'<script>alert(1)</script>'});assert.equal(hostile[1].lines[0],'<script>alert(1)</script>');
 console.log('PASS: the rows of a card come out in their fixed order with the camera side as a fixed word, the hidden row alone tinted, the session\'s lesson answers by number and a row with nothing saying so; a revised card marks only the rows that differ; and a card with no quote says so and never shows a zero');
}

// Every refusal a session reads is a plain sentence.
for(const reason of reasons){assert.ok(/^[A-Z].*[.]$/.test(reason)||reason.startsWith(G.HELD),reason);assert.ok(!/undefined|null|NaN|\[object/.test(reason),reason);assert.ok(!/[\r\n]/.test(reason));}
console.log('PASS: '+reasons.size+' distinct sentences from the card rules read as plain sentences');
