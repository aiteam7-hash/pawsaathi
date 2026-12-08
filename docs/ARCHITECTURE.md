# Architecture

One Next.js (App Router, TypeScript) app. Data lives in Supabase (Postgres + Storage) in production, or `data/db.json` locally. Setup: [SETUP.md](SETUP.md).

## Accounts and roles (added)
- **Citizens** never need an account to report. Optional: verify an email with a 6-digit code (`/api/verify`) to get the case ID and updates by email, or sign in with Google.
- **Organisations** sign in with Google (Supabase Auth), register (`/org/register`: photo, teams, facilities, treatment levels), start `pending`, and enter the emailed access code once per device (`/org/verify`). Only `active` orgs get requests.
- **Admins** (`ADMIN_EMAILS`) get `/admin`: approve, suspend (auto-expires), ban (+ blacklist), reactivate, issue new access codes, adjust scores, file legal cases (PDF export), and an activity log.
- **Access codes** are stored as a scrypt hash (to check) and sealed with an RSA public key (to reveal). The private key is AES-encrypted with the master admin password, so revealing needs that password (`lib/security.ts`).
- **Rescue score** (`lib/scoring.ts`) is computed on read from case history plus admin adjustments; matching adds it, and the AI's `treatmentNeed` routes major cases to hospitals with surgery.
- **AI chain** (`lib/llm.ts`): Claude first, Gemini on failure, demo rules when neither is configured.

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
