import { adminEmails } from "@/lib/auth";
import { authConfig } from "@/lib/authConfig";
import { aiStatus } from "@/lib/llm";
import { mailConfigured } from "@/lib/mail";
import { readDb, supabaseConfigured } from "@/lib/store";

/** Deployment check: which settings are present (never their values) and whether the database answers. */
export async function GET() {
  const env = (k: string) => !!process.env[k];
  const checks = {
    supabaseUrl: env("NEXT_PUBLIC_SUPABASE_URL"),
    supabaseAnonKey: env("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    supabaseServiceKey: env("SUPABASE_SERVICE_ROLE_KEY"),
    sessionSecret: (process.env.SESSION_SECRET ?? "").length >= 32,
    adminEmails: adminEmails().length, // how many, never which

    appUrl: env("APP_URL"),
    database: supabaseConfigured() ? "supabase" : "local file (won't work on Vercel)",
    signIn: authConfig(),
    mail: mailConfigured(),
    ai: aiStatus(),
  };
  let db: { ok: boolean; orgs?: number; incidents?: number; error?: string };
  try {
    const d = await readDb();
    db = { ok: true, orgs: d.orgs.length, incidents: d.incidents.length };
  } catch (e) {
    db = { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  return Response.json({ ...checks, db }, { status: db.ok ? 200 : 500, headers: { "cache-control": "no-store" } });
}
