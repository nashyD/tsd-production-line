// What was already said about a file, set beside the version it concerns. Pure and local: no server, no files.
// Words about this exact file and words about a different file are kept apart, nothing is ticked from either, and a step's state never reads them.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const here=path.dirname(fileURLToPath(import.meta.url)),lib=name=>importTs(path.join(here,'../lib/production-line',name));
const model=await lib('model.ts'),{reportedContext,REPORTED_LIMIT}=await lib('reported.ts'),{evidenceKinds}=await lib('evidence.ts');
const T0=Date.parse('2026-10-08T12:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),sha=text=>createHash('sha256').update(String(text)).digest('hex'),clone=value=>JSON.parse(JSON.stringify(value));
const freeze=value=>{if(value&&typeof value==='object'){Object.freeze(value);for(const v of Object.values(value))freeze(v);}return value;};
assert.equal(REPORTED_LIMIT,50);

// A commercial with imported evidence in the shapes the evidence store writes: source files, reported decisions bound to a receipt, notes on a source.
function world(){
 const line=model.seedLine('cove','Owner');line.revision=12;line.speech_required=false;line.shots=[{id:'one',title:'Kitchen'},{id:'two',title:'Porch'}];line.candidates={};line.evidence={records:[],claims:[],notes:[],provider_observations:[]};
 const have={};let n=0,clock=T0-86400000;
 const uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0'),tick=()=>iso(clock+=60000),node=id=>model.nodes(line).find(x=>x.id===id);
 const source=(name,kind='working_proof',more={})=>{assert.ok(evidenceKinds.includes(kind));const s={id:uuid(),kind,name,mime:name.endsWith('.png')?'image/png':name.endsWith('.mp4')?'video/mp4':'text/plain',size:100,hash:sha('source '+name),source_time:tick(),provenance:'Imported from the production folder',limitations:'None recorded',related_ids:[],supersedes:null,created_at:tick(),recorded_by:'owner-account',external_id:'cove:'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-'),source_time_basis:'file_mtime',...more};line.evidence.records.push(s);return s;};
 const claim=(subject,receipt,more={})=>{const c={id:uuid(),subject_id:subject.id,receipt_id:receipt.id,subject_hash:subject.hash,receipt_hash:receipt.hash,reported_approver:'Sam Rivera',reported_at:tick(),scopes:['likeness','composition'],exclusions:'Motion and sound were out of scope',created_at:tick(),recorded_by:'owner-account',...more};line.evidence.claims.push(c);return c;};
 const note=(subject,text,more={})=>{const x={id:uuid(),source_id:subject.id,hash:subject.hash,text,at_ms:null,created_at:tick(),created_by:'owner-account',...more};line.evidence.notes.push(x);return x;};
 const put=(id,hash,record={via:'owner',tier:null,withdrawn_at:null})=>{const v={id:uuid(),node_id:id,number:line.versions.filter(x=>x.node_id===id).length+1,asset_id:'asset-'+(++n),name:id.replace(':','-')+'.bin',hash,size:100,mime:'image/png',duration_ms:null,input_versions:model.dependencies(line,node(id)),created_at:tick(),created_by:'owner-account'};line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]=record;return v;};
 const states=()=>model.nodes(line).map(x=>[x.id,model.statusFor(line,x.id,have)]);
 return {line,have,source,claim,note,put,states,context:version=>reportedContext({line},version)};
}
const ITEM=['kind','text','said_at','about','by','verbatim'];
function sound(context){
 assert.deepEqual(Object.keys(context),['exact','related']);
 for(const item of [...context.exact,...context.related]){
  assert.deepEqual(Object.keys(item).slice(0,6),ITEM);assert.ok(['reported_decision','source_note'].includes(item.kind));assert.ok(typeof item.text==='string'&&item.text.length>0);assert.ok(item.said_at===null||Number.isFinite(Date.parse(item.said_at)));
  assert.deepEqual(Object.keys(item.about),['title','sha256']);assert.match(item.about.sha256,/^[a-f0-9]{64}$/);assert.deepEqual(Object.keys(item).slice(6),item.kind==='reported_decision'?['scopes','exclusions']:'at_ms' in item?['at_ms']:[]);
  // Nothing in an item is a decision, a tick or a state.
  for(const key of ['decision','approved','state','watched_entire','heard_audio','version_id','actor','recorded_by','created_by','receipt_hash'])assert.ok(!(key in item),'An item carries '+key);
 }
 for(const item of context.exact)assert.ok(!context.related.includes(item));
 return context;
}

// 1. Words about this exact file, by SHA-256, and nothing about any other.
{
 const w=world(),still=w.source('Kitchen still A.png'),other=w.source('Porch still.png'),receipt=w.source('Approval message.txt','approval_receipt'),take=w.source('Kitchen take.mp4','native_take');
 const said=w.claim(still,receipt,{verbatim:'Love this one, her face is exactly right'}),bare=w.claim(still,receipt,{reported_at:null,scopes:['likeness'],exclusions:'Nothing else was looked at'});
 const relayed=w.note(still,'Hands look a little soft, fix before the clip',{reported_by:'Sam Rivera',reported_at:'2026-10-07T09:00:00.000Z',origin_ref:'message of 7 October',external_id:'cove:feedback:1'}),typed=w.note(still,'Keep the window light'),onBehalf=w.note(still,'Sample B liked the apron',{reported_by:'Sample B'});
 w.claim(other,receipt,{verbatim:'The porch one is fine'});w.note(other,'Porch railing is crooked');w.note(take,'Too fast at the start',{at_ms:1200});
 const version=w.put('one:reference',still.hash,{via:'owner',tier:null,withdrawn_at:null,placed_from:{source_id:still.id,sha256:still.hash}}),before=JSON.stringify(w.line),context=sound(reportedContext(freeze({line:clone(w.line)}),freeze(clone(version))));
 assert.equal(JSON.stringify(w.line),before);assert.deepEqual(context.related,[]);
 const about={title:'Kitchen still A.png',sha256:still.hash};
 assert.deepEqual(context.exact,[
  {kind:'source_note',text:'Hands look a little soft, fix before the clip',said_at:'2026-10-07T09:00:00.000Z',about,by:'Sam Rivera',verbatim:true},
  {kind:'reported_decision',text:'Love this one, her face is exactly right',said_at:said.reported_at,about,by:'Sam Rivera',verbatim:true,scopes:['likeness','composition'],exclusions:'Motion and sound were out of scope'},
  // Written here by the signed-in account: said when it was written.
  {kind:'source_note',text:'Keep the window light',said_at:typed.created_at,about,by:null,verbatim:true},
  // A decision recorded without his words gives the criteria it was recorded for and says the words are the record's. Its time is not on record, so it comes last.
  {kind:'reported_decision',text:'Recorded as approved for likeness',said_at:null,about,by:'Sam Rivera',verbatim:false,scopes:['likeness'],exclusions:'Nothing else was looked at'},
  // Recorded on someone's behalf with no time: the time it was typed in is never passed off as the time it was said.
  {kind:'source_note',text:'Sample B liked the apron',said_at:null,about,by:'Sample B',verbatim:true}]);
 assert.ok(relayed.id&&bare.id&&onBehalf.id);
 // The same bytes at another step read the same way, and a file nobody spoke about has nothing.
 assert.deepEqual(w.context({id:'x',node_id:'two:reference',hash:still.hash}).exact,context.exact);assert.deepEqual(sound(w.context({id:'x',node_id:'music',hash:sha('a new file')})),{exact:[],related:[]});
 // The receipt is the paper the decision was read from. Words about the still are never shown on the receipt's own bytes.
 assert.deepEqual(sound(w.context({id:'x',node_id:'script',hash:receipt.hash})),{exact:[],related:[]});
 // A time on a clip is carried with the note.
 assert.deepEqual(sound(w.context({id:'x',node_id:'one:clip',hash:take.hash})).exact,[{kind:'source_note',text:'Too fast at the start',said_at:w.line.evidence.notes.at(-1).created_at,about:{title:'Kitchen take.mp4',sha256:take.hash},by:null,verbatim:true,at_ms:1200}]);
 console.log('PASS: words recorded about this exact file are found by its SHA-256, each with who said it, when, and the file it was about; a decision recorded without his words says so; a time that is not on record is never made up; words about another file and the receipt\'s own bytes give nothing');
}

// 2. Words about a different file: another file at the same step, a file the candidate names, a source recorded as related.
{
 const w=world(),first=w.source('Kitchen still A.png'),receipt=w.source('Approval message.txt','approval_receipt'),elsewhere=w.source('Porch still.png');
 w.note(first,'Her jaw is too wide',{reported_by:'Sam Rivera',reported_at:'2026-10-06T10:00:00.000Z'});w.claim(first,receipt,{verbatim:'No, redo the face',reported_at:'2026-10-06T11:00:00.000Z',scopes:['likeness']});w.note(elsewhere,'Porch is fine');
 const v1=w.put('one:reference',first.hash,{via:'owner',tier:null,withdrawn_at:null,placed_from:{source_id:first.id,sha256:first.hash}});
 // The retake is a different file at the same step: what he said about the first still is shown as about that other file.
 const v2=w.put('one:reference',sha('retake'),{via:'relay',tier:null,withdrawn_at:null,bought_before_approval:false,inputs:[],job:null});
 const retake=sound(w.context(v2)),about={title:'Kitchen still A.png',sha256:first.hash};assert.deepEqual(retake.exact,[]);
 assert.deepEqual(retake.related,[{kind:'source_note',text:'Her jaw is too wide',said_at:'2026-10-06T10:00:00.000Z',about,by:'Sam Rivera',verbatim:true},{kind:'reported_decision',text:'No, redo the face',said_at:'2026-10-06T11:00:00.000Z',about,by:'Sam Rivera',verbatim:true,scopes:['likeness'],exclusions:'Motion and sound were out of scope'}]);
 assert.deepEqual(sound(w.context(v1)).exact,retake.related);assert.deepEqual(w.context(v1).related,[]);
 // A clip names the reference it was made from: words about that reference stand beside the clip as about a different file.
 const clip=w.put('one:clip',sha('draft clip'),{via:'relay',tier:'draft',withdrawn_at:null,bought_before_approval:false,inputs:[{node_id:'one:reference',sha256:first.hash},{node_id:'voice',sha256:sha('nothing said about this')}],job:null});
 assert.deepEqual(sound(w.context(clip)),{exact:[],related:retake.related});
 // A step with nothing in common shows none of it.
 const porch=w.put('two:reference',sha('porch retake'));assert.deepEqual(sound(w.context(porch)),{exact:[],related:[]});
 // Sources recorded as related, or as replacing one another, are related in both directions.
 const corrected=w.source('Kitchen still A corrected.png','working_proof',{supersedes:first.id}),board=w.source('Kitchen board.png','appearance_reference',{related_ids:[corrected.id]});w.note(board,'Match the board for the apron colour');
 const fixed=w.put('two:reference',corrected.hash);{const c=sound(w.context(fixed));assert.deepEqual(c.exact,[]);assert.deepEqual(c.related.map(i=>i.about.title),['Kitchen still A.png','Kitchen still A.png','Kitchen board.png']);}
 w.note(corrected,'This one is right');{const c=sound(w.context({id:'x',node_id:'endcard',hash:first.hash}));assert.deepEqual(c.exact.map(i=>i.text),['Her jaw is too wide','No, redo the face']);assert.deepEqual(c.related.map(i=>i.text),['This one is right']);}
 assert.deepEqual(sound(w.context({id:'x',node_id:'endcard',hash:board.hash})).related.map(i=>i.text),['This one is right']);
 // Words about this exact file are never repeated under the other heading, even when the file is named as its own input.
 w.line.candidates[v1.id].inputs=[{node_id:'one:reference',sha256:first.hash}];{const c=sound(w.context(v1));assert.equal(c.exact.length,2);assert.ok(c.related.every(i=>i.about.sha256!==first.hash));}
 console.log('PASS: words about another file at the same step, about a file the candidate names and about a source recorded as related are shown as about that other file, each under its own name and SHA-256, and never mixed with words about this exact file');
}

// 3. Order, bounds, and records it cannot read.
{
 const w=world(),still=w.source('Kitchen still A.png'),receipt=w.source('Approval message.txt','approval_receipt');
 for(let i=0;i<60;i++)w.note(still,'Note '+String(i).padStart(2,'0'),{reported_by:'Sam Rivera',reported_at:iso(T0-i*3600000)});
 const many=sound(w.context({id:'x',node_id:'one:reference',hash:still.hash}));assert.equal(many.exact.length,50);assert.deepEqual([many.exact[0].text,many.exact.at(-1).text],['Note 49','Note 00'],'oldest first, and the newest are kept');
 // Nothing malformed is shown, nothing throws, and nothing is invented for a field that is missing.
 const odd=clone(w.line);odd.evidence.notes=[null,5,{text:'no hash'},{hash:still.hash},{hash:still.hash,text:''},{hash:'ABC',text:'bad hash'},{hash:still.hash,text:'x'.repeat(4001)},{hash:still.hash,text:'Kept',at_ms:-5,reported_at:'not a time',source_id:'gone'}];
 odd.evidence.claims=[null,{subject_hash:still.hash},{subject_hash:still.hash,scopes:[7,null]},{subject_hash:still.hash,scopes:['likeness',9],reported_approver:5,reported_at:5,exclusions:{}},{subject_hash:receipt.hash,verbatim:'About the receipt itself'}];
 assert.deepEqual(sound(reportedContext({line:odd},{id:'x',node_id:'one:reference',hash:still.hash})).exact,[{kind:'reported_decision',text:'Recorded as approved for likeness',said_at:null,about:{title:'',sha256:still.hash},by:null,verbatim:false,scopes:['likeness'],exclusions:''},{kind:'source_note',text:'Kept',said_at:null,about:{title:'',sha256:still.hash},by:null,verbatim:true}]);
 const empty={exact:[],related:[]};
 for(const [snapshot,version] of [[undefined,undefined],[null,null],[{line:w.line},null],[{line:w.line},{}],[{line:w.line},{hash:'nope'}],[{line:w.line},{hash:5}],[{},{hash:still.hash}],[{line:5},{hash:still.hash}],[{line:{evidence:'none'}},{hash:still.hash}],[{line:{evidence:{records:'x',claims:{},notes:7}}},{hash:still.hash}],['x',[]]])assert.deepEqual(reportedContext(snapshot,version),empty);
 console.log('PASS: the oldest words come first and the newest '+REPORTED_LIMIT+' are kept; a record that cannot be read is left out and never guessed at; nothing here throws');
}

// 4. It is for reading only: no step's state reads it, and it reads only the commercial it is given.
{
 const w=world(),still=w.source('Kitchen still A.png'),receipt=w.source('Approval message.txt','approval_receipt');for(const id of ['script','scene','animatic'])w.put(id,sha(id));
 const version=w.put('one:reference',still.hash),plain=JSON.stringify(w.states());
 w.claim(still,receipt,{verbatim:'Approved, all of it',scopes:['realism','likeness','composition']});w.note(still,'Approved');assert.equal(w.context(version).exact.length,2);
 assert.equal(JSON.stringify(w.states()),plain,'Recorded words changed the state of a step');assert.equal(model.statusFor(w.line,'one:reference',w.have).approved_scopes.length,0,'a reported decision ticks nothing');assert.equal(w.line.decisions.length,0);
 assert.throws(()=>model.checkApproval(w.line,version,['realism','likeness','composition'],w.have,{}),/Approve Full animatic/,'what was said elsewhere opens nothing here');
 const bare=clone(w.line);delete bare.evidence;assert.equal(JSON.stringify(model.nodes(bare).map(x=>[x.id,model.statusFor(bare,x.id,w.have)])),plain);
 const source=name=>fs.readFileSync(path.join(here,'../lib/production-line',name),'utf8');
 assert.doesNotMatch(source('model.ts'),/from '\.\/reported'/);assert.doesNotMatch(source('gate.ts'),/from '\.\/reported'|reportedContext|verbatim/,'the gate a session reads carries none of it');assert.deepEqual([...source('reported.ts').matchAll(/\bfrom '([^']+)'/g)].map(m=>m[1]),[],'the reading imports no rule');
 // Another commercial's record is simply not there to read.
 const other=world();other.note(other.source('Kitchen still A.png'),'Said about another commercial');assert.equal(other.context(version).exact.length,1);assert.equal(w.context(version).exact.every(i=>i.text!=='Said about another commercial'),true);
 console.log('PASS: recorded words tick nothing and change no step\'s state, the status rule and the gate import nothing from them, and only the commercial given is read');
}
