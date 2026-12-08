import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { clearSession, setSession } from "@/lib/auth";
import { authConfig } from "@/lib/authConfig";
import { audit, updateDb } from "@/lib/store";

const Body = z.union([
  z.object({ accessToken: z.string().min(20), remember: z.boolean().default(true) }),
  z.object({ devEmail: z.string().trim().toLowerCase().email(), devName: z.string().trim().max(80).optional(), remember: z.boolean().default(true) }),
]);

/** Exchanges a Supabase (Google) access token for our own session cookie. Dev login only works without Supabase, outside production. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid sign-in" }, { status: 400 });
  const cfg = authConfig();
  let user: { email: string; name?: string; picture?: string };

  if ("accessToken" in parsed.data) {
    if (!cfg.google) return Response.json({ error: "Google sign-in is not configured" }, { status: 400 });
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const { data, error } = await sb.auth.getUser(parsed.data.accessToken);
    if (error || !data.user?.email) return Response.json({ error: "Google sign-in could not be verified. Try again." }, { status: 401 });
    const m = data.user.user_metadata ?? {};
    user = { email: data.user.email.toLowerCase(), name: m.full_name ?? m.name, picture: m.avatar_url ?? m.picture };
  } else {
    if (!cfg.devLogin) return Response.json({ error: "Developer sign-in is disabled" }, { status: 403 });
    user = { email: parsed.data.devEmail, name: parsed.data.devName || parsed.data.devEmail.split("@")[0] };
  }

  await setSession(user, parsed.data.remember);
  await updateDb((db) => {
    const acc = db.accounts.find((a) => a.email === user.email);
    if (acc) acc.lastLoginAt = new Date().toISOString();
    audit(db, user.email, "signed_in");
  });
  return Response.json({ ok: true });
}

export async function DELETE() {
  await clearSession();
  return Response.json({ ok: true });
}
