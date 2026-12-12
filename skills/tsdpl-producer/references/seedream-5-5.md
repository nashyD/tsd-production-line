# Seedream 5.5 prompting guide

Seedream 5.5 (`seedream_5_5`, made by ByteDance, run through Higgsfield's `generate_image`) makes our stills, character sheets and image edits. `seedream_v5_pro` is an older, different model, and this guide doesn't cover it.

The rules come from our own productions and three third-party guides. Rules marked (provisional) have one result behind them.

## Settings

Read on 2026-12-06. Read them again, and quote, before a production's first job.

| Setting | Values | Use |
|---|---|---|
| `resolution` | 1k, 1.5k, 2k (default), 4k | 4k for stills you'll animate and for character sheets |
| `background` | auto, transparent, opaque | opaque for stills |
| `aspect_ratio` | auto, 1:1, 4:3, 3:4, 16:9, 9:16, 3:2, 2:3, 21:9 | The commercial's own shape. Sheets at 16:9 |
| `medias`, role `image_references` | At most 10 images | Give each one a job |

Prices that day were 1 credit at 1k and 1.5k, 1.5 at 2k and 2.5 at 4k. There is no quality setting and no negative-prompt field, so write everything the picture must leave out as a sentence.

## Prompt shape

Write it like a brief to a designer, in plain sentences under short labels, in this order and under about 600 words.

1. **IMAGE TYPE.** What the picture is for, its shape, the camera and lens, and the height it is shot from.
2. **REFERENCES.** Number every image in upload order. Say what to take from each one and what to ignore. End with "Copy no people, signs, posters, logos or text from any reference."
3. **FRAMING.** Give it a block of its own, because one sentence is read loosely. Name what sits inside each frame edge and how large the head is.
4. **SCENE.** The place, item by item, from photos of it.
5. **PEOPLE.** "Exactly N people." For each one: the source images, the pose, the wardrobe item by item, the expression, and counts of hands, legs and shoes.
6. **LIGHT.** One source, its direction and the white balance.
7. **LEAVE OUT.** The exclusions, as sentences.

## References

- Image 1 is the 3D guide. It sets the camera, the framing and the sizes, and nothing else.
- A character comes from an approved character sheet.
- A prop, vehicle or room comes from one clear photo of it.
- When a character's build matters, add a full-length view. A sheet in long sleeves hid a character's arms, and every model drew them slimmer.
- A studio portrait brings its light along with the face, so write "ignore its lighting and its background".

**Character sheet** (provisional): a large face close-up beside front, side and back full-length views in a row at one scale, on even gray, 4k, 16:9. Check the side view first, since it breaks most often. Then check the mouth and teeth at 4x. The owner approves the sheet before it goes into any still.

## Clauses to copy

- **Framing:** "The whole [stool] and [the cook's back] sit inside the right edge. Both of [the child's] sneakers are inside the frame, with floor visible below the chair. [The cook's] head is about one eighth of the frame width. The same distance as Image 1, no closer, no lower."
- **Guide:** "Use Image 1 only for the camera position, the framing and the size of each figure in the frame."
- **People:** "Exactly two people. Each has two hands with five fingers, two legs and two shoes."
- **Skin:** "Real skin texture with visible pores, no smoothing."
- **Small print:** "Plain white unprinted boxes with no labels."

### The light block

Light does more than anything else to make a generated frame read as real. Fill this in for every still:

> A frame from a phone video, shot on the main camera of a recent phone at 1x, [9:16 vertical], [handheld at chest height]. In this frame the only light is [the source, its direction and the time of day]. Nothing else lights [the person]: no fill, no reflector, no rim light, no softbox. Because of that, [the shadow it makes]. The phone exposed for [the brightest part of the scene], so [what clips or goes dark]. Colors are what the phone records, slightly flat, with no grade. Real skin with pores and a little shine. Clothes with natural creases at the elbows and waist. The place is ordinary and lived in: [its real details]. Almost everything is in focus.
>
> No studio or beauty lighting, no glossy or HDR look, no color grading, no teal and orange, no creamy background blur, no perfectly clean set, no centered symmetrical composition, no readable text or logos.

Indoors, the only light is the room's own: a window, the overheads or a lamp.

## Write this instead

| Risky | What came back | Write this instead |
|---|---|---|
| One line for the guide ("use it only for the framing") | The frame about one and a half times tighter, with a person cut by the edge | A FRAMING block that names each edge and the head's share of the width. The retake landed within about two percent of the guide |
| "brown loafers" | Lace-up shoes | How the shoe is made: "brown leather slip-on penny loafers with no laces" |
| Boxes, monitors or packaging left undescribed | Small garbled label marks | "plain unprinted boxes", then a check at 3x |
| A still asked for "mid-sentence" | An open mouth that the clip then starts from | Mouth closed and relaxed. The clip does the talking |
| Face words ("heavy brow, full lower face") | An older, heavier person | Let the character sheet carry the face. Use words to place and dress the person |

## Edits

Make one change per edit. Write it as the finished state in a "CHANGE ONLY" block, then name what stays in a "KEEP EVERYTHING ELSE EXACTLY" list. Compare the result with the source at 2x.

## Check before paying

- [ ] The 3D guide is Image 1, and FRAMING names the edges and the distance.
- [ ] The references are numbered in upload order, each has one job, and there are at most 10.
- [ ] People, hands, legs, shoes and props all have a count.
- [ ] One real light source is named, with the shadow it makes. No gloss words from [prompting.md](prompting.md) appear.
- [ ] Every mouth is closed and relaxed.
- [ ] No logo or readable text is asked for. Composite real artwork on afterwards.
- [ ] The still leaves room for the clip's action.
- [ ] The live quote matches the owner's yes, and no other paid job is running.

## After the job, before the offer

- Lay the still over the guide and compare the camera, the sizes and what each edge cuts.
- Compare each character with their sheet at 2x, and check teeth and hands at 4x.
- Check small print, labels and screens at 3x.
- Put the still beside the approved shots around it. Recurring props, wardrobe and light must match.

## Limits the prompt can't fix

| Limit | How it shows | What worked |
|---|---|---|
| 3D stand-ins copied literally | Cars that look modelled, mannequin proportions | Let the 3D set fix only camera, positions and sizes. Use real proportions, and send a photo of the real vehicle |
| A vehicle or prop the camera only grazes | The model fills the gap with something else | Turn or widen the 3D camera until the object sits clearly in the guide, then name it with its reference |
