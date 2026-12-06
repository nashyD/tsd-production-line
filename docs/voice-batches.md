# Sequential Voice batches

This route supports several exact lines under one human-authorized budget, with one combined Voice review when all planned jobs succeed. It does not generate speech itself and never approves a voice, script, or commercial. The ordinary single-job route and prior approvals remain in place.

The CLI is file-only. The relay (the browser relay page or `tsdpl link`) carries its requests to the server. The server enforces project access, browser origin, review rollout, current source versions, holds, the Script take-back window, full-cut approval, the immutable allocation, and atomic reservation. A locally written file alone is not a permit.

## Plan the exact work

Write a JSON request with `op: "propose"` and `plan`:

```json
{
  "op": "propose",
  "plan": {
    "batch_id": "voice-lines-v2",
    "project_id": "your-project-id",
    "purpose": "Exact revised lines for the combined Voice proof",
    "plan_version": 1,
    "input_versions": {"script": "the-current-script-version-id"},
    "base_voice_version": "the-current-voice-version-id-or-null",
    "budget": {"amount_minor": 100, "scale": 0, "unit": "EL"},
    "jobs": [{
      "job_id": "line-1", "speaker": "Presenter", "text": "Exact spoken words.",
      "provider": "elevenlabs", "account_ref": "owner-account-label",
      "voice_id": "the-exact-provider-voice-id", "model": "the-exact-model",
      "request_sha256": "64-lowercase-hex-of-the-exact-provider-request-file",
      "quote_minor": 40, "quote_reference": "The verified quote or pricing basis"
    }]
  }
}
```

Use JSON `null`, not a string, when there is no prior Voice. Input tokens are the exact current dependency version IDs; a deliberately skipped Script uses its `skip:<id>` token. The plan hash returned by the server is the canonical plan identity. Exact input IDs, current Voice and plan version cannot change under it. The request hash pins the entire intended provider payload, including settings; do not put credentials in that file.

```sh
node scripts/production-line/tsdpl.mjs voice-batch plan-request.json --dir /absolute/production/tsdpl --project your-project-id
```

This proposes work only. It does not authorize a paid job.

## Record existing firsthand human authority

The session that directly received the owner's instruction may relay it without asking the owner to repeat it. It must have the exact human words, their actual timestamp and the complete planned scope. A downstream producer cannot invent, infer, increase or recycle authority. Authentication is the existing owner browser session; the additional `firsthand` flag is an explicit attestation, not cryptographic proof of a conversation or a fabricated owner tap.

Write an authorization JSON with `kind: "batch"`, `batch_id`, and `authorization` containing:

- `reference`: one stable identifier for that human budget instruction, reused verbatim by all its project allocations.
- `cap`: the total budget, with one `amount_minor`, `scale` and `unit`.
- `allocations`: one entry per project, each with `project_id`, `batch_id`, the returned `plan_sha256`, and `cap_minor` equal to that plan's budget.

Every allocation carries the same full map and cap. Their sum cannot exceed the shared cap. The server refuses reuse of that reference with changed scope, duplicate project allocations or another batch for the same project. Individual project caps and aggregate charges plus uncertain reservations are both enforced. Do not split one already-approved instruction into new references to manufacture additional budget.

```sh
node scripts/production-line/tsdpl.mjs voice-authorize authorization.json \
  --firsthand --his-words-file exact-owner-words.txt --said-at 2026-10-11T15:00:00Z \
  --session parent-production-session --dir /absolute/production/tsdpl --project your-project-id
```

The example date is illustrative; supply the actual time. The server records the exact words, signed-in actor, relay session, said-at and recorded-at times, shared allocation map and plan hash. This records **spending authority for the revised content**, not creative approval. The existing Voice approval is retained until the completed new Voice file is offered; its historical decision is never rewritten.

## Reserve, submit once, reconcile

Write a request with `op: "begin"`, `batch_id`, a new stable `attempt_id`, the next `job_id` and its planned `request_sha256`. Jobs run in plan order. Supply the actual provider request file:

```sh
node scripts/production-line/tsdpl.mjs voice-batch begin.json --provider-request exact-provider-request.json --dir /absolute/production/tsdpl --project your-project-id
```

