import { z } from "zod";
import { isAdminEmail, setSession, trustDevice } from "@/lib/auth";
import { checkSecret, isLocked, normaliseCode, registerFailure } from "@/lib/security";
import { audit, updateDb } from "@/lib/store";

/**
 * Organisation sign-in without Google: the registered email plus the organisation's access code.
 * The email must be exactly the one the organisation registered with. 5 wrong codes lock the account for 15 minutes.
 * The error never says which half was wrong, so the form can't be used to discover registered emails.
 */
const Body = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  code: z.string().trim().min(6, "Enter your access code").max(40),
  remember: z.boolean().default(false),
});

const WRONG = "That email and access code don't match a registered organisation";

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the form" }, { status: 400 });
  const { email, code, remember } = parsed.data;
  if (isAdminEmail(email)) return Response.json({ error: "Admins sign in with Google" }, { status: 400 });

  const r = await updateDb((db) => {
    const acc = db.accounts.find((a) => a.email === email);
    if (!acc) {
      audit(db, email, "org_login_failed", undefined, "no such account");
      return { error: WRONG, status: 401 };
    }
    if (isLocked(acc)) return { error: "Too many wrong codes. Try again in 15 minutes.", status: 429 };
    if (!checkSecret(normaliseCode(code), acc.codeHash)) {
      registerFailure(acc);
      audit(db, email, "org_login_failed", acc.orgId, "wrong code");
      return { error: WRONG, status: 401 };
    }
    acc.failedAttempts = 0;
    acc.lockedUntil = undefined;
    acc.lastLoginAt = new Date().toISOString();
    audit(db, email, "org_signed_in_with_code", acc.orgId, remember ? "remember me" : undefined);
    const org = db.orgs.find((o) => o.id === acc.orgId);
    return { cv: acc.codeVersion, orgId: acc.orgId, name: org?.name };
  });
  if ("error" in r) return Response.json({ error: r.error }, { status: r.status });

  await setSession({ email, name: r.name }, remember);
  await trustDevice(email, r.cv!); // the code was just proven, so don't ask for it again on this device
  return Response.json({ ok: true, orgId: r.orgId });
}
