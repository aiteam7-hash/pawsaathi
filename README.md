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

### What each person gets
| Who | Where | What |
|---|---|---|
| Reporter | `/report`, `/track/CODE`, `/me` | One screen: photo, one line (typed or spoken), GPS plus address and PIN with a live check. Critical cases are auto-sent to the best partner. Live progress through rescue and treatment. |
| Hospital or rescue group | `/portal/ID` | Incoming requests (accept, or decline with a reason), active rescues with a satellite route, a treatment ward (admitted, diagnostics, surgery, recovering, discharged), and history. |
| Coordinator | `/dashboard` | Live queue, satellite 3D map, dispatch log (every request: who sent it, when, the response time and the decline reason), partner performance, and a full case history. |
| Public | `/`, `/partners`, `/partners/ID` | Galaxy-paw landing, partner directory with services, hours, capacity and how each partner handles a case. |

### Location check
GPS is reverse-geocoded (OpenStreetMap Nominatim), and the PIN is looked up in India Post's directory. The typed address and PIN are matched loosely against both: spelling slips like "Kormangala" and neighbouring PINs count as "near", not "wrong". With no GPS, the address and PIN are checked against each other and turned into coordinates. Coordinates go to OpenStreetMap and the PIN to India Post; nothing else about the reporter is sent.

### Voice reporting
Set `ELEVENLABS_API_KEY` in `.env.local` to transcribe one-line voice reports with ElevenLabs Scribe v3 (English, Hindi, Kannada and mixes). The quickest way to set it is `npx -y @elevenlabs/cli@latest onboard init` in this folder. Without a key the form uses the browser's own speech recognition, which works in Chrome.

### Design and 3D
- **Landing hero:** the vgpu Spiral Galaxy technique, with stars converging into a paw (`app/hero/galaxy/`, adapted from the vgpu example, MIT). There's a pre-rendered fallback for phones without WebGPU or with reduced motion on.
- **Maps:** satellite imagery (Esri World Imagery with road and place-name overlays) on every map; the command centre can switch to streets. Check Esri's terms before any production use.
- **Dashboard 3D map:** deck.gl (hotspot columns, arcs, pulsing critical cases) on MapLibre with free OpenFreeMap tiles. MapLibre's worker is copied to `public/` by the `predev`/`prebuild` scripts.
- **Motion** for animation, **Sonner** for pop-up alerts, **cmdk** for the ⌘K palette, **Lenis** for smooth scrolling on the landing page only, **Lucide** icons. Every animation respects the phone's "reduce motion" setting.
- **Demo helpers on the dashboard:** *Simulate surge* (10 labelled demo reports over about 20 seconds, using the free keyword analyser), a dark theme, J/K/A keys, and ⌘K search.

Logic lives in `lib/` (`triage.ts`, `matching.ts`, `duplicates.ts`, `workflow.ts`, `ai.ts`), covered by `npm test`.
Demo data: the **Reset demo data** button on the dashboard, or delete `data/db.json`.

## Docs
`docs/PRD.md` · `docs/AI_SPEC.md` · `docs/ARCHITECTURE.md` · `docs/DECISIONS.md` (what changed from the ERC design) · `docs/PLAN.md` · `docs/DEMO_RUNBOOK.md`
