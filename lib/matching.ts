import type { Incident, Level, Org } from "./schemas";
import { BASE_SCORE, isAvailable, TIER_LABEL, tierOf } from "./scoring";
import { effectiveSignals } from "./triage";

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const CAPABILITY_LABEL: Record<string, string> = {
  ambulance: "Has an animal ambulance",
  emergency_vet: "Emergency vet on site",
  rescue_equipment: "Has rescue equipment (ropes, nets, ladders)",
  large_animal: "Handles large animals",
  snake_handling: "Trained snake handlers",
  bird_care: "Specialises in birds",
  wildlife: "Licensed for wildlife",
  major_treatment: "Can handle major treatment",
  surgery: "Has surgery facilities",
  minor_treatment: "Can treat minor injuries",
  operation_team: "Has an operation team for difficult rescues",
};

/** Capabilities an org has, including ones implied by its registered teams and treatment levels. */
export function orgCaps(org: Org) {
  const caps = new Set(org.capabilities);
  const lv = org.treatmentLevels ?? [];
  if (lv.includes("surgery")) caps.add("surgery");
  if (lv.includes("major") || lv.includes("surgery")) caps.add("major_treatment");
  if (lv.includes("minor") || lv.includes("major")) caps.add("minor_treatment");
  if ((org.teams?.operation ?? 0) > 0) caps.add("operation_team");
  return caps;
}

/** Capability groups the case needs; an org earns each group's bonus once if it has any capability in it. */
export function neededCapabilities(inc: Incident, level: Level): { caps: string[]; bonus: number }[] {
  const needs: { caps: string[]; bonus: number }[] = [];
  const a = inc.analysis?.status === "done" ? inc.analysis : null;
  const speciesCap = { cattle: "large_animal", snake: "snake_handling", bird: "bird_care", monkey: "wildlife", other_wildlife: "wildlife" }[a?.species as string];
  if (speciesCap) needs.push({ caps: [speciesCap], bonus: 25 }); // the right handler for the animal matters most
  if (level === "critical") needs.push({ caps: ["ambulance", "emergency_vet"], bonus: 20 });
  if (effectiveSignals(inc).trapped.value === "yes") needs.push({ caps: ["rescue_equipment", "operation_team"], bonus: 15 });
  // AI routing hint: how much care the animal needs decides which kind of facility should get it.
  if (a?.treatmentNeed === "major") needs.push({ caps: ["major_treatment", "surgery", "emergency_vet"], bonus: 15 });
  else if (a?.treatmentNeed === "minor") needs.push({ caps: ["minor_treatment", "emergency_vet"], bonus: 6 });
  return needs;
}

export type Recommendation = { org: Org; score: number; distanceKm: number | null; reasons: string[]; activeCases: number };
export const MAX_DISTANCE_KM = 25;

export function recommendOrgs(inc: Incident, level: Level, orgs: Org[], activeCases: Record<string, number>, limit = 3, scores: Record<string, number> = {}): Recommendation[] {
  const species = inc.analysis?.status === "done" ? inc.analysis.species : "unknown";
  const needs = neededCapabilities(inc, level);
  const urgent = level === "critical" || level === "high";
  const hasPoint = inc.report.lat !== undefined && inc.report.lng !== undefined;

  return orgs
    .filter((o) => isAvailable(o)) // pending, suspended and banned orgs never get requests
    .filter((o) => o.species.includes("all") || species === "unknown" || species === "other" || o.species.includes(species))
    .map((org) => {
      const reasons: string[] = [];
      let score = 0;
      const d = hasPoint ? distanceKm({ lat: inc.report.lat!, lng: inc.report.lng! }, org) : null;
      if (d !== null) {
        score -= 4 * d;
        reasons.push(`${d.toFixed(1)} km away`);
      } else reasons.push("Distance unknown (no GPS)");
      const caps = orgCaps(org);
      for (const n of needs) {
        const has = n.caps.filter((c) => caps.has(c));
        if (!has.length) continue;
        score += n.bonus;
        has.forEach((c) => reasons.push(CAPABILITY_LABEL[c] ?? c));
      }
      if (urgent && org.open24h) {
        score += 15;
        reasons.push("Open 24 hours");
      }
      // Rescue score: better track records get more requests.
      const sc = scores[org.id];
      if (sc !== undefined) {
        score += 0.4 * (sc - BASE_SCORE);
        reasons.push(`Rescue score ${sc} (${TIER_LABEL[tierOf(sc)]})`);
      }
      const active = activeCases[org.id] ?? 0;
      if (active >= org.capacity) score -= 8 * (active - org.capacity + 1);
      reasons.push(`${active} of ${org.capacity} rescue slots busy (simulated)`);
      return { org, score, distanceKm: d, reasons, activeCases: active };
    })
    .filter((r) => r.distanceKm === null || r.distanceKm <= MAX_DISTANCE_KM)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
