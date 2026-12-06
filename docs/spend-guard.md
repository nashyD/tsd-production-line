# Spend guard for Claude Code

The spend guard is a Claude Code hook for one production folder. Claude Code runs it before every tool call. In `enforce` mode it refuses a paid provider call unless `tsdpl check` gave that step a pass moments ago and the gate file in the folder still says yes. In `watch` mode it refuses nothing and records what it would have refused.

It is file-only. It reads the tool call, its lists, the gate file and its record of passes, and it writes two files of its own under `tsdpl/guard`. It opens no network connection and starts no other program.

## Install it

Installing is the owner's own act, from the owner's own terminal. The installer refuses to run inside a Claude Code session, asks you to type the commercial id, and keeps a dated copy of the settings file it changes.

```bash
node scripts/production-line/install-guard.mjs --session ~/productions/demo --project demo --mode watch
node scripts/production-line/install-guard.mjs --status --session ~/productions/demo
node scripts/production-line/install-guard.mjs --remove --session ~/productions/demo
```

The entries go into `<production folder>/.claude/settings.local.json`. Claude Code reads hooks when a session starts, so restart the session after installing, after changing the mode and after removing.

Run `watch` for a working day, read `--status`, and switch to `enforce` once what it would have refused matches what you expect.

## What counts as paid

[scripts/production-line/guard-tools.json](../scripts/production-line/guard-tools.json) lists the MCP servers that are providers, the tools on them that cost credits, the free ones, and shell patterns for direct API calls. Edit it for the providers you use, or pass your own file with `--lists`.

## Limits

- The lists are heuristics. A call the lists don't name isn't stopped, so a missing record proves neither that no paid call happened nor that nothing was charged.
- A session runs as you on your computer and could write the guard's files itself. The guard's record is the session's word and is shown as that.
- It guards Claude Code only.

The suite is `npm test -- spend-guard`. It uses synthetic folders and fake hook input, with no provider calls.
