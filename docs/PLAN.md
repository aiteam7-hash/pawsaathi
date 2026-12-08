# Build plan

Status: ✅ done · 🟡 in progress · ⬜ todo. Work strictly top-down. Don't start P1 until the P0 demo runs end to end.

## P0: the demo must work
- ✅ Pack rewritten for animal rescue
- ✅ App scaffold, data model, JSON store, seed data (orgs + about 15 incidents)
- ✅ AI analysis (Claude vision) + demo analyser with no key
- ✅ Follow-up questions, triage rules, org matching, duplicate candidates (unit-tested)
- ✅ Citizen report flow, tracking page, rescue request (copy / WhatsApp)
- ✅ Org dashboard: queue, detail, accept/decline, status, override, duplicates, events, map
- ⬜ Add `ANTHROPIC_API_KEY` and test the real photo analysis (not yet run: no key on the build machine)
- ⬜ Run the full demo on a phone (camera, GPS) over the local network
- ⬜ Test with 5 real animal photos (dog, cow, bird, snake, cat) and tune the prompt

## Design upgrade (done)
- ✅ vgpu WebGPU city hero, live counters, scroll story, feature grid, logo, display font
- ✅ Report: AI-scan overlay, live urgency badge, tap-to-pin map, progress bar, voice waveform, animated tick
- ✅ Track: animated stepper, route map, status pop-ups, formatted request card
- ✅ Dashboard: deck.gl 3D map, Simulate surge, NEW highlights, critical pop-ups and beep, action bar and tabs, J/K/A keys, ⌘K palette, dark theme
- ✅ Reduced-motion support everywhere, page crossfades (React ViewTransition)

## P1: differentiators
- ⬜ `npm run eval`: 30+ labelled cases, critical-case recall slide
- ⬜ Geocode the typed landmark when GPS is off (today: "distance unknown")
- ⬜ Real-time feel: dashboard auto-refresh is in; add a sound or badge for new critical cases
- ⬜ Hindi/Kannada UI strings for the citizen flow (voice input is already in)
- ⬜ Photo-based duplicate hint (ask the AI whether two photos look like the same animal)

## P2: only if time is left
- ⬜ Volunteer registration (transport helpers)
- ⬜ Public deploy (move the store to Supabase)

## Cut order if late
P2 → photo duplicate hint → Hindi/Kannada UI → map polish. **Never cut**: report persistence, the AI-failure fallback, triage reasons, the three-state labels, or the seeded multi-incident scenario.
