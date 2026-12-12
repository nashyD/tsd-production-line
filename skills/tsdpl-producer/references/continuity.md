# Clips that play back to back on one camera

Two clips on the same camera read as one continuous moment. If each starts from its own generated still, the pose, light or framing shifts between them and the viewer sees a cut. We paid 96 credits for a take that came back for exactly that.

So when the next shot holds the same camera as the clip before it, start it on that clip's last frame, taken out unchanged. The lifted frame costs nothing, and the owner approves it like any other still.

## Chain or cut

Decide for every pair of neighbouring shots when you write the shot list, before you pay for any still.

| The next shot | What to do |
|---|---|
| Keeps the same camera and the same moment | Chain. Lift the last frame of the approved clip as the next shot's still |
| Has a new camera, a new place or a later time | Cut. Give it its own still from its own 3D guide, and compare that with the approved shots around it |
| Keeps the camera, but a head or body turns right at the join | Put a cutaway between them, about 1.5 seconds long. A turn across a join shows as a head that flips in one frame. We spent 1,024 credits on one before a cutaway fixed it the first time |
| Carries one long spoken line across two takes | Split the line at a sentence end, with a one-second reaction shot between the takes |

## Order of work

- Work in story order. Shot 2's still has to wait until the owner approves shot 1's clip.
- End each clip on a pose the next action can start from, with every mouth closed and relaxed.
- Check the last second of every take before you offer it.
- If the last frame is unusable, lift an earlier one by its index, and end the first clip on that same frame in the edit.

## Lift the frame

Work from the exact file the owner approved. A re-encoded copy is a different file, and the proof will fail. You need `ffmpeg` 5.1 or later, with `ffprobe`.

1. Count the frames:

   ```bash
   ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=nb_read_frames -of csv=p=0 clip.mp4
   ```

2. Take the last one out as a PNG at its own size. Its index is the count minus one, so for 120 frames it is 119:

   ```bash
   ffmpeg -i clip.mp4 -vf "select=eq(n\,119)" -fps_mode passthrough -frames:v 1 frame.png
   ```

3. Prove the PNG is that frame. The tool decodes the clip again and compares the pixels, and it writes no report if they differ. For a frame other than the last, add `--frame <index>`.

   ```bash
   node <checkout>/scripts/production-line/measure.mjs frame frame.png --clip clip.mp4 --out frame-report.json
   ```

4. Write the inspection, then fill in each finding from what you see:

   ```bash
   node <checkout>/scripts/production-line/tsdpl.mjs review init S2:reference frame.png --dir <folder> --project <id> --guide-file guide.png --scene-file scene.blend --from-clip S1:clip --frame-report frame-report.json
   ```

5. Offer the PNG with that inspection and no job flags, because nothing was generated:

   ```bash
   node <checkout>/scripts/production-line/tsdpl.mjs offer S2:reference frame.png --dir <folder> --project <id> --producer-review <inspection.json>
   ```

## Write the take that continues

Use the lifted frame as the start image. Three things change from the normal Seedance prompt in [seedance-2-5.md](seedance-2-5.md):

- **Hold the first second.** Everyone keeps the exact pose and head direction of the first frame. Any turn comes after that, written as a slow one.
- **Pin the camera in full.** Add "never reframe, zoom or move the camera".
- **Leave room before speech.** In a continued take, the first word came about 1.4 seconds later than we asked.

## Measure the join

The model doesn't hold a start image exactly. On our takes, the first 12 or so frames wobbled and the rest settled about 3 percent off the framing we gave it. Before you join two clips:

1. Compare the take's first frames with the start PNG.
2. Start the second clip after the wobble.
3. Correct the leftover offset on the second clip, so it sits on the first clip's framing.
4. Blend two to six frames across the join.
5. Stay in YUV throughout. One trip through RGB darkened the picture enough to show.

Then watch the join at full size and real speed, and step through it frame by frame. Put the measured offset and how you corrected it in a `--check` line on the offer.

## When the earlier clip changes

If the first clip is retaken or sent back, the lifted still goes stale, and so does its approval. Lift the frame again from the new approved clip. An early retake costs you every clip after it, so settle each clip fully before you build on its last frame.
