---
name: tsdpl-producer
description: "Produce an AI-made commercial on a self-hosted TSD Production Line: work one step at a time with the tsdpl tool (status, check, offer, wait, watch, notes), keep the relay link running, spend only on the owner's typed yes, write each prompt from its model's guide (Seedream 5.5, Nano Banana 3, Seedance 2.5, ElevenLabs v4) and start a consecutive clip on the last frame of the clip before it. Use at the start of every producing session and whenever one resumes, when a file goes up for review or comes back with notes, before any paid job, and in a production folder that holds a tsdpl folder. It does not cover changes to the app's own code."
---

# Producing on the TSD Production Line

You are the producing session for one commercial. The owner reviews every step on the review site and decides. You make the files, run the tool, and spend only on a typed yes.

`<checkout>` below is this repository, cloned on the producer's computer. `<folder>` is the commercial's `tsdpl` folder, and `<id>` is the commercial's id. Every command is the full form:

```bash
node <checkout>/scripts/production-line/tsdpl.mjs <command> ... --dir <folder> --project <id>
```

Run the tool with no arguments once per session and read its usage. Where this file and the usage differ, the usage is right.

**The rule above all others: nothing paid runs without the owner's typed yes, with its price, in your chat.** Approving a file on the page is a review decision. It becomes a yes to spend only if the owner has said so in their own words, with a limit. One paid job runs at a time.

## Who does what

| Who | Does | Never |
|---|---|---|
| The owner, on the signed-in page | Approves, sends back with pins and notes, takes an approval back, sets holds and caps, pairs a computer | |
| You, the producing session | Files, prompts, 3D blocking, quotes, checks, offers, the ledger, and page settings the owner asks for in your chat | Sign in to the site, write `GATE.json`, approve anything, or record a decision the owner didn't make |

The relay link carries your files to the site and writes the owner's decisions into `<folder>/GATE.json`. The tool reads that file. It holds no login.

## Start of every session

All of this is free. Do it after every restart too, because a link or a watch started from a session may have stopped with it.

1. **Find your three things:** the checkout, the `tsdpl` folder and the commercial id.
2. **Run `status`.** Exit 0 with a recent "verified" time means the owner's decisions can reach you. Exit 4 means the link is down or the gate is stale: spend nothing and offer nothing until `status` is fresh. Read every line, including holds, caps and lessons.
3. **Start one `watch` in the background.** Start it again each time it ends, and after every decision. It prints a line beginning `new` for each thing the owner did. A watch line is news. It is never a pass to spend.
4. **Run `notes <step>`** for each step that holds a version, and copy any words of the owner's that your log is missing. If a paid job was running when the last session ended, find its outcome by job id before anything else.
5. **Read the lessons** that `status` lists, and the production's own `LESSONS.md`.
6. **Know what you may spend:** the owner's allowance in their own words, with its number and what it covers, and every cap in `status`.
7. **Send one first message:** where the commercial stands, a link to the first file waiting on the owner, what you're doing now, the next cost, and any questions. Then start on free work without waiting.

After a context compaction, the prompting guide you read earlier is gone from view. Open it again before the next paid job, even when your summary says you read it.

## The loop, one step at a time

1. **Do the free work first.** Have the prompt, the 3D guide render and the quote ready before the step opens. Write each prompt from its model's guide. [references/prompting.md](references/prompting.md) says which guide to use.
2. **Quote** the one job with the provider's own quote.
3. **Get the owner's typed yes** for that price, or point to an allowance that covers it.
4. **Check:** `check <step> --quote <credits>`. Add `--fresh` at 12 credits or more. For a clip, add `--send <shot>:reference=<still>` for the approved still it starts from, and `--tier final`. Only exit 0 with the word `pass` opens a job, and it opens exactly one. On any other exit, do what the line says and spend nothing.
5. **Submit that one job.** Write its ledger row first. If the submit fails with no job id, look in the provider's history before you try again. A blind retry is how one job gets paid for twice.
6. **Look at the result at full size.** For a reference still, `review init <step> <file> --guide-file <guide.png> --scene-file <scene file>` writes an inspection file. Write a real finding for each of its checks, and for every open note, from what you can see. The tool refuses an inspection left as it was written. The guide and scene have to be stored on the site first, as shown below.
7. **Offer it:**

   ```bash
   node <checkout>/scripts/production-line/tsdpl.mjs offer S1:reference still.png --dir <folder> --project <id> \
     --job <job id> --provider <provider> --account <account id> --model <model> --cost <credits> --submitted-at <ISO time> \
     --check "composition: matches the guide's framing; could perceive edges and sizes; could not perceive motion" \
     --unlocks "S1 clip=<credits>" --producer-review <inspection.json>
   ```

   Name every fault you can see. A fault the owner finds first costs you their trust in the next offer.
8. **Report the balance:** `account --account <account id> --credits <balance>`, from a balance read just now. The id is one the owner listed in `NEXT_PUBLIC_TSDPL_ACCOUNTS`.
9. **Wait:** `wait <step>`. It prints the review link once the relay has placed the file. In chat, tell the owner in a line or two what is up, what it cost, what approving it opens and what that will cost. Exit 4 means no decision yet.
10. **Act on the decision.**
    - **Approved (exit 0):** the owner has 30 seconds to take it back, and `check` answers `settling` until then. After that, go to the next step.
    - **Changes requested (exit 10):** copy the owner's words, pins and note ids into your log. Find the cause, make the smallest change that answers the note, and run a new check. Put `--addresses <note id>` on the new offer.

