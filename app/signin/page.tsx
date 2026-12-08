"use client";
import { ArrowLeft, ArrowRight, Building2, Eye, EyeOff, KeyRound, Loader2, Mail, ShieldCheck, Siren, User } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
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

const input = "w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-3.5 text-[15px] text-slate-900 shadow-sm transition placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-4 focus:ring-teal-600/15";

function Field({ id, label, icon, children, hint }: { id: string; label: string; icon: ReactNode; children: ReactNode; hint?: ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline justify-between"><label htmlFor={id} className="text-sm font-medium text-slate-800">{label}</label>{hint}</div>
      <div className="relative mt-1.5">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">{icon}</span>
        {children}
      </div>
    </div>
  );
}

function Divider({ children }: { children: ReactNode }) {
  return (
    <div className="my-6 flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-slate-400">
      <span className="h-px flex-1 bg-slate-200" />{children}<span className="h-px flex-1 bg-slate-200" />
    </div>
  );
}

function SignIn() {
  const params = useSearchParams();
  const router = useRouter();
  const as = params.get("as") === "org" ? "org" : "user";
  const next = params.get("next");
  const isOrg = as === "org";
  const { me, loading, config } = useMe();
  const [busy, setBusy] = useState<"google" | "code" | "dev">();
  const [error, setError] = useState<string>();
  const [remember, setRemember] = useState(true);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [devEmail, setDevEmail] = useState("");

  useEffect(() => {
    if (!me) return;
    const target = next && !(next.startsWith("/admin") && me.role !== "admin") ? next : homeFor(me, as);
    router.replace(target);
  }, [me, as, next, router]);

  const google = async () => {
    setBusy("google");
    setError(undefined);
    try {
      await signInWithGoogle(as, next ?? undefined, remember);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start Google sign-in");
      setBusy(undefined);
    }
  };

  const post = async (url: string, body: object, kind: "code" | "dev") => {
    setBusy(kind);
    setError(undefined);
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) {
      setError((await r.json().catch(() => ({}))).error ?? "Sign-in failed");
      setBusy(undefined);
      return;
    }
    refreshMe(); // the effect above sends them on
  };

  const googleButton = (
    <button type="button" onClick={google} disabled={!!busy}
      className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white py-3 font-medium text-slate-900 shadow-sm transition hover:border-slate-400 hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60">
      {busy === "google" ? <Loader2 className="h-5 w-5 animate-spin" /> : <GoogleIcon />} Continue with Google
    </button>
  );

  const Remember = (
    <label className="flex cursor-pointer select-none items-center gap-2.5 text-sm text-slate-700">
      <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-teal-700" />
      Remember me for 30 days
    </label>
  );

  return (
    <main className="grid min-h-screen flex-1 lg:grid-cols-[1fr_1fr] xl:grid-cols-[1.1fr_1fr]">
      {/* Story panel */}
      <section className="relative hidden overflow-hidden bg-[#060a12] p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -left-40 top-1/3 h-[520px] w-[520px] rounded-full bg-teal-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -right-32 -top-32 h-80 w-80 rounded-full bg-emerald-400/10 blur-3xl" />
        <Link href="/" className="relative"><Brand dark /></Link>
        <div className="relative mt-auto max-w-md">
          <p className="text-sm font-medium text-teal-300">{isOrg ? "For rescue organisations" : "For citizens"}</p>
          <h2 className="font-display mt-3 text-5xl leading-[1.02]">{isOrg ? "Every request, matched to what your team does best." : "Follow the animal you helped, all the way."}</h2>
          <ul className="mt-8 space-y-3 text-sm text-slate-300">
            {(isOrg
              ? ["AI reads each report and routes it by species, injury and the treatment it needs", "Your rescue score grows with every animal you help", "Every organisation is verified by the PawSaathi team"]
              : ["Reporting never needs an account", "Signing in links your reports to your email", "Updates when a team confirms and when the case ends"]
            ).map((t) => <li key={t} className="flex gap-2.5"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />{t}</li>)}
          </ul>
        </div>
      </section>

      {/* Form panel */}
      <section className="flex flex-col bg-[#f7f8fa] px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-1 rounded-md text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Home</Link>
          <Link href="/" className="lg:hidden"><Brand /></Link>
        </div>

        <div className="mx-auto my-auto w-full max-w-[400px] py-10">
          <div className="grid grid-cols-2 rounded-xl bg-slate-200/70 p-1 text-sm" role="tablist" aria-label="Sign in as">
            {(["user", "org"] as const).map((k) => (
              <Link key={k} role="tab" aria-selected={as === k} replace scroll={false}
                href={`/signin?as=${k}${next && !next.startsWith("/admin") ? `&next=${encodeURIComponent(next)}` : ""}`}
                onClick={() => setError(undefined)}
                className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg font-medium transition ${as === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
                {k === "org" ? <Building2 className="h-4 w-4" /> : <User className="h-4 w-4" />} {k === "org" ? "Organisation" : "Citizen"}
              </Link>
            ))}
          </div>

          <h1 className="mt-7 text-[28px] font-semibold leading-tight tracking-tight text-slate-900">{isOrg ? "Welcome back, rescuer" : next?.startsWith("/admin") ? "Admin sign in" : "Sign in"}</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            {isOrg ? "Use your registered email and the access code we emailed you, or continue with that same Google account."
              : next?.startsWith("/admin") ? "Use the Google account listed as a PawSaathi admin."
              : "Optional. In an emergency, just report: you don't need an account."}
          </p>

          <div className="mt-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            {loading ? <div className="h-40 animate-pulse rounded-xl bg-slate-100" /> : (
              <>
                {isOrg && (
                  <form onSubmit={(e) => { e.preventDefault(); post("/api/org/login", { email, code, remember }, "code"); }} className="space-y-4" noValidate>
                    <Field id="org-email" label="Registered email" icon={<Mail className="h-4 w-4" />}>
                      <input id="org-email" type="email" inputMode="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)}
                        placeholder="team@yourrescue.org" className={input} />
                    </Field>
                    <Field id="org-code" label="Access code" icon={<KeyRound className="h-4 w-4" />}
                      hint={<span className="text-xs text-slate-500">From your welcome email</span>}>
                      <input id="org-code" type={showCode ? "text" : "password"} autoComplete="current-password" required value={code}
                        onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="PAW-XXXX-XXXX" spellCheck={false} autoCapitalize="characters"
                        className={`${input} pr-11 font-mono tracking-wider`} />
                      <button type="button" onClick={() => setShowCode((v) => !v)} aria-label={showCode ? "Hide code" : "Show code"}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                        {showCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </Field>
                    {Remember}
                    <button disabled={!!busy || !email || code.length < 6}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3 font-semibold text-white shadow-sm shadow-teal-900/20 transition hover:bg-teal-800 active:scale-[0.99] disabled:bg-slate-300 disabled:text-slate-600 disabled:shadow-none">
                      {busy === "code" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />} Sign in
                    </button>
                  </form>
                )}

                {config?.google ? (
                  <>
                    {isOrg && <Divider>or</Divider>}
                    {googleButton}
                    {!isOrg && <div className="mt-4">{Remember}</div>}
                  </>
                ) : config?.devLogin ? (
                  <form onSubmit={(e) => { e.preventDefault(); post("/api/auth/session", { devEmail, remember }, "dev"); }} className={`space-y-2 ${isOrg ? "mt-6 border-t border-slate-100 pt-5" : ""}`}>
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Google isn&apos;t connected on this server. Developer sign-in: type any email.</p>
                    <input type="email" required value={devEmail} onChange={(e) => setDevEmail(e.target.value)} placeholder="you@example.com" aria-label="Email" className={`${input} pl-3.5`} />
                    <button disabled={!!busy} className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-medium text-white disabled:opacity-60">Continue</button>
                  </form>
                ) : !isOrg && <p className="rounded-lg bg-slate-100 px-3 py-3 text-sm text-slate-700">Sign-in isn&apos;t available right now.</p>}

                {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">{error}</p>}
              </>
            )}
          </div>

          {isOrg ? (
            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-white/60 p-4">
                <div className="text-sm"><p className="font-medium text-slate-900">New organisation?</p><p className="text-slate-500">Sign up with Google, then tell us about your team.</p></div>
                {config?.google
                  ? <button type="button" onClick={google} disabled={!!busy} className="shrink-0 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60">Register</button>
                  : <span className="text-xs text-slate-400">Needs Google</span>}
              </div>
              <p className="text-center text-xs leading-relaxed text-slate-500">Lost your code? Ask the PawSaathi admin team to issue a new one; it arrives by email. Codes are case-insensitive.</p>
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              <Link href="/report" className="flex items-center justify-between gap-3 rounded-2xl bg-red-600 px-4 py-3.5 text-white shadow-sm transition hover:bg-red-700">
                <span className="flex items-center gap-2.5"><Siren className="h-5 w-5" /><span><span className="block font-semibold">Animal in danger right now?</span><span className="block text-xs text-red-100">Report without signing in</span></span></span>
                <ArrowRight className="h-5 w-5" />
              </Link>
              {!next?.startsWith("/admin") && <p className="text-center text-xs text-slate-500">PawSaathi admin? <Link href="/signin?as=user&next=/admin" className="font-medium text-slate-700 underline">Sign in to the admin panel</Link></p>}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
