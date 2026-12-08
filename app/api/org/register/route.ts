import { getMe, isAdminEmail } from "@/lib/auth";
import { appUrl, mailConfigured, sendMail } from "@/lib/mail";
import { orgFromRegistration, RegisterInput, reviewRegistration } from "@/lib/orgs";
import { hashSecret, nameKey, newAccessCode, sealCode } from "@/lib/security";
import { audit, readDb, updateDb } from "@/lib/store";

/**
 * Org sign-up, after Google sign-in. Blacklisted names/emails are refused. The org starts "pending" until an admin
 * approves it. Its access code is emailed (and only shown on screen when email isn't set up), hashed for login,
 * and sealed with the admin vault so the admin can reveal it with the master password.
 */
export async function POST(req: Request) {
  const db0 = await readDb();
  const me = await getMe(db0);
  if (!me) return Response.json({ error: "Sign in with Google first" }, { status: 401 });
  if (isAdminEmail(me.email)) return Response.json({ error: "Admin accounts can't register an organisation" }, { status: 400 });
  if (me.role === "org") return Response.json({ error: "This Google account already has an organisation" }, { status: 409 });

  const parsed = RegisterInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the form" }, { status: 400 });
  const input = parsed.data;

  const key = nameKey(input.name);
  const banned = db0.blacklist.find((b) => b.key === key || (b.email && b.email === me.email));
  if (banned) return Response.json({ error: "This organisation or email is blacklisted and can't register. Contact the PawSaathi admin team." }, { status: 403 });
  if (db0.orgs.some((o) => nameKey(o.name) === key)) return Response.json({ error: "An organisation with this name is already registered" }, { status: 409 });

  const aiReview = await reviewRegistration(input).catch(() => undefined);
  const code = newAccessCode();
  const orgId = `org-${crypto.randomUUID().slice(0, 8)}`;

  const result = await updateDb((db) => {
    if (db.accounts.some((a) => a.email === me.email)) return { error: "This Google account already has an organisation" };
    const vault = db.settings.find((s) => s.id === "vault");
    const org = orgFromRegistration(orgId, me.email, input);
    org.aiReview = aiReview;
    db.orgs.push(org);
    db.accounts.push({ id: crypto.randomUUID(), email: me.email, orgId, codeHash: hashSecret(code), codeSealed: sealCode(vault, code), codeVersion: 1, codeIssuedAt: new Date().toISOString() });
    audit(db, me.email, "org_registered", orgId, `${input.name} (AI check: ${aiReview?.verdict ?? "not run"})`);
    return { ok: true };
  });
  if ("error" in result) return Response.json({ error: result.error }, { status: 409 });

  const mail = await sendMail(me.email, `Welcome to PawSaathi: your access code for ${input.name}`, [
    `You have signed up ${input.name} as a rescue organisation on PawSaathi.`,
    `Your secret access code is **${code}**`,
    "You'll be asked for it the first time you sign in on each device. Keep it private: anyone with it and your Google account can act for your organisation.",
    "Your organisation is now waiting for review by the PawSaathi team. You'll start receiving rescue requests once it's approved.",
  ], { label: "Sign in", url: `${appUrl(req)}/signin?as=org` });

  // No device is trusted yet: the next step asks for the code from the email, proving the inbox is theirs.
  const showCode = !mailConfigured();
  return Response.json({ orgId, emailed: mail.sent, code: showCode ? code : undefined }, { status: 201 });
}
