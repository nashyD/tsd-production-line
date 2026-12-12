# Skills for a producer's Claude Code session

A skill is a folder of instructions that Claude Code reads when a task calls for it. This one teaches a session to produce a commercial on your line.

- [`tsdpl-producer/`](tsdpl-producer/SKILL.md): how to work the line one step at a time, how to spend, how to join clips, and one prompting guide per model (Seedream 5.5, Nano Banana 3, Seedance 2.5, ElevenLabs v4).

To install it, copy or link the folder into your skills folder:

```bash
mkdir -p ~/.claude/skills
cp -R skills/tsdpl-producer ~/.claude/skills/
```

On Windows the folder is `%USERPROFILE%\.claude\skills`. Copy it again after you pull a newer version of this repo.

The rules come from commercials we produced on this line. Model settings and prices carry the date they were read, so check them live before you pay for anything. If you find a rule that's wrong or out of date, open an issue with what you ran and what came back.
