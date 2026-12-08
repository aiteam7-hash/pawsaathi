import { z } from "zod";
import { getMe } from "@/lib/auth";
import { authConfig } from "@/lib/authConfig";
import { aiStatus } from "@/lib/llm";
import { appUrl, mailConfigured, sendMail } from "@/lib/mail";
import { draftComplaint } from "@/lib/legalDraft";
import { reviewExistingOrg } from "@/lib/orgs";
import { ALLEGATIONS, LEGAL_STATUSES } from "@/lib/schemas";
import { effectiveStatus, orgScore } from "@/lib/scoring";
import { changeVaultPassword, checkSecret, createVault, hashSecret, isLocked, nameKey, newAccessCode, openCode, registerFailure, sealCode } from "@/lib/security";
import { audit, readDb, supabaseConfigured, updateDb, vaultOf, type DB } from "@/lib/store";

async function requireAdmin(db: DB) {
  const me = await getMe(db);
  return me?.role === "admin" ? me : null;
}

/** Everything the admin panel shows. Access codes never leave the server here: only whether a sealed copy exists. */
export async function GET() {
  const db = await readDb();
  if (!(await requireAdmin(db))) return Response.json({ error: "Admins only" }, { status: 403 });
  const now = Date.now();
  const vault = vaultOf(db);
  return Response.json({
    orgs: db.orgs.map((o) => {
      const acc = db.accounts.find((a) => a.orgId === o.id);
      const active = db.incidents.filter((i) => i.assignedOrgId === o.id && ["accepted", "en_route", "on_site", "in_treatment"].includes(i.status)).length;
      return {
        ...o, effectiveStatus: effectiveStatus(o, now), score: orgScore(o, db.incidents, now), active,
        account: acc ? { id: acc.id, email: acc.email, codeVersion: acc.codeVersion, codeIssuedAt: acc.codeIssuedAt, lastLoginAt: acc.lastLoginAt, revealable: !!acc.codeSealed, locked: isLocked(acc) } : null,
      };
    }),
    blacklist: db.blacklist.sort((a, b) => b.addedAt.localeCompare(a.addedAt)),
    legalCases: db.legalCases.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    audit: [...db.audit].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200),
    incidents: db.incidents.map((i) => ({ id: i.id, code: i.code, status: i.status, description: i.report.description, assignedOrgId: i.assignedOrgId, createdAt: i.createdAt, rating: i.rating, requestedOrgIds: i.requests.map((r) => r.orgId) })),
    vault: { setUp: !!vault, locked: vault ? isLocked(vault) : false },
    system: { supabase: supabaseConfigured(), ...authConfig(), mail: mailConfigured(), ai: aiStatus() },
  });
}

