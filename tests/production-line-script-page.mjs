// THE SCRIPT PAGE. A script written in
// Markdown is read as a page: headings, lists, the beats as a table on a desk and as cards on a phone, each speaker picked out, a jump to each section on a phone,
// and "Show the file as written" for the exact characters. This suite holds it to three things: every word of the file is on the page in the order the file
// has it; nothing in the file is ever drawn as markup or opened as a link; and the file as written is the text the plain view always drew.
// Pure and local: no server, no browser. TSDPL_SCRIPT_FILES, a list of paths split by ":", also checks real scripts on this computer for the first rule.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';
import React from 'react';
import {jsx} from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import {importTs,tsModuleUrl} from '../scripts/production-line/load-ts.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),app=name=>path.join(root,'app/production-line',name);
// A .tsx file is compiled into a folder of its own beside its neighbours, as production-line-screen.mjs does, and the folder is removed when the suite ends.
const compiledTsx=new Map(),builtTsx=fs.mkdtempSync(path.join(os.tmpdir(),'tsdpl-script-page-'));process.on('exit',()=>{try{fs.rmSync(builtTsx,{recursive:true,force:true});}catch{/* The system clears its own temporary folder. */}});
function tsxUrl(file){
 file=path.resolve(file);if(compiledTsx.has(file))return compiledTsx.get(file);
 const built=path.join(builtTsx,compiledTsx.size+'-'+path.basename(file).replace(/\.tsx?$/,'')+'.mjs'),url=pathToFileURL(built).href;compiledTsx.set(file,url);
 const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const linked=out.replace(/^import\s+['"][^'"]+\.css['"];?\s*$/mg,'').replace(/^((?:import|export)\s+(?:[^;'"]*?\sfrom\s+)?)(['"])([^'"]+)\2/mg,(_,keyword,quote,spec)=>{
  if(!spec.startsWith('.')&&!spec.startsWith('@/'))return keyword+JSON.stringify(import.meta.resolve(spec));
  const from=spec.startsWith('@/')?path.join(root,spec.slice(2)):path.resolve(path.dirname(file),spec),target=[from+'.tsx',from+'.ts',from].find(f=>fs.existsSync(f)&&fs.statSync(f).isFile());assert.ok(target,'Cannot resolve '+spec+' from '+file);
  return keyword+JSON.stringify(target.endsWith('.tsx')||spec.startsWith('@/')?tsxUrl(target):tsModuleUrl(target));});
 fs.writeFileSync(built,linked);return url;
}
const M=await importTs(path.join(root,'lib/production-line/script-markdown.ts')),V=await import(tsxUrl(app('script-view.tsx')));
const render=(component,props)=>renderToStaticMarkup(jsx(component,props));
// &amp; is read last, so the characters &lt; written in the file come back as they are.
const textOf=html=>html.replace(/<[^>]+>/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/&nbsp;|\u00a0/g,' ').replace(/&amp;/g,'&');
const tokens=text=>text.match(/[\p{L}\p{N}]+/gu)||[];
// The words of the formatted page, in order, against the words of the file. The page leaves out marks only, never a word.
// Only the article is counted: the section buttons and the toggle above it are the page's own words.
function keepsEveryWord(text,what){const html=render(V.ScriptPage,{text,hidden:0}),body=/<article class="lg-sc">[\s\S]*<\/article>/.exec(html)[0],page=tokens(textOf(body)),file=tokens(text);
 const at=page.findIndex((w,i)=>w!==file[i]);assert.equal(at===-1&&page.length===file.length,true,what+': the page differs from the file at word '+(at===-1?Math.min(page.length,file.length):at)+': page "'+page.slice(Math.max(0,at-3),at+4).join(' ')+'" file "'+file.slice(Math.max(0,at-3),at+4).join(' ')+'"');}
const done=[];

// A synthetic script shaped like the scripts the sessions write (a few episodes of a series): a title, bold-led notes, a changes table, the beats
// with every speaker inside its cell, the spoken lines in a fenced block, the on-screen text in another, a numbered list and a quote.
const SCRIPT=`# Episode 99: SYNTHETIC (script v2, approved)

The words come from the client's PDF \`~/Downloads/Synthetic.pdf\` (the owner, 10-22: "use the flood one"). Script only.
Production starts on the owner's go.

- **Client:** Dr. Synthetic Agent CLU, ChFC. No carrier name anywhere.
- **Shape and length:** 9:16 native, about 40 s with the card, 66 spoken words.
  It runs on two lines.
- **Cast:** the agent and one fictional neighbor.

## Logline

A neighbor finally has a place on the water. *The water is his street.*

## Changes to the owner's words

| PDF line | v2 | Why |
|---|---|---|
| NEIGHBOR: "I wish somebody had told me that." | Cut. | It reads like a brochure. |
| AGENT: "Shot 3 cover it." | "Shot 3." | Deadpan, and still accurate. |

## Beats

| Time | On screen | Sound and lines |
|---|---|---|
| 0:00-0:09 | S1. The flood from frame one, \`9:16\` wide. | Easy music. NEIGHBOR (content): "Always wanted a place on the water." AGENT (dry): "You had a driveway this morning." |
| 0:09-0:11 | S2. Neighbor single, hopeful. | NEIGHBOR: "Shot 2, right?" |
| 0:11-0:16 | S3. Agent single, a pipe \\| in the cell. | AGENT: "Shot 3." |

## Spoken lines, verbatim

\`\`\`
NEIGHBOR: Always wanted a place on the water.
AGENT (dry): You had a driveway this morning.
DR. SYNTHETIC (V.O.): Let's get your trash can back first.
\`\`\`

## On-screen text, verbatim

\`\`\`text
Dramatization
Dr. Synthetic Agent CLU, ChFC
\`\`\`

## Production notes

1. Lock the porch plate first.
2. Then the [FEMA wait](https://www.fema.gov/flood) super, with file_name_v2 kept as it is.
   1. A nested step.

> The owner, 10-22: "Lock it with the four word changes."

---

Last line, 5 * 3 = 15, and an unclosed **mark stays.
`;

// 1. THE FILE INTO BLOCKS.
{
 const read=M.readScript(SCRIPT,'t');
 assert.deepEqual(read.sections.map(s=>s.title),['Logline',"Changes to the owner's words",'Beats','Spoken lines, verbatim','On-screen text, verbatim','Production notes'],'One section for each second-level heading');
 assert.deepEqual(read.sections.map(s=>s.id),['t-1','t-2','t-3','t-4','t-5','t-6']);
 assert.deepEqual(read.blocks.map(b=>b.t),['heading','para','list','heading','para','heading','table','heading','table','heading','code','heading','code','heading','list','quote','rule','para']);
 const [changes,beats]=read.blocks.filter(b=>b.t==='table');
 assert.deepEqual(changes.labels,['PDF line','v2','Why']);assert.deepEqual(beats.labels,['Time','On screen','Sound and lines']);assert.equal(beats.rows.length,3);
 assert.deepEqual(beats.rows[0][2].filter(p=>p.t==='who').map(p=>[p.name,p.how]),[['NEIGHBOR','content'],['AGENT','dry']],'Each speaker inside a cell is picked out, with the manner');
 assert.equal(M.plain(beats.rows[2][1]),'S3. Agent single, a pipe | in the cell.','A pipe written as \\| stays in its cell');
 const [spoken,onScreen]=read.blocks.filter(b=>b.t==='code');
 assert.equal(spoken.spoken,true);assert.deepEqual(spoken.lines.map(l=>[l.who,l.how,l.say]),[['NEIGHBOR',null,'Always wanted a place on the water.'],['AGENT','dry','You had a driveway this morning.'],['DR. SYNTHETIC','V.O.',"Let's get your trash can back first."]]);
 assert.equal(onScreen.spoken,false);assert.equal(onScreen.info,'text');
 const notes=read.blocks.find((b,i)=>b.t==='list'&&i>10);assert.deepEqual(notes.items.map(x=>[x.depth,x.mark]),[[0,'1.'],[0,'2.'],[1,'1.']],'A numbered list keeps its numbers as written');
 const lead=read.blocks[2];assert.equal(lead.items[1].lines.length,2,'A line that continues an item stays with it');
 done.push('the file is read into headings, lists, tables, quotes and fenced blocks');
}

// 2. INSIDE A LINE.
{
 const parts=M.inline('**Client:** a *quiet* `code|pipe` [FEMA](https://fema.gov) and file_name_v2 and 5 * 3 and \\*not italic\\* and **open');
 assert.deepEqual(parts.map(p=>p.t),['strong','text','em','text','code','text','link','text']);
 assert.equal(M.plain(parts),'Client: a quiet code|pipe FEMA and file_name_v2 and 5 * 3 and *not italic* and **open');
 assert.equal(parts[6].to,'https://fema.gov');
 assert.deepEqual(M.inline('Mr. Smith: not a speaker, Ok: neither, I: no').filter(p=>p.t==='who'),[],'Only a name in capitals, two letters or more, is a speaker');
 assert.deepEqual(M.inline('VO: yes').map(p=>p.t),['who','text']);
 assert.equal(M.isMarkdown('Episode 10-script-v4.md'),true);assert.equal(M.isMarkdown('SCRIPT.MARKDOWN'),true);assert.equal(M.isMarkdown('script.txt'),false);assert.equal(M.isMarkdown('notes.md.txt'),false);
 done.push('bold, italics, code, links and speakers inside a line, with every unclosed mark kept as a character');
}

// 3. EVERY WORD OF THE FILE IS ON THE PAGE, IN ORDER.
{
 keepsEveryWord(SCRIPT,'synthetic script');
 const odd='| a | b |\n|---|---|\n| one | two | three extra |\n\n```\nnever closed\nNAME: line';
 keepsEveryWord(odd,'a row with more cells than its head, and a fence never closed');
 keepsEveryWord('#\n\n## \n\n- \n\n```js\n```\n','empty heading, item and fence');
 for(const file of (process.env.TSDPL_SCRIPT_FILES||'').split(':').filter(Boolean))keepsEveryWord(fs.readFileSync(file,'utf8').replace(/\r\n?/g,'\n'),path.basename(file));
 done.push('every word of the file is on the page in the order the file has it'+(process.env.TSDPL_SCRIPT_FILES?' (and in '+process.env.TSDPL_SCRIPT_FILES.split(':').length+' real scripts)':''));
}

// 4. NOTHING IN THE FILE IS DRAWN AS MARKUP OR OPENED AS A LINK.
{
 const hostile='# Title <script>alert(1)</script>\n\n<img src=x onerror=alert(2)>\n\n[link](javascript:alert(3)) <a href="https://evil.example">x</a> <b style="color:red">bold</b>\n\n| <i>x</i> | y |\n|---|---|\n| <svg onload=alert(4)> | `<style>body{}</style>` |\n\n```\n<iframe src=x></iframe>\n```\n&lt;b&gt;';
 const html=render(V.ScriptPage,{text:hostile,hidden:0});
 // Every real tag on the page is one the page draws itself, and none carries a link, a handler or a style. A tag the file holds is only its characters.
 const tags=[...html.matchAll(/<([a-z][a-z0-9]*)([^>]*)>/g)];
 assert.deepEqual([...new Set(tags.map(t=>t[1]))].filter(t=>!['div','button','nav','article','h2','h3','h4','p','span','strong','em','code','ul','li','blockquote','hr','table','thead','tbody','tr','th','td','br'].includes(t)),[],'Every tag in the file stays the characters it is');
 for(const [,name,attrs] of tags)assert.doesNotMatch(attrs,/\s(?:href|src|on[a-z]+|style)=/,name+' carries no link, source, handler or style from the file');
 for(const kept of ['&lt;script&gt;alert(1)&lt;/script&gt;','&lt;img src=x onerror=alert(2)&gt;','(javascript:alert(3))','&lt;a href=&quot;https://evil.example&quot;&gt;','&amp;lt;b&amp;gt;','&lt;iframe src=x&gt;&lt;/iframe&gt;'])assert.ok(html.includes(kept),'Kept as text: '+kept);
 keepsEveryWord(hostile,'hostile markup');
 done.push('a tag, a script, a style or a link in the file is drawn as its own characters, and the page has no link at all');
}

// 5. THE PAGE ITSELF: the jump, the toggle, the file as written, and the plain view for a file that is not Markdown.
{
 const html=render(V.ScriptPage,{text:SCRIPT,hidden:0});
 assert.match(html,/^<div class="lg-rv-read" role="region" aria-label="The script, read in place" tabindex="0"><div class="lg-sc-bar"><nav class="lg-sc-jump" aria-label="Sections of the script">/);
 assert.equal((html.match(/<button type="button" title="/g)||[]).length,6,'One jump for each section');
 assert.match(html,/<button type="button" title="Spoken lines, verbatim">Spoken lines, verbatim<\/button>/);
 assert.match(render(V.ScriptPage,{text:'## Changes to the owner\'s words (approved 10-22)\n\nx\n\n## Beats\n\ny',hidden:0}),/<button type="button" title="Changes to the owner&#x27;s words \(approved 10-22\)">Changes to the owner&#x27;s words<\/button>/,'A jump drops a closing bracket from its name, and keeps the whole name as its title');
 assert.match(html,/<button type="button" class="lg-link lg-sc-raw" aria-pressed="false">Show the file as written<\/button>/);
 assert.match(html,/<table class="lg-sc-table is-timed">/);assert.equal((html.match(/<table class="lg-sc-table">/g)||[]).length,1,'A table whose first column is not a time is not drawn as beats');
 assert.match(html,/<td data-label="Sound and lines">Easy music\. <span class="lg-sc-who">NEIGHBOR<span class="lg-sc-how"> \(content\)<\/span><\/span> &quot;Always wanted a place on the water\.&quot;/);
 assert.match(html,/<div class="lg-sc-lines"><p class="lg-sc-line"><span class="lg-sc-who">NEIGHBOR<\/span><span class="lg-sc-say">Always wanted a place on the water\.<\/span><\/p>/);
 assert.match(html,/<div class="lg-sc-pre"><p class="lg-sc-info">text<\/p><p class="lg-sc-plain">Dramatization<\/p>/);
 // The page has its own title, so the file's headings sit one level under it: its title is a second-level heading, each section a third.
 assert.match(html,/<h2 class="lg-sc-h1">Episode 99: SYNTHETIC \(script v2, approved\)<\/h2>/);assert.match(html,/<h3 id="sc[A-Za-z0-9]*-1" class="lg-sc-h2">Logline<\/h3>/);
 assert.doesNotMatch(render(V.ScriptPage,{text:'# One\n\n## Only section\n\ntext',hidden:0}),/lg-sc-jump/,'A script with one section has nothing to jump between');
 assert.match(textOf(render(V.ScriptPage,{text:'A � here',hidden:1})),/1 character in this file that draws nothing or reorders text is shown as �\./,'The note on hidden characters stays');
 // The toggle: the page run through React's own hook dispatcher, as production-line-screen.mjs runs the decision bar. Its tap shows the file as written,
 // drawn exactly as the plain view draws it, and a second tap shows it formatted again.
 const hooks=React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE,slots=[];let at=0;
 const H={useState(init){const i=at++;if(!(i in slots))slots[i]={value:typeof init==='function'?init():init};const slot=slots[i];return [slot.value,next=>{slot.value=typeof next==='function'?next(slot.value):next;}];},useMemo(fn){at++;return fn();},useId(){at++;return ':r1:';},useRef(init){const i=at++;return slots[i]||(slots[i]={current:init});},useEffect(){at++;}};
 const draw=()=>{const was=hooks.H;hooks.H=H;at=0;try{return renderToStaticMarkup(V.ScriptPage({text:SCRIPT,hidden:0}));}finally{hooks.H=was;}};
 const find=(tree,test)=>{const walk=function*(n){if(Array.isArray(n)){for(const c of n)yield*walk(c);return;}if(!n||typeof n!=='object'||!n.props)return;yield n;yield*walk(n.props.children);};return [...walk(tree)].find(test);};
 const tree=()=>{const was=hooks.H;hooks.H=H;at=0;try{return V.ScriptPage({text:SCRIPT,hidden:0});}finally{hooks.H=was;}};
 find(tree(),el=>el.props.className==='lg-link lg-sc-raw').props.onClick();
 const raw=draw();assert.match(raw,/aria-pressed="true">Show it formatted<\/button>/);assert.doesNotMatch(raw,/lg-sc-jump|class="lg-sc"/);
 const plainView=render(V.ScriptText,{text:SCRIPT,hidden:0}),article=x=>/<article class="lg-script">[\s\S]*?<\/article>/.exec(x)[0];
 assert.equal(article(raw),article(plainView),'The file as written is the text the plain view draws, character for character');
 find(tree(),el=>el.props.className==='lg-link lg-sc-raw').props.onClick();assert.match(draw(),/aria-pressed="false">Show the file as written/);
 const view=fs.readFileSync(app('script-view.tsx'),'utf8');assert.match(view,/ return isMarkdown\(file\.name\)\?<ScriptPage text=\{read\.text\} hidden=\{read\.hidden\}\/>:<ScriptText text=\{read\.text\} hidden=\{read\.hidden\}\/>;/,'A file that is not Markdown keeps the plain view, line for line');
 assert.doesNotMatch(view,/dangerouslySetInnerHTML|innerHTML/,'The page never hands the file to the browser as markup');
 // A jump scrolls only the box the script scrolls in. scrollIntoView would also move the page's frame on a phone, under its header.
 assert.doesNotMatch(view,/scrollIntoView/);assert.match(view,/box\.scrollTo\(\{top:box\.scrollTop\+el\.getBoundingClientRect\(\)\.top-box\.getBoundingClientRect\(\)\.top-above\}\);/);
 done.push('a jump for each section, "Show the file as written" that draws the plain view exactly, and the plain view kept for a file that is not Markdown');
}

// 6. ON A PHONE: the beats become cards, the jump shows, and a spoken line puts the name above the words. On a desk the jump stays out of the way.
{
 const css=fs.readFileSync(app('review.css'),'utf8'),phone=css.slice(css.indexOf('/* A script written in Markdown, read as a page'));
 assert.match(phone,/\.lg-sc-jump\{display:none\}/);
 const narrow=phone.slice(phone.indexOf('@media(max-width:850px){'),phone.indexOf('/* The sweep:'));
 for(const rule of [/\.lg-sc-jump\{display:flex;/,/\.lg-sc-table tr\{margin:0 0 10px;padding:12px 14px;border-radius:var\(--lg-r-card\);/,/td\[data-label\]:not\(\[data-label=""\]\)::before\{content:attr\(data-label\);/,/\.lg-sc-line\{grid-template-columns:minmax\(0,1fr\);/])assert.match(narrow,rule);
 assert.doesNotMatch(phone,/border-radius:(?:1[2-9]|[2-9]\d)px|999px/,'Sharp corners, no pills');
 done.push('on a phone the beats are cards with their labels, the jump shows, and nothing is a pill');
}
// 7. PLAIN-TEXT STRUCTURE. A script written with its structure in
// words and capitals, as The The Walk's v11 is, reads as a title, sections, beat cards and labelled rows, with what is said and what goes on screen set apart.
{
 const SAME=['THE WALK · SYNTHETIC website spot · script v11','Lengths: :30 and a :15 cut from it. Shapes: 16:9 and 9:16.','','THE IDEA','You walk down one street in one continuous walk.','',
  'BEAT 1 · 0:00-0:07 · Model A','Picture: the shared walk toward the lens.','Voice-over (cloned voice, older engine): "Okay, that\'s supposed to be me." plus one of: "I don\'t walk like that." / "Look at my hands."','On screen: "AI-generated SYNTHETIC person" from 0.5 s.','',
  'BEAT 2 · 0:07-0:13 · Model B','Picture: behind the trunk, the same walk.','Card from 0:24.5: SYNTHETIC Marketing · Book a call. Small: "Made with AI".','',
  'SPOKEN LINES, WORD FOR WORD','Okay, that\'s supposed to be me.','That\'s closer.','','FAIR COMPARISON','Every model gets the same walking prompt.','Three rounds: 7.1, 7.5, 7.6.'].join('\n');
 const r=M.readScript(SAME,'t');
 assert.deepEqual(r.blocks.map(b=>b.t),['heading','rows','heading','para','beat','beat','heading','said','heading','para','rows']);
 assert.deepEqual([r.blocks[0].level,M.plain(r.blocks[0].c)],[1,'THE WALK · SYNTHETIC website spot · script v11'],'the first line is the title when the file has no Markdown heading');
 assert.deepEqual(r.sections.map(x=>x.title),['THE IDEA','BEAT 1','BEAT 2','SPOKEN LINES, WORD FOR WORD','FAIR COMPARISON'],'each caps section and each beat is a jump');
 const [b1,b2]=r.blocks.filter(b=>b.t==='beat');assert.deepEqual(b1.head,['BEAT 1','0:00-0:07','Model A']);
 assert.deepEqual(b1.body[0].rows.map(x=>[x.label,x.how]),[['Picture',null],['Voice-over','cloned voice, older engine'],['On screen',null]]);
 assert.deepEqual(b1.body[0].rows[1].c.filter(p=>p.t==='said').map(p=>p.v),['"Okay, that\'s supposed to be me."','"I don\'t walk like that."','"Look at my hands."'],'what is said is set apart, its quotation marks kept');
 assert.deepEqual(b1.body[0].rows[2].c.filter(p=>p.t==='screen').map(p=>p.v),['"AI-generated SYNTHETIC person"'],'what goes on screen is set apart');
 assert.deepEqual(b2.body[0].rows.map(x=>x.label),['Picture','Card from 0:24.5'],'a time inside a label keeps the label whole');
 assert.equal(r.blocks[7].lines.length,2,'a section of spoken lines is drawn as spoken lines');
 // Not a label: a sentence, a speaker's name in capitals, a long phrase; not a section: one word in capitals.
 for(const line of ['It was late. Then: nothing.','MORGAN: Hello there.','This is a much longer phrase than any label would be: text','"Quoted": text'])assert.ok(M.readScript('# T\n\n'+line).blocks.at(-1).t!=='rows',line);
 assert.equal(M.readScript('# T\n\nINTRO\nwords').blocks.at(-1).t,'para','one word in capitals opens no section');
 // A Markdown script reads as it always did: its marks lead, and its first line is no title.
 assert.equal(M.readScript('# Title\n\n**Picture:** words').blocks[1].t,'para');
 keepsEveryWord(SAME,'plain-text structure');
 const html=render(V.ScriptPage,{text:SAME,hidden:0});
 for(const mark of ['<section class="lg-sc-beat"','<span class="lg-sc-beat-t">0:00-0:07</span>','<dl class="lg-sc-rows">','<span class="lg-sc-said">','<span class="lg-sc-screen">','class="lg-sc-h2 is-caps"'])assert.ok(html.includes(mark),mark);
 done.push('a script written with its structure in words and capitals reads as a title, sections, beat cards and labelled rows, with what is said and what goes on screen set apart and every word kept');
}
console.log('PASS: script page. '+done.join('; '));
