import { duplicateCandidates } from "./duplicates";
import { rescueEta } from "./eta";
import { recommendOrgs } from "./matching";
import { scoreMap } from "./scoring";
import type { Incident, Org } from "./schemas";
type DB = { orgs: Org[]; incidents: Incident[] };
import { effectiveSignals, pickFollowUps, triage } from "./triage";
import { applyAction, isOpen } from "./workflow";

export const ESCALATE_MINUTES = Number(process.env.ESCALATE_MINUTES) || 10;

/** Everything derived (triage, matches, duplicates, overdue flags) is computed on read so it never goes stale. */
export function incidentView(inc: Incident, db: DB, now = Date.now()) {
  const linked = db.incidents.filter((i) => i.duplicateOf === inc.id);
  const t = triage(inc, linked, now);
  const active: Record<string, number> = {};
  for (const i of db.incidents) if (i.assignedOrgId && ["accepted", "en_route", "on_site", "in_treatment"].includes(i.status)) active[i.assignedOrgId] = (active[i.assignedOrgId] ?? 0) + 1;
  const orgById = new Map<string, Org>(db.orgs.map((o) => [o.id, o]));
  return {
    ...inc,
    triage: t,
    signals: effectiveSignals(inc),
    followUps: pickFollowUps(inc),
    // a partner that already declined this case is never recommended for it again
    recommendations: isOpen(inc.status) && !inc.assignedOrgId ? recommendOrgs(inc, t.level, db.orgs.filter((o) => !inc.requests.some((r) => r.orgId === o.id && r.status === "declined")), active, 3, scoreMap(db, now)) : [],
    duplicates: duplicateCandidates(inc, db.incidents),
    linkedReports: linked.map((i) => ({ id: i.id, code: i.code, description: i.report.description, createdAt: i.createdAt })),
    duplicateOfCode: inc.duplicateOf ? db.incidents.find((i) => i.id === inc.duplicateOf)?.code : undefined,
    requests: inc.requests.map((r) => ({
      ...r,
      orgName: orgById.get(r.orgId)?.name ?? r.orgId,
      overdue: r.status === "sent" && now - Date.parse(r.sentAt) > ESCALATE_MINUTES * 60_000,
    })),
    assignedOrg: inc.assignedOrgId ? orgById.get(inc.assignedOrgId) : undefined,
    eta: rescueEta(inc, inc.assignedOrgId ? orgById.get(inc.assignedOrgId) : undefined, now),
  };
}
export type IncidentView = ReturnType<typeof incidentView>;

export const AUTO_DISPATCH = "Auto-dispatch";

/**
 * Critical and high cases go straight to the best-matched org so no time is lost waiting for the reporter.
 * Rules decide (never the LLM); the org still has to confirm, so "Request sent" stays distinct from "Confirmed".
 */
export function autoDispatch(inc: Incident, db: DB): string | undefined {
  if (inc.requests.length || !isOpen(inc.status)) return;
  const v = incidentView(inc, db);
  const top = v.recommendations[0];
  if (!top || !["critical", "high"].includes(v.triage.level)) return;
  applyAction(inc, { type: "send_request", orgId: top.org.id, actor: AUTO_DISPATCH }, db.orgs, db.incidents);
  return top.org.name;
}

/** What the citizen tracking page may see: no reporter contact details. */
export function publicView(v: IncidentView) {
  const report = { ...v.report };
  delete report.reporterPhone;
  delete report.reporterName;
  delete report.reporterEmail;
  return { ...v, report, linkedReports: v.linkedReports.length, events: v.events.filter((e) => e.type !== "note") };
}
export type PublicIncidentView = ReturnType<typeof publicView>;

/** An org as the public may see it: no owner email, admin notes or AI review. */
export const publicOrg = ({ ownerEmail: _e, scoreAdjustments: _s, aiReview: _a, statusReason: _r, certificate: _c, ...o }: Org) => o;
