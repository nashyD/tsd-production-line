// A SCRIPT WRITTEN IN MARKDOWN, READ AS A PAGE.
// The file is read into blocks of plain text: headings, paragraphs, lists, quotes, tables and fenced blocks, with bold, italics, code and links inside a line.
// Nothing in the file is ever taken as markup to run or draw: a link is its words and its address as text, and an HTML tag stays the characters it is.
// Every word of the file is kept, in order; only the Markdown marks themselves are drawn as layout. Import-free, so the suite loads it as it is.
// said: words in quotation marks in a line that is spoken (a voice-over, a line on camera). screen: words in quotation marks that go on screen. Both keep their marks.
export type Inline={t:'text';v:string}|{t:'strong';c:Inline[]}|{t:'em';c:Inline[]}|{t:'code';v:string}|{t:'link';c:Inline[];to:string}|{t:'who';name:string;how:string|null}|{t:'said';v:string}|{t:'screen';v:string};
export type Spoken={who:string|null;how:string|null;say:string};
export type Block=
 {t:'heading';level:number;c:Inline[];id:string|null;caps?:true}
 |{t:'para';lines:Inline[][]}
 |{t:'list';items:{depth:number;mark:string|null;lines:Inline[][]}[]}
 |{t:'quote';lines:Inline[][]}
 |{t:'rule'}
 |{t:'table';head:Inline[][];labels:string[];rows:Inline[][][]}
 |{t:'code';info:string;lines:Spoken[];spoken:boolean}
 // The plain-text structure sessions write in a script, read as layout. rows: "Picture: ...", "Voice-over (...): ..." lines, each a label,
 // what it names in brackets, and its text. beat: "BEAT 1 · 0:00-0:07 · Seedance 1.5 Pro" and the lines under it. said: a section of spoken lines, word for word.
 |{t:'rows';rows:{label:string;how:string|null;c:Inline[]}[]}
 |{t:'beat';head:string[];id:string;body:Block[]}
 |{t:'said';lines:Inline[][]};
export type ReadScript={blocks:Block[];sections:{id:string;title:string}[]};

// A speaker's name before a line, as scripts write it: "NARRATOR:", "HOMEOWNER (content):", "DR. REED (V.O.):". Two letters or more, all capitals.
const NAME="[A-Z][A-Z'’.\\-]+(?: [A-Z][A-Z'’.\\-]+){0,2}";
const WHO=new RegExp('(^|[\\s"“(])('+NAME+')(?: \\(([^()]{1,40})\\))?:(?=\\s|$)','g');
const SPOKEN=new RegExp('^('+NAME+')(?: \\(([^()]{1,40})\\))?:\\s+(.*)$');
const PUNCT=/[!-/:-@[-`{-~]/;
const isWord=(c:string|undefined)=>!!c&&/[\p{L}\p{N}]/u.test(c);

// Words before a name are kept as text; the name and its manner become one mark, and its colon is dropped.
function speakers(v:string):Inline[]{
 const out:Inline[]=[];let at=0;WHO.lastIndex=0;
 for(let m=WHO.exec(v);m;m=WHO.exec(v)){
  const start=m.index+m[1].length;if(start>at)out.push({t:'text',v:v.slice(at,start)});
  out.push({t:'who',name:m[2],how:m[3]??null});at=WHO.lastIndex;
 }
 if(at<v.length)out.push({t:'text',v:v.slice(at)});return out;
}
// One line of text into its inline parts. An opening mark with no closing mark is kept as the character it is.
export function inline(s:string):Inline[]{
 const out:Inline[]=[];let text='',i=0;
 const flush=()=>{if(text){out.push(...speakers(text));text='';}};
 while(i<s.length){
  const c=s[i];
  if(c==='\\'&&i+1<s.length&&PUNCT.test(s[i+1])){text+=s[i+1];i+=2;continue;}
  if(c==='`'){
   let n=0;while(s[i+n]==='`')n++;const fence='`'.repeat(n),end=s.indexOf(fence,i+n);
   if(end>i&&s[end+n]!=='`'){flush();out.push({t:'code',v:s.slice(i+n,end).replace(/^ (.*) $/,'$1')});i=end+n;continue;}
   text+=fence;i+=n;continue;
  }
  if((c==='*'||c==='_')&&s[i+1]===c&&!(c==='_'&&isWord(s[i-1]))){
   const end=s.indexOf(c+c,i+2);
   if(end>i+2&&!/\s/.test(s[i+2])&&!/\s/.test(s[end-1])&&!(c==='_'&&isWord(s[end+2]))){flush();out.push({t:'strong',c:inline(s.slice(i+2,end))});i=end+2;continue;}
  }
  if((c==='*'||c==='_')&&s[i+1]!==c&&!(c==='_'&&isWord(s[i-1]))&&s[i+1]&&!/\s/.test(s[i+1])){
   let end=-1;for(let j=i+2;j<s.length;j++){if(s[j]!==c)continue;if(s[j+1]===c){j++;continue;}if(!/\s/.test(s[j-1])&&!(c==='_'&&isWord(s[j+1]))){end=j;break;}}
   if(end>i+1){flush();out.push({t:'em',c:inline(s.slice(i+1,end))});i=end+1;continue;}
  }
  if(c==='['){
   const close=s.indexOf(']',i+1);
   if(close>i&&s[close+1]==='('){let shut=-1,depth=0;for(let j=close+2;j<s.length;j++){if(s[j]==='(')depth++;else if(s[j]===')'){if(!depth){shut=j;break;}depth--;}}if(shut>close){flush();out.push({t:'link',c:inline(s.slice(i+1,close)),to:s.slice(close+2,shut).trim()});i=shut+1;continue;}}
  }
  text+=c;i++;
 }
 flush();return out;
}
// The words of inline parts, for a table's column labels and a section's name.
export const plain=(parts:Inline[]):string=>parts.map(p=>p.t==='text'||p.t==='code'||p.t==='said'||p.t==='screen'?p.v:p.t==='who'?p.name+(p.how?' ('+p.how+')':''):p.t==='link'?plain(p.c):plain(p.c)).join('');

