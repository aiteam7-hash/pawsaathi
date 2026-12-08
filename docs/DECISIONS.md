# Decisions: what changed from ERC and why

| ERC (flood coordination) | PawSaathi | Why |
|---|---|---|
| Citizen signs in | **No sign-in** to report | The brief asks for "minimal steps in stressful situations" |
| Photo upload was a "cut first" item | **Photo + vision AI is the core** | Capability 2 requires photo analysis |
| Coordinator assigns volunteers | **Orgs (NGO/shelter/vet/wildlife) receive and accept requests** | Capability 3 is about connecting to rescue organisations |
| Supabase + PostGIS + RLS | **JSON file store** behind `lib/store.ts` | Mock data is allowed; demo reliability beats infrastructure. Swappable later. |
| Merge / unmerge with transactions | **Link / unlink duplicate** (one field) | Same human-in-the-loop idea at a fraction of the code |
| Free-form AI follow-ups | **Fixed question bank; AI picks which to ask** | Answers stay structured, so rules can use them and tests can check them |
| Kept from ERC unchanged | Original report never altered · AI extracts, rules decide · reasons shown · missing info ≠ safe · no auto-merge · AI failure goes to manual review · full event history · synthetic data only | These were ERC's best ideas |

Open questions for the team:
1. The hackathon deadline and the size of the team, which set the cut line in PLAN.md.
2. Whether to deploy publicly (that needs a real database) or demo from a laptop.
