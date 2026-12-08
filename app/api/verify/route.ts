import { z } from "zod";
import { APP_NAME, mailConfigured, sendMail } from "@/lib/mail";
import { checkSecret, hashSecret, signToken, sixDigits } from "@/lib/security";
import { updateDb } from "@/lib/store";

/**
 * Reporter email check: POST {email} sends a 6-digit code; POST {email, code} returns a token proving the email.
 * Free (our own SMTP), no account needed. 3 codes per email per 15 min, 5 tries per code, 10 min expiry.
 */
const Body = z.object({ email: z.string().trim().toLowerCase().email().max(120), code: z.string().trim().regex(/^\d{6}$/).optional() });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Enter a valid email" }, { status: 400 });
  const { email, code } = parsed.data;

  if (!code) {
    const fresh = sixDigits();
    const limited = await updateDb((db) => {
      const recent = db.emailCodes.filter((c) => c.email === email && Date.parse(c.sentAt) > Date.now() - 15 * 60_000);
      if (recent.length >= 3) return true;
      db.emailCodes = db.emailCodes.filter((c) => c.email !== email);
      db.emailCodes.push(...recent.map((c) => ({ ...c, hash: "used", attempts: 99 }))); // keep for the rate limit only
      db.emailCodes.push({ id: crypto.randomUUID(), email, hash: hashSecret(fresh), expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(), attempts: 0, sentAt: new Date().toISOString() });
      return false;
    });
    if (limited) return Response.json({ error: "Too many codes sent. Wait a few minutes." }, { status: 429 });
    const r = await sendMail(email, `${fresh} is your ${APP_NAME} code`, [`Your verification code is **${fresh}**`, "It expires in 10 minutes. If you didn't ask for it, ignore this email."]);
    // Without SMTP (local development) the code is returned so the flow can still be tested.
    return Response.json({ sent: r.sent, devCode: !mailConfigured() && process.env.NODE_ENV !== "production" ? fresh : undefined, error: r.sent ? undefined : r.error });
  }

  const ok = await updateDb((db) => {
    const rec = db.emailCodes.filter((c) => c.email === email && c.attempts < 5 && c.hash !== "used" && Date.parse(c.expiresAt) > Date.now()).at(-1);
    if (!rec) return false;
    if (checkSecret(code, rec.hash)) {
      rec.hash = "used";
      return true;
    }
    rec.attempts++;
    return false;
  });
  if (!ok) return Response.json({ error: "That code is wrong or has expired" }, { status: 400 });
  return Response.json({ token: signToken({ email, purpose: "reporter-email" }, 2 * 3600) });
}
