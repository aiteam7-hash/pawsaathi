import { distanceKm } from "./matching";
import type { Incident } from "./schemas";

export const DUP_RADIUS_M = 300;
export const DUP_WINDOW_H = 12;
const OPEN = new Set(["new", "request_sent", "accepted", "en_route", "on_site"]);

const words = (s: string) => new Set(s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2));
export function jaccard(a: string, b: string) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach((w) => B.has(w) && inter++);
  return inter / (A.size + B.size - inter);
}

const speciesOf = (i: Incident) => (i.analysis?.status === "done" ? i.analysis.species : "unknown");

export type DuplicateCandidate = { id: string; code: string; reasons: string[] };

/** Suggestions only. A human links them. */
export function duplicateCandidates(inc: Incident, all: Incident[]): DuplicateCandidate[] {
  if (inc.report.lat === undefined || inc.report.lng === undefined || inc.duplicateOf) return [];
  const here = { lat: inc.report.lat, lng: inc.report.lng };
  return all
    .filter((o) => o.id !== inc.id && !o.duplicateOf && OPEN.has(o.status) && o.report.lat !== undefined && o.report.lng !== undefined)
    .flatMap((o) => {
      const m = distanceKm(here, { lat: o.report.lat!, lng: o.report.lng! }) * 1000;
      const hours = Math.abs(Date.parse(inc.createdAt) - Date.parse(o.createdAt)) / 3_600_000;
      const s1 = speciesOf(inc), s2 = speciesOf(o);
      const sameSpecies = s1 === s2 || s1 === "unknown" || s2 === "unknown";
      if (m > DUP_RADIUS_M || hours > DUP_WINDOW_H || !sameSpecies) return [];
      const reasons = [`${Math.round(m)} m apart`, hours < 1 ? `${Math.round(hours * 60)} min apart` : `${hours.toFixed(1)} h apart`, s1 === s2 ? `Both look like: ${s1}` : "One report's animal is unclear"];
      const j = jaccard(inc.report.description, o.report.description);
      if (j >= 0.2) reasons.push(`Similar wording (${Math.round(j * 100)}% word overlap)`);
      return [{ id: o.id, code: o.code, reasons }];
    });
}