Submit the exact provider request **once**, only when this invocation exits zero and prints `permit.dispatch_once: true`, and before `permit.attempt.expires_at`. Use the attempt ID as the provider idempotency key when supported. The CLI does not call a provider or claim that every provider supports idempotency. It writes a local exclusive claim before exposing the permit. Do not remove claims to obtain another dispatch.

The server reserves the full quote first, at the same atomic write that checks there is no unresolved batch attempt anywhere. Expiry never releases money or permits a retry. Lost replies, a CLI crash, unknown provider status and timeouts require reconciliation. The original response is the only possible dispatch permit; event replay, stored receipt, status and audit history cannot mint another. Running the same request again returns its answer without another dispatch.

A `status` request is `{"op":"status","batch_id":"voice-lines-v2"}`. It reports the retained ledger and grants nothing. A timeout leaves the original request in `tsdpl/requests`; inspect its answer before changing request IDs. `--request-id <UUID>` can explicitly name a request for resume. A refused request does not become authorized by assigning it a new ID.

After each job, save its real provider receipt and exact output. Write `op: "receipt"`, `batch_id`, and `receipt`:

```json
{
  "attempt_id": "line-1-attempt-1", "outcome": "succeeded",
  "provider_job_id": "actual-returned-provider-job-or-request-id",
  "receipt_sha256": "64-lowercase-hex-of-saved-provider-receipt",
  "charge_minor": 40, "output_sha256": "64-lowercase-hex-of-output",
  "completed_at": "2026-10-11T15:01:00Z", "explanation": "Actual returned receipt and charge"
}
```

```sh
node scripts/production-line/tsdpl.mjs voice-batch receipt-request.json --evidence-file provider-receipt.json --output-file output.mp3 --dir /absolute/production/tsdpl --project your-project-id
```

Hashes are checked against the supplied files. Receipt identity/charge is an attestation of provider evidence, not an independent payment verification. A successful receipt needs a real provider job ID and output hash. A failed submitted job needs its provider ID and actual charge. Confirmed `not_submitted` needs evidence, zero charge and null provider/output IDs. Never call an uncertain submission `not_submitted`. Individual receipt evidence stays bound to the retained attempt and its exact planned request/voice/model/words. Conflicting receipts or reused provider/account job IDs are refused. Unexpected charges are recorded truthfully; overruns stop further permits instead of concealing the charge.

A retry after a settled failure needs a separate firsthand instruction. Use `voice-authorize` with `kind: "retry"`, `batch_id` and `authorization: {"job_id":"line-1","after_attempt_id":"line-1-attempt-1"}`, plus the same firsthand words/time flags. It authorizes one next attempt, within the existing cap. Remaining credits alone never authorize retries. There is no automatic retry, cap increase or uncertain-attempt release.

## Offer one complete review

After every job succeeds, assemble the combined audio using each exact successful output. Send a `bind` request with `batch_id`, the combined `sha256`, and ordered `manifest: [{"job_id", "attempt_id", "output_sha256"}, ...]`. The manifest must cover every planned job once, in plan order. Partial batches cannot bind or offer a review.

```sh
node scripts/production-line/tsdpl.mjs voice-batch bind-request.json --dir /absolute/production/tsdpl --project your-project-id
node scripts/production-line/tsdpl.mjs offer voice combined.wav \
  --voice-batch voice-lines-v2 --voice-plan ACTUAL_CANONICAL_PLAN_SHA256 \
  --dir /absolute/production/tsdpl --project your-project-id
```

Use ordinary offer metadata/check/input flags as appropriate. Do not invent a single aggregate provider job; the ledger contains the individual receipts. The server accepts only the exact bound file, marks its registered version transactionally, and requires ordinary human creative review. Budget → Voice batches shows the plan, progress, reservations, receipts, authorization provenance and combined review link. No batch completion, receipt or authorization writes a creative Decision.

## Tests

The focused suite is `npm test -- production-line-voice-batch`. It uses an in-memory SQLite database and a mocked relay transport, with no provider and no network.
