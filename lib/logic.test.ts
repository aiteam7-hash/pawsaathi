import { describe, expect, it } from "vitest";
import { demoAnalyse } from "./ai";
import { duplicateCandidates, jaccard } from "./duplicates";
import { recommendOrgs } from "./matching";
import type { Incident } from "./schemas";
import { buildSeed, ORGS } from "./seed";
import { pickFollowUps, triage } from "./triage";
import { applyAction, WorkflowError } from "./workflow";

const NOW = Date.parse("2026-12-07T10:00:00Z");
function make(text: string, extra: Partial<Incident> = {}): Incident {
  return {
    id: Math.random().toString(36), code: "PS-0000", createdAt: new Date(NOW).toISOString(), isDemo: true,
    report: { description: text, lat: 12.9352, lng: 77.6245, locationText: "x", locationSource: "gps" },
    analysis: { ...demoAnalyse(text), status: "done", source: "demo-rules", at: "" },
    answers: {}, status: "new", requests: [], events: [], ...extra,
  };
}
const level = (inc: Incident) => triage(inc, [], NOW).level;

describe("triage rules", () => {
  it("critical on bleeding, or unable to move in traffic", () => {
    expect(level(make("dog bleeding badly"))).toBe("critical");
    expect(level(make("cow on the main road, cannot stand"))).toBe("critical");
    expect(level(make("Sadak pe kutta ghayal pada hai, khoon nikal raha hai"))).toBe("critical");
  });
  it("high on trapped / traffic / risk to people", () => {
    expect(level(make("calf stuck in a drain"))).toBe("high");
    expect(level(make("cobra in the kitchen"))).toBe("high");
    expect(level(make("Snake inside the school compound near the classrooms, kids around"))).toBe("high");
  });
  it("missing information is not safe: unclear report ranks above medium", () => {
    const vague = triage(make("animal near my gate, please help"), [], NOW);
    expect(vague.level).toBe("needs_info");
    expect(vague.score).toBeGreaterThan(triage(make("cat looks sick"), [], NOW).score);
  });
  it("failed AI goes to needs_info, never dropped", () => {
    expect(level(make("x", { analysis: { status: "failed", source: "ai", at: "", error: "timeout" } }))).toBe("needs_info");
  });
  it("citizen answer overrides the AI reading", () => {
    const inc = make("stray dog sleeping outside the temple");
    expect(level(inc)).toBe("low");
    inc.answers.bleeding = "yes";
    expect(level(inc)).toBe("critical");
    inc.answers.bleeding = "unsure"; // unsure never downgrades or upgrades
    expect(level(inc)).toBe("low");
  });
  it("a linked case takes the most urgent level of its reports", () => {
    const older = make("injured dog lying near the signal"), newer = make("dog bleeding badly");
    expect(level(older)).toBe("high");
    const t = triage(older, [newer], NOW);
    expect(t.level).toBe("critical");
    expect(t.reasons[0]).toContain("Linked report");
  });
  it("human override wins and keeps the reason", () => {
    const t = triage(make("stray dog sleeping", { priorityOverride: { level: "high", reason: "known aggressive", by: "Org", at: "" } }), [], NOW);
    expect(t.level).toBe("high");
    expect(t.aiLevel).toBe("low");
    expect(t.reasons[0]).toContain("known aggressive");
  });
  it("asks at most 3 follow-ups, most important first, and stops asking once answered", () => {
    const inc = make("dog on the road");
    const q = pickFollowUps(inc);
    expect(q.map((x) => x.key)).toEqual(["breathing_difficulty", "bleeding", "cannot_move"]);
    inc.answers = { breathing_difficulty: "no", bleeding: "unsure", cannot_move: "no" };
    expect(pickFollowUps(inc).map((x) => x.key)).toEqual(["trapped", "human_risk", "young_alone"]);
  });
});

describe("org matching", () => {
  it("snake goes to snake handlers, never to a dog-only NGO", () => {
    const inc = make("cobra in the kitchen");
    const recs = recommendOrgs(inc, "high", ORGS, {});
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.every((r) => r.org.species.includes("snake") || r.org.species.includes("all"))).toBe(true);
    expect(recs[0].reasons).toContain("Trained snake handlers");
  });
  it("a cow in a critical state goes to the large-animal team before a general vet", () => {
    const inc = make("cow on the main road, cannot stand", { report: { description: "", lat: 13.0358, lng: 77.597, locationText: "Hebbal", locationSource: "gps" } });
    expect(recommendOrgs(inc, "critical", ORGS, {})[0].org.capabilities).toContain("large_animal");
  });
  it("busy orgs drop in the ranking", () => {
    const inc = make("dog bleeding badly");
    const free = recommendOrgs(inc, "critical", ORGS, {})[0].org.id;
    const busy = recommendOrgs(inc, "critical", ORGS, { [free]: 10 })[0].org.id;
    expect(busy).not.toBe(free);
  });
});

