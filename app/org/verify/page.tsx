"use client";
import { KeyRound, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { homeFor, refreshMe, signOut, useMe } from "../../account";
import { Brand } from "../../ui";

/** First sign-in on a device (or after the admin issues a new code): the org types the code from its email. */
export default function VerifyOrg() {
  const router = useRouter();
  const { me, loading } = useMe();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (loading) return;
    if (!me) router.replace("/signin?as=org");
    else if (me.role !== "org") router.replace(homeFor(me, "org"));
    else if (me.org!.verified) router.replace(homeFor(me));
  }, [me, loading, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const r = await fetch("/api/org/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setError(d.error ?? "That didn't work");
      setBusy(false);
      return;
    }
    refreshMe();
  };

  return (
    <main className="grid flex-1 place-items-center px-5 py-16">
      <div className="w-full max-w-sm">
        <Link href="/"><Brand /></Link>
        <span className="mt-10 grid h-12 w-12 place-items-center rounded-2xl bg-teal-50 text-teal-700"><KeyRound className="h-6 w-6" /></span>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">Enter your access code</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {me?.org ? <>For <strong>{me.org.name}</strong>. </> : null}
          Find it in the email we sent to {me?.email ?? "you"} (looks like <span className="font-mono">PAW-XXXX-XXXX</span>). If the admin issued a new code, use the newest email. We only ask once on each device.
        </p>
        <form onSubmit={submit} className="mt-6 space-y-3">
          <label htmlFor="code" className="sr-only">Access code</label>
          <input id="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} required
            placeholder="PAW-XXXX-XXXX" className="w-full rounded-xl border border-slate-300 px-4 py-3.5 text-center font-mono text-lg tracking-widest focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20" />
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button disabled={busy || code.length < 6} className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3.5 font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Continue
          </button>
        </form>
        <p className="mt-6 text-xs text-slate-500">Lost the code? Ask the PawSaathi admin team to issue a new one; it will arrive by email.</p>
        <button type="button" onClick={async () => { await signOut(); router.push("/"); }} className="mt-3 text-sm text-slate-600 underline">Use a different Google account</button>
      </div>
    </main>
  );
}
