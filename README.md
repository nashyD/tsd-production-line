# TSD Production Line

A self-hosted review app for AI-made commercials. Producers (people or AI coding sessions) put each still, clip, voice line and cut up for review. The owner approves one exact file or sends it back with notes, from a laptop or a phone. A producer can't spend credits on a step until the step before it is approved, and the owner can turn a note into a standing rule for the rest of the commercial.

We built it at TSD to run our own commercial work, and we use it every day.

![Screenshot of the review page](docs/screenshot.png)
<!-- The demo commercial at its stills step on a local copy. The stills are TSD's own oil paintings, the ones on tsd-modernization.com. -->

## What it does

- Every file is stored with its SHA-256. An approval binds to that one file. If the file changes, the step reopens and its history stays readable.
- A commercial moves through script, animatic, reference stills, clips, voice, music, end card and the final cut. What a step needs comes from the steps it depends on, so a clip can't be bought before its still is approved.
- Pins and notes go back to the producer. A note can become a standing lesson that every later offer has to say it followed.
- Producers report each paid job (provider, account, model, cost). The owner can cap spend per step or per commercial, and a credit meter shows what each provider account last held.
- The `tsdpl` CLI is file-only. It checks the gate before a paid job, offers a file for review, and waits for the owner's decision. A relay carries files and decisions between the producer's folder and the server.
- An MCP server lets a Claude Code session list commercials, open a review page and run every producer command. An optional spend guard hook stops a session from making a paid provider call without a pass.
- The owner's pages work on a phone and install as an app, with web push when something is waiting.

## How it fits together

```
Owner's browser or phone ──► Next.js app (this repo) ──► libSQL database (a file, or Turso)
                                      ▲                 └► file store (a folder, or private Vercel Blob)
                                      │
                         relay (tsdpl link, or the browser relay page)
                                      │
Producer's computer: tsdpl folder ◄── tsdpl CLI / MCP server ◄── producer or AI session
```

The producer side never holds the owner's login. A producer computer is paired once: it asks for a token, the owner approves it with one tap, and the token can only carry the relay's own requests for the commercials it names. It can never approve anything.

## Quickstart (your own machine)

You need Node.js 22.13 or later.

```bash
git clone https://github.com/<you>/tsd-production-line.git
cd tsd-production-line
npm ci
cp .env.example .env.local
npm run db:migrate
npm run dev
```

Open http://127.0.0.1:3000 and press **Sign in locally**. `.env.example` turns on `TSDPL_LOCAL_AUTH=1`, which signs you in as the owner on a loopback address only. The database is `.data/tsdpl.db` and stored files go in `.data/media`.

The app starts with one demo commercial, **Demo · Coffee shop · Morning Pour**, with a four-shot list. From its page you can open the Producer Macs page to pair a producer computer, or upload a file yourself to see the review flow.

## Producer setup

On the producer's computer, in a clone of this repo:

```bash
npm ci
node scripts/production-line/link.mjs pair --project demo --site http://127.0.0.1:3000 --label "Studio Mac"
```

Approve the request on the owner's Producer Macs page (`/production-line/links`). The computer collects its token and keeps it in a file only its user can read (or the macOS Keychain). Then start the relay for a commercial's folder:

```bash
node scripts/production-line/link.mjs --project demo --dir ~/productions/demo/tsdpl --site http://127.0.0.1:3000
```

The producer, or the AI session doing the production, works through the CLI:

```bash
npm run tsdpl -- offer script script.md --dir ~/productions/demo/tsdpl --project demo
npm run tsdpl -- wait script --dir ~/productions/demo/tsdpl --project demo
npm run tsdpl -- check S1:reference --dir ~/productions/demo/tsdpl --project demo --quote 9
```

Steps run in order: the script, then the animatic, then each shot's reference still (`S1:reference`) and clip (`S1:clip`), then music, the end card and the final cut. `check` asks the gate before a paid job, `offer` puts a file up, and `wait` returns when you approve it or send it back.