describe("duplicates", () => {
  it("suggests nearby same-species reports, not far ones", () => {
    const a = make("injured dog near the signal");
    const near = make("dog lying near the signal", { report: { ...a.report, lat: 12.9362, lng: 77.625 } });
    const far = make("dog lying near the signal", { report: { ...a.report, lat: 12.95, lng: 77.6245 } });
    expect(duplicateCandidates(a, [a, near, far]).map((d) => d.id)).toEqual([near.id]);
  });
  it("does not pair different species at the same spot", () => {
    const a = make("injured dog"), b = make("injured cat");
    expect(duplicateCandidates(a, [a, b])).toEqual([]);
  });
  it("jaccard overlap", () => expect(jaccard("dog hit near signal", "dog hit near signal")).toBe(1));
});

describe("workflow", () => {
  const orgs = ORGS;
  it("request → accept → en route → on site → resolved", () => {
    const inc = make("dog bleeding");
    applyAction(inc, { type: "send_request", orgId: "o1" }, orgs, [inc]);
    expect(inc.status).toBe("request_sent");
    applyAction(inc, { type: "respond_request", orgId: "o1", accept: true }, orgs, [inc]);
    expect(inc.status).toBe("accepted");
    for (const s of ["en_route", "on_site", "resolved"] as const) applyAction(inc, { type: "set_status", orgId: "o1", status: s }, orgs, [inc]);
    expect(inc.status).toBe("resolved");
    expect(inc.events.map((e) => e.type)).toEqual(["request_sent", "accepted", "en_route", "on_site", "resolved"]);
  });
  it("only the accepting org can update; second org cannot accept", () => {
    const inc = make("dog bleeding");
    applyAction(inc, { type: "send_request", orgId: "o1" }, orgs, [inc]);
    applyAction(inc, { type: "send_request", orgId: "o2" }, orgs, [inc]);
    applyAction(inc, { type: "respond_request", orgId: "o1", accept: true }, orgs, [inc]);
    expect(() => applyAction(inc, { type: "respond_request", orgId: "o2", accept: true }, orgs, [inc])).toThrow(WorkflowError);
    expect(() => applyAction(inc, { type: "set_status", orgId: "o2", status: "en_route" }, orgs, [inc])).toThrow(WorkflowError);
    expect(() => applyAction(inc, { type: "set_status", orgId: "o1", status: "resolved" }, orgs, [inc])).toThrow(WorkflowError);
  });
  it("decline with no other pending request returns the case to new", () => {
    const inc = make("dog bleeding");
    applyAction(inc, { type: "send_request", orgId: "o1" }, orgs, [inc]);
    applyAction(inc, { type: "respond_request", orgId: "o1", accept: false }, orgs, [inc]);
    expect(inc.status).toBe("new");
  });
  it("duplicate link is reversible and can't chain", () => {
    const a = make("dog"), b = make("dog"), c = make("dog");
    applyAction(b, { type: "link_duplicate", actor: "Org", canonicalId: a.id }, orgs, [a, b, c]);
    expect(b.duplicateOf).toBe(a.id);
    expect(() => applyAction(c, { type: "link_duplicate", actor: "Org", canonicalId: b.id }, orgs, [a, b, c])).toThrow(WorkflowError);
    applyAction(b, { type: "unlink_duplicate", actor: "Org" }, orgs, [a, b, c]);
    expect(b.duplicateOf).toBeUndefined();
  });
});

describe("seed data drives the multi-incident demo", () => {
  it("has a mix of levels, one suggested duplicate pair and a resolved case", () => {
    const { incidents } = buildSeed(NOW);
    const levels = incidents.map((i) => triage(i, [], NOW).level);
    for (const l of ["critical", "high", "needs_info", "medium", "low"]) expect(levels).toContain(l);
    expect(duplicateCandidates(incidents[0], incidents).map((d) => d.code)).toEqual(["PS-1002"]);
    expect(incidents.some((i) => i.status === "resolved")).toBe(true);
  });
});

