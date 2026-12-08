import type { Action, Incident, Org, Status } from "./schemas";
import type { Analysis, CreateIncidentInput } from "./schemas";

export class WorkflowError extends Error {}

export const OPEN: Status[] = ["new", "request_sent", "accepted", "en_route", "on_site", "in_treatment"];
export const isOpen = (s: Status) => OPEN.includes(s);

// Allowed moves for the org that accepted the case.
export const NEXT: Partial<Record<Status, Status[]>> = {
  accepted: ["en_route", "on_site", "in_treatment", "cannot_locate"], // in_treatment: animal brought straight in
  en_route: ["on_site", "cannot_locate"],
  on_site: ["in_treatment", "resolved", "cannot_locate"],
  in_treatment: ["resolved"],
};

export function newCode(existing: Set<string>) {
  let code: string;
  do code = `PS-${Math.floor(1000 + Math.random() * 9000)}`;
  while (existing.has(code));
  return code;
}

export function createIncident(input: CreateIncidentInput, existingCodes: Set<string>, now = new Date()): Incident {
  const at = now.toISOString();
  return {
    id: crypto.randomUUID(),
    code: newCode(existingCodes),
    createdAt: at,
    isDemo: false,
    report: (({ emailToken: _t, ...r }) => r)(input),
    analysis: null,
    answers: {},
    status: "new",
    requests: [],
    events: [{ at, actor: "Reporter", type: "reported", note: "Report saved" }],
  };
}

export function setAnalysis(inc: Incident, analysis: Analysis) {
  inc.analysis = analysis;
  const note = analysis.status === "done"
    ? `${analysis.source === "ai" ? "AI" : "Demo analyser"}: ${analysis.summary}`
    : `AI analysis failed: ${analysis.error}. Sent to manual review.`;
  inc.events.push({ at: analysis.at, actor: "System", type: "analysed", note });
}

/** Applies one action, mutating the incident and appending an event. Throws WorkflowError on an invalid move. */
export function applyAction(inc: Incident, action: Exclude<Action, { type: "retry_analysis" }>, orgs: Org[], incidents: Incident[], now = new Date()) {
  const at = now.toISOString();
  const orgName = (id: string) => {
    const o = orgs.find((x) => x.id === id);
    if (!o) throw new WorkflowError("Unknown organisation");
    return o.name;
  };
  const log = (actor: string, type: string, note?: string) => inc.events.push({ at, actor, type, note });

  switch (action.type) {
    case "answer": {
      Object.assign(inc.answers, action.answers);
      if (action.canStay) inc.canStay = action.canStay;
      if (action.reporterName) inc.report.reporterName ??= action.reporterName;
      if (action.reporterPhone) inc.report.reporterPhone ??= action.reporterPhone;
      const n = Object.keys(action.answers).length;
      log("Reporter", "answered", `Answered ${n} follow-up question${n === 1 ? "" : "s"}`);
      return;
    }
    case "send_request": {
      if (!isOpen(inc.status)) throw new WorkflowError("This case is already closed");
      if (inc.assignedOrgId) throw new WorkflowError("An organisation has already accepted this case");
      if (inc.requests.some((r) => r.orgId === action.orgId && r.status === "sent")) throw new WorkflowError("A request to this organisation is already waiting");
      const name = orgName(action.orgId);
      const by = action.actor ?? "Reporter";
      inc.requests.push({ orgId: action.orgId, sentAt: at, sentBy: by, status: "sent" });
      inc.status = "request_sent";
      log(by, "request_sent", `Rescue request sent to ${name}`);
      return;
    }
    case "respond_request": {
      const req = inc.requests.find((r) => r.orgId === action.orgId && r.status === "sent");
      if (!req) throw new WorkflowError("There is no pending request for this organisation");
      const name = orgName(action.orgId);
      if (action.accept && inc.assignedOrgId) throw new WorkflowError("Another organisation already accepted this case");
      req.status = action.accept ? "accepted" : "declined";
      req.respondedAt = at;
      if (action.accept) {
        inc.assignedOrgId = action.orgId;
        inc.status = "accepted";
        log(name, "accepted", `${name} confirmed it will respond`);
      } else {
        if (action.reason) req.declineReason = action.reason;
        if (!inc.requests.some((r) => r.status === "sent")) inc.status = "new";
        log(name, "declined", `${name} can't take this case${action.reason ? `: ${action.reason}` : ""}`);
      }
      return;
    }
    case "set_status": {
      if (inc.assignedOrgId !== action.orgId) throw new WorkflowError("Only the organisation that accepted the case can update it");
      if (!NEXT[inc.status]?.includes(action.status)) throw new WorkflowError(`Can't move from ${inc.status} to ${action.status}`);
      inc.status = action.status;
      const name = orgName(action.orgId);
      if (action.status === "in_treatment") (inc.treatment ??= []).push({ stage: "admitted", at, by: name, note: action.note });
      log(name, action.status, action.note);
      return;
    }
    case "treatment_update": {
      if (inc.assignedOrgId !== action.orgId) throw new WorkflowError("Only the treating organisation can update treatment");
      if (inc.status !== "in_treatment") throw new WorkflowError("The animal isn't admitted for treatment");
      const name = orgName(action.orgId);
      (inc.treatment ??= []).push({ stage: action.stage, at, by: name, note: action.note });
      log(name, "treatment", `Treatment: ${action.stage}${action.note ? `: ${action.note}` : ""}`);
      if (action.stage === "discharged") {
        inc.status = "resolved"; // discharge ends the case
        log(name, "resolved", "Discharged after treatment");
      }
      return;
    }
    case "override_priority": {
      inc.priorityOverride = { level: action.level, reason: action.reason, by: action.actor, at };
      log(action.actor, "priority_override", `Priority set to ${action.level}: ${action.reason}`);
      return;
    }
    case "link_duplicate": {
      const canon = incidents.find((i) => i.id === action.canonicalId);
      if (!canon || canon.id === inc.id) throw new WorkflowError("Pick a different case to link to");
      if (canon.duplicateOf) throw new WorkflowError("That case is itself linked to another one");
      if (incidents.some((i) => i.duplicateOf === inc.id)) throw new WorkflowError("Other reports are linked to this case. Link them the other way round.");
      inc.duplicateOf = canon.id;
      log(action.actor, "linked", `Linked as a duplicate of ${canon.code}`);
      canon.events.push({ at, actor: action.actor, type: "linked", note: `${inc.code} linked as another report of this case` });
      return;
    }
    case "unlink_duplicate": {
      if (!inc.duplicateOf) throw new WorkflowError("This case isn't linked");
      const canon = incidents.find((i) => i.id === inc.duplicateOf);
      inc.duplicateOf = undefined;
      log(action.actor, "unlinked", `Unlinked from ${canon?.code ?? "case"}`);
      canon?.events.push({ at, actor: action.actor, type: "unlinked", note: `${inc.code} unlinked` });
      return;
    }
    case "close": {
      if (!isOpen(inc.status)) throw new WorkflowError("This case is already closed");
      inc.status = "closed";
      log(action.actor, "closed", action.reason);
      return;
    }
    case "note":
      log(action.actor, "note", action.text);
      return;
    case "rate_org": {
      if (!inc.assignedOrgId) throw new WorkflowError("No organisation handled this case");
      if (isOpen(inc.status)) throw new WorkflowError("Rate the team after the case is resolved or closed");
      inc.rating = { stars: action.stars, note: action.note, by: action.actor, at };
      log(action.actor, "rated", `${orgName(inc.assignedOrgId)} rated ${action.stars}/5${action.note ? `: ${action.note}` : ""}`);
      return;
    }
  }
}
