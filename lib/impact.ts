import { z } from "zod";
import { computeHotspots } from "./hotspots";
import { structured } from "./llm";
import type { Incident, Org } from "./schemas";
import { effectiveStatus, orgScore, TIER_LABEL } from "./scoring";

/** Numbers for the impact report and the public impact counters. Everything is computed from case records. */
export function impactStats(db: { orgs: Org[]; incidents: Incident[] }, sinceDays = 30, now = Date.now()) {
  const since = now - sinceDays * 86_400_000;
  const all = db.incidents.filter((i) => !i.duplicateOf);
  const inPeriod = all.filter((i) => Date.parse(i.createdAt) >= since);
  const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null);
  const firstAccept = inPeriod.flatMap((i) => {
    const r = i.requests.find((x) => x.status === "accepted" && x.respondedAt);
    return r ? [(Date.parse(r.respondedAt!) - Date.parse(i.createdAt)) / 60_000] : [];
  });
  const firstRequest = inPeriod.flatMap((i) => (i.requests[0] ? [(Date.parse(i.requests[0].sentAt) - Date.parse(i.createdAt)) / 60_000] : []));
  const bySpecies: Record<string, number> = {};
  const byLang: Record<string, number> = {};
  let aiCost = 0, aiCalls = 0;
  for (const i of inPeriod) {
    const a = i.analysis?.status === "done" ? i.analysis : null;
    bySpecies[a?.species ?? "unknown"] = (bySpecies[a?.species ?? "unknown"] ?? 0) + 1;
    if (a) byLang[a.language] = (byLang[a.language] ?? 0) + 1;
    if (a?.usage) { aiCost += a.usage.costUsd; aiCalls++; }
  }
  const resolved = inPeriod.filter((i) => i.status === "resolved").length;
  const treated = inPeriod.filter((i) => i.treatment?.length).length;
  const teams = db.orgs.map((o) => ({ name: o.name, status: effectiveStatus(o, now), ...orgScore(o, db.incidents, now) })).sort((a, b) => b.score - a.score);
  return {
    periodDays: sinceDays,
    reports: inPeriod.length, resolved, treated,
    open: inPeriod.filter((i) => ["new", "request_sent", "accepted", "en_route", "on_site", "in_treatment"].includes(i.status)).length,
    resolutionRate: inPeriod.length ? Math.round((resolved / inPeriod.length) * 100) : 0,
    medianMinutesToRequest: median(firstRequest), medianMinutesToAccept: median(firstAccept),
    bySpecies, byLanguage: byLang,
    animalsRecognised: new Set(all.filter((i) => i.animalId).map((i) => i.animalId)).size,
    activeTeams: teams.filter((t) => t.status === "active").length,
    topTeams: teams.filter((t) => t.status === "active").slice(0, 5).map((t) => ({ name: t.name, score: t.score, tier: TIER_LABEL[t.tier], resolved: t.stats.resolved })),
    atRiskTeams: teams.filter((t) => t.tier === "at_risk").map((t) => t.name),
    hotspots: computeHotspots(inPeriod.length ? inPeriod : all, now).slice(0, 5).map((h) => ({ area: h.area, count: h.count, urgent: h.urgent, peakHours: h.peakHours, topTypes: h.topTypes })),
    ai: { analysedByAi: aiCalls, costUsd: Math.round(aiCost * 10000) / 10000, costPerReportInr: aiCalls ? Math.round((aiCost / aiCalls) * 85 * 100) / 100 : 0 },
  };
}
export type ImpactStats = ReturnType<typeof impactStats>;

const Narrative = z.object({ headline: z.string(), summary: z.string(), wins: z.array(z.string()), concerns: z.array(z.string()), recommendations: z.array(z.string()) });

export async function impactNarrative(s: ImpactStats, audience: string) {
  const res = await structured({
    system: `You write the monthly impact report of PawSaathi, an AI-assisted animal rescue network in India, for ${audience}.
Use ONLY the numbers given; never invent figures. Be concrete and honest, including what isn't working.
headline: one line. summary: one paragraph (80-140 words). wins, concerns, recommendations: 3-5 short bullets each. Recommendations should be actionable (e.g. station an ambulance at a hotspot at peak hours, onboard a team in an under-served area, a road-safety request to the city).`,
    text: JSON.stringify(s),
    schema: Narrative,
    maxTokens: 2000,
    timeoutMs: 50_000,
  });
  return res.ok ? { ...res.data, provider: res.provider } : null;
}