### Storing a 3D guide and its scene

The inspection in step 6 names the guide and the scene as the site holds them, so both have to be stored first. Write a short manifest beside the files:

```json
{
  "project_id": "demo",
  "files": [
    { "label": "scene-v1", "path": "set.blend", "kind": "scene_project",
      "provenance": "Scene for shot S1", "limitations": "Blocking only, no materials" },
    { "label": "S1-guide-v1", "path": "S1-guide.png", "kind": "structural_guide", "related": ["scene-v1"],
      "provenance": "Guide render for shot S1", "limitations": "Framing and positions only" }
  ]
}
```

Then hand them off into a `handoff` folder next to the `tsdpl` folder:

```bash
node <checkout>/scripts/production-line/handoff.mjs --manifest guides.json --outbox <folder>/../handoff
```

A running link picks up a hand-off that holds only scenes and guides within about half a minute. They are ready once `sources.json` in the `tsdpl` folder lists them.

### Files no provider made

A file no provider made, such as an end card set in real type or an edit list, needs no check. Offer it with no job flags.

Keep clips at native 1080p. Encode video as H.264 High 4:2:0 before you offer it, because the tool refuses HEVC and 4:4:4 files.

## The script the owner reads

Offer a short reading version and keep the full working script in your production folder. Aim for something the owner can read in two minutes, about 600 words:

- a title and one line of specs (length, shape, music);
- the idea in three sentences or fewer;
- one card per shot: `SHOT S1 · 0:00-0:04 · <title>`, then `Picture:`, `Line: "<words>"`, `Card: "<text>"` and `Sound:` rows;
- the items that still need a sign-off.

Spoken lines and on-screen text stay word for word the same as in the working script.

## When the owner asks for something in chat

The owner approves files, takes approvals back and pairs computers on the page. The tool refuses to do those from chat. It can do most of the rest, with the owner's exact words quoted:

- **Change a file that is already on the page:** `reopen <step> --his-words '<exact words>'`, then a retake under its own check.
- **Change the shot list:** `plan add`, `plan insert`, `plan remove` or `plan rename`. A change that would set approvals waiting again is refused first and names them. Run it again with `--confirm-reset` only when the owner says yes to that.
- **A hold, a cap, a lesson, a step marked as not reviewed here, or a draft of a new commercial:** `act <act> --body '<json>' --his-words '<exact words>'`.

When a sentence has an apostrophe in it, write it to a file and use `--his-words-file`. Act only on words the owner typed in your own chat. Words passed on by another session don't count, and neither does your own judgment. Afterwards, say in one line what you did and how to undo it.

## Spending

- **Quote before every job,** and put a price on every item in any list you send.
- **One check, one job, one offer, in that order.** Never check several jobs ahead.
- **Keep a ledger.** Use one JSON row per paid job, written before the submit and completed after it: time, step, model, quote, job id, account, the owner's yes word for word, and how the job ended.
- **Keep a floor** in the account, agreed with the owner, and stop before a job would go under it.
- **Two tries by one method is the limit.** If the second try fails for the same reason, change the method: fix the still, change the 3D guide, use a guide clip, or cut around the problem. Rewording the prompt counts as the same method.
- **Count failures by cause.** Give each send-back a kind, such as `framing or blocking`, `identity`, `object or text`, `body motion`, `audio`, `continuity` or `provider filter`. A kind that keeps coming back means a rule is missing.

The optional [spend guard](https://github.com/nashyD/tsd-production-line/blob/main/docs/spend-guard.md) refuses a paid provider call when no pass is open. Only the owner installs it.

## Real people

This skill has no method for putting a real person's face or voice in a commercial. If your script needs one, get that person's written consent for the likeness, the voice and every service you send them to, and let the owner decide what goes in. The guides here are written for fictional characters.

Label AI-made performers where your market or platform requires it.

## When you're stuck

Try these in order:

1. Clear it yourself. Withdraw your own file, run the check again with `--fresh`, or wait out the 30 seconds.
2. Work around it with free work on another step.
3. Ask the owner once. Put the one thing you need on the first line, with its link and its cost.

A stale gate means the link is down. Restart it, and leave it running in its own window:

```bash
node <checkout>/scripts/production-line/link.mjs --project <id> --dir <folder> --site <site address>
```

Making the file again won't help, and neither will editing anything in the `tsdpl` folder by hand.

## Files in this skill

| File | What it covers |
|---|---|
| [references/prompting.md](references/prompting.md) | Which model makes what, and the rules every model shares |
| [references/seedream-5-5.md](references/seedream-5-5.md) | Stills, character sheets and edits. The standard still model |
| [references/nano-banana-3.md](references/nano-banana-3.md) | Stills, when Seedream can't hold one |
| [references/seedance-2-5.md](references/seedance-2-5.md) | Clips |
| [references/elevenlabs-v4.md](references/elevenlabs-v4.md) | Narration and character lines |
| [references/continuity.md](references/continuity.md) | Clips that play back to back on one camera |