// The cells of a table row. A pipe inside a code span, or written as \|, belongs to its cell. The outer pipes frame the row.
function cells(row:string):string[]{
 const out:string[]=[];let cell='',code=false;
 for(let i=0;i<row.length;i++){const c=row[i];
  if(c==='\\'&&row[i+1]==='|'){cell+='\\|';i++;continue;}
  if(c==='`')code=!code;
  if(c==='|'&&!code){out.push(cell);cell='';continue;}
  cell+=c;}
 out.push(cell);
 const trimmed=out.map(x=>x.trim());if(/^\s*\|/.test(row))trimmed.shift();if(/\|\s*$/.test(row)&&!/\\\|\s*$/.test(row))trimmed.pop();return trimmed;
}
const SEPARATOR=/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$|^\s*\|\s*:?-+:?\s*\|\s*$/;
const FENCE=/^ {0,3}(`{3,}|~{3,})(.*)$/,HEADING=/^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$|^ {0,3}(#{1,6})[ \t]*$/,RULE=/^ {0,3}([-*_])([ \t]*\1){2,}[ \t]*$/;
const BULLET=/^( *)([-*+])[ \t]+(.*)$/,NUMBER=/^( *)(\d{1,9}[.)])[ \t]+(.*)$/,QUOTE=/^ {0,3}>[ \t]?(.*)$/;
const starts=(line:string,next:string|undefined)=>FENCE.test(line)||HEADING.test(line)||RULE.test(line)||BULLET.test(line)||NUMBER.test(line)||QUOTE.test(line)||(line.includes('|')&&next!==undefined&&SEPARATOR.test(next));

// PLAIN-TEXT STRUCTURE. Sessions
// often write a script's structure in words and capitals, not in Markdown marks. A paragraph of plain lines is read for it, and only for it:
// - the file's first line, when the file has no Markdown heading at all, is its title;
// - a paragraph that opens on a line in capitals of two words or more ("THE IDEA", "SPOKEN LINES, WORD FOR WORD") opens a section;
// - a paragraph that opens on "BEAT 1 · 0:00-0:07 · Seedance 1.5 Pro" (or SHOT, SCENE) is a beat, its parts shown apart;
// - a line that opens on a short label and a colon ("Picture:", "Voice-over (ElevenLabs v3):", "Card from 0:24.5:") is a labelled row. Words in quotation marks
//   in a spoken row are set apart as said, and in an on-screen row as screen text;
// - the lines of a section named for spoken lines are drawn as spoken lines.
// Every word stays where the file has it, in its own case; only the layout changes.
const CAPS=/^(?=[^a-z]*[A-Z][^a-z]*[A-Z])[^a-z]*$/,BEAT=/^(BEAT|Beat|SHOT|Shot|SCENE|Scene)\s+[A-Za-z0-9.\-]{1,8}(?:\s*[·•|–—]\s*.+)?$/;
const LABEL=/^([A-Z](?:[^:"“”\n]|:(?=\d)){0,80}?):\s+(\S.*)$/,HOW=/^(.*?)\s*\(([^()]{1,80})\)$/;
const SPOKEN_ROW=/^(voice[- ]?over|v\.?o\.?|on[- ]camera|line|lines|dialogue|says?|sync|vo)\b/i,SCREEN_ROW=/^(on[- ]screen|card|super|caption|title|lower[- ]third|text|end card)\b/i;
const SPOKEN_SECTION=/spoken|word for word|dialogue|voice[- ]?over|\bvo\b|\blines\b/i;
const QUOTED=/"[^"\n]+"|“[^”\n]+”/g;
const capsHeading=(line:string)=>CAPS.test(line.trim())&&line.trim().split(/\s+/).length>=2&&line.trim().length<=80&&/[A-Z]{2}/.test(line);
// A label is a few words, never a sentence and never a speaker's name in capitals (those keep the speaker mark).
function labelled(line:string):{label:string;how:string|null;text:string}|null{
 const m=LABEL.exec(line);if(!m)return null;const full=m[1].trim(),bracket=HOW.exec(full),label=(bracket?bracket[1]:full).trim(),how=bracket?bracket[2]:null;
 if(!label||label.length>40||label.split(/\s+/).length>5||CAPS.test(label)||/[.!?](?:\s|$)/.test(label))return null;
 return {label,how,text:m[2]};
}
// Words in quotation marks, set apart as said or as screen text, inside the parts of one line.
function quotes(parts:Inline[],as:'said'|'screen'):Inline[]{
 return parts.flatMap(p=>{
  if(p.t!=='text')return [p];
  const out:Inline[]=[];let at=0;QUOTED.lastIndex=0;
  for(let m=QUOTED.exec(p.v);m;m=QUOTED.exec(p.v)){if(m.index>at)out.push({t:'text',v:p.v.slice(at,m.index)});out.push({t:as,v:m[0]});at=m.index+m[0].length;}
  if(at<p.v.length)out.push({t:'text',v:p.v.slice(at)});return out;
 });
}
// Lines under a heading or a beat: labelled lines run together as rows, any other line stays a paragraph, in the order the file has them.
function rowsOf(lines:string[]):Block[]{
 const out:Block[]=[];
 for(const line of lines){
  const row=labelled(line);
  if(row){
   const c=inline(row.text),kind=SPOKEN_ROW.test(row.label)?'said':SCREEN_ROW.test(row.label)?'screen':null,last=out[out.length-1];
   const entry={label:row.label,how:row.how,c:kind?quotes(c,kind):c};
   if(last?.t==='rows')last.rows.push(entry);else out.push({t:'rows',rows:[entry]});continue;
  }
  const last=out[out.length-1];if(last?.t==='para')last.lines.push(inline(line));else out.push({t:'para',lines:[inline(line)]});
 }
 return out;
}

// The whole file into blocks, and the sections a phone can jump to: one for each second-level heading and each beat.
export function readScript(text:string,idPrefix='sc'):ReadScript{
 const lines=text.split('\n'),blocks:Block[]=[],sections:{id:string;title:string}[]=[];let i=0,spoken=false;
 const titled=!lines.some(l=>HEADING.test(l)),section=(title:string)=>{const id=idPrefix+'-'+(sections.length+1);sections.push({id,title});return id;};
 while(i<lines.length){
  const line=lines[i];
  if(!line.trim()){i++;continue;}
  const fence=FENCE.exec(line);
  if(fence){
   const mark=fence[1],body:string[]=[];i++;
   while(i<lines.length&&!new RegExp('^ {0,3}'+(mark[0]==='`'?'`':'~')+'{'+mark.length+',}\\s*$').test(lines[i]))body.push(lines[i++]);
   i++;
   const parsed=body.map(raw=>{const m=SPOKEN.exec(raw);return m?{who:m[1],how:m[2]??null,say:m[3]}:{who:null,how:null,say:raw};});
   blocks.push({t:'code',info:fence[2].trim(),lines:parsed,spoken:parsed.some(x=>x.who)});continue;
  }
  const heading=HEADING.exec(line);
  if(heading){
   const level=(heading[1]||heading[3]).length,c=inline(heading[2]??''),id=level===2?section(plain(c)):null;
   spoken=level<=2?SPOKEN_SECTION.test(plain(c)):spoken;blocks.push({t:'heading',level,c,id});i++;continue;
  }
  if(RULE.test(line)){blocks.push({t:'rule'});i++;continue;}
  if(line.includes('|')&&i+1<lines.length&&SEPARATOR.test(lines[i+1])){
   const head=cells(line).map(inline),rows:Inline[][][]=[];i+=2;
   while(i<lines.length&&lines[i].trim()&&lines[i].includes('|'))rows.push(cells(lines[i++]).map(inline));
   blocks.push({t:'table',head,labels:head.map(plain),rows});continue;
  }
  if(QUOTE.test(line)){
   const body:Inline[][]=[];while(i<lines.length&&QUOTE.test(lines[i]))body.push(inline(QUOTE.exec(lines[i++])![1]));
   blocks.push({t:'quote',lines:body});continue;
  }
  if(BULLET.test(line)||NUMBER.test(line)){
   const items:{depth:number;mark:string|null;lines:Inline[][]}[]=[];
   while(i<lines.length){
    const l=lines[i],m=BULLET.exec(l)||NUMBER.exec(l);
    if(m){items.push({depth:Math.min(3,Math.floor(m[1].length/2)),mark:/\d/.test(m[2])?m[2]:null,lines:[inline(m[3])]});i++;continue;}
    if(!l.trim()){let j=i;while(j<lines.length&&!lines[j].trim())j++;if(j<lines.length&&(BULLET.test(lines[j])||NUMBER.test(lines[j]))){i=j;continue;}break;}
    if(starts(l,lines[i+1]))break;
    items[items.length-1].lines.push(inline(l.trim()));i++;
   }
   blocks.push({t:'list',items});continue;
  }
  const raw:string[]=[];
  while(i<lines.length&&lines[i].trim()&&(!raw.length||!starts(lines[i],lines[i+1])))raw.push(lines[i++].replace(/^ {0,3}/,''));
  // The file's first line, with no Markdown heading anywhere, is its title; the lines under it are its notes.
  if(titled&&!blocks.length){blocks.push({t:'heading',level:1,c:inline(raw[0]),id:null},...rowsOf(raw.slice(1)));continue;}
  if(BEAT.test(raw[0].trim())){spoken=false;const head=raw[0].trim().split(/\s*[·•|–—]\s*/).filter(Boolean);blocks.push({t:'beat',head,id:section(head[0]),body:rowsOf(raw.slice(1))});continue;}
  if(capsHeading(raw[0])){
   const c=inline(raw[0].trim());spoken=SPOKEN_SECTION.test(raw[0]);blocks.push({t:'heading',level:2,c,id:section(plain(c)),caps:true});
   if(raw.length>1)blocks.push(...(spoken?[{t:'said' as const,lines:raw.slice(1).map(inline)}]:rowsOf(raw.slice(1))));continue;
  }
  if(spoken){blocks.push({t:'said',lines:raw.map(inline)});continue;}
  blocks.push(...rowsOf(raw));
 }
 return {blocks,sections};
}
// Whether a stored script is read as Markdown: a file named .md or .markdown. Any other text keeps the plain view, line for line.
export const isMarkdown=(name:string)=>/\.(md|markdown)$/i.test(name.trim());
