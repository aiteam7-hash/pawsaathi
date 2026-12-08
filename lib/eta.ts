import { distanceKm } from "./matching";
import type { Incident, Org } from "./schemas";

// shortcut: a flat city speed, no traffic data; swap in a routing API before real use.
export const CITY_KMH = 22;
export const PREP_MIN = 4;
const ROAD_FACTOR = 1.35; // roads are longer than the straight line

export type Eta = { minutes: number; progress: number; distanceKm: number; from: { lat: number; lng: number }; to: { lat: number; lng: number }; arrived: boolean };

/** Estimated arrival for the accepted team, and how far along the route the vehicle should be (0..1). */
export function rescueEta(inc: Incident, org: Org | undefined, now = Date.now()): Eta | undefined {
  if (!org || inc.report.lat === undefined || inc.report.lng === undefined) return;
  if (!["accepted", "en_route", "on_site"].includes(inc.status)) return;
  const to = { lat: inc.report.lat, lng: inc.report.lng };
  const km = distanceKm(org, to) * ROAD_FACTOR;
  const travel = (km / CITY_KMH) * 60;
  if (inc.status === "on_site") return { minutes: 0, progress: 1, distanceKm: km, from: org, to, arrived: true };
  if (inc.status === "accepted") return { minutes: Math.ceil(PREP_MIN + travel), progress: 0, distanceKm: km, from: org, to, arrived: false };
  const left = inc.events.findLast((e) => e.type === "en_route")?.at;
  const elapsed = left ? (now - Date.parse(left)) / 60_000 : 0;
  const progress = Math.min(0.97, Math.max(0, elapsed / Math.max(travel, 1))); // never show "arrived" until they say so
  return { minutes: Math.max(1, Math.ceil(travel - elapsed)), progress, distanceKm: km, from: org, to, arrived: false };
}
