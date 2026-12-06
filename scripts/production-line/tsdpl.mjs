#!/usr/bin/env node
// tsdpl: the one tool a producing session runs to work stage by stage with the Production Line.
// FILE-ONLY. It reads GATE.json, hashes files by stream and writes packets and requests inside one tsdpl folder.
// It holds no credential, opens no connection and starts no other program. The relay in the owner's signed-in
// browser is the only thing that talks to the Site. Nothing this tool writes is an approval, and it never writes GATE.json.
// A pass means that GATE.json, as found in the folder, said yes. The tool cannot tell who wrote that file; the application's
// own refusal when the file is placed is the enforced point.
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {voiceCommand} from './voice-batch.mjs';
import {importTs} from './load-ts.mjs';
import {renameOver} from './rename-over.mjs';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
// Take 3 that decides is the application's own; this tool holds no second copy of it.
// decisionRef is the rule's own name for a decision the gate file gives no id. A tree whose rule does not have it yet leaves it undefined here.
const {mayProduce,mayOffer,mayOfferVoiceBatch,readGate,readGateFile,verdict,plainText,unprintable,GATE_LIMIT_MS,GATE_FORMAT,STEP_ID,decisionRef,FRESH_FROM_CREDITS,FRESH_LIMIT_MS,HELD,NO_DRAFT,NO_SHOT_CARD}=await importTs(path.join(repo,'lib/production-line/gate.ts'));
const {readProducerReview,producerReviewRefusals,PRODUCER_CHECKS}=await importTs(path.join(repo,'lib/production-line/producer-review.ts'));
const {validateCandidate,MARKUP,likenessVerdict,UPSCALE_MODEL}=await importTs(path.join(repo,'lib/production-line/candidates.ts'));
const {sourceMime,unsafeText}=await importTs(path.join(repo,'lib/production-line/evidence.ts'));
const {validateMedia}=await importTs(path.join(repo,'lib/production-line/model.ts'));
// A video his browser cannot play is never offered. Take 3 reads the movie's header boxes only.
const {playableProblem}=await importTs(path.join(repo,'lib/production-line/playable.ts'));
const {sessionReading,readingFileFormat,readingFileName,formatCredits}=await importTs(path.join(repo,'lib/production-line/accounts.ts'));
const {shownAmount,microOf}=await importTs(path.join(repo,'lib/production-line/spend.ts'));
const {wordsProblem,readReopenSaved,REOPEN_LIMITS,REOPEN_ANSWER_FORMAT}=await importTs(path.join(repo,'lib/production-line/reopen.ts'));
// The shot list on his word. A checkout without the rule says so and changes nothing.
const planRules=fs.existsSync(path.join(repo,'lib/production-line/plan-change.ts'))?await importTs(path.join(repo,'lib/production-line/plan-change.ts')):null;
// Take 3s of shot cards, lessons and asks are files of their own. A checkout that does not hold one yet leaves it null here, and the command that needs it
// says so and decides nothing: the tool never stands in for a rule it cannot load. A gate that carries any of this is unreadable to such a checkout anyway.
const {voiceOperationSchema,voiceOwnerRequestSchema,VOICE_BATCH_LIMITS}=await importTs(path.join(repo,'lib/production-line/voice-batch.ts'));
const holds=name=>fs.existsSync(path.join(repo,name));
const cardRules=holds('lib/production-line/cards.ts')?await importTs(path.join(repo,'lib/production-line/cards.ts')):null;
const lessonRules=holds('lib/production-line/lessons.ts')?await importTs(path.join(repo,'lib/production-line/lessons.ts')):null;
const sourceRules=holds('lib/production-line/sources.ts')?await importTs(path.join(repo,'lib/production-line/sources.ts')):null;
const askRules=holds('lib/production-line/asks.ts')?await importTs(path.join(repo,'lib/production-line/asks.ts')):null;
// A superseded file and a restored approval. A checkout without the rule says so and changes nothing.
const relayedRules=holds('lib/production-line/relayed-records.ts')?await importTs(path.join(repo,'lib/production-line/relayed-records.ts')):null;
// An act on his word: every act of his page but approving, taking an approval back and pairing a computer. A checkout without the rule says so.
const actRules=holds('lib/production-line/acts.ts')?await importTs(path.join(repo,'lib/production-line/acts.ts')):null;
// The full cut's edit list from the cut's own EDL, and the length of the export read from its header the way the relay reads it.
const edlRules=holds('lib/production-line/edl-assembly.ts')?await importTs(path.join(repo,'lib/production-line/edl-assembly.ts')):null;
const {movieLength}=await importTs(path.join(repo,'app/production-line/relay/media-length.ts'));

export const EXIT={ok:0,fault:1,usage:2,refused:3,no_gate:4,held:5,changes_requested:10,refused_by_app:11,inputs_changed:12};
export const USAGE=`tsdpl: work one step at a time with the Production Line. File-only.

Batch Voice: voice-batch <request.json> --dir <tsdpl> --project <id> [--request-id <uuid>] [--provider-request <file>] [--evidence-file <file>] [--output-file <file>]
  [--timeout <s>] [--poll <s>]. Operations: propose, status, begin, receipt, bind.
Firsthand owner session only: voice-authorize <authorization.json> --firsthand --his-words-file <file> --said-at <ISO> --session <label> --dir <tsdpl> --project <id>
  [--request-id <uuid>] [--timeout <s>] [--poll <s>].
Completed combined review: offer voice <audio> --voice-batch <id> --voice-plan <sha256> (ordinary offer flags also apply). See docs/voice-batches.md.

  tsdpl check <step> --dir <tsdpl folder> --project <commercial id> --quote <credits> [--unit <UNIT>] [--send <step>=<file> ...] [--tier final]
              [--fresh] [--timeout <s>] [--poll <s>] [--retake "<what happened to the last job>"] [--stills <n>] [--lesson "L<n>=followed: <how>" ...]
              [--void <job id> --ledger <paid ledger.jsonl>]   (with --retake: releases the pass of a job the provider ended with no output)
  tsdpl offer <step> <file> --dir <folder> --project <id> [--job <id> --provider <name> --account <label> --model <name> --cost <credits> --submitted-at <iso>]
              [--tier final] [--input <step>=<file> ...] [--unlocks "<label>=<credits>" ...]
              [--check "<name>: <result>; could perceive <x>; could not perceive <y>" ...] [--addresses <note id> ...]
              [--question "<text>" ...] [--unit <UNIT>] [--session <label>] [--historic]
              [--producer-review <inspection.json>] [--guide-file <file>] [--scene-file <file>]
              [--alternate] [--likeness "<name>=<score>,<score>,<score>" ...] [--no-real-person "<why>"] [--lesson "L<n>=followed: <how>" ...]
              [--assembly <edit-list.json>]   (at final: the cut's assembly; the link binds the export to it as it places the file)
              [--upscale <claim.json>]   (a 1080p final upscaled from a 480p draft approved before 2026-10-27, under his waiver for the shot)
              [--picture-of <claim.json>]   (an end card whose only change is the narration; both claims come from measure.mjs)
  tsdpl review init <step> <file> --dir <folder> --project <id> [--guide-file <file>] [--scene-file <file>] [--session <label>] [--out <inspection.json>]
              [--composite --plate <plate.png> --person <person.png> ... --mask <mask.png> --report <report.json> --script <commands.txt>]
              (a still built by the locked composite method: operation composite, its parts, placement and pixel figures filled in from add_shadow.py --report; each part's job id and cost, the method and every finding stay yours to write; offer it with no --job)
              [--from-clip <shot>:clip --frame-report <frame-report.json>]
              (a still lifted unchanged from a frame of a clip he approved: operation frame_from_clip, the clip version from the gate and the frame and its
              pixel check from the report measure.mjs frame writes, pinned by hash; every finding stays yours to write; offer the PNG with no --job)
              [--from-clip <shot>:clip --frame-report <frame-report.json> --start-frame <frame.png> --job <job id>]
              (at endcard, a paid take that started on a frame of a clip he approved, with no guide: operation endcard_from_frame, the file the .mp4, the PNG
              the job started on checked by measure.mjs frame; every finding stays yours to write; offer the .mp4 with its job flags, naming that same job)
  tsdpl assembly --from-edl <edl.json> --export <final.mp4> --loudness <LUFS> --peak <dBTP> --label "<name>" [--map <file>=<step> ...] [--out <edit-list.json>] --dir <folder> --project <id>
  tsdpl wait <step> --dir <folder> --project <id> [--timeout <s>] [--poll <s>]
  tsdpl notes <step> --dir <folder> --project <id> [--look]
  tsdpl withdraw <step> --dir <folder> --project <id> [--reason "<text>"]
  tsdpl status --dir <folder> --project <id> [--look]
  tsdpl watch --dir <folder> --project <id> [--timeout <s>] [--poll <s>]
  tsdpl release <step> --dir <folder> --project <id> --reason "<text>"
  tsdpl reopen <step> [<step> ...] --dir <folder> --project <id> (--his-words '<his exact words>' | --his-words-file <file>) [--said-at <ISO time, default now>] [--timeout <s>] [--poll <s>]
  tsdpl plan add <shot id> --title "<name>" [--after <shot id> | --first] --dir <folder> --project <id> (--his-words '<his exact words>' | --his-words-file <file>) [--said-at <ISO time>] [--confirm-reset] [--timeout <s>] [--poll <s>]
  tsdpl plan insert <shot id> --title "<name>" --after <shot id> --dir <folder> --project <id> (--his-words ... | --his-words-file <file>) [--said-at <ISO time>] [--timeout <s>] [--poll <s>]
  tsdpl plan remove <shot id> [<shot id> ...] --dir <folder> --project <id> (--his-words ... | --his-words-file <file>) [--said-at <ISO time>] [--confirm-reset] [--timeout <s>] [--poll <s>]
  tsdpl plan rename <shot id> --title "<name>" --dir <folder> --project <id> (--his-words ... | --his-words-file <file>) [--said-at <ISO time>] [--confirm-reset] [--timeout <s>] [--poll <s>]
  tsdpl supersede <step> --file <the file the job made> --job <id> --provider <name> --account <label> --model <name> --cost <credits> --submitted-at <iso> [--unit <UNIT>]
              --reason "<why it is not offered>" --dir <folder> --project <id> [--timeout <s>] [--poll <s>]
  tsdpl restore <step> (--version <version id> | --file <the approved file>) (--his-words '<his exact words>' | --his-words-file <file>) [--said-at <ISO time>]
              --dir <folder> --project <id> [--timeout <s>] [--poll <s>]
  tsdpl account --dir <folder> --project <id> --account <account id> --credits <balance> [--plan <name>]
  tsdpl ask --dir <folder> --project <id> --question "<text>" --choice "<label>[ :: <note>]" ... [--step <step>] [--recommend a|b|c] [--session <label>]
  tsdpl asks --dir <folder> --project <id>
  tsdpl page --dir <folder> --project <id> [--step <step>] [--version <version id>] [--site <https address>]
  tsdpl act <act> (--body '<json>' | --body-file <file>) (--his-words '<his exact words>' | --his-words-file <file>) [--said-at <ISO time>]
              (draft_registration: a new commercial on his words, {"registration": {"title","owner","speech_required","shots"}}; it waits on his Approve)
              --dir <folder> --project <id> [--timeout <s>] [--poll <s>]

Every command names its commercial with --project; a gate file for any other commercial is refused.
A pass from check is for one job. Offer the file that job made before asking for another pass at the same step.
On a commercial moved to Frames each shot has a 3D frame: offer <shot id>:frame <render.png> with no job, free, after the script. Its still is locked, at check and at offer, until the owner approves that 3D frame. A still's self-check binds the shot's people-free -guide render, never a display-only -frame, and on Frames the one the approved 3D frame came from.
Every clip is a 1080p take (2026-10-27, the owner: "Just do 1080p clips."; Higgsfield's draft mode is gone, so a 480p take is a plain paid generation nobody reviews). Check and offer a clip with --tier final, or leave --tier out and the tool says final for it. --tier draft is refused, for work made before the loop (--historic) too. A 480p draft already on record reads as it did.
account records what one Higgsfield account showed in a balance read made just now. Its time is the moment the command runs.
watch waits on the whole commercial. It ends with exit 0 as soon as the owner has done anything this folder has not printed yet, at whichever step, and prints one line for each that begins "new": an approval, a request for changes with his words and pins, an approval taken back, a note, a hold, a spending cap, a mark, and any of the last three lifted, ended or withdrawn. Keep one watch running in the background and start it again each time it ends.
watch runs for 25 minutes unless --timeout says otherwise and then ends with exit 4. It also ends with exit 4, on a line that begins "no gate", when the gate file stops being usable. Started again while the relay is still down, it waits for the gate to come back.
wait, notes, status and watch remember what they have printed of his, and for each decision printed they leave a small file in the seen folder, which the relay carries so that his screen can say the session has read it.
--look on status and notes is for whoever is not the producing session of that folder. They print what they always print and remember nothing: no file is left in the heard or seen folder, so that session's own watch still brings everything up, and the owner's screen is not told the session read it. The first line says so.
wait runs for 100 seconds unless --timeout says otherwise. It prints "placed" with the review link once the relay has placed the file, and ends with exit 4 when the owner has not decided yet: run it again.
--timeout on check is how long --fresh waits for a newly verified gate, 90 seconds unless given. --poll is how often the tool looks at the folder while it waits.
Exit codes: 0 pass or done, 1 a fault that decided nothing, 2 usage (this help included), 3 locked or refused, 4 no fresh gate, no relay, or a wait or a watch that ran out before he decided anything, 5 on hold by the owner or over his spending cap or stopped by his likeness gate or without the spend guard he requires, 10 changes requested, 11 the file was refused and the reasons follow, 12 inputs changed.
A paid check and every offer stop, with exit 3 and nothing written or spent, while the disk holding the tsdpl folder has less than 5 GiB free; the line says where big outputs go (TSDPL_OVERFLOW_DIR/<commercial>/).
A step on hold takes no job and no file until the owner lifts the hold. A quote that passes what remains under his cap, or a paid job with no attempt left, waits for him too. Stop, tell him, and do not try another way round.
Under a cap, check counts with the quote every pass this folder still holds and every file it has offered that the gate does not show yet, at every step the cap covers. A paid file that was refused stays counted until it is offered again or a later file at its step is answered. A pass at a step he has approved or marked is not counted.
release sets aside what this folder still counts under a cap at a step that can take no file any more, one he approved another way, marked as not reviewed here or took out of the shot list: the passes given there and a paid file that was refused there. It takes a reason in your own words, which is kept with what was set aside. Nothing is removed, and a release lasts only while that step stays settled: if he takes that approval or that mark back, the pass and the refused file count again, and the file is offered again.
reopen is for the moment the owner asks, in your own chat, for a change to files that are on the page. It sends each step you name back in his exact words, through the relay, and he taps nothing. --his-words quotes what he said, 5 to 500 characters on one line, between single quotation marks: between double ones the shell rewrites a dollar sign, a backtick and a backslash before this tool sees them, and nothing can tell. When his sentence holds an apostrophe, or you are unsure, write it into a file exactly as he typed it and name the file with --his-words-file. It names 1 to 12 steps, never the full cut, and never any step while the full cut is approved, and it never approves anything: his screen shows it as relayed from chat by your session, with one Undo. It waits 90 seconds for the relay's answer unless --timeout says otherwise and prints one line per step: reopened, already open, or not reopened with the reason. It ends with exit 0 when every step is reopened or already open, with exit 3 when any step was refused, and with exit 4 when no answer came: the request then stays in the folder for ten minutes, the relay carries it when it runs, and status shows it as pending.
A reopen is no pass. The retake still needs its own check, and a hold or a spending cap over that step still stands.
plan changes the shot list when the owner asks for it in your own chat: add a shot (after another, or --first), insert one inside the cut right after another, remove shots, or rename one. A wide and a portrait of one moment are two shots.
A change that would set any approval of his waiting again (adding, removing or renaming a shot changes the plan the scene and the animatic were approved on, and every still and clip beneath them waits with them) is refused and names each of those approvals, with nothing written, unless --confirm-reset says he wants that. insert is for a cutaway or an insert inside a shot, such as S05c after S05: it keeps the plan the scene and the animatic stand on, so none of his approvals waits again, and the new shot gets its own still and clip. It carries his exact words like reopen, records the change as relayed from chat, and he can undo it with one tap on the page. A removed shot's files and history stay stored. It approves nothing and is no pass. It is refused while the full cut is approved, while a release holds pl-release.lock, and for a shot where this folder still holds a pass or an offer the relay has not placed.
A quote is in Higgsfield credits (HF) unless --unit names another provider's unit, as on offer. A cap is counted in HF and measures only a quote in HF.
The Claude Code spend guard has no supported Codex integration. It goes ahead only on exit 0 together with the word "pass" in the verdict line.
The shot card step left the line on 2026-11-04: stills are made directly and reviewed as stills. tsdpl card and wait --card answer that in one sentence with exit 2 and send nothing.
Each of the next three is there only after the owner turned its rule on for this commercial, and tsdpl status prints the rules that are on.
--lesson answers one of his lessons at a check or on an offer: "L4=followed: <how>", "L7=na", or "L9=not_followed: <why>" on an offer only. A check or an offer that leaves a lesson that applies with no answer ends with exit 2 and names it.
--stills on a check at a reference asks for that many stills in one pass, up to what he allows at once for this commercial. Offer each still but the last with --alternate, then the one you put forward without it: the set reaches him whole.
--likeness carries three scores from an existing owner-authorized record for one real person in frame; never start reviewer agents or invent scores. Give them as "<name>=8.5,8.0,8.7", once for each person; --no-real-person says in a few words why nobody real is in it. A take under his figure is offered as evidence and never waits on him.
supersede records a paid file this folder will not offer: the job that made it, its charge and the file's SHA-256, at the step its pass was given for, with your reason. The file is not uploaded and not placed, so nothing waits on him for it, and its charge counts in his spend and under his caps from then on. The pass it was bought on is marked used by it. It is refused for a step with no pass on record here, and for a file of this folder on its way to him (withdraw that instead). It approves nothing.
restore is for the moment he asks, in your own chat, to keep a file he already approved himself (for example "Keep S09 and S10 as they are now"). It names the version by its id, or by the file, read off this folder's receipts. The Site places those same bytes again at the top of the step and writes his own earlier approval on them again, quoting his words, at a clip, the music or the end card only; it refuses a file he never approved on every criterion, one with anything beneath it changed since, and any step while the full cut is approved. He can take it back on the page like any approval. It is no pass.
assembly writes the full cut's edit list for offer final --assembly from the EDL the cut was rendered from (the commercial skill's assemble.py JSON). Each shot, the end card and the music is named by the approved step whose file has the same SHA-256 as the file the EDL used; --map names the step for a file that is another rendering of an approved one. The export's size, frame rate, codecs and length are read from its own header; --loudness and --peak are what media_check.py measured. It writes only the edit list (beside the export unless --out says where) and sends nothing.
ask puts one question to the owner as two or three choices he answers with one tap, and prints its id. asks prints every question with his answer, and watch ends when one is answered or dismissed. An answer is his word on that one question: it is no approval and no pass.
act does one act of his page when he asks for it in your own chat, so he never opens the page to do it: a hold or lifting one, a spending cap or ending one, a mark that a step is not reviewed here or withdrawing it, the standing rules, keeping approvals across a new voice or scene, putting a stored file up at a step, moving the commercial to Frames, resolving or reopening a note, a private release record or revoking one, the commercial's stage, its lead, answering or setting aside a session's question, and keeping, changing or retiring a lesson. --body is the act's own fields as one JSON object, the ones his page sends for it, and never project_id, mode, action, event_id, expected_revision or a decision on a file. It carries his exact words like reopen. Approving, taking an approval back and pairing a computer are his alone and are refused. The page lists each act with his words, and offers one-tap Undo where the act can be put back. It waits 90 seconds for the relay's answer unless --timeout says otherwise and ends with exit 0 when done, 3 when refused with the reason, and 4 when no answer came: the request then stays in the folder for ten minutes and status shows it as pending. It approves nothing and is no pass.`;
// 0 is a switch, 1 takes one value, 2 takes one or more values and may repeat.
export const FLAGS={
  'voice-batch':{dir:1,project:1,'request-id':1,'provider-request':1,'evidence-file':1,'output-file':1,timeout:1,poll:1},
  'voice-authorize':{dir:1,project:1,'request-id':1,'his-words-file':1,'said-at':1,firsthand:0,session:1,timeout:1,poll:1},
  check:{dir:1,project:1,quote:1,unit:1,send:2,tier:1,fresh:0,retake:1,timeout:1,poll:1,stills:1,lesson:2,void:1,ledger:1},
  card:{dir:1,project:1,session:1},
  offer:{upscale:1,'picture-of':1,assembly:1,'producer-review':1,'voice-batch':1,'voice-plan':1,dir:1,project:1,job:1,provider:1,account:1,model:1,cost:1,'submitted-at':1,tier:1,input:2,unlocks:2,check:2,addresses:2,question:2,unit:1,session:1,historic:0,alternate:0,likeness:2,'no-real-person':1,lesson:2,'guide-file':1,'scene-file':1},
  review:{dir:1,project:1,'guide-file':1,'scene-file':1,session:1,out:1,composite:0,plate:1,person:2,mask:1,report:1,script:1,'from-clip':1,'frame-report':1,'start-frame':1,job:1},
  assembly:{dir:1,project:1,'from-edl':1,export:1,loudness:1,peak:1,label:1,map:2,out:1},
  wait:{dir:1,project:1,timeout:1,poll:1,card:0},
  notes:{dir:1,project:1,look:0},
  withdraw:{dir:1,project:1,reason:1},
  status:{dir:1,project:1,look:0},
  watch:{dir:1,project:1,timeout:1,poll:1},
  release:{dir:1,project:1,reason:1},
  reopen:{dir:1,project:1,'his-words':1,'his-words-file':1,'said-at':1,timeout:1,poll:1},
  plan:{dir:1,project:1,title:1,after:1,first:0,'his-words':1,'his-words-file':1,'said-at':1,'confirm-reset':0,timeout:1,poll:1},
  account:{dir:1,project:1,account:1,credits:1,plan:1},
  supersede:{dir:1,project:1,file:1,job:1,provider:1,account:1,model:1,cost:1,'submitted-at':1,unit:1,reason:1,timeout:1,poll:1},
  restore:{dir:1,project:1,version:1,file:1,'his-words':1,'his-words-file':1,'said-at':1,timeout:1,poll:1},
  ask:{dir:1,project:1,step:1,question:1,choice:2,recommend:1,session:1},
  asks:{dir:1,project:1},
  page:{dir:1,project:1,step:1,version:1,site:1},
  act:{dir:1,project:1,body:1,'body-file':1,'his-words':1,'his-words-file':1,'said-at':1,timeout:1,poll:1},
};
const POSITIONALS={'voice-batch':['request.json'],'voice-authorize':['authorization.json'],check:['step'],card:['shot','file'],offer:['step','file'],review:['init','step','file'],wait:['step'],notes:['step'],withdraw:['step'],status:[],watch:[],release:['step'],account:[],reopen:['step'],plan:['change','shot'],ask:[],asks:[],supersede:['step'],restore:['step'],assembly:[],page:[],act:['act']};
const REPEATED={reopen:REOPEN_LIMITS.steps};
const LIMIT=100*1024*1024,QUIET_MS=2000;
// A wait with no --timeout ends by itself, with a line, before a shell call that allows two minutes is cut off.
export const WAIT_MS=100000;
// A watch with no --timeout ends by itself, with a line, before a background shell call that allows half an hour is cut off.
export const WATCH_MS=1500000;
class Stop extends Error {constructor(code,message){super(message);this.code=code;}}
const usage=message=>new Stop(EXIT.usage,message);
const say=line=>process.stdout.write(line+'\n');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// Words that came from a file are printed as plain text on one line: no control, format or direction character reaches the terminal.
const plain=text=>plainText(String(text),4000).trim();
const isObj=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
// The relay refuses free text that holds markup, by the rule the application's own candidate check applies. The tool refuses the same text first, so it never
// writes a packet or a request the relay would set aside.
const marked=text=>!!MARKUP&&MARKUP.test(text);
const SHA256=/^[a-f0-9]{64}$/,PACKET_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseArgs(argv) {
  const [command,...rest]=argv;
  if(!command||!Object.hasOwn(FLAGS,command)) throw usage(command?'Unknown command '+plain(command).slice(0,40)+'.':'Name a command.');
  const spec=FLAGS[command],flags={},positionals=[];
  for(let i=0;i<rest.length;i++) {
    const token=rest[i];
    if(!token.startsWith('--')) {positionals.push(token);continue;}
    const name=token.slice(2);
    if(!Object.hasOwn(spec,name)) throw usage('Unknown flag '+plain(token).slice(0,40)+' for '+command+'.');
    if(spec[name]===0) {if(flags[name]) throw usage('--'+name+' is given twice.');flags[name]=true;continue;}
    const values=[];
    while(i+1<rest.length&&!rest[i+1].startsWith('--')&&(spec[name]===2||!values.length)) values.push(rest[++i]);
    if(!values.length) throw usage('--'+name+' needs a value.');
    if(spec[name]===1) {if(Object.hasOwn(flags,name)) throw usage('--'+name+' is given twice.');flags[name]=values[0];}
    else flags[name]=[...(flags[name]||[]),...values];
  }
  const names=POSITIONALS[command];
  if(command==='plan') {if(positionals.length<2||positionals.length>13) throw usage('plan takes add, insert, remove or rename, then the shot ids it changes (one for add, insert and rename, up to 12 for remove), before its flags.');return {command,flags,positionals};}
  if(Object.hasOwn(REPEATED,command)) {if(!positionals.length||positionals.length>REPEATED[command]) throw usage(command+' takes 1 to '+REPEATED[command]+' steps before its flags.');return {command,flags,positionals};}
  if(positionals.length!==names.length) throw usage(command+' takes '+(names.length?names.map(n=>'<'+n+'>').join(' '):'no step or file')+' before its flags.');
  return {command,flags,positionals};
}
// The folder must be a real folder named tsdpl. A link in its place is refused, so a write can never land elsewhere.
export function safeDir(given) {
  if(typeof given!=='string'||!given) throw usage('Name the tsdpl folder with --dir.');
  const resolved=path.resolve(given);
  if(path.basename(resolved)!=='tsdpl') throw usage('--dir must be the folder named tsdpl inside the production folder.');
  let stat;try {stat=fs.lstatSync(resolved);} catch {throw usage('That tsdpl folder does not exist yet. Create it in the production folder, then grant it to the relay.');}
  if(stat.isSymbolicLink()||!stat.isDirectory()) throw usage('--dir must be a real folder. A link to another place is refused.');
  const real=fs.realpathSync(resolved);
  if(real!==path.join(fs.realpathSync(path.dirname(resolved)),'tsdpl')) throw usage('--dir resolves to another place. A link to another place is refused.');
  return real;
}
// Every path this tool touches inside the folder goes through here: it stays under the folder and crosses no link.
// A folder's names in one order on every computer: Windows lists them without regard to case, a Mac and Linux each in their own order.
const namesIn=dir=>fs.readdirSync(dir).sort();
function inside(root,...parts) {
  const target=path.join(root,...parts),relative=path.relative(root,target);
  if(!relative||relative.startsWith('..')||path.isAbsolute(relative)) throw usage('Refusing a path outside the tsdpl folder.');
  let walk=root;
  for(const part of relative.split(path.sep)) {
    walk=path.join(walk,part);let stat=null;
    try {stat=fs.lstatSync(walk);} catch(error) {if(error.code!=='ENOENT') throw error;}
    if(stat?.isSymbolicLink()) throw usage('A link inside the tsdpl folder points elsewhere ('+relative+'). Nothing was written.');
  }
  return target;
}
// Identity always comes from the bytes. No hash, size or duration is ever taken from the command line.
export function hashFile(file) {
  return new Promise((resolve,reject)=>{
    const hash=createHash('sha256');let size=0;
    fs.createReadStream(file).on('data',chunk=>{hash.update(chunk);size+=chunk.length;}).on('error',reject).on('end',()=>resolve({sha256:hash.digest('hex'),size}));
  });
}
function regular(file,what) {
  let stat;try {stat=fs.statSync(file);} catch {throw usage(what+' was not found: '+plain(file));}
  if(!stat.isFile()) throw usage(what+' is not a file: '+plain(file));
  return file;
}
const stepOf=value=>{if(!STEP_ID.test(value)) throw usage('Name a step: script, scene, voice, animatic, music, endcard, final, or <shot id>:frame, <shot id>:reference or <shot id>:clip.');return value;};
const folderOf=step=>step.replace(':','_');
// Which commercial this folder is worked for is always said on the command line. The tool never takes it from the gate file it is about to judge.
function projectOf(flags) {
  const id=flags.project;
  if(typeof id!=='string'||!id||id.length>120||id!==id.trim()||unprintable(id)) throw usage('Name the commercial with --project <commercial id>. A gate file is read for one named commercial only.');
  return id;
}
// No 480p draft is checked or offered since 2026-10-27: --tier draft is refused before any gate file is read, and a clip whose
// --tier is left out is its 1080p final. A tier is still written with every clip, so his approval of it is never read as the finished clip by accident.
const tierOf=value=>{if(value===undefined) return null;if(value==='draft') throw usage(NO_DRAFT+'.');if(value!=='final') throw usage('--tier is final, and may be left out for a clip.');return value;};
const clipTier=(step,tier)=>tier===null&&step.endsWith(':clip')?'final':tier;
function seconds(value,fallback,name) {
  if(value===undefined) return fallback;
  if(!/^\d{1,6}(?:\.\d{1,3})?$/.test(value)||Number(value)<=0) throw usage('--'+name+' is a number of seconds above zero.');
  return Number(value)*1000;
}
function credits(value,name) {
  if(typeof value!=='string'||!/^\d{1,9}(?:\.\d{1,6})?$/.test(value)) throw usage('--'+name+' is a plain number of credits, zero or more.');
  return Number(value);
}
// A quote is in Higgsfield credits unless the session names another provider's unit, in the form an offer's --unit takes.
const UNIT=/^[A-Z][A-Z0-9_]{1,19}$/;
function unitOf(value) {
  if(value===undefined) return 'HF';
  if(!UNIT.test(value)) throw usage('--unit is the credit unit in capitals, such as HF or ELEVENLABS.');
  return value;
}
// Amounts leave as whole minor units with a scale, the way provider observations store them.
function amount(value,unit,name) {
  credits(value,name);const [whole,fraction='']=value.split('.'),scale=Math.max(2,fraction.length);
  return {amount_minor:Number(whole+fraction.padEnd(scale,'0')),scale,unit};
}
// The time a job was submitted is copied from the provider's own record. A stamp finer than milliseconds is cut to milliseconds, so nobody edits a time by hand.
// One with no zone could mean two different moments, so it is refused.
function submitted(value) {
  const match=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/.exec(value),stamp=match?match[1]+(match[2]?'.'+match[2].slice(0,3):'')+match[3]:'';
  if(!match||!Number.isFinite(Date.parse(stamp))) throw usage('--submitted-at is the time the provider gives for the job, as an ISO time with its zone, for example 2026-10-06T15:00:00Z or 2026-10-06T11:00:00-04:00.');
  return stamp;
}
// What each step takes, in the words of a file name. The application decides; this only says it plainly when the application says no.
// A script may be markdown once the application's rule takes it, so the words are read off that rule and can never promise what it refuses.
const accepts=(role,mime)=>{try {validateMedia(role,mime);return true;} catch {return false;}};
const TAKES={script:accepts('script','text/markdown')?'a .txt, .md or .pdf document':'a .txt or .pdf document',reference:'a .png, .jpg or .webp image',frame:'a .png, .jpg or .webp image',endcard:'a .png, .jpg or .webp image, or a .mp4 video',voice:'a .mp3, .m4a, .wav or .ogg sound file',music:'a .mp3, .m4a, .wav or .ogg sound file'};
const takes=role=>TAKES[role]||'a .mp4, .webm or .mov video';
function pair(value,name) {
  const at=value.indexOf('=');
  if(at<1||at===value.length-1) throw usage('--'+name+' takes <step>=<file>.');
  return {step:stepOf(value.slice(0,at)),file:regular(value.slice(at+1),'The file for '+value.slice(0,at))};
}
async function hashed(pairs,name) {
  const out=[];
  for(const value of pairs||[]) {const {step,file}=pair(value,name);if(out.some(x=>x.step===step)) throw usage('--'+name+' names '+step+' twice.');out.push({step,sha256:(await hashFile(file)).sha256});}
  return out;
}
function readJson(file) {
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>8*1024*1024) throw new Error('unreadable');
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
// A missing gate reads as null. A gate that cannot be parsed is retried briefly, in case the relay is replacing it, and then reads as unreadable.
export async function loadGate(root) {
  let raw=false;
  for(let attempt=0;attempt<3;attempt++) {
    try {raw=readJson(inside(root,'GATE.json'))??false;break;}
    catch(error) {if(error instanceof Stop) throw error;if(error.code==='ENOENT') {raw=null;break;}raw=false;await sleep(120);}
  }
  const file=readGateFile(raw);
  return {raw,file,gate:file||readGate(raw),checked:file?Date.parse(file.checked_at):NaN};
}
const stale=(code)=>code==='stale_gate'||code==='needs_fresh';
// The owner's own stop has an exit code of its own, so a guard can tell "wait for him" from "this step is not open yet".
// His likeness gate stopping retakes, and paid work with no spend guard where he requires one, are his own stops as well.
const refusal=code=>stale(code)?EXIT.no_gate:code==='held'||code==='over_cap'||code==='likeness_stop'||code==='no_guard'?EXIT.held:EXIT.refused;
function writeRequest(root,body) {
  const id=randomUUID(),request={format:'tsdpl-request.v1',id,at:new Date().toISOString(),...body};
  fs.mkdirSync(inside(root,'tmp'),{recursive:true});fs.mkdirSync(inside(root,'requests'),{recursive:true});
  const temporary=inside(root,'tmp',id+'.json'),file=inside(root,'requests',(body.kind==='fresh_gate'?'fresh-':'withdraw-')+id+'.json');
  fs.writeFileSync(temporary,JSON.stringify(request,null,2)+'\n',{flag:'wx'});renameOver(temporary,file);
  return {...request,file};
}
// Packets this folder holds for one step, oldest first. A packet is a folder named by the first 12 hex of its file's SHA-256.
function packetsFor(root,step) {
  let names=[];
  try {names=namesIn(inside(root,'outbox',folderOf(step)));} catch(error) {if(error instanceof Stop) throw error;return [];}
  return names.filter(name=>/^[a-f0-9]{12}$/.test(name)).flatMap(name=>{
    try {
      const dir=inside(root,'outbox',folderOf(step),name),packet=readJson(inside(root,'outbox',folderOf(step),name,'CANDIDATE.json'));
      // Only a packet of the form this tool writes counts: a whole SHA-256 and a packet id the relay would also take. Anything else is not waited on or withdrawn.
      if(!isObj(packet)||packet.format!=='tsdpl-candidate.v1'||packet.step!==step||typeof packet.packet_id!=='string'||!PACKET_ID.test(packet.packet_id)||!isObj(packet.file)||typeof packet.file.sha256!=='string'||!SHA256.test(packet.file.sha256)||!packet.file.sha256.startsWith(name)) return [];
      return [{dir,name,packet,sha256:packet.file.sha256,created_at:String(packet.created_at||'')}];
    } catch(error) {if(error instanceof Stop) throw error;return [];}
  }).sort((a,b)=>a.created_at<b.created_at?-1:a.created_at>b.created_at?1:0);
}
// A reply the relay left in the packet folder. It counts only when it names this exact packet and file.
function reply(root,step,item,name,format) {
  try {
    const body=readJson(inside(root,'outbox',folderOf(step),item.name,name));
    return isObj(body)&&body.format===format&&body.packet_id===item.packet.packet_id&&body.sha256===item.sha256?body:null;
  } catch(error) {if(error instanceof Stop) throw error;return null;}
}
// A packet from this folder that the owner cannot have judged yet: the relay has not answered it, or it placed the file
// after the verified read this gate came from. A refused packet is finished. While one is on its way the step is not open,
// whatever the gate file says, because the gate file does not know about it yet.
function unseen(root,step,item,file) {
  if(reply(root,step,item,'REFUSAL.json','tsdpl-refusal.v1')) return false;
  const receipt=reply(root,step,item,'RECEIPT.json','tsdpl-receipt.v1'),placed=receipt&&typeof receipt.version_id==='string'?Date.parse(String(receipt.placed_at)):NaN;
  return !Number.isFinite(placed)||!file||Date.parse(file.read_at)<placed;
}
const onItsWay=(root,step,file)=>packetsFor(root,step).find(item=>unseen(root,step,item,file))||null;
// Withdraw requests this folder still holds for one step. The relay removes each one it has dealt with, so one that is still here has not been carried out.
function withdrawalsFor(root,step) {
  let names=[];
  try {names=namesIn(inside(root,'requests'));} catch(error) {if(error instanceof Stop) throw error;return [];}
  return names.filter(name=>/^withdraw-[0-9a-f-]{36}\.json$/.test(name)).slice(0,200).flatMap(name=>{
    try {const body=readJson(inside(root,'requests',name));return isObj(body)&&body.format==='tsdpl-request.v1'&&body.kind==='withdraw'&&body.step===step&&name==='withdraw-'+body.id+'.json'&&Number.isFinite(Date.parse(String(body.at)))?[body]:[];}
    catch(error) {if(error instanceof Stop) throw error;return [];}
  }).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}
