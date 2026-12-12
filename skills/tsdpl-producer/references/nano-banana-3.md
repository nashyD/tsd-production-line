# Nano Banana 3 prompting guide

Nano Banana 3 (made by Google, `nano_banana_3` on Higgsfield, run through `generate_image`) is our second route for stills. Start on Seedream 5.5. Use this model when the owner asks for it, or when Seedream has had two tries at a still and couldn't hold it.

The guide rests on 50 paid jobs up to 2026-12-12. Items marked (provisional) have few results behind them. For anything this guide leaves out, use [seedream-5-5.md](seedream-5-5.md). `nano_banana_2_1` and `nano_banana_pro` are other models.

## Settings

Read on 2026-12-12. Read them again, and quote, before a production's first job.

| Parameter | Value |
|---|---|
| `model` | `nano_banana_3` |
| `resolution` | `4k` for stills. The default is 1k, so set it every time |
| `thinking_level` | `high`. We haven't tried minimal or medium |
| `output_format`, `background` | `png`, `opaque` |
| `batch_size` | 1 |
| `enable_web_search`, `enable_image_search` | Leave unset |
| `medias` | Role `image_references`, at most 14, numbered in upload order |

The price that day was 2 credits at 4k, against 2.5 for Seedream 5.5. There is no negative-prompt field.

Plan three to six minutes a still. Our jobs took 146 to 327 seconds with a median of 205, and Seedream's median was 64.

## Prompt shape

Use plain sentences in labelled blocks, with a blank line between blocks, in this order. Ours ran about 450 words.

1. One sentence with no label that says what the picture is, its shape and where it is.
2. `REFERENCE IMAGES, each with one job:` then one line per image in upload order.
3. `CHARACTERS:` who each person is, by image number of their character sheet.
4. One block per person or group (`THE COOK:`, `THE LINE:`) with the pose, each hand, the wardrobe item by item, the expression and where the eyes go.
5. `LOCATION:` the place, item by item, from photos of it.
6. `COMPOSITION:` "Exactly as image 1", then what touches or sits inside each frame edge, and how large each person is.
7. `CAMERA AND LIGHT:` the camera, its height, the light source and its colour, and "real skin with visible pores and fine lines, real fabric weave".
8. `Avoid:` the exclusions in one sentence.

## Clauses to copy

- **The 3D guide, as Image 1:** "Image 1 is a white clay 3D render and it is the layout. Match its camera angle, lens, framing and perspective, and each person's position, size, pose and facing exactly. Take no materials, colours or smooth mannequin look from it."
- **The end of the reference block:** "Carry over no sign, poster or lettering from any reference."
- **Plain clothing:** "Completely plain with no emblem."

## Write this instead

| This came back wrong | Do this |
|---|---|
| "Seen head to toe, both pairs of shoes inside the frame" was cut at the shin, because the model moves in closer than the guide | Name what touches each frame edge in COMPOSITION, then measure the picture against the guide |
| "In profile facing right" came back three-quarter | Give the facing in the person's own block and again in COMPOSITION |
| A second person stood beside the lead when the script has them elsewhere | Say where each person is, and say who is alone |
| A guide with one vehicle against empty sky came back as an invented street with a traffic light | Put the real background into the 3D guide, name each thing in it, and send a photo of the place |
| A shirt emblem nobody asked for | Use the plain-clothing clause |

## The provider's filter (provisional)

Seven of our 50 jobs ended `nsfw` with no picture and the message "Content was flagged by the safety system". We found nothing unsafe in those prompts and never found the cause. All seven were refunded.

1. Read your prompt and references against the provider's rules first. If the stop is fair, change the shot.
2. Log it as `provider filter`, and confirm by job id that the credits came back.
3. If you can find nothing wrong, retry the same job once.
4. After a second stop, plan the still another way. Never send the same job a third time.

## Check before paying

- [ ] Seedream has had two tries at this still, or the owner asked for this model by name.
- [ ] The 3D guide is Image 1, plain white, with people posed in it and that camera's real background.
- [ ] The references are numbered in upload order and each has one job.
- [ ] COMPOSITION names all four frame edges and each person's size.
- [ ] Every person's place and facing is written.
- [ ] Role `image_references`, 4k, thinking high, png, opaque.
- [ ] The live quote matches the owner's yes, and no other paid job is running.

## After the job, before the offer

- Put the picture beside the guide at the same size. Compare the edges and each person's size, place and facing.
- Look for invented lettering, emblems, buildings and street furniture.
- Put it beside the approved stills around it. This model comes out brighter and sharper than Seedream, so switching models partway through a commercial can show.
