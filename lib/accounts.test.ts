import { describe, expect, it } from "vitest";
import { recommendOrgs } from "./matching";
import { orgScore } from "./scoring";
import { buildSeed, ORGS } from "./seed";
import { checkSecret, createVault, hashSecret, nameKey, newAccessCode, openCode, sealCode, signToken, verifyToken } from "./security";

describe("security", () => {
  it("hashes and checks secrets", () => {
    const h = hashSecret("PAW-AAAA-BBBB");
    expect(checkSecret("PAW-AAAA-BBBB", h)).toBe(true);
    expect(checkSecret("PAW-AAAA-BBBC", h)).toBe(false);
  });
  it("only reveals a sealed code with the master password", () => {
    const v = createVault("correct-horse-battery");
    const code = newAccessCode();
    const sealed = sealCode(v, code)!;
    expect(sealed).not.toContain(code);
    expect(openCode(v, "correct-horse-battery", sealed)).toBe(code);
    expect(() => openCode(v, "wrong-password-123", sealed)).toThrow();
  });
  it("rejects tampered tokens", () => {
    const t = signToken({ email: "a@b.in" }, 60);
    expect(verifyToken<{ email: string }>(t)?.email).toBe("a@b.in");
    expect(verifyToken(t.slice(0, -2) + "xx")).toBeNull();
  });
  it("matches blacklisted names regardless of case and punctuation", () => {
    expect(nameKey("Hope Paws Rescue-Trust")).toBe(nameKey("HOPE paws rescue trust"));
  });
});

describe("scoring and availability", () => {
  it("never recommends a suspended or pending org", () => {
    const { incidents } = buildSeed();
    const inc = incidents.find((i) => /cobra/i.test(i.report.description))!;
    const top = recommendOrgs(inc, "critical", ORGS, {})[0].org.id;
    const orgs = ORGS.map((o) => (o.id === top ? { ...o, status: "suspended" as const, suspendedUntil: new Date(Date.now() + 86_400_000).toISOString() } : o));
    expect(recommendOrgs(inc, "critical", orgs, {}).some((r) => r.org.id === top)).toBe(false);
  });
  it("admin penalties lower the score", () => {
    const { incidents } = buildSeed();
    const base = orgScore(ORGS[0], incidents).score;
    expect(orgScore({ ...ORGS[0], scoreAdjustments: [{ at: "", delta: -20, reason: "x", by: "admin" }] }, incidents).score).toBe(Math.max(0, base - 20));
  });
});