const since=at=>Math.max(0,Math.round((Date.now()-Date.parse(at))/1000));
// A step held by a version that waits on the owner, when this folder has already asked for that version to be withdrawn: say so, in place of "withdraw it".
const withdrawing=(root,step,reason)=>{const asked=withdrawalsFor(root,step)[0];return asked?reason+' A withdraw request for this step was written '+since(asked.at)+' s ago and is waiting for the relay. Run tsdpl wait '+step+' to see it carried out.':reason;};
const ON_ITS_WAY='A file this folder offered at this step is still on its way to the owner. Run tsdpl wait, or withdraw it.';
// A pass is for one job. Each pass is written down beside the step, with its quote, its unit and the gate revision it was given at, and an offer for
// that step clears the record. A second pass at the same revision is given once, and only with a stated reason. Passes of earlier revisions stay on
// record until the offer, because the jobs they were given for may have been paid for: the owner's spending cap counts them.
// A record written before passes carried their own revision and unit reads as given at the record's revision, in HF.
// Since release 20 a pass also carries an id, how many stills it is for (and the id of that set when more than one), the inputs and the fresh read it was
// given with, the lesson answers given at the check, the approved shot card it was given under, and one stamp for each paid call the spend guard let through
// under it. A pass written before that reads as one still, with no stamp.
const passFile=(root,step)=>inside(root,'passes',folderOf(step)+'.json');
const STILLS_MOST=3,stillsIn=pass=>Number.isInteger(pass.stills)&&pass.stills>=1&&pass.stills<=STILLS_MOST?pass.stills:1;
export function readPasses(root,step) {
  let body;try {body=readJson(passFile(root,step));} catch(error) {if(error instanceof Stop) throw error;return error.code==='ENOENT'?null:false;}
  if(!isObj(body)||body.format!=='tsdpl-pass.v1'||body.step!==step||typeof body.project_id!=='string'||!Number.isSafeInteger(body.line_revision)||!Array.isArray(body.passes)||!body.passes.length||body.passes.length>500) return false;
  const passes=body.passes.map(pass=>isObj(pass)&&typeof pass.quote==='string'&&/^\d{1,9}(?:\.\d{1,6})?$/.test(pass.quote)&&(pass.unit===undefined||(typeof pass.unit==='string'&&UNIT.test(pass.unit)))&&(pass.line_revision===undefined||Number.isSafeInteger(pass.line_revision))?{...pass,unit:pass.unit??'HF',line_revision:pass.line_revision??body.line_revision,stills:stillsIn(pass),used:Array.isArray(pass.used)?pass.used.filter(isObj).slice(0,12):[]}:null);
  // A pass released for a job the provider ended with no output carries voided. Anything else under that name is no record of this tool.
  if(passes.some(pass=>pass&&pass.voided!==undefined&&!(isObj(pass.voided)&&typeof pass.voided.job_id==='string'&&typeof pass.voided.status==='string'))) return false;
  // A pass whose job a session recorded as superseded carries superseded.
  if(passes.some(pass=>pass&&pass.superseded!==undefined&&!(isObj(pass.superseded)&&typeof pass.superseded.job_id==='string'&&typeof pass.superseded.request_id==='string'))) return false;
  return passes.includes(null)?false:{...body,passes};
}
function writePasses(root,step,body) {
  fs.mkdirSync(inside(root,'tmp'),{recursive:true});fs.mkdirSync(inside(root,'passes'),{recursive:true});
  const temporary=inside(root,'tmp',randomUUID()+'.json');fs.writeFileSync(temporary,JSON.stringify(body,null,2)+'\n',{flag:'wx'});renameOver(temporary,passFile(root,step));
}
// One check at a time reads, judges and writes the records of passes, for the whole folder, so checks started together cannot each be given the same pass,
// at one step or at two steps under one spending cap. The lock is a file made with "wx" in the passes folder and removed when the check is done. A check that
// was killed leaves its lock behind, so a lock older than twenty seconds is taken as abandoned and holds nothing. Null means another check still holds it.
const LOCK_STALE_MS=20000,LOCK_WAIT_MS=3000;
export async function lockPasses(root) {
  fs.mkdirSync(inside(root,'passes'),{recursive:true});
  const lock=inside(root,'passes','checking.lock'),deadline=Date.now()+LOCK_WAIT_MS;let cleared=false;
  for(;;) {
    try {fs.closeSync(fs.openSync(lock,'wx'));return ()=>fs.rmSync(lock,{force:true});} catch(error) {if(error.code!=='EEXIST') throw error;}
    let age=0;try {age=Date.now()-fs.lstatSync(lock).mtimeMs;} catch {/* Gone meanwhile: the next turn takes it. */}
    if(age>LOCK_STALE_MS&&!cleared) {cleared=true;fs.rmSync(lock,{force:true});continue;}
    if(Date.now()>=deadline) return null;
    await sleep(25);
  }
}
// What this folder has already committed that the gate file cannot count yet, for the owner's spending caps: every pass still on record, whatever revision it
// was given at, and every file offered that the gate was not read after, by the test a check applies to its own step. Only Higgsfield credits count, and work
// made before the loop is outside every cap. An offer puts its packet in place and then clears its step's record of passes, so where a step has a file on its
// way that file stands for the passes given there, and they are not counted beside it. The records are read before the packets, so in the instant between
// those two acts of an offer the job is seen once and never missed. An amount that cannot be read is null, and the rule refuses on it. Nothing is added up here.
// A paid file that was refused is a job that was paid for, and the gate will never show it. It stays counted, marked as refused, while it is the newest
// answered packet at its step: until it is offered again, a later file there is answered, or the session releases it. One job is counted once at a step.
// A pass at a step the gate shows settled is not counted: no file can be offered there, so nothing could ever clear the record.
// A release lasts only while its step stays settled. It removes nothing: the record of passes stays in the passes folder, where it is not counted at a settled
// step, and a refused packet stays in the outbox, where it is passed over while a record of release names it. Once the gate shows the step open again, by an
// approval or a mark taken back or a file of his own sent back, both count again, as they would had nothing been released. No clock is involved.
const settledAt=(gate,step)=>step.state==='skipped'||markedAt(gate,step)||(step.state==='approved'&&step.tier!=='draft');
const REFUSAL=['REFUSAL.json','tsdpl-refusal.v1'],RECEIPT=['RECEIPT.json','tsdpl-receipt.v1'],RELEASE_FORMAT='tsdpl-release.v1';
// What the records of release at one step set aside: the refused packets they name, the passes they hold, and the record of passes that could not be read.
// Older archives predate the normalized still-count/use fields. Compare their meaning without rewriting the archived bytes.
const passIdentity=pass=>{const normalized={...pass,stills:stillsIn(pass),used:Array.isArray(pass.used)?pass.used.filter(isObj).slice(0,12):[]};return JSON.stringify(Object.fromEntries(Object.keys(normalized).sort().map(key=>[key,normalized[key]])));};
function releasedAt(root,step,project) {
  const packets=new Set(),passes=new Set(),unread=new Set(),folder=folderOf(step);let names=[];
  try {names=namesIn(inside(root,'archive',folder));} catch(error) {if(error instanceof Stop) throw error;return {packets,passes,unread};}
  for(const name of names.filter(name=>/^released-[0-9a-f-]{36}\.json$/.test(name)).slice(0,500)) {
    let body=null;try {body=readJson(inside(root,'archive',folder,name));} catch(error) {if(error instanceof Stop) throw error;}
    if(!isObj(body)||body.format!==RELEASE_FORMAT||body.project_id!==project||body.step!==step) continue;
    for(const item of Array.isArray(body.packets)?body.packets:[]) if(isObj(item)&&typeof item.packet_id==='string') packets.add(item.packet_id);
    for(const pass of Array.isArray(body.passes)?body.passes:[]) passes.add(passIdentity(pass));
    if(typeof body.unread==='string') unread.add(body.unread);
  }
  return {packets,passes,unread};
}
// A pass for more than one still stays on record while its alternates are offered, and is cleared by the offer of the lead. Until then the pass stands for the
// whole set, at its whole quote, and the alternates on their way are not counted beside it. except names one pass to leave out: the one a paid call is being
// let through under, which the spend guard must not count against itself.
export function committedIn(root,gate,{except=null}={}) {
  const passed=[],offered=[],sent=new Set(),sets=new Map(),steps=new Map(gate.steps.map(s=>[folderOf(s.id),s])),listed=(...parts)=>{try {return namesIn(inside(root,...parts)).slice(0,1000);} catch(error) {if(error instanceof Stop) throw error;return [];}};
  for(const name of listed('passes')) {
    const at=name.endsWith('.json')?steps.get(name.slice(0,-5)):undefined;if(!at||settledAt(gate,at)) continue;
    const step=at.id,record=readPasses(root,step);
    if(record===false) passed.push({step,credits:null});
    else if(record&&record.project_id===gate.project_id) for(const pass of record.passes) {
      if(typeof pass.set==='string'&&pass.stills>1) sets.set(step,pass.set);
      if(pass.unit==='HF'&&!pass.voided&&!pass.superseded&&!(except!==null&&pass.id===except)) passed.push({step,credits:Number(pass.quote)});
    }
  }
  for(const folder of listed('outbox')) {
    const step=steps.get(folder)?.id;if(!step) continue;
    const items=packetsFor(root,step),refused=items.map(item=>!!reply(root,step,item,...REFUSAL)),newest=items.findLastIndex((item,i)=>refused[i]||!!reply(root,step,item,...RECEIPT));
    // A refused file the session released is passed over for as long as its step stays settled, and for no longer.
    const aside=newest>=0&&refused[newest]&&settledAt(gate,steps.get(folder))?releasedAt(root,step,gate.project_id).packets:null;
    items.forEach((item,i)=>{
      const out=unseen(root,step,item,gate),back=refused[i]&&i===newest&&!aside?.has(item.packet.packet_id);if(!out&&!back) return;
      if(out&&sets.has(step)&&optionOf(item.packet)?.set===sets.get(step)) return;
      if(out) sent.add(step);
      const job=isObj(item.packet.candidate)?item.packet.candidate.job:undefined;if(job===null) return;
      const charge=isObj(job)?job.charge:undefined,known=isObj(charge)&&typeof charge.unit==='string'&&typeof job.historic==='boolean'?microOf(charge):null,named=isObj(job)&&typeof job.provider==='string'&&typeof job.job_id==='string'?JSON.stringify([job.provider,job.job_id]):null;
      if(known===null) offered.push({step,credits:null,...(back?{refused:true}:{})});
      else if(charge.unit==='HF'&&!job.historic) offered.push({step,credits:Number(known)/1e6,named,...(back?{refused:true}:{})});
    });
  }
  // A refused file gives way to a file on its way at the same step that names the same job, as when the same take was offered again in another container.
  // One job that made two stills of a set is on its way twice under one name. It is one charge, the largest reported.
  const once=new Map(),single=offered.filter(item=>{
    const key=item.named&&!item.refused?item.step+'\n'+item.named:null,first=key?once.get(key):null;
    if(first) {first.credits=first.credits===null||item.credits===null?null:Math.max(first.credits,item.credits);return false;}
    if(key) once.set(key,item);return true;
  });
  const counted=single.filter(item=>!(item.refused&&item.named&&single.some(other=>!other.refused&&other.step===item.step&&other.named===item.named))).map(({step,credits,refused})=>({step,credits,...(refused?{refused}:{})}));
  return [...passed.filter(item=>!sent.has(item.step)),...counted];
}
// The option a packet of this folder was offered with: the set it belongs to and whether it is the lead. Null for a packet offered alone.
function optionOf(packet) {const option=isObj(packet?.candidate)?packet.candidate.option:null;return isObj(option)&&typeof option.set==='string'&&typeof option.lead==='boolean'?option:null;}
// Two steps whose ids differ only by letter case would share one outbox folder and one record of passes on a disk that ignores case, which this Mac's does.
const twinOf=(gate,step)=>gate?.steps.find(s=>s.id!==step&&s.id.toLowerCase()===step.toLowerCase())?.id||null;
const twinWords=(step,twin)=>'Steps '+step+' and '+twin+' differ only by letter case, and on this Mac their files would share one folder. Ask the owner to rename one of the two shots in the shot list.';
// A check that was killed while it waited leaves its fresh request behind, and the relay never removes one. Shot S7b on no check can still be waiting on it,
// so the next check clears it. Withdraw requests are the relay's to remove.
const FRESH_STALE_MS=600000;
function sweepRequests(root) {
  let names=[];
  try {names=namesIn(inside(root,'requests'));} catch(error) {if(error instanceof Stop) throw error;return;}
  for(const name of names.filter(name=>/^fresh-[0-9a-f-]{36}\.json$/.test(name)).slice(0,500)) {
    const file=inside(root,'requests',name);
    try {const stat=fs.lstatSync(file);if(stat.isFile()&&Date.now()-stat.mtimeMs>FRESH_STALE_MS) fs.rmSync(file,{force:true});} catch {/* Gone already, or not this tool's to remove. */}
  }
}
const clock=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
const place=note=>[note.x!==null&&note.y!==null?'pin x '+note.x+' y '+note.y:'',note.start_ms!==null?(note.end_ms!==null&&note.end_ms!==note.start_ms?clock(note.start_ms)+' to '+clock(note.end_ms):'at '+clock(note.start_ms)):''].filter(Boolean).join(' · ')||'whole file';
const noteLine=note=>'note '+plain(note.id)+' · '+(note.resolved?'resolved':note.blocking?'must fix':'open')+(Number.isSafeInteger(note.version)?' · left on v'+note.version+', still open':'')+' · '+place(note)+' · "'+plain(note.text)+'"';
// A decision a session relayed from his words in chat is said as that, never as his own tap on the page. Its note is his words as that session quoted them.
const decisionLine=d=>(d.relayed===true?'sent back on the owner\'s word in chat, relayed by a session':'owner '+(d.decision==='withdrawn'?'took his approval back':d.decision.replace('_',' ')))+' · '+d.at+(d.scopes.length?' · '+d.scopes.map(plain).join(', '):'')+(d.note?' · "'+plain(d.note)+'"':'');
function sentBack(step) {const latest=new Map();for(const d of step.decisions)for(const scope of d.scopes)latest.set(scope,d.decision);return [...latest.values()].includes('changes_requested');}
// A step's state in plain words, with what the bare state would hide.
const standing=step=>step.state==='skipped'?'not reviewed here':step.state.replace('_',' ')+(step.state==='approved'&&step.tier==='draft'?' (draft only)':step.withdrawn?' (withdrawn)':step.awaiting_decision?' (waiting on the owner)':step.state==='blocked'&&sentBack(step)?' (sent back)':'');
// A step the owner marked keeps its mark whatever its state reads: one he then sent back reads changes requested and still takes no version until he withdraws the mark.
const markedAt=(gate,step)=>gate.marks.some(mark=>mark.step===step.id);
const stateOf=(step,gate)=>standing(step)+(step.state!=='skipped'&&step.state!=='approved'&&markedAt(gate,step)?' · marked as not reviewed here':'')+(step.held?' · ON HOLD':'');
const capLine=cap=>'cap · '+(cap.steps==='all'?'every step':cap.steps.map(plain).join(', '))+' · '+shownAmount(cap.cap)+' HF · reported '+shownAmount(cap.spent)+' · '+shownAmount(cap.remaining)+' left'+(cap.attempts===null?'':' · attempts '+cap.attempts_used+' of '+cap.attempts)+' · "'+plain(cap.words)+'"';
const holdLine=hold=>'hold · '+(hold.steps==='all'?'every step':hold.steps.map(plain).join(', '))+' · "'+plain(hold.reason)+'" · since '+hold.set_at+' · nothing is made or offered there until the owner lifts it';
const versionLine=step=>step.current?'v'+step.current.number+' · sha256 '+step.current.sha256+(step.tier?' · '+step.tier:''):'no version';
// Whether a line that gives a step's state says it is marked: a marked step he has since approved here reads approved and nothing more.
const markShown=(step,gate)=>!!step&&(step.state==='skipped'||(step.state!=='approved'&&markedAt(gate,step)));
// The decisions that are his latest word on at least one criterion of the current version: what the step's state rests on.
function standingSaid(step) {const latest=new Map();for(const d of step.decisions)for(const scope of d.scopes)latest.set(scope,d);const stand=new Set(latest.values());return step.decisions.filter(d=>stand.has(d));}

// RELEASE 20. Shot cards, lessons, the likeness gate, stills offered as a set, the spend guard and asks. Each reaches a session only through a key the gate
// file carries after the owner turned its rule on for this commercial, and every key is read by the application's own strict reader before this tool sees it.
const shotOf=step=>step.includes(':')?step.slice(0,step.indexOf(':')):null;
// The reference step of the shot a step belongs to, which is where the shot's card stands. Null for a step with no shot.
const referenceAt=(gate,step)=>{const shot=shotOf(step);return shot?gate.steps.find(s=>s.id===shot+':reference')||null:null;};
const money=quote=>isObj(quote)?shownAmount(quote)+' '+plain(quote.unit||'HF'):'no quote';
const stillWords=n=>n+(n===1?' still':' stills');
const labelOf=(flags,root)=>(flags.session??(path.basename(path.dirname(root)).replace(/[^A-Za-z0-9 ._-]+/g,'-').replace(/^[ .-]+|[ .-]+$/g,'').slice(0,60)||'session')).trim();
// One line of the session's own words for a packet or a question: plain, with no markup and nothing shaped like a web address, a path or a credential.
const clean=(text,max)=>typeof text==='string'&&!!text&&text.length<=max&&text===text.trim()&&plain(text)===text&&!unsafeText(text,max)&&!marked(text);
const need=(rules,what)=>{if(!rules) throw new Stop(EXIT.fault,'This checkout holds no rule for '+what+', so nothing was decided or written. Update the checkout to the release the owner publishes from.');return rules;};
// --lesson "L4=followed: <how>", "L7=na" or "L9=not_followed: <why>". Each lesson is answered once. Null when the flag was not given.
function lessonFlags(values) {
  if(!values) return null;
  const out={followed:[],not_followed:[],na:[]},seen=new Set();
  for(const value of values) {
    const match=/^L(\d{1,6})=(followed|not_followed|na)(?:\s*:\s*(.*))?$/.exec(value.trim()),how=match&&match[3]!==undefined?match[3].trim():'';
    if(!match||Number(match[1])<1) throw usage('--lesson takes "L<number>=followed: <how>", "L<number>=na" or "L<number>=not_followed: <why>".');
    const n=Number(match[1]);if(seen.has(n)) throw usage('--lesson answers lesson '+n+' twice.');seen.add(n);
    if(match[2]==='na') {if(how) throw usage('--lesson "L'+n+'=na" takes no words: the lesson does not apply to this work.');out.na.push(n);continue;}
    if(!clean(how,100)) throw usage('--lesson "L'+n+'='+match[2]+': ..." says how in 1 to 100 plain characters, with no markup, web address, path or credential.');
    out[match[2]].push({n,how});
  }
  return out;
}
const lessonLine=lesson=>'lesson '+lesson.n+' · '+plain(lesson.family)+' · "'+plain(lesson.text)+'"';
// The lessons that apply to this work and that none of the answers speaks to, by the application's own rule. Each is named, and the command ends with exit 2.
function unansweredAt(gate,role,answers,how) {
  if(!gate.lessons) return;
  const rules=need(lessonRules,'lessons'),missing=rules.unanswered(gate.lessons,rules.familiesFor(role),...answers);
  if(missing.length) throw usage((missing.length===1?'One lesson of the owner has no answer here':missing.length+' lessons of the owner have no answer here')+'. '+missing.map(lesson=>'Lesson '+lesson.n+': "'+plain(lesson.text).slice(0,300)+'"').join(' ')+' '+how);
}
const answersRead=(answers,where)=>{const read=need(lessonRules,'lessons').validateAnswers(answers,where);if(!read.answers) throw usage('These lesson answers cannot be written. '+read.errors.join('; ')+'.');return read.answers;};
// The answers this folder's own card gave, for the card the gate names by its hash. The gate carries a card's state and never its words, so they are read from
// the packet the tool wrote, and only when that packet hashes to the card the owner decided on.
function cardPacketsFor(root,shot) {
  let names=[];
  try {names=namesIn(inside(root,'outbox',shot+'_reference'));} catch(error) {if(error instanceof Stop) throw error;return [];}
  return names.filter(name=>/^[a-f0-9]{12}$/.test(name)).flatMap(name=>{
    try {
      const dir=inside(root,'outbox',shot+'_reference',name),packet=readJson(inside(root,'outbox',shot+'_reference',name,'CARD.json'));
      if(!isObj(packet)||packet.format!=='tsdpl-card.v1'||packet.shot_id!==shot||typeof packet.packet_id!=='string'||!PACKET_ID.test(packet.packet_id)||typeof packet.sha256!=='string'||!SHA256.test(packet.sha256)||!packet.sha256.startsWith(name)||!isObj(packet.card)) return [];
      return [{dir,name,packet,sha256:packet.sha256,created_at:String(packet.created_at||'')}];
    } catch(error) {if(error instanceof Stop) throw error;return [];}
  }).sort((a,b)=>a.created_at<b.created_at?-1:a.created_at>b.created_at?1:0);
}
const CARD_RECEIPT=['RECEIPT.json','tsdpl-card-receipt.v1'];
const cardOwn=(root,shot,sha256)=>cardPacketsFor(root,shot).findLast(item=>item.sha256===sha256)?.packet.card||null;
const cardAnswers=(root,shot,sha256)=>{const own=sha256?cardOwn(root,shot,sha256):null;return own&&isObj(own.lessons)?own.lessons:null;};
const cardLine=(shot,card)=>plain(shot)+' · card v'+card.number+' · '+(card.state==='approved'?'approved by the owner'+(card.approved_at?' · '+card.approved_at:'')+' · opens '+stillWords(card.stills)+' · '+money(card.quote):card.state==='changes_requested'?'sent back by the owner':'waiting on the owner · asks for '+stillWords(card.stills)+' · '+money(card.quote));
// The spend guard's own state file, as the hook leaves it. It is a report of the hook, read strictly: anything else in its place reads as no guard.
const GUARD_FORMAT='tsdpl-guard.v1',GUARD_ALIVE_MS=30*1000,GUARD_PASS_MS=120*1000;
export function guardState(root,project) {
  try {const state=readJson(inside(root,'guard','STATE.json'));return isObj(state)&&state.format===GUARD_FORMAT&&state.project_id===project&&(state.mode==='watch'||state.mode==='enforce')&&Number.isFinite(Date.parse(String(state.last_run_at)))?state:null;}
  catch(error) {if(error instanceof Stop) throw error;return null;}
}
const guardAlive=(state,now)=>!!state&&state.mode==='enforce'&&Math.abs(now-Date.parse(state.last_run_at))<=GUARD_ALIVE_MS;
// How long a pass stays good for the guard: two minutes, and one minute for a job that needed a newly verified read.
const passWindow=pass=>Number(pass.quote)>=FRESH_FROM_CREDITS?FRESH_LIMIT_MS:GUARD_PASS_MS;
const passAge=(pass,now)=>now-Date.parse(String(pass.at));
const stepOfFolder=name=>{const match=/^(.+)_(frame|reference|clip)$/.exec(name);return match?match[1]+':'+match[2]:name;};
// Every record of passes this folder holds for this commercial, by step.
function passRecords(root,project) {
  let names=[];
  try {names=namesIn(inside(root,'passes')).filter(name=>name.endsWith('.json')).slice(0,1000);} catch(error) {if(error instanceof Stop) throw error;return [];}
  return names.flatMap(name=>{const step=stepOfFolder(name.slice(0,-5));if(!STEP_ID.test(step)) return [];const record=readPasses(root,step);return record&&record.project_id===project?[{step,record}]:[];});
}
// Pass records are retained even after a guard window expires. No local stamp or elapsed time proves a provider job was never submitted.
// THE SPEND GUARD'S QUESTION. Take 1 asks this for one paid provider call: is there exactly one pass that is still good, with a use left for it, and does the
// application's own rule still pass on the gate as it stands this second, with the pass's own ask and with that pass left out of what the folder has committed?
// When it does, the pass is stamped with the call. Nothing here can give a pass: only tsdpl check does, and this only ever refuses or records.
// call: {tool, uses, input_sha256, prompt, now, stamp}. uses is how many jobs the one call makes. stamp false judges and writes nothing.
export async function spendVerdict({root,project,call}) {
  const now=call.now??Date.now(),uses=Number.isInteger(call.uses)&&call.uses>=1?call.uses:1,out=(ok,reason,more={})=>({ok,reason,step:null,quote:null,unit:null,gate_revision:null,...more});
  const unlock=await lockPasses(root);
  if(!unlock) return out(false,'A check in this folder is still running, and one command at a time reads the record of passes. Make the call again.');
  try {
    const loaded=await loadGate(root),revision=loaded.gate?loaded.gate.line_revision:null,open=[];
    for(const {step,record} of passRecords(root,project)) for(const pass of record.passes) {
      const age=passAge(pass,now);
      if(!pass.voided&&Number.isFinite(age)&&age>=0&&age<=passWindow(pass)&&pass.used.length<pass.stills) open.push({step,record,pass});
    }
    if(!open.length) return out(false,'No pass is on record for this call. Run tsdpl check for the step and the quote first, and make the call within '+GUARD_PASS_MS/1000+' seconds of the pass ('+FRESH_LIMIT_MS/1000+' for a job of '+FRESH_FROM_CREDITS+' credits or more).',{gate_revision:revision});
    if(open.length>1) return out(false,'Passes are open at '+open.map(item=>item.step).join(' and ')+' at once, and the guard cannot tell which this call is for. One paid job at a time: let the other pass run out, then check again for this job.',{gate_revision:revision});
    const {step,record,pass}=open[0],at={step,quote:pass.quote,unit:pass.unit,gate_revision:revision},left=pass.stills-pass.used.length;
    if(uses>left) return out(false,'This call makes '+uses+' jobs and the pass at '+step+' has '+left+' left of '+pass.stills+'. A pass is for one job, and a pass for a set of stills for that many.',at);
    const gate=loaded.file,send=Array.isArray(pass.send)?pass.send.filter(item=>isObj(item)&&typeof item.step==='string'&&typeof item.sha256==='string').map(item=>({step:item.step,sha256:item.sha256})):[];
    const result=mayProduce(loaded.raw,step,{quote:Number(pass.quote),unit:pass.unit,send,tier:pass.tier??null,fresh:pass.fresh===true,stills:pass.stills,now,project_id:project,committed:gate?.allocations&&gate.project_id===project?committedIn(root,gate,{except:pass.id??null}):[]});
    if(!result.ok) return out(false,'The pass at '+step+' no longer holds: '+result.reason,at);
    // Whether the prompt sent is the prompt on the card the pass was given under. Null when the call shows no prompt or the pass names no card of this folder.
    const own=typeof pass.card_sha256==='string'&&shotOf(step)?cardOwn(root,shotOf(step),pass.card_sha256):null,wanted=isObj(own?.prompt)&&typeof own.prompt.text==='string'?own.prompt.text.trim():null;
    const prompt_matched=wanted===null||typeof call.prompt!=='string'?null:call.prompt.trim()===wanted;
    if(call.stamp!==false) {
      const stamp={at:new Date(now).toISOString(),tool:plain(call.tool||'').slice(0,160),input_sha256:typeof call.input_sha256==='string'&&SHA256.test(call.input_sha256)?call.input_sha256:null,prompt_matched};
      writePasses(root,step,{...record,passes:record.passes.map(one=>one===pass?{...pass,used:[...pass.used,...Array.from({length:uses},()=>stamp)]}:one)});
    }
    return out(true,'Allowed under the pass for '+step+' ('+pass.quote+' '+pass.unit+').',{...at,prompt_matched,tier:pass.tier??null});
  } finally {unlock();}
}

