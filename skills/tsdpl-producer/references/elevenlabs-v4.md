# ElevenLabs v4 prompting guide

We use ElevenLabs v4 for narration and for character lines in library or designed voices. The model id is `eleven_v4` on the ElevenLabs API and `elevenlabs_v4` on Higgsfield. Settings and prices here were read on 2026-11-05.

This guide doesn't cover cloning a real person's voice. That needs the person's written consent and the owner's decision first.

## Settings

- v4 has two settings, Stability and Similarity. It has no style or speed setting and no SSML.
- Start a library voice on the provider's defaults, and write down that you did.
- Make one generation per line. Takes vary at random, so never judge a rule on one take.
- It cost about 1 credit per character that day, delivery tag included.
- Output is MP3, 44.1 kHz mono.

## Writing the read

- The model reads the delivery tag and the spoken words. It reads nothing else.
- **Narration** is one off-camera speaker for about 15 seconds or more. Open it with one bracketed tag on its own line. This one worked: `[warm conversational delivery with slight breathiness]`
- **Character lines** are one to three short sentences spoken to someone in the scene. Give them no tag unless the owner asks for a feel.
- Use the owner's latest approved words exactly. Direct them with punctuation, capitals on one stressed word (`adds up FAST`) and an ellipsis for a beat (`I... look at him`).
- Keep numbers and names as written. Respell a number only after a take misreads it. For a name, use a pronunciation dictionary or IPA.
- Pick a voice whose natural delivery already fits. A tag works only inside the range the voice has.
- With more than one voice, send one request per line per speaker.

## Write this instead

| Habit | Do this |
|---|---|
| Register, pitch or pace words in a tag (`low`, `deep`, `calm`, `relaxed`, `unhurried`, `slow`). One read tagged `[calm, low, relaxed, unhurried]` failed | Narration gets the tag above, and lines get none |
| "clear" or "crisp" in the tag to fix a muffled voice | Leave the prompt alone and fix it with EQ, compared at matched loudness |
| A studio-clean voice over phone-style footage | Run it through a small-microphone chain: a low cut near 190 Hz, a small lift at 2.5 kHz, a roll-off above 8 kHz, and the scene's room tone underneath |
| A retake because the transcript missed a word | Listen first. Transcribers invent words over music and murmur |

## Check before paying

- [ ] Every speaker is named, and the owner picked or approved each voice.
- [ ] With tags stripped, the text matches the owner's latest wording with no differences.
- [ ] Narration opens with one natural-delivery tag. Character lines have none.
- [ ] Every name has been heard and approved in a test read.
- [ ] The live quote matches the owner's yes, and no other paid job is running.

## After the job, before the offer

- Transcribe every take and run the no-differences check again.
- Play the voice in the full mix beside the others, and level each one to the same loudness.
- When the owner changes a line later, update the voice script that day and mark the old takes stale.

## Limits the prompt can't fix

| Limit | How it shows | What worked |
|---|---|---|
| A v4 read laid under lips made by the video model | The lips miss the words | Let Seedance speak on-camera lines itself. Keep v4 for off-camera voices |
| A synthetic noise bed under speech | It sounds like static and buries the voice | Keep the bed to low rumble, well under the voice above 1 kHz |
| Denoising swallows short names | A two-letter name turned into another word | Keep the raw pass too, and check names by ear |
