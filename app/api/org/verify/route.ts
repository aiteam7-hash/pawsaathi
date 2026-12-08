import { z } from "zod";
import { getSession, trustDevice } from "@/lib/auth";
import { checkSecret, isLocked, normaliseCode, registerFailure } from "@/lib/security";
import { audit, updateDb } from "@/lib/store";

/** The org enters its access code (from the welcome email, or a new one from the admin). 5 wrong tries locks it for 15 minutes. */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Sign in with Google first" }, { status: 401 });
  const parsed = z.object({ code: z.string().min(6).max(40) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Enter your access code" }, { status: 400 });

  const r = await updateDb((db) => {
    const acc = db.accounts.find((a) => a.email === s.email);
    if (!acc) return { error: "No organisation is registered with this Google account", status: 404 };
    if (isLocked(acc)) return { error: "Too many wrong codes. Try again in 15 minutes.", status: 429 };
    if (!checkSecret(normaliseCode(parsed.data.code), acc.codeHash)) {
      registerFailure(acc);
      audit(db, s.email, "org_code_failed", acc.orgId);
      return { error: "That access code is not right", status: 400 };
    }
    acc.failedAttempts = 0;
    acc.lockedUntil = undefined;
    audit(db, s.email, "org_code_verified", acc.orgId);
    return { cv: acc.codeVersion, orgId: acc.orgId };
  });
  if ("error" in r) return Response.json({ error: r.error }, { status: r.status });
  await trustDevice(s.email, r.cv);
  return Response.json({ ok: true, orgId: r.orgId });
}