// What the owner did, as the gate file carries it, and what this folder has already printed of it. The first time wait, notes, status or watch prints one of
// his acts it leaves one small file in the heard folder, named by a digest of the act: the tool's own memory, which the relay never looks at. A decision
// also gets a file in the seen folder, which the relay carries so that his screen can say the session has read it. That file is written once, whole, and
// only for a decision this tool has printed. Nothing is written from a stale gate: what it holds may no longer be what he thinks.
const SEEN_FORMAT='tsdpl-seen.v1',HEARD_FORMAT='tsdpl-heard.v1',NEWS_LIMIT=60;
// What is printed is taken as read, and the tool cannot tell who runs it. --look on status and notes is for anyone who is not the producing session of the
// folder: the same lines, with nothing remembered and no file for the relay, and the first line says so.
const LOOK=' · look only: nothing printed here is marked as read';
// The gate file gives a decision no id. A session names one by what the file does carry: the version it was made on, the millisecond it was saved at and one
// letter for what it was. The Site forms the same name from its own record and reads it back to the decision. Take 3 module forms that name where the
// tree has it (decisionRef), and then it is the module's own that is used; the same three parts are joined here for a tree that does not have it yet.
// A gate file that does give a decision an id is taken at its word: the id is the name.
const KINDS={approved:'a',changes_requested:'c',withdrawn:'w'},STAMP=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const refOf=typeof decisionRef==='function'?decisionRef:(versionId,decision)=>{
  const at=typeof decision.at==='string'&&STAMP.test(decision.at)?Date.parse(decision.at):NaN,kind=Object.hasOwn(KINDS,decision.decision)?KINDS[decision.decision]:'';
  return typeof versionId==='string'&&versionId.length>0&&versionId.length<=120&&Number.isSafeInteger(at)&&at>=0&&kind?versionId+'.'+at+'.'+kind:null;
};
export const decisionName=(versionId,decision)=>!isObj(decision)?null:typeof decision.id==='string'?decision.id:refOf(versionId,decision);
// The file is named for the decision, with every character but a letter, a digit and a hyphen written as an underscore, which is the name the relay looks
// for: a colon or a full stop in a file's name is one the browser's folder access may not take. A name of any other shape gets no file.
const DECISION_ID=/^[A-Za-z0-9][A-Za-z0-9:._-]{0,159}$/;
export const seenName=id=>typeof id==='string'&&DECISION_ID.test(id)?id.replace(/[^A-Za-z0-9-]/g,'_')+'.json':null;
const digest=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,32);
// Built whole in the tmp folder and given its name only when nothing holds that name yet, so a file is never met half written and never written twice.
function leave(root,folder,name,body) {
  const target=inside(root,folder,name);if(fs.existsSync(target)) return false;
  fs.mkdirSync(inside(root,'tmp'),{recursive:true});fs.mkdirSync(inside(root,folder),{recursive:true});
  const temporary=inside(root,'tmp',randomUUID()+'.json');fs.writeFileSync(temporary,JSON.stringify(body,null,2)+'\n',{flag:'wx'});
  // A second name for the finished file fails when the name is taken, which a rename would not. A disk that keeps no second names gets the rename.
  try {fs.linkSync(temporary,target);return true;}
  catch(error) {if(error.code==='EEXIST'||fs.existsSync(target)) return false;renameOver(temporary,target);return true;}
  finally {fs.rmSync(temporary,{force:true});}
}
// Every act of his the gate carries: holds, caps and marks first, then each step's decisions and notes on its current version, oldest first. A decision that
// was passed over, because a later one was printed in its place, is remembered under a second name and is never printed as news.
function actsIn(gate) {
  const p=gate.project_id,acts=[],act=(kind,key,line,more={})=>acts.push({kind,name:kind+'-'+digest(p,...key),also:[],line,...more});
  for(const hold of gate.holds||[]) act('hold',[hold.id],holdLine(hold),{keep:{steps:hold.steps,words:hold.reason}});
  for(const cap of gate.allocations||[]) act('cap',[cap.id],capLine(cap),{keep:{steps:cap.steps,words:cap.words}});
  for(const mark of gate.marks) act('mark',[mark.step,mark.since],plain(mark.step)+' · marked as not reviewed here · since '+mark.since+' · no file is taken there until the owner withdraws the mark',{step:mark.step,keep:{steps:[mark.step],words:''}});
  for(const step of gate.steps) {
    const at=step.id+' · v'+(step.current?step.current.number:0)+' · ';
    step.decisions.forEach((decision,i)=>{
      const key=[step.id,step.current?.version_id,decision.decision,decision.at,decision.scopes,decision.note];
      // A relayed decision is also remembered under a name of its own, with its step, its version and his words, so that his undoing it can be told later.
      act('said',key,at+decisionLine(decision)+(i===step.decisions.length-1?' · the step now reads '+stateOf(step,gate):''),{step:step.id,decision,id:decisionName(step.current?.version_id,decision),past:'past-'+digest(p,...key),...(decision.relayed===true?{also:['relayed-'+digest(p,...key)],keep:{steps:[step.id],words:decision.note,version_id:step.current?.version_id}}:{})});
    });
    for(const note of step.notes) act('note',note.resolved?[note.id,'resolved']:[note.id],at+noteLine(note),{step:step.id,note,also:note.resolved?['note-'+digest(p,note.id)]:[]});
    // No card decision is news: the shot card step left the line on 2026-11-04, and nothing of a card is printed, whatever a gate holds.
  }
  // His answer to a question this session asked, or that he dismissed it. The question's own words are read from the file this folder wrote.
  for(const ask of gate.asks||[]) {
    if(!ask.answer&&!ask.dismissed) continue;
    const where=ask.step?plain(ask.step):'the whole commercial',settled=ask.answer?{state:'answered',answer:ask.answer}:{state:'dismissed'};
    act('ask',ask.answer?[ask.ask_id,'a',ask.answer.key,ask.answer.at]:[ask.ask_id,'x'],'ask '+plain(ask.ask_id)+' · '+where+' · '+(ask.answer?'the owner answered '+plain(ask.answer.key)+') "'+plain(ask.answer.label)+'" · '+ask.answer.at+' · his answer to that one question, and no approval and no pass':'the owner dismissed this question without an answer'),{ask,id:ask.answer?ask.ask_id:null,seen_step:ask.step||gate.steps[0]?.id,also:['asked-'+digest(p,ask.ask_id)],keep:{steps:ask.step?[ask.step]:[],words:'',...settled}});
  }
  return acts;
}
const ELSEWHERE_WORDS=Object.freeze({said:'decision',note:'note',hold:'hold',cap:'spending cap',mark:'mark',card:'card decision',ask:'answer to a question'});
function printedElsewhere(root,project,since) {
  let names=[];try {names=namesIn(inside(root,'heard')).filter(name=>/^[a-z]+-[a-f0-9]{32}\.json$/.test(name)).slice(0,50000);} catch(error) {if(error instanceof Stop) throw error;return [];}
  const out=[];
  for(const file of names) {
    const kind=file.slice(0,file.indexOf('-'));if(!Object.prototype.hasOwnProperty.call(ELSEWHERE_WORDS,kind)) continue;
    let kept=null;try {kept=readJson(inside(root,'heard',file));} catch(error) {if(error instanceof Stop) throw error;}
    if(!isObj(kept)||kept.format!==HEARD_FORMAT||kept.project_id!==project||kept.kind!==kind||typeof kept.at!=='string'||!(Date.parse(kept.at)>=since)) continue;
    out.push({at:kept.at,line:(typeof kept.step==='string'?plain(kept.step):'the whole commercial')+' · the owner\'s '+ELSEWHERE_WORDS[kind]+' was printed at '+kept.at+' by another tsdpl command on this folder (status, notes, wait, asks or reopen) · read it with tsdpl status --look'});
  }
  return out.sort((a,b)=>a.at.localeCompare(b.at));
}
function heardIn(root) {
  try {return new Set(namesIn(inside(root,'heard')).filter(name=>/^[a-z]+-[a-f0-9]{32}\.json$/.test(name)).slice(0,50000).map(name=>name.slice(0,-5)));}
  catch(error) {if(error instanceof Stop) throw error;return new Set();}
}
// What the gate holds of his that this folder has not printed, and before it the holds, caps and marks this folder printed that the gate no longer lists:
// a hold he lifted, a cap he ended, a mark he withdrew. The same goes for a reopen this folder printed that the gate no longer lists while the version it
// was made on still stands at its step: he undid it. Once another version stands there the reopen has been answered, and nothing is said of it.
function news(root,gate) {
  const heard=heardIn(root),acts=actsIn(gate),present=new Set(acts.flatMap(act=>[act.name,...act.also])),gone=[];
  for(const name of heard) {
    if(!/^(hold|cap|mark|relayed)-/.test(name)||present.has(name)) continue;
    let kept=null;try {kept=readJson(inside(root,'heard',name+'.json'));} catch(error) {if(error instanceof Stop) throw error;}
    if(!isObj(kept)||kept.format!==HEARD_FORMAT||kept.project_id!==gate.project_id) continue;
    if(name.startsWith('relayed-')) {
      // A receipt can arrive before its gate. An older gate proves nothing about an Undo.
      if(Number.isSafeInteger(kept.revision)&&gate.line_revision<kept.revision) continue;
      const at=typeof kept.step==='string'?gate.steps.find(step=>step.id===kept.step):null;if(!at?.current||at.current.version_id!==kept.version_id) continue;
      gone.push({kind:'gone',name,also:[],line:'reopen undone · '+plain(at.id)+' · v'+at.current.number+' · the owner undid the reopen that was relayed from chat'+(typeof kept.words==='string'&&kept.words?' · "'+plain(kept.words)+'"':'')+' · the step now reads '+stateOf(at,gate)+' · stop any retake there, do not reopen it again on those words, and run tsdpl check before the next job'});continue;
    }
    const where=kept.steps==='all'?'every step':(Array.isArray(kept.steps)?kept.steps:[]).filter(step=>typeof step==='string').slice(0,200).map(plain).join(', '),words=typeof kept.words==='string'&&kept.words?' · "'+plain(kept.words)+'"':'';
    gone.push({kind:'gone',name,also:[],line:name.startsWith('hold-')?'hold lifted · '+where+words+' · that hold stops nothing there any more':name.startsWith('cap-')?'cap ended · '+where+words+' · that cap limits no quote any more':where+' · no longer marked as not reviewed here · the owner withdrew the mark'});
  }
  return [...gone,...acts.filter(act=>!heard.has(act.name)&&!heard.has(act.past))];
}
// Called after the lines are printed. printed is false for a decision that was passed over: it is remembered and gets no file for the relay.
function heardAs(root,gate,acts,printed=true) {
  for(const act of acts) {
    if(act.kind==='gone') {
      // Keep a tombstone before forgetting a reopen, so a late/replayed answer cannot announce the same Undo twice.
      if(act.name.startsWith('relayed-')) leave(root,'heard','undone-'+act.name.slice(8)+'.json',{format:HEARD_FORMAT,project_id:gate.project_id,at:new Date().toISOString()});
      fs.rmSync(inside(root,'heard',act.name+'.json'),{force:true});continue;
    }
    const first=!fs.existsSync(inside(root,'heard',act.name+'.json')),body={format:HEARD_FORMAT,project_id:gate.project_id,kind:act.kind,at:new Date().toISOString(),...(act.step?{step:act.step}:{}),...(act.keep||{})};
    if(!printed) {if(first) leave(root,'heard',act.past+'.json',body);continue;}
    // The file for the relay comes first: were this run to end between the two, the decision is printed again and the file already there is left as it is.
    // An answer to a question gets its file too, named by the question's own id. A dismissal and a card decision get none.
    const file=first&&(act.kind==='said'||act.kind==='ask')?seenName(act.id):null;
    if(file) leave(root,'seen',file,{format:SEEN_FORMAT,project_id:gate.project_id,decision_id:act.id,step:act.kind==='ask'?act.seen_step:act.step,seen_at:new Date().toISOString()});
    for(const name of [...act.also,act.name]) leave(root,'heard',name+'.json',body);
  }
}
// One step's outcome was printed with these decisions and notes of his. Decisions older than the newest one printed are passed over.
function heardAt(root,gate,step,said,notes=[],mark=false) {
  const here=actsIn(gate).filter(act=>act.step===step.id),newest=Math.max(-1,...said.map(d=>step.decisions.indexOf(d)));
  heardAs(root,gate,here.filter(act=>act.kind==='said'&&!said.includes(act.decision)&&step.decisions.indexOf(act.decision)<newest),false);
  heardAs(root,gate,here.filter(act=>(act.kind==='said'&&said.includes(act.decision))||(act.kind==='note'&&notes.includes(act.note))||(mark&&act.kind==='mark')));
}
// Where a step stands for the session that is waiting on it. A version held by a step above it will get no decision until that step is settled.
function outcome(step,gate) {
  if(step.state==='approved') return 'approved';
  if(step.withdrawn) return 'withdrawn';
  if(markedAt(gate,step)) return 'marked';
  if(step.state==='changes_requested'||(step.state==='blocked'&&sentBack(step))) return 'changes_requested';
  if(step.state==='blocked'&&step.depends_on.some(id=>!['approved','skipped'].includes(gate.steps.find(s=>s.id===id)?.state))) return 'held_upstream';
  if(step.awaiting_decision||step.state==='review'||step.state==='upload_needed') return 'waiting';
  if(step.state==='blocked') return 'inputs_changed';
  if(step.state==='skipped') return 'marked';
  return 'nothing';
}
// The relay writes a file that opens nothing in place of the gate when it can no longer stand behind one.
const opensNothing=raw=>isObj(raw)&&raw.format===GATE_FORMAT&&typeof raw.unreadable==='string';
// The relay writes that file for more than one reason: it was paused, the sign-in was lost, the commercial was closed, or the gate did not pass the strict
// reading. The file says which in its own words, and those are what the session is given, as plain text, so no cause is ever stated that the file does not state.
const opensNothingWords=raw=>{const why=plain(raw.unreadable).slice(0,300);return 'The relay wrote a gate file that opens nothing'+(why?', and says why: "'+why+'" Nothing is open until the relay writes a gate again. Tell the owner once, with these words, and run this again when he answers.':'. Nothing is open until the relay writes a gate again. Tell the owner once, and run this again when he answers.');};
// A usable gate for the read-only commands: readable, for this commercial, and verified recently enough. `kind` names the trouble in one word.
function usable(loaded,project) {
  const now=Date.now(),file=loaded.file;
  if(!file) return loaded.raw===null?{kind:'missing',problem:'No gate file was found. Open the relay window for this commercial.',code:EXIT.no_gate}:opensNothing(loaded.raw)?{kind:'nothing',problem:opensNothingWords(loaded.raw),code:EXIT.no_gate}:{kind:'unreadable',problem:'The gate file could not be read. Wait for the relay to write it again.',code:EXIT.no_gate};
  if(project!==file.project_id) return {kind:'other',problem:'This gate file belongs to another commercial ('+plain(file.project_id)+').',code:EXIT.refused};
  const age=now-Date.parse(file.checked_at);
  if(age<0) return {kind:'future',problem:'The gate file is dated in the future. Check the clock on this Mac.',code:EXIT.no_gate,age};
  if(age>GATE_LIMIT_MS) return {kind:'stale',problem:'The gate file was last verified '+Math.round(age/1000)+' seconds ago and the limit is '+GATE_LIMIT_MS/1000+'. Check that the relay window is open and awake. It writes no gate while it uploads a large file, so a long upload can also cause this.',code:EXIT.no_gate,age};
  return {file,age};
}

// RELEASING A PASS. One commercial's alternate final came back from the provider "nsfw" twice with no output, both refunded, and the two passes
// at that revision then stopped a third try that cost nothing, until his words reopened the step. A job the provider ended with no output is named with
// --void, and --ledger names the session's paid ledger (outside the relay folder) that shows it: a row accepting the job, and a row ending it with no
// output (failed, nsfw, error, refused, rejected, blocked, moderated or cancelled), and no row of a file it made. --retake says what happened, refund
// included. The oldest pass still counted at this revision is marked voided with that evidence: it stays on record, no longer counts toward the two passes,
// a spending cap or the guard's open passes, and the next offer at this step discloses it in a check line.
const NO_OUTPUT=new Set(['failed','failure','error','nsfw','refused','rejected','blocked','moderated','cancelled','canceled']),LEDGER_MOST=64*1024*1024;
// The ledger is streamed line by line and hashed as it is read: the tool reads no file whole but small JSON behind a size limit.
async function ledgerRows(file) {
  const hash=createHash('sha256'),decoder=new TextDecoder(),rows=[];let rest='';
  const take=line=>{try {const row=JSON.parse(line);if(isObj(row)) rows.push(row);} catch {/* Not a ledger row. */}};
  for await (const chunk of fs.createReadStream(file)) {hash.update(chunk);const parts=(rest+decoder.decode(chunk,{stream:true})).split('\n');rest=parts.pop();for(const line of parts) take(line);}
  take(rest+decoder.decode());
  return {rows,sha256:hash.digest('hex')};
}
async function releasePass(root,step,gate,flags,retake) {
  if(flags.void===undefined||flags.ledger===undefined) throw usage('--void and --ledger go together: the job the provider ended with no output, and the paid ledger that shows it.');
  if(retake===null) throw usage('--void needs --retake, saying what happened to that job and that it was refunded.');
  const job=String(flags.void).trim();if(!/^[A-Za-z0-9_-]{6,120}$/.test(job)) throw usage('--void is the provider job id of the job that made nothing.');
  const file=path.resolve(String(flags.ledger));let read;
  try {const stat=fs.statSync(file);if(!stat.isFile()||stat.size>LEDGER_MOST) throw new Error();read=await ledgerRows(file);} catch {throw usage('--ledger is the paid ledger file of this session (JSON lines), at most 64 MB.');}
  const rows=read.rows;
  const event=row=>String(row.event||'').toLowerCase(),named=row=>row.job_id===job||(Array.isArray(row.all_ids)&&row.all_ids.includes(job));
  if(!rows.some(row=>event(row)==='accepted'&&named(row))) throw new Stop(EXIT.refused,'The ledger '+plain(file)+' shows no accepted job '+job+'. Name the job the provider accepted for this pass.');
  const ended=rows.find(row=>['ended','outcome'].includes(event(row))&&row.job_id===job&&NO_OUTPUT.has(String(row.status||'').toLowerCase()));
  if(!ended) throw new Stop(EXIT.refused,'The ledger shows no end of job '+job+' with no output. A pass is released only for a job the provider ended failed, nsfw, error, refused, rejected, blocked, moderated or cancelled.');
  const made=rows.find(row=>row.job_id===job&&(event(row)==='downloaded'||typeof row.sha256==='string'||typeof row.file==='string'));
  if(made) throw new Stop(EXIT.refused,'The ledger shows job '+job+' made a file'+(typeof made.file==='string'?' ('+plain(made.file)+')':'')+'. Offer that file: a pass is released only for a job that made nothing.');
  const release=await lockPasses(root);if(!release) throw new Stop(EXIT.refused,'Another check in this folder is still running, and one check at a time reads and writes the record of passes. Run this check again.');
  try {
    const record=readPasses(root,step);
    if(!record||record.project_id!==gate.project_id) throw new Stop(EXIT.refused,'No pass is on record at '+step+', so there is none to release.');
    if(record.passes.some(pass=>pass.voided?.job_id===job)) throw new Stop(EXIT.refused,'The pass of job '+job+' was already released.');
    const open=record.passes.filter(pass=>pass.line_revision===gate.line_revision&&!pass.voided),pick=open.find(pass=>pass.used.length>0)||open[0];
    if(!pick) throw new Stop(EXIT.refused,'No pass given at gate revision '+gate.line_revision+' is left to release at '+step+'. The count already starts again at this revision.');
    const voided={job_id:job,status:String(ended.status).toLowerCase(),said:retake,ledger:file,ledger_sha256:read.sha256,at:new Date().toISOString()};
    writePasses(root,step,{...record,passes:record.passes.map(pass=>pass===pick?{...pass,voided}:pass)});
    return voided;
  } finally {release();}
}

// THE DISK FLOOR. A check opens a
// paid job whose output comes down to this Mac, and an offer copies its file into the outbox, so neither starts while the disk holding the tsdpl folder has
// less than 5 GiB free. The words say where big outputs go. TSDPL_DISK_FLOOR_GIB sets another floor, for a test.
const DISK_FLOOR_GIB=5,OVERFLOW_DIR=process.env.TSDPL_OVERFLOW_DIR||'';
function diskStop(root,what) {
  let free;try {const stat=fs.statfsSync(root);free=Number(stat.bavail)*Number(stat.bsize);} catch {return null;}
  const floor=(process.env.TSDPL_DISK_FLOOR_GIB&&/^\d{1,7}(?:\.\d{1,3})?$/.test(process.env.TSDPL_DISK_FLOOR_GIB)?Number(process.env.TSDPL_DISK_FLOOR_GIB):DISK_FLOOR_GIB)*1024**3;
  if(free>=floor) return null;
  const commercial=sessionLabel(root).toLowerCase().replace(/[^a-z0-9._-]+/g,'-'),mac=process.platform==='darwin',mounted=!!OVERFLOW_DIR&&fs.existsSync(OVERFLOW_DIR);
  // Big files go to the folder TSDPL_OVERFLOW_DIR names (an external drive, say), else to an external drive in a folder named for the commercial.
  const where=OVERFLOW_DIR?OVERFLOW_DIR.replace(/[\\/]+$/,'')+'/'+commercial+'/'+(mounted?'':' (that folder is not there: connect its drive first)'):'an external drive, in a folder named '+commercial;
  return 'not started · '+what+' · this '+(mac?'Mac':'computer')+' has '+(free/1024**3).toFixed(1)+' GiB free, under the '+(floor/1024**3)+' GiB floor for heavy local work. Nothing was written or spent. Move masters and intermediates over about 200 MB to '+where+', never delete without his yes, and run this again once there is room.';
}
async function check({flags,positionals}) {
  const root=safeDir(flags.dir),project=projectOf(flags),step=stepOf(positionals[0]),quote=credits(flags.quote,'quote'),unit=unitOf(flags.unit),tier=clipTier(step,tierOf(flags.tier)),send=await hashed(flags.send,'send');
  // A free check opens no download; a paid one is held to the disk floor.
  {const stop=quote>0?diskStop(root,'check '+step):null;if(stop) {say(stop);return EXIT.refused;}}
  const limit=seconds(flags.timeout,90000,'timeout'),poll=seconds(flags.poll,1000,'poll'),retake=flags.retake===undefined?null:flags.retake.trim();
  if(retake!==null&&(!retake||retake.length>300||plain(retake)!==retake||unsafeText(retake,300))) throw usage('--retake is one plain line of at most 300 characters that says what happened to the last job.');
  if(flags.stills!==undefined&&!/^[1-3]$/.test(flags.stills)) throw usage('--stills is how many stills this one pass is for: 1, 2 or 3.');
  const stills=flags.stills===undefined?1:Number(flags.stills),said=lessonFlags(flags.lesson);
  if(stills>1&&!step.endsWith(':reference')) throw usage('--stills is for stills, so it is given at a reference step only.');
  sweepRequests(root);
  // Every original pass stays counted. Expiry and a missing hook stamp do not establish non-submission.
  let loaded,fresh=false,backwards=false;
  if(flags.fresh) {
    // Ask the relay for a newly verified read and wait, bounded, for a gate that answers this very request and was read after it
    // was written. The gate that ends the wait is the one that is judged; the file is not read a second time.
    const request=writeRequest(root,{kind:'fresh_gate',step}),deadline=Date.now()+limit;let newest=-1;
    try {
      for(;;) {
        loaded=await loadGate(root);const seen=loaded.file;
        if(seen&&seen.answers.includes(request.id)&&Date.parse(seen.read_at)>=Date.parse(request.at)) {fresh=true;backwards=seen.line_revision<newest;break;}
        if(seen) newest=Math.max(newest,seen.line_revision);
        if(Date.now()>=deadline) break;
        await sleep(Math.min(poll,Math.max(1,deadline-Date.now())));
      }
    } finally {fs.rmSync(request.file,{force:true});}
  } else loaded=await loadGate(root);
  const now=Date.now(),gate=loaded.file,decide=(code,reason)=>verdict('check',loaded.gate,step,loaded.checked,code,reason);
  // A pass given for a job the provider ended with no output is released before this check is judged.
  const released=(flags.void!==undefined||flags.ledger!==undefined)&&gate&&gate.project_id===project?await releasePass(root,step,gate,flags,retake):null;
  // The step is open as far as the gate and this folder's own state go, and only a spending cap may still stand in the way. What the session itself has to
  // do at the step (wait for a file on its way, offer the file a pass was given for) is said before the cap is, so it is never sent to the owner for it.
  const open=result=>result.ok||result.code==='over_cap';
  // What the record of passes at this step says about one more: null when a pass may be given, or the refusal.
  const used=record=>{
    const given=record&&record.project_id===gate.project_id?record.passes.filter(pass=>pass.line_revision===gate.line_revision&&!pass.voided).length:0;
    if(record===false) return 'The record of passes given at this step could not be read. Offer the file the last job made, which clears the record. With nothing to offer, stop and tell the owner: the record is passes/'+folderOf(step)+'.json in the tsdpl folder, and something other than this tool changed it.';
    // The stop names its own way out. A new revision restarts the count because the owner has acted on this commercial since; the guide says a newer revision alone is not his answer.
    if(given>=2) return 'Two passes were already given for this step at gate revision '+gate.line_revision+'. Stop paid work on it and ask the owner. The count starts again at the next gate revision, and any save of his on this commercial moves it: a note on the page that says to go on is enough. A spending cap he sets or raises has to cover the passes already given here as well as the next job, since they stay counted until a file is offered. Check again once tsdpl status shows a revision above '+gate.line_revision+'.';
    if(given===1&&retake===null) return 'A pass was already given for this step at gate revision '+gate.line_revision+', and a pass is for one job. Offer the file that job made. If it made nothing to offer, run the check again with --retake and say what happened.';
    return null;
  };
  // The whole judgement, on the gate this run loaded and on what the folder holds at the moment it is called. Under a cap the rule is given what the folder has
  // already committed; with no cap in the gate there is nothing to add up and the folder is not read for it.
  const judged=()=>{
    let result=mayProduce(loaded.raw,step,{quote,unit,send,tier,fresh,now,project_id:project,...(stills>1?{stills}:{}),committed:gate?.allocations&&gate.project_id===project?committedIn(root,gate):[]});
    if(result.code==='stale_gate'&&opensNothing(loaded.raw)) result=decide('stale_gate',opensNothingWords(loaded.raw));
    if(flags.fresh&&!fresh&&(result.ok||result.code==='needs_fresh')) result=decide('needs_fresh','No newly verified gate arrived within '+Math.round(limit/1000)+' seconds. Check that the relay window is open, then run the check again.');
    // A line's revision never goes down. A gate older than one already seen in this run was written by something that is behind.
    if(backwards) result=decide('stale_gate','The gate file went back to an older revision while this check waited. Wait for the relay to write it again.');
    const twin=open(result)?twinOf(gate,step):null;
    if(twin) result=decide('locked',twinWords(step,twin));
    if(open(result)&&onItsWay(root,step,gate)) result=decide('undecided_candidate',ON_ITS_WAY);
    // A withdrawal this folder has already asked for is said here, so the session is not told to do what it has just done.
    if(result.code==='undecided_candidate') result=decide('undecided_candidate',withdrawing(root,step,result.reason));
    const stop=open(result)?used(readPasses(root,step)):null;
    if(stop) return decide('pass_used',stop);
    // More than one still in a pass is his rule for this commercial, and the number is his: the gate carries it only after he turned it on.
    if(result.ok&&stills>1&&!gate.rules?.stills) return decide('locked','Stills offered as a set are not on for this commercial, so a pass is for one still. The owner turns "Stills at once" on under Standing rules.');
    // Where he requires the spend guard, a paid check passes only while the guard is refusing in this session and ran within the last half minute. The check
    // itself runs through the guard's hook, so a guard that is wired has always just run.
    if(result.ok&&quote>0&&gate.rules?.guard&&!guardAlive(guardState(root,project),Date.now())) {
      const state=guardState(root,project),why=!state?'this folder holds no record of one':state.mode!=='enforce'?'the one in this session only watches and refuses nothing':'it last ran '+Math.round(Math.abs(Date.now()-Date.parse(state.last_run_at))/1000)+' seconds ago';
      return decide('no_guard','The owner requires the Claude Code spend guard for paid work on this commercial, and '+why+'. Stop and tell him once: this hook supports Claude Code only and gives no protection to Codex. A Codex session must stop for an owner decision on that standing requirement. Free work is open as before.');
    }
    return result;
  };
  // A check that is refused writes nothing, the lock included. One that would pass takes the lock and is judged again behind it, on what the folder holds then:
  // a check at another step may have been given its pass in between, and under a cap over both steps only one of the two jobs may fit.
  let result=judged();
  // His lessons, where he sends them to this session. Each lesson that applies to this work is answered here (or on a card he approved before 2026-11-04, when
  // the shot card step left the line), and a lesson that cannot be followed is never paid for on a check: the session stops and tells him.
  let lessons=null,card_sha256=null;
  if(result.ok) {
    const reference=referenceAt(gate,step),approved=reference?.card?.state==='approved'?reference.card:null;card_sha256=approved?approved.sha256:null;
    if(gate.lessons) {
      lessons=answersRead(said||{followed:[],not_followed:[],na:[]},'pass');
      unansweredAt(gate,gate.steps.find(s=>s.id===step).role,[lessons,approved?cardAnswers(root,shotOf(step),approved.sha256):null],'Answer each with --lesson "L<number>=followed: <how>" or "L<number>=na".');
      if(lessons.not_followed.length) result=decide('locked','Lesson '+lessons.not_followed.map(answer=>answer.n).join(' and lesson ')+' is answered as not followed, and a job that cannot follow a lesson of his is not paid for on a check. Stop and tell the owner.');
    }
  }
  const release=result.ok?await lockPasses(root):null;
  if(result.ok&&!release) result=decide('pass_used','Another check in this folder is still running, and one check at a time reads and writes the record of passes. Run this check again.');
  if(result.ok) try {
    result=judged();
    if(result.ok) {
      const record=readPasses(root,step),capped=(gate.allocations||[]).some(cap=>cap.steps==='all'||cap.steps.includes(step));
      writePasses(root,step,{format:'tsdpl-pass.v1',project_id:gate.project_id,step,line_revision:gate.line_revision,passes:[...(record&&record.project_id===gate.project_id?record.passes:[]),{id:randomUUID(),at:new Date(now).toISOString(),quote:flags.quote,unit,tier,retake,line_revision:gate.line_revision,stills,set:stills>1?randomUUID():null,send,fresh,lessons,card_sha256,used:[]}]});
      // The ledger line names a unit that is not HF, and says when a cap was passed over because it does not measure that unit.
      const words=[result.reason,stills>1?'This pass is for '+stills+' stills offered as one set: each but the last with --alternate, then the one you put forward.':'',unit==='HF'?'':'These are '+unit+' credits.'+(capped?' The owner\'s spending cap over this step is counted in HF and was not applied to them.':''),retake===null?'':'The session says of the job before it: "'+retake+'"',released?'The pass of job '+released.job_id.slice(0,8)+' was released: the provider ended it '+released.status+' with no output.':''].filter(Boolean);
      if(words.length>1) result=decide('pass',words.join(' '));
    }
  } finally {release();}
  say(result.verdict_line);
  return result.ok?EXIT.ok:refusal(result.code);
}