const orgId = z.string().min(1);
const reason = z.string().trim().min(3, "Give a reason").max(300);
const Act = z.discriminatedUnion("type", [
  z.object({ type: z.literal("vault_setup"), password: z.string().min(10, "Use at least 10 characters") }),
  z.object({ type: z.literal("vault_change"), oldPassword: z.string(), newPassword: z.string().min(10, "Use at least 10 characters") }),
  z.object({ type: z.literal("reveal_code"), accountId: z.string(), password: z.string() }),
  z.object({ type: z.literal("org_approve"), orgId }),
  z.object({ type: z.literal("org_suspend"), orgId, days: z.number().int().min(1).max(365), reason }),
  z.object({ type: z.literal("org_ban"), orgId, reason, blacklist: z.boolean() }),
  z.object({ type: z.literal("org_reactivate"), orgId, reason }),
  z.object({ type: z.literal("regenerate_code"), orgId }),
  z.object({ type: z.literal("adjust_score"), orgId, delta: z.number().int().min(-50).max(50), reason }),
  z.object({ type: z.literal("blacklist_add"), name: z.string().trim().min(2).max(100), email: z.string().trim().toLowerCase().email().optional().or(z.literal("").transform(() => undefined)), reason }),
  z.object({ type: z.literal("blacklist_remove"), id: z.string(), reason }),
  z.object({
    type: z.literal("legal_save"),
    id: z.string().optional(),
    orgId,
    title: z.string().trim().min(3).max(150),
    authority: z.string().trim().max(200),
    allegations: z.array(z.enum(ALLEGATIONS)),
    summary: z.string().trim().max(6000),
    incidentCodes: z.array(z.string().max(20)).max(50),
    evidence: z.array(z.object({ id: z.string(), caption: z.string().max(300), text: z.string().max(3000).optional(), image: z.string().max(1_500_000).regex(/^data:image\/(jpeg|png);base64,|^https:\/\//).optional(), addedAt: z.string() })).max(20),
    status: z.enum(LEGAL_STATUSES),
    complainant: z.string().trim().max(150),
  }),
  z.object({ type: z.literal("legal_delete"), id: z.string() }),
  z.object({ type: z.literal("test_email") }),
  z.object({ type: z.literal("legal_draft"), orgId, incidentCodes: z.array(z.string().max(20)).max(50), allegations: z.array(z.string().max(100)).max(10), notes: z.string().max(3000).default("") }),
  z.object({ type: z.literal("org_reverify"), orgId }),
]);

export const maxDuration = 60;

export async function POST(req: Request) {
  const db0 = await readDb();
  const me = await requireAdmin(db0);
  if (!me) return Response.json({ error: "Admins only" }, { status: 403 });
  const parsed = Act.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  const a = parsed.data;
  const actor = me.email;
  if (a.type === "legal_draft") {
    const draft = await draftComplaint(db0, a.orgId, a.incidentCodes, a.allegations, a.notes);
    return draft ? Response.json(draft) : Response.json({ error: "The AI couldn't write a draft right now" }, { status: 502 });
  }
  if (a.type === "org_reverify") {
    const org = db0.orgs.find((o) => o.id === a.orgId);
    if (!org) return Response.json({ error: "Organisation not found" }, { status: 404 });
    const review = await reviewExistingOrg(org);
    if (!review) return Response.json({ error: "AI verification is unavailable right now" }, { status: 502 });
    await updateDb((d) => {
      const o = d.orgs.find((x) => x.id === a.orgId);
      if (o) o.aiReview = review;
      audit(d, actor, "org_ai_reverified", a.orgId, review.verdict);
    });
    return Response.json({ review });
  }
  if (a.type === "test_email") {
    const r = await sendMail(me.email, "PawSaathi test email", ["This is a test email from your PawSaathi admin panel.", "If you can read this, organisation access codes, reporter codes and case updates will be delivered."], { label: "Open the admin panel", url: `${appUrl(req)}/admin` });
    return r.sent ? Response.json({ ok: true, to: me.email }) : Response.json({ error: r.error }, { status: 502 });
  }
  type R = { error: string; status?: number } | Record<string, unknown>;

  // Regenerating needs the code outside the write so it can be emailed afterwards.
  const fresh = a.type === "regenerate_code" ? newAccessCode() : "";

  const r: R = await updateDb((db): R => {
    const vault = vaultOf(db);
    const org = "orgId" in a ? db.orgs.find((o) => o.id === a.orgId) : undefined;
    if ("orgId" in a && !org) return { error: "Organisation not found", status: 404 };
    const now = new Date().toISOString();

    switch (a.type) {
      case "vault_setup":
        if (vault) return { error: "The master password is already set. Change it instead." };
        db.settings.push(createVault(a.password));
        audit(db, actor, "vault_created");
        return { ok: true };
      case "vault_change": {
        if (!vault) return { error: "Set the master password first" };
        if (isLocked(vault)) return { error: "Too many wrong passwords. Wait 15 minutes.", status: 429 };
        if (!checkSecret(a.oldPassword, vault.passwordHash)) { registerFailure(vault); audit(db, actor, "vault_password_failed"); return { error: "Current master password is wrong", status: 400 }; }
        Object.assign(vault, changeVaultPassword(vault, a.oldPassword, a.newPassword));
        audit(db, actor, "vault_password_changed");
        return { ok: true };
      }
      case "reveal_code": {
        if (!vault) return { error: "Set the master password in Settings first" };
        if (isLocked(vault)) return { error: "Too many wrong passwords. Wait 15 minutes.", status: 429 };
        const acc = db.accounts.find((x) => x.id === a.accountId);
        if (!acc) return { error: "Account not found", status: 404 };
        if (!checkSecret(a.password, vault.passwordHash)) { registerFailure(vault); audit(db, actor, "code_reveal_failed", acc.orgId); return { error: "Wrong master password", status: 400 }; }
        vault.failedAttempts = 0;
        if (!acc.codeSealed) return { error: "This code was issued before the master password existed, so it can't be shown. Regenerate it." };
        audit(db, actor, "code_revealed", acc.orgId, acc.email);
        return { code: openCode(vault, a.password, acc.codeSealed) };
      }
      case "org_approve":
        org!.status = "active"; org!.statusReason = undefined; org!.suspendedUntil = undefined;
        audit(db, actor, "org_approved", org!.id, org!.name);
        return { ok: true };
      case "org_suspend":
        org!.status = "suspended"; org!.statusReason = a.reason; org!.suspendedUntil = new Date(Date.now() + a.days * 86_400_000).toISOString();
        audit(db, actor, "org_suspended", org!.id, `${a.days} days: ${a.reason}`);
        return { ok: true };
      case "org_ban":
        org!.status = "banned"; org!.statusReason = a.reason; org!.suspendedUntil = undefined;
        if (a.blacklist && !db.blacklist.some((b) => b.key === nameKey(org!.name)))
          db.blacklist.push({ id: crypto.randomUUID(), name: org!.name, key: nameKey(org!.name), email: org!.ownerEmail, reason: a.reason, orgId: org!.id, addedAt: now, by: actor });
        audit(db, actor, a.blacklist ? "org_banned_blacklisted" : "org_banned", org!.id, a.reason);
        return { ok: true };
      case "org_reactivate":
        org!.status = "active"; org!.statusReason = undefined; org!.suspendedUntil = undefined;
        audit(db, actor, "org_reactivated", org!.id, a.reason);
        return { ok: true };
      case "regenerate_code": {
        const acc = db.accounts.find((x) => x.orgId === org!.id);
        if (!acc) return { error: "This organisation has no login account (demo orgs don't)" };
        acc.codeHash = hashSecret(fresh); acc.codeSealed = sealCode(vault, fresh); acc.codeVersion++; acc.codeIssuedAt = now; acc.failedAttempts = 0; acc.lockedUntil = undefined;
        audit(db, actor, "code_regenerated", org!.id, acc.email);
        return { code: fresh, email: acc.email, orgName: org!.name };
      }
      case "adjust_score":
        (org!.scoreAdjustments ??= []).push({ at: now, delta: a.delta, reason: a.reason, by: actor });
        audit(db, actor, "score_adjusted", org!.id, `${a.delta > 0 ? "+" : ""}${a.delta}: ${a.reason}`);
        return { ok: true };
      case "blacklist_add":
        if (db.blacklist.some((b) => b.key === nameKey(a.name))) return { error: "Already blacklisted" };
        db.blacklist.push({ id: crypto.randomUUID(), name: a.name, key: nameKey(a.name), email: a.email, reason: a.reason, addedAt: now, by: actor });
        audit(db, actor, "blacklist_added", undefined, `${a.name}: ${a.reason}`);
        return { ok: true };
      case "blacklist_remove": {
        const b = db.blacklist.find((x) => x.id === a.id);
        if (!b) return { error: "Not found", status: 404 };
        db.blacklist = db.blacklist.filter((x) => x.id !== a.id);
        audit(db, actor, "blacklist_removed", b.orgId, `${b.name}: ${a.reason}`);
        return { ok: true };
      }
      case "legal_save": {
        const existing = a.id ? db.legalCases.find((x) => x.id === a.id) : undefined;
        const { type: _t, id: _i, ...fields } = a;
        if (existing) Object.assign(existing, fields, { orgName: org!.name, updatedAt: now });
        else {
          const year = new Date().getFullYear();
          const ref = `LC-${year}-${String(db.legalCases.filter((x) => x.ref.startsWith(`LC-${year}`)).length + 1).padStart(3, "0")}`;
          db.legalCases.push({ id: crypto.randomUUID(), ref, ...fields, orgName: org!.name, createdAt: now, updatedAt: now });
        }
        const saved = existing ?? db.legalCases.at(-1)!;
        audit(db, actor, existing ? "legal_case_updated" : "legal_case_created", org!.id, `${saved.ref} (${saved.status})`);
        return { id: saved.id };
      }
      case "legal_delete":
        db.legalCases = db.legalCases.filter((x) => x.id !== a.id);
        audit(db, actor, "legal_case_deleted", undefined, a.id);
        return { ok: true };
    }
  });

  if ("error" in r) return Response.json({ error: r.error }, { status: (r.status as number) ?? 400 });
  if (a.type === "regenerate_code") {
    const sent = await sendMail(r.email as string, `Your new PawSaathi access code for ${r.orgName}`, [
      `The PawSaathi admin team issued a new access code for ${r.orgName}.`,
      `Your new access code is **${fresh}**`,
      "Your old code no longer works. Sign in with Google and enter this code.",
    ], { label: "Sign in", url: `${appUrl(req)}/signin?as=org` });
    return Response.json({ ...r, emailed: sent.sent });
  }
  return Response.json(r);
}