`npm run tsdpl -- --help` lists every command, including `watch`, `reopen`, `plan`, `ask` and `account`. [docs/voice-batches.md](docs/voice-batches.md) covers several voice lines under one budget.

### Claude Code

Add the MCP server once:

```bash
claude mcp add --scope user tsdpl -- node /path/to/tsd-production-line/scripts/production-line/mcp.mjs
```

Set `TSDPL_SITE` to your deployment's address and `TSDPL_RELAY_DIR` to the folder that holds one folder per commercial (default `~/Documents/TSDPL Relay`).

The spend guard is optional. You install it yourself, from your own terminal, into one production folder's Claude Code settings. Start in `watch` mode, which records what it would have refused. See [docs/spend-guard.md](docs/spend-guard.md).

```bash
node scripts/production-line/install-guard.mjs --session ~/productions/demo --project demo --mode watch
```

#### The producer skill

[`skills/tsdpl-producer`](skills/tsdpl-producer/SKILL.md) teaches a Claude Code session how to work the line one step at a time, when it may spend, and how to prompt each model. Copy it into your skills folder:

```bash
mkdir -p ~/.claude/skills
cp -R skills/tsdpl-producer ~/.claude/skills/
```

## Self-hosting on Vercel

1. Fork this repo and import it in Vercel.
2. Add a Turso database from the Vercel Marketplace. It sets `TURSO_DATABASE_URL` and its token.
3. Add a private Vercel Blob store to the project.
4. Create a Clerk application and set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
5. Set `TSDPL_OWNER_EMAIL` to the email you sign in to Clerk with.
6. Run the migrations against Turso once from your machine, with the same `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in your shell: `npm run db:migrate`.
7. Deploy, sign in, and open `/production-line/inbox`.

Any other Node host works the same way: run `npm run build` and `npm start`, keep the `.data` folder on a persistent disk (or point at Turso), and put the app behind HTTPS. Don't set `TSDPL_LOCAL_AUTH` on a server.

## Configuration

Every setting is an environment variable, and [.env.example](.env.example) lists them all with notes. The ones you'll touch first:

| Variable | What it does |
| --- | --- |
| `TSDPL_OWNER_EMAIL` | The Clerk account with this verified email is the owner. |
| `TSDPL_REVIEWERS` | Reviewers who can lead commercials you give them, as `email=Name` pairs. |
| `NEXT_PUBLIC_TSDPL_APP_NAME`, `NEXT_PUBLIC_TSDPL_LOGO_URL` | Your own name and logo. Replace the icons in `public/production-line/` for the installed app. |
| `NEXT_PUBLIC_TSDPL_ACCOUNTS` | The credit accounts the meter lists, as JSON. |
| `TURSO_DATABASE_URL`, `BLOB_READ_WRITE_TOKEN` | Hosted database and file store. Without them, a local file and folder are used. |

## Adding commercials

There are two ways:

- Register it on the site. A paired producer session drafts a new commercial (title, owner, shot list) through a commercial it already holds, with `pl_register` in the MCP server or `tsdpl act`. The draft shows up on the owner's inbox, and one tap approves it. No deploy needed.
- Or add an entry to `DEMO_POLICY` in [lib/production-line/rollout.ts](lib/production-line/rollout.ts) and deploy.

## Tests

```bash
npm run typecheck
npm test
```

`npm test` runs every suite except six that drive a real Google Chrome; [scripts/test.mjs](scripts/test.mjs) explains how to run those. Each suite loads the code it tests directly, so no server is needed. The suites use synthetic commercials, accounts and media only.

## Good to know

- Approvals belong to one owner account. Reviewers can lead the commercials you give them, and they can't approve.
- The credit meter is shaped around Higgsfield credits (unit `HF`), since that's what we use. Job records accept any provider name, and other providers' costs are kept in their own unit and never added to HF.
- The browser relay page needs a browser with the File System Access API (Chrome or Edge). `tsdpl link` works anywhere Node runs.
- The app never calls a generation provider. Producers run the jobs and report them, and the app keeps the record and the gate.

## License

MIT. See [LICENSE](LICENSE). Copyright (c) 2026 TSD Ventures.