// The name a session goes by when it gives none: the name of its production folder, in plain characters.
const sessionLabel=root=>path.basename(path.dirname(root)).replace(/[^A-Za-z0-9 ._-]+/g,'-').replace(/^[ .-]+|[ .-]+$/g,'').slice(0,60)||'session';

// STORED SOURCES. A guide file and a scene file, named by the session, are turned into the stored records they are by their bytes: tsdpl/sources.json,
// which only the relay writes, is read strictly and the rule of lib/production-line/sources.ts picks exactly one stored, available guide linked to
// exactly one stored scene, or refuses and says why. Nothing is guessed. The Site checks the same binding again when the offer is placed.
async function storedSources(root,project,flags) {
  const want={};
  if(flags['guide-file']) want.guide=(await hashFile(regular(flags['guide-file'],'The guide file'))).sha256;
  if(flags['scene-file']) want.scene=(await hashFile(regular(flags['scene-file'],'The scene file'))).sha256;
  if(!want.guide&&!want.scene) return null;
  if(!sourceRules) throw usage('This checkout cannot read stored sources. Run the tool from the checkout of the release that writes sources.json.');
  const file=inside(root,'sources.json');let raw;
  try {raw=readJson(file);}
  catch(error) {if(error instanceof Stop) throw error;throw new Stop(EXIT.refused,'There is no usable sources.json in this folder yet. The relay writes it beside GATE.json once the relay window runs this release: ask for the relay hub to be reloaded, then try again.');}
  const read=sourceRules.readSources(raw,project);
  if(!read) throw new Stop(EXIT.refused,'sources.json here cannot be read as the stored sources of '+project+'. Only the relay writes it; it is written again when the relay hub is reloaded.');
  const found=sourceRules.resolveGuideAndScene(read,want);
  if(found.refusals.length) throw new Stop(EXIT.refused,found.refusals.join('. ')+'.');
  return found;
}
// The inspection keeps its own guide and scene when they are the same records; one that names other records is refused, never overwritten.
function fillBindings(raw,bound) {
  if(!raw||typeof raw!=='object'||Array.isArray(raw)) return;
  for(const key of ['guide','scene']) {
    if(!bound[key]) continue;const given=raw[key];
    if(given&&typeof given==='object'&&(given.source_id!==bound[key].source_id||given.sha256!==bound[key].sha256)) throw new Stop(EXIT.refused,'The inspection names another '+key+' than --'+key+'-file. It names '+plain(String(given.source_id)).slice(0,40)+'; the file is stored as '+bound[key].source_id+'.');
    raw[key]=bound[key];
  }
}
// tsdpl review init: the inspection a reference still or a generated end card needs, written with everything the tool can know filled in and every
// finding left unverified. The bytes, the step, the session, the guide and scene from the stored sources, the file now standing at the step as the
// target, and one entry for each open note of his. Nothing in it passes until the session looks at the pixels and writes what it saw, so an
// inspection made this way and left as it is can never be offered.
async function review({flags,positionals}) {
  if(positionals[0]!=='init') throw usage('Use tsdpl review init <step> <file> --dir <folder> --project <id>.');
  const root=safeDir(flags.dir),project=projectOf(flags),step=stepOf(positionals[1]),source=regular(positionals[2],'The file to inspect');
  if(!step.endsWith(':reference')&&step!=='endcard') throw usage('review init writes the inspection for a reference still or a generated end card.');
  const loaded=await loadGate(root),gate=loaded.file&&loaded.file.project_id===project?loaded.file:null;
  if(!gate) throw new Stop(EXIT.no_gate,'No gate of '+project+' can be read in this folder. The inspection takes the standing file and his open notes from it.');
  const at=gate.steps.find(item=>item.id===step);if(!at) throw usage('This commercial has no step '+step+'.');
  if(step==='endcard'&&flags['from-clip']!==undefined&&(flags['guide-file']!==undefined||flags['scene-file']!==undefined)) throw usage('An end card made from a clip\'s frame names no guide or scene: none went into the take. Leave out --guide-file and --scene-file.');
  const output=(await hashFile(source)).sha256,bound=await storedSources(root,project,flags),current=at.current||null,replacing=!!current&&current.sha256!==output;
  const unverified=what=>({status:'unverified',finding:'Unverified: look at the pixels and write what you saw for '+what+'.'});
  // --composite: a still built by the locked method for a real person (the plate and each person image its own paid job, the figure keyed and placed
  // locally at the 3D stand-in's box with a cast shadow, nothing redrawn). The parts are hashed from their files, the placement and the pixel figures
  // read from add_shadow.py --report, and the output is hashed again here against the report. Each part's job and cost are left for the session to
  // write (a cost of 0 is refused), as are the method and every finding, so a skeleton offered as written is refused.
  const composite=!!flags.composite;
  if(composite&&!step.endsWith(':reference')) throw usage('--composite is for a reference still built by the locked method.');
  if(composite&&(!flags.plate||!flags.person)) throw usage('--composite names the plate with --plate <file> and each person image with --person <file>.');
  if(!composite&&(flags.plate||flags.person||flags.mask||flags.report||flags.script)) throw usage('--plate, --person, --mask, --report and --script go with --composite.');
  const receiptOf=async(file,what)=>{const f=regular(file,what);return {receipt:path.basename(f),sha256:(await hashFile(f)).sha256};};
  const unfilled=what=>({receipt:'unverified-'+what,sha256:'0'.repeat(64)});
  let compositeFields={};
  if(composite){
    const plate=await receiptOf(flags.plate,'The plate'),people=[];for(const file of [].concat(flags.person))people.push(await receiptOf(file,'A person image'));
    const job={provider:'higgsfield',job_id:'unverified-job-id',model:'unverified',quoted_credits:0};
    const parts=[{role:'plate',what:'Unverified: the empty location made from the 3D guide; say which shot and what light.',ref:plate,job:{...job}},...people.map(p=>({role:'person',what:'Unverified: the person made at full length on gray from the real photo at this angle, lit like the plate.',ref:p,job:{...job}}))];
    let measured=null;if(flags.report){try{measured=readJson(regular(flags.report,'The pixel report'));}catch(error){throw usage('The pixel report is not JSON that add_shadow.py --report writes: '+plain(String(error.message||error)));}}
    const box=Array.isArray(measured?.box)&&measured.box.length===4?{x0:+measured.box[0],y0:+measured.box[1],x1:+measured.box[2],y1:+measured.box[3]}:{x0:0,y0:0,x1:0,y1:0};
    const placed=measured?.placed&&['x','y','w','h'].every(k=>Number.isInteger(measured.placed[k]))?{x:measured.placed.x,y:measured.placed.y,w:measured.placed.w,h:measured.placed.h}:{x:0,y:0,w:0,h:0};
    const placement={from:measured?.box_from==='guide'?'guide':'scene',box,placed};
    const reloaded=!!measured?.sha256?.out&&measured.sha256.out===output;
    const composite_evidence={output_sha256:output,plate_sha256:plate.sha256,mask:flags.mask?await receiptOf(flags.mask,'The mask'):unfilled('mask'),pixel_report:flags.report?await receiptOf(flags.report,'The pixel report'):unfilled('report'),reproduction_script:flags.script?await receiptOf(flags.script,'The command list'):unfilled('script'),
      verification_basis:'producer_report',verified_at:new Date().toISOString(),width:Number.isInteger(measured?.width)&&measured.width>0?measured.width:1,height:Number.isInteger(measured?.height)&&measured.height>0?measured.height:1,
      changed_total_pixels:Number.isInteger(measured?.changed_total_pixels)?measured.changed_total_pixels:0,outside_mask_changed_pixels_reported:Number.isInteger(measured?.outside_mask_changed_pixels)?measured.outside_mask_changed_pixels:1,reloaded_output_verified:reloaded};
    compositeFields={new_generation_performed:false,guide_role_for_this_operation:'pose_and_placement',composite_method:'Unverified: say how the figure was keyed and placed (place_person.py, the box from the 3D scene) and shadowed (add_shadow.py --shadow-only), and that nothing on the person was redrawn.',parts,placement,composite_evidence};
  }
  // --from-clip: a still lifted unchanged from a frame of a clip he approved, for clips cut as one take, each starting on the last
  // frame of the clip before it. The clip step must stand approved in the gate. The frame and its pixel check come from the report measure.mjs frame wrote
  // (this tool starts no program): it must name these PNG bytes and the very clip he approved, say the pixels match, and have its command list beside it.
  // Both are pinned by hash. The findings stay the session's to write, as for every inspection.
  // At the end card --from-clip is a paid take that started on such a frame with no guide: the file is the .mp4, --start-frame the PNG the
  // job started on, --job that job. The findings stay the session's here too, and the job's cost goes on the offer, so the meter counts it.
  const fromClip=flags['from-clip'],card=step==='endcard';
  if(fromClip===undefined&&flags['frame-report']!==undefined) throw usage('--frame-report goes with --from-clip <shot>:clip.');
  if((fromClip===undefined||!card)&&(flags['start-frame']!==undefined||flags.job!==undefined)) throw usage('--start-frame and --job go with --from-clip <shot>:clip at the end card.');
  const out=flags.out?path.resolve(flags.out):inside(root,'inspections',step.replace(/[^A-Za-z0-9-]/g,'_')+'-'+output.slice(0,12)+'.json');
  let frameFields={},lifted=null;
  if(fromClip!==undefined){
    if(composite) throw usage('--from-clip and --composite are two operations. Give one.');
    if(card&&path.extname(source).toLowerCase()!=='.mp4') throw usage('An end card generated from a clip\'s frame is the .mp4 the take became. Name that file; the PNG the job started on goes with --start-frame.');
    if(card&&flags['start-frame']===undefined) throw usage('--from-clip at the end card takes --start-frame <the PNG the job started on>.');
    if(card&&(flags.job===undefined||!/^[A-Za-z0-9._:-]{1,160}$/.test(flags.job))) throw usage('--from-clip at the end card takes --job <the provider\'s job id>, the job that started on the frame.');
    const clipStep=stepOf(fromClip);if(!clipStep.endsWith(':clip')) throw usage('--from-clip names a clip step, for example S1-tall:clip.');
    if(shotOf(clipStep)===shotOf(step)) throw usage('A still is lifted from the clip of another shot: '+clipStep+' is made from this still.');
    const from=gate.steps.find(item=>item.id===clipStep);if(!from) throw usage('This commercial has no step '+clipStep+'.');
    if(from.state!=='approved'||!from.current||from.approved_sha256!==from.current.sha256) throw new Stop(EXIT.refused,clipStep+' does not stand approved in the gate ('+plain(String(from.state))+'). A still is lifted only from a clip he approved.');
    if(flags['frame-report']===undefined) throw usage('--from-clip takes the frame report: node <checkout>/scripts/production-line/measure.mjs frame <frame.png> --clip <the approved clip file> --out <frame-report.json>, then --frame-report <that file>.');
    const png=card?regular(flags['start-frame'],'The start frame'):source,pngSha=card?(await hashFile(png)).sha256:output;
    const format=pngFormat(png);if(!format) throw usage('A frame lifted from a clip is '+(card?'checked':'offered')+' as the PNG it was decoded to, and '+plain(path.basename(png))+' is not an RGB or grey PNG this tool can read.');
    const reportFile=regular(flags['frame-report'],'The frame report'),said=readJson(reportFile),whole=Number.isSafeInteger;
    const shaped=isObj(said)&&said.format==='tsdpl-frame-check.v1'&&isObj(said.clip)&&isObj(said.frame)&&isObj(said.png)&&isObj(said.ffmpeg)&&isObj(said.commands)&&typeof said.commands.file==='string'&&whole(said.clip.frame_count)&&said.clip.frame_count>=1&&whole(said.frame.index)&&said.frame.index>=0&&said.frame.index<said.clip.frame_count;
    if(!shaped) throw usage('The frame report is not one measure.mjs frame writes. Write it again with node <checkout>/scripts/production-line/measure.mjs frame.');
    if(said.png.sha256!==pngSha) throw new Stop(EXIT.refused,'The frame report was measured on another PNG than '+plain(path.basename(png))+'. Measure this file.');
    if(said.clip.sha256!==from.approved_sha256) throw new Stop(EXIT.refused,'The frame report was measured on another file than the version of '+clipStep+' he approved (v'+from.current.number+', '+from.approved_sha256.slice(0,12)+'). Measure that file.');
    if(said.pixels_match!==true) throw new Stop(EXIT.refused,'The frame report does not say the pixels match the clip\'s frame. Decode the frame again and measure it.');
    if(said.png.width!==format.width||said.png.height!==format.height) throw new Stop(EXIT.refused,'The frame report names a '+said.png.width+' × '+said.png.height+' PNG, and this one is '+format.width+' × '+format.height+'.');
    const listFile=path.join(path.dirname(reportFile),path.basename(said.commands.file));
    if(!fs.existsSync(listFile)||(await hashFile(listFile)).sha256!==said.commands.sha256) throw new Stop(EXIT.refused,'The command list the frame report names is not beside it with that hash. Keep '+plain(path.basename(said.commands.file))+' beside the report.');
    const index=said.frame.index,count=said.clip.frame_count,version=/^[0-9][0-9A-Za-z.+-]{0,30}$/.test(String(said.ffmpeg.version))?String(said.ffmpeg.version):'0';
    lifted={step:clipStep,number:from.current.number,index,count,version};
    frameFields={new_generation_performed:card,guide_used_as_generation_input:false,guide_role_for_this_operation:card?'none':'comparison_only',...(card?{guide_visually_compared:false,job_id:flags.job}:{}),
      source_clip:{step_id:clipStep,version_id:from.current.version_id,sha256:from.approved_sha256},
      extraction:{tool:{name:'ffmpeg',version,binary_sha256:String(said.ffmpeg.binary_sha256)},method:'ffmpeg '+version+' decoded frame '+(index+1)+' of '+count+' of the clip with exact frame selection (select eq(n,'+index+'), fps_mode passthrough) at its own '+said.clip.width+' by '+said.clip.height+' with no scaling, and the PNG, both to '+plain(String(said.raw?.pix_fmt||'its pixel format'))+'; the bytes were compared (measure.mjs frame).'},
      frame_evidence:{[card?'start_frame_sha256':'output_sha256']:pngSha,clip_sha256:from.approved_sha256,frame_index:index,frame_count:count,last_frame:index===count-1,width:format.width,height:format.height,scaling:'none',output_format:'png',
        reproduction_script:{receipt:path.basename(listFile),sha256:said.commands.sha256},frame_report:{receipt:path.basename(reportFile),sha256:(await hashFile(reportFile)).sha256},verification_basis:'producer_report',verified_at:typeof said.checked_at==='string'&&!Number.isNaN(Date.parse(said.checked_at))?said.checked_at:new Date().toISOString(),pixels_match_clip_frame:true}};
  }
  const notes=(at.notes||[]).filter(note=>!note.resolved);
  const report={format:'tsdpl-producer-review.v1',output_sha256:output,step_id:step,shot_id:at.shot_id||step.split(':')[0],produced_by:labelOf(flags,root),inspected_at:new Date().toISOString(),
    operation:composite?'composite':lifted?(card?'endcard_from_frame':'frame_from_clip'):replacing?'regeneration':'generation',change_scope:replacing?'composition_or_occlusion':'new_shot',guide:bound?.guide||null,scene:bound?.scene||null,
    guide_used_as_generation_input:true,guide_visually_compared:true,target:replacing?{version_id:current.version_id,sha256:current.sha256}:null,target_visually_compared:replacing,...compositeFields,...frameFields,
    feedback:notes.slice(0,20).map((note,i)=>({note_id:note.id,...unverified('his note '+(i+1)+' on this step')})),
    intended_changes:['Unverified: write each change this file was made to bring.'],preserved_features:['Unverified: write what had to stay as it was.'],
    checks:Object.fromEntries(PRODUCER_CHECKS.map(key=>[key,unverified(key.replaceAll('_',' '))]))};
  fs.mkdirSync(path.dirname(out),{recursive:true});
  try {fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});} catch(error) {if(error.code==='EEXIST') throw usage('An inspection is already at '+plain(out)+'. Edit that one, or name another with --out.');throw error;}
  const earlier=notes.filter(note=>Number.isSafeInteger(note.version)).length;
  say('review init · '+step+' · wrote '+out+' · guide '+(report.guide?report.guide.source_id:'not named')+' · scene '+(report.scene?report.scene.source_id:'not named')+' · target '+(report.target?report.target.version_id:'none')+' · '+notes.length+' open '+(notes.length===1?'note':'notes')+(earlier?' ('+earlier+' left on earlier versions)':'')+(notes.length>20?', the first 20 filled in: the inspection answers at most 20, so resolve or answer the rest on the page first':'')+(composite?' · composite of '+(1+[].concat(flags.person).length)+' parts'+(flags.report?', placement and pixel figures read from the report':', no --report: fill in the placement and the pixel figures')+'; write each part\'s job id and cost, the method and every finding, then offer it with no --job':'')+(lifted?' · '+(lifted.index===lifted.count-1?'last frame':'frame '+(lifted.index+1)+' of '+lifted.count)+' of '+lifted.step+' v'+lifted.number+' · the frame report says the PNG\'s pixels are that frame exactly (ffmpeg '+lifted.version+'); '+(card?'offer the .mp4 with the job flags of job '+flags.job:'offer the PNG with no --job'):'')+'. Write every finding and status, then offer with --producer-review '+out+'.');
  return EXIT.ok;
}
// tsdpl assembly --from-edl: the full cut's edit list, read off the EDL the cut was rendered from and the export's own header. It writes one JSON file and
// nothing in the tsdpl folder, and the offer that carries it is checked against the gate again, as every edit list is.
const EDL_MOST=2*1024*1024,EDIT_LIST_MARK='Built by tsdpl assembly from ';
async function assembly({flags}) {
  if(!edlRules) throw usage('This checkout cannot read an EDL. Run the tool from the checkout of the release that carries tsdpl assembly.');
  const root=safeDir(flags.dir),project=projectOf(flags);
  if(flags['from-edl']===undefined||flags.export===undefined) throw usage('assembly takes --from-edl <the EDL the cut was rendered from> and --export <the cut>.');
  const level=(value,flag,lo,hi)=>{if(value===undefined||!/^-?\d{1,3}(?:\.\d{1,3})?$/.test(value)||Number(value)<lo||Number(value)>hi) throw usage('--'+flag+' is what media_check.py measured, a number from '+lo+' to '+hi+', for example '+(flag==='loudness'?'-14.0':'-1.8')+'.');return Math.round(Number(value)*1000);};
  const loudness=level(flags.loudness,'loudness',-70,0),peak=level(flags.peak,'peak',-70,0),label=flags.label===undefined?'':flags.label.trim();
  if(!clean(label,120)) throw usage('--label names the export in 1 to 120 plain characters, for example "Morning Pour final, 9:16 captioned".');
  const edlFile=regular(flags['from-edl'],'The EDL');if(fs.statSync(edlFile).size>EDL_MOST) throw usage('The EDL is larger than an EDL can be.');
  let edl;try {edl=readJson(edlFile);} catch {throw usage('The EDL is not JSON.');}
  const files=edlRules.edlFiles(edl);if(!files) throw usage('The EDL is not one the commercial skill\'s assemble.py reads: shots with src, in and dur; overlays with png, start and dur; audio with src, in, out and at.');
  const map=new Map();
  for(const value of flags.map||[]) {const at=value.lastIndexOf('=');if(at<1) throw usage('--map takes <file>=<step>.');const file=value.slice(0,at),step=stepOf(value.slice(at+1)),full=files.find(f=>f===file||path.resolve(f)===path.resolve(file));if(!full) throw usage('--map names '+plain(file)+', which the EDL does not use.');map.set(full,step);}
  const exportFile=regular(flags.export,'The export');
  if(path.extname(exportFile).toLowerCase()!=='.mp4') throw usage('The export is the .mp4 the EDL rendered.');
  const seen=usable(await loadGate(root),project);
  if(seen.problem) {say(seen.problem);return seen.code;}
  const hashes=new Map();
  for(const file of files) {try {hashes.set(file,(await hashFile(file)).sha256);} catch {if(!map.has(file)) hashes.set(file,'');}}
  const fd=fs.openSync(exportFile,'r'),size=fs.fstatSync(fd).size,read=(offset,length)=>{const b=Buffer.alloc(Math.max(0,Math.min(length,size-offset)));fs.readSync(fd,b,0,b.length,offset);return new Uint8Array(b.buffer,b.byteOffset,b.length);};
  let spec,duration;
  try {spec=edlRules.readExportSpec(read,size);duration=await movieLength({size,read:(start,end)=>read(start,end-start)});} finally {fs.closeSync(fd);}
  if('problem' in spec) {say('not written · '+spec.problem+'.');return EXIT.refused;}
  if(!duration) {say('not written · the export\'s length cannot be read from its header. Write it with +faststart, as the media check asks.');return EXIT.refused;}
  const edlSha=(await hashFile(edlFile)).sha256,made=edlRules.assemblyFromEdl(edl,hashes,seen.file.steps,map,spec.spec,duration,{label,loudness_milli_lufs:loudness,peak_milli_dbfs:peak,edl_name:path.basename(edlFile),edl_sha256:edlSha});
  if('problems' in made) {for(const line of made.problems) say('not written · '+plain(line));return EXIT.refused;}
  const out=path.resolve(flags.out||exportFile.replace(/\.mp4$/i,'.assembly.json'));
  if(fs.existsSync(out)) {let mine=false;try {mine=String(readJson(out).provenance||'').startsWith(EDIT_LIST_MARK);} catch {/* Not an edit list of this tool's. */}if(!mine) throw usage('A file that is not an edit list this tool wrote is at '+plain(out)+'. Name another with --out.');}
  fs.writeFileSync(out,JSON.stringify(made.list,null,1)+'\n');
  const named=made.list.items.map(item=>item.step);
  say('assembly · wrote '+out+' · '+made.list.spec.width+'x'+made.list.spec.height+' '+made.list.spec.fps+' fps · '+made.list.spec.duration_ms+' ms · '+named.join(', ')+' · offer it with tsdpl offer final '+path.basename(exportFile)+' --assembly '+out);
  return EXIT.ok;
}
// A whole-frame adjustment names the size, bit depth and channels of its output. The offered PNG's own header says them too: the first 33 bytes are read
// and nothing else of the picture is decoded. A tool that quietly added an alpha channel or dropped to 8 bits is caught here, before anything is written.
const PNG_SIGNATURE=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),PNG_CHANNELS={0:'gray',2:'rgb',4:'gray_alpha',6:'rgba'};
export function pngFormat(file) {
  const fd=fs.openSync(file,'r');
  try {
    const head=Buffer.alloc(33);if(fs.readSync(fd,head,0,33,0)<33||!head.subarray(0,8).equals(PNG_SIGNATURE)||head.toString('latin1',12,16)!=='IHDR') return null;
    const channels=PNG_CHANNELS[head[25]];return channels?{width:head.readUInt32BE(16),height:head.readUInt32BE(20),bit_depth:head[24],channels}:null;
  } finally {fs.closeSync(fd);}
}
function formatRefusals(file,said) {
  const found=pngFormat(file);
  if(!found) return ['The offered file is not a PNG this tool can read the header of (an indexed-colour PNG is not one). Offer the adjustment as an RGB or grey PNG'];
  const words=f=>f.width+' × '+f.height+', '+f.bit_depth+'-bit '+f.channels;
  return found.width===said.width&&found.height===said.height&&found.bit_depth===said.bit_depth&&found.channels===said.channels?[]:['The offered PNG is '+words(found)+', and its colour-map proof names '+words(said)+'. Check the output again before offering'];
}
async function offer({flags,positionals}) {
  const root=safeDir(flags.dir),project=projectOf(flags),step=stepOf(positionals[0]),source=regular(positionals[1],'The file to offer'),tier=clipTier(step,tierOf(flags.tier));
  {const stop=diskStop(root,'offer '+step);if(stop) {say(stop);return EXIT.refused;}}
  const batch=flags['voice-batch']?{batch_id:flags['voice-batch'],plan_sha256:flags['voice-plan']}:null;
  if((flags['voice-plan']&&!batch)||(batch&&(step!=='voice'||!batch.plan_sha256)))throw usage('A Voice batch offer needs --voice-batch <id> and --voice-plan <sha256> at Voice');
  const name=path.basename(source),extension=path.extname(name).toLowerCase(),mime=sourceMime(name);
  if(!/^\.[a-z0-9]{1,5}$/.test(extension)||!mime) throw usage('Offer a file with the extension of an accepted type, such as .png, .jpg, .mp4, .wav, .mp3, '+(accepts('script','text/markdown')?'.txt, .md':'.txt')+' or .pdf.');
  if(name.length>240||plain(name)!==name||unsafeText(name,240)||marked(name)) throw usage('Rename the file: at most 240 characters, no control characters, no markup, and nothing shaped like a web address, a path or a credential.');
  const jobFlags=['job','provider','account','model','cost','submitted-at'],given=jobFlags.filter(flag=>flags[flag]!==undefined);
  if(given.length&&given.length!==jobFlags.length) throw usage('A paid job needs all of '+jobFlags.map(flag=>'--'+flag).join(', ')+'. Leave all of them out for work that used no provider job.');
  if(batch&&given.length)throw usage('Do not invent a combined provider job. The batch ledger retains each individual receipt.');
  if(flags.historic&&!given.length) throw usage('--historic describes a provider job, so it needs the job flags.');
  // A clip made before the loop is a 1080p final too (2026-10-27): clipTier says final for it when --tier is left out, so this tool never writes a clip with no tier.
  const unit=flags.unit||(flags.provider===undefined||flags.provider==='higgsfield'?'HF':null);
  if((given.length||flags.unlocks)&&!unit) throw usage('Name the credit unit with --unit, for example --unit ELEVENLABS. Credits of different providers are never added together.');
  const inputs=(await hashed(flags.input,'input')).map(input=>({node_id:input.step,sha256:input.sha256}));
  const unlocks=(flags.unlocks||[]).map(value=>{const at=value.lastIndexOf('=');if(at<1) throw usage('--unlocks takes "<label>=<credits>".');return {label:value.slice(0,at).trim(),quote:amount(value.slice(at+1).trim(),unit,'unlocks')};});
  // Each check line is read with its line breaks and runs of spaces made single spaces, and "could perceive:" with a colon is taken as the guide writes it.
  // A line that cannot be read is refused by its number and with what it is missing, and so is one the candidate rules refuse below.
  const checkText=(flags.check||[]).map(value=>String(value).replace(/\s+/g,' ').trim()),quoted=i=>'"'+(checkText[i].length>48?checkText[i].slice(0,45)+'...':checkText[i])+'"';
  const checks=checkText.map((value,i)=>{
    const match=/^([^:]+):\s*(.+?);\s*could perceive:?\s+(.+?);\s*could not perceive:?\s+(.+)$/i.exec(value);
    if(!match) throw usage('--check '+(i+1)+' ('+quoted(i)+') '+(!/:/.test(value)?'needs its name first, then a colon':!/could perceive/i.test(value)?'has no "could perceive" part':!/could not perceive/i.test(value)?'has no "could not perceive" part':'puts its parts out of order')+'. Each --check takes "<name>: <result>; could perceive <x>; could not perceive <y>", the result at most 200 characters.');
    return {name:match[1].trim(),result:match[2].trim(),could_perceive:match[3].trim(),could_not_perceive:match[4].trim(),advisory:true};
  });
  // The panel's three scores for each real person in frame, in whole hundredths, or the session's word that nobody real is in it.
  const role=step.includes(':')?step.slice(step.indexOf(':')+1):step,faced=role==='reference'||role==='clip',said=lessonFlags(flags.lesson);
  if(flags.alternate&&role!=='reference') throw usage('--alternate offers one still of a set, so it is given at a reference step only.');
  if((flags.likeness||flags['no-real-person']!==undefined)&&!faced) throw usage('--likeness and --no-real-person are given at a reference or a clip.');
  if(flags.likeness&&flags['no-real-person']!==undefined) throw usage('Give --likeness for each real person in frame, or --no-real-person. Never both.');
  const nobody=flags['no-real-person']===undefined?null:flags['no-real-person'].trim();
  if(nobody!==null&&!clean(nobody,160)) throw usage('--no-real-person says why in 1 to 160 plain characters, with no markup, web address, path or credential.');
  const people=(flags.likeness||[]).map(value=>{
    const at=value.lastIndexOf('='),name=at<1?'':value.slice(0,at).trim(),scores=at<1?[]:value.slice(at+1).split(',').map(score=>score.trim());
    if(!clean(name,60)||scores.length!==3||scores.some(score=>!/^(?:10(?:\.0{1,2})?|\d(?:\.\d{1,2})?)$/.test(score))) throw usage('--likeness takes "<name>=<score>,<score>,<score>": the three panel scores for one real person, each from 0 to 10 with at most two decimals.');
    return {name,scores:scores.map(score=>{const [whole,part='']=score.split('.');return Number(whole)*100+Number(part.padEnd(2,'0'));})};
  });
  if(people.length>4||new Set(people.map(person=>person.name.toLowerCase())).size!==people.length) throw usage('--likeness names at most four people, each once.');
  const loaded=await loadGate(root),session=labelOf(flags,root);
  const job=given.length?{provider:flags.provider,account_ref:flags.account.trim(),job_id:flags.job,model:flags.model.trim(),submitted_at:submitted(flags['submitted-at']),charge:amount(flags.cost,unit,'cost'),historic:flags.historic===true}:null;
  // What the session claims about the file beyond its description, and the set a still belongs to. Each is written only when the gate just read carries the
  // rule it belongs to, so with no rule on for this commercial the packet is the one this tool always wrote.
  const wave=loaded.file&&loaded.file.project_id===project?loaded.file:null,on=wave?.rules||null,reference=wave?referenceAt(wave,step):null,found=readPasses(root,step),pass=found&&found.project_id===project?found.passes.filter(one=>!one.voided&&!one.superseded).at(-1)??null:null,claims={};
  // A pass released for a job the provider ended with no output is said on the offer that follows, in one check line.
  const released=found&&found.project_id===project?found.passes.filter(one=>one.voided):[];
  if(released.length) checks.push({name:'released pass',result:(released.length===1?'job ':'jobs ')+released.map(one=>one.voided.job_id.slice(0,8)).join(' and ')+' ended with no output ('+released.map(one=>one.voided.status).join(', ')+') and '+(released.length===1?'its pass was':'their passes were')+' released',could_perceive:'the paid ledger rows that accepted and ended each job, and the words the session gave',could_not_perceive:'the provider\'s own record of the refund',advisory:true});
  if(on?.cards&&role==='reference'&&reference) {const sha256=typeof pass?.card_sha256==='string'?pass.card_sha256:reference.card?.state==='approved'?reference.card.sha256:null;if(sha256) claims.card={sha256};}
  if(on?.likeness&&faced) {
    if(!people.length&&nobody===null&&!flags.historic) throw usage('The owner\'s likeness gate is on for this commercial. Give --likeness "<name>=<score>,<score>,<score>" for each real person in frame, from an existing owner-authorized record; never start reviewer agents or invent scores, or --no-real-person "<why>" when nobody real is in it.');
    if(people.length||nobody!==null) claims.likeness=people.length?{people}:{none:nobody};
  }
  if(wave?.lessons) {
    const own=said||{followed:[],not_followed:[],na:[]},named=new Set([...own.followed,...own.not_followed].map(answer=>answer.n).concat(own.na)),kept=isObj(pass?.lessons)?pass.lessons:null,carried=kept?{followed:(kept.followed||[]).filter(answer=>!named.has(answer.n)),na:(kept.na||[]).filter(n=>!named.has(n))}:{followed:[],na:[]};
    for(const answer of carried.followed) named.add(answer.n);for(const n of carried.na) named.add(n);
    // The lessons the shot's card already answers are named by number, so the page reads the answers off the card itself.
    const fromCard=reference?cardAnswers(root,shotOf(step),claims.card?.sha256||(reference.card?.state==='approved'?reference.card.sha256:null)):null,card=fromCard?[...(fromCard.followed||[]),...(fromCard.not_followed||[])].map(answer=>answer.n).concat(fromCard.na||[]).filter(n=>Number.isInteger(n)&&!named.has(n)&&wave.lessons.some(lesson=>lesson.n===n)):[];
    claims.lessons=answersRead({followed:[...own.followed,...carried.followed],not_followed:own.not_followed,na:[...own.na,...carried.na],card:[...new Set(card)]},'candidate');
    unansweredAt(wave,wave.steps.find(s=>s.id===step)?.role||role,[claims.lessons],'Answer each with --lesson "L<number>=followed: <how>", "L<number>=na" or "L<number>=not_followed: <why>".');
  }
  // What the spend guard recorded for the call that made this file, when it stamped the pass.
  if(on&&pass?.used.length) {const stamp=pass.used.at(-1),matched=pass.used.map(use=>use.prompt_matched);claims.guard={pass_at:pass.at,used_at:stamp.at,quote:amount(pass.quote,pass.unit,'quote'),prompt_matched:matched.includes(false)?false:matched.every(value=>value===true)?true:null};}
  // A still of a set. The alternates go first and stand beside the step; the lead goes last and is the one that waits on him. The set is the one the pass was
  // given for, or the one an alternate of this folder is already on its way in.
  const sibling=on?.stills&&role==='reference'?packetsFor(root,step).filter(item=>optionOf(item.packet)&&!optionOf(item.packet).lead&&unseen(root,step,item,wave)).at(-1):null;
  const set=on?.stills&&role==='reference'?(typeof pass?.set==='string'?pass.set:sibling?optionOf(sibling.packet).set:flags.alternate?randomUUID():null):null,option=set?{set,lead:!flags.alternate}:null;
  const bound=await storedSources(root,project,flags);
  if(bound&&!flags['producer-review'])throw usage('--guide-file and --scene-file fill in the inspection given with --producer-review. Give that too, or write one with tsdpl review init.');
  let producer_review;
  if(flags['producer-review']){const file=regular(flags['producer-review'],'Producer visual inspection');if(fs.statSync(file).size>16000)throw usage('Keep the producer inspection under 16000 bytes');const raw=readJson(file);if(bound)fillBindings(raw,bound);const parsed=readProducerReview(raw);if(!parsed.review)throw usage(parsed.errors.join('; '));producer_review=parsed.review;}
  // A note is named by its full id, or by the start of it when that start is one note's at this step in the gate just read.
  const notesHere=wave?(wave.steps.find(s=>s.id===step)?.notes||[]):[],FULL_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const addresses=(flags.addresses||[]).map(value=>{
    const given=String(value).trim();if(FULL_ID.test(given)||!/^[0-9a-f][0-9a-f-]{3,34}$/i.test(given)) return given;
    const hits=notesHere.filter(note=>typeof note.id==='string'&&note.id.toLowerCase().startsWith(given.toLowerCase()));
    if(hits.length===1) return hits[0].id;
    throw usage(hits.length?'--addresses '+given+' is the start of '+hits.length+' notes at '+step+': '+hits.map(note=>note.id.slice(0,13)).join(', ')+'. Give more of the id.':'--addresses '+given+' is the start of no note at '+step+' in the gate file. tsdpl notes '+step+' lists them with their full ids.');
  });
  // UPSCALED FINALS AND NARRATION-ONLY END CARDS. Each claim is the file scripts/production-line/measure.mjs wrote for this exact file. An
  // upscaled final goes only where his waiver covers the shot, and always with its claim; a narration-only end card names the end card on the page now.
  const upscaled=step.endsWith(':clip')&&tier==='final'&&!!job&&UPSCALE_MODEL.test(job.model);
  if(flags.upscale!==undefined||upscaled){
    if(!upscaled) throw usage('--upscale goes with a clip\'s 1080p final (--tier final) made by an upscale job (--model naming the upscaler).');
    const rule=on?.upscale_finals,shot=shotOf(step);
    if(!rule||!rule.shots.includes(shot)) throw new Stop(EXIT.refused,'This final was made by an upscale job, and the owner has not waived the native 1080p take for '+plain(shot)+'. Make a native take, or ask him to turn on Upscaled finals for this shot.');
    if(flags.upscale===undefined) throw usage('An upscaled final carries its upscale claim. Measure it with node <checkout>/scripts/production-line/measure.mjs upscale and give the claim with --upscale.');
    claims.upscale=readJson(regular(flags.upscale,'The upscale claim'));
  }
  if(flags['picture-of']!==undefined){
    if(step!=='endcard') throw usage('--picture-of goes with an end card whose only change is the narration.');
    claims.audio_only=readJson(regular(flags['picture-of'],'The narration-only claim'));
  }
  // ONE-TAP ASSEMBLY. At the full cut, --assembly names the session's edit list: the export's delivery settings, and each clip, music
  // and end card by step with its place on the timeline. Each step's exact version is read from the gate just read, and only an approved one is taken, never
  // a 480p draft. It goes with the file as a proposal; his one Confirm on the page records and binds it, and every rule is checked again there.
  let assembly;
  if(flags.assembly!==undefined) {
    if(step!=='final') throw usage('--assembly is the edit list of the full cut, so it is given at final only.');
    if(!wave) throw new Stop(EXIT.no_gate,'The assembly is read against the gate file, and none could be read. Open the relay window for this commercial.');
    const file=regular(flags.assembly,'The edit list');if(fs.statSync(file).size>64000) throw usage('Keep the edit list under 64000 bytes.');
    const list=readJson(file);
    if(!isObj(list)||!isObj(list.spec)||!Array.isArray(list.items)||typeof list.provenance!=='string') throw usage('The edit list is {"spec": {delivery settings}, "items": [{"step", "start_ms", "duration_ms", "trim_in_ms", "transition_ms", "gain_milli_db"}], "provenance": "<how it was cut>"}.');
    const items=list.items.map((item,i)=>{
      const at=isObj(item)&&typeof item.step==='string'?wave.steps.find(s=>s.id===item.step):null,which='Item '+(i+1)+' of the edit list';
      if(!at) throw new Stop(EXIT.refused,which+' names a step the gate does not have'+(isObj(item)&&typeof item.step==='string'?': '+plain(item.step):'')+'.');
      if(!['clip','music','endcard'].includes(at.role)) throw new Stop(EXIT.refused,which+' is '+plain(at.id)+', and an assembly takes clips, music and the end card only.');
      if(at.state!=='approved'||!at.current) throw new Stop(EXIT.refused,which+', '+plain(at.id)+', is not approved. An assembly is made of approved versions only.');
      if(at.role==='clip'&&at.tier==='draft') throw new Stop(EXIT.refused,which+', '+plain(at.id)+', stands approved as a 480p draft. Only its 1080p final goes into a cut.');
      return {node_id:at.id,version_id:at.current.version_id,start_ms:item.start_ms,trim_in_ms:item.trim_in_ms??0,duration_ms:item.duration_ms,transition_ms:item.transition_ms??0,gain_milli_db:item.gain_milli_db??0};
    });
    if(list.spec.container!==undefined&&list.spec.container!==mime) throw new Stop(EXIT.refused,'The edit list says the export is '+plain(String(list.spec.container))+', and the file offered is '+mime+'.');
    assembly={spec:list.spec,items,provenance:list.provenance.trim()};
  }
  const checked=validateCandidate({via:'relay',produced_by:session,tier,inputs,job,unlocks,checks,addresses_note_ids:addresses,open_questions:(flags.question||[]).map(q=>q.trim()),gate_seen:loaded.file?{line_revision:loaded.file.line_revision,plan_version:loaded.file.plan_version,checked_at:loaded.file.checked_at}:null,...(Object.keys(claims).length?{claims}:{}),...(option?{option}:{}),...(batch?{voice_batch:batch}:{}),...(producer_review?{producer_review}:{}),...(assembly?{assembly}:{})});
  if(!checked.candidate) throw usage('This candidate cannot be written. '+checked.errors.map(error=>error.replace(/^checks\.(\d+)\.([a-z_]+)/,(_,i,field)=>'--check '+(Number(i)+1)+(checkText[Number(i)]!==undefined?' ('+quoted(Number(i))+')':'')+' '+field).replace(/^addresses_note_ids\.(\d+)/,(_,i)=>'--addresses '+(addresses[Number(i)]??'')).replace(/^assembly\.items\.(\d+)/,(_,i)=>'edit list item '+(Number(i)+1))).join('; ')+'.');
  const before=fs.statSync(source);
  if(!before.size||before.size>LIMIT) throw new Stop(EXIT.refused,'Offer a file that is not empty and is at most 100 MB.');
  const original=await hashFile(source);
  if(claims.upscale&&claims.upscale.final_sha256!==original.sha256) throw new Stop(EXIT.refused,'The upscale claim was measured on another file than the one offered. Measure this file again.');
  if(claims.upscale&&inputs.find(input=>input.node_id===step)?.sha256!==claims.upscale.from_draft_sha256) throw new Stop(EXIT.refused,'The upscale claim names another draft than the one given with --input '+step+'=<file>.');
  if(claims.audio_only){const at=loaded.file?.steps.find(s=>s.id==='endcard');
    if(claims.audio_only.now_sha256!==original.sha256) throw new Stop(EXIT.refused,'The narration-only claim was measured on another file than the one offered. Measure this file again.');
    if(!at?.current||at.current.version_id!==claims.audio_only.target.version_id||at.current.sha256!==claims.audio_only.target.sha256) throw new Stop(EXIT.refused,'The narration-only claim names another end card than the one on the page now. Measure against its current version.');}
  // Preserve each valid inspection, including failures, outside the relay outbox. No failed check consumes a pass or queues bytes.
  if(producer_review){const body=JSON.stringify({project_id:project,step,actual_output_sha256:original.sha256,inspection:producer_review},null,2)+'\n',digest=createHash('sha256').update(body).digest('hex'),dir=inside(root,'producer-review',original.sha256);fs.mkdirSync(dir,{recursive:true});const file=inside(root,'producer-review',original.sha256,digest+'.json');if(!fs.existsSync(file))fs.writeFileSync(file,body,{flag:'wx'});}
  if(step.endsWith(':reference')||(step==='endcard'&&job&&!claims.audio_only)||producer_review){const refusals=producerReviewRefusals(producer_review,{sha256:original.sha256,step,producer:session,submitted_at:job?.submitted_at,has_provider_job:!!job,job_id:job?.job_id,mime});if(producer_review?.operation==='deterministic_adjustment')refusals.push(...formatRefusals(source,producer_review.colour_map_evidence.output_format));if(producer_review){const target=loaded.file?.steps.find(s=>s.id===step);if(target?.current&&(producer_review.operation==='generation'||((producer_review.operation==='composite'||producer_review.operation==='frame_from_clip'||producer_review.operation==='endcard_from_frame')&&!producer_review.target)))refusals.push('A replacement must preserve its original target');if(target?.notes.some(n=>!n.resolved&&!producer_review.feedback.some(f=>f.note_id===n.id&&f.status==='pass')))refusals.push('Inspect every unresolved owner note for this shot and record its concrete finding');}if(refusals.length)throw new Stop(EXIT.refused,refusals.join('. '));}
  // Offer only when the gate shows the step open for this exact candidate and this exact file. A stale or missing gate is a refusal.
  const result=(batch?((raw,_step,ask)=>mayOfferVoiceBatch(raw,ask)):mayOffer)(loaded.raw,step,{tier,send:inputs.map(input=>({step:input.node_id,sha256:input.sha256})),sha256:original.sha256,historic:job?.historic===true,submitted_at:job?job.submitted_at:null,now:Date.now(),project_id:project});
  if(!result.ok) {
    const reason=result.code==='stale_gate'&&opensNothing(loaded.raw)?opensNothingWords(loaded.raw):result.code==='undecided_candidate'?withdrawing(root,step,result.reason):result.reason;
    say(reason===result.reason?result.verdict_line:verdict('offer',loaded.gate,step,loaded.checked,result.code,reason).verdict_line);return refusal(result.code);
  }
  const gate=loaded.file,target=gate?.steps.find(s=>s.id===step);
  if(!gate||!target) throw new Stop(EXIT.no_gate,'The gate file could not be read. Wait for the relay to write it again.');
  const twin=twinOf(gate,step);
  if(twin) {say(verdict('offer',gate,step,loaded.checked,'locked',twinWords(step,twin)).verdict_line);return EXIT.refused;}
  if(flags.alternate&&!option) {say(verdict('offer',gate,step,loaded.checked,'locked','Stills offered as a set are not on for this commercial, so no still is offered as an alternate. Offer the one still without --alternate.').verdict_line);return EXIT.refused;}
  // A pass for a set of stills takes that many files: the lead and one alternate fewer.
  const others=option?packetsFor(root,step).filter(item=>optionOf(item.packet)?.set===option.set&&!optionOf(item.packet).lead&&!reply(root,step,item,...REFUSAL)).length:0;
  if(flags.alternate&&pass&&pass.set===option.set&&others>=pass.stills-1) {say(verdict('offer',gate,step,loaded.checked,'locked','The pass at this step was for '+stillWords(pass.stills)+', and '+others+(others===1?' alternate is':' alternates are')+' already offered. Offer the one you put forward without --alternate.').verdict_line);return EXIT.refused;}
  if(!accepts(target.role,mime)) throw new Stop(EXIT.refused,step+' takes '+takes(target.role)+'. '+name+' is not one.');
  {const fd=fs.openSync(source,'r');try {const problem=playableProblem((offset,length)=>{const buffer=Buffer.alloc(Math.max(0,Math.min(length,before.size-offset)));fs.readSync(fd,buffer,0,buffer.length,offset);return new Uint8Array(buffer.buffer,buffer.byteOffset,buffer.length);},before.size,mime);if(problem) throw new Stop(EXIT.refused,step+' · '+name+' · '+problem);} finally {fs.closeSync(fd);}}
  if(target.current?.sha256===original.sha256&&sentBack(target)) throw new Stop(EXIT.refused,'The owner already sent this exact file back. Offer the corrected file.');
  const short=original.sha256.slice(0,12),folder=folderOf(step),destination=inside(root,'outbox',folder,short),packet_id=randomUUID(),temporary=inside(root,'tmp',packet_id);
  // The same bytes were offered at this step before. A packet the relay has not answered stays; an answered one is set aside below.
  let earlier=null;
  if(fs.existsSync(destination)) {
    try {earlier=readJson(inside(root,'outbox',folder,short,'CANDIDATE.json'));} catch(error) {if(error instanceof Stop) throw error;}
    const answered=['RECEIPT.json','REFUSAL.json'].some(file=>fs.existsSync(inside(root,'outbox',folder,short,file)));
    if(!isObj(earlier)||earlier.file?.sha256!==original.sha256) throw new Stop(EXIT.refused,'Another packet already uses this folder name. Nothing was written.');
    if(!answered) throw new Stop(EXIT.refused,'This exact file is already offered at this step and is waiting for the relay.');
  }
  // One file at a time: while an earlier offer from this folder is on its way to the owner, another is not written. The stills of one set are the exception:
  // its alternates may be on their way while the next alternate, and then the lead, is written.
  const ahead=packetsFor(root,step).filter(item=>unseen(root,step,item,gate));
  if(ahead.some(item=>!(option&&optionOf(item.packet)?.set===option.set&&!optionOf(item.packet).lead))) {say(verdict('offer',gate,step,loaded.checked,'undecided_candidate',withdrawing(root,step,ON_ITS_WAY)).verdict_line);return EXIT.refused;}
  // A file that is still being written is not offered: it has to have been still for two seconds, and must not move while it is copied.
  const age=Date.now()-before.mtimeMs;if(age>=0&&age<QUIET_MS) await sleep(QUIET_MS-age+20);
  if(earlier) {
    fs.mkdirSync(inside(root,'archive',folder),{recursive:true});
    renameOver(destination,inside(root,'archive',folder,short+'-'+(/^[A-Za-z0-9-]{1,64}$/.test(String(earlier.packet_id))?earlier.packet_id:Date.now())));
  }
  // The packet is built in a temporary folder and renamed into place last, so the relay never sees half of one.
  fs.mkdirSync(temporary,{recursive:true});
  try {
    const stored=original.sha256+extension,copy=inside(root,'tmp',packet_id,stored);
    fs.copyFileSync(source,copy,fs.constants.COPYFILE_EXCL|fs.constants.COPYFILE_FICLONE);
    const copied=await hashFile(copy),after=fs.statSync(source),still=Date.now()-after.mtimeMs;
    if(copied.sha256!==original.sha256||copied.size!==original.size||after.size!==before.size||after.mtimeMs!==before.mtimeMs||(still>=0&&still<QUIET_MS)) throw new Stop(EXIT.refused,'The file changed while it was being read, or was written less than two seconds ago. Offer it again when it is finished.');
    const packet={format:'tsdpl-candidate.v1',packet_id,project_id:gate.project_id,step,created_at:new Date().toISOString(),file:{name,stored_as:stored,sha256:original.sha256,size_bytes:original.size,mime},candidate:checked.candidate};
    fs.writeFileSync(inside(root,'tmp',packet_id,'CANDIDATE.json'),JSON.stringify(packet,null,2)+'\n',{flag:'wx'});
    fs.mkdirSync(inside(root,'outbox',folder),{recursive:true});
    renameOver(temporary,destination);
  } finally {fs.rmSync(temporary,{recursive:true,force:true});}
  // The job this step's pass was given for now has its file on the way, so the record of that pass is cleared. The packet is in place first: a check at another
  // step under the same spending cap counts this job as a pass before, as a file on its way after, and at no moment as neither.
  // An alternate leaves the record where it is: the pass was for the whole set, and the lead clears it.
  if(!flags.alternate) fs.rmSync(passFile(root,step),{force:true});
  // The tool works out what the owner's likeness gate will make of the scores, by the application's own rule, so the session is told at once that a take under
  // his figure is kept as evidence and will not wait on him.
  const judged=checked.candidate.claims?.likeness&&on?.likeness&&typeof likenessVerdict==='function'?likenessVerdict(checked.candidate.claims.likeness,on.likeness.min_hundredths):null,tenths=hundredths=>(Math.floor(hundredths/10)/10).toFixed(1);
  const under=judged&&!judged.ok?(judged.worst?'the likeness panel gives '+plain(judged.worst.name)+' '+tenths(judged.worst.mean_hundredths)+' and his gate is '+tenths(on.likeness.min_hundredths):'the likeness scores do not pass his gate of '+tenths(on.likeness.min_hundredths)):null;
  say([under?'offered as evidence · '+step:'offered '+step,'packet '+packet_id,'sha256 '+original.sha256,original.size+' bytes','gate revision '+gate.line_revision,under?under+' · it will not wait on him: it is kept beside the step as a take held back, and its cost is counted':flags.alternate?'an alternate of set '+option.set.slice(0,8)+' · it will stand beside the step. Offer the one you put forward last, without --alternate':'waiting for the relay to place it'+(option?' · the lead of set '+option.set.slice(0,8):'')].join(' · '));
  return EXIT.ok;
}

