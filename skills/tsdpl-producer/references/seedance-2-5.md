# Seedance 2.5 prompting guide

Seedance 2.5 (`seedance_2_5`, mode `omni_reference`, run through Higgsfield's `generate_video`) turns an approved still into a clip. We paid for nearly every rule here on a real production, and the cost is given where we counted it.

Two things outrank the prompt:

1. **The start frame beats the text.** Paint, wardrobe, props and poses come from the still. If the still is wrong, fix it, get it approved again, then retake with the same prompt.
2. **The model can't do some things at all.** Read the limits table at the end before you price a shot, and plan the route that worked from the start.

For a take that continues the clip before it, read [continuity.md](continuity.md) first.

## Settings

| Parameter | Value |
|---|---|
| `model`, `mode` | `seedance_2_5`, `omni_reference` |
| `start_image` | This shot's approved still |
| `image_references` | Character sheets or prop photos, in upload order |
| `resolution`, `bitrate_mode` | `1080p`, `high` |
| `aspect_ratio` | The commercial's own shape |
| `duration` | Whole seconds, 4 to 12, equal to the seconds named in the prompt |
| `generate_audio` | `true` whenever anyone speaks on camera. `false` for a silent insert |
| `genre`, `speedramp` | auto |
| `multi_shots` | false |
| `declined_preset_id` | The id of any preset the quote suggests, so it isn't applied |

It cost about 16 credits a second at 1080p with audio when we read it on 2026-11-05. Quote live before the first job.

**Sizing the duration.** Add up the actions, the spoken words at about 3 a second, about 1 second before a line starts and about 2 seconds of held reaction at the end. If a line doesn't fit, make the take longer.

**`video_references`** takes a 3D guide clip for camera and vehicle motion. A camera riding a slow car worked the first time this way, after six failures in words. Don't use one for body motion, because the model copies the stand-in and the person moves like a robot.

## Prompt shape

Write the blocks in this order.

1. **TECHNICAL.** "Phone video shot on the main camera of a recent phone at 1x, 9:16 vertical, N seconds, one single continuous shot, no cuts, no speed ramps, real-time motion, real skin texture with pores." N equals `duration`.
2. **REFERENCES.** One sentence per image in upload order. @Image 1 is the first frame. End with "This written prompt overrides conflicting actions, timing, lighting and clothing from the references."
3. **FIRST FRAME AND BLOCKING.** "The shot starts exactly on the first frame:" then what it shows, which way each person and vehicle faces, and who is in frame. Then the camera lock and the set lock.
4. **WARDROBE AND PROPS.** Each garment and recurring prop, with colours and counts.
5. **ACTION TIMING.** Brackets that run without a gap from 0 to the last second. Each one names a visible action, and the action keeps going while a line is spoken.
6. **WALK LINE,** only when someone crosses ground: the direction in frame, a visible landmark, constant size, and the edge they leave by.
7. **DIALOGUE.** The speaker, the delivery, the exact words, then the exact-words lock. A silent shot says "DIALOGUE: Nobody speaks."
8. **OPTICS AND LIGHT.** The lens and the one real light source, with its direction and time of day.
9. **PHYSICS.** Weight and contact, what stays still, and counts of people, hands and props.
10. **AUDIO.** Room tone and foley as facts, and "No music."
11. **CONSTRAINTS.** The text guard, the look line and "One single continuous shot."

## Clauses to copy

**Camera.** "Locked-off camera with no movement: it never pans, zooms or reframes, and [key piece] stays in frame exactly as in the first frame." If the camera must move, name one move a person holding a phone could make, with its speed and end point, and ban the rest. Skip the slow push-in, since it reads as generated.

**Phone look.** "Phone video on a small tripod that moves very slightly in the breeze. The light is [the source of the first frame] and stays fixed for the whole shot. The phone's auto exposure shifts a little now and then. Natural motion blur on anything fast. A little noise in the shadows. Colors stay flat as the phone records them."

**Set.** "This is one real [room]. Nothing in the room moves, appears or disappears."

**Wardrobe.** "[The cook] wears exactly the [garment] of the first frame for the whole shot, with nothing printed on it: no logo, no lettering, no patch."

**Counts.** "Exactly one person." "Hands keep exactly ten fingers." "One [prop] that stays one [prop] and keeps its shape."

**Geometry.** "[Vehicle] facing frame [left|right]; the camera sees its [side]." For a walk: "[their] feet stay level with [visible line] for every step, and [they] keep exactly the same distance from the camera."

**A one-time action.** Give it a window of 1 to 1.5 seconds, then what happens next, then "one time only".

**Talking, one person.** "[The cook] says in English, [delivery], exactly these words and nothing else: {line} No extra sentences, no filler, no repeats, no ad-libs. Lips moving with every word. Exactly one spoken line; nothing else is spoken."

**Talking, two or more.** Open with "They really talk, lips moving with every word, and are never silent or still." Give timed lines, each with a gesture and a speaker named by place in frame. Close with "Each says exactly their own words and nothing else; no ad-libs; exactly [n] spoken lines."

**Speed.** "Fast" alone came back slow twice. This worked: "snatches [it] up in one sudden, lightning-fast yank, quick as a reflex; the whole grab is over in a third of a second", with "real-time motion at true speed, never slow motion" in TECHNICAL.

**Text.** "No added text, captions or watermarks anywhere; [lettering] stays exactly as in the first frame and grows no new lettering."

**Look.** "No 3D-render look, no CGI sheen, no waxy or plastic skin, no beauty smoothing, no HDR glow, no teal-orange grade."

## Acting

- Tie each action to a word: "a small nod on ten minutes". A still pose with talking looks fake.
- Name two or three hand moves in a talking shot, and say the hand drops between them. A hand left raised in the start frame stays up for the whole take.
- Give someone who stands still a little life: "breathes, shifts their weight once, glances up". Without it, one take froze a man solid for 4 seconds.
- End on a held, specific reaction of 2 seconds or less.

## Speech

- The model speaks an unbroken phrase at about 4 words a second, whatever pace you ask for. Speech starts 1 to 1.8 seconds into its window.
- Give each sentence its own bracket. An ellipsis inside a long sentence slowed it to about 3 words a second.
- For a long line, split it across takes with a one-second reaction shot between them.
- To stress words, write a tiny beat before them, put them in capitals and tie one physical move to them.
- Check every take against the script with a local transcriber such as Whisper. When it mishears a name, listen before you offer.

## Write this instead

| Risky | Write this instead |
|---|---|
| "No music, no dialogue." in a shot where people talk | Every line quoted, and "Sound: only their two voices, natural, in [place]; no music." |
| "they keep chatting, relaxed, both smiling" | Quoted lines with times, and a named gesture per beat |
| "away from the camera" for a walk across the frame | A WALK LINE |
| "turns and takes one step toward X" squeezed into 2 seconds | "stays planted; turns head and shoulders toward X". A step gets its own window |
| "the lid lifts" on a prop with moving parts | "stays shut the whole time". Act only on hardware the still shows |
| "the dogs lift their heads" when the frame shows one | Each animal named by place, then "No other dog appears" |
| A turn and a reversal in one take | One direction of travel per take (96 credits lost) |
| "cinematic", "commercial", "35mm film" | The phone lines above |

## Check before paying

- [ ] `start_image` is this shot's approved still, and it leaves room for the action.
- [ ] The still matches the approved shots around it in props, wardrobe and light.
- [ ] There is one sentence per image in upload order, with the override clause last.
- [ ] You re-read every clause against the start frame, and none contradicts another.
- [ ] Facing and direction are stated, and the wrong way is banned.
- [ ] The camera is locked, or makes one named move.
- [ ] Brackets run from 0 to the last second, and each names a visible action.
- [ ] If anyone talks, audio is on, every line is quoted with a speaker and a window, and the lock counts the lines.
- [ ] `duration` equals the seconds in TECHNICAL and fits the lines.
- [ ] The preset is declined, the job is 1080p, and the quote matches the owner's yes.

## After the job, before the offer

- Re-encode to H.264 High 4:2:0.
- Look at every frame of each face and of the key action.
- Check whose lips move on every line. In one two-person take every line went to the larger face, and the transcript still read 100 percent.
- Put the transcript result and every fault you saw into the `--check` lines.

## Limits the prompt can't fix

| Limit | How it shows | What worked | What it cost us to learn |
|---|---|---|---|
| Side-window travel from a fixed dash camera | The car looks parked, whatever the pace words | Build the move in 3D and pass the render as `video_references` | About 1,440 credits |
| Body motion copied from a 3D guide clip | Floating, robotic movement | No guide clip for bodies. Describe the move simply, with "natural human motion with real weight" | 384 credits |
| Extra people who vanish or spawn | A third person appears | Give every extra person a visible job until they leave the frame, and state the count for the whole shot | 252 credits |
| Fine-motor gags such as a fumble or a near miss | A clean catch, then an animated "miss" | Stage the gag with whole-body actions that succeed | 368 credits |
| Hits and falls that turn into slow motion | A long, empty window stretches the action | Short windows with no empty seconds, and "full real-time speed, no slow motion" | |
| A head turn across a join on one framing | The head flips in one frame | A cutaway of about 1.5 seconds | 1,024 credits |
| A thrown object's path | Words don't set where it goes | Work the path out in 3D, pass it as a guide clip, and test it cheaply before the full take | 2,214 credits |
| The start image isn't held exactly | The opening frames sit a few percent off | Measure and correct every join | |
| Lettering, handwriting and screens | Garbled or drifting marks | A clean plate, with real type composited on after the take | |
