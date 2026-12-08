# Architecture

One Next.js (App Router, TypeScript) app. No microservices, no external database for the hackathon.

```
app/
  page.tsx                  landing: "Report an animal" | "Rescue dashboard"
  report/page.tsx           citizen flow (photo → AI → follow-ups)
  track/[code]/page.tsx     citizen status page + recommended orgs + rescue request
  dashboard/page.tsx        org queue, map, detail, actions
  api/incidents/route.ts            GET list (+ orgs), POST create (+analysis)
  api/incidents/[id]/route.ts       GET detail (by id or code)
  api/incidents/[id]/actions/route.ts  POST one action (zod discriminated union)
  api/demo/reset/route.ts           POST reseed demo data
lib/                        all business logic, pure and unit-tested
  schemas.ts   types + zod      store.ts   JSON file store (data/db.json)
  ai.ts        Claude vision + demo analyser   triage.ts  question bank + rules
  matching.ts  org ranking      view.ts       computed fields, public view
  duplicates.ts                 workflow.ts   actions + state machine
  seed.ts      demo orgs + incidents          safety.ts     vetted safety cards
  request-text.ts  shareable rescue request
```

## Data model (`lib/schemas.ts`)

`Incident`: `id, code (PS-1234), createdAt, isDemo, report{description, photo?, lat?, lng?, locationText, locationSource, reporterName?, reporterPhone?}` (**original, never edited**), `analysis` (AI output + status + source), `answers` (signal → yes/no/unsure), `canStay`, `priorityOverride?`, `status`, `requests[] {orgId, sentAt, status, respondedAt?}`, `assignedOrgId?`, `duplicateOf?`, `events[] {at, actor, type, note}`.
Triage, recommendations and duplicate candidates are **computed on read**, never stored, so they can't go stale.

`Org`: `id, name, type (ngo|shelter|vet|wildlife), species[], capabilities[], lat, lng, area, open24h, capacity`. All orgs are fictional and marked demo.

## Status machine (`lib/workflow.ts`)

```
new ──send_request──► request_sent ──org accepts──► accepted ─► en_route ─► on_site ─► resolved
 ▲                         │ all declined                                         └─► cannot_locate
 └─────────────────────────┘
any open status ──close (reason required)──► closed
```
- Only the org that accepted can move the case past `accepted`.
- Every action appends an event, in the same write.
- Request escalation: `sent` for more than `ESCALATE_MINUTES` (default 10) is shown as **overdue**. This is computed on read.

## API: one actions endpoint

`POST /api/incidents/:id/actions` with `{ type, actor, ... }`:
`answer`, `send_request {orgId}`, `respond_request {orgId, accept}`, `set_status {status, note?}`, `override_priority {level, reason}`, `link_duplicate {canonicalId}`, `unlink_duplicate`, `close {reason}`, `retry_analysis`, `note {text}`.
Validated with Zod. An invalid transition returns 409 with a message.

## Store

`data/db.json`, read on every request and written atomically (temp file + rename). It is seeded on first run.
*Shortcut: single process, local disk only. Swap `lib/store.ts` for Supabase/Postgres before any multi-user or serverless deploy.*

## Privacy and safety
- The reporter's phone number is shown only on the org dashboard, never on the tracking page.
- The tracking page needs the case code. There is no auth in the demo, and the presentation says so.
- Uploads: JPEG/PNG/WebP only, at most about 1.5 MB after client resizing, checked on the server.
- Report text is treated as untrusted input (prompt injection is covered in the eval set).