// wait --card: what became of the shot card this folder sent. A card is judged like a file: through its receipt, on a gate read after the relay carried it,
// and only while it is the shot's current card. His approval of a card approves no step, and the still it opens still needs its own check.
async function waitCard(root,project,step,limit,poll) {
  const shot=shotOf(step),deadline=Date.now()+limit,aside=line=>process.stderr.write(line+'\n');let told='',linked=false;
  for(;;) {
    const item=cardPacketsFor(root,shot).at(-1),refused=item?reply(root,step,item,...REFUSAL):null,receipt=item?reply(root,step,item,...CARD_RECEIPT):null;
    if(refused) {
      say((refused.by==='app'?'card refused by the app':refused.by==='relay'?'card refused by the relay':'card refused')+' · '+shot+' · card sha256 '+plain(item.sha256));
      for(const reason of Array.isArray(refused.reasons)?refused.reasons.slice(0,20):[]) say('reason · '+plain(reason));
      return EXIT.refused_by_app;
    }
    const placed=receipt&&Number.isFinite(Date.parse(String(receipt.placed_at)))?receipt:null,seen=usable(await loadGate(root),project);let last,phase;
    if(seen.problem&&seen.code===EXIT.refused) {say(seen.problem);return EXIT.refused;}
    if(seen.problem) {last=seen.problem;phase='gate '+seen.kind;}
    else {
      const gate=seen.file,target=gate.steps.find(s=>s.id===step);
      if(!target) {say('This commercial has no step '+step+'.');return EXIT.refused;}
      const card=target.card||null,known=!!placed&&Date.parse(gate.read_at)>=Date.parse(placed.placed_at);
      if(!item||known) {
        if(!card) {say('no card · '+shot+' · '+(item?'the gate shows no card for this shot. Shot cards may have been turned off for this commercial: tsdpl status prints the rules that are on.':'this folder has sent no card for this shot and the gate shows none'));return EXIT.refused;}
        if(item&&card.sha256!==item.sha256) {say('replaced · '+shot+' · another card now stands for this shot (card v'+card.number+' · sha256 '+card.sha256+'), so nothing of this card waits on him');return EXIT.refused;}
        const here=actsIn(gate).filter(act=>act.kind==='card'&&act.step===step);
        if(card.state==='approved') {
          say('card approved · '+shot+' · card v'+card.number+' · sha256 '+card.sha256+' · opens '+stillWords(card.stills)+' · '+money(card.quote)+' · it approves no step: run the check for the still, which answers settling for half a minute after his approval');
          if(placed?.link) say('link · '+plain(placed.link));
          heardAs(root,gate,here);return EXIT.ok;
        }
        if(card.state==='changes_requested') {
          say('card sent back · '+shot+' · card v'+card.number+' · sha256 '+card.sha256);
          for(const line of card.lines) say('line · "'+plain(line)+'"');
          say('Send a revised card that says what changed. No still is bought for this shot until he approves a card.');
          heardAs(root,gate,here);return EXIT.changes_requested;
        }
        last='Still waiting for the owner on the card for '+shot+' (card v'+card.number+').';phase='owner';
      } else {last=placed?'Waiting for a gate read taken after the card for '+shot+' was carried.':'Waiting for the relay to carry the card for '+shot+'.';phase=placed?'read':'relay';}
    }
    if(Date.now()>=deadline) {say('timed out · '+shot+' · '+last+(phase==='owner'?' He has not decided yet. Run tsdpl wait '+step+' --card again.':''));return EXIT.no_gate;}
    if(placed&&!linked) {linked=true;aside('placed · card · '+shot+(typeof placed.link==='string'&&plain(placed.link)?' · '+plain(placed.link):''));}
    if(phase!==told) {told=phase;aside('waiting · '+shot+' · '+last);}
    await sleep(Math.min(poll,Math.max(1,deadline-Date.now())));
  }
}

