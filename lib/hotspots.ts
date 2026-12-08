import { z } from "zod";
import { structured } from "./llm";
import type { Incident, Org } from "./schemas";
import { orgScore } from "./scoring";
import { triage } from "./triage";

/**
 * Where and when animals get hurt. Cases are grouped into ~550 m cells; each hotspot gets a risk score
 * (count, weighted by urgency and recency), its busiest hours and days, and the main kinds of incident.
 * The AI then writes a short reading for coordinators and suggests where to keep teams ready.
 */
const CELL = 0.005; // degrees ≈ 550 m
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const IST = 5.5 * 3_600_000;

export type Hotspot = {
  id: string; lat: number; lng: number; area: string; count: number; urgent: number; risk: number;
  peakHours: string; peakDays: string; topTypes: string[]; topSpecies: string[]; codes: string[];
};

export function computeHotspots(incidents: Incident[], now = Date.now()): Hotspot[] {
  const cells = new Map<string, Incident[]>();
  for (const i of incidents) {
    if (i.report.lat === undefined || i.report.lng === undefined || i.duplicateOf) continue;
    const k = `${Math.round(i.report.lat / CELL)}:${Math.round(i.report.lng / CELL)}`;
    cells.set(k, [...(cells.get(k) ?? []), i]);
  }
  const top = <T extends string>(xs: T[], n = 2) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>())].sort((a, b) => b[1] - a[1]).slice(0, n).map(([x]) => x);
  return [...cells.entries()].map(([k, list]) => {
    const hours = list.map((i) => new Date(Date.parse(i.createdAt) + IST).getUTCHours());
    const days = list.map((i) => DAY[new Date(Date.parse(i.createdAt) + IST).getUTCDay()]);
    const urgent = list.filter((i) => ["critical", "high"].includes(triage(i, [], now).level)).length;
    const recency = list.reduce((t, i) => t + Math.exp(-(now - Date.parse(i.createdAt)) / (30 * 86_400_000)), 0);
    const h = top(hours.map(String), 1)[0];
    const done = list.filter((i) => i.analysis?.status === "done").map((i) => i.analysis as Extract<Incident["analysis"], { status: "done" }>);
    return {
      id: k,
      lat: list.reduce((t, i) => t + i.report.lat!, 0) / list.length,
      lng: list.reduce((t, i) => t + i.report.lng!, 0) / list.length,
      area: top(list.map((i) => (i.report.locationText || "").split(",").slice(-1)[0].trim()).filter(Boolean) as string[], 1)[0] ?? "Unnamed area",
      count: list.length, urgent,
      risk: Math.round((list.length + 2 * urgent + 3 * recency) * 10) / 10,
      peakHours: h !== undefined ? `${String(h).padStart(2, "0")}:00–${String((Number(h) + 3) % 24).padStart(2, "0")}:00` : "-",
      peakDays: top(days, 2).join(", "),
      topTypes: top(done.map((a) => a.incidentType.replace("_", " "))),
      topSpecies: top(done.map((a) => a.species)),
      codes: list.map((i) => i.code).slice(0, 12),
    };
  }).sort((a, b) => b.risk - a.risk);
}

const Reading = z.object({ narrative: z.string(), recommendations: z.array(z.string()) });

export async function hotspotReading(spots: Hotspot[], orgs: Org[], incidents: Incident[]) {
  const teams = orgs.filter((o) => (o.status ?? "active") === "active").map((o) => ({ name: o.name, area: o.area, lat: o.lat, lng: o.lng, open24h: o.open24h, score: orgScore(o, incidents).score }));
  const res = await structured({
    system: `You advise an animal-rescue coordinator in an Indian city. You get incident hotspots (risk-ranked, with busiest hours and days) and the rescue teams with their locations.
narrative: 3-5 plain sentences: where and when most animals get hurt, what kinds of incidents, and any pattern (e.g. evening road accidents near signals).
recommendations: 3-5 concrete, actionable suggestions: where to station an ambulance at what time, which team is closest to each hotspot, where a speed-breaker / signage request to the city could help, where feeding or sterilisation drives could reduce cases.
Use only the data given. Name places and teams exactly as given. No medical advice.`,
    text: JSON.stringify({ hotspots: spots.slice(0, 8), teams }),
    schema: Reading,
    maxTokens: 1500,
  });
  return res.ok ? { ...res.data, provider: res.provider } : null;
}
