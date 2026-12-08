import { copilot } from "./copilot";
import { Action, type AgentProposal } from "./schemas";
import { effectiveStatus, orgScore, TIER_LABEL } from "./scoring";
import { audit, putState, stateOf, type DB } from "./store";
import { applyAction, WorkflowError } from "./workflow";

/**
 * Dispatcher agent. Every run it looks at the whole system, proposes concrete actions with reasons, and (in auto mode)
 * applies only LOW-RISK ones itself: sending a rescue request to the next-best team, which that team still has to accept.
 * Everything else (linking duplicates, suspending a team) waits for an admin to approve. Every decision is logged.
 */
export const AGENT = "AI dispatcher";

const keyOf = (p: Pick<AgentProposal, "kind" | "caseCode" | "orgId" | "title">) => `${p.kind}:${p.caseCode ?? ""}:${p.orgId ?? ""}:${p.title}`;

export async function proposeActions(db: DB, now = Date.now()) {
  const brief = await copilot(db, now); // rules make candidates, the AI ranks and explains them
  const props: Omit<AgentProposal, "id" | "at" | "status">[] = brief.actions.map((a) => ({
    kind: a.kind, title: a.title, reason: a.why ? `${a.why} (${a.reason})` : a.reason, caseCode: a.caseCode,
    risk: a.kind === "reroute" || a.kind === "dispatch" ? "low" : "high",
    apply: a.apply ? { incidentId: a.apply.incidentId, body: { ...a.apply.body, actor: AGENT }, target: "incident" } : undefined,
  }));

  // Team health: the agent watches scores and registrations too.
  for (const o of db.orgs) {
    const st = effectiveStatus(o, now);
    if (st === "active" && !o.isDemo) {
      const sc = orgScore(o, db.incidents, now);
      if (sc.tier === "at_risk" && sc.stats.requests >= 3)
        props.push({ kind: "org_suspend", orgId: o.id, risk: "high", title: `Suspend ${o.name} for 7 days`, reason: `Rescue score ${sc.score} (${TIER_LABEL[sc.tier]}): ${sc.stats.ignored} requests left unanswered, ${sc.stats.declined} declined, ${sc.stats.cannotLocate} animals not found.`,
          apply: { body: { type: "org_suspend", orgId: o.id, days: 7, reason: `Low rescue score (${sc.score}) flagged by the AI dispatcher` }, target: "admin" } });
    }
    if (st === "pending" && o.registeredAt && now - Date.parse(o.registeredAt) > 24 * 3_600_000)
      props.push({ kind: "review_registration", orgId: o.id, risk: "high", title: `Review ${o.name}'s registration`, reason: `Waiting more than a day. AI verification: ${o.aiReview?.verdict.replace("_", " ") ?? "not run"}.` });
  }
  return { briefing: brief.briefing, source: brief.source, props };
}

/** Applies one proposal inside a DB write. Returns a short result line. */
export function applyProposal(db: DB, p: AgentProposal, by: string): string {
  if (!p.apply) return "Nothing to apply: this is advice for a person.";
  if (p.apply.target === "incident") {
    const inc = db.incidents.find((i) => i.id === p.apply!.incidentId);
    if (!inc) throw new WorkflowError("The case no longer exists");
    const parsed = Action.safeParse({ ...p.apply.body, actor: by === AGENT ? AGENT : `${AGENT} (approved by ${by})` });
    if (!parsed.success || parsed.data.type === "retry_analysis") throw new WorkflowError("Invalid action");
    applyAction(inc, parsed.data, db.orgs, db.incidents);
    return `Done on ${inc.code}`;
  }
  const b = p.apply.body as { type: string; orgId: string; days: number; reason: string };
  if (b.type === "org_suspend") {
    const o = db.orgs.find((x) => x.id === b.orgId);
    if (!o) throw new WorkflowError("Organisation not found");
    o.status = "suspended"; o.statusReason = b.reason; o.suspendedUntil = new Date(Date.now() + b.days * 86_400_000).toISOString();
    audit(db, by, "org_suspended", o.id, `${b.days} days: ${b.reason} (AI dispatcher proposal)`);
    return `${o.name} suspended for ${b.days} days`;
  }
  throw new WorkflowError("Unknown action");
}

/** Saves new proposals (skipping ones already waiting) and, in auto mode, applies the low-risk ones. */
export function recordRun(db: DB, run: Awaited<ReturnType<typeof proposeActions>>, by: string) {
  const state = stateOf(db, "agent") ?? { id: "agent" as const, autoMode: false, proposals: [] };
  const waiting = new Set(state.proposals.filter((p) => p.status === "pending").map(keyOf));
  const at = new Date().toISOString();
  let added = 0, applied = 0;
  for (const p of run.props) {
    if (waiting.has(keyOf(p))) continue;
    const prop: AgentProposal = { ...p, id: crypto.randomUUID(), at, status: "pending" };
    if (state.autoMode && prop.risk === "low" && prop.apply) {
      try {
        prop.result = applyProposal(db, prop, AGENT);
        prop.status = "auto_applied";
        prop.decidedBy = AGENT;
        prop.decidedAt = at;
        applied++;
      } catch (e) {
        prop.status = "failed";
        prop.result = e instanceof Error ? e.message : "Failed";
      }
    }
    state.proposals.unshift(prop);
    added++;
  }
  // Pending proposals whose case is already handled go stale.
  for (const p of state.proposals) {
    if (p.status !== "pending" || !p.caseCode) continue;
    const inc = db.incidents.find((i) => i.code === p.caseCode);
    if (!inc || inc.assignedOrgId || ["resolved", "closed", "cannot_locate"].includes(inc.status)) { p.status = "rejected"; p.result = "No longer needed"; p.decidedBy = AGENT; p.decidedAt = at; }
  }
  state.proposals = state.proposals.slice(0, 100);
  state.lastRun = at;
  state.lastBriefing = run.briefing;
  putState(db, state);
  if (added || applied) audit(db, by, "ai_agent_run", undefined, `${added} new proposal(s), ${applied} auto-applied`);
  return { added, applied };
}