async function wait({flags,positionals}) {
  const root=safeDir(flags.dir),project=projectOf(flags),step=stepOf(positionals[0]),limit=seconds(flags.timeout,WAIT_MS,'timeout'),poll=seconds(flags.poll,2000,'poll'),deadline=Date.now()+limit;
  if(flags.card) {if(!step.endsWith(':reference')) throw usage('--card waits on a shot card, which stands at the shot\'s reference: name <shot id>:reference.');return waitCard(root,project,step,limit,poll);}
  // What is going on while the wait runs goes to the error stream, one line each time it changes, so the output stream holds the outcome alone and a wait
  // that is cut off from outside has still said where it stood. The link is printed once, as soon as the relay has placed the file: it is what the push carries.
  const aside=line=>process.stderr.write(line+'\n');let told='',linked=false;
  for(;;) {
    const item=packetsFor(root,step).at(-1),refusal=item?reply(root,step,item,'REFUSAL.json','tsdpl-refusal.v1'):null,receipt=item?reply(root,step,item,'RECEIPT.json','tsdpl-receipt.v1'):null;
    if(refusal) {
      // The relay refuses some packets itself, before the app has seen them. Shot S2a names who refused only when the file says so.
      say((refusal.by==='app'?'refused by the app':refusal.by==='relay'?'refused by the relay':'refused')+' · '+step+' · sha256 '+plain(item.sha256));
      for(const reason of Array.isArray(refusal.reasons)?refusal.reasons.slice(0,20):[]) say('reason · '+plain(reason));
      return EXIT.refused_by_app;
    }
    // A packet from this folder is judged only through its receipt: the gate must have been read after the relay placed
    // the file, and the version at the step must be the one the receipt names. Without a packet the step is judged as it stands.
    const placed=receipt&&typeof receipt.version_id==='string'&&Number.isFinite(Date.parse(String(receipt.placed_at)))?receipt:null,seen=usable(await loadGate(root),project);
    let last,phase,why=[];
    // A file the application placed beside the step was never made the step's version, so no decision on it will arrive. The receipt says which of the two it is.
    const beside=placed&&(placed.beside==='held_back'||placed.beside==='alternate')?placed.beside:null,seenFile=seen.file,standsNow=seenFile?.steps.find(s=>s.id===step)?.current||null;
    // He can still put a take that was held back up himself, and he can pick an alternate. Either makes these bytes the version at the step, and then it is judged like any other.
    if(beside&&!(seenFile&&standsNow?.sha256===item.sha256&&Date.parse(seenFile.read_at)>=Date.parse(placed.placed_at))) {
      if(placed&&!linked) {linked=true;aside('placed · '+step+(typeof placed.link==='string'&&plain(placed.link)?' · '+plain(placed.link):''));}
      say(beside==='held_back'?'held back · '+step+' · sha256 '+plain(item.sha256)+' · the likeness scores are under his gate, so this take is kept as evidence and its cost is counted. Nothing of this waits on him. Retake inside what he allowed, and after the rounds he set the check stops and asks him.':'alternate placed · '+step+' · sha256 '+plain(item.sha256)+' · it stands beside the step as one option of its set. Nothing of this file waits on him by itself: offer the one you put forward, without --alternate, and wait on that.');
      return EXIT.refused;
    }
    if(seen.problem&&seen.code===EXIT.refused) {say(seen.problem);return EXIT.refused;}
    if(seen.problem) {last=seen.problem;phase='gate '+seen.kind;}
    else {
      const gate=seen.file,target=gate.steps.find(s=>s.id===step);
      if(!target) {say('This commercial has no step '+step+'.');return EXIT.refused;}
      // A commercial that is full takes no new version, and the owner still decides the ones it holds.
      if(gate.stage!=='review'&&gate.stage!=='full') {say('This commercial reads as '+plain(gate.stage)+', so no decision can arrive. Nothing is waiting.');return EXIT.refused;}
      const known=!!placed&&Date.parse(gate.read_at)>=Date.parse(placed.placed_at);
      // Another file of this folder's own set stands at the step: he picked that option. The wait then speaks for the option he picked.
      const picked=item&&known&&target.current&&target.current.sha256!==item.sha256&&optionOf(item.packet)?packetsFor(root,step).find(other=>other!==item&&optionOf(other.packet)?.set===optionOf(item.packet).set&&other.sha256===target.current.sha256&&reply(root,step,other,...RECEIPT)):null,mine=picked?' · your option '+picked.sha256.slice(0,12)+', which he picked from the set':'';
      // The same bytes under another version id: the owner put a take of this folder up himself, as he may with one that was held back.
      const same=!!item&&!!target.current&&target.current.sha256===item.sha256;
      if(item&&known&&!picked&&!(same&&(target.current.version_id===placed.version_id||beside))) {say('replaced · '+step+' · another version now stands at this step ('+versionLine(target)+')');return EXIT.inputs_changed;}
      if(!item||known) {
        const now=outcome(target,gate);
        // What he said of this version, with the pins that are still open. Each line printed here is remembered as printed, and a decision of his gets its file for the relay.
        // Every request for changes on the version is printed, oldest first: sent back twice, both sets of his words stand, and the later one need not repeat the first.
        const back=target.decisions.filter(d=>d.decision==='changes_requested'),pins=target.notes.filter(n=>!n.resolved);
        if(now==='approved') {
          const said=standingSaid(target);
          say('approved · '+step+' · '+versionLine(target)+(target.tier==='draft'?' · draft approved, the 1080p final is the next job':'')+mine);
          // An approval can carry words of his own. They are printed with it.
          for(const d of said) if(d.note) say(decisionLine(d));
          if(receipt?.link) say('link · '+plain(receipt.link));
          heardAt(root,gate,target,said);return EXIT.ok;
        }
        if(now==='changes_requested') {
          say('changes requested · '+step+' · '+versionLine(target)+mine);
          for(const d of back) say(decisionLine(d));
          for(const note of pins) say(noteLine(note));
          heardAt(root,gate,target,back,pins);return EXIT.changes_requested;
        }
        if(now==='inputs_changed'||now==='held_upstream') {say((now==='held_upstream'?'held by a step above · ':'inputs changed · ')+step+' · '+versionLine(target));for(const reason of target.reasons) say('reason · '+plain(reason));return EXIT.inputs_changed;}
        if(now==='withdrawn') {say('withdrawn · '+step+' · this version was withdrawn, so nothing is waiting on the owner');return EXIT.refused;}
        if(now==='marked') {
          // A marked step he sent back: the application takes no version there until he withdraws the mark, so this is no call for a retake yet. His words follow.
          const sent=target.state!=='skipped'&&sentBack(target);
          say('not reviewed here · '+step+' · '+(sent?'the owner sent this version back, and the step is marked as not reviewed here. No new version is taken until he withdraws the mark.':'the owner marked this step, so no decision will arrive'));
          if(sent) {for(const d of back) say(decisionLine(d));for(const note of pins) say(noteLine(note));}
          heardAt(root,gate,target,sent?back:[],sent?pins:[],true);return EXIT.refused;
        }
        if(now==='nothing') {say('nothing offered · '+step+' · '+target.state);return EXIT.refused;}
        // A version that waits on him at a step that reads blocked cannot be approved until the reasons are cleared, so they are said with it.
        last='Still waiting for the owner at '+step+' ('+versionLine(target)+').';phase='owner';why=target.state==='blocked'?target.reasons.map(reason=>'reason · '+plain(reason)):[];
      } else {
        // A reply file that is there and is no answer to this packet (it names another, or was left empty when the relay window closed mid-write). The relay
        // takes a packet with a reply file as answered, so this would never end as "waiting for the relay": say what is wrong and who can clear it.
        const stray=placed||receipt?null:['RECEIPT.json','REFUSAL.json'].find(name=>fs.existsSync(inside(root,'outbox',folderOf(step),item.name,name)));
        last=placed?'Waiting for a gate read taken after the file was placed at '+step+'.':stray?'The relay left '+stray+' in the packet folder at '+step+' and it cannot be read as an answer to this packet. Tell the owner: with that one file removed the relay answers the packet again.':'Waiting for the relay to place the file at '+step+'.';phase=placed?'read':stray?'stray':'relay';
      }
    }
    if(Date.now()>=deadline) {say('timed out · '+step+' · '+last+(phase==='owner'?' He has not decided yet. Run tsdpl wait again.':''));for(const line of why) say(line);return EXIT.no_gate;}
    if(placed&&!linked) {linked=true;aside('placed · '+step+(typeof placed.link==='string'&&plain(placed.link)?' · '+plain(placed.link):''));}
    if(phase!==told) {told=phase;aside('waiting · '+step+' · '+last);for(const line of why) aside(line);}
    await sleep(Math.min(poll,Math.max(1,deadline-Date.now())));
  }
}

async function notes({flags,positionals}) {
  const root=safeDir(flags.dir),project=projectOf(flags),step=stepOf(positionals[0]),loaded=await loadGate(root),seen=usable(loaded,project),gate=loaded.file;
  if(!gate||seen.code===EXIT.refused) {say(seen.problem);return seen.code;}
  const target=gate.steps.find(s=>s.id===step);if(!target) {say('This commercial has no step '+step+'.');return EXIT.refused;}
  say(step+' · '+stateOf(target,gate)+' · '+versionLine(target)+' · gate revision '+gate.line_revision+' · verified '+Math.round((Date.now()-Date.parse(gate.checked_at))/1000)+' s ago'+(seen.problem?' · STALE, these may be out of date':'')+(flags.look?LOOK:''));
  for(const hold of (gate.holds||[]).filter(hold=>hold.steps==='all'||hold.steps.includes(step))) say(holdLine(hold));
  for(const cap of (gate.allocations||[]).filter(cap=>cap.steps==='all'||cap.steps.includes(step))) say(capLine(cap));
  for(const reason of target.reasons) say('reason · '+plain(reason));
  for(const line of standingLines(target)) say(line);
  for(const d of target.decisions) say(decisionLine(d));
  for(const note of target.notes) say(noteLine(note));
  if(!target.decisions.length&&!target.notes.length) say('no decisions or notes on this version');
  // Everything of his at this step was printed, with each hold and cap that covers it and his word on the shot's card. His answer to a question is printed by asks, status and the watch.
  if(!seen.problem&&!flags.look) heardAs(root,gate,actsIn(gate).filter(act=>act.kind!=='ask'&&(act.step?act.step===step&&(act.kind!=='mark'||markShown(target,gate)):act.keep.steps==='all'||act.keep.steps.includes(step))));
  return seen.problem?EXIT.no_gate:EXIT.ok;
}

async function withdraw({flags,positionals}) {
  const root=safeDir(flags.dir),project=projectOf(flags),step=stepOf(positionals[0]),reason=flags.reason===undefined?null:flags.reason.trim();
  if(reason!==null&&(!reason||reason.length>300||plain(reason)!==reason||unsafeText(reason,300)||marked(reason))) throw usage('--reason is one plain line of at most 300 characters, with no markup, web address, path or credential in it.');
  const item=packetsFor(root,step).at(-1);
  if(!item) {say('Nothing was offered from this folder at '+step+'.');return EXIT.refused;}
  if(reply(root,step,item,'REFUSAL.json','tsdpl-refusal.v1')) {say('That packet was already refused, so there is nothing to withdraw.');return EXIT.refused;}
  const seen=usable(await loadGate(root),project);
  if(seen.problem) {say(seen.problem);return seen.code;}
  const gate=seen.file,target=gate.steps.find(s=>s.id===step),receipt=reply(root,step,item,'RECEIPT.json','tsdpl-receipt.v1');
  if(!target) {say('This commercial has no step '+step+'.');return EXIT.refused;}
  if(target.current?.sha256===item.sha256) {
    const now=outcome(target,gate);
    if(now==='approved') {say('The owner approved this version. Only he can take that back.');return EXIT.refused;}
    if(now==='changes_requested') {say('The owner already sent this version back. Offer the corrected file.');return EXIT.refused;}
    if(now==='withdrawn') {say('This version is already withdrawn.');return EXIT.refused;}
    if(now==='marked') {say('The owner marked this step as not reviewed here, so nothing of this folder\'s waits on him there.');return EXIT.refused;}
  } else if(receipt) {say('Another version now stands at '+step+', so there is nothing of this folder\'s to withdraw.');return EXIT.refused;}
  // Asked again before the relay has carried it out: the answer is the request already in the folder, and no second one is written.
  const asked=withdrawalsFor(root,step).find(request=>request.packet_id===item.packet.packet_id);
  if(asked) {say('withdraw already requested · '+step+' · sha256 '+plain(item.sha256)+' · request '+plain(asked.id)+' · written '+since(asked.at)+' s ago and still waiting for the relay');return EXIT.ok;}
  const request=writeRequest(root,{kind:'withdraw',project_id:gate.project_id,step,sha256:item.sha256,packet_id:item.packet.packet_id,version_id:typeof receipt?.version_id==='string'?receipt.version_id:null,reason});
  say('withdraw requested · '+step+' · sha256 '+plain(item.sha256)+' · request '+request.id+' · the relay carries it out');
  return EXIT.ok;
}

// NEW COMMERCIALS. What the relay last read of the commercials drafted through this one, from tsdpl/registrations.json, one line each:
// waiting on him, approved with the command that links the new one, sent back with his lines, withdrawn, taken back or Delivered.
// A file that cannot be read says nothing.
function registrationLines(root,project) {
  let file=null;try {file=readJson(inside(root,'registrations.json'));} catch(error) {if(error instanceof Stop) throw error;return [];}
  if(!isObj(file)||file.format!=='tsdpl-registrations.v1'||file.project_id!==project||!Array.isArray(file.registrations)) return [];
  return file.registrations.slice(0,40).flatMap(r=>{
    if(!isObj(r)||typeof r.project_id!=='string'||!/^[0-9a-f-]{36}$/.test(r.project_id)||!isObj(r.draft)) return [];
    const head='registration · "'+plain(String(r.draft.title||'')).slice(0,120)+'" · '+r.project_id+' · v'+(Number.isSafeInteger(r.version)?r.version:'?');
    if(r.state==='draft') return [head+' · waits on his Approve on the home page · nothing opens before it'];
    if(r.state==='approved') return [head+' · approved by him'+(typeof r.decided_at==='string'?' at '+plain(r.decided_at):'')+' · link it: node <checkout>/scripts/production-line/link.mjs --project '+r.project_id+' --dir <its own tsdpl folder> --site <the Site> --token-file <the token file of '+project+'>'];
    if(r.state==='changes_requested') return [head+' · he sent it back'+(Array.isArray(r.lines)?r.lines.slice(0,6).map(l=>' · "'+plain(String(l)).slice(0,400)+'"').join(''):'')+' · send a revised draft with tsdpl act draft_registration and "revises": "'+r.project_id+'"'];
    if(r.state==='withdrawn') return [head+' · withdrawn'];
    if(r.state==='taken_back') return [head+' · he took it back'+(typeof r.closed_at==='string'?' at '+plain(r.closed_at):'')+' · it is off the line, and this Mac no longer links to it'];
    if(r.state==='delivered') return [head+' · he marked it Delivered'+(typeof r.closed_at==='string'?' at '+plain(r.closed_at):'')+' · read only from now on'];
    return [];
  });
}

async function status({flags}) {
  const root=safeDir(flags.dir),project=projectOf(flags),loaded=await loadGate(root),seen=usable(loaded,project),gate=loaded.file;
  // With no gate to read, which is what a paused, signed-out or closed relay leaves, the folder's own reopen requests are still said: one that waits, and
  // an answer nobody printed. A gate written for another commercial says nothing of them.
  if(!gate||seen.code===EXIT.refused) {say(seen.problem);if(seen.code!==EXIT.refused) {reopenLines(root,project,flags.look);planLines(root,project);}return seen.code;}
  const age=Math.round((Date.now()-Date.parse(gate.checked_at))/1000);
  say('gate · '+plain(gate.project_id)+' · stage '+plain(gate.stage)+' · revision '+gate.line_revision+' · verified '+age+' s ago'+(seen.problem?' · STALE, treat every step as locked':'')+(flags.look?LOOK:''));
  for(const hold of gate.holds||[]) say(holdLine(hold));
  for(const cap of gate.allocations||[]) say(capLine(cap));
  // The standing rules he turned on for this commercial, his lessons where he sends them here, and what the spend guard in this folder last reported.
  if(gate.rules&&rulesWords(gate.rules)) say('rules · '+rulesWords(gate.rules));
  for(const lesson of gate.lessons||[]) say(lessonLine(lesson));
  const guard=guardState(root,project);
  if(guard||gate.rules?.guard) say('guard · '+(guard?(guard.mode==='enforce'?'refusing':'watching, and refusing nothing')+' · last ran '+Math.round(Math.abs(Date.now()-Date.parse(guard.last_run_at))/1000)+' s ago'+(isObj(guard.counts)?' · allowed '+(guard.counts.allowed|0)+' · refused '+(guard.counts.refused|0)+' · would have refused '+(guard.counts.would_refuse|0):''):'no record of a spend guard in this folder')+(gate.rules?.guard?' · the owner requires it for paid work':''));
  for(const line of registrationLines(root,gate.project_id)) say(line);
  for(const item of asksIn(root,project)) {const now=askStanding(root,gate,item.ask,Date.now());if(now.state==='open'||now.state==='on its way') say('ask · '+plain(item.ask.ask_id)+' · '+(item.ask.step?plain(item.ask.step):'the whole commercial')+' · '+(now.state==='open'?'open, waiting on the owner':'waiting for the relay to carry it')+' · "'+plain(item.ask.question)+'"');}
  // What a cap line cannot show: what this folder has out that the gate does not count yet. The next check adds each of these to its quote.
  if(gate.allocations) for(const item of committedIn(root,gate)) say('out · '+plain(item.step)+' · '+(item.credits===null?'an amount that cannot be read · a check under a cap over this step is refused until a file is offered there':shownAmount({amount_minor:Math.round(item.credits*1e6),scale:6})+' HF · '+(item.refused?'a paid file that was refused and not offered again · counted with the next quote under each cap over this step until it is offered again or a later file there is answered · tsdpl release sets it aside once the step can take no file':'a pass or a file on its way, counted with the next quote under each cap over this step')));
  const width=Math.max(...gate.steps.map(s=>s.id.length));
  for(const s of gate.steps) {
    say(s.id.padEnd(width)+'  '+[stateOf(s,gate),s.current?versionLine(s):'',...s.reasons.map(plain)].filter(Boolean).join(' · '));
    for(const line of standingLines(s)) say(''.padEnd(width)+'  '+line);
  }
  // A reopen this folder asked for that the relay has not answered, and the answer to one that nobody was waiting for any more. An answer is printed once
  // and then kept in the archive folder. A look prints it and leaves it where it is.
  reopenLines(root,project,flags.look);
  planLines(root,project);
  relayedLines(root,project);
  // Anything of his this folder has not printed before closes the screen, each on a line that begins "new": a decision with his words, a note, a hold he
  // lifted, a cap he ended, a mark he withdrew. The holds, caps and marks that stand are in the lines above.
  if(!seen.problem) {
    const fresh=news(root,gate),above=act=>act.kind==='hold'||act.kind==='cap'||(act.kind==='mark'&&markShown(gate.steps.find(s=>s.id===act.step),gate)),rest=fresh.filter(act=>!above(act)),now=rest.slice(0,NEWS_LIMIT);
    for(const act of now) say('new · '+act.line);
    if(rest.length>now.length) say('new · and '+(rest.length-now.length)+' more of his that this run did not print. '+(flags.look?'Read tsdpl notes <step> --look for the rest.':'Run tsdpl status again.'));
    if(!flags.look) heardAs(root,gate,[...fresh.filter(above),...now]);
  }
  return seen.problem?EXIT.no_gate:EXIT.ok;
}

// What a step carries under the standing rules, in plain lines: takes his likeness gate held back there. The shot card step left the line on 2026-11-04, so
// no card line is printed, whatever a gate holds.
function standingLines(step) {
  const lines=[];
  if(step.held_back) lines.push('held back · '+step.held_back+(step.held_back===1?' round':' rounds')+' at this step since his last word there, under his likeness gate');
  return lines;
}
const tenthsOf=hundredths=>(Math.floor(hundredths/10)/10).toFixed(1);
const rulesWords=rules=>[rules.lessons?'his lessons are sent to this session':'',rules.likeness?'likeness gate '+tenthsOf(rules.likeness.min_hundredths)+' requires its recorded scores, and the check stops after '+rules.likeness.tries+(rules.likeness.tries===1?' round':' rounds')+' held back':'',rules.stills?'up to '+rules.stills.max+' stills at once':'',rules.guard?'paid work needs the spend guard':'',rules.draft_cut?'no 1080p final before he approves the 480p draft cut (since '+rules.draft_cut.since+'; a final submitted before then is not held)':'',rules.upscale_finals?'an upscaled final is taken at '+rules.upscale_finals.shots.join(', ')+(rules.upscale_finals.face_shots.length?' (face kept to a plain scale at '+rules.upscale_finals.face_shots.join(', ')+')':'')+', with its claim from measure.mjs':''].filter(Boolean).join(' · ');

// card: one shot card for one shot, before any still is bought there. The session writes the card as a JSON file and the tool checks it by the application's
// own rule, works out its hash and leaves it in the outbox for the relay, which can carry it and can decide nothing. A card is free. It approves no step.
async function card({flags,positionals}) {
  const root=safeDir(flags.dir),project=projectOf(flags),shot=positionals[0],source=regular(positionals[1],'The card file');
  if(!/^[A-Za-z0-9-]{1,100}$/.test(shot)) throw usage('Name the shot by its id from the owner\'s shot list: the part of <shot id>:reference before the colon.');
  let written;try {written=readJson(source);} catch {throw usage('The card file could not be read as JSON: '+plain(source));}
  if(!isObj(written)) throw usage('The card file holds one JSON object: the card.');
  const seen=usable(await loadGate(root),project);
  if(seen.problem) {say(seen.problem);return seen.code;}
  const gate=seen.file,step=shot+':reference',target=gate.steps.find(s=>s.id===step),refuse=words=>{say('card not sent · '+shot+' · '+words);return EXIT.refused;};
  if(gate.stage!=='review') return refuse('this commercial reads as '+plain(gate.stage)+', and a card is taken only at review.');
  if(!target) return refuse('this commercial has no shot with that id. tsdpl status prints every step.');
  if(!gate.rules?.cards) return refuse('shot cards are not on for this commercial, so the app would refuse one. The owner turns them on under Standing rules, and tsdpl status prints the rules that are on.');
  const rules=need(cardRules,'shot cards'),current=target.card||null,twin=twinOf(gate,step);
  if(twin) return refuse(twinWords(step,twin));
  // The owner's hold on the shot's reference stops a card as it stops a still.
  if(target.held) {say('card not sent · '+shot+' · '+HELD+plain(gate.holds?.find(hold=>hold.steps==='all'||hold.steps.includes(step))?.reason||'no reason is on record'));return EXIT.held;}
  // What the tool fills in: who made it when the file does not say, the gate it was written against, the card it replaces, and a quote typed as plain credits.
  const given=written.revises,filled={...written,produced_by:written.produced_by??labelOf(flags,root),quote:typeof written.quote==='string'?amount(written.quote,'HF','quote'):written.quote};
  // The same card again: the card that stands, word for word, whatever gate it was written against, whatever it says it revises and whoever is named as its maker.
  const bare=one=>rules.canonicalCard({...one,gate_seen:null,revises:null,produced_by:''}),standing=current?cardOwn(root,shot,current.sha256):null,same=()=>refuse('this is the card that already stands for the shot, word for word (card v'+current.number+'). '+(current.state==='changes_requested'?'He sent it back: change what his lines name, then send it.':'Run tsdpl wait '+step+' --card.'));
  if(standing&&bare(standing)===bare(filled)) return same();
  if(!current&&given!==undefined&&given!==null) throw usage('This is the first card for '+shot+', so it revises nothing: leave "revises" out, or give null.');
  if(current&&!isObj(given)) throw usage(shot+' already has card v'+current.number+'. A new card says what changed in one line: "revises": {"changed": "<what changed>"}.');
  if(current&&given.sha256!==undefined&&given.sha256!==current.sha256) return refuse('this card says it revises another card than the one that stands (card v'+current.number+' · sha256 '+current.sha256+'). Leave "sha256" out of "revises" and the tool names the current card.');
  const body={...filled,revises:current?{changed:given.changed,addresses_note_ids:given.addresses_note_ids??[],...Object.fromEntries(Object.entries(given).filter(([key])=>!['changed','addresses_note_ids','sha256'].includes(key))),sha256:current.sha256}:null,gate_seen:{line_revision:gate.line_revision,plan_version:gate.plan_version,checked_at:gate.checked_at}};
  const checked=rules.validateCard(body);
  if(!checked.card) throw usage('This card cannot be written. '+checked.errors.join('; ')+'.');
  unansweredAt(gate,'card',[checked.card.lessons],'Answer each in the card\'s "lessons": {"followed": [{"n": <number>, "how": "<how>"}], "not_followed": [{"n": <number>, "how": "<why>"}], "na": [<number>]}.');
  const most=gate.rules.stills?.max??1,sha256=await rules.cardHash(checked.card);
  if(checked.card.stills>most) return refuse('the card asks for '+stillWords(checked.card.stills)+' and the owner allows '+(most===1?'one still at a time':'up to '+most+' at once')+' on this commercial. Ask for '+most+' or fewer.');
  if(current&&(current.sha256===sha256||(standing&&bare(standing)===bare(checked.card)))) return same();
  if(current&&current.number>=(rules.CARD_LIMITS?.versions??8)) return refuse('the shot already holds '+current.number+' cards, the most a shot takes. Stop and tell the owner.');
  // One card at a time, and never under a job: a pass at this shot is a job that may be running under the card that stands.
  if(cardPacketsFor(root,shot).some(item=>!reply(root,step,item,...REFUSAL)&&(()=>{const receipt=reply(root,step,item,...CARD_RECEIPT),placed=receipt?Date.parse(String(receipt.placed_at)):NaN;return !Number.isFinite(placed)||Date.parse(gate.read_at)<placed;})())) return refuse('a card of this folder for this shot is still on its way to the owner. Run tsdpl wait '+step+' --card.');
  for(const at of [step,shot+':clip']) if(readPasses(root,at)!==null) return refuse('a pass at '+at+' is still on record with no file offered. Offer the file that job made first, so the next still is bought under the card he reads.');
  const short=sha256.slice(0,12),folder=folderOf(step),destination=inside(root,'outbox',folder,short),packet_id=randomUUID(),temporary=inside(root,'tmp',packet_id);
  if(fs.existsSync(destination)) {
    // The same card was sent before and answered. That packet is set aside and this one takes its place.
    let earlier=null;try {earlier=readJson(inside(root,'outbox',folder,short,'CARD.json'));} catch(error) {if(error instanceof Stop) throw error;}
    if(!isObj(earlier)||earlier.sha256!==sha256) return refuse('another packet already uses this folder name. Nothing was written.');
    fs.mkdirSync(inside(root,'archive',folder),{recursive:true});
    renameOver(destination,inside(root,'archive',folder,short+'-'+(/^[A-Za-z0-9-]{1,64}$/.test(String(earlier.packet_id))?earlier.packet_id:Date.now())));
  }
  fs.mkdirSync(temporary,{recursive:true});
  try {
    fs.writeFileSync(inside(root,'tmp',packet_id,'CARD.json'),JSON.stringify({format:rules.CARD_FORMAT,packet_id,project_id:gate.project_id,shot_id:shot,created_at:new Date().toISOString(),sha256,card:checked.card},null,2)+'\n',{flag:'wx'});
    fs.mkdirSync(inside(root,'outbox',folder),{recursive:true});
    renameOver(temporary,destination);
  } finally {fs.rmSync(temporary,{recursive:true,force:true});}
  say(['card sent · '+shot,'packet '+packet_id,'card sha256 '+sha256,'asks for '+stillWords(checked.card.stills),money(checked.card.quote),'gate revision '+gate.line_revision,'waiting for the relay to carry it · free, and it approves nothing'].join(' · '));
  return EXIT.ok;
}

// The questions this folder has asked, oldest first. A question is one file the tool wrote, named by its own id.
function asksIn(root,project) {
  let names=[];
  try {names=namesIn(inside(root,'asks'));} catch(error) {if(error instanceof Stop) throw error;return [];}
  return names.filter(name=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/.test(name)).slice(0,500).flatMap(name=>{
    try {const ask=readJson(inside(root,'asks',name));return isObj(ask)&&ask.format==='tsdpl-ask.v1'&&ask.ask_id+'.json'===name&&ask.project_id===project&&typeof ask.question==='string'&&Array.isArray(ask.choices)&&Number.isFinite(Date.parse(String(ask.created_at)))?[{name,ask}]:[];}
    catch(error) {if(error instanceof Stop) throw error;return [];}
  }).sort((a,b)=>Date.parse(a.ask.created_at)-Date.parse(b.ask.created_at));
}
// How one question stands. The gate lists a question while it is open and for a day after it is settled. One the gate does not list was settled longer ago
// than that, which this folder remembers once it has printed the answer, or has not been carried yet. A question no relay has carried within a day is taken as
// not carried, and holds no other question back.
const ASK_DAY_MS=24*3600*1000;
function askStanding(root,gate,ask,now) {
  const listed=(gate.asks||[]).find(one=>one.ask_id===ask.ask_id);
  if(listed) return listed.answer?{state:'answered',answer:listed.answer}:listed.dismissed?{state:'dismissed'}:{state:'open'};
  let kept=null;try {kept=readJson(inside(root,'heard','asked-'+digest(gate.project_id,ask.ask_id)+'.json'));} catch(error) {if(error instanceof Stop) throw error;}
  if(isObj(kept)&&kept.format===HEARD_FORMAT&&(kept.state==='answered'||kept.state==='dismissed')) return {state:kept.state,...(isObj(kept.answer)?{answer:kept.answer}:{})};
  return {state:now-Date.parse(ask.created_at)<=ASK_DAY_MS?'on its way':'not carried'};
}
// ask: one question for the owner, as two or three choices he answers with one tap. It is written whole, and the relay carries it. A question is never an
// approval, opens no step and gives no spending authority: the gate decides what may be placed or bought exactly as before.
async function ask({flags}) {
  const root=safeDir(flags.dir),project=projectOf(flags),rules=need(askRules,'asks'),step=flags.step===undefined?null:stepOf(flags.step),question=(flags.question||'').trim(),recommended=flags.recommend===undefined?null:flags.recommend;
  if(!flags.question||!flags.choice) throw usage('ask takes --question "<text>" and --choice "<label>[ :: <note>]" two or three times.');
  const choices=flags.choice.map((value,i)=>{const cut=value.indexOf(' :: '),label=(cut<0?value:value.slice(0,cut)).trim(),note=cut<0?'':value.slice(cut+4).trim();return {key:'abc'[i]||'?',label,note};});
  const seen=usable(await loadGate(root),project);
  if(seen.problem) {say(seen.problem);return seen.code;}
  const gate=seen.file,made=rules.validateAsk({format:rules.ASK_FORMAT,ask_id:randomUUID(),project_id:project,step,question,choices,recommended,created_at:new Date().toISOString(),session:labelOf(flags,root)});
  if(!made.ask) throw usage('This question cannot be written. '+made.errors.join('; ')+'.');
  if(step!==null&&!gate.steps.some(s=>s.id===step)) {say('not asked · this commercial has no step '+step+'. tsdpl status prints every step.');return EXIT.refused;}
  // At most three open questions for a commercial and one at a step, counted with the ones this folder wrote that no relay has carried yet.
  const now=Date.now(),open=[...(gate.asks||[]).filter(one=>!one.answer&&!one.dismissed).map(one=>({step:one.step})),...asksIn(root,project).filter(item=>!(gate.asks||[]).some(one=>one.ask_id===item.ask.ask_id)&&askStanding(root,gate,item.ask,now).state==='on its way').map(item=>({step:item.ask.step??null}))],stop=rules.askRefusal(open,step);
  if(stop) {say('not asked · '+stop);return EXIT.refused;}
  fs.mkdirSync(inside(root,'tmp'),{recursive:true});fs.mkdirSync(inside(root,'asks'),{recursive:true});
  const temporary=inside(root,'tmp',made.ask.ask_id+'.json');fs.writeFileSync(temporary,JSON.stringify(made.ask,null,2)+'\n',{flag:'wx'});renameOver(temporary,inside(root,'asks',made.ask.ask_id+'.json'));
  say(['asked '+made.ask.ask_id,step||'the whole commercial','"'+made.ask.question+'"',...made.ask.choices.map(choice=>choice.key+') '+choice.label+(choice.note?' ('+choice.note+')':'')+(made.ask.recommended===choice.key?' · recommended':'')),'waiting for the relay to carry it · the watch ends when he answers'].join(' · '));
  return EXIT.ok;
}
// asks: every question this folder has asked, with his answer. Printing an answer here tells the session, as the watch would.
async function asks({flags}) {
  const root=safeDir(flags.dir),project=projectOf(flags),loaded=await loadGate(root),seen=usable(loaded,project),gate=loaded.file;
  if(!gate||seen.code===EXIT.refused) {say(seen.problem);return seen.code;}
  const all=asksIn(root,project),now=Date.now();
  if(seen.problem) say('STALE · '+seen.problem+' These may be out of date.');
  if(!all.length) say('no questions were asked from this folder');
  for(const {ask} of all) {
    const at=askStanding(root,gate,ask,now),choices=ask.choices.filter(isObj).slice(0,3).map(choice=>plain(choice.key)+') '+plain(choice.label)).join(' · ');
    say('ask '+plain(ask.ask_id)+' · '+(ask.step?plain(ask.step):'the whole commercial')+' · '+(at.state==='answered'?'answered '+plain(at.answer?.key||'')+') "'+plain(at.answer?.label||'')+'"'+(at.answer?.at?' · '+plain(at.answer.at):''):at.state==='dismissed'?'dismissed by the owner without an answer':at.state==='open'?'open, waiting on the owner':at.state==='on its way'?'waiting for the relay to carry it':'not carried within a day, so it holds nothing back. Ask again if it still matters')+' · "'+plain(ask.question)+'" · '+choices);
  }
  if(!seen.problem) heardAs(root,gate,actsIn(gate).filter(act=>act.kind==='ask'&&all.some(item=>item.ask.ask_id===act.ask.ask_id)));
  return seen.problem?EXIT.no_gate:EXIT.ok;
}

