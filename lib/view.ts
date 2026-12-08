import { duplicateCandidates } from "./duplicates";
import { recommendOrgs } from "./matching";
import type { Incident, Org } from "./schemas";
import type { DB } from "./store";
import { effectiveSignals, pickFollowUps, triage } from "./triage";
import { isOpen } from "./workflow";

export const ESCALATE_MINUTES = Number(process.env.ESCALATE_MINUTES) || 10;

/** Everything derived (triage, matches, duplicates, overdue flags) is computed on read so it never goes stale. */
export function incidentView(inc: Incident, db: DB, now = Date.now()) {
  const linked = db.incidents.filter((i) => i.duplicateOf === inc.id);
  const t = triage(inc, linked, now);
  const active: Record<string, number> = {};
  for (const i of db.incidents) if (i.assignedOrgId && ["accepted", "en_route", "on_site"].includes(i.status)) active[i.assignedOrgId] = (active[i.assignedOrgId] ?? 0) + 1;
  const orgById = new Map<string, Org>(db.orgs.map((o) => [o.id, o]));
  return {
    ...inc,
    triage: t,
    signals: effectiveSignals(inc),
    followUps: pickFollowUps(inc),
    recommendations: isOpen(inc.status) && !inc.assignedOrgId ? recommendOrgs(inc, t.level, db.orgs, active) : [],
    duplicates: duplicateCandidates(inc, db.incidents),
    linkedReports: linked.map((i) => ({ id: i.id, code: i.code, description: i.report.description, createdAt: i.createdAt })),
    duplicateOfCode: inc.duplicateOf ? db.incidents.find((i) => i.id === inc.duplicateOf)?.code : undefined,
    requests: inc.requests.map((r) => ({
      ...r,
      orgName: orgById.get(r.orgId)?.name ?? r.orgId,
      overdue: r.status === "sent" && now - Date.parse(r.sentAt) > ESCALATE_MINUTES * 60_000,
    })),
    assignedOrg: inc.assignedOrgId ? orgById.get(inc.assignedOrgId) : undefined,
  };
}
export type IncidentView = ReturnType<typeof incidentView>;

/** What the citizen tracking page may see: no reporter contact details. */
export function publicView(v: IncidentView) {
  const report = { ...v.report };
  delete report.reporterPhone;
  delete report.reporterName;
  return { ...v, report, linkedReports: v.linkedReports.length, events: v.events.filter((e) => e.type !== "note") };
}
export type PublicIncidentView = ReturnType<typeof publicView>;
