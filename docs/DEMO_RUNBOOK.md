# Demo runbook

## Before the demo
1. `npm run dev`. On the dashboard, click **Reset demo data**.
2. Set `ANTHROPIC_API_KEY` in `.env.local` and do one test report. If there is no network or key, the app shows "Demo analysis mode". Say so; don't hide it.
3. Have 2 photos ready on the phone: an injured dog on a road, and a bird tangled in kite string.
4. Open the dashboard on the laptop and keep the phone in hand for the citizen side.

## Scenario 1: single incident (about 2 min)
1. Phone: **Report an animal** → photo → speak "dog hit by a bike near the signal, not getting up" → GPS → *Analyse*.
2. Show the AI card: species, observations with **photo/text source**, "not a veterinary diagnosis".
3. Answer the follow-ups (e.g. *Bleeding heavily? Yes*). The urgency changes to **Critical**, with reasons.
4. Show the recommended orgs and why each is ranked: distance, ambulance, 24h. Tap **Send request**. The status reads *Request sent, awaiting confirmation*.
5. Laptop: the case is at the top of the queue. As that org, click **Accept** → *En route*.
6. Phone: refresh the tracking page. It shows **Confirmed by …, en route**. Point out that the three states are kept distinct.

## Scenario 2: multiple incidents (about 2 min)
1. Dashboard: about 15 cases ranked. Explain the score: level + waiting time + linked reports. **Needs-info cases rank above medium**, because missing information is not safety.
2. Open the dog in Koramangala, which has a duplicate suggestion: "120 m apart, 25 min apart, same species". **Link** it, and the case now shows 2 reports.
3. Show an **overdue** request (no reply in 10 min) → send it to the next recommended org.
4. Override a priority with a reason, then show the event history.
5. Switch to the map view.

## Presentation outline (5 slides)
1. The problem and the two users (the citizen on the street, the overloaded rescuer).
2. The product and its two workflows, with screenshots.
3. **How the AI is used and where humans decide**: the AI extracts with evidence → rules rank → a human confirms, links, overrides and accepts.
4. Decisions and trade-offs: the fixed question bank, rules over model priority, no sign-in, a JSON store.
5. What works, what is simulated (orgs, responses, no real dispatch), eval results, and what's next.

## Claims to avoid
- "Diagnoses", "saves X animals", "connected to real NGOs or 1962", "real-time dispatch".
- Say instead: "suggests", "simulated organisations", "decision support for rescuers".