// The session was told, at this time, that the gate file was not usable. A gate file checked after that time means the relay has run since, so the next
// time it stops is said again. A gate dated ahead of the clock is said once. A watch that meets a usable gate forgets that the session was told, since a
// file that then goes missing carries no time to tell the new stop by.
function downTold(root,project,loaded,kind) {
  let kept=null;try {kept=readJson(inside(root,'heard','no-gate.json'));} catch(error) {if(error instanceof Stop) throw error;}
  const at=isObj(kept)&&kept.format===HEARD_FORMAT&&kept.project_id===project?Date.parse(String(kept.at)):NaN,checked=isObj(loaded.raw)&&typeof loaded.raw.checked_at==='string'?Date.parse(loaded.raw.checked_at):NaN;
  return Number.isFinite(at)&&(kind==='future'||!(checked>at));
}
// watch: the whole commercial, in one command a session keeps running in the background. It ends as soon as the gate holds anything of the owner's that this
// folder has not printed, one line each, so the session is woken with his words whichever step he touched. Nothing is printed from a stale gate. When the gate
// file stops being usable it ends with exit 4 and says why, once for each time the relay stops: started again while the relay is still down, it waits.
async function watch({flags}) {
  const root=safeDir(flags.dir),project=projectOf(flags),limit=seconds(flags.timeout,WATCH_MS,'timeout'),poll=seconds(flags.poll,2000,'poll'),deadline=Date.now()+limit,aside=line=>process.stderr.write(line+'\n');
  let judged=null,heardStamp=null,questionsStamp=null,trouble=0,told='',up=false;const started=Date.now();
  for(;;) {
    const loaded=await loadGate(root),seen=usable(loaded,project);
    if(seen.problem&&seen.code===EXIT.refused) {say(seen.problem);return EXIT.refused;}
    const answered=reopenAnswers(root,project);
    if(seen.problem) {
      // A file met while it is being replaced can read as missing or unreadable for a moment, so those two are looked at twice before they are believed.
      judged=null;up=false;const sure=++trouble>1||['stale','nothing','future'].includes(seen.kind);
      if(sure&&!downTold(root,project,loaded,seen.kind)) {
        say('no gate · '+seen.problem+' Nothing the owner decides can reach this folder until the relay writes a gate again. Tell him once, in your own chat, and start the watch again: it waits for the relay.');
        fs.mkdirSync(inside(root,'tmp'),{recursive:true});fs.mkdirSync(inside(root,'heard'),{recursive:true});
        const temporary=inside(root,'tmp',randomUUID()+'.json');fs.writeFileSync(temporary,JSON.stringify({format:HEARD_FORMAT,project_id:project,kind:'no_gate',at:new Date().toISOString()},null,2)+'\n',{flag:'wx'});renameOver(temporary,inside(root,'heard','no-gate.json'));
        return EXIT.no_gate;
      }
      if(sure&&told!==seen.kind) {told=seen.kind;aside('waiting · '+seen.problem+' Watching for the relay to write a gate again.');}
    } else {
      const gate=seen.file;trouble=0;
      if(!up) {up=true;fs.rmSync(inside(root,'heard','no-gate.json'),{force:true});}
      // A waiting reopen command can remember its receipt after this watch already read the Undo's gate. A local record change also triggers a look.
      let stamp=null;try {const stat=fs.statSync(inside(root,'heard'),{bigint:true});stamp=String(stat.mtimeNs);} catch(error) {if(error instanceof Stop) throw error;}
      // Answers and dismissals settle without moving the line revision. Only this validated, fresh gate may wake the watch for them.
      const questions=JSON.stringify(gate.asks||[]);
      if(judged!==gate.line_revision||heardStamp!==stamp||questionsStamp!==questions||answered) {
        judged=gate.line_revision;heardStamp=stamp;questionsStamp=questions;const fresh=news(root,gate),now=fresh.slice(0,NEWS_LIMIT);
        for(const act of now) say('new · '+act.line);
        if(fresh.length>now.length) say('new · and '+(fresh.length-now.length)+' more of his that this run did not print. Start the watch again and it prints them.');
        if(now.length) {heardAs(root,gate,now);return EXIT.ok;}
        // Nothing new for this watch, yet another tsdpl command on this folder printed owner news while it ran: status, notes, wait, asks and reopen remember
        // what they print in the same heard folder, so a plain status run by anyone took an approval from under the watch, which then stayed quiet (one commercial's
        // fourth, 2026-10-15). It wakes the session instead.
        const elsewhere=printedElsewhere(root,gate.project_id,started).slice(0,NEWS_LIMIT);
        if(elsewhere.length) {for(const item of elsewhere) say('seen elsewhere · '+item.line);return EXIT.ok;}
      }
      if(answered) return EXIT.ok;
      if(told!=='watching') {told='watching';aside('watching · '+plain(gate.project_id)+' · gate revision '+gate.line_revision+' · nothing new from the owner yet');}
    }
    if(Date.now()>=deadline) {say('timed out · '+(seen.problem?seen.problem+' Start the watch again: it waits for the relay.':'nothing new from the owner in '+Math.round(limit/1000)+' s · gate revision '+seen.file.line_revision+' · start the watch again'));return EXIT.no_gate;}
    await sleep(Math.min(poll,Math.max(1,deadline-Date.now())));
  }
}

// REOPEN ON THE OWNER'S WORD. When he asks in this session's own chat for a change that touches files on the page, the session sends those steps back in his
// exact words and gets on with the retake. He taps nothing. The tool writes one request into the folder and the relay carries it. The Site records a request
// for changes on the current version of each step, marked as relayed by the session, which approves nothing and which one tap of his undoes.
// Refused here, before anything is written: the full cut, a step this commercial does not have, a step where no file stands (it is open already), any step
// while the full cut reads approved, a step whose current file is this folder's own offer still waiting on him (withdraw it), and a gate that is stale or not at review.
const REOPEN_WAIT_MS=90000,REOPEN_STALE_MS=600000,REOPEN_NAME=/^reopen-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/,ANSWER_NAME=/^reopen-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.answer\.json$/,OUTCOMES=['reopened','already_open','refused'];
const requestNames=root=>{try {return namesIn(inside(root,'requests')).slice(0,2000);} catch(error) {if(error instanceof Stop) throw error;return [];}};
// The reopen requests of this commercial that are still in the folder, oldest first. The relay removes each one it has answered.
function reopensIn(root,project) {
  return requestNames(root).flatMap(name=>{
    const match=REOPEN_NAME.exec(name);if(!match) return [];
    try {const body=readJson(inside(root,'requests',name));return isObj(body)&&body.format==='tsdpl-request.v1'&&body.kind==='reopen'&&body.request_id===match[1]&&body.project_id===project&&Array.isArray(body.steps)&&body.steps.every(step=>typeof step==='string')&&typeof body.his_words==='string'&&Number.isFinite(Date.parse(String(body.created_at)))?[body]:[];}
    catch(error) {if(error instanceof Stop) throw error;return [];}
  }).sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at));
}
// An answer file reads as one when it names its own request and gives each step one of the three outcomes with a reason. The relay answers a request it
// could not read a step from with no step at all, and every step asked is then said as not reopened.
function readAnswer(root,name,project,folder='requests') {
  const match=ANSWER_NAME.exec(name);if(!match) return null;
  try {const body=readJson(inside(root,folder,name));return isObj(body)&&body.format===REOPEN_ANSWER_FORMAT&&body.request_id===match[1]&&Array.isArray(body.steps)&&body.steps.length<=REOPEN_LIMITS.steps&&body.steps.every(item=>isObj(item)&&typeof item.step==='string'&&OUTCOMES.includes(item.outcome)&&typeof item.reason==='string'&&(!Object.hasOwn(item,'saved')||(item.outcome==='reopened'&&readReopenSaved(item.saved,project)!==null)))?body:null;}
  catch(error) {if(error instanceof Stop) throw error;return null;}
}
const answersIn=(root,project)=>requestNames(root).flatMap(name=>{const body=readAnswer(root,name,project);return body?[{name,body}]:[];});
// One line per step, in the words of the answer. Every word in it came through a file, so it is printed as plain text.
const answerLines=(body,note=()=>'')=>body.steps.map(item=>(item.outcome==='reopened'?'reopened':item.outcome==='already_open'?'already open':'not reopened')+' · '+plain(item.step)+(item.reason?' · '+plain(item.reason):'')+(item.outcome==='refused'?'':note(item.step)));
// What status says of this folder's reopen requests, with a usable gate or without one: each request the relay has not answered, and each answer that
// nobody was waiting for any more. An answer is printed once and then kept in the archive folder. A look prints it and leaves it where it is.
function reopenLines(root,project,look) {
  for(const asked of reopensIn(root,project)) say('pending · reopen · '+asked.steps.map(plain).join(', ')+' · request '+plain(asked.request_id)+' · written '+since(asked.created_at)+' s ago and waiting for the relay'+(Date.now()-Date.parse(asked.created_at)>REOPEN_STALE_MS?' · older than ten minutes: the relay answers it from what the Site saved, or as too old when the Site saved nothing. Wait for that answer, then run tsdpl reopen again if he still wants the change':''));
  reopenAnswers(root,project,look);
}
// Remember the saved identity before archiving its answer, even with no gate or with a gate that already carries his Undo.
function rememberReopen(root,project,answer) {
  for(const item of answer.steps) {
    const saved=item.outcome==='reopened'?readReopenSaved(item.saved,project):null;if(!saved) continue;
    const key=digest(project,item.step,saved.version_id,'changes_requested',saved.at,saved.scopes,saved.note);
    if(fs.existsSync(inside(root,'heard','undone-'+key+'.json'))) continue;
    leave(root,'heard','relayed-'+key+'.json',{format:HEARD_FORMAT,project_id:project,kind:'said',at:new Date().toISOString(),step:item.step,steps:[item.step],words:saved.note,version_id:saved.version_id,revision:saved.revision});
  }
}
function reopenAnswers(root,project,look=false) {
  const answers=answersIn(root,project);
  for(const answer of answers) {
    if(!look) rememberReopen(root,project,answer.body);
    for(const line of answerLines(answer.body)) say('reopen · '+line);
    if(!look) shelve(root,answer.name);
  }
  return answers.length;
}
// An answer that was printed is kept in the archive folder, out of the relay's way.
function shelve(root,name) {try {fs.mkdirSync(inside(root,'archive'),{recursive:true});renameOver(inside(root,'requests',name),inside(root,'archive',name));} catch(error) {if(error instanceof Stop) throw error;}}
// His words from a file the session wrote with its own file tool: one line of text, read as it stands. The shell never sees it, so a dollar sign, a backtick,
// a quotation mark or an apostrophe in what he typed reaches the request unchanged. One line break at the end of the file is not part of his words.
function wordsFrom(file) {
  const no=()=>usage('--his-words-file names a file that holds his words and nothing else: one line of plain text, at most 4000 bytes. Write the sentence he typed into a file and give its path.');
  // Read through one handle into a buffer of fixed size, so no more than that is ever taken in, whatever the file has become since it was looked at.
  let handle=null;
  try {
    if(!fs.lstatSync(file).isFile()) throw no();
    handle=fs.openSync(file,'r');const held=Buffer.alloc(4001),size=fs.readSync(handle,held,0,held.length,0);if(size>4000) throw no();
    return new TextDecoder('utf-8',{fatal:true}).decode(held.subarray(0,size)).replace(/\r?\n$/,'');
  } catch {throw no();} finally {if(handle!==null) fs.closeSync(handle);}
}
// THE SHOT LIST ON HIS WORD. One request a session writes when the owner asks, in its own chat, to add, remove or rename shots. It is
// checked here against the gate first, so nothing the Site would refuse is written, then carried by the relay like a reopen, and answered in writing.
const PLAN_WAIT_MS=90000,PLAN_STALE_MS=600000,PLAN_NAME=/^plan-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/,PLAN_ANSWER_NAME=/^plan-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.answer\.json$/;
// pl-release.lock is the producers' stop while a release goes out (default ~/.tsdpl/pl-release.lock). TSDPL_RELEASE_LOCK names it where it lives elsewhere.
const WRITES=new Set(['check','offer','reopen','plan','card','withdraw','ask','account','voice-batch','voice-authorize','supersede','restore','act']);
const releaseLock=()=>process.env.TSDPL_RELEASE_LOCK||(process.env.HOME?path.join(process.env.HOME,'.tsdpl','pl-release.lock'):null);
function plansIn(root,project) {
  return requestNames(root).flatMap(name=>{
    const match=PLAN_NAME.exec(name);if(!match) return [];
    try {const body=readJson(inside(root,'requests',name));return isObj(body)&&body.format===planRules.PLAN_FORMAT&&body.kind==='plan'&&body.request_id===match[1]&&body.project_id===project&&Array.isArray(body.ops)&&typeof body.his_words==='string'&&typeof body.created_at==='string'?[body]:[];}
    catch(error) {if(error instanceof Stop) throw error;return [];}
  }).sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at));
}
function readPlanAnswer(root,name,folder='requests') {
  const match=PLAN_ANSWER_NAME.exec(name);if(!match||!planRules) return null;
  try {const body=readJson(inside(root,folder,name));return isObj(body)&&body.format===planRules.PLAN_ANSWER_FORMAT&&body.request_id===match[1]&&typeof body.changed==='boolean'&&Array.isArray(body.ops)&&body.ops.length<=planRules.PLAN_LIMITS.ops&&body.ops.every(item=>isObj(item)&&typeof item.shot_id==='string'&&typeof item.op==='string'&&(item.outcome==='done'||item.outcome==='refused')&&typeof item.reason==='string')?body:null;}
  catch(error) {if(error instanceof Stop) throw error;return null;}
}
// One line per change, then what it set aside and what waits on him again. Every word came through a file, so it is printed as plain text.
function planAnswerLines(body) {
  const lines=[(body.changed?'changed · shot list'+(Number.isSafeInteger(body.plan_version)?' · plan '+body.plan_version:''):'not changed · shot list · nothing was changed')];
  for(const item of body.ops) lines.push((item.outcome==='done'?'done':'refused')+' · '+plain(item.op)+' · '+plain(item.shot_id)+(item.reason?' · '+plain(item.reason):''));
  for(const gone of Array.isArray(body.set_aside)?body.set_aside.filter(isObj):[]) {
    const steps=(Array.isArray(gone.steps)?gone.steps.filter(isObj):[]).map(st=>plain(st.step)+' '+(Number.isSafeInteger(st.version)?'v'+st.version+' '+plain(st.state):'empty')+(st.paid===true?' (paid)':''));
    lines.push('set aside · '+plain(gone.shot_id)+(steps.length?' · '+steps.join(', '):'')+' · its files stay in history');
  }
  for(const title of Array.isArray(body.waits_again)?body.waits_again.filter(t=>typeof t==='string'):[]) lines.push('waits again · '+plain(title)+' · it read approved and now waits on him');
  if(body.changed) lines.push('relayed from chat · he can undo it with one tap on the review page · it approves nothing and is no pass');
  return lines;
}
// The approvals a change to the shot list would set waiting, read off the gate: the steps that stand on the plan itself (the scene, the animatic, the draft cut
// and the full cut) while it changes, the draft cut and the full cut whose list of clips changes, and every approved step that waits on one of those. An insert
// keeps the plan, so only the two cuts are touched by it. A removed shot's own steps are set aside, which is said apart.
function resetBy(gate,ops) {
  const gone=new Set(ops.filter(op=>op.op==='remove').map(op=>op.shot_id)),roots=new Set(planRules.keepsPlan?.(ops)?['draft_cut','final']:['scene','animatic','draft_cut','final']),waiting=new Set();
  for(const step of gate.steps) if(step.state==='approved'&&roots.has(step.role)) waiting.add(step.id);
  for(let grew=true;grew;) {grew=false;for(const step of gate.steps) if(step.state==='approved'&&!waiting.has(step.id)&&step.depends_on.some(id=>waiting.has(id))) {waiting.add(step.id);grew=true;}}
  return gate.steps.filter(step=>waiting.has(step.id)&&!gone.has(step.shot_id));
}
function planLines(root,project) {
  if(!planRules) return;
  for(const asked of plansIn(root,project)) say('pending · plan · '+asked.ops.filter(isObj).map(op=>plain(op.op)+' '+plain(op.shot_id)).join(', ')+' · request '+plain(asked.request_id)+' · written '+since(asked.created_at)+' s ago · the relay has not carried it yet');
  for(const name of requestNames(root)) {const body=readPlanAnswer(root,name);if(!body) continue;for(const line of planAnswerLines(body)) say('plan · '+line);shelve(root,name);}
}
async function plan({flags,positionals}) {
  if(!planRules) throw usage('This checkout cannot change the shot list. Run the tool from the checkout of the release that carries tsdpl plan.');
  const root=safeDir(flags.dir),project=projectOf(flags),[change,...shots]=positionals,limit=seconds(flags.timeout,PLAN_WAIT_MS,'timeout'),poll=seconds(flags.poll,1000,'poll');
  if(!['add','insert','remove','rename'].includes(change)) throw usage('plan takes add, insert, remove or rename first.');
  if(change==='insert'&&!planRules.keepsPlan) throw usage('This checkout cannot insert a shot. Run the tool from the checkout of the release that carries tsdpl plan insert.');
  for(const shot of shots) if(!planRules.SHOT_ID.test(shot)) throw usage('A shot id is letters, digits and hyphens, up to 100: '+plain(shot).slice(0,100)+' is not one.');
  if(new Set(shots).size!==shots.length) throw usage('plan names each shot once.');
  if(change!=='remove'&&shots.length!==1) throw usage('plan '+change+' changes one shot at a time.');
  if(change==='remove'&&(flags.title!==undefined||flags.after!==undefined||flags.first)) throw usage('plan remove takes no --title, --after or --first.');
  if(change==='rename'&&(flags.after!==undefined||flags.first)) throw usage('plan rename takes no --after or --first.');
  if(change!=='remove') {const fault=planRules.titleProblem(flags.title);if(fault) throw usage('--title is the shot\'s name as he would read it: '+fault+'.');}
  if(change==='add'&&(flags.after===undefined)===!flags.first) throw usage('plan add puts the shot after another with --after <shot id>, or first with --first.');
  if(change==='insert'&&(flags.after===undefined||flags.first)) throw usage('plan insert puts the shot inside the cut right after another: name that shot with --after <shot id>.');
  if(change==='insert'&&flags['confirm-reset']) throw usage('plan insert sets no approval waiting, so it takes no --confirm-reset.');
  if(flags.after!==undefined&&!planRules.SHOT_ID.test(flags.after)) throw usage('--after names a shot by its id.');
  if(flags['his-words']!==undefined&&flags['his-words-file']!==undefined) throw usage('Give his words once: with --his-words or with --his-words-file.');
  const words=flags['his-words-file']===undefined?flags['his-words']:wordsFrom(flags['his-words-file']),fault=wordsProblem(words);
  if(fault) throw usage('--his-words is what he said in your chat, in his exact words: '+REOPEN_LIMITS.words_min+' to '+REOPEN_LIMITS.words_max+' characters on one line, with no space at either end, no markup, and nothing shaped like a web address, a path or a credential. Here: '+fault+'. Quote the sentence that asks for the change.');
  let said_at=new Date().toISOString();
  if(flags['said-at']!==undefined) {
    if(!STAMP.test(flags['said-at'])||!Number.isFinite(Date.parse(flags['said-at']))) throw usage('--said-at is when he said it, as an ISO time with its zone, for example 2026-10-08T19:10:00-04:00. Leave it out when he said it just now.');
    if(Date.parse(flags['said-at'])>Date.now()+60000) throw usage('--said-at is in the future. Give the time he said it, or leave it out when he said it just now.');
    said_at=new Date(Date.parse(flags['said-at'])).toISOString();
  }
  const ops=change==='add'?[{op:'add',shot_id:shots[0],title:flags.title,after:flags.first?null:flags.after}]:change==='insert'?[{op:'insert',shot_id:shots[0],title:flags.title,after:flags.after}]:change==='rename'?[{op:'rename',shot_id:shots[0],title:flags.title}]:shots.map(shot=>({op:'remove',shot_id:shot}));
  const lock=releaseLock();if(lock&&fs.existsSync(lock)) {say('not changed · a release is going out (pl-release.lock is held). Nothing was written. Run this again once the lock is gone.');return EXIT.refused;}
  const seen=usable(await loadGate(root),project);
  if(seen.problem) {say(seen.problem);return seen.code;}
  const gate=seen.file,refused=[],onList=new Set(gate.steps.filter(s=>s.role==='reference'&&s.shot_id).map(s=>s.shot_id));
  if(gate.stage!=='review') {say('not changed · this commercial reads as '+plain(gate.stage)+', and the shot list is changed this way only at review. Nothing was written.');return EXIT.refused;}
  if(gate.steps.find(s=>s.role==='final')?.state==='approved') {say('not changed · the full cut is approved and rests on the whole shot list. He changes it himself, in Settings. Nothing was written.');return EXIT.refused;}
  for(const op of ops) {
    if(op.op==='add'||op.op==='insert') {if(onList.has(op.shot_id)) refused.push(op.shot_id+' · a shot with this id is already on the list');if(op.after!==null&&!onList.has(op.after)) refused.push(op.shot_id+' · there is no shot '+op.after+' on the list to put it '+(op.op==='insert'?'inside':'after'));continue;}
    if(!onList.has(op.shot_id)) {refused.push(op.shot_id+' · there is no shot with this id on the list. tsdpl status prints every step');continue;}
    if(op.op==='remove') for(const step of [op.shot_id+':frame',op.shot_id+':reference',op.shot_id+':clip'].filter(id=>gate.steps.some(s=>s.id===id))) {
      if(readPasses(root,step)!==null) refused.push(op.shot_id+' · this folder still holds a pass at '+step+'. Offer the file that job made, or run tsdpl release '+step+', first');
      if(onItsWay(root,step,gate)) refused.push(op.shot_id+' · a file of this folder is on its way to '+step+'. Take it back with tsdpl withdraw '+step+' first');
    }
  }
  if(change==='remove'&&ops.length>=onList.size) refused.push('the last shot is never taken off the list');
  if(refused.length) {for(const line of refused) say('not changed · '+line);say('nothing was written · the request is all or nothing');return EXIT.refused;}
  // What it would set waiting, read off the gate before anything is written. The Site works it out again on the line itself and refuses the same way.
  const waits=resetBy(gate,ops);
  if(waits.length&&!flags['confirm-reset']) {say('not changed · '+planRules.resetWords(waits.map(step=>plain(step.title))));say('nothing was written · run it again with --confirm-reset only when he wants those approvals waiting again');return EXIT.refused;}
  const confirm=!!flags['confirm-reset'];
  // Asked again before the relay has answered: the request already in the folder is the one waited on, and no second one is written.
  const same=plansIn(root,project).find(asked=>asked.his_words===words&&JSON.stringify(asked.ops)===JSON.stringify(ops)&&(asked.confirm_reset===true)===confirm&&Date.now()-Date.parse(asked.created_at)<=PLAN_STALE_MS);
  let id=same?.request_id;
  if(!id) {
    id=randomUUID();const label=sessionLabel(root),request={format:planRules.PLAN_FORMAT,kind:'plan',request_id:id,project_id:gate.project_id,ops,his_words:words,said_at,created_at:new Date().toISOString(),session:plain(label)===label&&!unsafeText(label,60)&&!marked(label)?label:'session',...(confirm?{confirm_reset:true}:{})};
    fs.mkdirSync(inside(root,'tmp'),{recursive:true});fs.mkdirSync(inside(root,'requests'),{recursive:true});
    const temporary=inside(root,'tmp',id+'.json');fs.writeFileSync(temporary,JSON.stringify(request,null,2)+'\n',{flag:'wx'});renameOver(temporary,inside(root,'requests','plan-'+id+'.json'));
  }
  process.stderr.write('waiting · plan '+change+' '+shots.join(', ')+' · request '+id+(same?' was already in the folder':' written')+' · waiting for the relay to carry it\n');
  const name='plan-'+id+'.answer.json',deadline=Date.now()+limit;let answer=null;
  for(;;) {
    answer=readPlanAnswer(root,name)||readPlanAnswer(root,name,'archive');
    if(answer||Date.now()>=deadline) break;
    await sleep(Math.min(poll,Math.max(1,deadline-Date.now())));
  }
  if(!answer) {say('no answer · plan '+change+' '+shots.join(', ')+' · the relay has not answered in '+Math.round(limit/1000)+' s · request '+id+' stays in the folder for ten minutes and the relay carries it when it runs · tsdpl status shows it as pending · check that the relay window is open and awake');return EXIT.no_gate;}
  for(const line of planAnswerLines(answer)) say(line);
  shelve(root,name);
  return answer.changed?EXIT.ok:EXIT.refused;
}
async function reopen({flags,positionals}) {
  const root=safeDir(flags.dir),project=projectOf(flags),steps=positionals.map(stepOf),limit=seconds(flags.timeout,REOPEN_WAIT_MS,'timeout'),poll=seconds(flags.poll,1000,'poll');
  if(new Set(steps).size!==steps.length) throw usage('reopen names each step once.');
  if(flags['his-words']!==undefined&&flags['his-words-file']!==undefined) throw usage('Give his words once: with --his-words or with --his-words-file.');
  const words=flags['his-words-file']===undefined?flags['his-words']:wordsFrom(flags['his-words-file']),fault=wordsProblem(words);
  if(fault) throw usage('--his-words is what he said in your chat, in his exact words: '+REOPEN_LIMITS.words_min+' to '+REOPEN_LIMITS.words_max+' characters on one line, with no space at either end, no markup, and nothing shaped like a web address, a path or a credential. Here: '+fault+'. Quote the sentence that asks for the change.');
  let said_at=new Date().toISOString();
  if(flags['said-at']!==undefined) {
    if(!STAMP.test(flags['said-at'])||!Number.isFinite(Date.parse(flags['said-at']))) throw usage('--said-at is when he said it, as an ISO time with its zone, for example 2026-10-08T19:10:00-04:00. Leave it out when he said it just now.');
    if(Date.parse(flags['said-at'])>Date.now()+60000) throw usage('--said-at is in the future. Give the time he said it, or leave it out when he said it just now.');
    said_at=new Date(Date.parse(flags['said-at'])).toISOString();
  }
  const seen=usable(await loadGate(root),project);
  if(seen.problem) {say(seen.problem);return seen.code;}
  const gate=seen.file,refused=[],cut=gate.steps.find(s=>s.role==='final');
  if(gate.stage!=='review') {say('not reopened · this commercial reads as '+plain(gate.stage)+', and a step is reopened only at review. Nothing was written.');return EXIT.refused;}
  for(const step of steps) {
    const target=gate.steps.find(s=>s.id===step);
    if(step==='final') {refused.push(step+' · the full cut is never reopened this way. He requests changes on it himself, on the page');continue;}
    if(!target) {refused.push(step+' · this commercial has no step with that id. tsdpl status prints every step');continue;}
    if(!target.current) {refused.push(step+' · no file stands at this step, so it is open already and there is nothing to send back. Run tsdpl check '+step+' for the job');continue;}
    // A full cut he approved rests on every step beneath it, and the Site refuses each of them while it reads approved. Said here, before a request is spent on it.
    if(cut?.state==='approved') {refused.push(step+' · the full cut is approved and rests on this step. He sends it back himself, on the page');continue;}
    // A file of this folder's own that he has not decided on is taken back by the session itself. Sending it back in his name would say he had looked at it.
    const mine=packetsFor(root,step).some(item=>item.sha256===target.current.sha256&&reply(root,step,item,...RECEIPT)?.version_id===target.current.version_id);
    if(onItsWay(root,step,gate)||(mine&&outcome(target,gate)==='waiting')) refused.push(step+' · the file there is this folder\'s own offer and it still waits on him. Take it back with tsdpl withdraw '+step+', then offer the new file');
  }
  if(refused.length) {for(const line of refused) say('not reopened · '+line);say('nothing was written · '+(refused.length===steps.length?'no step named can be reopened':'run this again with the steps that can be reopened'));return EXIT.refused;}
  // Asked again before the relay has answered: the request already in the folder is the one waited on, and no second one is written.
  const same=reopensIn(root,project).find(asked=>asked.his_words===words&&asked.steps.length===steps.length&&steps.every(step=>asked.steps.includes(step))&&Date.now()-Date.parse(asked.created_at)<=REOPEN_STALE_MS);
  let id=same?.request_id;
  if(!id) {
    id=randomUUID();const label=sessionLabel(root),request={format:'tsdpl-request.v1',kind:'reopen',request_id:id,project_id:gate.project_id,steps,his_words:words,said_at,created_at:new Date().toISOString(),session:plain(label)===label&&!unsafeText(label,60)&&!marked(label)?label:'session'};
    // Written whole and renamed into place, so the relay never reads half a request.
    fs.mkdirSync(inside(root,'tmp'),{recursive:true});fs.mkdirSync(inside(root,'requests'),{recursive:true});
    const temporary=inside(root,'tmp',id+'.json');fs.writeFileSync(temporary,JSON.stringify(request,null,2)+'\n',{flag:'wx'});renameOver(temporary,inside(root,'requests','reopen-'+id+'.json'));
  }
  process.stderr.write('waiting · reopen '+steps.join(', ')+' · request '+id+(same?' was already in the folder':' written')+' · waiting for the relay to carry it\n');
  const name='reopen-'+id+'.answer.json',deadline=Date.now()+limit;let answer=null;
  for(;;) {
    answer=readAnswer(root,name,project)||readAnswer(root,name,project,'archive');
    if(answer||Date.now()>=deadline) break;
    await sleep(Math.min(poll,Math.max(1,deadline-Date.now())));
  }
  if(!answer) {
    const stray=fs.existsSync(inside(root,'requests',name));
    say('no answer · reopen '+steps.join(', ')+' · '+(stray?'the relay left an answer file that cannot be read as an answer to this request':'the relay has not answered in '+Math.round(limit/1000)+' s')+' · request '+id+' stays in the folder for ten minutes and the relay carries it when it runs · tsdpl status shows it as pending · check that the relay window is open and awake');
    return EXIT.no_gate;
  }
  // What still stands in the way of the retake is said with the step: a reopen is no pass, and it lifts no hold and no cap.
  const stands=step=>{const target=gate.steps.find(s=>s.id===step);return ' · the retake needs its own tsdpl check'+(target?.held?' · this step is ON HOLD and the hold still stands':'')+(target?.capped?' · a spending cap covers this step and still counts':'');};
  rememberReopen(root,project,answer);
  // Older receipts have no saved identity. Remember only a matching relayed decision actually present in their usable gate; absence proves nothing.
  // Nothing is reported as read on the strength of this record alone. New receipts use their own exact identity above.
  const sent=answer.steps.filter(item=>item.outcome==='reopened'&&!item.saved).map(item=>item.step),after=sent.length?usable(await loadGate(root),project):null;
  if(after&&!after.problem) for(const act of actsIn(after.file)) if(act.kind==='said'&&act.decision.relayed===true&&act.decision.note===words&&sent.includes(act.step)) for(const kept of act.also) leave(root,'heard',kept+'.json',{format:HEARD_FORMAT,project_id:after.file.project_id,kind:act.kind,at:new Date().toISOString(),step:act.step,...act.keep});
  for(const line of answerLines(answer,stands)) say(line);
  for(const step of steps) if(!answer.steps.some(item=>item.step===step)) say('not reopened · '+step+' · the answer does not name this step');
  shelve(root,name);
  return steps.every(step=>answer.steps.some(item=>item.step===step&&item.outcome!=='refused'))?EXIT.ok:EXIT.refused;
}

