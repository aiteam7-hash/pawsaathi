# PRD: PawSaathi *(working name)*

AI-assisted animal rescue coordination for the Mesa Venture League AI Hackathon (Animal Rescue Challenge).
Pilot area: Bengaluru. Every organisation, availability figure and status update in the demo is **simulated**, as the brief allows.

## 1. Problem

Someone finds an injured, sick or stranded animal. They don't know who to call, how urgent it is, or what to tell them.
Rescue groups receive vague reports ("dog hurt near the signal"). They can't tell which of 15 messages matters most, and several of those messages describe the same animal.

## 2. Users

| User | Situation | Needs |
|---|---|---|
| **Citizen** | Stressed, on the street, on a phone, maybe on a busy road | Report in under 60 seconds, with no account. Know that help is coming and what to do meanwhile. |
| **Rescue organisation** (NGO, shelter, vet, forest-department wildlife cell) | Few people and ambulances, many requests | One ranked queue, complete reports, and a reason for every ranking. Accept, decline and update cases fast. |

## 3. Product goal: one reliable end-to-end flow

**Photo + words + location → saved immediately → AI reads the photo and text → 1–3 one-tap follow-up questions → transparent urgency with reasons → matched rescue orgs → request sent → org confirms → status updates visible to the citizen.**

The judges asked for "a reliable end-to-end experience over numerous incomplete features". This flow comes first; everything else is secondary.

## 4. Core capabilities (map to the brief)

### C1: Report an animal in need
- No sign-in. One screen: photo (camera or gallery), description (typed or **voice in English/Hindi/Kannada**), location (GPS, or a typed landmark if GPS is denied).
- The report is **saved before AI runs**. If AI is down, the report still exists and goes to manual review.
- The system finds missing information and asks **at most 3 one-tap follow-up questions**, chosen from a fixed bank by what is still unknown (see AI_SPEC §4). The citizen can skip them.
- Optional name and phone number, shown to rescuers only.

### C2: AI analysis and prioritisation
- AI (vision + text) returns the likely species, incident type, observed signals with evidence and source (photo or text), a summary, missing information and a confidence level.
- **The AI does not set the priority.** Deterministic rules turn signals and answers into `critical / high / medium / low / needs-info`, each with listed reasons.
- Every AI output is labelled "AI suggestion, not confirmed, not a veterinary diagnosis".
- A rescuer can override the priority, and must give a reason.

### C3: Connect to rescue support
- Rank simulated orgs by species handled, required capability (ambulance, snake handling, large animals…), distance, open hours and current load. Show the reasons.
- Generate a **structured rescue request** (summary, signals, location link, reporter contact). The citizen can send it in-app, copy it, or share it to WhatsApp.
- Org dashboard: ranked queue, map, detail view, accept/decline, status updates, duplicate linking, priority override, full event history.
- **Three states kept visually distinct**: *Recommended* (the AI's suggestion), *Request sent* (awaiting reply), *Confirmed* (an org accepted). If no reply comes within the escalation window, the case is flagged so it can go to the next org.

## 5. Beyond the basics (in scope, after the core works)
1. **Duplicate grouping**: nearby reports of the same species close in time are suggested as duplicates, with reasons. A human links them; nothing merges automatically. A linked case shows "N reports".
2. **Escalation**: unanswered requests are flagged after N minutes (configurable).
3. **Citizen tracking page**: a live status timeline through a link.
4. **Vetted safety card**: fixed, pre-written "while you wait" guidance for each species group. It is not AI-generated, so it can't drift into vet advice.
5. **Multilingual voice input** through the browser's speech recognition.

## 6. Non-goals
- Real NGO, vet, 1962 animal helpline or forest-department integration.
- Veterinary diagnosis or treatment advice.
- Real authentication or multiple tenants. The org "login" is a simulated picker.
- Payments, donations, adoption, volunteer marketplace (volunteer registration is P2 at most).

## 7. Success criteria for the demo
- Scenario 1 (single incident) runs end to end in under 2 minutes, with real AI on a real photo.
- Scenario 2 (multiple incidents): about 15 seeded cases. The queue order is explainable, duplicates are surfaced, one request is overdue, and an override is shown.
- The app still works with no API key: it shows a clearly labelled demo analysis mode.
- We measure triage on 30+ labelled synthetic cases and present critical-case recall honestly (AI_SPEC §7).
