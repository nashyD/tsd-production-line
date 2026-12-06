// The home page at /production-line/inbox: what waits on the owner across every commercial. The screen is rendered to strings from
// fixtures, with no browser, and the page itself is asked for on loopback: 200 signed in, and refused signed out exactly as the review
// page is. LOCAL ONLY, and it saves nothing: every request here is a read, or a typed balance the server refuses before anything is
// saved. `--pure` runs the fixtures alone, with no server.
// Set TSDPL_INBOX_OUT to a folder and the suite also writes what it rendered as plain HTML pages, with the real stylesheets linked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {importTs as loadTs} from '../scripts/production-line/load-ts.mjs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {jsx} from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import {importTs,tsModuleUrl} from '../scripts/production-line/load-ts.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),app=name=>path.join(root,'app/production-line',name),lib=name=>importTs(path.join(root,'lib/production-line',name));
// A .tsx file is compiled here; its .ts imports go through the repository's own loader, and packages resolve from node_modules.
const compiledTsx=new Map();
function tsxUrl(file){
 file=path.resolve(file);if(compiledTsx.has(file))return compiledTsx.get(file);
 const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const linked=out.replace(/^import\s+['"][^'"]+\.css['"];?\s*$/mg,'').replace(/^((?:import|export)\s+(?:[^;'"]*?\sfrom\s+)?)(['"])([^'"]+)\2/mg,(_,keyword,quote,spec)=>{
  if(!spec.startsWith('.'))return keyword+JSON.stringify(import.meta.resolve(spec));
  const target=[spec+'.tsx',spec+'.ts',spec].map(s=>path.resolve(path.dirname(file),s)).find(f=>fs.existsSync(f)&&fs.statSync(f).isFile());assert.ok(target,'Cannot resolve '+spec+' from '+file);
  return keyword+JSON.stringify(target.endsWith('.tsx')?tsxUrl(target):tsModuleUrl(target));});
 const url='data:text/javascript;base64,'+Buffer.from(linked).toString('base64');compiledTsx.set(file,url);return url;
}
const I=await import(tsxUrl(app('inbox/inbox-client.tsx'))),S=await import(tsxUrl(app('inbox/accounts-sheet.tsx'))),H=await loadTs(app('inbox/handoff-ready.ts')),F=await loadTs(app('folder-access.ts')),plans=await lib('import-plan.ts'),accounts=await lib('accounts.ts'),pending=await lib('pending-save.ts'),{PROJECT_POLICY,eventIdAllowed,ONE_ANIMATIC_WORDS}=await lib('rollout.ts');
const noActions={openAccounts(){},closeAccounts(){},saved(){}};
const render=state=>renderToStaticMarkup(jsx(I.InboxScreen,{state:{overview:null,now:0,problem:'',checked:null,beats:{},...state},actions:noActions}));
const words=html=>html.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/&nbsp;| /g,' ').replace(/\s+/g,' ').trim();
const T0=Date.parse('2026-10-08T18:00:00.000Z'),iso=ms=>new Date(ms).toISOString(),MIN=60000,DAY=86400000;
let serial=0;const uuid=()=>'00000000-0000-4000-8000-'+String(++serial).padStart(12,'0');
const cells=(...looks)=>looks,rail=(lead,shots,tail)=>[...['script','scene','voice','animatic'].map((id,i)=>({id,look:lead[i]})),...shots.flatMap((pair,i)=>[{id:'s'+(i+1)+':reference',look:pair[0]},{id:'s'+(i+1)+':clip',look:pair[1]}]),...['music','endcard','final'].map((id,i)=>({id,look:tail[i]}))];
const A='approved',W='waiting_on_you',P='with_producer',L='locked';

// SEVERAL COMMERCIALS, as the overview read gives them: two in review with things waiting, one in review with nothing, one at
// evidence intake and one closed.
const sampleAWaiting=[{step_id:'s2:reference',title:'Counter, two-shot · photographic reference',version_id:uuid(),number:3,tier:null,since:iso(T0-4*MIN)},{step_id:'s6:reference',title:'Door close · photographic reference',version_id:uuid(),number:1,tier:null,since:iso(T0-21*MIN)},{step_id:'endcard',title:'End card',version_id:uuid(),number:2,tier:null,since:iso(T0-38*MIN)}];
const sampleBWaiting=[{step_id:'s3:clip',title:'Kitchen, morning · native clip',version_id:uuid(),number:2,tier:'draft',since:iso(T0-9*MIN)},{step_id:'s1:reference',title:'Front porch · photographic reference',version_id:uuid(),number:2,tier:null,since:iso(T0-16*MIN)}];
const readings=[{account_id:'studio',credits:{amount_minor:219975,scale:2},plan:'Ultra',observed_at:iso(T0-12*MIN),reported_by:'session:sample-a',source:'balance_read'},{account_id:'main',credits:{amount_minor:245,scale:2},observed_at:iso(T0-60*MIN),reported_by:'session:cove',source:'balance_read'},{account_id:'mcp',credits:{amount_minor:41800,scale:2},observed_at:iso(T0-3*DAY),reported_by:'owner',source:'typed'}];
const several={server_time:iso(T0),unverified:true,account_readings:readings,commercials:[
 {project_id:'pilot',title:'Dr. Reed · Fourth concept',stage:'review',waiting:[],waiting_count:0,shots_done:0,shots_total:0,with_producer:1,rail:rail(cells(P,L,L,L),[],cells(L,L,L)),poster:null,holds:0},
 {project_id:'cove',title:'Sample B commercial',stage:'review',waiting:sampleBWaiting,waiting_count:2,shots_done:0,shots_total:6,with_producer:2,rail:rail(cells(A,A,A,A),[[W,L],[P,L],[A,W],[P,L],[L,L],[L,L]],cells(L,L,L)),poster:{version_id:uuid(),asset_id:uuid(),mime:'video/mp4'},holds:1},
 {project_id:'sample-a',title:'Sample A',stage:'review',waiting:sampleAWaiting,waiting_count:3,shots_done:3,shots_total:8,with_producer:2,rail:rail(cells(A,'not_reviewed_here',A,A),[[A,A],[W,L],[A,A],[A,A],[A,'draft_approved'],[W,L],['changes_requested',L],[P,L]],cells(P,W,L)),poster:{version_id:uuid(),asset_id:uuid(),mime:'image/png'},holds:0,relay:{last_seen:iso(T0-40000),last_carried:iso(T0-5*MIN)}},
 {project_id:'intake-one',title:'A commercial at intake',stage:'intake',waiting:[],waiting_count:0,shots_done:0,shots_total:0,with_producer:0,rail:[],poster:null,holds:0},
 {project_id:'closed-one',title:'A closed commercial',stage:'disabled'},
]};
const overview=I.readOverview(several);assert.ok(overview);assert.equal(overview.commercials.length,5);assert.equal(overview.unverified,true);
const view=I.inboxView(overview,T0),html=render({overview,now:T0}),said=words(html);
// Only the named current version is flagged; a quoted or missing flag creates no framing claim.
{const read=flag=>I.readOverview({...several,commercials:[{...several.commercials[2],waiting:sampleAWaiting.map((row,i)=>i===0?{...row,framing_exception:flag}:row)}]});
 const flagged=read(true),card=I.inboxView(flagged,T0).cards[0];assert.match(card.rows[0].sub,/^Framing exception · tighter than the guide/);assert.doesNotMatch(card.rows[1].sub,/Framing exception/);assert.equal(card.rows[0].href,view.cards[0].rows[0].href);assert.equal(I.inboxView(flagged,T0).count,3);
 assert.equal((words(render({overview:flagged,now:T0})).match(/Framing exception/g)||[]).length,1);for(const flag of [undefined,false,'true'])assert.doesNotMatch(I.inboxView(read(flag),T0).cards[0].rows[0].sub,/Framing exception/);}