// A SUPERSEDED FILE AND A RESTORED APPROVAL. Each is one request written whole for the relay, read by the shared rule first so nothing the relay
// or the Site would refuse is written, and answered in writing beside it. One already in the folder and not answered is the one waited on.
const RELAYED_WAIT_MS=90000,RELAYED_STALE_MS=600000,RELAYED_NAME=/^(supersede|restore)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/;
function relayedIn(root,project,kind) {
  return requestNames(root).flatMap(name=>{
    const match=RELAYED_NAME.exec(name);if(!match||match[1]!==kind) return [];
    try {const body=readJson(inside(root,'requests',name));return 'request' in relayedRules.readRelayedRequest(body,kind,match[2],project)?[body]:[];}
    catch(error) {if(error instanceof Stop) throw error;return [];}
  }).sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at));
}
function readRelayedAnswerFile(root,kind,id,folder='requests') {
  try {return relayedRules.readRelayedAnswer(readJson(inside(root,folder,kind+'-'+id+'.answer.json')),kind,id);} catch(error) {if(error instanceof Stop) throw error;return null;}
}
// Written whole and renamed into place, then waited on for its answer. Returns the answer, or null when the relay has not answered in time.
async function carried(root,kind,body,same,limit,poll,what) {
  let id=same?.request_id;
  if(!id) {
    id=randomUUID();const label=sessionLabel(root),request={format:relayedRules.RELAYED_FORMAT,kind,request_id:id,...body,created_at:new Date().toISOString(),session:plain(label)===label&&!unsafeText(label,60)&&!marked(label)?label:'session'};
    const read=relayedRules.readRelayedRequest(request,kind,id,body.project_id);if('refuse' in read) throw usage(read.refuse+'.');
    fs.mkdirSync(inside(root,'tmp'),{recursive:true});fs.mkdirSync(inside(root,'requests'),{recursive:true});
    const temporary=inside(root,'tmp',id+'.json');fs.writeFileSync(temporary,JSON.stringify(request,null,2)+'\n',{flag:'wx'});renameOver(temporary,inside(root,'requests',kind+'-'+id+'.json'));
  }
  process.stderr.write('waiting · '+what+' · request '+id+(same?' was already in the folder':' written')+' · waiting for the relay to carry it\n');
  const deadline=Date.now()+limit;
  for(;;) {
    const answer=readRelayedAnswerFile(root,kind,id)||readRelayedAnswerFile(root,kind,id,'archive');
    if(answer) {shelve(root,kind+'-'+id+'.answer.json');return {id,answer};}
    if(Date.now()>=deadline) return {id,answer:null};
    await sleep(Math.min(poll,Math.max(1,deadline-Date.now())));
  }
}
const noAnswer=(what,id,limit)=>'no answer · '+what+' · the relay has not answered in '+Math.round(limit/1000)+' s · request '+id+' stays in the folder for ten minutes and the relay carries it when it runs · tsdpl status shows it as pending · check that the relay is running';
async function supersede({flags,positionals}) {
  if(!relayedRules) throw usage('This checkout cannot record a superseded file. Run the tool from the checkout of the release that carries tsdpl supersede.');
  const root=safeDir(flags.dir),project=projectOf(flags),step=stepOf(positionals[0]),limit=seconds(flags.timeout,RELAYED_WAIT_MS,'timeout'),poll=seconds(flags.poll,1000,'poll');
  const jobFlags=['job','provider','account','model','cost','submitted-at'],missing=jobFlags.filter(flag=>flags[flag]===undefined);
  if(missing.length) throw usage('supersede records the paid job that made the file: give '+jobFlags.map(flag=>'--'+flag).join(', ')+', as an offer of it would.');
  if(flags.file===undefined) throw usage('supersede takes --file: the file the job made. Its SHA-256 is recorded; the file is not uploaded.');
  const reason=flags.reason===undefined?'':flags.reason.trim();
  const unit=flags.unit||(flags.provider==='higgsfield'?'HF':null);if(!unit) throw usage('Name the credit unit with --unit, for example --unit ELEVENLABS. Credits of different providers are never added together.');
  const file=regular(flags.file,'The file the job made'),name=path.basename(file),size=fs.statSync(file).size;
  if(!size||size>LIMIT) throw usage('The file the job made is empty or over 100 MB.');
  const job={provider:flags.provider,account_ref:flags.account.trim(),job_id:flags.job,model:flags.model.trim(),submitted_at:submitted(flags['submitted-at']),charge:amount(flags.cost,unitOf(unit),'cost')};
  const {sha256}=await hashFile(file),read=relayedRules.readSuperseded(step,job,{name,sha256,size},reason);
  if('problem' in read) throw usage(read.problem.replace(/^reason: /,'--reason is why the file is not offered: ')+'.');
  const seen=usable(await loadGate(root),project);
  if(seen.problem) {say(seen.problem);return seen.code;}
  const gate=seen.file,target=gate.steps.find(s=>s.id===step);
  if(gate.stage!=='review') {say('not recorded · this commercial reads as '+plain(gate.stage)+', and a file is recorded this way only at review. Nothing was written.');return EXIT.refused;}
  if(!target) {say('not recorded · '+step+' · this commercial has no step with that id. tsdpl status prints every step. Nothing was written.');return EXIT.refused;}
  // The job was bought on a pass of this folder's at this step, and the record marks that pass used by it. A file of this folder on its way there is withdrawn instead.
  const record=readPasses(root,step),open=record&&record.project_id===project?record.passes.filter(pass=>!pass.voided&&!pass.superseded):[];
  if(record===false) {say('not recorded · '+step+' · the record of passes here cannot be read. Nothing was written.');return EXIT.refused;}
  if(!open.length) {say('not recorded · '+step+' · this folder holds no pass at this step, and a paid job is recorded under the pass it was bought on. Nothing was written.');return EXIT.refused;}
  const mine=packetsFor(root,step).find(item=>item.sha256===sha256&&!reply(root,step,item,...REFUSAL));
  if(mine) {say('not recorded · '+step+' · this file was offered from this folder already. Take it back with tsdpl withdraw '+step+' if it should not wait on him; its charge counts on the page. Nothing was written.');return EXIT.refused;}
  const body={project_id:gate.project_id,step,job,file:{name,sha256,size},reason:read.reason};
  const same=relayedIn(root,project,'supersede').find(asked=>asked.step===step&&asked.job.job_id===job.job_id&&asked.file.sha256===sha256&&Date.now()-Date.parse(asked.created_at)<=RELAYED_STALE_MS);
  const {id,answer}=await carried(root,'supersede',body,same,limit,poll,'supersede '+step+' · job '+job.job_id);
  if(!answer) {say(noAnswer('supersede '+step,id,limit));return EXIT.no_gate;}
  if(answer.outcome!=='recorded') {say('not recorded · '+step+' · '+plain(answer.reason));return EXIT.refused;}
  // The pass is marked used by this job, so it is not counted a second time beside the charge the Site now counts, and no later offer takes it for its own.
  const unlock=await lockPasses(root);
  if(unlock) try {
    const now=readPasses(root,step),pick=now&&now.project_id===project?now.passes.filter(pass=>!pass.voided&&!pass.superseded).at(-1):null;
    if(pick) writePasses(root,step,{...now,passes:now.passes.map(pass=>pass===pick?{...pass,superseded:{job_id:job.job_id,request_id:id,at:new Date().toISOString()}}:pass)});
  } finally {unlock();}
  say('recorded · '+step+' · job '+plain(job.job_id)+' · '+flags.cost+' '+unit+' · '+name+' ('+sha256.slice(0,12)+') · not placed, nothing waits on him · the pass it was bought on is used · "'+read.reason+'"');
  return EXIT.ok;
}
async function restore({flags,positionals}) {
  if(!relayedRules) throw usage('This checkout cannot restore an approval. Run the tool from the checkout of the release that carries tsdpl restore.');
  const root=safeDir(flags.dir),project=projectOf(flags),step=stepOf(positionals[0]),limit=seconds(flags.timeout,RELAYED_WAIT_MS,'timeout'),poll=seconds(flags.poll,1000,'poll');
  if((flags.version===undefined)===(flags.file===undefined)) throw usage('restore names the version he approved: with --version <version id>, or with --file <that file>, read off this folder\'s receipts.');
  if(flags['his-words']!==undefined&&flags['his-words-file']!==undefined) throw usage('Give his words once: with --his-words or with --his-words-file.');
  const words=flags['his-words-file']===undefined?flags['his-words']:wordsFrom(flags['his-words-file']),fault=wordsProblem(words);
  if(fault) throw usage('--his-words is what he said in your chat, in his exact words: '+REOPEN_LIMITS.words_min+' to '+REOPEN_LIMITS.words_max+' characters on one line, with no space at either end, no markup, and nothing shaped like a web address, a path or a credential. Here: '+fault+'. Quote the sentence that asks to keep the file.');
  let said_at=new Date().toISOString();
  if(flags['said-at']!==undefined) {
    if(!STAMP.test(flags['said-at'])||!Number.isFinite(Date.parse(flags['said-at']))) throw usage('--said-at is when he said it, as an ISO time with its zone, for example 2026-10-08T19:10:00-04:00. Leave it out when he said it just now.');
    if(Date.parse(flags['said-at'])>Date.now()+60000) throw usage('--said-at is in the future. Give the time he said it, or leave it out when he said it just now.');
    said_at=new Date(Date.parse(flags['said-at'])).toISOString();
  }
  const role=step.slice(step.indexOf(':')+1);
  if(!relayedRules.RESTORABLE_ROLES.includes(step.includes(':')?role:step)) throw usage('restore is for a clip, the music or the end card. He decides on '+step+' himself.');
  const seen=usable(await loadGate(root),project);
  if(seen.problem) {say(seen.problem);return seen.code;}
  const gate=seen.file,target=gate.steps.find(s=>s.id===step);
  if(gate.stage!=='review') {say('not restored · this commercial reads as '+plain(gate.stage)+', and an approval is restored this way only at review. Nothing was written.');return EXIT.refused;}
  if(!target) {say('not restored · '+step+' · this commercial has no step with that id. tsdpl status prints every step. Nothing was written.');return EXIT.refused;}
  if(gate.steps.find(s=>s.role==='final')?.state==='approved') {say('not restored · '+step+' · the full cut is approved and rests on this step. He sends it back himself, on the page. Nothing was written.');return EXIT.refused;}
  if(onItsWay(root,step,gate)) {say('not restored · '+step+' · a file this folder offered there is still on its way to him. Take it back with tsdpl withdraw '+step+' first. Nothing was written.');return EXIT.refused;}
  // A file is named by the receipt this folder holds for it at this step: the version the relay placed it as.
  let version=flags.version;
  if(version===undefined) {
    const {sha256}=await hashFile(regular(flags.file,'The approved file')),placed=packetsFor(root,step).filter(item=>item.sha256===sha256).map(item=>reply(root,step,item,...RECEIPT)).filter(r=>r&&typeof r.version_id==='string');
    if(!placed.length) {say('not restored · '+step+' · this folder holds no receipt for that file at this step. Name the version with --version <version id>, from its page link. Nothing was written.');return EXIT.refused;}
    version=placed.at(-1).version_id;
  }
  if(!/^[A-Za-z0-9-]{1,120}$/.test(version)) throw usage('--version is a version id, as the page link names it after v=.');
  if(target.state==='approved'&&target.current?.version_id===version) {say('not restored · '+step+' · that version stands approved already. Nothing was written.');return EXIT.refused;}
  const body={project_id:gate.project_id,step,version_id:version,his_words:words,said_at};
  const same=relayedIn(root,project,'restore').find(asked=>asked.step===step&&asked.version_id===version&&asked.his_words===words&&Date.now()-Date.parse(asked.created_at)<=RELAYED_STALE_MS);
  const {id,answer}=await carried(root,'restore',body,same,limit,poll,'restore '+step);
  if(!answer) {say(noAnswer('restore '+step,id,limit));return EXIT.no_gate;}
  if(answer.outcome!=='recorded') {say('not restored · '+step+' · '+plain(answer.reason));return EXIT.refused;}
  const r=answer.result||{},n=v=>Number.isSafeInteger(v)?'v'+v:'a new version';
  say('restored · '+step+' · '+n(r.from_number)+' placed again as '+n(r.number)+' · his own approval of those bytes stands on it, relayed from his words · he can take it back on the page · it is no pass');
  return EXIT.ok;
}
function relayedLines(root,project) {
  if(relayedRules) for(const kind of ['supersede','restore']) for(const asked of relayedIn(root,project,kind)) say('pending · '+kind+' · '+plain(asked.step)+' · request '+plain(asked.request_id)+' · written '+since(asked.created_at)+' s ago · the relay has not carried it yet');
  if(actRules) for(const asked of pendingActs(root,project)) say('pending · act · '+plain(asked.act)+' · request '+plain(asked.id)+' · written '+since(asked.at)+' s ago · the relay has not carried it yet');
}

// AN ACT ON HIS WORD. The producer should not have to open the production line to change settings or menus. One request of kind act holds the act his page would send, his exact words and when he said them. It is read
// here by the same rule the relay and the Site read it by (lib/production-line/acts.ts), so nothing they would refuse is written, carried by the relay under one
// request ID, and answered in writing: done, with what the Site answered, or refused with the reason. Approving, taking an approval back and pairing a computer
// are his alone: no act names them, and a body that carries a decision on a file is refused before anything is written.
const ACT_NAME=/^act-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/;
function pendingActs(root,project) {
  return requestNames(root).flatMap(name=>{
    const match=ACT_NAME.exec(name);if(!match) return [];
    try {const body=readJson(inside(root,'requests',name)),read=actRules.readActFile(body,project,Date.now());return 'request' in read&&read.request.id===match[1]?[body]:[];}
    catch(error) {if(error instanceof Stop) throw error;return [];}
  }).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}
function readActAnswerFile(root,id,folder='requests') {
  try {return actRules.readActAnswer(readJson(inside(root,folder,'act-'+id+'.answer.json')),id);} catch(error) {if(error instanceof Stop) throw error;return null;}
}
function actBody(flags) {
  if((flags.body===undefined)===(flags['body-file']===undefined)) throw usage('act takes the act\'s own fields once: with --body \'<json>\' or with --body-file <file>.');
  let text=flags.body;
  if(text===undefined) {
    const no=()=>usage('--body-file names a file that holds the act\'s fields as one JSON object, at most '+actRules.ACT_LIMITS.body_bytes+' bytes.');
    let handle=null;
    try {
      if(!fs.lstatSync(flags['body-file']).isFile()) throw no();
      handle=fs.openSync(flags['body-file'],'r');const held=Buffer.alloc(actRules.ACT_LIMITS.body_bytes+1),size=fs.readSync(handle,held,0,held.length,0);if(size>actRules.ACT_LIMITS.body_bytes) throw no();
      text=new TextDecoder('utf-8',{fatal:true}).decode(held.subarray(0,size));
    } catch {throw no();} finally {if(handle!==null) fs.closeSync(handle);}
  }
  let body;try {body=JSON.parse(text);} catch {throw usage('--body is the act\'s fields as one JSON object, such as \'{"steps":["S03:clip"],"reason":"Waiting on the client"}\'.');}
  if(!body||typeof body!=='object'||Array.isArray(body)) throw usage('--body is one JSON object of the act\'s fields.');
  return body;
}
async function actCommand({flags,positionals}) {
  if(!actRules) throw usage('This checkout cannot do an act on his word. Run the tool from the checkout of the release that carries tsdpl act.');
  const root=safeDir(flags.dir),project=projectOf(flags),name=positionals[0],limit=seconds(flags.timeout,RELAYED_WAIT_MS,'timeout'),poll=seconds(flags.poll,1000,'poll');
  if(!actRules.isAct(name)) {
    if(['approve','decide','take_back','take_back_approval','revoke_approval','pair','pair_computer','link_pair'].includes(name)) throw usage(name+' is his alone. Approving, taking an approval back and pairing a computer stay on his page; tell him what waits on him and run tsdpl page for the link.');
    throw usage(plain(String(name)).slice(0,40)+' is no act. The acts are: '+Object.keys(actRules.ACTS).join(', ')+'.');
  }
  const body=actBody(flags);
  if(flags['his-words']!==undefined&&flags['his-words-file']!==undefined) throw usage('Give his words once: with --his-words or with --his-words-file.');
  const words=flags['his-words-file']===undefined?flags['his-words']:wordsFrom(flags['his-words-file']),fault=wordsProblem(words);
  if(fault) throw usage('--his-words is what he said in your chat, in his exact words: '+REOPEN_LIMITS.words_min+' to '+REOPEN_LIMITS.words_max+' characters on one line, with no space at either end, no markup, and nothing shaped like a web address, a path or a credential. Here: '+fault+'. Quote the sentence that asks for this.');
  let said_at=new Date().toISOString();
  if(flags['said-at']!==undefined) {
    if(!STAMP.test(flags['said-at'])||!Number.isFinite(Date.parse(flags['said-at']))) throw usage('--said-at is when he said it, as an ISO time with its zone, for example 2026-10-08T19:10:00-04:00. Leave it out when he said it just now.');
    if(Date.parse(flags['said-at'])>Date.now()+60000) throw usage('--said-at is in the future. Give the time he said it, or leave it out when he said it just now.');
    said_at=new Date(Date.parse(flags['said-at'])).toISOString();
  }
  const early=actRules.actFaults({request_id:randomUUID(),act:name,body,his_words:words,said_at},Date.now());if(early.length) throw usage(early.join('. ')+'.');
  const seen=usable(await loadGate(root),project);
  if(seen.problem) {say(seen.problem);return seen.code;}
  const gate=seen.file,what=actRules.actSummary(name,body),sameBody=JSON.stringify(body);
  // The same act with the same words, written within ten minutes and not answered yet, is waited on again rather than written twice.
  const same=pendingActs(root,project).find(asked=>asked.act===name&&JSON.stringify(asked.body)===sameBody&&asked.his_words===words&&Date.now()-Date.parse(asked.at)<=RELAYED_STALE_MS);
  let id=same?.id;
  if(!id) {
    id=randomUUID();const request={format:actRules.ACT_FORMAT,kind:'act',id,at:new Date().toISOString(),project_id:gate.project_id,act:name,body,his_words:words,said_at};
    const read=actRules.readActFile(request,gate.project_id,Date.now());if('refuse' in read) throw usage(read.refuse.join('. ')+'.');
    fs.mkdirSync(inside(root,'tmp'),{recursive:true});fs.mkdirSync(inside(root,'requests'),{recursive:true});
    const temporary=inside(root,'tmp',id+'.json');fs.writeFileSync(temporary,JSON.stringify(request,null,2)+'\n',{flag:'wx'});renameOver(temporary,inside(root,'requests','act-'+id+'.json'));
  }
  process.stderr.write('waiting · act '+name+' · request '+id+(same?' was already in the folder':' written')+' · waiting for the relay to carry it\n');
  const deadline=Date.now()+limit;let answer=null;
  for(;;) {
    answer=readActAnswerFile(root,id)||readActAnswerFile(root,id,'archive');
    if(answer) {shelve(root,'act-'+id+'.answer.json');break;}
    if(Date.now()>=deadline) break;
    await sleep(Math.min(poll,Math.max(1,deadline-Date.now())));
  }
  if(!answer) {say(noAnswer('act '+name,id,limit));return EXIT.no_gate;}
  if(answer.outcome!=='done') {say('not done · '+name+' · '+plain(answer.reason));return EXIT.refused;}
  const undo=actRules.ACTS[name].undo?'he can undo it with one tap on the page':'it has no undo; tell him, and the act that reverses it is his to ask for';
  say('done · '+plain(what)+' · on his words "'+plain(words)+'" · '+undo);
  if(answer.result&&Object.keys(answer.result).length) say('result · '+plain(JSON.stringify(answer.result)).slice(0,600));
  return EXIT.ok;
}

// release: a paid file that was refused at a step that can take no file any more would be counted under the owner's caps for as long as the step stays settled,
// because only an offer clears a count and none can be made there. The session sets it aside with a stated reason, which is kept in a record in the archive
// folder, together with the passes given there. At a step that can still take a file it is refused: offering the file is what clears the count there, and a
// job that was paid for is never dropped from a cap by a word. Nothing is moved or removed, so what was set aside counts again the moment the step opens again.
async function release({flags,positionals}) {
  const root=safeDir(flags.dir),project=projectOf(flags),step=stepOf(positionals[0]),reason=flags.reason===undefined?'':flags.reason.trim();
  if(!reason||reason.length>300||plain(reason)!==reason||unsafeText(reason,300)||marked(reason)) throw usage('release takes --reason: one plain line of at most 300 characters that says why nothing more will be offered there, with no markup, web address, path or credential in it.');
  const seen=usable(await loadGate(root),project);
  if(seen.problem) {say(seen.problem);return seen.code;}
  const gate=seen.file,target=gate.steps.find(s=>s.id===step),twin=twinOf(gate,step),folder=folderOf(step);
  if(twin) {say('not released · '+twinWords(step,twin));return EXIT.refused;}
  if(target&&!settledAt(gate,target)) {say('not released · '+step+' · '+stateOf(target,gate)+' · this step can still take a file. Offer the file the pass was given for, or the refused file again, which clears the count. release is for a step the owner approved another way, marked as not reviewed here or took out of the shot list.');return EXIT.refused;}
  if(onItsWay(root,step,gate)) {say('not released · '+step+' · a file this folder offered there is still on its way to the owner. Run tsdpl wait '+step+' first.');return EXIT.refused;}
  const unlock=await lockPasses(root);
  if(!unlock) {say('not released · '+step+' · a check in this folder is still running, and one command at a time reads and writes the record of passes. Run this again.');return EXIT.refused;}
  try {
    // A record another commercial left in this folder counts under no cap of this one, and is left where it is.
    const found=readPasses(root,step),record=found&&found.project_id!==gate.project_id?null:found,held=packetsFor(root,step).filter(item=>reply(root,step,item,...REFUSAL));
    if(record===null&&!held.length) {say('nothing to release · '+step+' · this folder holds no pass and no refused file there');return EXIT.refused;}
    // What an earlier release at this step already set aside is not written down a second time. A record of passes that could not be read is known by its bytes.
    let mark=null;if(record===false) {try {mark=(await hashFile(passFile(root,step))).sha256;} catch {mark='unreadable';}}
    const prior=releasedAt(root,step,gate.project_id),passes=(record?record.passes:[]).filter(pass=>!prior.passes.has(passIdentity(pass))),refused=held.filter(item=>!prior.packets.has(item.packet.packet_id)),unread=mark!==null&&!prior.unread.has(mark);
    if(!passes.length&&!refused.length&&!unread) {say('nothing to release · '+step+' · what this folder holds there is set aside already');return EXIT.refused;}
    // One record of what was set aside, written whole: the reason, the passes, and each refused packet by its id. Nothing is moved and nothing is removed.
    const id=randomUUID(),kept={format:RELEASE_FORMAT,project_id:gate.project_id,step,reason,at:new Date().toISOString(),gate_revision:gate.line_revision,passes,packets:refused.map(item=>({packet_id:item.packet.packet_id,sha256:item.sha256})),...(unread?{unread:mark}:{})};
    fs.mkdirSync(inside(root,'tmp'),{recursive:true});fs.mkdirSync(inside(root,'archive',folder),{recursive:true});
    const temporary=inside(root,'tmp',id+'.json');fs.writeFileSync(temporary,JSON.stringify(kept,null,2)+'\n',{flag:'wx'});renameOver(temporary,inside(root,'archive',folder,'released-'+id+'.json'));
    const sum=items=>shownAmount({amount_minor:Math.round(items.reduce((total,credits)=>total+credits,0)*1e6),scale:6}),paidFor=item=>{const charge=item.packet.candidate?.job?.charge,known=isObj(charge)&&charge.unit==='HF'?microOf(charge):null;return known===null?0:Number(known)/1e6;};
    const parts=[unread?'a record of passes that could not be read':'',passes.length?passes.length+(passes.length===1?' pass':' passes')+' ('+sum(passes.filter(pass=>pass.unit==='HF').map(pass=>Number(pass.quote)))+' HF)':'',refused.length?refused.length+(refused.length===1?' refused file':' refused files')+' ('+sum(refused.map(paidFor))+' HF)':''].filter(Boolean),many=parts.length>1||passes.length>1||refused.length>1;
    say('released · '+step+' · '+parts.join(' and ')+(many?' are':' is')+' set aside while this step stays settled, and '+(many?'count':'counts')+' again under a cap if the owner takes his approval or his mark there back · "'+reason+'"');
    return EXIT.ok;
  } finally {unlock();}
}

// What one Higgsfield account showed in a balance read this session made just now. The time is the moment this command runs:
// there is no flag for one, so a reading can never be dated by hand. It is a report for the meter. It reserves nothing and opens no work.
async function account({flags}) {
  const root=safeDir(flags.dir),project=projectOf(flags);
  if(flags.account===undefined||flags.credits===undefined) throw usage('account takes --account <account id> and --credits <balance>, as that account showed them just now.');
  // The reading is this commercial's own report, so a folder whose gate file serves another commercial is refused.
  const gate=(await loadGate(root)).gate;
  if(gate&&gate.project_id!==project) throw new Stop(EXIT.refused,'This gate file belongs to another commercial ('+plain(gate.project_id)+').');
  const made=sessionReading({account_id:flags.account,credits:flags.credits,plan:flags.plan,commercial:project},Date.now());
  if(!made.ok) throw usage(made.errors.join('. ')+'.');
  fs.mkdirSync(inside(root,'tmp'),{recursive:true});fs.mkdirSync(inside(root,'accounts'),{recursive:true});
  // Written whole and renamed into place, one file per account, so the relay never reads half a reading.
  const temporary=inside(root,'tmp',randomUUID()+'.json');
  fs.writeFileSync(temporary,readingFileFormat(made.reading),{flag:'wx'});renameOver(temporary,inside(root,readingFileName(made.reading.account_id)));
  say(['account '+made.reading.account_id,formatCredits(made.reading.credits)+' HF'+(made.reading.plan?' on '+made.reading.plan:''),'read at '+made.reading.observed_at,'waiting for the relay to carry it'].join(' · '));
  return EXIT.ok;
}

// THE PAGE TO OPEN FOR HIM. The review
// page of this commercial at the step that waits on him, or at the step named, on its current version. The tool only prints the address: whoever opens it (the
// tsdpl MCP server, or a shell) opens it. It reads this folder only and writes nothing, and names no address of its own: the Site is the one this folder's relay
// placed files on, read from the newest receipt, or --site where no receipt names one yet.
function siteOf(root,given) {
  const fit=value=>{try {const u=new URL(String(value));return u.protocol==='https:'||(u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname))?u.origin:null;} catch {return null;}};
  const site=given===undefined?null:fit(given);if(given!==undefined&&!site) throw usage('--site is the https address of the Production Line, or a loopback address for a local one.');
  let newest=null;
  try {for(const folder of namesIn(inside(root,'outbox'))) for(const item of packetsFor(root,stepOfFolder(folder))) {const r=reply(root,stepOfFolder(folder),item,'RECEIPT.json','tsdpl-receipt.v1'),placed=r&&typeof r.link==='string'?fit(r.link):null;if(placed&&(!newest||String(r.placed_at)>newest.at)) newest={site:placed,at:String(r.placed_at)};}} catch(error) {if(error instanceof Stop) throw error;}
  if(newest) return newest.site;
  if(site) return site;
  throw new Stop(EXIT.refused,'No receipt in this folder names the Production Line yet. Give its address with --site.');
}
async function page({flags}) {
  const root=safeDir(flags.dir),project=projectOf(flags),loaded=await loadGate(root),gate=loaded.file||loaded.gate,steps=Array.isArray(gate?.steps)?gate.steps:[];
  if(gate&&gate.project_id!==project) throw new Stop(EXIT.refused,'This gate file belongs to another commercial ('+plain(gate.project_id)+').');
  let step=null;
  if(flags.step!==undefined) {step=stepOf(flags.step);if(steps.length&&!steps.some(s=>s.id===step)) throw new Stop(EXIT.refused,'This commercial has no step '+plain(step)+'.');}
  else step=steps.find(s=>s.awaiting_decision===true)?.id||null;
  const named=steps.find(s=>s.id===step),version=flags.version!==undefined?(PACKET_ID.test(flags.version)?flags.version:(()=>{throw usage('--version is a version id.');})()):named?.current?.version_id||null;
  const url=siteOf(root,flags.site)+'/production-line?project_id='+encodeURIComponent(project)+(step?'&step='+encodeURIComponent(step):'')+(step&&version?'&v='+encodeURIComponent(version):'');
  say(['page',url,step?plain(named?.title||step)+(named?.current?' v'+named.current.number:''):steps.length?'nothing waits on him, so the page opens on the commercial':'the commercial'].join(' · '));
  return EXIT.ok;
}

async function main(argv) {
  try {
    // Help in any form is exit 2, never 0: exit 0 only ever means that a command passed or was carried out.
    if(!argv.length||argv[0]==='help'||argv.includes('--help')) {process.stderr.write(USAGE+'\n');return EXIT.usage;}
    // The shot card step left the line on 2026-11-04. A card is neither sent nor waited on: one sentence, exit 2, before any folder, gate or lock is read.
    if(argv[0]==='card'||(argv[0]==='wait'&&argv.includes('--card'))) {process.stderr.write('tsdpl: '+NO_SHOT_CARD+'.\n');return EXIT.usage;}
    const parsed=parseArgs(argv);
    // While a release goes out, nothing that writes to the Site or spends is started: the tool stops on pl-release.lock itself, so a warning in a wrapper
    // can never be all that stands between a producer and a release window. Reading commands (review, wait, watch, notes, status, release, asks) still run.
    if(WRITES.has(parsed.command)) {const lock=releaseLock();if(lock&&fs.existsSync(lock)) {process.stderr.write('tsdpl: '+parsed.command+' not started · a release is going out (pl-release.lock is held). Nothing was written or spent. Run it again once the lock is gone.\n');return EXIT.refused;}}
    if(parsed.command==='voice-batch'||parsed.command==='voice-authorize')return await voiceCommand(parsed.command,parsed,{safeDir,projectOf,regular,inside,loadGate,usable,hashFile,voiceOperationSchema,voiceOwnerRequestSchema,limit:VOICE_BATCH_LIMITS.request_bytes,usage,say,EXIT});
    return await {check,card,offer,review,wait,notes,withdraw,status,watch,release,account,reopen,plan,ask,asks,supersede,restore,assembly,page,act:actCommand}[parsed.command](parsed);
  } catch(error) {
    if(error instanceof Stop) {process.stderr.write('tsdpl: '+error.message+'\n');return error.code;}
    process.stderr.write('tsdpl: stopped on a fault and decided nothing. '+plain(error?.message||error)+'\n');return EXIT.fault;
  }
}
const direct=(()=>{try {return !!process.argv[1]&&fs.realpathSync(process.argv[1])===fs.realpathSync(fileURLToPath(import.meta.url));} catch {return false;}})();
if(direct) process.exitCode=await main(process.argv.slice(2));
