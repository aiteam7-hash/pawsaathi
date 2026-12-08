"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Building2, ChevronDown, LayoutDashboard, LogOut, ShieldCheck, User, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { Me } from "@/lib/auth";

export type AuthState = { me: Me | null; config: { google: boolean; devLogin: boolean } };

// One shared request per page load; components re-render when it changes.
let cache: Promise<AuthState> | null = null;
const listeners = new Set<() => void>();
export function refreshMe() {
  cache = null;
  listeners.forEach((l) => l());
}
function loadMe() {
  return (cache ??= fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()).catch(() => ({ me: null, config: { google: false, devLogin: false } })));
}

export function useMe() {
  const [state, setState] = useState<AuthState>();
  useEffect(() => {
    let live = true;
    const run = () => loadMe().then((s) => live && setState(s));
    run();
    listeners.add(run);
    return () => {
      live = false;
      listeners.delete(run);
    };
  }, []);
  return { loading: !state, me: state?.me ?? null, config: state?.config };
}

let sb: SupabaseClient | null = null;
export function supabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return (sb ??= createClient(url, key, { auth: { flowType: "pkce", detectSessionInUrl: false, persistSession: true } }));
}

export async function signInWithGoogle(as: "org" | "user", next?: string, remember = true) {
  const client = supabase();
  if (!client) throw new Error("Google sign-in isn't configured yet");
  // Keep the redirect URL plain (no query string) so it exactly matches Supabase's allow-list; remember the rest here.
  try { sessionStorage.setItem("ps:signin", JSON.stringify({ as, next, remember })); } catch {}
  const { error } = await client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}/auth/callback`, queryParams: { prompt: "select_account" } } });
  if (error) throw error;
}

export async function signOut() {
  await fetch("/api/auth/session", { method: "DELETE" });
  await supabase()?.auth.signOut({ scope: "local" }).catch(() => undefined);
  refreshMe();
}

/** What the person chose before going to Google (citizen/organisation, and where they were heading). */
export function takeSigninIntent(): { as?: string; next?: string; remember?: boolean } {
  try {
    const v = JSON.parse(sessionStorage.getItem("ps:signin") ?? "{}");
    sessionStorage.removeItem("ps:signin");
    return v;
  } catch {
    return {};
  }
}

/**
 * If Supabase falls back to the Site URL (e.g. the callback URL isn't allow-listed), Google's ?code= lands on
 * another page. Forward it to the callback so the sign-in still completes.
 */
export function OAuthCodeForwarder() {
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if ((q.has("code") || location.hash.includes("access_token")) && location.pathname !== "/auth/callback") location.replace(`/auth/callback${location.search}${location.hash}`);
  }, []);
  return null;
}

/** Where a signed-in person should land. */
export function homeFor(me: Me | null, as?: string | null) {
  if (!me) return "/";
  if (me.role === "admin") return "/admin";
  if (me.role === "org") {
    if (!me.org!.verified) return "/org/verify";
    if (me.org!.status !== "active") return "/org/status";
    return `/portal/${me.org!.id}`;
  }
  return as === "org" ? "/org/register" : "/me";
}

/** Header account button: sign in as a citizen or an organisation, or the signed-in person's menu. */
export function AccountMenu({ dark }: { dark?: boolean }) {
  const { me, loading } = useMe();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  const tone = dark ? "border-white/15 bg-white/5 text-white hover:bg-white/10" : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50";
  const item = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none";

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu"
        className={`inline-flex h-10 items-center gap-2 rounded-full border pl-1 pr-3 text-sm font-medium backdrop-blur transition ${tone}`}>
        {me?.picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={me.picture} alt="" className="h-8 w-8 rounded-full" referrerPolicy="no-referrer" />
        ) : (
          <span className={`grid h-8 w-8 place-items-center rounded-full ${dark ? "bg-white/10" : "bg-slate-100"}`}>
            {me?.role === "admin" ? <ShieldCheck className="h-4 w-4" /> : me?.role === "org" ? <Building2 className="h-4 w-4" /> : <UserRound className="h-4 w-4" />}
          </span>
        )}
        <span className="hidden max-w-32 truncate sm:inline">{loading ? "…" : me ? (me.role === "org" ? me.org!.name : me.name || me.email.split("@")[0]) : "Sign in"}</span>
        <ChevronDown className={`h-4 w-4 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-[1000] mt-2 w-72 origin-top-right rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 [animation:menu-in_.14s_ease-out]">
          {!me ? (
            <>
              <p className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-slate-500">Sign in</p>
              <Link role="menuitem" href="/signin?as=user" className={item} onClick={close}>
                <User className="h-4 w-4 text-teal-700" />
                <span><span className="block font-medium text-slate-900">As a citizen</span><span className="block text-xs text-slate-500">Optional. Follow your reports by email.</span></span>
              </Link>
              <Link role="menuitem" href="/signin?as=org" className={item} onClick={close}>
                <Building2 className="h-4 w-4 text-teal-700" />
                <span><span className="block font-medium text-slate-900">As a rescue organisation</span><span className="block text-xs text-slate-500">NGOs, shelters, vets, wildlife teams</span></span>
              </Link>
            </>
          ) : (
            <>
              <div className="px-3 pb-2 pt-2">
                <p className="truncate text-sm font-medium text-slate-900">{me.name || me.email}</p>
                <p className="truncate text-xs text-slate-500">{me.email} · {me.role === "admin" ? "Admin" : me.role === "org" ? "Organisation" : "Citizen"}</p>
              </div>
              <div className="my-1 h-px bg-slate-100" />
              {me.role === "admin" && <>
                <Link role="menuitem" href="/admin" className={item} onClick={close}><ShieldCheck className="h-4 w-4" /> Admin panel</Link>
                <Link role="menuitem" href="/dashboard" className={item} onClick={close}><LayoutDashboard className="h-4 w-4" /> Command centre</Link>
              </>}
              {me.role === "org" && <Link role="menuitem" href={homeFor(me)} className={item} onClick={close}><Building2 className="h-4 w-4" /> {me.org!.verified ? "My organisation" : "Enter access code"}</Link>}
              {me.role === "user" && <Link role="menuitem" href="/me" className={item} onClick={close}><User className="h-4 w-4" /> My reports</Link>}
              <button role="menuitem" type="button" className={item} onClick={async () => { close(); await signOut(); toast.success("Signed out"); router.push("/"); }}>
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Renders children only for the allowed roles; otherwise a short sign-in prompt. */
export function RequireRole({ roles, children, as = "user" }: { roles: Me["role"][]; children: React.ReactNode; as?: "org" | "user" }) {
  const { me, loading } = useMe();
  if (loading) return <div className="flex-1 animate-pulse bg-slate-100" />;
  if (me && roles.includes(me.role)) {
    if (me.role === "org" && (!me.org!.verified || me.org!.status !== "active")) {
      return <Gate title={me.org!.verified ? "Your organisation can't receive requests right now" : "Enter your access code first"} href={homeFor(me)} cta="Continue" />;
    }
    return <>{children}</>;
  }
  return me
    ? <Gate title="You don't have access to this page" body={`Signed in as ${me.email}.`} href="/" cta="Go home" />
    : <Gate title="Please sign in" body="This page is for rescue organisations and PawSaathi admins." href={`/signin?as=${as}&next=${encodeURIComponent(typeof location !== "undefined" ? location.pathname : "/")}`} cta="Sign in" />;
}

function Gate({ title, body, href, cta }: { title: string; body?: string; href: string; cta: string }) {
  return (
    <main className="grid flex-1 place-items-center p-6 text-center">
      <div className="max-w-sm">
        <ShieldCheck className="mx-auto h-10 w-10 text-teal-700" />
        <h1 className="mt-4 text-xl font-semibold text-slate-900">{title}</h1>
        {body && <p className="mt-2 text-sm text-slate-600">{body}</p>}
        <Link href={href} className="mt-5 inline-flex rounded-xl bg-teal-700 px-5 py-2.5 font-semibold text-white hover:bg-teal-800">{cta}</Link>
      </div>
    </main>
  );
}