// The headline counts every waiting thing, and says how long the oldest has waited. With more than one commercial waiting it says which one holds it.
assert.equal(view.count,5);assert.match(html,/<h1 class="lg-h1">5 things wait on you<\/h1><p class="lg-lede">The oldest has waited 38 min, in Sample A\.<\/p>/);assert.equal(view.tab,'(5) Waiting on you · TSD Production Line');
assert.equal(I.inboxView(I.readOverview({...several,commercials:[several.commercials[2],several.commercials[0]]}),T0).lede,'The oldest has waited 38 min.','one commercial waiting needs no name');
assert.equal(I.inboxView(I.readOverview({...several,commercials:[several.commercials[1],{...several.commercials[2],waiting:[sampleAWaiting[0]],waiting_count:1}]}),T0).lede,'The oldest has waited 16 min, in Sample B commercial.');
// One card per commercial in review: the one that has waited longest first, the one with nothing waiting last.
assert.deepEqual(view.cards.map(card=>[card.project_id,card.count]),[['sample-a',3],['cove',2],['pilot',0]]);assert.equal((html.match(/<article class="lg-wcard">/g)||[]).length,3);
assert.match(said,/Sample A 3 waiting 3 of 8 shots done · 2 with the producer Relay seen less than a minute ago Shot 2 · Reference · v3 Counter, two-shot · photographic reference 4 min Shot 6 · Reference · v1 Door close · photographic reference 21 min End card · v2 38 min/);
assert.match(said,/Sample B commercial 2 waiting 0 of 6 shots done · 2 with the producer Open its relay window 1 hold on sessions Shot 3 · Clip · 480p draft Kitchen, morning · native clip 9 min Shot 1 · Reference · v2 Front porch · photographic reference 16 min/);
assert.match(said,/Dr\. Reed · Fourth concept Nothing waiting 1 with the producer Open its relay window Nothing waits on you here\. Next from the producer: Script\./);
assert.match(html,/<span class="lg-waitpill" aria-label="3 waiting on you">3<span class="lg-only-desk">\u00a0waiting<\/span><\/span>/);assert.match(html,/<span class="lg-waitpill is-zero lg-only-desk">Nothing waiting<\/span>/);
// Every waiting row is a link to that exact step and version on the review page, and nothing else is in the address.
{const links=[...html.matchAll(/<a class="lg-wrow" href="([^"]+)"/g)].map(m=>m[1].replaceAll('&amp;','&')),want=[...sampleAWaiting.map(w=>['sample-a',w]),...sampleBWaiting.map(w=>['cove',w])];
 assert.equal(links.length,5);
 for(const [i,[project,w]] of want.entries()){const u=new URL(links[i],'http://127.0.0.1');assert.equal(u.pathname,'/production-line');assert.deepEqual([...u.searchParams.keys()],['project_id','step','v']);assert.deepEqual([u.searchParams.get('project_id'),u.searchParams.get('step'),u.searchParams.get('v')],[project,w.step_id,w.version_id]);assert.deepEqual(pending.readAddress({step:u.searchParams.get('step'),v:u.searchParams.get('v')}),{step:w.step_id,version:w.version_id});}
 for(const card of view.cards)for(const row of card.rows){assert.match(row.href,/[?&]step=/);assert.match(row.href,/[?&]v=[0-9a-f-]{36}$/);}
 // Every other way into a commercial names the commercial alone: its name, "more waiting", "Open it to check", the set-up row and the quiet rows. The review page then
 // opens on the first step that waits on him there, which is its own rule and is held to in the screen suite.
 const bare=[...view.cards.map(card=>card.href),...view.quiet.map(row=>row.href)];assert.equal(bare.length,5);for(const href of bare)assert.match(href,/^\/production-line\?project_id=[A-Za-z0-9_-]+$/);
 assert.deepEqual([...html.matchAll(/<a class="inbox-open" href="([^"]+)"/g)].map(m=>m[1]),view.cards.map(card=>card.href));
 const client=fs.readFileSync(app('inbox/inbox-client.tsx'),'utf8');for(const row of ['{card.more>0&&<a className="lg-wrow" href={card.href}>','{card.unread&&<a className="lg-wrow inbox-check is-care" href={card.href}>','{card.count===0&&card.setup&&<a className="lg-wrow inbox-check" href={card.href}>','<a className="lg-rowlink" href={c.href}>'])assert.ok(client.includes(row),row);}
// The waiting row retains its shot title alongside what the session reported: its job cost and what approving it opens.
// Each is the Site's own words with its own unit. Either can be missing, and then nothing stands in for it.
{const sampleA=several.commercials[2],withFigures=(more,i=0)=>I.inboxView(I.readOverview({...several,commercials:[{...sampleA,waiting:sampleA.waiting.map((w,n)=>n===i?{...w,...more}:w)}]}),T0).cards[0].rows[i];
 assert.equal(withFigures({cost:'2.75 HF',opens:'12 HF'}).sub,'Counter, two-shot · photographic reference · 2.75 HF · opens 12 HF');assert.equal(withFigures({cost:'2.75 HF'}).sub,'Counter, two-shot · photographic reference · 2.75 HF');assert.equal(withFigures({opens:'48 HF'}).sub,'Counter, two-shot · photographic reference · opens 48 HF');
 // With neither, the row says what the step is, as before. A step whose title only repeats its name has no second line.
 assert.equal(withFigures({}).sub,'Counter, two-shot · photographic reference');assert.equal(withFigures({},2).sub,'');assert.equal(withFigures({cost:'2 HF'},2).sub,'2 HF');
 for(const none of [{cost:'',opens:'  '},{cost:7,opens:{amount:1}},{cost:null,opens:undefined},{cost:[],opens:true}])assert.equal(withFigures(none).sub,'Counter, two-shot · photographic reference',JSON.stringify(none));
 // The read keeps a key only when it is a figure with its unit, as the Site writes one. Anything else is left out whole: a cost is never cut short,
 // never printed without its unit, and never markup.
 const kept=I.readOverview({...several,commercials:[{...sampleA,waiting:[{...sampleA.waiting[0],cost:'2.75 HF',opens:'12 HF'},{...sampleA.waiting[1],cost:'9'.repeat(90)+' HF',opens:'1,250.5 HF'},{...sampleA.waiting[2],cost:'',opens:5}]}]}).commercials[0].waiting;
 assert.deepEqual([kept[0].cost,kept[0].opens],['2.75 HF','12 HF']);assert.ok(!('cost' in kept[1]),'a figure too long to be one is left out and never cut');assert.equal(kept[1].opens,'1,250.5 HF');assert.ok(!('cost' in kept[2])&&!('opens' in kept[2]));
 for(const odd of ['2.75','HF','2.75HF','about 3 HF','2.75 hf','-2 HF','2.75 HF ','<b>9 HF</b>','9 HF<img src=x onerror=alert(1)>','2.75 HF\n12 HF','1e3 HF','2.75 HF · opens 12 HF']){const row=withFigures({cost:odd,opens:odd});assert.equal(row.sub,'Counter, two-shot · photographic reference',JSON.stringify(odd));}
 assert.equal(withFigures({cost:'0 HF',opens:'0.5 CREDITS_2'}).sub,'Counter, two-shot · photographic reference · 0 HF · opens 0.5 CREDITS_2');
 const shown=render({overview:I.readOverview({...several,commercials:[{...sampleA,waiting:[{...sampleA.waiting[0],cost:'2.75 HF',opens:'12 HF'},{...sampleA.waiting[1],cost:'<b>9 HF</b>',opens:'<img src=x onerror=alert(1)>'},sampleA.waiting[2]]}]}),now:T0});
 assert.match(shown,/<span class="lg-wrow-n">Shot 2 · Reference · v3<\/span><span class="lg-wrow-s">Counter, two-shot · photographic reference · 2\.75 HF · opens 12 HF<\/span><\/span><span class="lg-wrow-age">4 min<\/span>/);
 assert.doesNotMatch(shown,/9 HF|img src=x/);assert.match(words(shown),/Shot 2 · Reference · v3 Counter, two-shot · photographic reference · 2\.75 HF · opens 12 HF 4 min Shot 6 · Reference · v1 Door close · photographic reference 21 min/);}
// THE FIGURES THE BAR SHOWS, in one line for each commercial: credits spent, kept and sent back, and how many decided files passed first time once three have been
// decided. They come ready from the read. A figure that is not known is left out, and one that came to nothing is said in words and never as a zero.
{const hf=(minor,scale=2)=>({amount_minor:minor,scale}),sampleA=several.commercials[2],pass=(decided,approved_first,key='stills')=>({key,decided,approved_first});
 const figures={credits:{spent:hf(2750),kept:hf(2200),sent_back:hf(550),at_risk:hf(0)},first_pass:[pass(6,4),pass(2,1,'drafts')],next_opens:{label:'480p draft',cost:hf(1200)}};
 const card=more=>I.inboxView(I.readOverview({...several,commercials:[{...sampleA,...more}]}),T0).cards[0],line=more=>card({figures:{...figures,...more}}).figures;
 assert.equal(card({figures}).figures,'Spent 27.5 HF · kept 22 · sent back 5.5 · 5 of 8 passed first time');
 // The rate is said from three decided files on, and counted across every stage.
 assert.equal(line({first_pass:[pass(2,2)]}),'Spent 27.5 HF · kept 22 · sent back 5.5');assert.equal(line({first_pass:[pass(2,2),pass(1,0,'drafts')]}),'Spent 27.5 HF · kept 22 · sent back 5.5 · 2 of 3 passed first time');assert.equal(line({first_pass:[]}),'Spent 27.5 HF · kept 22 · sent back 5.5');
 assert.equal(line({credits:null,first_pass:[pass(4,0)]}),'none of 4 passed first time');assert.equal(line({credits:null}),'5 of 8 passed first time');
 // A figure the read does not give is left out. One that came to nothing is said as none, since nothing kept and nothing sent back are both worth knowing.
 assert.equal(line({credits:{spent:hf(2750),sent_back:hf(550)}}),'Spent 27.5 HF · sent back 5.5 · 5 of 8 passed first time');assert.equal(line({credits:{spent:hf(2750)},first_pass:[]}),'Spent 27.5 HF');
 assert.equal(line({credits:{spent:hf(2750),kept:hf(0),sent_back:hf(0,0)},first_pass:[]}),'Spent 27.5 HF · kept none · none sent back');
 // With no spend on record there is no credits figure at all, and never a zero.
 assert.equal(line({credits:{spent:hf(0),kept:hf(0),sent_back:hf(0)},first_pass:[]}),'');assert.equal(line({credits:{kept:hf(2200),sent_back:hf(550)},first_pass:[]}),'');
 assert.equal(line({credits:{spent:hf(125050),kept:hf(1250000,3),sent_back:hf(5,0)},first_pass:[]}),'Spent 1250.5 HF · kept 1250 · sent back 5','The amount as stored, written as the bar of the review page writes it');
 // Whatever else the read carries shows nothing and never throws.
 for(const junk of [undefined,null,'x',7,[],{},{credits:'x'},{credits:{spent:'27.5 HF'}},{credits:{spent:{amount_minor:-5,scale:0}}},{credits:{spent:{amount_minor:2.5,scale:0}}},{credits:{spent:{amount_minor:5,scale:9}}},{first_pass:'x'},{first_pass:[null,{decided:'3',approved_first:1},{decided:3,approved_first:5},{decided:-3,approved_first:-4}]}])assert.equal(card({figures:junk}).figures,'',JSON.stringify(junk));
 assert.equal(card({}).figures,'');for(const text of [card({figures}).figures,line({credits:null,first_pass:[pass(4,0)]}),line({credits:{spent:hf(2750),kept:hf(0),sent_back:hf(0)},first_pass:[]})])assert.doesNotMatch(text,/(^|[^\d.,])0+([.,]0+)?(?![\d.,])/,text);
 // On the card it is one line under the shot count. A card with no figures has no such line.
 const shown=render({overview:I.readOverview({...several,commercials:[{...sampleA,figures}]}),now:T0});
 assert.match(shown,/<p class="lg-wcard-s">3 of 8 shots done · 2 with the producer<\/p><p class="inbox-figs">Spent 27\.5 HF · kept 22 · sent back 5\.5 · 5 of 8 passed first time<\/p>/);assert.doesNotMatch(html,/inbox-figs/);
 assert.equal(card({figures,unread:true}).figures,'','Nothing is said of a commercial that could not be read');

 // WHERE THE NEWEST DECISION HAS GOT TO, beside the relay of that commercial: saved, in the session's folder, read by the session, or not delivered because the relay
 // window is closed. The read gives the step, what was decided and how far it has got; the words are the review page's own.
 const decided=(more={})=>({step_id:'s7:reference',decision:'changes_requested',at:iso(T0-4*MIN),session:true,carried:false,carried_at:null,seen_at:null,unsure:false,...more}),said=(last,more={})=>card({last_decision:last,...more}).delivery;
 assert.deepEqual(said(decided()),{text:'Shot 7 · Reference sent back · Saved here',care:false},'The relay was heard 40 s ago and has not carried it yet');
 assert.deepEqual(said(decided({carried:true,carried_at:iso(T0-4000)})),{text:'Shot 7 · Reference sent back · In the session’s folder · 4 s ago',care:false});
 assert.deepEqual(said(decided({carried:true,seen_at:iso(T0-12000)})),{text:'Shot 7 · Reference sent back · Read by the session · 12 s ago',care:false});
 assert.deepEqual(said(decided({step_id:'s1:clip',decision:'approved',carried:true})),{text:'Shot 1 · Clip approved · In the session’s folder',care:false});assert.equal(said(decided({step_id:'endcard',decision:'approved'})).text,'End card approved · Saved here');
 // The relay window is closed, or was never opened for this commercial: said as a caution, right beside the link that opens it.
 for(const relay of [null,{last_seen:iso(T0-9*MIN),last_carried:null}])assert.deepEqual(said(decided(),{relay}),{text:'Shot 7 · Reference sent back · Not delivered yet: the relay window is closed',care:true},JSON.stringify(relay));
 // Once it is in the folder it stays there. With the relay window closed since and nothing read, the card says all three, and that is no caution.
 assert.deepEqual(said(decided({carried:true,carried_at:iso(T0-3*MIN)}),{relay:null}),{text:'Shot 7 · Reference sent back · In the session’s folder · not read yet · the relay window is closed',care:false});
 assert.equal(said(decided({carried:true,carried_at:iso(T0-3*MIN)})).text,'Shot 7 · Reference sent back · In the session’s folder · 3 min ago','With the relay running the session can still read it');assert.equal(said(decided({carried:true,seen_at:iso(T0-12000)}),{relay:null}).text,'Shot 7 · Reference sent back · Read by the session · 12 s ago');
 // On a Site that sends this line a relay not seen for 60 seconds is closed, and one seen inside them is not.
 assert.equal(said(decided(),{relay:{last_seen:iso(T0-60000),last_carried:null}}).care,false);assert.equal(said(decided(),{relay:{last_seen:iso(T0-61000),last_carried:null}}).care,true);
 // A file he placed himself has no session waiting on it and is never called undelivered. Once the Site was told a session's folder holds the decision, or that a session read it, that is said.
 assert.equal(said(decided({session:false}),{relay:null}).text,'Shot 7 · Reference sent back · Saved here');assert.equal(said(decided({session:false,carried:true,carried_at:iso(T0-4000)}),{relay:null}).text,'Shot 7 · Reference sent back · In the session’s folder · 4 s ago');assert.equal(said(decided({session:false,carried:true,seen_at:iso(T0-12000)})).text,'Shot 7 · Reference sent back · Read by the session · 12 s ago');
 // A read that does not show the decision was left behind calls it undelivered only when no relay has asked since it was saved, four minutes ago: the Site has
 // heard from no relay at all, or last heard from one before the decision. A relay that asked after it and is closed now may have carried it.
 for(const relay of [null,{last_seen:iso(T0-9*MIN),last_carried:null},{last_seen:iso(T0-4*MIN-26000),last_carried:null}])assert.deepEqual(said(decided({unsure:true}),{relay}),{text:'Shot 7 · Reference sent back · Not delivered yet: the relay window is closed',care:true},JSON.stringify(relay));
 for(const relay of [{last_seen:iso(T0-4*MIN-24000),last_carried:null},{last_seen:iso(T0-3*MIN),last_carried:null},{last_seen:iso(T0-9*MIN),last_carried:iso(T0-2*MIN)}])assert.deepEqual(said(decided({unsure:true}),{relay}),{text:'Shot 7 · Reference sent back · Saved here',care:false},JSON.stringify(relay));
 {const {unsure:_left,...plain}=decided();void _left;assert.equal(said(plain,{relay:{last_seen:iso(T0-3*MIN),last_carried:null}}).text,'Shot 7 · Reference sent back · Saved here','A read that does not say is taken as not shown');}
 {const {relay:_gone,...bare}=sampleA;void _gone;assert.equal(I.inboxView(I.readOverview({...several,commercials:[{...bare,last_decision:decided()}]}),T0).cards[0].delivery.text,'Shot 7 · Reference sent back · Saved here');}
 // A relay window running in this same browser is alive whatever the Site has heard.
 assert.equal(I.inboxView(I.readOverview({...several,commercials:[{...sampleA,relay:null,last_decision:decided()}]}),T0,{'sample-a':{moving:true,text:'Relay on this Mac · carried 3 s ago'}}).cards[0].delivery.text,'Shot 7 · Reference sent back · Saved here');
 for(const junk of [undefined,null,'x',[],{},{...decided(),step_id:'<b>x</b>'},{...decided(),decision:'withdrawn'},{...decided(),at:'soon'},{...decided(),session:'yes'}])assert.equal(said(junk),null,JSON.stringify(junk));assert.equal(said(decided(),{unread:true}),null);
 const closed=render({overview:I.readOverview({...several,commercials:[{...sampleA,relay:{last_seen:iso(T0-9*MIN),last_carried:null},last_decision:decided()}]}),now:T0});
 assert.match(closed,/<p class="inbox-line"><span class="inbox-delivery is-care" role="status">Shot 7 · Reference sent back · Not delivered yet: the relay window is closed<\/span><a class="lg-relay inbox-relay is-down" href="\/production-line\/relay\?project_id=sample-a" target="tsdpl-relay-sample-a" aria-label="No relay · last seen 9 min ago\. Open the relay window for Sample A">/);
 assert.match(render({overview:I.readOverview({...several,commercials:[{...sampleA,last_decision:decided({carried:true})}]}),now:T0}),/<span class="inbox-delivery">Shot 7 · Reference sent back · In the session’s folder<\/span>/);assert.doesNotMatch(html,/inbox-delivery/);}
// A COMMERCIAL THAT IS NOT TAKING FILES has nothing with the producer: the Site answers 0 there, and the card neither prints a zero nor names a next step
// from the producer, whatever its bar looks like.
{const fourth=several.commercials[0],closed=I.readOverview({...several,commercials:[{...fourth,with_producer:0,shots_done:0,shots_total:2,rail:rail(cells(P,L,L,L),[[P,L],['changes_requested',L]],cells(L,L,L))}]}),card=I.inboxView(closed,T0).cards[0],out=words(render({overview:closed,now:T0}));
 assert.equal(card.sub,'0 of 2 shots done');assert.equal(card.next,'');assert.doesNotMatch(out,/with the producer|from the producer/);assert.match(out,/Nothing waits on you here\.(?! Next)/);assert.equal(I.inboxView(closed,T0).lede,'');
 // With the same bar and a step that is the producer's move, both are said.
 const open=I.inboxView(I.readOverview({...several,commercials:[{...fourth,with_producer:2,shots_done:0,shots_total:2,rail:rail(cells(P,L,L,L),[[P,L],['changes_requested',L]],cells(L,L,L))}]}),T0).cards[0];assert.equal(open.sub,'0 of 2 shots done · 2 with the producer');assert.equal(open.next,'Script');}
// A COMMERCIAL IN REVIEW WITH NO SHOT LIST takes no file from a session: the gate reads as set-up until the owner and the shot list are saved. Its card says
// that, with one row that opens it, in place of words that would have him wait for files that cannot come.
{const fourth=several.commercials[0],bare={...fourth,with_producer:0,shots_done:0,shots_total:0,rail:rail(cells(L,L,L,L),[],cells(L,L,L))},setup=I.readOverview({...several,commercials:[bare]}),card=I.inboxView(setup,T0).cards[0],out=render({overview:setup,now:T0}),drawn=/<article class="lg-wcard">(.*?)<\/article>/.exec(out)[1];
 assert.equal(card.setup,true);assert.equal(card.sub,'No shot list yet');assert.equal(card.count,0);
 assert.equal(words(drawn),'No frames yet Dr. Reed · Fourth concept Nothing waiting No shot list yet Open its relay window Save the owner and the shot list No file can be placed here until then. Tools, then Settings');
 assert.match(drawn,/<a class="lg-wrow inbox-check" href="\/production-line\?project_id=pilot">/);assert.doesNotMatch(drawn,/Nothing waits on you here|from the producer/);
 // It is not counted as something waiting, and it opens no review.
 assert.equal(I.inboxView(setup,T0).count,0);assert.equal(I.inboxView(setup,T0).button,null);assert.equal(I.inboxView(setup,T0).headline,'Nothing waits on you');
 // With a shot list, or with a step that is the producer's move, the card says what it always said.
 assert.equal(I.inboxView(I.readOverview({...several,commercials:[{...bare,shots_total:2}]}),T0).cards[0].setup,false);assert.equal(I.inboxView(I.readOverview({...several,commercials:[fourth]}),T0).cards[0].setup,false);
 assert.equal(I.inboxView(I.readOverview({...several,commercials:[{...bare,unread:true}]}),T0).cards[0].setup,false,'nothing is said about the set-up of a commercial that could not be read');}
// One primary button, and it opens the thing that has waited longest.
{const button=/<div class="lg-bottom"><div class="lg-bar lg-glass" role="group" aria-label="Start reviewing"><div class="lg-bar-row"><a class="lg-btn lg-btn--primary lg-btn--wide" href="([^"]+)">(.*?)<\/a>/.exec(html);assert.ok(button);assert.equal(words(button[2]),'Review all 5 starts with End card');
 assert.equal(button[1].replaceAll('&amp;','&'),'/production-line?project_id=sample-a&step=endcard&v='+sampleAWaiting[2].version_id);assert.equal((html.match(/lg-btn--primary/g)||[]).length,1);assert.equal(view.first.href,button[1].replaceAll('&amp;','&'));}
