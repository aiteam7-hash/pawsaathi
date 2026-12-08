"use client";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { homeFor, supabase, takeSigninIntent } from "../../account";

export default function CallbackPage() {
  return <Suspense><Callback /></Suspense>;
}

/** Google sends people back here. We hand the Supabase token to our server once, then drop the Supabase session. */
function Callback() {
  const params = useSearchParams();
  const router = useRouter();
  const [error, setError] = useState<string>();
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    (async () => {
      const client = supabase();
      if (!client) return setError("Google sign-in isn't configured");
      const oauthError = params.get("error_description");
      if (oauthError) return setError(oauthError);
      let session = null;
      const code = params.get("code");
      if (code) {
        const ex = await client.auth.exchangeCodeForSession(code);
        if (ex.error) console.error("[auth] code exchange:", ex.error.message);
        session = ex.data.session;
      }
      for (let i = 0; !session && i < 10; i++) {
        session = (await client.auth.getSession()).data.session;
        if (!session) await new Promise((r) => setTimeout(r, 300));
      }
      if (!session) return setError("Sign-in didn't complete. Please try again.");
      const intent = takeSigninIntent();
      const r = await fetch("/api/auth/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accessToken: session.access_token, remember: intent.remember ?? true }) });
      await client.auth.signOut({ scope: "local" }).catch(() => undefined);
      if (!r.ok) return setError((await r.json().catch(() => ({}))).error ?? "Sign-in failed");
      const { me } = await fetch("/api/auth/me", { cache: "no-store" }).then((x) => x.json());
      if (!me) return setError("Signed in with Google, but the server couldn't start your session. Please try again.");
      const next = intent.next || params.get("next");
      // Don't send a non-admin to /admin just because they started there.
      window.location.replace(next && !(next.startsWith("/admin") && me.role !== "admin") ? next : homeFor(me, intent.as ?? params.get("as")));
    })().catch((e) => setError(e instanceof Error ? e.message : "Sign-in failed"));
  }, [params, router]);

  return (
    <main className="grid flex-1 place-items-center p-6 text-center">
      {error ? (
        <div>
          <p role="alert" className="text-red-700">{error}</p>
          <Link href={`/signin?as=${params.get("as") ?? "user"}`} className="mt-3 inline-block font-medium text-teal-700 underline">Try again</Link>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-slate-600"><Loader2 className="h-5 w-5 animate-spin" /> Signing you in…</p>
      )}
    </main>
  );
}
