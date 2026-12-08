"use client";
import { ArrowLeft, Building2, Loader2, ShieldCheck, User } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { homeFor, refreshMe, signInWithGoogle, useMe } from "../account";
import { Brand } from "../ui";

export default function SignInPage() {
  return <Suspense><SignIn /></Suspense>;
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function SignIn() {
  const params = useSearchParams();
  const router = useRouter();
  const as = params.get("as") === "org" ? "org" : "user";
  const { me, loading, config } = useMe();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [devEmail, setDevEmail] = useState("");

  useEffect(() => {
    if (me) router.replace(params.get("next") || homeFor(me, as));
  }, [me, as, params, router]);

  const google = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await signInWithGoogle(as, params.get("next") ?? undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start Google sign-in");
      setBusy(false);
    }
  };
  const dev = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const r = await fetch("/api/auth/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ devEmail }) });
    if (!r.ok) {
      setError((await r.json().catch(() => ({}))).error ?? "Sign-in failed");
      setBusy(false);
      return;
    }
    refreshMe();
  };

  const isOrg = as === "org";
  return (
    <main className="grid min-h-screen flex-1 lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-[#060a12] p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -left-40 top-1/3 h-[520px] w-[520px] rounded-full bg-teal-500/20 blur-3xl" />
        <Link href="/"><Brand dark /></Link>
        <div className="relative mt-auto max-w-md">
          <h2 className="font-display text-5xl leading-[1.02]">{isOrg ? "Every request, matched to what your team does best." : "Follow the animal you helped, all the way."}</h2>
          <ul className="mt-8 space-y-3 text-sm text-slate-300">
            {(isOrg
              ? ["AI reads each report and routes it by species, injury and the treatment it needs", "Your rescue score grows with every animal you help", "Every organisation is verified by the PawSaathi team"]
              : ["Reporting never needs an account", "Signing in links reports to your email", "Updates when a team confirms and when the case ends"]
            ).map((t) => <li key={t} className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />{t}</li>)}
          </ul>
        </div>
      </section>

      <section className="flex flex-col px-5 py-8 sm:px-10">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Home</Link>
        <div className="mx-auto my-auto w-full max-w-sm py-10">
          <div className="inline-flex rounded-full border border-slate-200 bg-white p-1 text-sm" role="tablist" aria-label="Sign in as">
            {(["user", "org"] as const).map((k) => (
              <Link key={k} role="tab" aria-selected={as === k} href={`/signin?as=${k}`} replace
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 font-medium transition ${as === k ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"}`}>
                {k === "org" ? <Building2 className="h-4 w-4" /> : <User className="h-4 w-4" />} {k === "org" ? "Organisation" : "Citizen"}
              </Link>
            ))}
          </div>
          <h1 className="mt-6 text-3xl font-semibold tracking-tight text-slate-900">{isOrg ? "Sign in as a rescue organisation" : "Sign in as a citizen"}</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {isOrg
              ? "New here? Sign in with Google, then tell us about your organisation. We email you a secret access code; you'll enter it the first time you sign in."
              : "Optional. In an emergency, just report: you don't need an account."}
          </p>

          {loading ? <div className="mt-8 h-12 animate-pulse rounded-xl bg-slate-200" /> : config?.google ? (
            <button type="button" onClick={google} disabled={busy}
              className="mt-8 flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white py-3.5 font-medium text-slate-900 shadow-sm transition hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <GoogleIcon />} Continue with Google
            </button>
          ) : config?.devLogin ? (
            <form onSubmit={dev} className="mt-8 space-y-2">
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Google sign-in isn&apos;t connected yet (add the Supabase keys). Developer sign-in: type any email.</p>
              <label htmlFor="dev-email" className="sr-only">Email</label>
              <input id="dev-email" type="email" required value={devEmail} onChange={(e) => setDevEmail(e.target.value)} placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-3 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20" />
              <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 font-medium text-white disabled:opacity-60">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Continue
              </button>
            </form>
          ) : (
            <p className="mt-8 rounded-lg bg-slate-100 px-3 py-3 text-sm text-slate-700">Sign-in isn&apos;t available right now.</p>
          )}
          {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
          {!isOrg && <Link href="/report" className="mt-6 block text-center text-sm font-medium text-teal-700 hover:underline">Report an animal without signing in</Link>}
        </div>
      </section>
    </main>
  );
}
