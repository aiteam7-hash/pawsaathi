import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { DB } from "./store";
import { LEVEL_LABEL } from "./triage";
import { ESCALATE_MINUTES, incidentView, type IncidentView } from "./view";
import { OPEN } from "./workflow";

/**
 * Coordinator copilot. Rules propose concrete, valid actions; the model only ranks them, explains
 * them and writes a short briefing. It can never invent an action, a case or a partner.
 */
export type CopilotAction = {
  id: string;
  caseId: string;
  caseCode: string;
  kind: "reroute" | "dispatch" | "link_duplicate" | "ask_reporter" | "capacity";
  title: string;
  reason: string;
  urgency: number; // higher first, before the model re-ranks
  apply?: { incidentId: string; body: Record<string, unknown> }; // the exact action the button sends
};

export function candidateActions(db: DB, now = Date.now()): CopilotAction[] {
  const views = db.incidents.map((i) => incidentView(i, db, now)).filter((v) => !v.duplicateOf && OPEN.includes(v.status));
  const out: CopilotAction[] = [];
  const urgencyOf = (v: IncidentView) => ({ critical: 400, high: 300, needs_info: 250, medium: 200, low: 100 })[v.triage.level];
  const nextOrg = (v: IncidentView) => v.recommendations.find((r) => !v.requests.some((q) => q.orgId === r.org.id));

  for (const v of views) {
    if (v.assignedOrgId) continue;
    const pending = v.requests.filter((r) => r.status === "sent");
    const overdue = pending.find((r) => r.overdue);
    const next = nextOrg(v);
    if (overdue && next) {
      const mins = Math.round((now - Date.parse(overdue.sentAt)) / 60_000);
      out.push({ id: `reroute-${v.id}-${next.org.id}`, caseId: v.id, caseCode: v.code, kind: "reroute", urgency: urgencyOf(v) + mins,
        title: `Also send ${v.code} to ${next.org.name}`, reason: `${overdue.orgName} hasn't replied in ${mins} min (target ${ESCALATE_MINUTES}). ${next.reasons.slice(0, 2).join(", ")}.`,
        apply: { incidentId: v.id, body: { type: "send_request", orgId: next.org.id, actor: "Coordinator (copilot)" } } });
    } else if (!pending.length && next && ["critical", "high"].includes(v.triage.level)) {
      out.push({ id: `dispatch-${v.id}-${next.org.id}`, caseId: v.id, caseCode: v.code, kind: "dispatch", urgency: urgencyOf(v) + 20,
        title: `Dispatch ${v.code} to ${next.org.name}`, reason: `${LEVEL_LABEL[v.triage.level]} case with no partner asked yet. ${next.reasons.slice(0, 2).join(", ")}.`,
        apply: { incidentId: v.id, body: { type: "send_request", orgId: next.org.id, actor: "Coordinator (copilot)" } } });
    }
    if (v.triage.level === "needs_info") {
      out.push({ id: `ask-${v.id}`, caseId: v.id, caseCode: v.code, kind: "ask_reporter", urgency: 240,
        title: `Get more details on ${v.code}`, reason: "The animal and its condition are unclear. A quick call to the reporter could change its priority." });
    }
  }

  // Duplicates: link the newer report into the older one (one suggestion per pair).
  const seen = new Set<string>();
  for (const v of views) for (const d of v.duplicates) {
    const other = views.find((x) => x.id === d.id);
    if (!other) continue;
    const [child, parent] = Date.parse(v.createdAt) > Date.parse(other.createdAt) ? [v, other] : [other, v];
    const key = `${child.id}>${parent.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: `dup-${key}`, caseId: parent.id, caseCode: parent.code, kind: "link_duplicate", urgency: 260,
      title: `Link ${child.code} into ${parent.code}`, reason: `Likely the same animal: ${d.reasons.slice(0, 3).join(", ")}.`,
      apply: { incidentId: child.id, body: { type: "link_duplicate", actor: "Coordinator (copilot)", canonicalId: parent.id } } });
  }

  // Partners at capacity who still have requests waiting.
  for (const o of db.orgs) {
    const active = db.incidents.filter((i) => i.assignedOrgId === o.id && ["accepted", "en_route", "on_site", "in_treatment"].includes(i.status)).length;
    const waiting = views.filter((v) => v.requests.some((r) => r.orgId === o.id && r.status === "sent"));
    if (active >= o.capacity && waiting.length) {
      out.push({ id: `cap-${o.id}`, caseId: waiting[0].id, caseCode: waiting[0].code, kind: "capacity", urgency: 280,
        title: `${o.name} is at capacity`, reason: `${active} of ${o.capacity} rescue slots busy while ${waiting.length} request(s) wait on them. Consider rerouting.` });
    }
  }
  return out.sort((a, b) => b.urgency - a.urgency).slice(0, 8);
}

/** Facts the model may cite: everything it says must come from here. */
export function situation(db: DB, now = Date.now()) {
  const views = db.incidents.map((i) => incidentView(i, db, now)).filter((v) => !v.duplicateOf && OPEN.includes(v.status));
  return {
    openCases: views.map((v) => ({
      code: v.code, level: v.triage.level, status: v.status, area: v.report.locationText, minutesOpen: Math.round((now - Date.parse(v.createdAt)) / 60_000),
      species: v.analysis?.status === "done" ? v.analysis.species : "unknown",
      waitingOn: v.requests.filter((r) => r.status === "sent").map((r) => `${r.orgName}${r.overdue ? " (overdue)" : ""}`),
      handledBy: v.assignedOrg?.name ?? null,
    })),
    partners: db.orgs.map((o) => ({ name: o.name, area: o.area, capacity: o.capacity, active: db.incidents.filter((i) => i.assignedOrgId === o.id && ["accepted", "en_route", "on_site", "in_treatment"].includes(i.status)).length })),
  };
}

export function rulesBriefing(db: DB, actions: CopilotAction[], now = Date.now()) {
  const s = situation(db, now);
  const crit = s.openCases.filter((c) => c.level === "critical");
  const overdue = s.openCases.filter((c) => c.waitingOn.some((w) => w.includes("overdue")));
  const parts = [`${s.openCases.length} open cases, ${crit.length} critical${crit.length ? ` (${crit.map((c) => c.code).join(", ")})` : ""}.`];
  if (overdue.length) parts.push(`${overdue.length} waiting past ${ESCALATE_MINUTES} minutes for a partner: ${overdue.map((c) => c.code).join(", ")}.`);
  const full = s.partners.filter((p) => p.active >= p.capacity);
  if (full.length) parts.push(`At capacity: ${full.map((p) => p.name).join(", ")}.`);
  parts.push(actions.length ? `${actions.length} suggested action${actions.length === 1 ? "" : "s"} below.` : "Nothing needs your attention right now.");
  return parts.join(" ");
}

const Ranked = z.object({
  briefing: z.string(),
  ranked: z.array(z.object({ id: z.string(), why: z.string() })),
});

const SYSTEM = `You are the copilot for an animal-rescue coordinator in Bengaluru. You get the live situation and a list of candidate actions computed by rules.
Write "briefing": 2-4 short, plain sentences for a busy coordinator. Lead with what needs action now, cite case codes (e.g. PS-1001) and partner names exactly as given. No greetings, no filler, no medical advice.
Return "ranked": the candidate action ids you recommend, most urgent first, each with "why": one short sentence grounded only in the given facts. Use only ids from the candidates; you may drop weak ones. Never invent cases, partners or numbers.`;

let client: Anthropic | null = null;

export type CopilotResult = { briefing: string; actions: (CopilotAction & { why?: string })[]; source: "ai" | "rules"; at: string };

export async function copilot(db: DB, now = Date.now()): Promise<CopilotResult> {
  const actions = candidateActions(db, now);
  const at = new Date(now).toISOString();
  const fallback: CopilotResult = { briefing: rulesBriefing(db, actions, now), actions, source: "rules", at };
  if (process.env.AI_MODE === "demo") return fallback;
  try {
    client ??= new Anthropic({ timeout: 30_000, maxRetries: 1 });
    const res = await client.messages.parse({
      model: process.env.AI_MODEL || "claude-opus-5-5",
      max_tokens: 2000,
      system: SYSTEM,
      output_config: { effort: "low", format: zodOutputFormat(Ranked) },
      messages: [{ role: "user", content: JSON.stringify({ now: at, situation: situation(db, now), candidates: actions.map(({ id, title, reason }) => ({ id, title, reason })) }) }],
    });
    const out = res.parsed_output;
    if (res.stop_reason === "refusal" || !out) return fallback;
    const byId = new Map(actions.map((a) => [a.id, a]));
    const ranked = out.ranked.flatMap((r) => (byId.has(r.id) ? [{ ...byId.get(r.id)!, why: r.why }] : [])); // drop anything not in the list
    return { briefing: out.briefing, actions: ranked.length || !actions.length ? ranked : actions, source: "ai", at };
  } catch (e) {
    if (!(e instanceof Anthropic.CredentialsError)) console.error("[copilot] falling back to rules:", e instanceof Error ? e.message : e);
    return fallback;
  }
}
