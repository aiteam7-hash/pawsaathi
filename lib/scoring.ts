import type { Incident, Org } from "./schemas";

/**
 * Rescue score, 0-100, computed on read from the case history (never stored, so it can't go stale).
 * Higher scores win more requests in matching. Admin adjustments (penalties or credit) are added on top.
 */
export const BASE_SCORE = 70;
export const ESCALATE_MS = (Number(process.env.ESCALATE_MINUTES) || 10) * 60_000;

export type ScoreTier = "top" | "reliable" | "watch" | "at_risk";
export const TIER_LABEL: Record<ScoreTier, string> = { top: "Top responder", reliable: "Reliable", watch: "Needs improvement", at_risk: "At risk" };
export const tierOf = (score: number): ScoreTier => (score >= 85 ? "top" : score >= 65 ? "reliable" : score >= 45 ? "watch" : "at_risk");

export type OrgScore = {
  score: number;
  tier: ScoreTier;
  stats: { requests: number; accepted: number; declined: number; ignored: number; resolved: number; cannotLocate: number; rated: number; avgStars: number | null; medianAcceptMin: number | null };
  breakdown: { label: string; delta: number }[];
};

export function orgScore(org: Org, incidents: Incident[], now = Date.now()): OrgScore {
  const s: OrgScore["stats"] = { requests: 0, accepted: 0, declined: 0, ignored: 0, resolved: 0, cannotLocate: 0, rated: 0, avgStars: null, medianAcceptMin: null };
  const acceptMins: number[] = [];
  const stars: number[] = [];
  for (const inc of incidents) {
    for (const r of inc.requests) {
      if (r.orgId !== org.id) continue;
      s.requests++;
      if (r.status === "accepted") {
        s.accepted++;
        if (r.respondedAt) acceptMins.push((Date.parse(r.respondedAt) - Date.parse(r.sentAt)) / 60_000);
      } else if (r.status === "declined") s.declined++;
      else if (now - Date.parse(r.sentAt) > ESCALATE_MS) s.ignored++;
    }
    if (inc.assignedOrgId === org.id) {
      if (inc.status === "resolved") s.resolved++;
      if (inc.status === "cannot_locate") s.cannotLocate++;
      if (inc.rating) stars.push(inc.rating.stars);
    }
  }
  acceptMins.sort((a, b) => a - b);
  s.medianAcceptMin = acceptMins.length ? acceptMins[Math.floor(acceptMins.length / 2)] : null;
  s.rated = stars.length;
  s.avgStars = stars.length ? stars.reduce((a, b) => a + b, 0) / stars.length : null;

  const breakdown: OrgScore["breakdown"] = [{ label: "Starting score", delta: BASE_SCORE }];
  const add = (label: string, delta: number) => delta && breakdown.push({ label, delta });
  add(`${s.accepted} request${s.accepted === 1 ? "" : "s"} accepted`, 2 * s.accepted);
  add(`${s.resolved} rescue${s.resolved === 1 ? "" : "s"} resolved`, 4 * s.resolved);
  add(`${s.declined} declined`, -1 * s.declined);
  add(`${s.ignored} left unanswered past ${ESCALATE_MS / 60_000} min`, -3 * s.ignored);
  add(`${s.cannotLocate} animal${s.cannotLocate === 1 ? "" : "s"} not found`, -2 * s.cannotLocate);
  if (s.medianAcceptMin !== null) add(`Typical response ${Math.round(s.medianAcceptMin)} min`, s.medianAcceptMin <= 5 ? 5 : s.medianAcceptMin <= 10 ? 2 : s.medianAcceptMin > 30 ? -3 : 0);
  for (const st of stars) add(`Case rated ${st}/5`, (st - 3) * 3);
  for (const a of org.scoreAdjustments ?? []) add(`Admin: ${a.reason}`, a.delta);

  const score = Math.round(Math.min(100, Math.max(0, breakdown.reduce((t, b) => t + b.delta, 0))));
  return { score, tier: tierOf(score), stats: s, breakdown };
}

/** Scores for every org, cached per data snapshot so list views don't recompute them per case. */
const cache = new WeakMap<object, Record<string, number>>();
export function scoreMap(db: { orgs: Org[]; incidents: Incident[] }, now = Date.now()) {
  let m = cache.get(db);
  if (!m) {
    m = Object.fromEntries(db.orgs.map((o) => [o.id, orgScore(o, db.incidents, now).score]));
    cache.set(db, m);
  }
  return m;
}

/** Can this org receive rescue requests right now? */
export function isAvailable(org: Org, now = Date.now()) {
  return effectiveStatus(org, now) === "active";
}

/** Suspensions end by themselves when the date passes. */
export function effectiveStatus(org: Org, now = Date.now()) {
  if (org.status === "suspended" && org.suspendedUntil && Date.parse(org.suspendedUntil) <= now) return "active" as const;
  return org.status ?? "active";
}
