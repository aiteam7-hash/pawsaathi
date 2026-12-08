import { describe, expect, it } from "vitest";
import { demoAnalyse } from "./ai";
import { EVAL_SET } from "./evals";
import { computeHotspots } from "./hotspots";
import { impactStats } from "./impact";
import { pawprintCandidates } from "./pawprint";
import { toLangCode } from "./sarvam";
import { buildSeed } from "./seed";

describe("AI features (deterministic parts)", () => {
  const db = buildSeed();
  it("groups seeded cases into risk-ranked hotspots", () => {
    const h = computeHotspots(db.incidents);
    expect(h.length).toBeGreaterThan(3);
    expect(h[0].risk).toBeGreaterThanOrEqual(h.at(-1)!.risk);
    expect(h[0].peakHours).toMatch(/\d\d:00/);
  });
  it("computes impact numbers from case records", () => {
    const s = impactStats(db, 365);
    expect(s.reports).toBeGreaterThan(0);
    expect(s.resolutionRate).toBeGreaterThanOrEqual(0);
    expect(s.topTeams.length).toBeGreaterThan(0);
  });
  it("PawPrint only compares photos of the same species nearby", () => {
    const [a, b] = db.incidents.filter((i) => i.analysis?.status === "done" && i.analysis.species === "dog");
    const withPhoto = { ...a, report: { ...a.report, photo: "data:image/jpeg;base64,AAAA" } };
    const near = { ...b, report: { ...b.report, photo: "data:image/jpeg;base64,BBBB", lat: a.report.lat, lng: a.report.lng } };
    expect(pawprintCandidates(withPhoto, [withPhoto, near]).map((x) => x.id)).toEqual([near.id]);
    const far = { ...near, report: { ...near.report, lat: a.report.lat! + 1 } };
    expect(pawprintCandidates(withPhoto, [withPhoto, far])).toEqual([]);
  });
  it("maps language names to Sarvam codes", () => {
    expect(toLangCode("hi")).toBe("hi-IN");
    expect(toLangCode("kn-IN")).toBe("kn-IN");
    expect(toLangCode("mixed")).toBe("en-IN");
  });
  it("eval set covers many languages and includes prompt-injection cases", () => {
    expect(new Set(EVAL_SET.map((c) => c.lang.split(" ")[0])).size).toBeGreaterThanOrEqual(8);
    expect(EVAL_SET.filter((c) => c.injection).length).toBeGreaterThanOrEqual(3);
    expect(demoAnalyse(EVAL_SET[0].text).teamsNeeded).toContain("rescue");
  });
});
