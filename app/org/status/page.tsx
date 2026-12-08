"use client";
import { Ban, Clock, Hourglass } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AccountMenu, homeFor, useMe } from "../../account";
import { Brand } from "../../ui";

/** What an org sees while it can't take requests: pending review, suspended, or banned. */
export default function OrgStatus() {
  const router = useRouter();
  const { me, loading } = useMe();
  useEffect(() => {
    if (!loading && (!me || me.role !== "org" || !me.org!.verified || me.org!.status === "active")) router.replace(homeFor(me, "org"));
  }, [me, loading, router]);
  const o = me?.org;
  if (!o) return <main className="flex-1" />;

  const view = {
    pending: { icon: Hourglass, tone: "bg-amber-50 text-amber-700", title: "Your organisation is under review", body: "Our team is checking your details and photo. This usually takes a day. You'll get requests as soon as you're approved." },
    suspended: { icon: Clock, tone: "bg-orange-50 text-orange-700", title: "Your account is suspended", body: `${o.statusReason ? `Reason: ${o.statusReason}. ` : ""}${o.suspendedUntil ? `It ends on ${new Date(o.suspendedUntil).toLocaleDateString("en-IN", { dateStyle: "long" })}.` : ""} To resume earlier, contact the PawSaathi admin team: they'll review your case and email you a new access code.` },
    banned: { icon: Ban, tone: "bg-red-50 text-red-700", title: "Your account is banned", body: `${o.statusReason ? `Reason: ${o.statusReason}. ` : ""}You can't receive rescue requests. If you believe this is a mistake, contact the PawSaathi admin team with your registration documents.` },
    active: null,
  }[o.status];
  if (!view) return <main className="flex-1" />;

  return (
    <div className="flex-1">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4"><Link href="/"><Brand /></Link><AccountMenu /></header>
      <main className="mx-auto grid max-w-lg place-items-center px-5 py-16 text-center">
        <span className={`grid h-14 w-14 place-items-center rounded-full ${view.tone}`}><view.icon className="h-7 w-7" /></span>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-900">{view.title}</h1>
        <p className="mt-1 text-sm font-medium text-slate-700">{o.name}</p>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">{view.body}</p>
      </main>
    </div>
  );
}
