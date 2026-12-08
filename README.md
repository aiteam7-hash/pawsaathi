# PawSaathi *(working name)*: AI-assisted animal rescue coordination

Built for the Mesa Venture League AI Hackathon: The Animal Rescue Challenge.
**Citizens report, AI reads, rules rank, humans decide.**

> Hackathon prototype. Rescue organisations, their availability and their responses are **simulated**. AI assessments are suggestions, not veterinary diagnoses.

## Run it

```powershell
npm install
npm run dev
```
Open http://localhost:3000. To use it from a phone on the same Wi-Fi, open `http://<your-laptop-ip>:3000`. Camera and voice work on the phone. GPS on a phone needs HTTPS, so type a landmark, or run `npx next dev --experimental-https`.

### Turning on the real AI (photo analysis)
Put a key in `.env.local`:
```
ANTHROPIC_API_KEY=sk-ant-...
```
Without credentials the app runs in **demo mode**: keyword rules read only the text, not the photo, and every screen labels this "DEMO MODE". Set `AI_MODE=demo` to force demo mode, `AI_MODEL` to change the model (default `claude-opus-5-5`), and `ESCALATE_MINUTES` to change when an unanswered request shows as overdue (default 10).

## What's where
| Screen | Path |
|---|---|
| Citizen report (photo, voice, GPS, follow-up questions) | `/report` |
| Citizen tracking (status, matched orgs, shareable request, safety tips) | `/track/PS-1001` |
| Rescue dashboard (queue, map, accept/decline, duplicates, override, history) | `/dashboard` |

### Design and 3D
- **Landing hero:** a live WebGPU city rendered with [vgpu](https://vgpu.sh) (`app/hero/city.wgsl`). It falls back to a pre-rendered frame (`public/hero-fallback.png`) without WebGPU or with reduced motion on. Check the shader with `npx vgpu check app/hero/city.wgsl --require-validation`.
- **Dashboard 3D map:** deck.gl (hotspot columns, arcs, pulsing critical cases) on MapLibre with free OpenFreeMap tiles. MapLibre's worker is copied to `public/` by the `predev`/`prebuild` scripts.
- **Motion** for animation, **Sonner** for pop-up alerts, **cmdk** for the ⌘K palette, **Lenis** for smooth scrolling on the landing page only, **Lucide** icons. Every animation respects the phone's "reduce motion" setting.
- **Demo helpers on the dashboard:** *Simulate surge* (10 labelled demo reports over about 20 seconds, using the free keyword analyser), a dark theme, J/K/A keys, and ⌘K search.

Logic lives in `lib/` (`triage.ts`, `matching.ts`, `duplicates.ts`, `workflow.ts`, `ai.ts`), covered by `npm test`.
Demo data: the **Reset demo data** button on the dashboard, or delete `data/db.json`.

## Docs
`docs/PRD.md` · `docs/AI_SPEC.md` · `docs/ARCHITECTURE.md` · `docs/DECISIONS.md` (what changed from the ERC design) · `docs/PLAN.md` · `docs/DEMO_RUNBOOK.md`