// The compact rail: one mark per step in the order of the bar, a locked shot step as a small dot, and no mark that reads as a tick unless he approved it.
{const sampleA=html.slice(html.indexOf('Sample A'),html.indexOf('Sample B commercial')),mini=/<div class="lg-minirail" aria-hidden="true">(.*?)<\/div>/.exec(sampleA)[1];
 assert.deepEqual(view.cards[0].rail.shots.map(pair=>pair.map(cell=>cell.id)),Array.from({length:8},(_,i)=>['s'+(i+1)+':reference','s'+(i+1)+':clip']));
 assert.equal((mini.match(/<span class="lg-mark /g)||[]).length,23);assert.equal((mini.match(/<i><\/i>/g)||[]).length,2);assert.equal((mini.match(/<span class="inbox-group">/g)||[]).length,3);assert.equal((mini.match(/<span class="inbox-shot">/g)||[]).length,8,'One column per shot, its reference over its clip');assert.equal((mini.match(/is-complete/g)||[]).length,10);assert.equal((mini.match(/is-draft/g)||[]).length,1);assert.equal((mini.match(/is-skipped/g)||[]).length,1);assert.equal((mini.match(/is-waiting/g)||[]).length,3);
 assert.match(mini,/<span class="lg-mark is-locked lg-mark--sm"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3\.4" fill="var\(--lg-quiet\)"/);assert.match(mini,/<rect x="6\.6" y="10\.8"/);}
// The poster comes from the private file route of that commercial, by the file's own ID. With no frame the card says so.
assert.match(html,new RegExp('<span class="lg-thumb"><img src="/api/production-line\\?project_id=sample-a&amp;asset_id='+several.commercials[2].poster.asset_id+'" alt="Latest frame from Sample A"'));
assert.match(html,new RegExp('<span class="lg-thumb"><video src="/api/production-line\\?project_id=cove&amp;asset_id='+several.commercials[1].poster.asset_id+'#t=0\\.1" muted="" playsInline="" preload="metadata"'));
assert.match(html,/<span class="lg-thumb lg-thumb--none"><span>No frames yet<\/span><\/span>/);
// A poster that names its version alone cannot be addressed, and the card says "No preview" where "No frames yet" would be untrue.
{const bare=I.readOverview({...several,commercials:[{...several.commercials[2],poster:{version_id:uuid(),mime:'image/png'}}]});assert.equal(I.inboxView(bare,T0).cards[0].poster,null);assert.match(render({overview:bare,now:T0}),/<span class="lg-thumb lg-thumb--none"><span>No preview<\/span><\/span>/);
 // The read gives the poster's address ready-made, and it is used as given: by the file's ID, or by the version's. It is believed only when it is this
 // Site's own file read of this same commercial by one plain ID. Anything else falls back to the file's ID, or shows nothing.
 const sampleA=several.commercials[2],asset=sampleA.poster.asset_id,version=sampleA.poster.version_id,own='/api/production-line?project_id=sample-a&',src=poster=>I.inboxView(I.readOverview({...several,commercials:[{...sampleA,poster}]}),T0).cards[0].poster?.src||null;
 assert.equal(src({...sampleA.poster,url:own+'asset_id='+asset}),own+'asset_id='+asset);assert.equal(src({version_id:version,mime:'image/png',url:own+'version_id='+version}),own+'version_id='+version,'the address the read gives is enough by itself');
 for(const foreign of ['https://example.invalid/x.png','//example.invalid/x.png','/api/production-line?project_id=cove&asset_id='+asset,own+'asset_id='+asset+'&export=1',own+'source_id='+asset,own+'asset_id=../x','javascript:alert(1)',7,null]){assert.equal(src({...sampleA.poster,url:foreign}),own+'asset_id='+asset,String(foreign));assert.equal(src({version_id:version,mime:'image/png',url:foreign}),null,String(foreign));}}
// A closed commercial and one at evidence intake are shown quietly with their stage, each a link to itself, and neither is counted.
// Each says in one plain line what he can do there. One at intake links to its import page and its relay window; a closed one takes nothing, so it links to itself alone.
{const quiet=/<section class="inbox-quiet" aria-label="Not in review">(.*?)<\/section>/.exec(html);assert.ok(quiet);assert.equal(words(quiet[1]),'Not in review A commercial at intake At evidence intake. Open it to move it to review. Bring files in Open its relay window A closed commercial Not enabled. Open it to move it to evidence intake.');
 assert.deepEqual([...quiet[1].matchAll(/href="([^"]+)"/g)].map(m=>m[1]),['/production-line?project_id=intake-one','/production-line/import?project_id=intake-one','/production-line/relay?project_id=intake-one','/production-line?project_id=closed-one']);assert.doesNotMatch(quiet[1],/lg-waitpill|lg-mark/);
 assert.equal(I.quietWords('intake'),'At evidence intake. Open it to move it to review.');assert.equal(I.quietWords('disabled'),'Not enabled. Open it to move it to evidence intake.');assert.equal(I.quietWords('whatever'),'Not open for review.');
 // Release H: a delivered commercial says so, whatever stage it reads at.
 assert.equal(I.quietWords('intake',true),'Delivered. Read only: open it to read every step, file, note and decision.');assert.equal(I.quietWords('disabled',true),I.DELIVERED_WORDS);
 // A relay the Site has heard from at intake is said in the same words as anywhere else.
 assert.match(words(render({overview:I.readOverview({...several,commercials:[{...several.commercials[3],relay:{last_seen:iso(T0-9*MIN),last_carried:null}}]}),now:T0})),/Bring files in No relay · last seen 9 min ago/);
 const hidden=I.readOverview({...several,commercials:[{...several.commercials[2],stage:'intake'},{...several.commercials[1],stage:'disabled'}]}),none=I.inboxView(hidden,T0);assert.equal(none.count,0);assert.equal(none.cards.length,0);assert.equal(none.button,null);assert.equal(none.quiet.length,2);}
// The relay of each commercial, as the Site last heard from it; the top bar says it for all of them. Nothing is said where nothing is known.
{assert.match(html,/<span class="lg-relay" role="status" title="Relay on"><span class="lg-relay-t">Relay on<\/span><\/span>/);
 assert.deepEqual(I.relayWords({last_seen:iso(T0-40000),last_carried:null},T0),{moving:true,text:'Relay seen less than a minute ago'});assert.deepEqual(I.relayWords({last_seen:iso(T0-120000),last_carried:null},T0),{moving:true,text:'Relay seen 2 min ago'});
 assert.deepEqual(I.relayWords({last_seen:iso(T0-4*MIN),last_carried:null},T0),{moving:false,text:'No relay · last seen 4 min ago'});for(const never of [null,undefined,{last_seen:null,last_carried:null},{}])assert.equal(I.relayWords(never,T0),null);
 const down=I.readOverview({...several,commercials:several.commercials.map(c=>c.project_id==='sample-a'?{...c,relay:{last_seen:iso(T0-9*MIN),last_carried:null}}:c.project_id==='cove'?{...c,relay:null}:c)}),out=render({overview:down,now:T0});
 assert.match(out,/<span class="lg-relay is-down" role="status" title="No relay · Sample A"><span class="lg-relay-t">No relay<span class="lg-word"> · Sample A<\/span><\/span><\/span>/);assert.match(words(out),/2 with the producer No relay · last seen 9 min ago Shot 2/);assert.equal((out.match(/class="lg-relay[ "]/g)||[]).length,2,'A commercial whose relay never checked in says nothing');
 // Where the Site says nothing about a relay, the note a relay window left in this same browser is shown in its own words.
 const local=render({overview,now:T0,beats:{cove:{moving:true,text:'Relay on this Mac · carried 12 s ago'}}});assert.match(words(local),/Sample B commercial 2 waiting 0 of 6 shots done · 2 with the producer Relay on this Mac · carried 12 s ago 1 hold on sessions/);
 assert.equal(words(render({overview:I.readOverview({...several,commercials:[{...several.commercials[1],holds:3}]}),now:T0})).includes('3 holds on sessions'),true);
 // That note is used wherever the Site has heard nothing from the commercial's relay: no relay key at all, or relay: null, which is what the Site sends
 // until a relay has checked in and before the table that keeps the heartbeat exists. So this page and the review page in the same browser agree.
 const cove=several.commercials[1],intake=several.commercials[3],beat={moving:true,text:'Relay on this Mac · carried 12 s ago'},one=(c,beats={})=>I.inboxView(I.readOverview({...several,commercials:[c]}),T0,beats);
 for(const silent of [{},{relay:null},{relay:{last_seen:null,last_carried:null}},{relay:{last_seen:'never',last_carried:null}},{relay:{}}]){
  assert.deepEqual(one({...cove,...silent},{cove:beat}).cards[0].relay,beat,JSON.stringify(silent));assert.deepEqual(one({...intake,...silent},{'intake-one':beat}).quiet[0].relay,beat,JSON.stringify(silent));assert.equal(one({...cove,...silent}).cards[0].relay,null,'with no note either, nothing is said');}
 assert.match(words(render({overview:I.readOverview({...several,commercials:[{...cove,relay:null}]}),now:T0,beats:{cove:beat}})),/2 with the producer Relay on this Mac · carried 12 s ago 1 hold on sessions/);
 assert.match(render({overview:I.readOverview({...several,commercials:[{...cove,relay:null}]}),now:T0,beats:{cove:beat}}),/<span class="lg-relay" role="status" title="Relay on">/);
 // What the Site has heard comes first, on a card and in the quiet list, so a phone and the Mac read the same line once a relay has checked in.
 const heard={last_seen:iso(T0-40000),last_carried:null};assert.deepEqual(one({...cove,relay:heard},{cove:beat}).cards[0].relay,{moving:true,text:'Relay seen less than a minute ago'});assert.deepEqual(one({...intake,relay:heard},{'intake-one':beat}).quiet[0].relay,{moving:true,text:'Relay seen less than a minute ago'});
 // Which notes the page looks for: one per open commercial the Site has heard nothing from, and none for a closed one.
 const looked=[],own=I.ownBeats(I.readOverview({...several,commercials:[{...cove,relay:null},several.commercials[0],several.commercials[2],{...intake,relay:null},several.commercials[4],{project_id:'dr-reed-x',stage:'review',relay:{last_seen:null,last_carried:null}}]}).commercials,id=>{looked.push(id);return id==='pilot'?null:beat;});
 assert.deepEqual(looked,['cove','pilot','intake-one','dr-reed-x']);assert.deepEqual(own,{cove:beat,'intake-one':beat,'dr-reed-x':beat});
 // A relay that is running and has a file waiting for its window to be in front is never called "No relay" in the top bar. Its own line says what it needs.
 const front={moving:false,text:'Relay on this Mac · 1 file waits for its window to be in front'},needs=render({overview:I.readOverview({...several,commercials:[{...cove,relay:null},several.commercials[2]]}),now:T0,beats:{cove:front}});
 assert.match(needs,/<span class="lg-relay is-down" role="status" title="Relay window needed · Sample B commercial"><span class="lg-relay-t">Relay window needed<span class="lg-word"> · Sample B commercial<\/span><\/span><\/span>/);assert.match(needs,/<a class="lg-relay inbox-relay is-down" href="\/production-line\/relay\?project_id=cove" target="tsdpl-relay-cove" aria-label="Relay on this Mac · 1 file waits for its window to be in front\. Open the relay window for Sample B commercial">/);
 // One that has stopped is named first.
 assert.match(render({overview:I.readOverview({...several,commercials:[{...cove,relay:null},{...several.commercials[2],relay:{last_seen:iso(T0-9*MIN),last_carried:null}}]}),now:T0,beats:{cove:front}}),/title="No relay · Sample A"/);
 assert.match(render({overview:I.readOverview({...several,commercials:[{...cove,relay:null}]}),now:T0,beats:{cove:{moving:false,text:'No relay · nothing is moving'}}}),/title="No relay · Sample B commercial"/);}
// The overview is built from the saved record alone, and the page says so.
assert.match(said,/These counts come from the saved record\. Each file is checked in storage when you open it\.$|These counts come from the saved record\. Each file is checked in storage when you open it\. Review all 5/);
assert.doesNotMatch(render({overview:I.readOverview({...several,unverified:false}),now:T0}),/saved record/);

// THE ACCOUNT TILES. A missing reading is words. It is never a number and never zero.
const zero=/(^|[^\d.,])0+([.,]0+)?(?![\d.,])/,tiles=out=>/<section class="lg-meters" aria-label="Higgsfield accounts">(.*?)<\/section>/.exec(out)[1].split('<button type="button" class="lg-meter').slice(1);
{const five=tiles(html);assert.equal(five.length,6);
 for(const [i,row] of view.meters.entries()){assert.ok(five[i].includes(row.account_id==='studio'?'owner@example.com':row.account_id==='main'?'main@example.com':row.account_id==='mcp'?'mcp@example.com':row.account_id==='spare'?'spare@example.com':row.account_id==='team'?'team@example.com':'producer@example.com'));if(row.reading)assert.ok(five[i].includes(row.reading.observed_at));}
 assert.match(five[2],/Stale/);assert.match(five[0],/Observed/);assert.match(five[1],/Stale/);
 // Each tile is a button that opens the accounts sheet, and its name is still the whole sentence.
 for(const tile of five)assert.match(tile,/^( is-missing)?" aria-haspopup="dialog" aria-label="[^"]+ Open the accounts\.">/);
 for(const missing of five.slice(3)){assert.match(missing,/^ is-missing" aria-haspopup="dialog" aria-label="[^"]*: Balance unknown\./);assert.doesNotMatch(words(missing).replace(/resets in \d+ d$|resets today$/,''),zero);assert.doesNotMatch(words(missing),/\bHF\b/);}
 assert.deepEqual(view.meters.map(row=>I.tileNote(row).care),[false,false,true,false,false,false]);}
// No readings at all: six tiles (team since request 25), each "No reading yet", no figure anywhere among them.
{for(const none of [{...several,account_readings:[]},Object.fromEntries(Object.entries(several).filter(([key])=>key!=='account_readings')),{...several,account_readings:'none'},{...several,account_readings:[{account_id:'producer',credits:{amount_minor:0.5,scale:0},observed_at:iso(T0),reported_by:'owner',source:'typed'},{account_id:'no-such-account',credits:{amount_minor:5,scale:0},observed_at:iso(T0),reported_by:'owner',source:'typed'}]}]){
  const five=tiles(render({overview:I.readOverview(none),now:T0}));assert.equal(five.length,6);for(const tile of five){assert.match(words(tile),/No reading yet/);assert.doesNotMatch(words(tile).replace(/resets in \d+ d$|resets today$/,''),zero);assert.doesNotMatch(words(tile),/\bHF\b/);}}
 // A reading taken before the account's last reset says so, in place of the reset countdown.
 const before=accounts.meterFor(accounts.DEFAULT_ACCOUNTS,[{account_id:'main',credits:{amount_minor:900,scale:0},observed_at:'2026-10-04T12:00:00.000Z',reported_by:'owner',source:'typed'}],T0).find(row=>row.account_id==='main');assert.equal(before.reset_passed,true);assert.deepEqual(I.tileNote(before),{care:true,glyph:'caution',text:'Read before the reset'});
 // The meter's clock is never older than the data on screen, so a page whose own clock has not started still reads ages from the server's time.
 assert.match(words(render({overview,now:0})),/mcp@example\.com 418\.00 HF Stale/);}

// NOTHING WAITING. The heading says so, the producer's share is said once, and there is no bar and no primary button.
{const idle=I.readOverview({...several,commercials:several.commercials.map(c=>({...c,waiting:[],waiting_count:0}))}),out=render({overview:idle,now:T0}),v=I.inboxView(idle,T0);
 assert.match(out,/<h1 class="lg-h1">Nothing waits on you<\/h1><p class="lg-lede">5 steps are with the producer\.<\/p>/);assert.doesNotMatch(out,/lg-bottom|lg-btn--primary|lg-wrow/);assert.equal(v.tab,'Nothing waiting · TSD Production Line');assert.equal((out.match(/Nothing waits on you here\./g)||[]).length,3);
 // Older or feature-off reads carry no questions; explicit empty or malformed question lists have the same empty view.
 for(const askFields of [{},{asks:[],asks_open:0},{asks:null,asks_open:null},{asks:[null,{}],asks_open:'many'}]){
  const empty=I.readOverview({...several,commercials:[{...several.commercials[0],waiting:[],waiting_count:0,...askFields}]}),card=I.inboxView(empty,T0).cards[0];
  assert.deepEqual([card.count,card.asks,card.more],[0,[],0]);assert.doesNotMatch(render({overview:empty,now:T0}),/lg-rv-ask|One tap answers|Check saved result/);
 }
 assert.equal(I.headlineWords(0),'Nothing waits on you');assert.equal(I.headlineWords(1),'1 thing waits on you');assert.equal(I.headlineWords(12),'12 things wait on you');
 const one=I.readOverview({...several,commercials:[{...several.commercials[2],waiting:[sampleAWaiting[0]],waiting_count:1,with_producer:1}]}),single=render({overview:one,now:T0});assert.match(single,/<h1 class="lg-h1">1 thing waits on you<\/h1><p class="lg-lede">The oldest has waited 4 min\.<\/p>/);assert.match(words(single),/Review it Shot 2 · Reference$/);assert.equal(I.inboxView(one,T0).tab,'(1) Waiting on you · TSD Production Line');
 assert.match(render({overview:I.readOverview({server_time:iso(T0),commercials:[{...several.commercials[0],with_producer:1}]}),now:T0}),/<p class="lg-lede">1 step is with the producer\.<\/p>/);
 assert.match(render({overview:I.readOverview({server_time:iso(T0),commercials:[]}),now:T0}),/<h1 class="lg-h1">Nothing waits on you<\/h1><p class="lg-lede">No commercial is listed for this account\.<\/p>/);
 assert.equal(I.waited(0),'less than a minute');assert.equal(I.waited(59999),'less than a minute');assert.equal(I.waited(60000),'1 min');assert.equal(I.waited(59*MIN),'59 min');assert.equal(I.waited(60*MIN),'1 h');assert.equal(I.waited(47*60*MIN),'47 h');assert.equal(I.waited(2*DAY),'2 d');assert.equal(I.waited(-5),'less than a minute');
 // A list the read cut short says how many more wait, and the count on the card and in the heading is the full one.
 const cut=I.readOverview({...several,commercials:[{...several.commercials[2],waiting:[sampleAWaiting[0]],waiting_count:7}]});assert.equal(I.inboxView(cut,T0).count,7);assert.match(words(render({overview:cut,now:T0})),/6 more waiting Open the commercial to see them/);}
// Before the first read lands, and when a read fails: nothing is claimed, and what was read before stays on screen.
{const first=render({});assert.match(first,/<h1 class="lg-h1">Checking what waits on you<\/h1>/);assert.doesNotMatch(first,/lg-wcard|lg-bottom|Nothing waits/);assert.equal(tiles(first).length,6);assert.match(first,/No successful check recorded/);assert.equal(I.inboxView(null,0).tab,'Waiting on you · TSD Production Line');
 assert.match(words(render({problem:'offline'})),/This page could not check just now\. It checks again every 15 seconds\./);
 const stale=render({overview,now:T0+MIN,problem:'offline',checked:T0});assert.match(words(stale),/Offline\. Showing what was read at 2:00 PM\. It checks again every 15 seconds\./);assert.match(stale,/5 things wait on you/);
 const out=render({overview,now:T0,problem:'signed_out'});assert.match(words(out),/Signed out\. Reload this page and sign in to see what waits on you\. Reload/);assert.match(out,/<a class="lg-btn lg-btn--sm" href="\/production-line\/inbox">/);}

// WHAT THE READ MAY CARRY. Anything missing or malformed shows nothing, and nothing here throws.
{for(const junk of [null,undefined,7,'x',[],{},{commercials:'none'},{commercials:{}}])assert.equal(I.readOverview(junk),null);
 const thin=I.readOverview({commercials:[{project_id:'cove'},{project_id:'../etc'},{title:'No ID'},null,7,{project_id:'sample-a',stage:'review',waiting:[{step_id:'s2:reference'},{step_id:'<script>',version_id:uuid()},{step_id:'final',version_id:'not an id'},{step_id:'s1:clip',version_id:uuid(),number:-4,tier:'huge',since:'yesterday',title:7}],waiting_count:'many',shots_done:-1,shots_total:2.5,with_producer:null,rail:[{id:'script',look:'approved'},{id:'s1:clip',look:'on fire'},{id:'nope',look:'approved'},7],poster:{version_id:7},holds:'two',relay:'yes'}]});
 assert.deepEqual(thin.commercials.map(c=>c.project_id),['cove','sample-a']);assert.deepEqual(thin.commercials[0],{project_id:'cove',title:'cove',stage:'',waiting:[],waiting_count:0,asks:[],asks_open:0,shots_done:0,shots_total:0,with_producer:0,rail:[],poster:null,holds:0});
 const t=thin.commercials[1];assert.equal(t.waiting.length,1);assert.deepEqual({...t.waiting[0],version_id:''},{step_id:'s1:clip',title:'',version_id:'',number:0,tier:null,since:null});assert.deepEqual(t.rail,[{id:'script',look:'approved'},{id:'s1:clip',look:'locked'}]);assert.deepEqual([t.waiting_count,t.shots_done,t.shots_total,t.with_producer,t.poster,t.holds,t.relay],[1,0,0,0,null,0,null]);
 const out=render({overview:thin,now:T0});assert.match(words(out),/1 thing waits on you/);assert.match(words(out),/Shot 1 · Clip · v0/);assert.doesNotMatch(out,/The oldest has waited/);assert.equal(I.inboxView(thin,T0).cards[0].rows[0].age,'');
 assert.equal(I.stepName('s9:reference',[]),'Shot · Reference');assert.equal(I.stepName('music',[]),'Music');assert.equal(I.stepName('endcard',[]),'End card');assert.equal(I.stageWords('intake'),'Evidence intake · review is not open');assert.equal(I.stageWords('disabled'),'Not enabled');assert.equal(I.stageWords('whatever'),'Not open for review');}
// Imported and session text is drawn as text, whatever it contains: markup, a script, or marks that reorder the words around them.
{const hostile=I.readOverview({server_time:iso(T0),commercials:[{project_id:'sample-a',title:'<img src=x onerror=alert(1)>Sample A<script>alert(1)</script>',stage:'review',waiting:[{step_id:'s1:reference',title:'<b>bold</b> <a href="javascript:alert(1)">shot</a> ok‮detrevni',version_id:uuid(),number:1,tier:null,since:iso(T0-MIN)}],waiting_count:1,shots_total:1,rail:[{id:'s1:reference',look:'waiting_on_you'}],poster:{version_id:uuid(),asset_id:'x" onerror="alert(1)',mime:'image/png'}},{project_id:'cove',title:'<svg onload=alert(1)>',stage:'disabled'}]}),out=render({overview:hostile,now:T0});
 assert.doesNotMatch(out,/<img src=x|<script|<b>bold|<a href="javascript|<svg onload|onerror="alert/);assert.doesNotMatch(out,/‮/);
 for(const escaped of ['&lt;img src=x onerror=alert(1)&gt;Sample A&lt;script&gt;alert(1)&lt;/script&gt;','&lt;b&gt;bold&lt;/b&gt; &lt;a href=&quot;javascript:alert(1)&quot;&gt;shot&lt;/a&gt; ok detrevni','&lt;svg onload=alert(1)&gt;'])assert.ok(out.includes(escaped),escaped);
 assert.equal(I.inboxView(hostile,T0).cards[0].poster,null,'A file ID that is not an ID addresses nothing');
 for(const file of ['inbox/inbox-client.tsx','inbox/accounts-sheet.tsx','inbox/handoff-ready.ts','inbox/page.tsx','inbox/inbox.css'])assert.doesNotMatch(fs.readFileSync(app(file),'utf8'),/dangerouslySetInnerHTML|innerHTML|console\.|, not /,file);}

// THE LOADER. One address, GET alone. An answer it cannot read, or none at all, is said as that and nothing is made up from anything else.
{const asked=[],site=answers=>async at=>{asked.push(at);for(const [pattern,answer] of answers)if(pattern.test(at))return answer;return {status:404,json:{error:'none'}};};
 assert.deepEqual(Object.keys(PROJECT_POLICY),['demo','pilot','sample-a','cove','c7dfe77f-7cd4-4ff1-90c5-07e8dc1e97fd','0c33b0da-bb8d-401b-b2b3-94fa86ca1cbf','11f5fc01-acb5-4b0d-a9e4-dd67e4fe309f','f70a89f5-1884-4a58-8ee3-2dbaf44b4e39','6141ea81-07b3-4e7b-841d-c2b415fac700','b90b987b-3dd4-4787-9baa-7aa68c6c8c51','715b3745-ffdf-4635-a5cd-a906dcda20dd','b3c0aa4a-1da1-4ef6-a1c7-648c6283c589','6a51e856-2b55-492f-9f02-bee5665aadc6','745abb9a-6845-4a8b-8dd0-c68cd081cc7f','8b01db37-0a9c-40eb-b1f4-384698e04978','2409c27a-1033-4605-93be-247e186b208c','c9750533-652a-43e2-9205-08a213938195']);
 assert.deepEqual(PROJECT_POLICY['0c33b0da-bb8d-401b-b2b3-94fa86ca1cbf'],{ceiling:'review',default_stage:'disabled',validation:false});
 assert.deepEqual(PROJECT_POLICY['11f5fc01-acb5-4b0d-a9e4-dd67e4fe309f'],{ceiling:'review',default_stage:'disabled',validation:false});
 {const {setup,...rest}=PROJECT_POLICY['f70a89f5-1884-4a58-8ee3-2dbaf44b4e39'];assert.deepEqual(rest,{ceiling:'review',default_stage:'review',validation:false,title:'Sample · Series A · Episode 2'});
  assert.deepEqual([setup.owner,setup.speech_required,setup.shots.length,setup.shots[0].id,setup.shots.at(-1).id],['Sam Rivera',true,11,'S01','S11']);}
 {const {setup,...rest}=PROJECT_POLICY['6141ea81-07b3-4e7b-841d-c2b415fac700'];assert.deepEqual(rest,{ceiling:'review',default_stage:'review',validation:false,title:'Sample · Series B · Episode 10'});
  assert.deepEqual([setup.owner,setup.speech_required,setup.shots.map(s=>s.id)],['Sam Rivera',true,['S01','S02','S03','S04','S05','S06']]);}
 {const {setup,...rest}=PROJECT_POLICY['b90b987b-3dd4-4787-9baa-7aa68c6c8c51'];assert.deepEqual(rest,{ceiling:'review',default_stage:'review',validation:false,title:'Sample · Series A · Episode 3'});
  assert.deepEqual([setup.owner,setup.speech_required,setup.shots.map(s=>s.id)],['Sam Rivera',true,['S1','S2','S3','S4','S5','S6']]);}
 // The TSD Marketing website spot, registered with his "1a" to the shot list.
 {const {setup,...rest}=PROJECT_POLICY['715b3745-ffdf-4635-a5cd-a906dcda20dd'];assert.deepEqual(rest,{ceiling:'review',default_stage:'review',validation:false,review_since:'2026-10-25T18:17:00-04:00',title:'Sample · Website spot · The Walk',one_animatic:ONE_ANIMATIC_WORDS});
  assert.deepEqual([setup.owner,setup.speech_required,setup.shots.map(s=>s.id),setup.said_at],['Sam Rivera',true,['S1-wide','S1-tall','S2-wide','S2-tall','S3-wide','S3-tall'],'2026-10-25T21:19:27Z']);}
 // Jordan's office video, registered with his words after he saw every v15 shot view.
 {const {setup,...rest}=PROJECT_POLICY['b3c0aa4a-1da1-4ef6-a1c7-648c6283c589'];assert.deepEqual(rest,{ceiling:'review',default_stage:'review',validation:false,review_since:'2026-10-26T10:48:00-04:00',title:'Sample · Office spot · Thirty Seconds',one_animatic:ONE_ANIMATIC_WORDS});
  assert.deepEqual([setup.owner,setup.speech_required,setup.shots.map(s=>s.id),setup.his_words,setup.said_at],['Sam Rivera',true,['S01-wide','S01-tall','S02-wide','S02-tall','S03-wide','S03-tall','S04-wide','S04-tall','S05-wide','S05-tall','S06-wide','S06-tall','S07-wide','S07-tall','S08-wide','S08-tall','S09-wide','S09-tall','S10-wide','S10-tall'],'Yes to the shot list as listed.','2026-10-26T14:02:27Z']);}
 // A close-up founder ad, registered with the owner's words, four tall shots on one Animatic.
 {const {setup,...rest}=PROJECT_POLICY['6a51e856-2b55-492f-9f02-bee5665aadc6'];assert.deepEqual(rest,{ceiling:'review',default_stage:'review',validation:false,review_since:'2026-10-27T16:52:00-04:00',title:'Sample · Founder ad · One at a Time',one_animatic:ONE_ANIMATIC_WORDS});
  assert.deepEqual([setup.owner,setup.speech_required,setup.shots.map(s=>s.id),setup.shots.map(s=>s.title),setup.his_words,setup.said_at],['Sam Rivera',true,['T1','T2','T3','T4'],['Take 1','Take 2','Take 3','Take 4'],'Yes to the shot list as listed.','2026-10-27T19:38:03Z']);}
 // A holiday tip spot, registered with the owner's words, ten tall shots on one Animatic.
 {const {setup,...rest}=PROJECT_POLICY['745abb9a-6845-4a8b-8dd0-c68cd081cc7f'];assert.deepEqual(rest,{ceiling:'review',default_stage:'review',validation:false,review_since:'2026-11-03T14:00:00-05:00',title:'Sample · Holiday tip · The Fryer',one_animatic:ONE_ANIMATIC_WORDS});
  assert.deepEqual([setup.owner,setup.speech_required,setup.shots.map(s=>s.id),setup.shots.map(s=>s.title),setup.his_words,setup.said_at],['Sam Rivera',true,['S1','S2','S3','S4','S5','S6','S7a','S7b','S8','S9'],['Shot 1','Shot 2','Shot 3','Shot 4','Shot 5','Shot 6','Shot S7a','Shot S7b','Shot 8','Shot 9'],'Yes to the shot list as listed.','2026-11-03T18:12:26Z']);}
 // Three round-two spots, registered with the owner's words, tall shots on one Animatic.
 for(const [id,title,ids,titles] of [['8b01db37-0a9c-40eb-b1f4-384698e04978','Sample · Around Town · Lights',['S1','S2a','S2b','S3','S4','S5','S6a','S6b','S7'],['Shot 1','Shot S2a','Shot S2b','Shot 3','Shot 4','Shot 5','Shot S6a','Shot S6b','Shot 7']],
  ['2409c27a-1033-4605-93be-247e186b208c','Sample · Around Town · The Dog',['S1','S2','S3','S4','S5','S6a','S6b','S7'],['Shot 1','Shot 2','Shot 3','Shot 4','Shot 5','Shot S6a','Shot S6b','Shot 7']],
  ['c9750533-652a-43e2-9205-08a213938195','Sample · Around Town · The Car Wash',['S1','S2','S3','S4','S5','S6','S7a','S7b','S8'],['Shot 1','Shot 2','Shot 3','Shot 4','Shot 5','Shot 6','Shot S7a','Shot S7b','Shot 8']]]){
  const {setup,...rest}=PROJECT_POLICY[id];assert.deepEqual(rest,{ceiling:'review',default_stage:'review',validation:false,review_since:'2026-11-04T10:24:00-05:00',title,one_animatic:ONE_ANIMATIC_WORDS});
  assert.deepEqual([setup.owner,setup.speech_required,setup.shots.map(s=>s.id),setup.shots.map(s=>s.title),setup.his_words,setup.said_at],['Sam Rivera',true,ids,titles,'Yes to the shot list as listed.','2026-11-04T13:24:30Z']);}
 // Every registered setup carries his words and the time he said them, never a placeholder.
 for(const [id,p] of Object.entries(PROJECT_POLICY))if(p.setup){assert.ok(p.setup.his_words.trim()&&!/PENDING/.test(p.setup.his_words),id+' carries his words');assert.ok(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(p.setup.said_at)&&!Number.isNaN(Date.parse(p.setup.said_at)),id+' says when he said them');}
 // Starting in review never puts a commercial on the legacy unprefixed request IDs: only the fourth Dr. Reed pilot has them.
 assert.deepEqual(Object.keys(PROJECT_POLICY).filter(id=>PROJECT_POLICY[id].legacy_ids),['pilot']);
 {const Y='f70a89f5-1884-4a58-8ee3-2dbaf44b4e39';assert.ok(eventIdAllowed(Y,Y+':a')&&!eventIdAllowed(Y,'a')&&!eventIdAllowed(Y,'line-test-1')&&!eventIdAllowed('pilot',Y+':a')&&eventIdAllowed('pilot','line-test-1'));}
 const direct=await I.loadOverview(site([[/overview=1$/,{status:200,json:several}]]));assert.equal(direct.ok,true);assert.equal(direct.overview.commercials.length,5);assert.deepEqual(asked,['/api/production-line?overview=1']);
 for(const [answer,problem] of [[{status:200,json:{commercials:'soon'}},'offline'],[{status:200,json:null},'offline'],[{status:400,json:{error:'Unknown overview request'}},'offline'],[{status:503,json:{error:'Private storage is temporarily unavailable.'}},'offline'],[{status:0,json:null},'offline'],[{status:401,json:{error:'Sign in'}},'signed_out']]){
  asked.length=0;assert.deepEqual(await I.loadOverview(site([[/./,answer]])),{ok:false,problem},JSON.stringify(answer));assert.deepEqual(asked,['/api/production-line?overview=1'],'It asks the overview and nothing else, whatever the answer');}}

// FIRST PAINT. The server page hands over what the overview read answers, and the screen is drawn from it before any request is made.
{const first=renderToStaticMarkup(jsx(I.default,{viewerId:'viewer-1',initial:several}));assert.match(first,/<h1 class="lg-h1">5 things wait on you<\/h1>/);assert.equal((first.match(/<article class="lg-wcard">/g)||[]).length,3);assert.equal((first.match(/<button type="button" class="lg-meter/g)||[]).length,6);
 // It is read field by field like any other answer: something that is no overview shows the page still checking, and nothing throws.
 for(const none of [undefined,null,7,'x',{},{commercials:'soon'}])assert.match(renderToStaticMarkup(jsx(I.default,{viewerId:'viewer-1',initial:none})),/<h1 class="lg-h1">Checking what waits on you<\/h1>/);
 const hostile=renderToStaticMarkup(jsx(I.default,{viewerId:'viewer-1',initial:{commercials:[{project_id:'cove',title:'<img src=x onerror=alert(1)>',stage:'review'}]}}));assert.doesNotMatch(hostile,/<img src=x/);assert.ok(hostile.includes('&lt;img src=x onerror=alert(1)&gt;'));}

// A COMMERCIAL THE SITE COULD NOT READ is said to be that, in the heading, on its card and in the browser tab. It is never passed off as one with nothing
// waiting, and it is never left out in silence: the page says it could not be checked and links to it.
{// The Site's own answer for a commercial whose record it could not work out: its name and stage, no figures, and unread.
 const lost=(project_id,title,stage='review',more={})=>({project_id,title,stage,waiting:[],waiting_count:0,shots_done:0,shots_total:0,with_producer:0,rail:[],poster:null,holds:0,relay:null,unread:true,...more});
 const idle={...several.commercials[0],with_producer:0,shots_total:2},unread=I.readOverview({...several,commercials:[lost('cove','Sample B commercial'),idle]}),out=render({overview:unread,now:T0}),v=I.inboxView(unread,T0);
 assert.equal(unread.commercials[0].unread,true);assert.ok(!('unread' in unread.commercials[1]));
 // Nothing known to wait, and one commercial unknown: the heading names it, and neither the heading nor the tab says nothing waits.
 assert.match(out,/<h1 class="lg-h1">Could not check Sample B commercial<\/h1><p class="lg-lede">It could not be read just now, so what waits there is not known\.<\/p>/);
 assert.doesNotMatch(out,/<h1 class="lg-h1">Nothing waits on you/);assert.equal(v.headline,'Could not check Sample B commercial');assert.equal(v.tab,'(?) Waiting on you · TSD Production Line');assert.doesNotMatch(v.tab,/Nothing waiting/);
 // Its card: no count, no shots line, no "Nothing waits on you here", and one row that opens the commercial.
 const cards=out.split('<article class="lg-wcard">').slice(1).map(one=>one.split('</article>')[0]),card=cards.find(one=>one.includes('Sample B commercial'));assert.equal(cards.length,2);
 assert.equal(words(card),'No preview Sample B commercial Could not be read just now Open its relay window Open it to check What waits there is not known');
 assert.doesNotMatch(card,/Nothing waiting|Nothing waits on you here|No frames yet|No shot list yet|shots done|with the producer|lg-waitpill|lg-minirail/);
 assert.match(card,/<p class="lg-wcard-s is-care">Could not be read just now<\/p>/);assert.match(card,/<a class="lg-wrow inbox-check is-care" href="\/production-line\?project_id=cove">/);assert.equal((card.match(/href="\/production-line\?project_id=cove"/g)||[]).length,2,'its name and its row both open it');
 // It is listed before a commercial that is known to have nothing waiting, and that one still says so for itself.
 assert.deepEqual(v.cards.map(one=>[one.project_id,one.unread]),[['cove',true],['pilot',false]]);assert.equal((out.match(/Nothing waits on you here\./g)||[]).length,1);assert.equal(v.button,null);assert.doesNotMatch(out,/lg-bottom|lg-btn--primary/);
 // Several unread: counted in the heading.
 const two=I.inboxView(I.readOverview({...several,commercials:[lost('cove','Sample B commercial'),lost('sample-a','Sample A')]}),T0);assert.equal(two.headline,'Could not check 2 commercials');assert.equal(two.lede,'They could not be read just now, so what waits there is not known.');assert.equal(two.tab,'(?) Waiting on you · TSD Production Line');
 // With something waiting elsewhere the count is what is known, and the heading and the tab both say it may be short.
 const mixedOverview=I.readOverview({...several,commercials:[lost('cove','Sample B commercial'),several.commercials[2],idle]}),mixed=render({overview:mixedOverview,now:T0}),m=I.inboxView(mixedOverview,T0);
 assert.match(mixed,/<h1 class="lg-h1">3 things wait on you, and Sample B commercial could not be checked<\/h1><p class="lg-lede">The oldest has waited 38 min\.<\/p>/);assert.equal(m.count,3);assert.equal(m.tab,'(3+) Waiting on you · TSD Production Line');
 assert.deepEqual(m.cards.map(one=>one.project_id),['sample-a','cove','pilot'],'what waits first, then what could not be checked, then what has nothing waiting');assert.match(mixed,/Open it to check/);assert.equal(m.button.words,'Review all 3');
 assert.equal(I.inboxView(I.readOverview({...several,commercials:[several.commercials[2],lost('cove','Sample B commercial'),lost('pilot','Fourth')]}),T0).headline,'3 things wait on you, and 2 commercials could not be checked');
 assert.equal(I.inboxView(I.readOverview({...several,commercials:[{...several.commercials[2],waiting:[sampleAWaiting[0]],waiting_count:1},lost('cove','Sample B commercial')]}),T0).headline,'1 thing waits on you, and Sample B commercial could not be checked');
 // One at evidence intake that could not be read says the same in the quiet list, keeps its links, and keeps the heading from calling it nothing.
 const intake=I.readOverview({...several,commercials:[lost('cove','Sample B commercial','intake'),idle]}),quiet=/<section class="inbox-quiet" aria-label="Not in review">(.*?)<\/section>/.exec(render({overview:intake,now:T0}))[1];
 assert.equal(words(quiet),'Not in review Sample B commercial Could not be read just now. Open it to check. Bring files in Open its relay window');assert.equal(I.inboxView(intake,T0).headline,'Could not check Sample B commercial');assert.equal(I.inboxView(intake,T0).tab,'(?) Waiting on you · TSD Production Line');
 // The relay of a commercial that could not be read is still said: the Site sends it beside the flag.
 assert.match(words(render({overview:I.readOverview({...several,commercials:[lost('cove','Sample B commercial','review',{relay:{last_seen:iso(T0-9*MIN),last_carried:null}})]}),now:T0})),/Could not be read just now No relay · last seen 9 min ago Open it to check/);
 // Only the flag itself counts: anything else in its place is read as no flag.
 for(const no of [false,'true',1,null])assert.ok(!('unread' in I.readOverview({...several,commercials:[lost('cove','Sample B commercial','review',{unread:no})]}).commercials[0]));}

// THE RELAY WINDOW of each commercial that is open is one tap away, with what was last heard from it. Each opens in a window of its own, named for its
// commercial, and no link carries noopener: with that word the browser never finds the named window again, and each tap would add one more relay window.
assert.doesNotMatch(html,/noopener/);assert.doesNotMatch(fs.readFileSync(app('inbox/inbox-client.tsx'),'utf8'),/noopener/);
{const links=[...html.matchAll(/<a class="(lg-relay inbox-relay[^"]*|lg-link inbox-relay)" href="(\/production-line\/relay\?project_id=[^"]+)" target="([^"]+)" aria-label="([^"]+)">([^<]*)<\/a>/g)].map(m=>[m[2],m[3],m[4],m[5]]);
 assert.deepEqual(links,[['/production-line/relay?project_id=sample-a','tsdpl-relay-sample-a','Relay seen less than a minute ago. Open the relay window for Sample A','Relay seen less than a minute ago'],['/production-line/relay?project_id=cove','tsdpl-relay-cove','Open the relay window for Sample B commercial','Open its relay window'],['/production-line/relay?project_id=pilot','tsdpl-relay-pilot','Open the relay window for Dr. Reed · Fourth concept','Open its relay window'],['/production-line/relay?project_id=intake-one','tsdpl-relay-intake-one','Open the relay window for A commercial at intake','Open its relay window']]);
 assert.doesNotMatch(html,/relay\?project_id=closed-one/,'A closed commercial has no relay to open');}

// The relay runs on the Mac, beside the session's folder. Where the pointer is a finger the bare link to open one is left out; what was last heard from a relay is still said, and "Bring files in" stays.
{const css=fs.readFileSync(app('inbox/inbox.css'),'utf8');assert.match(css,/@media \(hover:none\) and \(pointer:coarse\)\{\.line-app\.line-refined\.inbox-page \.lg-link\.inbox-relay\[target\]\{display:none\}\}/);
 assert.match(html,/<a class="lg-link inbox-relay" href="\/production-line\/import\?project_id=intake-one">Bring files in<\/a>/,'the link to the import page carries no target, so it is never hidden with the relay link');assert.doesNotMatch(html,/<a class="lg-relay inbox-relay[^"]*" href="[^"]*" target="[^"]*" aria-label="Open the relay window/,'a relay with something to say is never the bare link');}

// A HAND-OFF IS READY. One quiet row beside the heading for a commercial whose remembered hand-off folder holds something to record, linking to its import page.
{const ready=[{project_id:'sample-a',handoffs:1,record:12},{project_id:'cove',handoffs:2,record:1},{project_id:'closed-one',handoffs:1,record:3},{project_id:'no-such-commercial',handoffs:1,record:3},{project_id:'intake-one',handoffs:1,record:0}],out=render({overview,now:T0,ready});
 const rows=/<div class="lg-headrow"><div class="lg-pagehead">.*?<\/div><div class="inbox-handoffs">(.*?)<\/div><\/div>/.exec(out);assert.ok(rows);
 assert.deepEqual([...rows[1].matchAll(/<a class="lg-rowlink" href="([^"]+)">/g)].map(m=>m[1]),['/production-line/import?project_id=sample-a','/production-line/import?project_id=cove'],'Only a commercial that is open, with something to record');
 assert.equal(words(rows[1]),'A hand-off is ready 12 items to record for Sample A 2 hand-offs are ready 1 item to record for Sample B commercial');
 assert.doesNotMatch(html,/inbox-handoffs|hand-off is ready/,'With nothing found the row is not there');assert.doesNotMatch(render({overview,now:T0,ready:[]}),/inbox-handoffs/);
 // The row leads to a page. It changes no count and no button on this one.
 assert.equal(I.inboxView(overview,T0,{},ready).count,5);assert.equal((out.match(/lg-btn--primary/g)||[]).length,1);}

// THE ACCOUNTS SHEET. Each account's last reading, who reported it and when, and the review page's own form for typing a balance.
{assert.doesNotMatch(html,/<dialog/,'The sheet is not there until a tile is pressed');
 const out=render({overview,now:T0,sheet:true}),sheet=/<dialog class="lg-sheet lg-glass lg-glass--sheet inbox-accounts" aria-label="Higgsfield accounts">(.*)<\/dialog>/.exec(out);assert.ok(sheet);
 assert.match(sheet[1],/^<div class="lg-sheet-head"><h2 class="lg-sheet-title">Higgsfield accounts<\/h2><button type="button" class="lg-ibtn lg-ibtn--ring" aria-label="Close">/);
 const rows=sheet[1].split('<div class="lg-acct">').slice(1).map(row=>words(row.split('<p class="inbox-sheet-note">')[0])),m=I.inboxView(overview,T0).meters,resets=i=>accounts.resetWords(m[i]).replace(/^r/,'R');
 const named=i=>m[i].name+(m[i].note?' '+m[i].note:'');assert.equal(named(0),'Studio Studio account');assert.equal(named(2),'Mcp MCP connection');
 assert.equal(rows.length,6);assert.match(rows[0],/owner@example\.com/);assert.match(rows[0],/2,199\.75 HF/);assert.match(rows[0],/Checked:/);assert.match(rows[1],/Stale/);assert.match(rows[2],/Entered:/);
 // A missing reading is words in the sheet too, never a number, and there is no total.
 assert.equal((sheet[1].match(/<span class="lg-acct-v is-missing">No reading yet<\/span>/g)||[]).length,3);for(const missing of rows.slice(3)){assert.doesNotMatch(missing.replace(/Resets in \d+ days?$|Resets today$/,''),zero);assert.doesNotMatch(missing,/\bHF\b/);}assert.doesNotMatch(words(sheet[1]),/\bTotal\b/);
 assert.match(words(sheet[1]),/The combined observed total does not pool credits or establish single-account affordability\./);assert.match(words(sheet[1]),/A reading reserves nothing and authorizes no spend\.$/);
 // A reading from before the last reset says so in the sheet as well.
 assert.deepEqual(S.sheetFlags(accounts.meterFor(accounts.DEFAULT_ACCOUNTS,[{account_id:'main',credits:{amount_minor:900,scale:0},observed_at:'2026-10-04T12:00:00.000Z',reported_by:'owner',source:'typed'}],T0).find(row=>row.account_id==='main')).map(flag=>flag.glyph),['caution','clock']);assert.deepEqual(S.sheetFlags(m[0]),[]);assert.deepEqual(S.sheetFlags(m[3]),[]);
 // The form is the one the review page has, and it is the only form on the page.
 assert.match(sheet[1],/<form class="lg-rv-reading" aria-label="Type a balance"><h3>Type a balance<\/h3>/);assert.equal((out.match(/<form/g)||[]).length,1);assert.match(sheet[1],/<button type="submit" class="lg-btn lg-btn--sm" disabled=""><span class="lg-btn-t"><span>Save balance<\/span><\/span><\/button>/);
 // While the sheet is open the bar gives it its place.
 assert.match(out,/<div class="lg-bar lg-glass" role="group" aria-label="Start reviewing" hidden=""><div class="lg-bar-row">/);
 // A balance goes to a commercial that is open: one in review first, then one at intake. With every commercial closed the page says so and offers nothing.
 assert.equal(S.openCommercial(overview.commercials),'pilot');assert.equal(S.openCommercial([{project_id:'a',stage:'disabled'},{project_id:'b',stage:'intake'},{project_id:'c',stage:'review'}]),'c');assert.equal(S.openCommercial([{project_id:'a',stage:'disabled'},{project_id:'b',stage:'intake'}]),'b');assert.equal(S.openCommercial([{project_id:'a',stage:'disabled'},{project_id:'x',stage:'whatever'}]),null);assert.equal(S.openCommercial([]),null);
 // One the Site could read comes before one it could not, so a balance is not sent where the record cannot be worked out while another commercial would take it.
 assert.equal(S.openCommercial([{project_id:'a',stage:'review',unread:true},{project_id:'b',stage:'intake'},{project_id:'c',stage:'review'}]),'c');assert.equal(S.openCommercial([{project_id:'a',stage:'intake',delivered:true},{project_id:'b',stage:'review',delivered:true},{project_id:'c',stage:'intake'}]),'c','a typed balance never goes to a delivered commercial');assert.equal(S.openCommercial([{project_id:'a',stage:'review',unread:true},{project_id:'b',stage:'intake'}]),'b');assert.equal(S.openCommercial([{project_id:'a',stage:'review',unread:true},{project_id:'b',stage:'intake',unread:true}]),'a','with none read, the first that is open');
 const closed=render({overview:I.readOverview({...several,commercials:[several.commercials[4]]}),now:T0,sheet:true});assert.match(words(closed),/Every commercial is closed, so there is nowhere to record a balance yet\. Open one for evidence intake first\./);
 assert.match(words(render({overview,now:T0+MIN,problem:'offline',checked:T0,sheet:true})),/Offline\. A balance can be typed when this page is back online\./);}
// The request for a typed balance, built field by field: this commercial, the real workspace, one action, and an ID that starts with the commercial's own prefix.
{const typed={action:'record_account_reading',account_id:'main',credits:{amount_minor:219975,scale:2},plan:'Ultra'},made=S.readingPost('sample-a',typed,'11111111-2222-4333-8444-555555555555');
 assert.deepEqual(made,{path:'/api/production-line?project_id=sample-a',body:{project_id:'sample-a',mode:'pilot',event_id:'sample-a:11111111-2222-4333-8444-555555555555',action:'record_account_reading',account_id:'main',credits:{amount_minor:219975,scale:2},plan:'Ultra'}});
 assert.deepEqual(Object.keys(S.readingPost('cove',{action:'record_account_reading',account_id:'producer',credits:{amount_minor:0,scale:0}},'u').body),['project_id','mode','event_id','action','account_id','credits']);
 // Whatever a caller passes, the action is the one action and nothing else rides along.
 const forced=S.readingPost('cove',{action:'review',account_id:'producer',credits:{amount_minor:1,scale:0},decision:'approved',node_id:'final',expected_revision:3,mode:'validation',project_id:'sample-a',event_id:'x'},'u').body;assert.deepEqual(forced,{project_id:'cove',mode:'pilot',event_id:'cove:u',action:'record_account_reading',account_id:'producer',credits:{amount_minor:1,scale:0}});
 for(const id of Object.keys(PROJECT_POLICY)){const one=S.readingPost(id,typed,'u').body.event_id;assert.ok(one.startsWith(id+':'));assert.ok(eventIdAllowed(id,one),'The Site takes this request ID for '+id);for(const other of Object.keys(PROJECT_POLICY))if(other!==id&&PROJECT_POLICY[other].default_stage!=='review')assert.ok(!eventIdAllowed(other,one),'and for no other commercial');}
 // One press. A balance that got no answer goes again under the same request ID, so it can only be saved once. An answer of any kind ends that request.
 const sent=[],held={current:null};let n=0,answer={status:0,json:null};const send=async request=>{sent.push(request);return answer;},unique=()=>'id-'+(++n);
 const lost=await S.sendReading('cove',typed,held,send,unique);assert.equal(lost.saved,false);assert.match(lost.problem,/did not answer, so it is not known whether the balance was saved\. Press Save balance again: the same request is sent and it is saved once\./);
 answer={status:503,json:{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}};assert.equal((await S.sendReading('cove',typed,held,send,unique)).saved,false);
 answer={status:200,json:{duplicate:true,reading_id:'cove:id-1',account_readings:readings,server_time:iso(T0)}};const saved=await S.sendReading('cove',typed,held,send,unique);
 assert.deepEqual(saved,{saved:true,readings,server_time:iso(T0),json:answer.json});assert.deepEqual(sent.map(r=>r.body.event_id),['cove:id-1','cove:id-1','cove:id-1']);assert.equal(JSON.stringify(sent[0]),JSON.stringify(sent[2]),'The request sent again is the same request, byte for byte');assert.equal(held.current,null);
 // The same balance typed again later is a new request. A different balance after no answer is a new request too.
 await S.sendReading('cove',typed,held,send,unique);assert.equal(sent.at(-1).body.event_id,'cove:id-2');
 answer={status:0,json:null};await S.sendReading('cove',typed,held,send,unique);await S.sendReading('cove',{...typed,credits:{amount_minor:5,scale:0}},held,send,unique);await S.sendReading('sample-a',{...typed,credits:{amount_minor:5,scale:0}},held,send,unique);assert.deepEqual(sent.slice(-3).map(r=>r.body.event_id),['cove:id-3','cove:id-4','sample-a:id-5']);
 // What the Site refuses is said in its own words, and nothing is called saved.
 for(const [reply,said] of [[{status:400,json:{error:'credits: Use a whole number of minor units'}},'credits: Use a whole number of minor units. Nothing was saved.'],[{status:403,json:{error:'The production line is not enabled for this commercial.'}},'The production line is not enabled for this commercial. Nothing was saved.'],[{status:409,json:{error:'The rollout stage changed while this reading was being saved. Reload, then send it again.'}},'The rollout stage changed while this reading was being saved. Reload, then send it again. Nothing was saved.'],[{status:401,json:null},'Signed out. Nothing was saved. Reload this page, sign in and type it again.'],[{status:418,json:null},'The Site answered with HTTP 418. Nothing was saved.'],[{status:200,json:{reading_id:'x'}},'The Site answered with HTTP 200. Nothing was saved.']]){
  held.current=null;answer=reply;assert.deepEqual(await S.sendReading('cove',typed,held,send,unique),{saved:false,problem:said});assert.equal(held.current,null,'An answer ends the request: '+said);}
 // A database that has not received the readings table answers 503 with one sentence that says nothing was saved. That is an answer: it is said in the Site's
 // own words and the request is ended, so the sheet never tells him to press again for a balance that cannot be saved yet.
 {const NOT_READY='This release has not finished setting up account storage, so no reading can be saved yet. Nothing was saved.';held.current=null;answer={status:503,json:{error:NOT_READY}};
  assert.deepEqual(await S.sendReading('cove',typed,held,send,unique),{saved:false,problem:NOT_READY});assert.equal(held.current,null);
  answer={status:503,json:{error:'Private storage is temporarily unavailable. Keep the same request and try again.'}};assert.match((await S.sendReading('cove',typed,held,send,unique)).problem,/Press Save balance again/);assert.ok(held.current,'Any other 503 keeps the request to send again');}}

// A HAND-OFF FOLDER THIS BROWSER KEEPS is looked into without a prompt and without a write, and compared with what is saved by one read.
{const enc=new TextEncoder(),P='cove',V='viewer-1',hex=bytes=>createHash('sha256').update(bytes).digest('hex');
 const fileOf=(ext,name,text)=>{const bytes=enc.encode(text);return {bytes,plan:{external_id:ext,name,mime:'text/plain',size_bytes:bytes.byteLength,sha256:hex(bytes),kind:'script_document',source_time:null,provenance:'SYNTHETIC home page test',limitations:'Software test only'}};};
 // One hand-off, written the way the hand-off tool writes it.
 const handoff=(files,stamp='20261008T120000Z',project=P)=>{const plan={schema_version:2,project_id:P,observed_at:'2026-10-07T22:30:00Z',owner:'SYNTHETIC',files:files.map(f=>f.plan),human_receipts:[],feedback:[],provider_observations:[]},planBytes=enc.encode(plans.canonicalPlanText(plan)),digest=hex(planBytes),name=stamp+'-'+digest.slice(0,8),node={name,dirs:{},files:{}};
  let bytes=0;for(const f of files){node.files[f.plan.sha256]=f.bytes;bytes+=f.bytes.byteLength;}
  node.files['IMPORT-PLAN.json']=planBytes;node.files['READY.json']=enc.encode(JSON.stringify({schema:1,project_id:project,handoff:name,plan_sha256:digest,plan_bytes:planBytes.byteLength,plan_code:plans.planCode(digest),files:files.length,bytes,items:{files:files.length,human_receipts:0,feedback:0,provider_observations:0},built_at:'2026-10-08T12:00:00.000Z',claimed_by:null}));return node;};
 const missing=name=>Object.assign(new Error(name),{name});
 // A stand-in for the browser's folder handle. Every file opened, every permission asked and every attempt to write is written down.
 const seen={reads:[],asked:0,prompts:0,writes:0};let access='granted';
 const dir=node=>({kind:'directory',name:node.name,
  async getFileHandle(name,options){if(options?.create)seen.writes++;if(!(name in node.files))throw missing('NotFoundError');return {kind:'file',name,async getFile(){seen.reads.push(name);return new File([node.files[name]],name,{lastModified:1});},async createWritable(){seen.writes++;throw missing('NotAllowedError');}};},
  async getDirectoryHandle(name,options){if(options?.create)seen.writes++;if(!node.dirs[name])throw missing('NotFoundError');return dir(node.dirs[name]);},
  entries(){const list=[...Object.values(node.dirs).map(d=>[d.name,{kind:'directory',name:d.name}]),...Object.keys(node.files).map(n=>[n,{kind:'file',name:n}])];return (async function*(){for(const e of list)yield e;})();},
  async queryPermission(){seen.asked++;return access;},async requestPermission(){seen.prompts++;return 'granted';},async removeEntry(){seen.writes++;}});
 const a=fileOf('ext-a','SYNTHETIC-a.txt','SYNTHETIC a'),b=fileOf('ext-b','SYNTHETIC-b.txt','SYNTHETIC b'),first=handoff([a,b]),root={name:'cove-outbox',dirs:{[first.name]:first},files:{}};
 const kept=new Map([[F.folderKey(V,P),{viewer_id:V,project_id:P,purpose:'handoff',name:root.name,saved_at:iso(T0),handle:dir(root)}]]),store={async get(key){return kept.get(key);},async set(){seen.writes++;},async delete(){seen.writes++;}};
 // What the Site has saved for the commercial, as its read gives it.
 const records=[],state=(more={})=>({viewer_id:V,mode:'pilot',line:{project_id:P,revision:records.length,evidence:{records:[...records],claims:[],notes:[],provider_observations:[]}},source_assets:records.map(r=>({id:r.id,available:true})),...more});
 const save=f=>records.push({id:'id-'+(records.length+1),external_id:f.plan.external_id,hash:f.plan.sha256,size:f.plan.size_bytes,kind:f.plan.kind,name:f.plan.name,mime:f.plan.mime,source_time:null,provenance:f.plan.provenance,limitations:f.plan.limitations,supersedes:null,related_ids:[]});
 const gets=[];let reply=()=>({status:200,json:state()});const get=async at=>{gets.push(at);return reply(at);};
 const look=(more={},ids=[P])=>H.handoffsReady(V,ids,get,{store,now:T0,...more});
 // Nothing of it is saved: one hand-off, two items to record. It asked the browser, raised no prompt, read the two descriptions and no copy, and made one read of this commercial.
 assert.deepEqual(await look(),[{project_id:P,handoffs:1,record:2}]);assert.deepEqual(gets,['/api/production-line?project_id=cove']);assert.ok(seen.asked>0);assert.deepEqual([...new Set(seen.reads)].sort(),['IMPORT-PLAN.json','READY.json']);
 // One file saved leaves one to record. All saved, and the hand-off is not offered.
 save(a);assert.deepEqual(await look(),[{project_id:P,handoffs:1,record:1}]);save(b);assert.deepEqual(await look(),[]);
 // The same hand-offs are not compared with the Site again until that answer is old, unless the look is asked to start anew. A change in the folder is seen at once.
 records.length=0;const memo=new Map();gets.length=0;assert.deepEqual(await look({memo}),[{project_id:P,handoffs:1,record:2}]);save(a);save(b);assert.deepEqual(await look({memo}),[{project_id:P,handoffs:1,record:2}],'Within five minutes the last answer stands');assert.equal(gets.length,1);
 assert.deepEqual(await look({memo,now:T0+H.HANDOFF_RECHECK_MS}),[]);assert.equal(gets.length,2);records.length=0;assert.deepEqual(await look({memo,now:T0+H.HANDOFF_RECHECK_MS+1000}),[]);assert.deepEqual(await look({memo,now:T0+H.HANDOFF_RECHECK_MS+2000,fresh:true}),[{project_id:P,handoffs:1,record:2}]);assert.equal(gets.length,3);
 const later=handoff([fileOf('ext-c','SYNTHETIC-c.txt','SYNTHETIC c')],'20261008T130000Z');root.dirs[later.name]=later;assert.deepEqual(await look({memo,now:T0+H.HANDOFF_RECHECK_MS+3000}),[{project_id:P,handoffs:2,record:3}]);assert.equal(gets.length,4);
 // A hand-off made for another commercial, and one whose plan was changed after it was finished, are never offered and cost no read by themselves.
 gets.length=0;const foreign=handoff([fileOf('ext-d','SYNTHETIC-d.txt','SYNTHETIC d')],'20261008T140000Z','sample-a'),tampered=handoff([fileOf('ext-e','SYNTHETIC-e.txt','SYNTHETIC e')],'20261008T150000Z');tampered.files['IMPORT-PLAN.json']=enc.encode(new TextDecoder().decode(tampered.files['IMPORT-PLAN.json']).replace('SYNTHETIC-e.txt','SYNTHETIC-x.txt'));
 const only=(node,name='one-outbox')=>{kept.set(F.folderKey(V,P),{viewer_id:V,project_id:P,purpose:'handoff',name,saved_at:iso(T0),handle:dir({name,dirs:{[node.name]:node},files:{}})});};
 only(foreign);assert.deepEqual(await look(),[]);only(tampered);assert.deepEqual(await look(),[]);assert.deepEqual(gets,[]);
 kept.set(F.folderKey(V,P),{viewer_id:V,project_id:P,purpose:'handoff',name:root.name,saved_at:iso(T0),handle:dir(root)});
 // A folder the browser wants a click for is left alone: no prompt is raised from this page, nothing in it is opened and nothing is asked of the Site.
 for(const state of ['prompt','denied']){access=state;gets.length=0;seen.reads.length=0;assert.deepEqual(await look(),[]);assert.deepEqual(gets,[]);assert.deepEqual(seen.reads,[]);}access='granted';
 // Another account, another commercial, a browser that keeps nothing: nothing is found and nothing is asked.
 gets.length=0;assert.deepEqual(await H.handoffsReady('viewer-2',[P],get,{store,now:T0}),[]);assert.deepEqual(await look({},['sample-a']),[]);assert.deepEqual(await H.handoffsReady(V,[P],get,{store:null,now:T0}),[]);assert.deepEqual(await H.handoffsReady(V,[P],get,{store:{async get(){throw new Error('The browser store is busy');}},now:T0}),[]);assert.deepEqual(gets,[]);
 // An answer for another account, another workspace or another commercial is believed for nothing, and neither is a refusal or no answer.
 for(const bad of [()=>({status:200,json:state({viewer_id:'viewer-2'})}),()=>({status:200,json:state({mode:'validation'})}),()=>({status:200,json:{...state(),line:{project_id:'sample-a',revision:0}}}),()=>({status:200,json:{...state(),source_assets:'none'}}),()=>({status:403,json:{error:'The production line is not enabled for this commercial.'}}),()=>({status:401,json:null}),()=>({status:0,json:null}),()=>({status:200,json:null})]){reply=bad;assert.deepEqual(await look(),[]);}
 reply=()=>({status:200,json:state()});
 // One commercial whose folder cannot be listed never hides another's hand-off.
 kept.set(F.folderKey(V,'sample-a'),{viewer_id:V,project_id:'sample-a',purpose:'handoff',name:'broken',saved_at:iso(T0),handle:{kind:'directory',name:'broken',async getFileHandle(){throw new Error('The disk went away');},async getDirectoryHandle(){throw new Error('The disk went away');},entries(){throw new Error('The disk went away');},async queryPermission(){return 'granted';}}});
 assert.deepEqual(await look({},['sample-a',P]),[{project_id:P,handoffs:2,record:3}]);
 // From first to last: no prompt, no write to the folder or to what the browser keeps, and every request a read of one commercial's own address.
 assert.equal(seen.prompts,0);assert.equal(seen.writes,0);}

// THE PAGE. What it is held to, read from its source.
{const page=fs.readFileSync(app('inbox/page.tsx'),'utf8'),client=fs.readFileSync(app('inbox/inbox-client.tsx'),'utf8'),sheet=fs.readFileSync(app('inbox/accounts-sheet.tsx'),'utf8'),ready=fs.readFileSync(app('inbox/handoff-ready.ts'),'utf8'),review=fs.readFileSync(app('page.tsx'),'utf8');
 // Sign-in is asked for the same way the review page asks, with this page's own address to come back to, and the page reads nothing before it.
 // Only then is the first overview built, by the same builder that answers the screen's own read.
 assert.match(review,/const user=await requireUser\(/);assert.match(page,/const user=await requireUser\('\/production-line\/inbox'\);\n  let initial:unknown=null;\n  try \{await loadRegistered\(\);initial=await overview\(\);\} catch \{/);assert.ok(page.indexOf('requireUser(')<page.indexOf('await loadRegistered()')&&page.indexOf('await loadRegistered()')<page.indexOf('await overview()'),'sign-in first, then the registered commercials, then the overview');assert.match(page,/import \{overview\} from '\.\.\/\.\.\/\.\.\/server\/production-line\/overview';/);
 assert.match(page,/export const dynamic='force-dynamic';/);assert.match(page,/import '\.\.\/glass\.css';\nimport '\.\/inbox\.css';/);assert.doesNotMatch(page,/readLine|database\(|fetch\(/);
 // It refreshes itself every 15 seconds while it is visible, and the browser tab carries the count.
 assert.equal(I.REFRESH_MS,15000);assert.match(client,/const seen=\(\)=>\{if\(document\.visibilityState==='visible'\)void refresh\(\);\};/);assert.match(client,/setInterval\(seen,REFRESH_MS\)/);assert.match(client,/useEffect\(\(\)=>\{document\.title=tab;\},\[tab\]\);/);
 // Overview refreshes only read. A separate owner-tap callback can answer or dismiss a question through the durable save helper and read its receipt.
 assert.equal((client.match(/fetch\(/g)||[]).length,3);assert.match(client,/fetch\(path,\{cache:'no-store',credentials:'same-origin',redirect:'manual'\}\)/);assert.equal((client.match(/method:'POST'/g)||[]).length,1);assert.doesNotMatch(client,/localStorage\.setItem|method:'PUT'/);
 assert.match(client,/answerAsk:async\(projectId,payload,success\)=>/);assert.match(client,/saveInboxAsk\(localStorage,viewerId,projectId,payload,/);assert.match(client,/fetch\(endpoint\+'&request_id='\+encodeURIComponent\(eventId\)/);assert.match(client,/redirect:'manual',signal:AbortSignal.timeout\(30000\)/);
 assert.doesNotMatch(client,/overviewFromSnapshots|commercialFromSnapshot|gateFor|railFor|PROJECT_POLICY/);assert.equal(I.overviewFromSnapshots,undefined);assert.equal(I.commercialFromSnapshot,undefined);
 // The other save is a typed balance from the accounts sheet: a POST of that one action, never following a redirect.
 assert.equal((sheet.match(/fetch\(/g)||[]).length,1);assert.match(sheet,/fetch\(request\.path,\{method:'POST',headers:\{'Content-Type':'application\/json'\},body:JSON\.stringify\(request\.body\),cache:'no-store',credentials:'same-origin',redirect:'manual'\}\)/);
 assert.deepEqual([...new Set([...sheet.matchAll(/action:'([a-z_]+)'/g)].map(m=>m[1]))],['record_account_reading']);assert.match(sheet,/event_id:eventPrefix\(projectId\)\+unique/);assert.doesNotMatch(sheet,/expected_revision|validation|PUT|localStorage/);assert.match(sheet,/import AccountReadingForm from '\.\.\/account-reading-form';/);
 // The look into a remembered hand-off folder holds no request of its own, never asks the browser for more than it already gives, and never writes.
 assert.doesNotMatch(ready,/fetch\(|askToWrite|readwrite|createWritable|removeEntry|requestPermission|rememberFolder|forgetFolder|pickFolder|showDirectoryPicker|method:|body:/);assert.match(ready,/await readAccess\(kept\.folder\)!=='granted'/);assert.doesNotMatch(client,/askToWrite|readwrite|requestPermission|pickFolder|showDirectoryPicker/);
 // The first paint comes from the server, so a poster can fail before the screen is there to hear it. The screen looks at the picture once when it takes over,
 // and one that is already broken gives way to "No preview" exactly as one that fails later does. (Seen in a real browser on loopback with the poster request failed.)
 assert.match(client,/useEffect\(\(\)=>\{const node=drawn\.current;if\(!node\|\|!src\)return;const broken=node instanceof HTMLImageElement\?node\.complete&&!node\.naturalWidth:!!node\.error;if\(broken\)queueMicrotask\(\(\)=>setFailed\(src\)\);\},\[src\]\);/);assert.equal((client.match(/onError=\{\(\)=>setFailed\(poster\.src\)\}/g)||[]).length,2);
 // The meter is the application's own, with the clock that is never older than the data on screen.
 assert.match(client,/meterFor\(DEFAULT_ACCOUNTS,overview\?\.account_readings\|\|\[\],now\)/);assert.match(client,/meterClock\(state\.now,state\.overview\?\.server_time\)/);assert.match(client,/import \{Mark,MarkArt,Glyph,LOOK,/);}

// Pages to look at, written only when asked for.
if(process.env.TSDPL_INBOX_OUT){
 const out=path.resolve(process.env.TSDPL_INBOX_OUT);fs.mkdirSync(out,{recursive:true});
 const css=['app/globals.css','app/production-line/review.css','app/production-line/glass.css','app/production-line/inbox/inbox.css'].map(f=>'<link rel="stylesheet" href="file://'+path.join(root,f)+'">').join('');
 const art=(sky,wall,sign,text)=>'data:image/svg+xml;utf8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900"><rect width="1600" height="900" fill="'+sky+'"/><rect x="190" y="120" width="1220" height="650" fill="'+wall+'"/><rect x="500" y="176" width="600" height="118" rx="16" fill="'+sign+'"/><text x="800" y="263" text-anchor="middle" font-family="Georgia,serif" font-size="82" font-weight="700" fill="#fff6df">'+text+'</text><rect y="770" width="1600" height="130" fill="#c9c1b2"/></svg>');
 // A sheet is a dialog the page opens itself; in a page written to disk it is shown open.
 const page=(name,state)=>fs.writeFileSync(path.join(out,name+'.html'),'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'+css+'<body style="margin:0;background:#07080a">'+render(state).replace('<dialog class="lg-sheet','<dialog open class="lg-sheet').replace(/<video src="[^"]*"[^>]*>(?:<\/video>)?/g,'<img src="'+art('#0b1020','#23252c','#0b1513','OPEN LATE')+'" alt="">').replace(/<img src="\/api\/production-line[^"]*"/g,'<img src="'+art('#bcdaf6','#f7f1e4','#17352f','SAMPLE_A&#39;S')+'"'));
 page('several',{overview,now:T0,ready:[{project_id:'sample-a',handoffs:1,record:12}]});
 {const hf=(minor,scale=2)=>({amount_minor:minor,scale}),went=(more={})=>({step_id:'s7:reference',decision:'changes_requested',at:iso(T0-4*MIN),session:true,carried:false,carried_at:null,seen_at:null,unsure:false,...more});
  page('figures',{overview:I.readOverview({...several,commercials:[{...several.commercials[2],figures:{credits:{spent:hf(2750),kept:hf(2200),sent_back:hf(550)},first_pass:[{key:'stills',decided:8,approved_first:5}],next_opens:null},last_decision:went({carried:true,seen_at:iso(T0-12000)})},
   {...several.commercials[1],relay:{last_seen:iso(T0-9*MIN),last_carried:null},figures:{credits:{spent:hf(1200),kept:hf(0),sent_back:hf(1200)},first_pass:[{key:'stills',decided:2,approved_first:0}],next_opens:null},last_decision:went({step_id:'s2:reference'})},{...several.commercials[0],figures:{credits:null,first_pass:[],next_opens:null}},several.commercials[3],several.commercials[4]]}),now:T0});}
 page('nothing',{overview:I.readOverview({...several,account_readings:[],commercials:several.commercials.map(c=>({...c,waiting:[],waiting_count:0}))}),now:T0});
 page('first',{});
 page('offline',{overview,now:T0+MIN,problem:'offline',checked:T0});
 page('accounts',{overview,now:T0,sheet:true});
 page('unread',{overview:I.readOverview({...several,commercials:[{project_id:'cove',title:'Sample B commercial',stage:'review',unread:true},several.commercials[3],several.commercials[4]]}),now:T0});
 page('unread-mixed',{overview:I.readOverview({...several,commercials:[several.commercials[2],{project_id:'cove',title:'Sample B commercial',stage:'review',unread:true,relay:{last_seen:iso(T0-9*MIN),last_carried:null}},several.commercials[0]]}),now:T0});
 page('setup',{overview:I.readOverview({...several,commercials:[several.commercials[2],{...several.commercials[1],waiting:[],waiting_count:0,with_producer:0,shots_done:0,shots_total:0,rail:rail(cells(L,L,L,L),[],cells(L,L,L)),poster:null,holds:0},several.commercials[0]]}),now:T0});
 page('long',{overview:I.readOverview({...several,commercials:[{...several.commercials[2],title:'A commercial with a long name that has to wrap on a phone',waiting:Array.from({length:9},(_,i)=>({step_id:'s'+(i+1)+':reference',title:'A long shot title that goes on for a while, number '+(i+1)+' · photographic reference',version_id:uuid(),number:i+1,tier:null,since:iso(T0-(i+1)*7*MIN)})),waiting_count:9,rail:rail(cells(A,A,A,A),Array.from({length:40},(_,i)=>[i<9?W:P,L]),cells(L,L,L)),shots_total:40},several.commercials[1]]}),now:T0});
}

// THE PAGE ON LOOPBACK. Signed in it answers 200 with what waits on him already drawn; signed out it is refused exactly as the review page is.
const pure=process.argv.includes('--pure');
if(!pure){
 const base=process.env.TSDPL_TEST_URL||'http://127.0.0.1:5175';assert.ok(['127.0.0.1','localhost','[::1]'].includes(new URL(base).hostname),'This suite is local only');
 const cookie={Cookie:'tsdpl_local_auth=1'},get=(route,headers=cookie)=>fetch(base+route,{headers,redirect:'manual'});
 for(let i=0;i<60;i++){try{if((await fetch(base+'/api/health',{headers:cookie})).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
 // The heading is the count, or the count with a commercial that could not be checked, or that alone.
 const HEADLINE=/<h1 class="lg-h1">(Nothing waits on you|\d+ things? waits? on you(, and [^<]+ could not be checked)?|Could not check [^<]+)<\/h1>/;
 const signedIn=await get('/production-line/inbox');assert.equal(signedIn.status,200,'The home page did not answer 200 signed in');
 const body=await signedIn.text();assert.match(body,/Production Line/);assert.match(body,/<title>Waiting on you · TSD Production Line<\/title>/);assert.match(body,/inbox-page/);
 // The first paint has data: the headline is already the count, one tile for each account is there, and nothing says it is still checking.
 assert.match(body,HEADLINE,'The first paint carries the headline');assert.doesNotMatch(body,/Checking what waits on you/);assert.equal((body.match(/<button type="button" class="lg-meter/g)||[]).length,6,'The first paint carries one tile for each of the six test accounts');
 // Signed out, nothing of it is sent: the same redirect the review page gives, to sign-in, with this page to come back to.
 const refusedReview=await get('/production-line',{}),refused=await get('/production-line/inbox',{});
 assert.equal(refused.status,refusedReview.status);assert.ok(refused.status>=300&&refused.status<400,'Signed out, the home page answered '+refused.status);
 const to=new URL(refused.headers.get('location'),base),toReview=new URL(refusedReview.headers.get('location'),base);assert.equal(to.pathname,toReview.pathname);assert.equal(to.pathname,'/sign-in');assert.equal(to.searchParams.get('return_to'),'/production-line/inbox');assert.equal(toReview.searchParams.get('return_to'),'/production-line');
 {const sent=await refused.text();for(const hidden of ['lg-wcard','lg-wrow','lg-meter','asset_id=','No reading yet','waits on you'])assert.ok(!sent.includes(hidden),'Signed out, the page carries '+hidden);}
 // The page's own loader against this server: one read, of the overview.
 const reads=[],live=await I.loadOverview(async at=>{reads.push(at);const r=await get(at);let json=null;try{json=await r.json();}catch{}return {status:r.status,json};});
 assert.equal(live.ok,true,'The page could not read what waits on the owner from this server');assert.deepEqual(reads,['/api/production-line?overview=1']);for(const c of live.overview.commercials)assert.ok(Object.hasOwn(PROJECT_POLICY,c.project_id),'An unlisted commercial was shown: '+c.project_id);
 const pilot=live.overview.commercials.find(c=>c.project_id==='pilot');assert.ok(pilot,'The pilot is on the home page');assert.ok(['review','intake','disabled'].includes(pilot.stage));
 for(const c of live.overview.commercials)for(const item of c.waiting){assert.match(item.step_id,/^[A-Za-z0-9:-]+$/);assert.ok(item.version_id);}
 // A poster is addressed exactly as the read gives it, and that address answers with the picture.
 for(const c of live.overview.commercials.filter(c=>c.poster)){assert.equal(c.poster.url,'/api/production-line?project_id='+encodeURIComponent(c.project_id)+'&asset_id='+encodeURIComponent(c.poster.asset_id),'The read gave a poster address this page does not use as given');const card=I.inboxView(live.overview,Date.now()).cards.find(one=>one.project_id===c.project_id);if(card){assert.equal(card.poster.src,c.poster.url);const picture=await get(card.poster.src);assert.equal(picture.status,200);assert.match(picture.headers.get('content-type')||'',/^image\//);await picture.arrayBuffer();}}
 const drawn=render({overview:live.overview,now:Date.now()});assert.match(drawn,HEADLINE);assert.equal((drawn.match(/<button type="button" class="lg-meter/g)||[]).length,6);
 // What the server page drew first is what the screen draws from the same read: the same headline and the same cards.
 {const served=/<h1 class="lg-h1">([^<]*)<\/h1>/.exec(body)[1],again=/<h1 class="lg-h1">([^<]*)<\/h1>/.exec(drawn)[1];assert.equal(served.replace(/&#x27;/g,"'"),again.replace(/&#x27;/g,"'"));assert.equal((body.match(/<article class="lg-wcard">/g)||[]).length,(drawn.match(/<article class="lg-wcard">/g)||[]).length);}
 // Signed out, the loader says so and shows nothing.
 assert.deepEqual(await I.loadOverview(async at=>{const r=await get(at,{});let json=null;try{json=await r.json();}catch{}return {status:r.status>=300&&r.status<400?401:r.status,json};}),{ok:false,problem:'signed_out'});
 // A TYPED BALANCE, as the sheet sends it, against this server. Each of these is refused before anything is saved, so the suite leaves no reading behind.
 const target=S.openCommercial(live.overview.commercials);
 if(target){
  const origin=new URL(base).origin,before=JSON.stringify(live.overview.account_readings),typed=F2=>S.readingPost(target,{action:'record_account_reading',account_id:'producer',...F2},crypto.randomUUID());
  const send=async(request,headers)=>{const r=await fetch(base+request.path,{method:'POST',headers,body:JSON.stringify(request.body),redirect:'manual'});let json=null;try{json=await r.json();}catch{}return {status:r.status,json};};
  const own={...cookie,'Content-Type':'application/json',Origin:origin};
  // A number that is no balance: the Site takes the request as this commercial's own, from this page, and refuses the number in its own words.
  const bad=await S.sendReading(target,typed({credits:{amount_minor:-5,scale:0}}).body,{current:null},request=>send(request,own));assert.equal(bad.saved,false);assert.match(bad.problem,/Nothing was saved\.$/);assert.doesNotMatch(bad.problem,/did not answer|Signed out|HTTP \d/,'The Site read the request and refused the number: '+bad.problem);
  const unknown=await send(typed({account_id:'no-such-account',credits:{amount_minor:5,scale:0}}),own);assert.equal(unknown.status,400,JSON.stringify(unknown.json));
  // Without the page's own Origin it is not the owner's own act, and from another site it is refused outright.
  const noOrigin=await send(typed({credits:{amount_minor:5,scale:0}}),{...cookie,'Content-Type':'application/json'});assert.equal(noOrigin.status,403);assert.match(noOrigin.json.error,/from the signed-in production line page/);
  const foreign=await send(typed({credits:{amount_minor:5,scale:0}}),{...own,Origin:'https://example.invalid'});assert.equal(foreign.status,403);
  // Signed out it goes nowhere, and a request ID that is not this commercial's own is not taken.
  const signedOut=await send(typed({credits:{amount_minor:5,scale:0}}),{'Content-Type':'application/json',Origin:origin});assert.ok(signedOut.status===401||(signedOut.status>=300&&signedOut.status<400),'Signed out, a typed balance answered '+signedOut.status);
  if(PROJECT_POLICY[target].default_stage!=='review'){const other=typed({credits:{amount_minor:5,scale:0}});other.body.event_id='not-this-commercial:'+crypto.randomUUID();assert.ok((await send(other,own)).status>=400);}
  const after=await I.loadOverview(async at=>{const r=await get(at);return {status:r.status,json:await r.json()};});assert.equal(JSON.stringify(after.overview.account_readings),before,'A refused balance left a reading behind');
 }
}
console.log('PASS: home page'+(pure?' (fixtures only)':'')+'. The count of everything waiting and how long the oldest has waited; one card per commercial in review with its poster as the read addresses it, the compact rail, shots done and what is with the producer; every waiting row a link that carries its step and its exact version; one primary button that opens the oldest; a link to each open commercial\'s relay window with what was last heard from it; a closed commercial and one at intake shown quietly with what he can do there, and never counted; a commercial the Site could not read said to be that; one line of the figures the bar shows and where the newest decision has got to, each only when the read carries it; a hand-off row only for a remembered folder that holds something to record, found with no prompt and no write; the account tiles open a sheet with each reading, who reported it and when, and a typed balance goes once, to an open commercial, under that commercial\'s own request ID; a missing reading as words and never zero, an old reading flagged; nothing waiting says so with no bar; imported and session text drawn as text; a read that is missing fields shows nothing and never throws; the overview is the only read'+(pure?'':'; 200 signed in on loopback with the first paint already drawn, and refused signed out exactly as the review page is')+'.');
