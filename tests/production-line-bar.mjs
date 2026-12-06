// The progress bar of release 19, rendered to strings from fixtures: the stages as segments with a count in words, the line of figures, and the
// shots of the stage on screen as tiles. Pure and local: no server, no browser. Set TSDPL_BAR_OUT to a folder and the suite also writes what it
// rendered as plain HTML pages with the real stylesheets linked, so each state can be looked at. A folder named pictures inside it, holding
// shot-1.png and so on, gives those pages their thumbnails.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {jsx} from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import {importTs,tsModuleUrl} from '../scripts/production-line/load-ts.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),app=name=>path.join(root,'app/production-line',name),lib=name=>importTs(path.join(root,'lib/production-line',name));
// A .tsx file is compiled here; its .ts imports go through the repository's own loader, and packages resolve from node_modules.
const compiled=new Map();
function tsxUrl(file){
 file=path.resolve(file);if(compiled.has(file))return compiled.get(file);
 const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const linked=out.replace(/^import\s+['"][^'"]+\.css['"];?\s*$/mg,'').replace(/^((?:import|export)\s+(?:[^;'"]*?\sfrom\s+)?)(['"])([^'"]+)\2/mg,(_,keyword,quote,spec)=>{
  if(!spec.startsWith('.'))return keyword+JSON.stringify(import.meta.resolve(spec));
  const from=path.resolve(path.dirname(file),spec),target=[from+'.tsx',from+'.ts',from].find(f=>fs.existsSync(f)&&fs.statSync(f).isFile());assert.ok(target,'Cannot resolve '+spec+' from '+file);
  return keyword+JSON.stringify(target.endsWith('.tsx')?tsxUrl(target):tsModuleUrl(target));});
 const url='data:text/javascript;base64,'+Buffer.from(linked).toString('base64');compiled.set(file,url);return url;
}
const model=await lib('model.ts'),R=await import(tsxUrl(app('stage-rail.tsx')));
const render=props=>renderToStaticMarkup(jsx(R.default,props));
const words=html=>html.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
const plain=text=>text.replace(/&amp;/g,'&').replace(/&#x27;/g,"'").replace(/&quot;/g,'"');
const sha=text=>createHash('sha256').update(String(text)).digest('hex'),T0=Date.parse('2026-10-08T18:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),done=[];
const media=role=>role==='script'?'text/plain':['voice','music'].includes(role)?'audio/mpeg':['reference','endcard'].includes(role)?'image/png':'video/mp4';

// A commercial built through the application's own rules, so every state the bar draws is one the application can really be in.
const EIGHT=[['s1','Storefront · dawn'],['s2','Office · wide'],['s3','Counter · two-shot'],['s4','Coffee · pour'],['s5','Booth · close'],['s6','Door · sign'],['s7','Street · night'],['s8','Logo · end']].map(([id,title])=>({id,title}));
function world(shots=EIGHT){
 const line=model.seedLine('sample-a','Sam Rivera');line.revision=12;line.plan_version=2;line.shots=shots;line.candidates={};const have={},lost=new Set();let n=0,clock=T0-3600000;
 const node=id=>model.nodes(line).find(x=>x.id===id),uuid=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0');
 const put=(id,stored)=>{const role=node(id).role,number=line.versions.filter(x=>x.node_id===id).length+1,v={id:uuid(),node_id:id,number,asset_id:'asset-'+(++n),name:id.replace(':','_')+'_v'+number+'.bin',hash:sha('bytes '+(++n)),size:100,mime:media(role),duration_ms:media(role).startsWith('image')||role==='script'?null:4000,input_versions:model.dependencies(line,node(id)),created_at:iso(clock+=60000),created_by:'owner'};
  line.versions.push(v);line.current[id]=v.id;have[v.asset_id]=true;line.candidates[v.id]=stored?{via:'relay',produced_by:'the Sample A session',tier:null,inputs:[],job:null,unlocks:[],checks:[],addresses_note_ids:[],open_questions:[],gate_seen:null,bought_before_approval:false,withdrawn_at:null,...stored}:{via:'owner',tier:null,withdrawn_at:null};return v;};
 const decide=(v,decision='approved',note='')=>{const scopes=node(v.node_id).scopes;if(decision==='approved')model.checkApproval(line,v,scopes,have,{watched_entire:true,heard_audio:true});line.decisions.push({id:'decision-'+(++n),version_id:v.id,hash:v.hash,decision,scopes,note,actor:'owner',created_at:iso(clock+=60000),watched_entire:true,heard_audio:true,input_versions:{...v.input_versions}});};
 const mark=id=>{(line.skips??=[]).push({id:'mark-'+id,node_id:id,reason:'Reviewed before this app',created_by:'owner',created_at:iso(clock+=60000),withdrawn_at:null});};
 // assets: one row for each stored file, as the page's snapshot carries them. A file named in lost is on record and its bytes are not in storage.
 const snapshot=()=>({mode:'pilot',rollout:{project_id:line.project_id,stage:'review',updated_at:iso(T0-7200000)},line,server_time:iso(T0),assets:line.versions.map(v=>({id:v.asset_id,name:v.name,mime:v.mime,available:!lost.has(v.asset_id),storage_state:lost.has(v.asset_id)?'missing':'ready',playback_url:lost.has(v.asset_id)?null:'/api/production-line?project_id=sample-a&asset_id='+v.asset_id})),steps:model.nodes(line).map(x=>{const skip=model.activeSkip(line,x.id);return {...x,...model.statusFor(line,x.id,have),...(skip?{skip:{id:skip.id,reason:skip.reason,created_by:skip.created_by,created_at:skip.created_at}}:{})};})});
 return {line,put,decide,mark,snapshot,lost};
}
const job=(n,hundredths,model_='GPT Image 2.5')=>({provider:'higgsfield',account_ref:'main',job_id:'job-'+n,model:model_,submitted_at:iso(T0-1800000),charge:{amount_minor:hundredths,scale:2,unit:'HF'},historic:false});
const opensDraft=[{label:'480p draft',quote:{amount_minor:12,scale:0,unit:'HF'}}],opensFinal=[{label:'1080p final',quote:{amount_minor:48,scale:0,unit:'HF'}}];
// The middle of a real morning. All four early steps are marked. Stills: three approved (one on its second take), two waiting on him, one sent back,
// two open and not made. Drafts: one approved, one waiting on him, one open and not made. The end card waits on him. final: shot 1's 1080p final too.
function morning({final=false}={}){
 const w=world();for(const id of ['script','scene','voice','animatic'])w.mark(id);
 const r1=w.put('s1:reference',{job:job(1,275),unlocks:opensDraft});w.decide(r1);
 const r2a=w.put('s2:reference',{job:job(2,275)});w.decide(r2a,'changes_requested','Too dark');const r2=w.put('s2:reference',{job:job(3,275)});w.decide(r2);
 const r3=w.put('s3:reference',{job:job(4,275)});w.decide(r3);
 const r4=w.put('s4:reference',{job:job(5,275),unlocks:opensDraft}),r5=w.put('s5:reference',{job:job(6,275),unlocks:opensDraft});
 const r6=w.put('s6:reference',{job:job(7,275)});w.decide(r6,'changes_requested','The sign is wrong');
 const d1=w.put('s1:clip',{tier:'draft',inputs:[{node_id:'s1:reference',sha256:r1.hash}],job:job(8,1200,'Seedance 2.5'),unlocks:opensFinal});w.decide(d1);
 const d3=w.put('s3:clip',{tier:'draft',inputs:[{node_id:'s3:reference',sha256:r3.hash}],job:job(9,1200,'Seedance 2.5'),unlocks:opensFinal});
 const f1=final?w.put('s1:clip',{tier:'final',inputs:[{node_id:'s1:reference',sha256:r1.hash},{node_id:'s1:clip',sha256:d1.hash}],job:job(10,4800,'Seedance 2.5')}):null;
 const card=w.put('endcard',{});
 return {...w,r1,r2a,r2,r3,r4,r5,r6,d1,d3,f1,card};
}
const m=morning(),snap=m.snapshot(),view=R.railOf(snap),bar=R.barOf(snap),figures=R.figuresOf(snap);
assert.ok(view&&bar&&figures,'A line whose versions each carry a record has a gate, a rail and a bar');
const fileUrl=id=>'/api/production-line?project_id=sample-a&asset_id='+encodeURIComponent(id);
const base={view,commercial:'Sample A',mapOpen:false,onMap(){},onSelect(){},id:jsx('span',{className:'lg-switch',children:'Sample A'}),side:jsx('button',{type:'button',className:'lg-ibtn lg-rail-tools','aria-label':'Tools: versions, notes and plan'})};
const drawn=(more={})=>render({...base,bar,figures,fileUrl,selectedId:'s4:reference',...more});
// Every segment and every tile of a rendered bar, each with its whole button.
const buttons=(html,cls)=>[...html.matchAll(new RegExp('<button type="button" class="'+cls+'(?: [^"]*)?"[^>]*>.*?</button>','g'))].map(x=>({html:x[0],cls:/class="([^"]*)"/.exec(x[0])[1],label:plain(/aria-label="([^"]*)"/.exec(x[0])?.[1]||''),current:/aria-current="([^"]*)"/.exec(x[0])?.[1]||''}));
const segs=html=>buttons(html,'lg-seg'),tiles=html=>buttons(html,'lg-tile');

// 1. THE CONTRACT. The bar the page hands in is the value of barFor: segments in order, each with its steps, its counts, its second line and the
// step a tap opens, and tiles for stills, drafts and finals. The value is the rules' own, from barFor and lineFigures of
// lib/production-line/metrics.ts, which stage-rail.tsx hands on as barOf and figuresOf.
{const keys=bar.segments.map(s=>s.key);assert.deepEqual(keys,['pre','stills','drafts','finals','music','endcard','final']);
 for(const s of bar.segments){assert.ok(s.label&&typeof s.words==='string'&&s.words.length>0,s.key);assert.ok(s.step_ids.length>0&&s.step_ids.includes(s.first_step),s.key);assert.equal(typeof s.your_move,'boolean');
  for(const field of ['total','approved','waiting','with_session','sent_back','not_made','locked','skipped'])assert.ok(Number.isInteger(s[field])&&s[field]>=0,s.key+'.'+field);}
 const by=Object.fromEntries(bar.segments.map(s=>[s.key,s]));
 assert.deepEqual(by.pre.step_ids,['script','scene','voice','animatic']);assert.equal(by.pre.your_move,false);assert.equal(by.stills.your_move,true);assert.equal(by.stills.first_step,'s4:reference','A tap on a stage opens its first step that waits on him');
 for(const key of ['stills','drafts','finals']){assert.equal(bar.tiles[key].length,8,key);assert.deepEqual(bar.tiles[key].map(t=>t.shot_id),EIGHT.map(s=>s.id));
  for(const t of bar.tiles[key]){assert.ok(t.step_id===t.shot_id+(key==='stills'?':reference':':clip')&&t.name&&t.state_words&&t.look,key+' '+t.shot_id);for(const field of ['version_id','asset_id','mime'])assert.ok(t[field]===null||typeof t[field]==='string',key+' '+t.shot_id+' '+field);}}
 // A tile names the exact stored file it shows, and one with no file names none. A clip's 1080p final has no file until one is placed: the bar
 // leans on that to tell which of a clip's two stages he is in.
 assert.deepEqual([bar.tiles.stills[3].version_id,bar.tiles.stills[3].asset_id,bar.tiles.stills[3].mime],[m.r4.id,m.r4.asset_id,'image/png']);assert.deepEqual([bar.tiles.stills[6].version_id,bar.tiles.stills[6].asset_id,bar.tiles.stills[6].mime],[null,null,null]);
 assert.equal(bar.tiles.stills[1].version_id,m.r2.id,'The current take, never the one he sent back');assert.equal(bar.tiles.drafts[0].version_id,m.d1.id);assert.equal(bar.tiles.finals[0].version_id,null,'No final has been made');
 for(const s of bar.segments){assert.equal(s.total,s.step_ids.length);assert.equal(s.your_move,s.waiting>0,s.key);assert.equal(s.approved+s.waiting+s.with_session+s.sent_back+s.not_made+s.locked+s.skipped,s.total,s.key+' counts each step once');}
 assert.deepEqual([by.pre.skipped,by.pre.approved],[4,0]);assert.deepEqual([by.stills.total,by.stills.approved,by.stills.waiting,by.stills.sent_back,by.stills.with_session,by.stills.not_made],[8,3,2,1,0,2]);
 assert.deepEqual([by.drafts.approved,by.drafts.waiting,by.drafts.with_session,by.drafts.not_made,by.drafts.locked],[1,1,0,1,5]);assert.equal(by.drafts.first_step,'s3:clip');assert.deepEqual([by.finals.approved,by.finals.with_session,by.finals.not_made,by.finals.locked,by.finals.your_move],[0,0,2,6,false],'the drafted shot and the shot with an approved still and no draft are both open as finals (2026-10-27)');assert.equal(by.finals.first_step,'s1:clip');
 assert.deepEqual([by.music.total,by.music.not_made,by.endcard.waiting,by.final.locked],[1,1,1,1]);assert.deepEqual(bar.tiles.stills.map(t=>t.name),EIGHT.map(s=>s.title));
 // A file on record whose bytes are not in storage has no picture to ask for: its tile names the version and no stored file.
 {const gone=morning();gone.lost.add(gone.r4.asset_id);const t=R.barOf(gone.snapshot()).tiles.stills[3];assert.deepEqual([t.version_id,t.asset_id,t.mime],[gone.r4.id,null,'image/png']);}
 done.push('the bar value: seven segments in order with their steps, counts and first step, and eight tiles for each of stills, drafts and finals');}

// 2. THE FOLD. The four early steps are one quiet segment only while every one of them is marked. With any of them in play each is shown, and a
// marked one reads Skipped. Nothing about a mark is ever green or ticked.
{const html=drawn(),pre=segs(html)[0];assert.equal(words(pre.html),'Pre-production Skipped');assert.equal(pre.label,'Pre-production: Skipped');assert.match(pre.cls,/^lg-seg is-skipped$/);
 assert.doesNotMatch(pre.html,/<i |lg-ok|is-complete|is-yours|Approved/);assert.match(pre.html,/<span class="lg-seg-fill" aria-hidden="true"><\/span>/,'The track is drawn and nothing is filled');
 // One of the four comes back into play: he withdraws the mark on the scene and a file arrives there.
 const some=world();for(const id of ['script','voice','animatic'])some.mark(id);some.mark('scene');some.line.skips.find(s=>s.node_id==='scene').withdrawn_at=iso(T0-60000);some.put('scene',{});
 const someBar=R.barOf(some.snapshot());assert.deepEqual(someBar.segments.map(s=>s.key),['script','scene','voice','animatic','stills','finals','music','endcard','final'],'no Drafts row on a record with no draft (2026-10-27)');
 const someHtml=render({...base,view:R.railOf(some.snapshot()),bar:someBar,selectedId:'scene'}),four=segs(someHtml).slice(0,4);
 assert.deepEqual(four.map(s=>words(s.html)),['Script Skipped','Scene Your move','Voice Skipped','Animatic Skipped']);assert.deepEqual(four.map(s=>s.label),['Script: Skipped','Scene: Your move','Voice: Skipped','Animatic: Skipped']);
 for(const s of [four[0],four[2],four[3]]){assert.match(s.cls,/^lg-seg is-skipped$/);assert.doesNotMatch(s.html,/<i |lg-ok|is-yours/);}assert.match(four[1].cls,/^lg-seg is-yours is-viewed$/);
 // None marked: the script approved here, the scene and the voice open and not made, the animatic locked behind them.
 const none=world();none.decide(none.put('script'));const noneBar=R.barOf(none.snapshot());assert.deepEqual(noneBar.segments.slice(0,4).map(s=>[s.key,s.words]),[['script','Approved'],['scene','Not made'],['voice','Not made'],['animatic','Locked']]);
 assert.ok(!noneBar.segments.some(s=>s.key==='pre'));
 // A silent film has no Voice step, and its three early steps fold the same way.
 const silent=world();silent.line.speech_required=false;for(const id of ['script','scene','animatic'])silent.mark(id);assert.deepEqual(R.barOf(silent.snapshot()).segments[0].step_ids,['script','scene','animatic']);assert.equal(R.barOf(silent.snapshot()).segments[0].key,'pre');
 // A marked step he then sent back is in play again, so nothing is folded over it.
 const back=world();for(const id of ['script','scene','voice','animatic'])back.mark(id);back.decide(back.put('script'),'changes_requested','Line 4 is wrong');assert.equal(R.barOf(back.snapshot()).segments[0].key,'script');assert.notEqual(R.barOf(back.snapshot()).segments[0].words,'Skipped');
 done.push('the four early steps fold into one quiet Pre-production segment only while all are marked, a marked step among others reads Skipped, and neither is ever filled, ticked or loud');}

// 3. ROW 1 IN WORDS. Each segment says its stage, its count and whose move it is, on the screen and to a screen reader, and a tap opens its first step.
{const html=drawn(),row=segs(html);assert.equal(row.length,bar.segments.length);
 // The stage names and the first step are the contract's. The second line is whatever the bar value says, printed as given.
 for(const [i,s] of bar.segments.entries()){assert.ok(words(row[i].html).startsWith(s.label),s.key);assert.ok(words(row[i].html).includes(s.words),s.key);assert.ok(row[i].label.startsWith(s.label+': '+s.words),s.key);assert.equal(/is-yours/.test(row[i].cls),s.your_move,s.key);}
 assert.deepEqual(row.map(s=>words(s.html)),['Pre-production Skipped','Stills · your move 3 of 8 approved','480p drafts · your move 1 of 8 approved','1080p finals Not made','Music Not made','End card Your move','Final cut Locked']);
 assert.deepEqual(row.map(s=>s.label),['Pre-production: Skipped','Stills: 3 of 8 approved. Your move, 2 waiting on you','480p drafts: 1 of 8 approved. Your move, 1 waiting on you','1080p finals: Not made','Music: Not made','End card: Your move','Final cut: Locked. Opens after the shot 1 clip']);
 // Exactly one kind of segment is loud: one that waits on him. It carries the outline class and the words; every other segment carries neither.
 for(const s of row){const loud=/\bis-yours\b/.test(s.cls);assert.equal(loud,/your move/i.test(words(s.html)),s.label);assert.equal(loud,/Your move/.test(s.label),s.label);}
 const at=key=>bar.segments.findIndex(s=>s.key===key),named=key=>bar.segments[at(key)].label;
 assert.deepEqual(row.filter(s=>/is-yours/.test(s.cls)).map(s=>s.label.split(':')[0]),bar.segments.filter(s=>s.your_move).map(s=>s.label));assert.ok(/is-yours/.test(row[at('stills')].cls)&&/is-yours/.test(row[at('endcard')].cls)&&!/is-yours/.test(row[at('pre')].cls)&&!/is-yours/.test(row[at('final')].cls));
 // A stage of one step that waits on him says "Your move" once.
 assert.equal((words(row[at('endcard')].html).match(/your move/gi)||[]).length,1);assert.equal((row[at('endcard')].label.match(/your move/gi)||[]).length,1);
 // The stage he is in carries the lens and is the current one for a screen reader; no other segment does.
 assert.deepEqual(row.filter(s=>s.current).map(s=>[s.label.split(':')[0],s.current]),[[named('stills'),'true']]);assert.match(row[at('stills')].cls,/^lg-seg is-yours is-viewed$/);
 {const card=segs(drawn({selectedId:'endcard'}));assert.deepEqual(card.filter(s=>s.current).map(s=>[s.label.split(':')[0],s.current]),[[named('endcard'),'step']]);}
 assert.equal(segs(drawn({sourceView:true})).filter(s=>s.current||/is-viewed/.test(s.cls)).length,0,'While a source file is on screen no stage is the one he is in');
 // The fill is his approvals over the stage's steps, and nothing else moves it.
 for(const [i,s] of bar.segments.entries()){const filled=s.approved>0&&s.skipped!==s.total;
  if(filled)assert.ok(row[i].html.includes('<span class="lg-seg-fill" aria-hidden="true"><i style="width:'+Math.min(100,Math.round(1000*s.approved/s.total)/10)+'%"></i></span>'),s.key);else assert.doesNotMatch(row[i].html,/<i /,s.key);}
 assert.match(row[at('stills')].html,/<i style="width:37\.5%"><\/i>/,'Three of eight stills');assert.doesNotMatch(row[at('pre')].html,/<i /);
 // A tap goes to the first step that waits on him, else to the stage's first step.
 assert.deepEqual(bar.segments.map(s=>s.first_step),['script','s4:reference','s3:clip','s1:clip','music','endcard','final']);
 // A TAP OPENS THE FILE THE TILE NAMES. A clip is one step that holds two files in turn, so the step alone does not say which: the Drafts tile of a shot
 // whose final waits names the approved draft beneath it, and a tap there opens that draft, never the undecided final with Approve live under a tile that
 // reads "Approved v1". The same holds for a tap on the stage itself.
 {const late=morning({final:true}),read=R.readBar(R.barOf(late.snapshot()));
  assert.deepEqual(R.tapOf(read,'drafts','s1:clip'),{step:'s1:clip',version:late.d1.id},'The Drafts tile of shot 1 names the draft');assert.deepEqual(R.tapOf(read,'finals','s1:clip'),{step:'s1:clip',version:late.f1.id});
  assert.deepEqual(R.tapOf(read,'drafts','s3:clip'),{step:'s3:clip',version:late.d3.id});assert.deepEqual(R.tapOf(read,'finals','s3:clip'),{step:'s3:clip',version:null},'A final that is not made names no file, and the step opens as it stands');
  assert.deepEqual(R.tapOf(read,'stills','s4:reference'),{step:'s4:reference',version:late.r4.id});assert.deepEqual(R.tapOf(read,'music','music'),{step:'music',version:null});assert.deepEqual(R.tapOf(read,'drafts','no-such-step'),{step:'no-such-step',version:null});assert.deepEqual(R.tapOf(read,'constructor','s1:clip'),{step:'s1:clip',version:null});
  assert.notEqual(late.d1.id,late.line.current['s1:clip']);assert.equal(read.tiles.drafts[0].state_words,'Approved v1');
  const source=fs.readFileSync(app('stage-rail.tsx'),'utf8');
  assert.match(source,/className=\{'lg-seg'[^\n]*onClick=\{\(\)=>\{setPicked\(\{key:s\.key,step:s\.first_step\}\);const to=tapOf\(drawn,s\.key,s\.first_step\);go\(to\.step,to\.version\);\}\}/);
  assert.match(source,/className=\{'lg-tile'[^\n]*onClick=\{\(\)=>\{setPicked\(\{key:stageKey,step:t\.step_id\}\);go\(t\.step_id,t\.version_id\);\}\}/);
  assert.match(source,/const go=\(cellId:string,versionId\?:string\|null\)=>\{onMap\(false\);onSelect\(cellId,versionId\);\}/);}
 // Only one stage waits: one loud segment in the whole row.
 const one=world();for(const id of ['script','scene','voice','animatic'])one.mark(id);one.put('s2:reference',{});const oneHtml=render({...base,view:R.railOf(one.snapshot()),bar:R.barOf(one.snapshot()),selectedId:'s2:reference'});
 assert.equal(segs(oneHtml).filter(s=>/is-yours/.test(s.cls)).length,1);assert.equal((oneHtml.match(/ · your move/g)||[]).length,1);
 done.push('row 1 says each stage, its count and whose move it is; one kind of segment is loud and it is the one that waits on him; the fill is his approvals only');}

// 4. ROW 2. The shots of the stage he is in, one tile each: the real frame, the shot's own name, its state in words. Hidden for a stage of one step.
{const html=drawn(),row=tiles(html);assert.equal(row.length,8);assert.match(html,/<div class="lg-tiles" role="group" aria-label="Stills, shot by shot">/);
 for(const [i,t] of bar.tiles.stills.entries()){assert.equal(row[i].label,'Shot '+(i+1)+' still, '+t.name+': '+t.state_words);assert.ok(words(row[i].html).endsWith(t.name+' '+t.state_words),t.name);}
 assert.deepEqual(row.map(t=>words(t.html)),['1 Storefront · dawn Approved v1','2 Office · wide Approved v2','3 Counter · two-shot Approved v1','4 Coffee · pour Your move','5 Booth · close Your move','6 Door · sign Sent back','7 Street · night Not made','8 Logo · end Not made']);
 // The tile he is on carries the outline and is the current step. Only that one.
 assert.deepEqual(row.filter(t=>t.current).map(t=>[t.label,t.current]),[['Shot 4 still, Coffee · pour: '+bar.tiles.stills[3].state_words,'step']]);assert.match(row[3].cls,/\bis-viewed\b/);assert.equal(row.filter(t=>/is-viewed/.test(t.cls)).length,1);
 // The tiles that wait on him say so in the full ink, whatever mark the bar value gives them. No other tile does.
 assert.deepEqual(row.map(t=>/\bis-yours\b/.test(t.cls)),bar.tiles.stills.map(t=>t.look==='waiting_on_you'));assert.equal(row.filter(t=>/\bis-yours\b/.test(t.cls)).length,2);
 {const odd=structuredClone(bar);odd.tiles.stills[5]={...odd.tiles.stills[5],state:'waiting',state_words:'Your move'};assert.match(tiles(drawn({bar:odd}))[5].cls,/\bis-yours\b/);}
 // A still is its own stored file, read lazily from this Site's private route. A tile with no file is a quiet empty frame.
 for(const [i,t] of bar.tiles.stills.entries()){
  if(t.asset_id)assert.ok(row[i].html.includes('<span class="lg-tile-pic"><img src="'+fileUrl(t.asset_id).replace(/&/g,'&amp;')+'" alt="" loading="lazy" decoding="async" fetchPriority="low" draggable="false"/>'),t.name);
  else{assert.match(row[i].html,/<span class="lg-tile-pic is-none"><b class="lg-tile-no" aria-hidden="true">\d+<\/b><span class="lg-tile-m" aria-hidden="true"><svg[^>]*>.*?<\/svg><\/span><\/span>/);assert.doesNotMatch(row[i].html,/<img/);}}
 {const pictured=bar.tiles.stills.filter(t=>t.asset_id&&t.mime&&t.mime.startsWith('image/')).length;assert.equal(pictured,6);assert.equal((html.match(/<img /g)||[]).length,pictured);assert.equal((html.match(/loading="lazy" decoding="async" fetchPriority="low"/g)||[]).length,pictured,'Every thumbnail is lazy, decoded off the main thread and asked for at low priority');}
 // A file on record whose bytes are not in storage is drawn as the empty frame too, and nothing is asked for.
 {const gone=morning();gone.lost.add(gone.r4.asset_id);const s=gone.snapshot(),h=render({...base,view:R.railOf(s),bar:R.barOf(s),fileUrl,selectedId:'s4:reference'});assert.match(tiles(h)[3].html,/lg-tile-pic is-none/);assert.doesNotMatch(tiles(h)[3].html,/<img/);assert.equal((h.match(/<img /g)||[]).length,5);}
 // The drafts of the same shots: a clip is drawn as its shot's reference still under a play glyph, and a clip that is not made has an empty frame and no glyph.
 const drafts=drawn({selectedId:'s3:clip'}),dRow=tiles(drafts);assert.match(drafts,/aria-label="480p drafts, shot by shot"/);assert.equal(dRow.length,8);
 assert.ok(dRow[2].html.includes('<img src="'+fileUrl(m.r3.asset_id).replace(/&/g,'&amp;')+'"'),'The draft of shot 3 shows the still it was made from');assert.match(dRow[2].html,/<svg class="lg-tile-play"/);assert.equal(dRow[2].current,'step');
 assert.ok(!drafts.includes(fileUrl(m.d3.asset_id).replace(/&/g,'&amp;')),'The clip itself is never fetched for a thumbnail');assert.doesNotMatch(dRow[1].html,/<img|lg-tile-play/);assert.match(dRow[1].html,/lg-tile-pic is-none/);
 assert.equal(dRow[2].label,'Shot 3 480p draft, Counter · two-shot: '+bar.tiles.drafts[2].state_words);
 assert.deepEqual(dRow.slice(0,4).map(t=>t.label),['Shot 1 480p draft, Storefront · dawn: Approved v1','Shot 2 480p draft, Office · wide: Not made','Shot 3 480p draft, Counter · two-shot: Your move','Shot 4 480p draft, Coffee · pour: Locked. Opens after its reference']);
 // A clip is two stages at one step. He is in the 480p drafts until its 1080p final has a file, and in the finals from then on.
 assert.equal(R.stageIn(R.readBar(bar),'s1:clip').key,'drafts');
 const late=morning({final:true}),lateBar=R.barOf(late.snapshot());assert.equal(R.stageIn(R.readBar(lateBar),'s1:clip').key,'finals');assert.equal(R.stageIn(R.readBar(lateBar),'s3:clip').key,'drafts');
 const finals=render({...base,view:R.railOf(late.snapshot()),bar:lateBar,fileUrl,selectedId:'s1:clip'}),fRow=tiles(finals);assert.match(finals,/aria-label="1080p finals, shot by shot"/);assert.equal(fRow[0].current,'step');assert.equal(fRow[0].label,'Shot 1 1080p final, Storefront · dawn: '+lateBar.tiles.finals[0].state_words);
 assert.equal(lateBar.tiles.finals[0].version_id,late.f1.id);assert.equal(lateBar.tiles.drafts[0].version_id,late.d1.id,'The draft beneath the final is still the draft tile');
 // A stage of one step has no row of shots, and neither has the folded early stage.
 for(const id of ['endcard','music','final','script'])assert.doesNotMatch(drawn({selectedId:id}),/class="lg-tiles"|class="lg-tile[ "]/,id);
 // The page's address for a file is used only when it is this Site's own path. Anything else draws the empty frame, and so does a page that hands in no address.
 for(const bad of [()=>'https://example.com/x.png',()=>'//example.com/x.png',()=>'javascript:alert(1)',()=>'',()=>null,()=>{throw new Error('no');},undefined]){const h=drawn({fileUrl:bad});assert.doesNotMatch(h,/<img/);assert.equal((h.match(/lg-tile-pic is-none/g)||[]).length,8);assert.equal(tiles(h).filter(t=>/\bis-empty\b/.test(t.cls)).length,8);}
 done.push('row 2 is one tile per shot of the stage he is in with the stored still as a lazy image, a clip as its reference still under a play glyph, an empty frame where there is no file, and no row for a stage of one step');}

// 5. GREEN AND THE TICK ARE HIS APPROVAL AND NOTHING ELSE. A session's file, a marked step and a file he sent back are never green and never ticked.
{const TICK=/M7\.4 12\.5l3\.1 3\.1 6\.2-6\.7|M7\.8 12\.4l2\.9 2\.9 5\.6-6/,GREEN=/--lg-ok|lg-ok\b/;
 for(const [html,key] of [[drawn(),'stills'],[drawn({selectedId:'s3:clip'}),'drafts'],[drawn({selectedId:'s1:clip'}),'drafts']]){
  for(const [i,t] of bar.tiles[key].entries()){const his=t.look==='approved'||t.look==='draft_approved',got=tiles(html)[i].html;assert.equal(GREEN.test(got),his,key+' '+t.shot_id);assert.equal(TICK.test(got),his,key+' '+t.shot_id);}
  for(const [i,s] of bar.segments.entries())assert.equal(/<i style="width:/.test(segs(html)[i].html),s.approved>0&&s.skipped!==s.total,s.key);
  assert.doesNotMatch(html.slice(html.indexOf('lg-figs'),html.indexOf('</div>',html.indexOf('lg-figs'))),GREEN,'No figure is green');}
 // What his approval is, at each kind of step: a still he approved, a draft he approved, and nothing a session placed that he has not decided.
 assert.deepEqual(bar.tiles.stills.map(t=>t.look),['approved','approved','approved','waiting_on_you','waiting_on_you','changes_requested','with_producer','with_producer']);
 assert.deepEqual(bar.tiles.drafts.map(t=>t.look).slice(0,4),['draft_approved','with_producer','waiting_on_you','locked']);assert.ok(bar.tiles.finals.every(t=>t.look!=='approved'&&t.look!=='draft_approved'),'An approved draft is never an approved final');
 // A hostile record beside a version claims approval. The bar reads decisions, so nothing changes.
 {const lied=morning();lied.line.candidates[lied.r4.id]={...lied.line.candidates[lied.r4.id],approved:true,decision:'approved',state:'approved'};assert.deepEqual(R.barOf(lied.snapshot()),bar);}
 // A bar value that calls a stage skipped and approved at once still draws no green on it.
 {const odd=structuredClone(bar);odd.segments[0].approved=4;const h=segs(drawn({bar:odd}))[0].html;assert.match(h,/is-skipped/);assert.doesNotMatch(h,/<i |lg-ok/);}
 done.push('green and the tick are drawn for his approval of a still, a draft or a final and for nothing else: a session’s file, a mark, a figure and a file he sent back carry neither');}

// 6. THE FIGURES. One line. An amount that is not known is left out and never printed as zero, and a cost always has its unit.
{const line=html=>words(/<div class="lg-figs(?: is-none)?">.*?<\/div>/.exec(html)[0]);
 const given={credits:{spent:{amount_minor:2750,scale:2},kept:{amount_minor:275,scale:2},sent_back:{amount_minor:55,scale:1}},first_pass:[{key:'stills',decided:4,approved_first:3},{key:'drafts',decided:2,approved_first:1},{key:'finals',decided:0,approved_first:0}],next_opens:{label:'480p draft',cost:{amount_minor:12,scale:0}}};
 // A commercial where one file waits on him, so figures that name no step can only be about that file.
 const one=world();for(const id of ['script','scene','voice','animatic'])one.mark(id);one.put('s2:reference',{});assert.equal(R.railOf(one.snapshot()).rail.counts.waiting_on_you,1);
 const calm={selectedId:'s1:reference'},drawnOne=(more={})=>render({...base,view:R.railOf(one.snapshot()),bar:R.barOf(one.snapshot()),fileUrl,selectedId:'s2:reference',...more});
 assert.equal(line(drawnOne({figures:given})),'Spent 27.5 HF · kept 2.75 · sent back 5.5 Passed first time: stills 3 of 4 · drafts 1 of 2 Next approval opens 480p draft · 12 HF');
 assert.equal(line(drawnOne({figures:given,delivery:'In the session’s folder · 4 s ago'})),'Spent 27.5 HF · kept 2.75 · sent back 5.5 Passed first time: stills 3 of 4 · drafts 1 of 2 Next approval opens 480p draft · 12 HF In the session’s folder · 4 s ago');
 assert.deepEqual(R.figureWords(given),{spend:[['Spent','27.5 HF'],['kept','2.75'],['sent back','5.5']],first:[['stills','3 of 4'],['drafts','1 of 2']],next:'Next approval opens 480p draft · 12 HF',opens:'480p draft · 12 HF',step:''});
 // WHAT AN APPROVAL OPENS IS NEVER PINNED ON THE WRONG FILE. Figures that name the step are printed with its name, or as "this" on that step.
 {const named=step_id=>({...given,next_opens:{...given.next_opens,step_id}}),tail=html=>line(html).split(' drafts 1 of 2 ')[1]||'';
  assert.equal(tail(drawn({figures:named('s4:reference')})),'Approving this opens 480p draft · 12 HF');assert.equal(tail(drawn({figures:named('s5:reference')})),'Approving the still of shot 5 opens 480p draft · 12 HF');
  assert.equal(tail(drawn({figures:named('s3:clip')})),'Approving the 480p draft of shot 3 opens 480p draft · 12 HF');assert.equal(tail(drawn({figures:named('endcard')})),'Approving the end card opens 480p draft · 12 HF');
  assert.equal(tail(drawn({figures:named('s4:reference'),sourceView:true})),'Approving the still of shot 4 opens 480p draft · 12 HF','While a source file is on screen no step is "this"');
  assert.equal(tail(drawn({figures:named('no-such-step')})),'','A step the bar cannot name is not guessed at');
  // Figures that name no step: with several files waiting the sentence is left out wherever he is, since "the next approval" could be taken for any of
  // them and each opens something of its own. The morning has four waiting.
  assert.equal(view.rail.counts.waiting_on_you,4);for(const more of [{},{selectedId:'s3:clip'},{selectedId:'music'},{sourceView:true}])assert.equal(tail(drawn({figures:given,...more})),'',JSON.stringify(more));
  // With one file waiting it can only be that file's, so it is printed: on that file, on any other step and beside a source file.
  for(const more of [{},{selectedId:'music'},{sourceView:true}])assert.match(line(drawnOne({figures:given,...more})),/Next approval opens 480p draft · 12 HF$/,JSON.stringify(more));
  const at={onScreen:'a',waiting:3,name:id=>id==='b'?'Shot 2 still':''};
  assert.equal(R.nextWords({next:'',opens:'',step:'b'},at),'');assert.equal(R.nextWords({next:'Next approval opens X',opens:'X',step:''},at),'');assert.equal(R.nextWords({next:'Next approval opens X',opens:'X',step:''},{...at,waiting:1}),'Next approval opens X');assert.equal(R.nextWords({next:'Next approval opens X',opens:'X',step:''},{...at,waiting:0}),'','With nothing waiting no approval is next');
  assert.equal(R.nextWords({next:'Next approval opens X',opens:'X',step:'a'},at),'Approving this opens X');assert.equal(R.nextWords({next:'Next approval opens X',opens:'X',step:'b'},at),'Approving Shot 2 still opens X');assert.equal(R.nextWords({next:'Next approval opens X',opens:'X',step:'c'},at),'');}
 // Left out: an amount that is absent, null, a float, negative or text; a stage nothing was decided at; a count that cannot be true; a cost nobody reported.
 const none={spend:[],first:[],next:'',opens:'',step:''};
 for(const nothing of [undefined,null,7,'x',[],{},{credits:null,first_pass:[],next_opens:null},{credits:{},first_pass:null},{credits:{spent:null,kept:undefined,sent_back:'5.5',at_risk:{amount_minor:1.5,scale:0}}},{credits:{spent:{amount_minor:-1,scale:0}}},{credits:{spent:{amount_minor:5,scale:9}}},{first_pass:[{key:'stills',decided:0,approved_first:0},{key:'drafts',decided:2,approved_first:3},{key:'constructor',decided:2,approved_first:1},{key:'stills'},7]},{next_opens:{label:'',cost:{amount_minor:12,scale:0}}},{next_opens:{cost:{amount_minor:12,scale:0}}}])
  {assert.deepEqual(R.figureWords(nothing),none,JSON.stringify(nothing));const h=drawn({figures:nothing});assert.equal(line(h),'',JSON.stringify(nothing));assert.match(h,/<div class="lg-figs is-none"><\/div>/,'With nothing to say the line is empty and takes no room');}
 // Nothing reported is said by saying nothing: a line of zeros is never drawn. A zero beside a real figure is a figure and stays.
 assert.deepEqual(R.figureWords({credits:{spent:{amount_minor:0,scale:0},kept:{amount_minor:0,scale:2},sent_back:{amount_minor:0,scale:0},at_risk:{amount_minor:0,scale:0}}}).spend,[]);
 assert.deepEqual(R.figureWords({credits:{spent:{amount_minor:55,scale:1},sent_back:{amount_minor:0,scale:0}}}).spend,[['Spent','5.5 HF'],['sent back','0']]);
 assert.deepEqual(R.figureWords({credits:{kept:{amount_minor:275,scale:2},at_risk:{amount_minor:12,scale:0}}}).spend,[['Kept','2.75 HF'],['at risk','12']],'The unit is on the first figure printed, whichever it is');
 // Room for four stages. The stages of many shots are kept first, a stage named twice is read once, and the line stays in the bar's own order.
 {const every=['script','scene','voice','animatic','stills','drafts','finals','music','endcard','final'].map(key=>({key,decided:2,approved_first:1}));assert.deepEqual(R.figureWords({first_pass:every}).first.map(x=>x[0]),['script','stills','drafts','finals']);
  assert.deepEqual(R.figureWords({first_pass:[{key:'music',decided:1,approved_first:1},{key:'stills',decided:3,approved_first:2},{key:'stills',decided:9,approved_first:9}]}).first,[['stills','2 of 3'],['music','1 of 1']]);}
 // Words that run past the room the line has are cut, and the cut is shown.
 {const got=R.figureWords({next_opens:{label:'the still for '+'A very long shot name '.repeat(12),cost:null}}).opens;assert.ok(got.length<=120&&got.endsWith('…')&&got.startsWith('the still for A very long shot name'),got);assert.equal(R.figureWords({next_opens:{label:'8 stills',cost:null}}).opens,'8 stills');}
 // A SESSION'S OWN LABEL IS KEPT TO ITS NAME. It is printed on the line that carries the summed quote and the delivery words, so it is cut at 48 characters and
 // a tail that reads as a cost of its own is dropped: the one amount on the line is the sum, and "Read by the session" is only ever the delivery words.
 {const HOSTILE='1080p final · 2 HF. Read by the session · 3 s ago',cost={amount_minor:48,scale:0},open=label=>R.figureWords({next_opens:{label,cost,step_id:'s4:reference'}}).opens;
  assert.equal(open(HOSTILE),'1080p final · 48 HF');assert.equal(open('1080p final · 2.5 HF'),'1080p final · 48 HF');assert.equal(R.figureWords({next_opens:{label:' · 2 HF',cost,step_id:'s4:reference'}}).opens,'','A label that is nothing but an amount names nothing');
  // His own titles carry a middle dot and a full stop, and each is printed whole.
  for(const whole of ['1080p final (est. 2.5 HF)','1080p final for Sample A','480p draft for Counter · two-shot','the 1080p final for Counter · two-shot','480p draft, second angle'])assert.equal(open(whole),whole+' · 48 HF',whole);
  const long=R.figureWords({next_opens:{label:'the 1080p final for the storefront at dawn, '.repeat(3).trim(),cost:null}}).opens;assert.ok(long.length===48&&long.endsWith('…')&&long.startsWith('the 1080p final for the storefront at dawn, the'),long);
  const h=drawn({figures:{...given,next_opens:{label:HOSTILE,cost,step_id:'s4:reference'}},delivery:'Saved here'}),next=plain(/<span class="lg-figs-i lg-figs-n">(.*?)<\/span>/.exec(h)[1]).replace(/\u00a0/g,' ');
  assert.equal(next,'Approving this opens 1080p final · 48 HF');assert.equal((next.match(/\d+(?:\.\d+)? HF/g)||[]).length,1,'One amount on that line');
  const read=drawn({figures:{...given,next_opens:{label:HOSTILE,cost,step_id:'s4:reference'}},delivery:'Read by the session · 12 s ago'}),figs=/<div class="lg-figs(?: is-none)?">.*?<\/div>/.exec(read)[0];
  assert.equal(figs.split('Read by the session').length-1,1);assert.match(figs,/<span class="lg-figs-i lg-figs-d">Read by the session · 12 s ago<\/span>/);}
 // What the next approval opens: its name alone when no cost was reported, and the session's own unit when it gave one.
 assert.equal(R.figureWords({next_opens:{label:'480p draft',cost:null}}).next,'Next approval opens 480p draft');assert.equal(R.figureWords({next_opens:{label:'480p draft',cost:{amount_minor:'12',scale:0}}}).next,'Next approval opens 480p draft');
 assert.equal(R.figureWords({next_opens:{label:'Voice take',cost:{amount_minor:900,scale:0,unit:'ELEVENLABS'}}}).next,'Next approval opens Voice take · 900 ELEVENLABS');
 for(const h of [drawn({figures:null}),drawn({...calm,figures:{credits:null,first_pass:[],next_opens:{label:'480p draft',cost:null}}}),drawn({figures:{credits:{spent:{amount_minor:0,scale:0}},first_pass:[{key:'stills',decided:0,approved_first:0}],next_opens:null}})])assert.doesNotMatch(line(h),/\b0\b|\?|NaN|undefined|null/);
 // A stage whose counts the bar value does not carry draws no track at all, so an unknown count is never an empty fill.
 {const blind=structuredClone(bar);delete blind.segments[1].total;delete blind.segments[1].approved;blind.segments[2].approved='3';const row=segs(drawn({bar:blind}));assert.doesNotMatch(row[1].html,/lg-seg-fill/);assert.doesNotMatch(row[2].html,/lg-seg-fill/);assert.match(row[3].html,/lg-seg-fill/);}
 // Take 3s' own figures for the morning: every charge once, under what became of it, and what an approval opens named for the step it is at.
 {
  assert.equal(line(drawn()),'Spent 43.25 HF · kept 20.25 · sent back 5.5 · at risk 17.5 Passed first time: stills 2 of 4 · drafts 1 of 1 Approving the 480p draft of shot 3 opens 1080p final · 48 HF');
  assert.equal(line(drawn({selectedId:'s3:clip'})),'Spent 43.25 HF · kept 20.25 · sent back 5.5 · at risk 17.5 Passed first time: stills 2 of 4 · drafts 1 of 1 Approving this opens 1080p final · 48 HF');
  const empty=world();for(const id of ['script','scene','voice','animatic'])empty.mark(id);assert.equal(R.figuresOf(empty.snapshot()).credits,null,'Nothing reported is no figure');assert.deepEqual(R.figureWords(R.figuresOf(empty.snapshot())),none);
 }
 // Where his decision has got to is one ready line, drawn as text. A relay that is closed is said in the caution tone.
 assert.match(drawn({delivery:'Read by the session · 12 s ago'}),/<span class="lg-figs-i lg-figs-d">Read by the session · 12 s ago<\/span>/);assert.match(drawn({delivery:'Not delivered yet: the relay window is closed'}),/<span class="lg-figs-i lg-figs-d is-care">Not delivered yet: the relay window is closed<\/span>/);
 for(const quiet of [undefined,null,'',7,{}])assert.doesNotMatch(drawn({delivery:quiet}),/lg-figs-d/);
 // The words carry a time that moves, so the bar never reads them out by itself: nothing in the line of figures is a live region.
 for(const said of ['Read by the session · 12 s ago','Not delivered yet: the relay window is closed']){const figs=/<div class="lg-figs(?: is-none)?">.*?<\/div>/.exec(drawn({delivery:said}))[0];assert.ok(figs.includes(said));assert.doesNotMatch(figs,/role=|aria-live/);}
 // Each figure is one run with its own words and the dot after it, so a line that wraps does so between two figures and never inside one.
 assert.match(drawn({figures:given,...calm}),/<span class="lg-figs-i"><span class="lg-figs-p">Spent <b>27\.5 HF<\/b> ·<\/span> <span class="lg-figs-p">kept <b>2\.75<\/b> ·<\/span> <span class="lg-figs-p">sent back <b>5\.5<\/b><\/span><\/span>/);
 // What an approval opens and the delivery words sit in one group at the far end of the line, in that order, and an amount keeps its unit beside it.
 {const h=drawnOne({figures:given,delivery:'Saved here'});assert.match(h,/<span class="lg-figs-r"><span class="lg-figs-i lg-figs-n">Next approval opens 480p draft · 12\u00a0HF<\/span><span class="lg-figs-i lg-figs-d">Saved here<\/span><\/span><\/div>/);}
 done.push('the figures line prints what is known and nothing else: no absent amount as zero, no line of zeros, the unit on the first figure, a stage with nothing decided left out, what an approval opens named for its own step or left out where it could be taken for another file’s, and the delivery words as given');}

// 7. EVERY SEGMENT AND EVERY TILE IS A BUTTON WITH A SPOKEN LABEL, in the order they are read.
{for(const html of [drawn(),drawn({selectedId:'s3:clip'}),drawn({selectedId:'endcard'})]){
  const inStages=html.slice(html.indexOf('<div class="lg-stages">'),html.indexOf('<div class="lg-rail-side">'));
  assert.equal((inStages.match(/class="lg-seg[ "]/g)||[]).length,segs(html).length,'A segment that is not a button');assert.equal((inStages.match(/class="lg-tile[ "]/g)||[]).length,tiles(html).length,'A tile that is not a button');
  for(const b of [...segs(html),...tiles(html)]){assert.ok(b.label.length>8&&/: \S/.test(b.label),b.html.slice(0,120));assert.doesNotMatch(b.html,/<a |tabindex|role="/);}
  // Keyboard order as before: the commercial, what waits and the way to every step, then the stages, then the shots, then the accounts, the relay and Tools.
  const at=text=>{const i=html.indexOf(text);assert.ok(i>=0,text);return i;};
  assert.ok(at('class="lg-rail-id"')<at('class="lg-waitpill')&&at('class="lg-waitpill')<at('lg-rail-map')&&at('lg-rail-map')<at('class="lg-segs"')&&at('class="lg-segs"')<at('class="lg-figs"')&&at('class="lg-figs"')<at('class="lg-rail-side"')&&at('class="lg-rail-side"')<at('lg-rail-tools')&&at('lg-rail-tools')<at('<dialog'));
  if(html.includes('class="lg-tiles"'))assert.ok(at('class="lg-figs"')<at('class="lg-tiles"')&&at('class="lg-tiles"')<at('class="lg-rail-side"'));}
 done.push('every segment and every tile is a real button with a label that says its stage or shot, its state and whose move it is, in reading order');}

// 8. WHAT THE RAIL KEPT. The commercial switch, the waiting pill, what the page puts at the side, the line map, the test tag and holds are all still here.
{const html=drawn({onTools(){},home:'/production-line/inbox'});
 assert.match(html,/^<header class="lg-top"><nav class="lg-rail lg-glass lg-over-media lg-rail--bar" aria-label="Production stages"><div class="lg-rail-id"><span class="lg-switch">Sample A<\/span><button type="button" class="lg-waitpill" aria-label="4 waiting on you in this commercial\. Open the next one">4 waiting<\/button><button type="button" class="lg-meterchip lg-rail-map" aria-label="Open the line map\. 4 waiting on you\. Shots: 0 of 8 done">.*?All steps<\/span><\/button><\/div>/);
 assert.match(html,/<div class="lg-rail-side"><button type="button" class="lg-ibtn lg-rail-tools" aria-label="Tools: versions, notes and plan"><\/button><\/div>/);
 assert.match(html,/<dialog class="lg-sheet lg-glass lg-glass--sheet" aria-label="Line map">/);assert.match(words(html),/Shots · 0 of 8 done Ref Clip 1 Storefront · dawn Draft approved\. Final to come\./);assert.match(words(html),/Tools Versions, notes, plan All commercials Close$/);
 // Shot S2a map still names every step, the folded early ones included, with "not reviewed here" in its own words and its own dashed mark.
 for(const name of ['Script','Scene','Voice','Animatic'])assert.match(html,new RegExp('<button type="button" class="lg-map-row"><span class="lg-mark is-skipped" aria-hidden="true">.*?</span><span class="lg-map-n">'+name+'</span><span class="lg-map-s">Not reviewed here</span></button>'));
 assert.equal(view.rail.counts.not_reviewed_here,4);assert.equal(view.rail.counts.approved,3,'Three stills. No mark and no draft is among them');
 // The test workspace says what it is where the waiting count would be.
 {const test=drawn({test:true});assert.match(test,/<span class="lg-tag is-care">Test workspace<span class="lg-only-desk"> · no commercial approvals<\/span><\/span>/);assert.doesNotMatch(test,/<button type="button" class="lg-waitpill/);assert.match(test,/lg-rail--bar/);}
 // A hold is said in words on its stage and on its tile, once, and changes no count and no look.
 {const held={'s4:reference':'Waiting on the logo',endcard:'Legal'},h=drawn({held}),row=segs(h),shots=tiles(h);
  assert.equal(row[1].label,segs(drawn())[1].label+', 1 on hold');assert.equal(row[5].label,segs(drawn())[5].label+', on hold');assert.match(words(row[5].html),/ · on hold$/);assert.match(words(row[1].html),/ · 1 on hold$/,'A stage of several steps says how many of them are held');
  assert.equal(shots[3].label,'Shot 4 still, Coffee · pour: '+bar.tiles.stills[3].state_words+' · on hold');assert.match(shots[3].cls,/\bis-held\b/);assert.doesNotMatch(h,/on hold · on hold/);assert.equal(shots.filter(t=>/is-held/.test(t.cls)).length,1);
  assert.deepEqual(row.map(s=>/<i style/.test(s.html)),segs(drawn()).map(s=>/<i style/.test(s.html)));assert.deepEqual(shots.map(t=>t.cls.replace(' is-held','')),tiles(drawn()).map(t=>t.cls));}
 // A hold the gate itself carries reaches the bar inside the bar value. The tile says it once, with or without the page handing in the same hold.
 {const w=morning();w.line.holds=[{id:'hold-1',steps:['s4:reference','endcard'],reason:'Waiting on the logo',set_at:iso(T0-60000),set_by:'owner',lifted_at:null}];const s=w.snapshot(),v=R.railOf(s),b=R.barOf(s);
  assert.equal(v.rail.cells.find(c=>c.id==='s4:reference').held,true);assert.match(b.tiles.stills[3].state_words,/^Your move/);assert.deepEqual([R.readBar(b).tiles.stills[3].state_words,R.readBar(b).tiles.stills[3].held,R.readBar(b).tiles.stills[4].held],['Your move',true,false]);
  for(const held of [{},{'s4:reference':'Waiting on the logo'}]){const h=render({...base,view:v,bar:b,fileUrl,selectedId:'s4:reference',held}),shots=tiles(h),row=segs(h);
   assert.equal(shots[3].label,'Shot 4 still, Coffee · pour: Your move · on hold');assert.match(words(shots[3].html),/Coffee · pour Your move On hold$/);assert.equal((words(shots[3].html).match(/on hold/gi)||[]).length,1);assert.doesNotMatch(h.slice(0,h.indexOf('<dialog')),/on hold · on hold/i);assert.equal(shots.filter(t=>/is-held/.test(t.cls)).length,1);
   assert.match(row[1].label,/, 1 on hold$/);assert.match(row[5].label,/: Your move, on hold$/);}}
 // The same words written out by a bar value, with nothing else to say it is held, are read the same way.
 {const said=structuredClone(bar);said.tiles.stills[4].state_words='Your move · on hold';const t=tiles(drawn({bar:said}))[4];assert.equal(t.label,'Shot 5 still, Booth · close: Your move · on hold');assert.match(t.cls,/\bis-held\b/);assert.equal((words(t.html).match(/on hold/gi)||[]).length,1);assert.match(words(t.html),/Booth · close Your move On hold$/);}
 // The intake tag and the frame with no stages are the page's own and are untouched.
 {const frame=renderToStaticMarkup(jsx(R.RailFrame,{id:jsx('span',{children:'Sample B'}),children:jsx('span',{className:'lg-tag is-care',children:'Evidence intake · no production approvals'})}));assert.match(frame,/^<header class="lg-top"><nav class="lg-rail lg-glass lg-over-media lg-rv-plain" aria-label="Production stages">/);assert.doesNotMatch(frame,/lg-rail--bar|lg-seg|lg-tile/);}
 done.push('the commercial switch, the waiting pill, the side of the rail, the line map with every step, the test tag, holds in words and the intake frame are kept');}

// 9. WITH NO BAR THE RAIL DRAWS AS IT DID. Anything that is not a readable bar value is no bar.
{const before=render({...base,selectedId:'s4:reference'});assert.match(before,/^<header class="lg-top"><nav class="lg-rail lg-glass lg-over-media" aria-label="Production stages">/);assert.match(before,/class="lg-rail-open"/);assert.equal((before.match(/<div class="lg-shot[ "]/g)||[]).length,8);assert.doesNotMatch(before,/lg-rail--bar|lg-seg|lg-tile|lg-figs|lg-rail-map/);
 for(const nothing of [undefined,null,7,'bar',[],{},{segments:[]},{segments:'all'},{segments:[{key:'stills'}]},{segments:[{key:'stills',label:'Stills',step_ids:[],first_step:'x'}]},{tiles:bar.tiles}])assert.equal(render({...base,selectedId:'s4:reference',bar:nothing,figures,fileUrl,delivery:'Saved here'}),before,JSON.stringify(nothing));
 // What is read from a bar value is read field by field: an odd key, a missing list or a tile with no step never throws and never draws a broken button.
 const rough={segments:[...bar.segments,{key:'stills',label:'Again',step_ids:['s1:reference'],first_step:'s1:reference'},{key:'extra',label:'Extra',step_ids:['music'],first_step:'nowhere',words:7,your_move:'yes'},null,'x'],tiles:{stills:[{shot_id:'s1'},{step_id:'s1:reference'},null,...bar.tiles.stills],drafts:'none'}};
 const read=R.readBar(rough);assert.deepEqual(read.segments.map(s=>s.key),[...bar.segments.map(s=>s.key),'extra']);assert.deepEqual([read.segments.at(-1).first_step,read.segments.at(-1).words,read.segments.at(-1).your_move,read.segments.at(-1).total],['music','',false,null]);assert.equal(read.tiles.stills.length,8);assert.deepEqual(read.tiles.drafts,[]);
 assert.ok(segs(drawn({bar:rough})).at(-1).label.startsWith('Extra: '));
 // A step named like something every object carries is still only a name: nothing is looked up past the bar's own records.
 {const odd=structuredClone(bar);odd.segments.push({key:'odd',label:'Odd',step_ids:['constructor'],first_step:'constructor',total:1,approved:0,locked:1,words:'Locked',your_move:false});odd.tiles.stills[6]={...odd.tiles.stills[6],step_id:'constructor',look:'locked',asset_id:'constructor',mime:'image/png'};
  const h=drawn({bar:odd,selectedId:'constructor',held:{}});assert.equal(segs(h).at(-1).label,'Odd: Locked');assert.doesNotMatch(h,/function|\[native code\]|\[object/);assert.match(tiles(drawn({bar:odd}))[6].html,/<img src="\/api\/production-line\?project_id=sample-a&amp;asset_id=constructor"/);}
 done.push('with no bar, or with anything that cannot be read as one, the rail is exactly the rail of the release before');}

// 10. TEXT IS TEXT. A shot's name, a stage's words and the delivery line are drawn as plain text, and nothing in the bar is built from markup.
{const X='<img src=x onerror=alert(1)>',hostile=structuredClone(bar);hostile.tiles.stills[3].name=X;hostile.tiles.stills[3].state_words=X;hostile.segments[1].words=X;hostile.segments[1].label='Stills'+X;
 const h=drawn({bar:hostile,delivery:X,figures:{next_opens:{label:X,cost:null,step_id:'s4:reference'}}});assert.doesNotMatch(h,/<img src=x/);assert.ok(h.includes('&lt;img src=x onerror=alert(1)&gt;'));
 // A character that draws nothing or turns the words around is never passed through.
 const turned=structuredClone(bar);turned.tiles.stills[3].name='Coffee‮ pour\u0000';assert.doesNotMatch(drawn({bar:turned}),/[‮\u0000]/);
 for(const file of ['stage-rail.tsx'])assert.doesNotMatch(fs.readFileSync(app(file),'utf8'),/dangerouslySetInnerHTML|innerHTML|console\.|, not /,file);
 done.push('names, counts and the delivery line are plain text');}

// 11. THE STYLESHEET. Scoped to the shell, nothing under 12px, green in one rule and white outlines in two.
{const css=fs.readFileSync(app('rail.css'),'utf8').replace(/\/\*[\s\S]*?\*\//g,''),rules=[...css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(x=>[x[1].trim(),x[2]]);assert.ok(rules.length>40);
 for(const [selector] of rules)for(const one of selector.split(/,(?![^(]*\))/))assert.match(one.trim(),/^\.line-app\.line-refined\.lg(?:\.lg--review)?(?:\[data-lg-said\]|:not\(\[data-lg-said\]\))? /,'A rule that is not scoped to the shell: '+one);
 for(const [selector,body] of rules){const size=/(?:^|;)\s*font-size:\s*([\d.]+)px/.exec(body);if(size)assert.ok(Number(size[1])>=12,selector);assert.doesNotMatch(body,/font-size:\s*(?:\.\d|[\d.]+(?:em|rem|%))/,selector);}
 // The size tokens it uses are 12px and up in glass.css.
 {const glass=fs.readFileSync(app('glass.css'),'utf8');for(const token of new Set([...css.matchAll(/font-size:var\((--lg-t-[a-z]+)\)/g)].map(x=>x[1])))assert.ok(Number(new RegExp(token+':(\\d+)px').exec(glass)[1])>=12,token);}
 // Components set --lg-bg and --lg-sh on a control and never its background or box-shadow, so hover and focus keep working.
 for(const [selector,body] of rules)if(/\.lg-(seg|tile|rail-map)(?![-\w])[^ ]*$/.test(selector.split(',')[0]))assert.doesNotMatch(body,/(?:^|;)\s*(?:background|box-shadow)\s*:/,selector);
 const using=token=>rules.filter(([,body])=>body.includes(token)).map(([selector])=>selector.replace(/\.line-app\.line-refined\.lg /g,''));
 // On a phone with the relay down the copy of the line map in the rail gives way, and only on the review screen, where the decision bar carries it.
 assert.match(css,/@container lg-rail \(max-width:520px\)\{[^@]*\.line-app\.line-refined\.lg\.lg--review \.lg-rail--bar:has\(\.lg-relay\.is-down\) \.lg-rail-map\{display:none\}/);assert.equal((css.match(/\.lg-rail-map\{display:none\}/g)||[]).length,1);
 assert.match(fs.readFileSync(app('decision-bar.tsx'),'utf8'),/className="lg-ibtn lg-ibtn--ring lg-ibtn--lg lg-only-phone" aria-label=\{'Line map\. '/,'The decision bar still carries the line map on a phone');
 assert.deepEqual(using('--lg-ok'),['.lg-seg-fill>i'],'Green is the approved part of a fill and nothing else in this file');
 assert.deepEqual(using('var(--lg-you)'),['.lg-seg.is-yours','.lg-tile.is-viewed'],'The white outline is on a stage that waits on him and on the tile he is on');
 assert.match(css,/\.lg-seg\.is-skipped \.lg-seg-w\{color:var\(--lg-care\)\}/);
 // On the lens every word is in the full ink: amber and secondary text are for a stage at rest.
 assert.match(css,/\.lg-seg\.is-viewed :is\(\.lg-seg-t,\.lg-seg-w,\.lg-seg-h\)\{color:var\(--lg-ink\)\}/);assert.ok(css.indexOf('.lg-seg.is-viewed :is(.lg-seg-t,.lg-seg-w,.lg-seg-h)')>css.indexOf('.lg-seg.is-skipped .lg-seg-w{'),'The lens rule comes after the amber one, so it wins on the stage he is in');assert.match(css,/\.lg-tile\.is-viewed :is\(\.lg-tile-s,\.lg-tile-h\)\{color:var\(--lg-ink\)\}/);
 assert.match(css,/\.lg-figs-p\{white-space:nowrap\}/);
 // On a phone the figures are one line, the credits: how often a stage passed first time and what an approval opens are left out there, each under a class of
 // its own, and a figure with no room on the line is left out whole. A short phone gives the tile row back to the film.
 {const phone=/@container lg-rail \(max-width:520px\)\{([^@]*)\}\s*(?:@|$)/.exec(css)?.[1]||'',h=drawn({figures:{...figures,first_pass:[{key:'stills',decided:4,approved_first:3}]}});
  assert.match(h,/<span class="lg-figs-i lg-figs-f">Passed first time: /);assert.equal((h.match(/lg-figs-f/g)||[]).length,1);
  assert.match(phone,/\.lg-figs>\.lg-figs-i\{max-height:1\.5em;overflow:hidden\}/);assert.match(phone,/:is\(\.lg-figs-f,\.lg-figs-n\)\{display:none\}/);assert.match(css,/\.lg-figs\{[^}]*line-height:1\.5[;}]/,'One line of the figures is 1.5em, which is what the phone rule keeps');
  assert.match(phone,/\.lg:not\(\[data-lg-said\]\) \.lg-figs:has\(\.lg-figs-d\.is-care\)>\.lg-figs-i\{display:none\}/,'A caution said up here takes the place of the credits on a phone');
  assert.match(css,/@media \(max-width:850px\) and \(max-height:620px\)\{\s*\.line-app\.line-refined\.lg \.lg-tiles\{display:none\}\s*\}/);assert.equal((css.match(/\.lg-tiles\{display:none\}/g)||[]).length,1,'The tile row is hidden nowhere else');}
 assert.match(css,/\.lg-figs-r\{[^}]*margin-left:auto\}/);
 // stage-rail.tsx brings the stylesheet in itself, so every page that draws the rail has it.
 assert.match(fs.readFileSync(app('stage-rail.tsx'),'utf8'),/^import '\.\/rail\.css';$/m);
 done.push('rail.css is scoped to the shell, draws nothing under 12px, uses green in one rule and the white outline in two');}

// Pages to look at, written only when asked for.
if(process.env.TSDPL_BAR_OUT){
 const out=path.resolve(process.env.TSDPL_BAR_OUT);fs.mkdirSync(out,{recursive:true});
 const links=['app/globals.css','app/production-line/review.css','app/production-line/glass.css','app/production-line/rail.css','app/production-line/account-meter.css'].map(f=>'<link rel="stylesheet" href="file://'+path.join(root,f)+'">').join('');
 const art=n=>fs.existsSync(path.join(out,'pictures','shot-'+n+'.png'))?'<img class="lg-media" src="'+path.join(out,'pictures','shot-'+n+'.png')+'" alt="">':'<svg class="lg-media" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><rect width="1600" height="900" fill="#bcdaf6"/><rect x="160" y="170" width="1040" height="560" fill="#f7f1e4"/><rect x="380" y="250" width="600" height="110" rx="8" fill="#b3261e"/></svg>';
 const side='<span class="lg-relay" role="status"><span class="lg-relay-t">Relay on this Mac<span class="lg-word"> · carried 4 s ago</span></span></span><button type="button" class="lg-meterchip"><svg class="lg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/></svg><span class="lg-word">Accounts</span></button><button type="button" class="lg-ibtn lg-rail-tools" aria-label="Tools"><svg class="lg-icon" style="width:20px;height:20px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg></button>';
 const page=(name,props,{shot=4,title='Shot 4 · Still',sub='Coffee · pour',line='This still <b>2.75 HF</b> → approving opens <b>480p draft · 12 HF</b>'}={})=>{
  const rail=render({...base,onTools(){},home:'/production-line/inbox',id:jsx('span',{className:'lg-switch lg-rv-switch',children:[jsx('span',{className:'lg-rv-name',children:'Sample A'},'n'),jsx('svg',{className:'lg-icon lg-switch-c',style:{width:16,height:16},viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:2,children:jsx('path',{d:'M6 9l6 6 6-6'})},'c')]}),side:jsx('span',{className:'lg-bar-side-slot'}),...props}).replace('<span class="lg-bar-side-slot"></span>',side);
  const body=rail+'<main class="lg-review"><section class="lg-stage"><div class="lg-fit"><div class="lg-fitbox"><figure class="lg-frame">'+art(shot)+'</figure><p class="lg-caption"><span class="lg-mono">diner_s0'+shot+'_still_v1.png</span><span>1920 × 1080 · 2.1 MB</span></p></div></div></section><aside class="lg-context"><div><div class="lg-titleline"><h1 class="lg-title">'+title+'</h1><span class="lg-tag">v1</span></div><p class="lg-sub">'+sub+'</p><p class="lg-placed">Placed by the relay for the Sample A session · 4 min ago</p></div></aside><div class="lg-bottom"><div class="lg-rv-stack"><div class="lg-bar lg-glass" role="group" aria-label="Your decision"><p class="lg-bar-line">'+line+'</p><div class="lg-bar-row"><button type="button" class="lg-btn"><span class="lg-btn-t"><span>Request changes</span><span class="lg-btn-2">tap the picture to pin</span></span></button><button type="button" class="lg-btn lg-btn--primary"><span class="lg-btn-t"><span>Approve</span></span></button></div></div></div></div></main>';
  fs.writeFileSync(path.join(out,name+'.html'),'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'+links+'<body style="margin:0;background:#07080a"><div class="line-app line-simple line-refined lg lg--review" style="--lg-ar:1.7778"><div class="lg-ambient" aria-hidden="true"></div>'+body+'</div><script>for(const el of document.querySelectorAll(".lg-segs,.lg-tiles")){const at=el.querySelector("[aria-current]")||el.querySelector(".is-yours,.is-waiting");if(at&&el.scrollWidth>el.clientWidth&&(el.clientWidth<700||at.offsetLeft+at.offsetWidth>el.clientWidth))el.scrollLeft=at.offsetLeft-(el.clientWidth-at.offsetWidth)/2;const over=el.scrollWidth-el.clientWidth;el.dataset.more=over<12?"":(el.scrollLeft>1?"l":"")+(el.scrollLeft<over-1?"r":"");}</script>');
 };
 // Thumbnails for the pages: each stored file of a shot is that shot's picture.
 const pictures=snapshot=>{const shotNo=new Map(snapshot.line.shots.map((s,i)=>[s.id,i+1])),of=new Map(snapshot.line.versions.map(v=>[v.asset_id,shotNo.get(v.node_id.split(':')[0])]));return id=>of.get(id)?path.join(out,'pictures','shot-'+(((of.get(id)-1)%8)+1)+'.png'):null;};
 const pics=pictures(snap),sent='In the session’s folder · 4 s ago';
 page('stills',{bar,figures,fileUrl:pics,selectedId:'s4:reference',delivery:sent});
 page('stills-old',{selectedId:'s4:reference'});
 page('hold',{bar,figures,fileUrl:pics,selectedId:'s4:reference',held:{'s4:reference':'Waiting on the logo',endcard:'Legal is checking the number'}});
 page('drafts',{bar,figures,fileUrl:pics,selectedId:'s3:clip'},{shot:3,title:'Shot 3 · Clip',sub:'Counter · two-shot',line:'This draft <b>12 HF</b> → approving opens <b>1080p final · 48 HF</b>'});
 page('endcard',{bar,figures,fileUrl:pics,selectedId:'endcard',delivery:'Not delivered yet: the relay window is closed'},{shot:8,title:'End card',sub:'',line:'This end card'});
 page('pre',{bar,figures,fileUrl:pics,selectedId:'script'},{shot:1,title:'Script',sub:'Not reviewed here',line:'Nothing to decide here'});
 {const late=morning({final:true}),s=late.snapshot();page('finals',{view:R.railOf(s),bar:R.barOf(s),figures:R.figuresOf(s),fileUrl:pictures(s),selectedId:'s1:clip',delivery:'Read by the session · 12 s ago'},{shot:1,title:'Shot 1 · Clip',sub:'Storefront · dawn',line:'This final <b>48 HF</b>'});}
 {const none=world();none.decide(none.put('script',{}));none.put('scene',{job:job(40,900,'3D Jutsu'),unlocks:[{label:'the animatic',quote:{amount_minor:0,scale:0,unit:'HF'}}]});const s=none.snapshot();page('none-marked',{view:R.railOf(s),bar:R.barOf(s),figures:R.figuresOf(s),fileUrl:pictures(s),selectedId:'scene'},{shot:2,title:'3D scene & camera paths',sub:'',line:'This scene <b>9 HF</b>'});}
 {const some=world();for(const id of ['script','voice'])some.mark(id);some.decide(some.put('scene',{}));some.put('animatic',{});const s=some.snapshot();page('some-marked',{view:R.railOf(s),bar:R.barOf(s),figures:R.figuresOf(s),fileUrl:pictures(s),selectedId:'animatic'},{shot:5,title:'Full animatic',sub:'',line:'This animatic'});}
 {const fresh=world();for(const id of ['script','scene','voice','animatic'])fresh.mark(id);const s=fresh.snapshot();page('nothing-yet',{view:R.railOf(s),bar:R.barOf(s),figures:R.figuresOf(s),fileUrl:pictures(s),selectedId:'s1:reference'},{shot:6,title:'Shot 1 · Still',sub:'Storefront · dawn',line:'Nothing to decide yet'});}
 {const many=world(Array.from({length:14},(_,i)=>({id:'m'+(i+1),title:EIGHT[i%8].title})));for(const id of ['script','scene','voice','animatic'])many.mark(id);for(let i=1;i<=9;i++){const v=many.put('m'+i+':reference',{job:job(60+i,275)});if(i<=6)many.decide(v);}const s=many.snapshot();page('fourteen',{view:R.railOf(s),bar:R.barOf(s),figures:R.figuresOf(s),fileUrl:pictures(s),selectedId:'m8:reference'},{shot:8,title:'Shot 8 · Still',sub:'Logo · end'});}
}
console.log('PASS: the progress bar. '+done.join('; ')+'.');