describe("surge simulation", () => {
  it("creates distinct, analysed demo reports", async () => {
    const { buildSurgeIncident } = await import("./seed");
    const codes = new Set<string>();
    const made = Array.from({ length: 12 }, (_, n) => { const i = buildSurgeIncident(n, codes); codes.add(i.code); return i; });
    expect(codes.size).toBe(12);
    expect(made.every((i) => i.isDemo && i.analysis?.status === "done")).toBe(true);
    expect(made.map((i) => triage(i, [], NOW).level)).toContain("critical");
  });
});

describe("address and PIN check", async () => {
  const { checkLocation, sameArea } = await import("./location");
  const gps = { pincode: "560034", areas: ["Koramangala 4th Block", "Kormangala East"], label: "Koramangala 4th Block, Bengaluru" };
  it("tolerates spelling slips and suffixes", () => {
    expect(sameArea("kormangala", "koramangala")).toBe(true);
    expect(sameArea("indiranagar", "jayanagar")).toBe(false);
  });
  it("exact PIN is a match", () => expect(checkLocation({ pincode: "560034" }, gps).status).toBe("match"));
  it("same area, neighbouring PIN is near, not a mismatch", () => {
    const pin = { valid: true, areas: ["Koramangala VI Bk"], district: "Bangalore" };
    expect(checkLocation({ address: "Sony signal, Koramangala 5th block", pincode: "560095" }, gps, pin).status).toBe("match");
    expect(checkLocation({ pincode: "560095" }, gps, pin).status).toBe("near");
  });
  it("a different area is flagged", () => {
    const pin = { valid: true, areas: ["Yelahanka"], district: "Bangalore" };
    expect(checkLocation({ address: "Yelahanka new town", pincode: "560064" }, gps, pin).status).toBe("mismatch");
  });
  it("a PIN that doesn't exist is flagged; no GPS is unverified", () => {
    expect(checkLocation({ pincode: "560999" }, gps, { valid: false, areas: [] }).status).toBe("mismatch");
    expect(checkLocation({ pincode: "560095" }, undefined, { valid: true, areas: ["Koramangala VI Bk"] }).status).toBe("unverified");
  });
  it("without GPS, checks the address against the PIN's areas", () => {
    const pin = { valid: true, areas: ["Koramangala VI Bk"], district: "Bangalore" };
    expect(checkLocation({ address: "Near Sony signal, Koramangala", pincode: "560095" }, undefined, pin).status).toBe("match");
    expect(checkLocation({ address: "Yelahanka new town", pincode: "560095" }, undefined, pin).status).toBe("mismatch");
  });
});

describe("auto-dispatch", () => {
  it("sends critical cases to the top match, marked as automatic; leaves low cases for the reporter", async () => {
    const { autoDispatch } = await import("./view");
    const crit = make("dog bleeding badly"), low = make("stray dog sleeping outside the temple");
    const db = { orgs: ORGS, incidents: [crit, low] };
    expect(autoDispatch(crit, db)).toBeTruthy();
    expect(crit.status).toBe("request_sent");
    expect(crit.requests[0].sentBy).toBe("Auto-dispatch");
    expect(autoDispatch(crit, db)).toBeUndefined(); // never twice
    expect(autoDispatch(low, db)).toBeUndefined();
  });
});

describe("treatment stages", () => {
  it("admit, update, and discharge closes the case", () => {
    const inc = make("dog bleeding");
    applyAction(inc, { type: "send_request", orgId: "o2" }, ORGS, [inc]);
    applyAction(inc, { type: "respond_request", orgId: "o2", accept: true }, ORGS, [inc]);
    applyAction(inc, { type: "set_status", orgId: "o2", status: "in_treatment" }, ORGS, [inc]);
    applyAction(inc, { type: "treatment_update", orgId: "o2", stage: "surgery", note: "fracture pinned" }, ORGS, [inc]);
    expect(() => applyAction(inc, { type: "treatment_update", orgId: "o1", stage: "recovering" }, ORGS, [inc])).toThrow(WorkflowError);
    applyAction(inc, { type: "treatment_update", orgId: "o2", stage: "discharged" }, ORGS, [inc]);
    expect(inc.status).toBe("resolved");
    expect(inc.treatment!.map((t) => t.stage)).toEqual(["admitted", "surgery", "discharged"]);
  });
  it("keeps the decline reason for the coordinator", () => {
    const inc = make("dog bleeding");
    applyAction(inc, { type: "send_request", orgId: "o1", actor: "Coordinator" }, ORGS, [inc]);
    applyAction(inc, { type: "respond_request", orgId: "o1", accept: false, reason: "ambulance busy" }, ORGS, [inc]);
    expect(inc.requests[0]).toMatchObject({ sentBy: "Coordinator", status: "declined", declineReason: "ambulance busy" });
  });
});

