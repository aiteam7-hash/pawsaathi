<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
# AGENTS.md: rules for every coding agent

PawSaathi is a hackathon prototype for AI-assisted animal rescue coordination. Read `docs/PRD.md`, `docs/AI_SPEC.md`, `docs/ARCHITECTURE.md` and `docs/DECISIONS.md` before changing behaviour.

## Non-negotiables
- The AI **suggests**; code and humans decide. The LLM never sets priority, sends requests, changes status or links duplicates.
- The copilot (lib/copilot.ts) only ranks and explains rule-made candidate actions; ids it returns that aren't candidates are dropped, and a human clicks Apply for every action.
- Exception by rule, not by AI: `autoDispatch` (lib/view.ts) sends the first request for critical/high cases to the top-ranked partner. The partner must still confirm, and every request records who sent it (`sentBy`).
- The original report (text, photo, location) is saved before AI runs and never edited.
- An AI failure must never lose or hide a report. It falls back to "needs info" / manual review.
- Every AI output in the UI is labelled as a suggestion, not a veterinary diagnosis.
- Keep *Recommended*, *Request sent* and *Confirmed* visually and textually distinct.
- Missing information is never treated as "safe".
- No auto-merge of duplicates; a human links them, and linking is reversible.
- No AI-generated care or treatment advice. Safety guidance comes only from `lib/safety.ts` (fixed text).
- Orgs, phone numbers and seeded incidents are fictional and marked as demo.

## Code rules
- Business logic lives in `lib/` as plain functions. Route handlers stay thin: parse with Zod, call lib, return.
- Every state change goes through `lib/workflow.ts` and appends an event.
- AI calls are server-only. Never expose `ANTHROPIC_API_KEY` to the client.
- Add or adjust a unit test in `lib/*.test.ts` when you change triage, matching, duplicates or workflow.
- Before finishing, run `npm run lint`, `npx tsc --noEmit`, `npm test` and `npm run build`.
- Every user action needs loading, success and error feedback. Status needs a text label, never colour alone.
