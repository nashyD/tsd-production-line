# Security

## Reporting a problem

Please report security problems privately. Use GitHub's "Report a vulnerability" button on this repository (Security tab, then Advisories). Don't open a public issue for anything that could put someone's deployment at risk.

Include what you found, how to reproduce it, and which version or commit you tested. We aim to reply within a week.

## What counts

The parts that matter most are these:

- Sign-in and the owner check in `proxy.ts`, and the reviewer and producer-token paths.
- Anything that lets a producer token or a reviewer approve, spend, or read a commercial it was not given.
- Anything that serves a stored file without the sign-in check, or serves the wrong bytes for an approved version.
- Path handling in the producer tools under `scripts/production-line/` (they read and write a folder on the producer's computer).

## Running your own copy safely

- Keep `TSDPL_LOCAL_AUTH` off on any server that other people can reach. It only works on a loopback address and never on Vercel, but treat it as a development switch.
- Set `TSDPL_OWNER_EMAIL` (or `TSDPL_OWNER_CLERK_ID`) before you invite anyone. With neither set, nobody signed in through Clerk is the owner.
- A producer computer collects its token itself when the owner approves its pairing request, and keeps it in a file only its user can read (or the macOS Keychain). The owner can revoke any token from the Producer Macs page. Revoke any token you think was copied.
- Stored files are private. On Vercel, use a private Blob store.