describe("recommendations after a decline", () => {
  it("never re-recommends a partner that declined the case", async () => {
    const { incidentView } = await import("./view");
    const inc = make("dog bleeding badly");
    const db = { orgs: ORGS, incidents: [inc] };
    const first = incidentView(inc, db, NOW).recommendations[0].org.id;
    applyAction(inc, { type: "send_request", orgId: first }, ORGS, [inc]);
    applyAction(inc, { type: "respond_request", orgId: first, accept: false, reason: "busy" }, ORGS, [inc]);
    expect(incidentView(inc, db, NOW).recommendations.map((r) => r.org.id)).not.toContain(first);
  });
});

describe("AI output clean-up and responder brief", async () => {
  const { normalise, ruleBrief, demoAnalyse: demo } = await import("./ai");
  it("keeps boxes inside the image and limits the team size", () => {
    const base = demo("dog bleeding on the road");
    const out = normalise({ ...base, findings: [{ label: "x", kind: "injury", box: { x: 0.9, y: -0.2, w: 0.5, h: 0.4 } }, { label: "tiny", kind: "other", box: { x: 0.5, y: 0.5, w: 0, h: 0 } }], responderBrief: { equipment: [], teamSize: 9, approach: [] } });
    expect(out.findings[0].box).toEqual({ x: 0.9, y: 0, w: expect.closeTo(0.1, 5), h: 0.4 });
    expect(out.findings[1].box).toBeNull();
    expect(out.responderBrief.teamSize).toBe(4);
    expect(out.responderBrief.equipment.length).toBeGreaterThan(0); // empty model brief falls back to rules
  });
  it("rule brief fits the animal", () => {
    const sig = (keys: string[]) => keys.map((key) => ({ key: key as never, value: "yes" }));
    expect(ruleBrief("snake", [], "conflict").equipment).toEqual(expect.arrayContaining(["snake_hook", "snake_bag"]));
    expect(ruleBrief("cattle", sig(["trapped"]), "trapped").equipment).toContain("crane_or_hoist");
    expect(ruleBrief("dog", sig(["cannot_move", "in_traffic"]), "road_accident").equipment).toContain("stretcher");
  });
});

describe("rescue ETA", async () => {
  const { rescueEta } = await import("./eta");
  it("counts down while en route and never claims arrival early", () => {
    const inc = make("dog bleeding", { assignedOrgId: "o2", status: "en_route", events: [{ at: new Date(NOW - 5 * 60_000).toISOString(), actor: "x", type: "en_route" }] });
    const org = ORGS.find((o) => o.id === "o2")!;
    const eta = rescueEta(inc, org, NOW)!;
    expect(eta.minutes).toBeGreaterThan(0);
    expect(eta.progress).toBeGreaterThan(0);
    expect(eta.progress).toBeLessThan(1);
    expect(rescueEta({ ...inc, status: "on_site" }, org, NOW)!.arrived).toBe(true);
  });
});

describe("copilot candidates", async () => {
  const { candidateActions } = await import("./copilot");
  it("proposes valid reroute, duplicate-link and ask-reporter actions on the demo data", () => {
    const db = buildSeed(NOW);
    const acts = candidateActions(db, NOW);
    const kinds = new Set(acts.map((a) => a.kind));
    expect(kinds).toContain("reroute"); // PS-1001 waiting on CityVet past 10 min
    expect(kinds).toContain("link_duplicate");
    expect(kinds).toContain("ask_reporter");
    for (const a of acts) if (a.apply) expect(db.incidents.some((i) => i.id === a.apply!.incidentId)).toBe(true);
    // a partner that declined is never proposed again
    const reroute = acts.find((a) => a.kind === "reroute" && a.caseCode === "PS-1001")!;
    expect(reroute.apply!.body.orgId).not.toBe("o1");
  });
});
