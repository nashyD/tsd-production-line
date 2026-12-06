# Contributing

Thanks for taking a look. Issues and pull requests are welcome.

## Getting set up

```bash
git clone <your fork>
cd tsd-production-line
npm ci
cp .env.example .env.local
npm run db:migrate
npm run dev
```

Open http://127.0.0.1:3000 and use **Sign in locally** (it needs `TSDPL_LOCAL_AUTH=1`, which `.env.example` sets).

## Before you open a pull request

```bash
npm run typecheck
npm test
```

`npm test` runs every suite except the six that drive a real Google Chrome; `scripts/test.mjs` explains how to run those.

## How the code is laid out

- `app/` holds the pages and API routes (Next.js App Router). `proxy.ts` decides who is asking on every request.
- `lib/production-line/` holds the rules: what a version is, when a step is approved, what a producer may send. Most of it is plain TypeScript with no imports, so the suites can load it directly.
- `server/production-line/` holds the database reads and writes.
- `lib/storage/` holds the database adapter (libSQL file or Turso) and the file store (local folder or Vercel Blob).
- `scripts/production-line/` holds the producer tools: the `tsdpl` CLI, the relay link and the MCP server.
- `drizzle/` holds the migrations. Add a new numbered file; never edit one that has shipped.

## A few house rules

- Every write is checked twice, once by the producer tool before it writes a file and once by the server before it saves. Keep the rule in one place in `lib/production-line/` so both read it.
- Approvals belong to the owner. A producer token, a reviewer or a session can report and ask, and it can never approve.
- Keep test fixtures synthetic. No real client names, faces, accounts or keys in the repo.
- Keep new settings in the environment and document them in `.env.example`.

## License

By contributing, you agree that your contributions are licensed under the MIT License in `LICENSE`.
