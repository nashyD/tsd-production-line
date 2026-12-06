import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const compiled=ts.transpileModule(fs.readFileSync('lib/production-line/pending-save.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
// The module is loaded from a data: URL, where no relative import can resolve.
assert.doesNotMatch(compiled,/^\s*import\s/m,'lib/production-line/pending-save.ts must stay import-free');
const {pendingKey,pointerFor,readPointers,writePointer,removePointer,revisionConflict,resendAllowed,REVISION_CONFLICTS,REVISION_CONFLICT,REFUSED_STATUSES,refusal,unsavedReply,savedReply,refusedFrom,refusedAt,readAddress,addressFor,...D}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const values=new Map();
const storage={get length(){return values.size},key:i=>[...values.keys()][i]??null,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
const P='pilot',T='sample-a',base=pendingKey('owner',P),other=pendingKey('another owner',P);
// Markers written by earlier builds for the original pilot must still be found.
assert.equal(base,'tsdpl-pending-v1:owner:pilot');assert.equal(other,'tsdpl-pending-v1:another%20owner:pilot');
const request=(id,project=P)=>({project_id:project,event_id:id,action:'review',expected_revision:1,text:'PRIVATE FEEDBACK',watched_entire:true,credential:'NEVER STORE'});
const pointer=(id,project=P)=>pointerFor(request(id,project),'2026-10-07T18:00:00Z');
const ids=(key,project=P)=>readPointers(storage,key,project).map(x=>x.event_id);
writePointer(storage,base,pointer('X'),P);
// Two tabs both reconcile X. B finishes and starts Y; late A clears only X.
removePointer(storage,base,'X');writePointer(storage,base,pointer('Y'),P);removePointer(storage,base,'X');
assert.deepEqual(ids(base),['Y']);
assert.deepEqual(ids(other),[]);
// Concurrent new requests each retain a receipt pointer, independent of order.
writePointer(storage,base,pointer('Z'),P);assert.deepEqual(ids(base),['Y','Z']);
removePointer(storage,base,'Y');assert.deepEqual(ids(base),['Z']);
const raw=[...values.values()].join('');for(const forbidden of ['PRIVATE FEEDBACK','watched_entire','credential','NEVER STORE'])assert.ok(!raw.includes(forbidden));
assert.deepEqual(Object.keys(JSON.parse([...values.values()][0])).sort(),['schema','project_id','event_id','action','expected_revision','started_at'].sort());
// Failed persistence is surfaced before a write can be submitted; failed removal
// retains the same pointer for receipt reconciliation instead of dropping it.
assert.throws(()=>writePointer({...storage,setItem(){throw new Error('QuotaExceededError')}},base,pointer('failed'),P),/QuotaExceeded/);
assert.throws(()=>removePointer({...storage,removeItem(){throw new Error('SecurityError')}},base,'Z'),/SecurityError/);
assert.equal(readPointers(storage,base,P)[0].event_id,'Z');
values.set(base+':request:corrupt','{broken');assert.throws(()=>readPointers(storage,base,P));values.delete(base+':request:corrupt');
values.set(base+':request:anonymous',JSON.stringify({...pointer('anonymous'),project_id:''}));assert.throws(()=>readPointers(storage,base,P),/unreadable/);values.delete(base+':request:anonymous');
// One viewer, two commercials: each sees, blocks on and clears only its own marker.
const sampleA=pendingKey('owner',T);assert.notEqual(sampleA,base);
writePointer(storage,sampleA,pointer(T+':A',T),T);
assert.deepEqual(ids(base),['Z']);assert.deepEqual(ids(sampleA,T),[T+':A']);assert.deepEqual(ids(pendingKey('another owner',T),T),[]);
removePointer(storage,sampleA,T+':A');assert.deepEqual(ids(sampleA,T),[]);assert.deepEqual(ids(base),['Z']);
writePointer(storage,sampleA,pointer(T+':B',T),T);removePointer(storage,base,'Z');assert.deepEqual(ids(base),[]);assert.deepEqual(ids(sampleA,T),[T+':B']);removePointer(storage,sampleA,T+':B');
// A marker for another commercial is never filed under this one...
assert.throws(()=>writePointer(storage,base,pointer(T+':C',T),P),/another commercial/);assert.equal(values.size,0);
// ...and one that is already there is skipped without throwing, without blocking this commercial and without being deleted.
const stray=base+':request:'+encodeURIComponent(T+':D');values.set(stray,JSON.stringify(pointer(T+':D',T)));values.set(base,JSON.stringify(pointer(T+':E',T)));
assert.deepEqual(ids(base),[]);writePointer(storage,base,pointer('own'),P);assert.deepEqual(ids(base),['own']);removePointer(storage,base,'own');
assert.ok(values.has(stray));assert.ok(values.has(base));values.clear();
// Identifiers cannot forge a delimiter to reach the validation workspace or another commercial's request keys.
assert.notEqual(pendingKey('owner',P+':validation'),base+':validation');assert.ok(!pendingKey('owner',P+':request:X').startsWith(base+':request:'));assert.notEqual(pendingKey('owner:'+P,'x'),pendingKey('owner',P+':x'));
// The real and validation workspaces of one commercial keep separate markers.
const validation=base+':validation';writePointer(storage,validation,pointer('V'),P);writePointer(storage,base,pointer('R'),P);
assert.deepEqual(ids(base),['R']);assert.deepEqual(ids(validation),['V']);removePointer(storage,base,'R');removePointer(storage,validation,'V');assert.equal(values.size,0);
writePointer(storage,base,pointer('Z'),P);
values.set(base,JSON.stringify(pointer('legacy')));removePointer(storage,base,'Z');assert.equal(readPointers(storage,base,P)[0].event_id,'legacy');removePointer(storage,base,'legacy');assert.deepEqual(readPointers(storage,base,P),[]);
// What the review client makes of a 409 from a commercial that was closed around one request.
// The one function that decides it is compiled from the client's source text, so it must stay self-contained there.
const client=fs.readFileSync('app/production-line/production-line.tsx','utf8'),decider=/\nfunction closedReply\([\s\S]*?\n\}\n/.exec(client);
assert.ok(decider,'app/production-line/production-line.tsx must keep closedReply as one self-contained function');
const {closedReply}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(decider[0]+'export {closedReply};',{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
const SAVED='Saved. This commercial was closed straight afterwards; the record is kept and returns when it is reopened.',CANCELLED='Cancelled. This commercial was closed straight afterwards; nothing from that request was saved.',NOT_SAVED='This commercial was closed. That request was not saved.';
// The three replies the server gives. Saved and cancelled settle the marker under the server's own sentence; the third keeps it.
assert.deepEqual(closedReply({error:SAVED,committed:true,event_id:'X',receipt:{status:'committed',event_id:'X'},revision:4},'X'),{settles:true,saved:true,text:SAVED});
assert.deepEqual(closedReply({error:SAVED,committed:true,event_id:'X'},'X'),{settles:true,saved:true,text:SAVED});
assert.deepEqual(closedReply({error:CANCELLED,committed:false,cancelled:true,event_id:'X',receipt:{status:'cancelled',event_id:'X'}},'X'),{settles:true,saved:false,text:CANCELLED});
assert.deepEqual(closedReply({error:NOT_SAVED,committed:false,cancelled:false,event_id:'X',receipt:{status:'not_recorded',event_id:'X'}},'X'),{settles:false,saved:false,text:NOT_SAVED});
// A cancellation is never worded as a save, nor a save as a cancellation. A reply that says both settles nothing, so the marker stays for an exact receipt.
for(const reply of [{error:SAVED,committed:false,cancelled:true,event_id:'X'},{error:CANCELLED,committed:true,event_id:'X'},{error:SAVED,committed:true,cancelled:true,event_id:'X'},{error:CANCELLED,committed:true,cancelled:true,event_id:'X'}]) {const out=closedReply(reply,'X');assert.equal(out.settles,false);assert.equal(out.saved,false);}
// A reply without a sentence still gets the right word.
assert.deepEqual(closedReply({committed:false,cancelled:true,event_id:'X'},'X'),{settles:true,saved:false,text:'Cancelled. Nothing from that request was saved.'});
assert.deepEqual(closedReply({committed:true,event_id:'X'},'X'),{settles:true,saved:true,text:'Saved.'});
// Only a reply that names this exact request settles its marker, and only strict true counts.
for(const reply of [{error:SAVED,committed:true,event_id:'Y'},{error:SAVED,committed:true},{error:CANCELLED,cancelled:true,event_id:T+':X'},{error:SAVED,committed:'true',event_id:'X'},{error:SAVED,committed:1,event_id:'X'},{error:'Refresh saved state before cancelling the unresolved request'},{}]) assert.equal(closedReply(reply,'X').settles,false);
assert.equal(closedReply({error:'Refresh saved state before cancelling the unresolved request'},'X').text,'Refresh saved state before cancelling the unresolved request');
// A revision conflict is the one refusal that is known to have saved nothing, so it is told apart from every other 409 by the server's exact sentence.
// Both sentences are the server's own: the check before the write, and the write that lost.
for(const file of ['app/api/production-line/route.ts','server/production-line/store.ts'])assert.ok(REVISION_CONFLICTS.some(sentence=>fs.readFileSync(file,'utf8').includes("RuleError(409,'"+sentence+"')")),file+' still says one of the two revision sentences');
assert.equal(REVISION_CONFLICTS.length,2);for(const sentence of REVISION_CONFLICTS){assert.equal(revisionConflict(409,sentence),true);assert.equal(revisionConflict(409,' '+sentence+' '),true);assert.equal(revisionConflict(422,sentence),false);assert.equal(revisionConflict(200,sentence),false);}
for(const other of ['This version has been replaced. Open the latest version','File identity changed. Reload this version','That request ID was already used for a different action','This request was cancelled. Reload and review before starting a new action.','Review workspace changed. Reload the intended workspace before saving.',SAVED,CANCELLED,NOT_SAVED,'',undefined,null,409,{error:REVISION_CONFLICTS[0]}])assert.equal(revisionConflict(409,other),false,String(other));
// A review goes again once only when nothing it rested on has moved: the same exact version is still current, the step reads the same state and gives the same reasons,
// every note it closes is still open, and no decision has been added to that version since he tapped. His own newer decision from another device always stops it.
{const sent={version_id:'v2',hash:'h2',state:'blocked',reasons:['1 unresolved blocking note'],closes_note_ids:['n1'],decisions:['d1']},now={current_version_id:'v2',hash:'h2',state:'blocked',reasons:['1 unresolved blocking note'],open_note_ids:['n1','n9'],decisions:['d1']};
 assert.equal(resendAllowed(sent,now),true);assert.equal(resendAllowed({...sent,state:'review',reasons:[],closes_note_ids:[],decisions:[]},{...now,state:'review',reasons:[],open_note_ids:[],decisions:[]}),true);
 for(const moved of [{current_version_id:'v3'},{current_version_id:undefined},{current_version_id:null},{hash:'other'},{hash:undefined},{reasons:[]},{reasons:['1 unresolved blocking note','Approve Script']},{reasons:['2 unresolved blocking notes']},{open_note_ids:['n9']},{open_note_ids:[]}])assert.equal(resendAllowed(sent,{...now,...moved}),false,JSON.stringify(moved));
 // The case the earlier rule let through. From his other device he sent the same version back with one typed line and no pin: the version, its hash, the reasons (none) and the open notes are
 // all as they were, and only the decisions on that version differ. The same holds for his partial approval, and for his approval followed by a take-back.
 {const tapped={version_id:'v1',hash:'h1',state:'review',reasons:[],closes_note_ids:[],decisions:[]},unmoved={current_version_id:'v1',hash:'h1',state:'review',reasons:[],open_note_ids:[],decisions:[]};
  assert.equal(resendAllowed(tapped,unmoved),true,'A save lost only to a write elsewhere, such as a relay placement at another step, goes again');
  assert.equal(resendAllowed(tapped,{...unmoved,state:'changes_requested',decisions:['sent-back-from-the-mac']}),false,'His own request for changes on that version stops the resend');
  assert.equal(resendAllowed(tapped,{...unmoved,decisions:['partial-approval']}),false,'A decision added to that version stops the resend even when the state reads the same');
  assert.equal(resendAllowed(tapped,{...unmoved,decisions:['approved','taken-back']}),false);
  assert.equal(resendAllowed(tapped,{...unmoved,state:'changes_requested'}),false,'A state that moved stops the resend whatever else matches');assert.equal(resendAllowed(tapped,{...unmoved,state:'skipped'}),false);}
 for(const moved of [{decisions:['d1','d2']},{decisions:[]},{decisions:['d2']},{decisions:undefined},{decisions:'d1'},{state:'review'},{state:undefined}])assert.equal(resendAllowed(sent,{...now,...moved}),false,JSON.stringify(moved));
 // A caller that does not say which decisions it saw is never sent again.
 {const {decisions:_none,...bare}=sent;void _none;assert.equal(resendAllowed(bare,now),false);const {state:_no,...stateless}=sent;void _no;assert.equal(resendAllowed(stateless,{...now,state:undefined}),false);}
 assert.equal(resendAllowed({...sent,version_id:''},{...now,current_version_id:''}),false);}
// Both callers on the page hand the rule what the version on screen rested on, read by the one function that reads the fresh snapshot, so the two sides are compared like for like.
{const page=fs.readFileSync('app/production-line/production-line.tsx','utf8');
 assert.match(page,/const restsOn=\(d:LineData,stepId:string\)=>\{const now=d\.line\.current\[stepId\];return \{current_version_id:now,[^\n]*state:d\.steps\.find\(s=>s\.id===stepId\)\?\.state\|\|'',[^\n]*decisions:d\.line\.decisions\.filter\(x=>x\.version_id===now\)\.map\(x=>x\.id\)\};\};/);
 assert.equal((page.match(/[ ,]basis=restsOn\(data,step\.id\),sent=\{version_id:version\.id,hash:version\.hash,state:basis\.state,reasons:basis\.reasons,closes_note_ids:[a-z\[\]]+,decisions:basis\.decisions\}/g)||[]).length,1,'Approve and Request changes both name the decisions of the version on screen');
 assert.equal((page.match(/resendAllowed\(sent,restsOn\(fresh,stepId\)\)/g)||[]).length,2);}
// A REFUSAL THAT WAS RECEIVED IS NOT A LOST REPLY. When the server answers a request with its own sentence, the page asks once, by itself, whether that request was recorded.
// Only "not recorded" for this exact request clears the marker. No answer, a fault, or a read that says anything else leaves the marker exactly as it was, and the page never cancels by itself.
{const SENTENCE='This step is on hold: waiting on the logo',id=P+':abc',reads=[];
 const read=answer=>async()=>{reads.push(answer);if(answer instanceof Error)throw answer;return answer;},not={status:'not_recorded',event_id:id};
 assert.deepEqual([...REFUSED_STATUSES].sort((a,b)=>a-b),[400,403,404,409,413,415,422,423]);
 // One side: every refusal the server words itself, confirmed by one read, settles.
 for(const status of [400,403,404,409,413,415,422,423]){reads.length=0;assert.equal(refusal(status,{error:' '+SENTENCE+' '}),SENTENCE,String(status));assert.deepEqual(await unsavedReply(status,{error:SENTENCE},id,read(not)),{conflict:false,sentence:SENTENCE},String(status));assert.equal(reads.length,1,'Exactly one read is asked');}
 // The other side: the same refusal keeps its marker whenever that one read does not say "not recorded" for this exact request.
 for(const answer of [{status:'committed',event_id:id,result:{}},{status:'cancelled',event_id:id},{status:'not_recorded',event_id:P+':other'},{status:'not_recorded'},{status:'unknown',event_id:id},{error:'Saved request not found'},null,undefined,'not_recorded',7,[],new Error('Failed to fetch')]){reads.length=0;assert.equal(await unsavedReply(422,{error:SENTENCE},id,read(answer)),null,JSON.stringify(answer)??String(answer));assert.equal(reads.length,1);}
 // No answer, a fault on the server, a lost sign-in and a success are no refusal: nothing is read and the marker stays.
 for(const [status,body] of [[0,null],[500,{error:'boom'}],[502,{error:'Bad gateway'}],[503,{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}],[504,null],[401,{error:'Sign in to your private production workspace'}],[200,{error:SENTENCE}],[201,{}],[302,{error:SENTENCE}],[429,{error:'Slow down'}]]){reads.length=0;assert.equal(refusal(status,body),null,String(status));assert.equal(await unsavedReply(status,body,id,read(not)),null,String(status));assert.equal(reads.length,0,'Nothing is asked after '+status);}
 // A refusal has to be well formed: a JSON object with the server's sentence in it. A reply that says the request was saved or cancelled is never read as a refusal.
 for(const body of [null,undefined,'',SENTENCE,7,[],[{error:SENTENCE}],{},{error:''},{error:'   '},{error:7},{message:SENTENCE},{error:SENTENCE,committed:true},{error:SENTENCE,cancelled:true},{error:SENTENCE,receipt:{status:'committed'}}]){reads.length=0;assert.equal(refusal(422,body),null,JSON.stringify(body)??String(body));assert.equal(await unsavedReply(422,body,id,read(not)),null);assert.equal(reads.length,0);}
 assert.equal(refusal(400,{error:'x'.repeat(5000)}).length,600,'A sentence is kept to a length a banner can hold');
 // A revision conflict goes the same way and is told apart, by its sentence or by the code the server sends beside it, so that only it may lead to a resend.
 for(const sentence of REVISION_CONFLICTS){assert.equal(refusal(409,{error:sentence}),null);reads.length=0;assert.deepEqual(await unsavedReply(409,{error:sentence},id,read(not)),{conflict:true,sentence});assert.equal(reads.length,1);assert.equal(await unsavedReply(409,{error:sentence},id,read({status:'committed',event_id:id})),null);}
 assert.equal(REVISION_CONFLICT,'revision_conflict');assert.deepEqual(await unsavedReply(409,{error:'The commercial moved while you were saving.',code:'revision_conflict'},id,read(not)),{conflict:true,sentence:'The commercial moved while you were saving.'});
 assert.deepEqual(await unsavedReply(422,{error:SENTENCE,code:'revision_conflict'},id,read(not)),{conflict:false,sentence:SENTENCE},'The code means a conflict on a 409 only');
 assert.deepEqual(await unsavedReply(409,{error:'This version has been replaced. Open the latest version'},id,read(not)),{conflict:false,sentence:'This version has been replaced. Open the latest version'});
 // What the page then says, and where: the server's sentence, tied to the action that was refused and to the one thing it was about.
 assert.deepEqual(refusedFrom({action:'lift_hold',hold_id:'hold-1',project_id:P,event_id:id,expected_revision:3},SENTENCE),{action:'lift_hold',about:'hold-1',text:SENTENCE});
 assert.deepEqual(refusedFrom({action:'review',version_id:'v1',hash:'h',decision:'approved'},SENTENCE),{action:'review',about:'v1',text:SENTENCE});assert.deepEqual(refusedFrom({action:'configure',owner:'x'},SENTENCE),{action:'configure',about:'',text:SENTENCE});
 assert.deepEqual(refusedFrom({action:'place_existing',node_id:'endcard',from:{source_id:'s1'}},SENTENCE),{action:'place_existing',about:'s1',text:SENTENCE});assert.deepEqual(refusedFrom({action:'record_account_reading',account_id:'producer'},SENTENCE).about,'producer');
 const held=refusedFrom({action:'lift_hold',hold_id:'hold-1'},SENTENCE);
 assert.equal(refusedAt(held,'lift_hold'),SENTENCE);assert.equal(refusedAt(held,'lift_hold','hold-1'),SENTENCE);assert.equal(refusedAt(held,'lift_hold','hold-2'),'');assert.equal(refusedAt(held,'set_hold'),'');assert.equal(refusedAt(held,['set_hold','lift_hold']),SENTENCE);assert.equal(refusedAt(null,'lift_hold'),'');assert.equal(refusedAt(undefined,'lift_hold'),'');
 // The page: one function decides, the marker is cleared only on its answer, and the only cancellation anywhere is the button he presses.
 const page=fs.readFileSync('app/production-line/production-line.tsx','utf8');
 assert.equal((page.match(/unsavedReply\(/g)||[]).length,1);assert.match(page,/const unsaved=await unsavedReply\(r\.status,out,request\.event_id,\(\)=>fetch\(endpoint\+'&request_id='\+encodeURIComponent\(request\.event_id\),\{cache:'no-store'\}\)\.then\(x=>x\.ok\?x\.json\(\):null\)\);/);
 assert.match(page,/if\(unsaved\)\{\n\s*clearPending\(request\.event_id\);durable=false;\n\s*if\(!unsaved\.conflict\)\{setRefused\(refusedFrom\(request,unsaved\.sentence\)\);await refresh\(\);return null;\}/);
 assert.equal((page.match(/cancel_request/g)||[]).length,1,'One cancellation in the page');assert.equal((page.match(/reconcile\(true\)/g)||[]).length,1);assert.match(page,/<button type="button" className="lg-btn lg-btn--sm" disabled=\{busy\|\|!line\} onClick=\{\(\)=>reconcile\(true\)\}><span className="lg-btn-t"><span>Cancel unresolved save<\/span>/);
 // A reply that is not a confirmed refusal still ends where it always did, with the marker kept.
 assert.match(page,/\}catch\(e\)\{setError\(\(e as Error\)\.message\+\(durable\?' Check the original result before resubmitting\.':''\)\);return null;\}/);assert.match(page,/if\(!r\.ok\)throw new Error\(out\.error\|\|'Save could not be confirmed'\);/);}
// A TYPED BALANCE. The server answers it with four keys and no snapshot, which is its contract. That reply settles the marker when it names this request, and
// the reply to any other action still has to be this viewer's, this workspace's and this commercial's snapshot.
{const id=P+':reading',reading={account_id:'main',credits:{amount_minor:219975,scale:2},observed_at:'2026-10-08T18:00:00.000Z',reported_by:'owner',source:'typed'},four={reading_id:id,reading,account_readings:[reading],server_time:'2026-10-08T18:00:00.000Z'};
 const typed={action:'record_account_reading',event_id:id,project_id:P},line={action:'review',event_id:id,project_id:P},snapshot={viewer_id:'owner',mode:'pilot',line:{project_id:P}};
 assert.equal(savedReply(typed,four,'owner','pilot'),'saved');assert.equal(savedReply(typed,{duplicate:true,...four},'owner','pilot'),'saved','A replay of the same reading settles it too');
 for(const reply of [{...four,reading_id:P+':other'},{...four,reading_id:undefined},{reading,account_readings:[reading]},{},null,undefined,'saved',[],snapshot])assert.equal(savedReply(typed,reply,'owner','pilot'),'unconfirmed',JSON.stringify(reply)??String(reply));
 assert.equal(savedReply(line,snapshot,'owner','pilot'),'saved');assert.equal(savedReply(line,four,'owner','pilot'),'other_account','A line action whose reply lacks the viewer still does not settle');
 assert.equal(savedReply(line,{...snapshot,viewer_id:'someone'},'owner','pilot'),'other_account');assert.equal(savedReply(line,{...snapshot,mode:'validation'},'owner','pilot'),'other_account');assert.equal(savedReply(line,{...snapshot,line:{project_id:T}},'owner','pilot'),'other_commercial');assert.equal(savedReply(line,{viewer_id:'owner',mode:'pilot'},'owner','pilot'),'other_commercial');assert.equal(savedReply(line,null,'owner','pilot'),'other_account');
 const page=fs.readFileSync('app/production-line/production-line.tsx','utf8');
 assert.match(page,/const said=savedReply\(request,out,viewerId,mode\);if\(said!=='saved'\)throw new Error\(said==='other_commercial'\?OTHER_COMMERCIAL:said==='unconfirmed'\?'Save could not be confirmed':'Your account or workspace changed\. Reload before reviewing\.'\);/);
 assert.match(page,/if\(request\.action==='record_account_reading'\)\{clearPending\(request\.event_id\);setNotice\(success\);await refresh\(\);return out;\}/,'A saved reading clears its marker, says so and reads the meter again');}
// A DATABASE THAT HAS NOT RECEIVED THE READINGS TABLE answers a typed balance with 503 and one sentence that says nothing was saved. That is a refusal the server
// worded, so it settles like any other: one read of that request's receipt, and the marker is cleared when it says "not recorded". He is told beside the form and
// carries on, with no Check and no Cancel, and nothing is written. Every other 503 is still a fault that keeps its marker and asks nothing.
{const NOT_READY='This release has not finished setting up account storage, so no reading can be saved yet. Nothing was saved.',id=P+':reading',reads=[],read=answer=>async()=>{reads.push(answer);return answer;},not={status:'not_recorded',event_id:id};
 assert.equal(D.NOT_SET_UP[0],NOT_READY);assert.match(fs.readFileSync('server/production-line/account-store.ts','utf8'),new RegExp("const NOT_READY='"+NOT_READY.replace(/[.]/g,'\\.')+"';"),'The sentence is the one the Site sends');
 // RELEASE 20 adds three tables that are kept the same way, and each store has its own sentence for a database that has not received its table. The list is
 // those four sentences and no other. Each is held to its store's own source wherever that store is in the tree.
 const LATER={'lesson-store.ts':'This release has not finished setting up storage for lessons, so none can be kept yet. Nothing was saved.','card-store.ts':'This release has not finished setting up storage for shot cards, so none can be taken yet. Nothing was saved, and the card is tried again.','ask-store.ts':'This release has not finished setting up storage for questions, so none can be taken yet. Nothing was saved.'};
 assert.deepEqual(D.NOT_SET_UP,[NOT_READY,...Object.values(LATER)]);
 for(const [file,sentence] of Object.entries(LATER)){
  const at='server/production-line/'+file;if(fs.existsSync(at))assert.ok(fs.readFileSync(at,'utf8').includes("NOT_READY='"+sentence+"'"),file+' sends another sentence than the page settles on');
  assert.equal(D.notSetUp(503,sentence),true);assert.equal(refusal(503,{error:sentence}),sentence);assert.equal(refusal(503,{error:sentence,committed:true}),null);assert.deepEqual(await unsavedReply(503,{error:sentence},id,read(not)),{conflict:false,sentence});assert.equal(await unsavedReply(503,{error:sentence},id,read({status:'committed',event_id:id,result:{}})),null,'The receipt has the last word');assert.equal(D.notSetUp(500,sentence),false);}
 // No code beside a sentence makes a 503 a refusal: only the four sentences do.
 assert.equal(refusal(503,{error:'Something else went wrong.',code:'not_set_up'}),null);reads.length=0;
 assert.equal(D.notSetUp(503,NOT_READY),true);assert.equal(D.notSetUp(503,' '+NOT_READY+' '),true);assert.equal(D.notSetUp(500,NOT_READY),false);assert.equal(D.notSetUp(503,'Private storage is temporarily unavailable. Keep the same request and try again.'),false);assert.equal(D.notSetUp(503,undefined),false);
 assert.equal(refusal(503,{error:NOT_READY}),NOT_READY);assert.deepEqual(await unsavedReply(503,{error:NOT_READY},id,read(not)),{conflict:false,sentence:NOT_READY});assert.equal(reads.length,1,'Exactly one read is asked');
 // The read still has the last word: a request that was saved after all, or a read that fails, keeps its marker.
 for(const answer of [{status:'committed',event_id:id,result:{reading_id:id}},{status:'not_recorded',event_id:P+':other'},null])assert.equal(await unsavedReply(503,{error:NOT_READY},id,read(answer)),null,JSON.stringify(answer));
 reads.length=0;for(const body of [{error:'Private storage is temporarily unavailable. Keep the same request and try again.'},{error:NOT_READY+' And more.'},{error:NOT_READY,committed:true},{},null]){assert.equal(refusal(503,body),null,JSON.stringify(body));assert.equal(await unsavedReply(503,body,id,read(not)),null);}assert.equal(reads.length,0,'Nothing is asked after any other 503');
 assert.deepEqual([...REFUSED_STATUSES].sort((a,b)=>a-b),[400,403,404,409,413,415,422,423],'503 is no refusal in general');
 // Said beside the form that sent it.
 assert.equal(refusedAt(refusedFrom({action:'record_account_reading',account_id:'producer'},NOT_READY),'record_account_reading'),NOT_READY);}
// A LESSON AND AN ANSWER TO A SESSION'S QUESTION are each kept in a table of their own, like a typed balance, and are answered with their own row and no
// snapshot. The reply settles the marker when it is that row: a lesson by its id and number, a revised or retired lesson by the id that was asked for, an
// answer by the id of the question. A shot card decision and a save of the standing rules go through the commercial's record and are answered with its snapshot.
{const id=P+':lesson',snapshot={viewer_id:'owner',mode:'pilot',line:{project_id:P}},kept={lesson_id:'lesson-1',n:4,lessons:[],server_time:'2026-10-08T18:00:00.000Z'};
 assert.deepEqual(D.OWN_RECORD_ACTIONS,['record_account_reading','add_lesson','revise_lesson','retire_lesson','answer_ask','dismiss_ask']);
 for(const action of D.OWN_RECORD_ACTIONS)assert.equal(D.ownRecord(action),true);for(const action of ['review','decide_card','set_rules','relay_ask','relay_card','register','place_existing','',undefined,null,7])assert.equal(D.ownRecord(action),false,String(action));
 const add={action:'add_lesson',event_id:id,project_id:P,from:{note_id:'note-1'}};
 assert.equal(savedReply(add,kept,'owner','pilot'),'saved');assert.equal(savedReply(add,{duplicate:true,...kept},'owner','pilot'),'saved','A replay of the same request settles it too');assert.equal(savedReply(add,snapshot,'owner','pilot'),'saved','A reply that carries the snapshot is read as any other action’s');
 for(const reply of [{...kept,lesson_id:''},{...kept,lesson_id:7},{...kept,n:null},{...kept,n:'4'},{lessons:[]},{},null,undefined,'saved',[],{...snapshot,viewer_id:'someone'},{...snapshot,line:{project_id:T}}])assert.equal(savedReply(add,reply,'owner','pilot'),'unconfirmed',JSON.stringify(reply)??String(reply));
 for(const action of ['revise_lesson','retire_lesson']){const request={action,event_id:id,project_id:P,lesson_id:'lesson-1'};
  assert.equal(savedReply(request,kept,'owner','pilot'),'saved');assert.equal(savedReply(request,{...kept,lesson_id:'lesson-2'},'owner','pilot'),'unconfirmed','Another lesson’s row settles nothing');assert.equal(savedReply({...request,lesson_id:undefined},{lesson_id:undefined},'owner','pilot'),'unconfirmed');assert.equal(savedReply(request,null,'owner','pilot'),'unconfirmed');}
 for(const action of ['answer_ask','dismiss_ask']){const request={action,event_id:id,project_id:P,ask_id:'ask-1',choice:'a'};
  assert.equal(savedReply(request,{ask_id:'ask-1',answer:{key:'a',label:'Yes',at:'2026-10-08T18:00:00.000Z'},asks:[]},'owner','pilot'),'saved');assert.equal(savedReply(request,{ask:{ask_id:'ask-1'}},'owner','pilot'),'saved');assert.equal(savedReply(request,snapshot,'owner','pilot'),'saved');
  for(const reply of [{ask_id:'ask-2'},{ask:{ask_id:'ask-2'}},{asks:[{ask_id:'ask-1'}]},{},null])assert.equal(savedReply(request,reply,'owner','pilot'),'unconfirmed',JSON.stringify(reply));assert.equal(savedReply({...request,ask_id:undefined},{ask_id:undefined},'owner','pilot'),'unconfirmed');}
 // His word on a card and his standing rules are answered with the snapshot, and nothing less settles them.
 for(const action of ['decide_card','set_rules']){const request={action,event_id:id,project_id:P};assert.equal(savedReply(request,{...snapshot,decision_id:'d1'},'owner','pilot'),'saved');assert.equal(savedReply(request,{decision_id:'d1',card_id:'c1',state:'approved'},'owner','pilot'),'other_account');assert.equal(savedReply(request,{...snapshot,line:{project_id:T}},'owner','pilot'),'other_commercial');}
 // A refusal is said beside the control that sent it: the lesson, the question, the card, or the note or decision a lesson was to be kept from.
 const S='Retire one first.';
 assert.deepEqual(refusedFrom({action:'revise_lesson',lesson_id:'lesson-1',rule:'x'},S),{action:'revise_lesson',about:'lesson-1',text:S});assert.equal(refusedFrom({action:'answer_ask',ask_id:'ask-1',choice:'a'},S).about,'ask-1');assert.equal(refusedFrom({action:'decide_card',shot_id:'s1',card_id:'card-1',sha256:'x',decision:'approved'},S).about,'card-1');
 assert.equal(refusedFrom({action:'add_lesson',from:{note_id:'note-1'}},S).about,'note-1');assert.equal(refusedFrom({action:'add_lesson',from:{decision_id:'d-1'}},S).about,'d-1');assert.equal(refusedFrom({action:'add_lesson',from:{card_decision_id:'cd-1',line:2}},S).about,'cd-1');assert.equal(refusedFrom({action:'add_lesson',words:'Typed in the panel'},S).about,'');
 // What release 19 named is named as it was: a review by its version, a note that is resolved by the note.
 assert.equal(refusedFrom({action:'review',version_id:'v1',hash:'h',decision:'approved'},S).about,'v1');assert.equal(refusedFrom({action:'resolve_note',note_id:'n1'},S).about,'n1');assert.equal(refusedFrom({action:'note',version_id:'v1',text:'x'},S).about,'v1');
 assert.equal(refusedAt(refusedFrom({action:'answer_ask',ask_id:'ask-1',choice:'a'},S),['answer_ask','dismiss_ask'],'ask-1'),S);assert.equal(refusedAt(refusedFrom({action:'answer_ask',ask_id:'ask-1',choice:'a'},S),['answer_ask','dismiss_ask'],'ask-2'),'');
 const page=fs.readFileSync('app/production-line/production-line.tsx','utf8');
 assert.match(page,/if\(ownRecord\(request\.action\)&&!\(out as \{line\?:unknown\}\)\.line\)\{clearPending\(request\.event_id\);setNotice\(success\);await refresh\(\);return out;\}/,'A saved lesson or answer clears its marker, says so and reads the snapshot again');}
// WHERE A SAVED DECISION HAS GOT TO. Three things can be shown, in this order: it is saved here; the relay has written a gate at or past the revision it was saved at into
// the session's folder; the session's own tool has printed it. With none of the last two, and the relay window quiet, it is said to be undelivered. Nothing here
// ever claims a delivery the Site has not been told of.
{const T0=Date.parse('2026-10-08T18:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),S=iso(T0);
 // THE BLOCK the snapshot carries, read field by field. A snapshot from before delivery was recorded has none, and that is told apart from one with nothing carried yet.
 assert.equal(D.readDelivery(undefined),null);assert.equal(D.readDelivery(null),null);assert.equal(D.readDelivery('x'),null);assert.equal(D.readDelivery([]),null);
 const empty=D.readDelivery({carried_revision:null,carried_at:null,seen:{}});assert.deepEqual([empty.carried_revision,empty.carried_at,empty.seen.size],[null,null,0]);
 const block=D.readDelivery({carried_revision:31,carried_at:iso(T0-4000),seen:{'p:d1':iso(T0-12000),'p:bad':'soon','p:n':7,__proto__:iso(T0)}});
 assert.deepEqual([block.carried_revision,block.carried_at,[...block.seen]],[31,T0-4000,[['p:d1',T0-12000]]]);
 for(const junk of [{carried_revision:'31'},{carried_revision:-1},{carried_revision:1.5},{carried_at:'soon'},{seen:[iso(T0)]},{seen:'x'}]){const read=D.readDelivery(junk);assert.deepEqual([read.carried_revision,read.carried_at,read.seen.size],[null,null,0],JSON.stringify(junk));}
 // THE REVISION A DECISION WAS SAVED AT. The record's own, when the Site keeps one. Otherwise it is counted back from the line's revision: every save is one row of the
 // history and one step of the revision, so the rows saved after the decision are the steps since. A row the line does not hold yet is not counted.
 const line={revision:40,updated_at:iso(T0-1000)},audit=[{id:'p:a',created_at:iso(T0-90000)},{id:'p:d1',created_at:iso(T0-60000)},{id:'p:b',created_at:iso(T0-30000)},{id:'p:c',created_at:iso(T0-1000)}];
 assert.equal(D.savedRevision({id:'p:d1',revision:33},line,audit),33);assert.equal(D.savedRevision({id:'p:d1'},line,audit),38);assert.equal(D.savedRevision({id:'p:c'},line,audit),40);assert.equal(D.savedRevision({id:'p:a'},line,audit),37);
 assert.equal(D.savedRevision({id:'p:d1'},line,[...audit,{id:'p:late',created_at:iso(T0+500)}]),38,'A row saved after the line was read');
 // Two rows stamped in the same instant: the one beside the decision is not counted as after it, so the revision is never read too low.
 assert.equal(D.savedRevision({id:'p:d1'},line,[...audit,{id:'p:twin',created_at:iso(T0-60000)}]),38);
 for(const [what,args] of [['not in the history',[{id:'p:zz'},line,audit]],['no history',[{id:'p:d1'},line,null]],['a history that is no list',[{id:'p:d1'},line,{}]],['no revision',[{id:'p:d1'},{updated_at:S},audit]],['a kept revision that is no number',[{id:'p:zz',revision:'33'},line,audit]],['more rows than revisions',[{id:'p:a'},{revision:2,updated_at:iso(T0)},audit]]])assert.equal(D.savedRevision(...args),null,what);
 // HOW FAR IT HAS GOT.
 const of=(decision,delivery,session=true)=>D.progressOf(decision,line,session,D.readDelivery(delivery),audit);
 assert.deepEqual(of({id:'p:d1'},{carried_revision:37,carried_at:iso(T0-9000),seen:{}}),{session:true,carried:false,carried_at:null,seen_at:null,unsure:false},'The folder holds an older gate');
 assert.deepEqual(of({id:'p:d1'},{carried_revision:38,carried_at:iso(T0-4000),seen:{}}),{session:true,carried:true,carried_at:T0-4000,seen_at:null,unsure:false});
 // A later gate carried it too. When that later gate was written says nothing of when this decision arrived, so no time is given.
 assert.deepEqual(of({id:'p:d1'},{carried_revision:40,carried_at:iso(T0-4000),seen:{}}),{session:true,carried:true,carried_at:null,seen_at:null,unsure:false});
 assert.deepEqual(of({id:'p:d1'},{carried_revision:40,carried_at:iso(T0-4000),seen:{'p:d1':iso(T0-2000)}}),{session:true,carried:true,carried_at:null,seen_at:T0-2000,unsure:false});
 // No gate has ever been reported for the commercial. A relay window from before this release carries gates and reports none, and so does one whose reports
 // have no table to be kept in, so that alone does not show the decision was left behind. It is shown only where the relay that reports stopped short of it.
 assert.deepEqual(of({id:'p:d1'},{carried_revision:null,carried_at:null,seen:{}}),{session:true,carried:false,carried_at:null,seen_at:null,unsure:true});
 assert.deepEqual(of({id:'p:d1'},undefined),{session:true,carried:false,carried_at:null,seen_at:null,unsure:true},'A snapshot with no delivery block shows no delivery, and nothing is said to be undelivered from it alone');
 // A decision whose revision cannot be told: carried for certain once the whole line is in the folder, and otherwise not known either way.
 assert.deepEqual(of({id:'p:zz'},{carried_revision:40,carried_at:iso(T0-4000),seen:{}}),{session:true,carried:true,carried_at:null,seen_at:null,unsure:false});
 assert.deepEqual(of({id:'p:zz'},{carried_revision:39,carried_at:iso(T0-4000),seen:{}}),{session:true,carried:false,carried_at:null,seen_at:null,unsure:true});
 assert.deepEqual(of({id:'p:zz'},{carried_revision:null,carried_at:null,seen:{}}),{session:true,carried:false,carried_at:null,seen_at:null,unsure:true});
 // THE CARRIED TIME IS NEVER BEFORE THE DECISION. The relay stamps the gate on the Mac's clock, and a Mac whose clock runs behind dates the gate before the
 // decision it carries. That gate cannot have been read before the decision was saved, so the time shown is the decision's own at the earliest. The decision's
 // time is read under either name it is held by: created_at on the record, at on the page's own list.
 for(const key of ['created_at','at']){
  const behind=of({id:'p:d1',[key]:iso(T0-60000)},{carried_revision:38,carried_at:iso(T0-360000),seen:{}});assert.deepEqual(behind,{session:true,carried:true,carried_at:T0-60000,seen_at:null,unsure:false},'A gate dated five minutes before the decision ('+key+')');
  assert.equal(D.deliveryLine(behind,false,T0-20000).text,'In the session’s folder · 40 s ago','Dated at the decision, never before it');
  assert.equal(of({id:'p:d1',[key]:iso(T0-60000)},{carried_revision:38,carried_at:iso(T0-4000),seen:{}}).carried_at,T0-4000,'A time after the decision stands as the relay gave it');
  assert.equal(of({id:'p:d1',[key]:'soon'},{carried_revision:38,carried_at:iso(T0-360000),seen:{}}).carried_at,T0-360000,'With no time on the decision there is nothing to hold it to');}
 // IS THE RELAY WINDOW QUIET. A note its window wrote in this browser in the last half minute is exact. Otherwise the Site's word. A Site that records delivery
 // notes a relay that is asking every 20 seconds, so a relay it has not seen for 60 seconds is closed. An older Site noted one once a minute, and its word is
 // given twice that before the relay is called closed. The pace is handed in, and with none the older and slower one is taken.
 const relay=ago=>({last_seen:iso(T0-ago),last_carried:null}),note=(ago,moving=true)=>({at:T0-ago,moving}),NOW=D.RELAY_NOTE_MS,OLD=D.RELAY_NOTE_OLD_MS;
 assert.deepEqual([D.RELAY_QUIET_MS,NOW,OLD,D.RELAY_TURN_MS],[60000,20000,60000,5000]);
 assert.match(fs.readFileSync('server/production-line/relay-beat.ts','utf8'),/BEAT_MS=(?:20000|60000)[;,]/,'The Site notes a relay at one of the two paces this file knows');
 assert.equal(D.relayQuiet(relay(20000),S,null,T0,NOW),false);assert.equal(D.relayQuiet(relay(60000),S,null,T0,NOW),false);assert.equal(D.relayQuiet(relay(61000),S,null,T0,NOW),true,'Not seen for 60 seconds');
 assert.equal(D.relayQuiet(relay(20000),S,null,T0),false);assert.equal(D.relayQuiet(relay(64000),S,null,T0),false,'A live relay an older Site noted 64 s ago is not called closed');assert.equal(D.relayQuiet(relay(130000),S,null,T0),false);assert.equal(D.relayQuiet(relay(131000),S,null,T0),true);assert.equal(D.relayQuiet(relay(131000),S,null,T0,OLD),true);
 for(const pace of [NOW,OLD,undefined]){
  assert.equal(D.relayQuiet({last_seen:iso(T0-900000),last_carried:iso(T0-3000)},S,null,T0,pace),false,'A file it placed is a sign of life too');
  for(const nothing of [null,{},{last_seen:'soon'},{last_seen:7},'x'])assert.equal(D.relayQuiet(nothing,S,null,T0,pace),true,'Never heard: '+JSON.stringify(nothing));assert.equal(D.relayQuiet(relay(1000),null,null,T0,pace),true,'No clock to measure against');
  // A snapshot that says nothing at all of a relay, as the first paint may, is no ground for calling it closed. This browser's own note still counts.
  assert.equal(D.relayQuiet(undefined,S,null,T0,pace),false);assert.equal(D.relayQuiet(undefined,S,note(600000),T0,pace),true);assert.equal(D.relayQuiet(undefined,S,note(45000),T0,pace),false);
  assert.equal(D.relayQuiet(null,S,note(3000),T0,pace),false,'This browser runs the relay');assert.equal(D.relayQuiet(relay(900000),S,note(3000),T0,pace),false);assert.equal(D.relayQuiet(relay(2000),S,note(3000,false),T0,pace),true,'Paused here a moment ago');
  // The relay window in this browser was the last thing heard anywhere and has written nothing for a minute: closed. Up to that minute it is not.
  assert.equal(D.relayQuiet(relay(70000),S,note(45000),T0,pace),false);assert.equal(D.relayQuiet(relay(100000),S,note(61000),T0,pace),true);assert.equal(D.relayQuiet(relay(100000),S,note(40000,false),T0,pace),true,'It stopped here after the Site last heard from any relay');
  // Two clocks are in play there: this browser's for its note, the Site's for its word. A note that only looks newer than the Site's word because this browser's clock
  // runs ahead never calls a relay closed that the Site heard inside the last minute. A note that says its relay stopped is still taken at its word.
  assert.equal(D.relayQuiet(relay(40000),S,{at:T0-35000,moving:true},T0+30000,pace),false);assert.equal(D.relayQuiet(relay(40000),S,{at:T0-35000,moving:false},T0+30000,pace),true);
  // An old note says nothing of a relay that has been heard since, in another browser or on the other Mac.
  assert.equal(D.relayQuiet(relay(10000),S,note(600000),T0,pace),false);assert.equal(D.relayQuiet(relay(10000),S,note(600000,false),T0,pace),false);assert.equal(D.relayQuiet(null,S,note(600000),T0,pace),true);}
 // HAS ANY RELAY ASKED SINCE THE DECISION. The Site notes a relay that is asking at least once in every pace, so a relay last heard more than one pace and one turn
 // before a decision was saved has not asked since, and no gate with that decision can be in any folder. That is shown, where nothing else is.
 const decided=T0-60000,heardBefore=ago=>({last_seen:iso(decided-ago),last_carried:null});
 assert.equal(D.relaySilentSince(null,iso(decided),NOW),true,'The Site has never heard a relay for this commercial');assert.equal(D.relaySilentSince(null,decided,OLD),true,'The time as a number, as the home page holds it');
 assert.equal(D.relaySilentSince(heardBefore(25000),iso(decided),NOW),false,'Its last note may be this old while it is still asking');assert.equal(D.relaySilentSince(heardBefore(26000),iso(decided),NOW),true);
 assert.equal(D.relaySilentSince(heardBefore(26000),iso(decided)),false,'With no pace given the older one is taken');assert.equal(D.relaySilentSince(heardBefore(65000),iso(decided),OLD),false);assert.equal(D.relaySilentSince(heardBefore(66000),iso(decided),OLD),true);
 assert.equal(D.relaySilentSince(heardBefore(-1000),iso(decided),NOW),false,'Heard after the decision');assert.equal(D.relaySilentSince({last_seen:iso(decided-900000),last_carried:iso(decided+2000)},iso(decided),NOW),false,'It placed a file after the decision');
 // Nothing is shown by a snapshot that says nothing of a relay, by a word that cannot be read, or by a decision with no time.
 for(const nothing of [undefined,{},{last_seen:'soon'},{last_seen:7},'x',[]])assert.equal(D.relaySilentSince(nothing,iso(decided),NOW),false,JSON.stringify(nothing));for(const when of [undefined,null,'soon',NaN,{}])assert.equal(D.relaySilentSince(null,when,NOW),false,String(when));
 // THE WORDS, one line.
 const p=(more={})=>({session:true,carried:false,carried_at:null,seen_at:null,unsure:false,...more});
 assert.deepEqual(D.deliveryLine(p(),false,T0),{state:'saved',text:'Saved here'});
 assert.deepEqual(D.deliveryLine(p({carried:true,carried_at:T0-4000}),false,T0),{state:'carried',text:'In the session’s folder · 4 s ago'});
 // In the folder, not read, and the relay window closed since: the folder's gate goes stale and the session's tool prints nothing from it, so the line says
 // all three. It is a quiet state of its own and never the caution: a finished commercial whose last approval no tool printed is no call on him.
 assert.deepEqual(D.deliveryLine(p({carried:true}),true,T0),{state:'unread',text:'In the session’s folder · not read yet · the relay window is closed'});
 assert.deepEqual(D.deliveryLine(p({carried:true,carried_at:T0-3660000}),true,T0),{state:'unread',text:'In the session’s folder · not read yet · the relay window is closed'},'No time is given beside it: an hour in a folder nothing reads is no delivery to date');
 assert.deepEqual(D.deliveryLine(p({carried:true}),false,T0),{state:'carried',text:'In the session’s folder'},'With the relay running it is carried as before');
 assert.deepEqual(D.deliveryLine(p({carried:true,carried_at:T0-9000,seen_at:T0-12000}),true,T0),{state:'seen',text:'Read by the session · 12 s ago'});
 assert.deepEqual(D.deliveryLine(p({carried:true,unsure:true}),true,T0,true).state,'unread');
 assert.deepEqual(D.deliveryLine(p(),true,T0),{state:'closed',text:'Not delivered yet: the relay window is closed'});
 // A file he placed himself has no session waiting on it, so it is never called undelivered, with the relay closed or not. Once the Site has been told that a
 // session's folder holds the decision, or that a session read it, there is a session behind it after all, and the line says so. That is one switch.
 for(const [quiet,silent] of [[false,false],[true,false],[true,true]])assert.deepEqual(D.deliveryLine(p({session:false}),quiet,T0,silent),{state:'saved',text:'Saved here'});
 assert.equal(D.OWN_FILES_FOLLOWED,true);assert.deepEqual(D.deliveryLine(p({session:false,carried:true,carried_at:T0-4000}),true,T0),{state:'carried',text:'In the session’s folder · 4 s ago'},'No session waits on a file of his own, so a closed relay window is nothing to say beside it');assert.deepEqual(D.deliveryLine(p({session:false,seen_at:T0-12000}),true,T0),{state:'seen',text:'Read by the session · 12 s ago'});
 assert.match(fs.readFileSync('lib/production-line/pending-save.ts','utf8'),/if\(!progress\.session&&!\(OWN_FILES_FOLLOWED&&\(progress\.carried\|\|progress\.seen_at!==null\)\)\) return \{state:'saved',text:'Saved here'\};/,'With the switch off a file of his own says only that it is saved');
 // Where it has not been shown that the decision was left behind, it is not said to be undelivered. It is shown when no relay has asked since it was saved.
 assert.deepEqual(D.deliveryLine(p({unsure:true}),true,T0),{state:'saved',text:'Saved here'});assert.deepEqual(D.deliveryLine(p({unsure:true}),true,T0,false),{state:'saved',text:'Saved here'});
 assert.deepEqual(D.deliveryLine(p({unsure:true}),true,T0,true),{state:'closed',text:'Not delivered yet: the relay window is closed'});assert.deepEqual(D.deliveryLine(p({unsure:true}),false,T0,true),{state:'saved',text:'Saved here'},'A relay that is running now will carry it');
 assert.deepEqual(D.deliveryLine(p({unsure:true,carried:true}),false,T0,true),{state:'carried',text:'In the session’s folder'},'What was shown as carried stays carried');
 // How long ago, in the units the relay line uses, and never a negative or an unreadable time.
 const when=ago=>D.deliveryLine(p({seen_at:T0-ago}),false,T0).text.replace('Read by the session','').replace(' · ','');
 assert.deepEqual([0,1400,2000,89000,90000,45*60000,5*3600000,3*86400000,-30000].map(when),['just now','just now','2 s ago','89 s ago','2 min ago','45 min ago','5 h ago','3 d ago','just now']);
 assert.equal(D.deliveryLine(p({seen_at:T0-4000}),false,NaN).text,'Read by the session');assert.equal(D.deliveryLine(p({carried:true,carried_at:T0-4000}),false,NaN).text,'In the session’s folder');
 // THE NEWEST DECISION of a commercial, for the home page: the last decision saved, when it stands on the current version of its step. A take-back, a decision on a
 // version that has since been replaced, and one on a version its session withdrew are nothing to report.
 const made=(more={})=>({revision:40,updated_at:iso(T0-1000),versions:[{id:'v1',node_id:'s1:reference'},{id:'v2',node_id:'s2:reference'}],current:{'s1:reference':'v1','s2:reference':'v2'},candidates:{v1:{via:'relay',withdrawn_at:null},v2:{via:'owner'}},decisions:[{id:'p:a',version_id:'v2',decision:'approved',created_at:iso(T0-90000)},{id:'p:d1',version_id:'v1',decision:'changes_requested',created_at:iso(T0-60000)}],...more});
 assert.deepEqual(D.newestDecision(made()),{id:'p:d1',revision:undefined,step_id:'s1:reference',decision:'changes_requested',at:iso(T0-60000),session:true});
 assert.deepEqual(D.lastDecisionOf(made(),{carried_revision:38,carried_at:iso(T0-4000),seen:{}},audit),{step_id:'s1:reference',decision:'changes_requested',at:iso(T0-60000),session:true,carried:true,carried_at:iso(T0-4000),seen_at:null,unsure:false});
 assert.equal(D.lastDecisionOf(made(),{carried_revision:38,carried_at:iso(T0-360000),seen:{}},audit).carried_at,iso(T0-60000),'The home page is never handed a carried time before the decision it is about');
 assert.deepEqual(D.lastDecisionOf(made(),{carried_revision:40,carried_at:iso(T0-4000),seen:{'p:d1':iso(T0-2000)}}),{step_id:'s1:reference',decision:'changes_requested',at:iso(T0-60000),session:true,carried:true,carried_at:null,seen_at:iso(T0-2000),unsure:false},'With no history to count from, the whole line in the folder is what shows it');
 assert.deepEqual(D.lastDecisionOf(made({decisions:[{id:'p:a',version_id:'v2',decision:'approved',created_at:iso(T0-90000),revision:37}]}),{carried_revision:36,carried_at:iso(T0-4000),seen:{}}),{step_id:'s2:reference',decision:'approved',at:iso(T0-90000),session:false,carried:false,carried_at:null,seen_at:null,unsure:false});
 for(const [what,more] of [['a take-back',{decisions:[...made().decisions,{id:'p:w',version_id:'v1',decision:'withdrawn',created_at:iso(T0-5000)}]}],['a replaced version',{current:{'s1:reference':'v9','s2:reference':'v2'}}],['a withdrawn version',{candidates:{v1:{via:'relay',withdrawn_at:iso(T0-100)}}}],['no decision',{decisions:[]}],['a decision that names no version here',{decisions:[{id:'p:x',version_id:'v7',decision:'approved',created_at:S}]}]])assert.equal(D.lastDecisionOf(made(more),null,audit),null,what);
 for(const junk of [null,undefined,7,'x',[],{decisions:'x'},{decisions:[null]},{decisions:[{id:7}]}])assert.equal(D.lastDecisionOf(junk,null),null,JSON.stringify(junk));
 // EVERY DECISION THAT STANDS, newest first: the last decision on each version that is current at its step and not withdrawn, when it is an approval or a
 // request for changes. The review page looks through them for one on a session's file that is not delivered, however many decisions were made after it.
 {const three=(more={})=>made({versions:[{id:'v1',node_id:'s1:reference'},{id:'v2',node_id:'s2:reference'},{id:'v3',node_id:'s3:reference'},{id:'v0',node_id:'s1:reference'}],current:{'s1:reference':'v1','s2:reference':'v2','s3:reference':'v3'},candidates:{v0:{via:'relay'},v1:{via:'relay',withdrawn_at:null},v2:{via:'owner'},v3:{via:'relay'}},
   decisions:[{id:'p:z',version_id:'v0',decision:'changes_requested',created_at:iso(T0-120000)},{id:'p:a',version_id:'v3',decision:'approved',created_at:iso(T0-90000)},{id:'p:d1',version_id:'v1',decision:'changes_requested',created_at:iso(T0-60000)},{id:'p:b',version_id:'v2',decision:'approved',created_at:iso(T0-30000)}],...more});
  assert.deepEqual(D.standingDecisions(three()).map(d=>[d.id,d.step_id,d.session]),[['p:b','s2:reference',false],['p:d1','s1:reference',true],['p:a','s3:reference',true]],'A decision on a version that was replaced is answered');
  assert.deepEqual(D.standingDecisions(three())[1],{id:'p:d1',revision:undefined,step_id:'s1:reference',decision:'changes_requested',at:iso(T0-60000),session:true});assert.deepEqual(D.standingDecisions(three())[0],D.newestDecision(three()));
  // A take-back leaves nothing standing on that version, and neither does a withdrawal by its session. An earlier decision on it does not come back.
  assert.deepEqual(D.standingDecisions(three({decisions:[...three().decisions,{id:'p:w',version_id:'v1',decision:'withdrawn',created_at:iso(T0-5000)}]})).map(d=>d.id),['p:b','p:a']);
  assert.deepEqual(D.standingDecisions(three({candidates:{v1:{via:'relay'},v2:{via:'owner'},v3:{via:'relay',withdrawn_at:iso(T0-100)}}})).map(d=>d.id),['p:b','p:d1']);
  assert.deepEqual(D.standingDecisions(three(),2).map(d=>d.id),['p:b','p:d1'],'No more than it is asked for');for(const junk of [null,undefined,7,'x',[],{decisions:'x'},{decisions:[null,{id:7},{id:'a',version_id:'v1',decision:'approved',created_at:S}]}])assert.deepEqual(D.standingDecisions(junk),[],JSON.stringify(junk));}
 // AN APPROVAL HE TOOK BACK is followed on the review page alone. It is his act to stop a purchase, so the page says where it has got to: the last word on a
 // session's current version, when that word is a take-back. The home page's read is left as it was and says nothing of one.
 {const taken=(more={})=>made({decisions:[{id:'p:a',version_id:'v2',decision:'approved',created_at:iso(T0-90000)},{id:'p:d1',version_id:'v1',decision:'approved',created_at:iso(T0-60000)},{id:'p:w',version_id:'v1',decision:'withdrawn',created_at:iso(T0-30000)}],...more}),auditW=[{id:'p:a',created_at:iso(T0-90000)},{id:'p:d1',created_at:iso(T0-60000)},{id:'p:w',created_at:iso(T0-30000)}];
  assert.equal(D.newestDecision(taken()),null);assert.deepEqual(D.standingDecisions(taken()).map(d=>d.id),['p:a']);assert.equal(D.lastDecisionOf(taken(),null,auditW),null,'The home page says nothing of a take-back');
  assert.deepEqual(D.newestFollowed(taken()),{id:'p:w',revision:undefined,step_id:'s1:reference',decision:'withdrawn',at:iso(T0-30000),session:true});
  assert.deepEqual(D.followedDecisions(taken()).map(d=>[d.id,d.decision,d.session]),[['p:w','withdrawn',true],['p:a','approved',false]]);assert.deepEqual(D.followedDecisions(made()),D.standingDecisions(made()),'With no take-back the two lists are one');assert.deepEqual(D.newestFollowed(made()),D.newestDecision(made()));
  // With its progress, as for any decision: the gate the relay reported is the approval's, one revision short of the take-back.
  const held={revision:40,updated_at:iso(T0-1000)},w=D.newestFollowed(taken()),short=D.progressOf(w,held,w.session,D.readDelivery({carried_revision:39,carried_at:iso(T0-50000),seen:{}}),auditW),there=D.progressOf(w,held,w.session,D.readDelivery({carried_revision:40,carried_at:iso(T0-20000),seen:{'p:w':iso(T0-9000)}}),auditW);
  assert.deepEqual(short,{session:true,carried:false,carried_at:null,seen_at:null,unsure:false});assert.deepEqual(there,{session:true,carried:true,carried_at:T0-20000,seen_at:T0-9000,unsure:false});
  // The words lead with what he did. A take-back that has not left the Site is the same caution as any decision that has not.
  assert.deepEqual(D.followedLine(w,D.deliveryLine(short,true,T0)),{state:'closed',text:'Taken back · Not delivered yet: the relay window is closed'});assert.deepEqual(D.followedLine(w,D.deliveryLine(there,false,T0)),{state:'seen',text:'Taken back · Read by the session · 9 s ago'});
  assert.deepEqual(D.followedLine(D.newestFollowed(made()),D.deliveryLine(short,false,T0)),{state:'saved',text:'Saved here'},'An approval or a request for changes is said as before');
  // A take-back on a file of his own has no session to reach, one on a replaced version has been answered, and one on a version its session withdrew is no longer decided on.
  for(const [what,more] of [['his own file',{candidates:{v1:{via:'owner'},v2:{via:'owner'}}}],['a replaced version',{current:{'s1:reference':'v9','s2:reference':'v2'}}],['a withdrawn version',{candidates:{v1:{via:'relay',withdrawn_at:iso(T0-100)},v2:{via:'owner'}}}]]){assert.equal(D.newestFollowed(taken(more)),null,what);assert.ok(!D.followedDecisions(taken(more)).some(d=>d.decision==='withdrawn'),what);}
  for(const junk of [null,undefined,7,'x',[],{decisions:'x'},{decisions:[null,{id:7}]}]){assert.equal(D.newestFollowed(junk),null);assert.deepEqual(D.followedDecisions(junk),[]);}}
 // The home page reads that block back field by field, and a block it cannot read says nothing.
 const sent=D.lastDecisionOf(made(),{carried_revision:38,carried_at:iso(T0-4000),seen:{}},audit),back=D.readLastDecision(sent);
 assert.deepEqual(back,{step_id:'s1:reference',decision:'changes_requested',at:T0-60000,progress:{session:true,carried:true,carried_at:T0-4000,seen_at:null,unsure:false}});assert.equal(D.deliveryLine(back.progress,false,T0).text,'In the session’s folder · 4 s ago');
 for(const junk of [null,undefined,'x',[],{},{...sent,step_id:'<b>'},{...sent,step_id:7},{...sent,decision:'withdrawn'},{...sent,at:'soon'},{...sent,session:'yes'},{...sent,carried:1}])assert.equal(D.readLastDecision(junk),null,JSON.stringify(junk));
 // Only a plain false says the decision was shown to be left behind. Anything else is read as not shown.
 assert.deepEqual(D.readLastDecision({...sent,carried_at:'soon',seen_at:7,unsure:undefined}).progress,{session:true,carried:true,carried_at:null,seen_at:null,unsure:true});assert.equal(D.readLastDecision({...sent,unsure:'no'}).progress.unsure,true);assert.equal(D.readLastDecision({...sent,unsure:false}).progress.unsure,false);
 // With no gate ever reported the read says unsure, and the home page then calls the decision undelivered only when no relay has asked since it was saved.
 {const never=D.readLastDecision(D.lastDecisionOf(made(),{carried_revision:null,carried_at:null,seen:{}},audit));assert.equal(never.progress.unsure,true);
  assert.equal(D.deliveryLine(never.progress,true,T0,D.relaySilentSince(null,never.at,D.RELAY_NOTE_MS)).state,'closed');assert.equal(D.deliveryLine(never.progress,true,T0,D.relaySilentSince({last_seen:iso(T0-50000),last_carried:null},never.at,D.RELAY_NOTE_MS)).state,'saved','A relay asked after the decision and may have carried it');
  assert.equal(D.relayPace(null),D.RELAY_NOTE_OLD_MS);assert.equal(D.relayPace(D.readDelivery({})),D.RELAY_NOTE_MS);}}
// HIS UNDO OF A REOPEN, AND WHERE IT HAS GOT TO. After he undoes a reopen the last word that stands on the version is his older decision again, which a
// session read long ago. Shot S2a beside the file is then drawn from the undo itself: it is saved, it is in the session's folder once a gate at or past the
// undo's own revision was carried, or it is not delivered while the relay window is closed. It never says "Read by the session", since no file says so.
{const T0=Date.parse('2026-10-08T23:30:00.000Z'),iso=ms=>new Date(ms).toISOString(),V='3f2b8c1e-5d4a-4b6f-9a7e-0c1d2e3f4a5b';
 const approval={id:'p:d1',version_id:V,decision:'approved',scopes:['realism'],note:'',actor:'owner',created_at:iso(T0-3600000)},relayed={id:'p:r:o1.1',version_id:V,decision:'changes_requested',scopes:['realism'],note:'Jordan is too big',actor:'session:p',created_at:iso(T0-600000),relayed:{by:'session:p',said_at:iso(T0-620000),request_id:'1'},undone_at:iso(T0-30000),undone_by:'owner'};
 const line={revision:44,updated_at:iso(T0-30000),versions:[{id:V,node_id:'one:reference'}],current:{'one:reference':V},candidates:{[V]:{via:'relay',withdrawn_at:null}},decisions:[approval,relayed]};
 const audit=[{id:'p:d1',kind:'review',created_at:iso(T0-3600000)},{id:'p:r:o1',kind:'relay_reopen',created_at:iso(T0-600000)},{id:'p:undo-1',kind:'undo_reopen',created_at:iso(T0-30000),data:{details:{decision_id:'p:r:o1.1'}}}];
 // The newest record on the version is the relayed decision he undid. A decision of his own after it, or one that still stands, is no undo to speak of.
 assert.deepEqual(D.undoneLast(line,V),{id:'p:r:o1.1',at:iso(T0-30000)});assert.equal(D.undoneLast(line,'another'),null);for(const junk of [undefined,null,7,{},{decisions:'x'},{decisions:[null,7]}])assert.equal(D.undoneLast(junk,V),null);
 assert.equal(D.undoneLast({...line,decisions:[approval,{...relayed,undone_at:undefined}]},V),null);assert.equal(D.undoneLast({...line,decisions:[approval,relayed,{...approval,id:'p:d2',created_at:iso(T0-1000)}]},V),null);assert.equal(D.undoneLast({...line,decisions:[approval,{...relayed,relayed:undefined}]},V),null);
 const said=(delivery,quiet,relay)=>D.undoneLine(D.undoneLast(line,V),line,D.readDelivery(delivery),audit,quiet,T0,relay===undefined?false:D.relaySilentSince(relay,iso(T0-30000),D.RELAY_NOTE_MS));
 // The old approval was read by the session an hour ago, and the gate of that time was carried. None of that is said of the undo.
 const old={carried_revision:43,carried_at:iso(T0-590000),seen:{'p:d1':iso(T0-3500000),'p:r:o1.1':iso(T0-580000)}};
 assert.deepEqual(said(old,false),{state:'saved',text:'Undone · Saved here'});assert.deepEqual(said(old,true),{state:'closed',text:'Undone · Not delivered yet: the relay window is closed'});
 for(const quiet of [false,true])assert.doesNotMatch(said(old,quiet).text,/Read by the session/);
 // A gate at the undo's own revision is in the folder.
 assert.deepEqual(said({carried_revision:44,carried_at:iso(T0-4000),seen:old.seen},false),{state:'carried',text:'Undone · In the session’s folder · 4 s ago'});
 assert.deepEqual(said({carried_revision:44,carried_at:iso(T0-4000),seen:old.seen},true),{state:'carried',text:'Undone · In the session’s folder'},'With the relay closed since, it is in the folder and nothing more is claimed');
 // With no gate ever reported nothing shows it was left behind, so it reads saved, unless no relay has asked since he tapped Undo.
 assert.equal(said({carried_revision:null,carried_at:null,seen:{}},true).text,'Undone · Saved here');assert.equal(said({carried_revision:null,carried_at:null,seen:{}},true,null).text,'Undone · Not delivered yet: the relay window is closed');assert.equal(said(undefined,false).text,'Undone · Saved here');
 // When the history no longer holds the row of the undo, only a gate at the line's own revision shows it carried.
 assert.equal(D.undoneLine(D.undoneLast(line,V),line,D.readDelivery({carried_revision:44,carried_at:iso(T0-4000),seen:{}}),[],false,T0,false).text,'Undone · In the session’s folder');assert.equal(D.undoneLine(D.undoneLast(line,V),line,D.readDelivery(old),[],true,T0,false).text,'Undone · Saved here');
 console.log('PASS: after his undo of a reopen the line beside the file is drawn from the undo: saved, in the session\'s folder once a gate at its revision was carried, or not delivered while the relay window is closed, and never read by the session');
}
// The address helpers live in this module because the page's server half and its client half both read them. They stay import-free with the rest.
assert.deepEqual(readAddress({step:'final',v:'3f2b8c1e-5d4a-4b6f-9a7e-0c1d2e3f4a5b'}),{step:'final',version:'3f2b8c1e-5d4a-4b6f-9a7e-0c1d2e3f4a5b'});assert.equal(addressFor({}),'/production-line');
console.log('PASS: delayed cross-tab cleanup, concurrent recovery markers, account separation, commercial separation, foreign markers skipped and refused, delimiter safety, validation separation, sensitive payload exclusion, storage failures and corrupt markers, legacy marker reconciliation, closed-commercial replies (saved, cancelled, not saved, contradictory, misnamed), revision conflicts told apart from every other refusal, one resend only when nothing moved and no decision was added to that version, a refusal the server worded cleared only after one read says it was not recorded and never by a cancellation, a typed balance settled by its own short reply, a typed balance refused for want of its table settled the same way, and so a lesson, a shot card and a question refused for want of theirs, a lesson and an answer to a session’s question settled by their own short replies, and where a saved decision has got to said only from what the snapshot shows: a relay not seen for 60 seconds is closed on a Site that records delivery, and a decision is called undelivered only where a reporting relay stopped short of it or no relay has asked since');
