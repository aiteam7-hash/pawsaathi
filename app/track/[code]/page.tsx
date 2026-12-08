"use client";
import { ArrowLeft, Check, Copy, Lightbulb, Loader2, Phone, Send, ShieldAlert, Star } from "lucide-react";
import { motion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { rescueRequestText } from "@/lib/request-text";
import { safetyTips } from "@/lib/safety";
import type { Org, Status } from "@/lib/schemas";
import type { PublicIncidentView } from "@/lib/view";
import { AiCard, btn, Card, LevelBadge, LiveDot, Logo, postAction, STATUS_TEXT, StatusStepper, timeAgo, Timeline, usePoll } from "../../ui";

const RouteMap = dynamic(() => import("../../maps").then((m) => m.RouteMap), { ssr: false, loading: () => <div className="h-48 animate-pulse rounded-xl bg-stone-100" /> });

export default function TrackPage({ params }: PageProps<"/track/[code]">) {
  const { code } = use(params);
  const { data, error: loadError, at: now, reload } = usePoll<{ incident: PublicIncidentView; orgs: Org[] }>(`/api/incidents/${encodeURIComponent(code)}`, 8_000);
  const inc = data?.incident;
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [copied, setCopied] = useState(false);

  // Pop-up (and a short vibration on phones) whenever the rescue status moves on.
  const lastStatus = useRef<Status | undefined>(undefined);
  useEffect(() => {
    if (!inc) return;
    if (lastStatus.current && lastStatus.current !== inc.status) {
      toast.success(STATUS_TEXT[inc.status].long, { description: inc.assignedOrg?.name });
      navigator.vibrate?.(120);
    }
    lastStatus.current = inc.status;
  }, [inc]);

  const send = async (orgId: string) => {
    if (!inc) return;
    setBusy(orgId);
    setError(undefined);
    try {
      await postAction(inc.id, { type: "send_request", orgId });
      await reload();
      toast("Request sent", { description: "We'll show it here the moment they confirm." });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send");
    } finally {
      setBusy(undefined);
    }
  };

  if (loadError && !inc) return <main className="mx-auto max-w-md p-6"><p role="alert">{loadError}</p><Link className="underline" href="/">Home</Link></main>;
  if (!inc) return <main className="mx-auto w-full max-w-md space-y-4 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-stone-200/70" />)}</main>;

  const text = rescueRequestText(inc, window.location.origin);
  const species = inc.analysis?.status === "done" ? inc.analysis.species : undefined;
  const pending = inc.requests.filter((r) => r.status === "sent");
  const open = !["resolved", "cannot_locate", "closed"].includes(inc.status);
  const routeOrg = inc.assignedOrg ?? data.orgs.find((o) => o.id === pending[0]?.orgId);
  const animal = inc.report.lat !== undefined ? { lat: inc.report.lat, lng: inc.report.lng! } : undefined;

  return (
    <main className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 py-5 pb-10">
      <div className="flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-stone-500"><ArrowLeft className="h-4 w-4" /> Home</Link>
        <span className="inline-flex items-center gap-2 text-sm text-stone-500"><Logo className="h-5 w-5" /> Case <b className="text-stone-900">{inc.code}</b></span>
      </div>

      <motion.div layout className={`rounded-2xl border-2 p-4 ${STATUS_TEXT[inc.status].tone}`} role="status" aria-live="polite">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide opacity-70">{open && <LiveDot color="bg-teal-500" />} Live status</p>
        <motion.p key={inc.status} className="mt-1 text-lg font-semibold" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>{STATUS_TEXT[inc.status].long}</motion.p>
        {inc.assignedOrg && (
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">Responding: <b>{inc.assignedOrg.name}</b>
            <a href={`tel:${inc.assignedOrg.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 underline"><Phone className="h-3.5 w-3.5" />{inc.assignedOrg.phone}</a></p>
        )}
        {inc.duplicateOfCode && <p className="mt-1 text-sm">Rescuers linked this report to case <Link className="underline" href={`/track/${inc.duplicateOfCode}`}>{inc.duplicateOfCode}</Link> (same animal).</p>}
        {inc.status !== "closed" && inc.status !== "cannot_locate" && <div className="mt-4"><StatusStepper status={inc.status} /></div>}
      </motion.div>

      {animal && (routeOrg || open) && (
        <Card title={routeOrg ? <>Route from {routeOrg.name}</> : "Where you reported it"}>
          <RouteMap animal={animal} org={routeOrg} orgName={routeOrg?.name} />
        </Card>
      )}

      <Card title="How urgent is it?" aside={<LevelBadge level={inc.triage.level} big />}>
        <ul className="list-disc space-y-1 pl-5 text-sm">{inc.triage.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        <p className="mt-2 text-[11px] text-stone-500">Ranked by fixed rules from what was seen and answered. The rescue team can change it.</p>
      </Card>

      {open && pending.length > 0 && (
        <Card title={<span className="inline-flex items-center gap-1.5"><Send className="h-4 w-4 text-sky-700" /> Request sent: waiting for confirmation</span>}>
          <ul className="space-y-2 text-sm">
            {pending.map((r) => (
              <li key={r.orgId} className="flex items-center gap-2 rounded-xl bg-sky-50 p-3">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-700" />
                <span><b>{r.orgName}</b> · sent {timeAgo(r.sentAt, now)}
                  {r.overdue && <span className="mt-1 block font-medium text-orange-700">No reply yet. Send it to another group below as well.</span>}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {inc.recommendations.length > 0 && (
        <Card title={<span className="inline-flex items-center gap-1.5"><Lightbulb className="h-4 w-4 text-amber-500" /> Recommended rescue support <span className="font-normal text-stone-500">· not contacted yet</span></span>}>
          <ul className="space-y-3">
            {inc.recommendations.map((r, i) => {
              const sent = inc.requests.some((q) => q.orgId === r.org.id && q.status === "sent");
              const declined = inc.requests.some((q) => q.orgId === r.org.id && q.status === "declined");
              return (
                <motion.li key={r.org.id} className={`rounded-xl border p-3 ${i === 0 ? "border-teal-300 bg-teal-50/40" : "border-stone-200"}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="flex items-center gap-1 font-semibold">{i === 0 && <Star className="h-4 w-4 fill-amber-400 text-amber-400" />}{r.org.name}</p>
                      <p className="text-xs capitalize text-stone-500">{r.org.type} · {r.org.area}</p>
                    </div>
                    {declined ? <span className="text-xs text-stone-500">Declined</span> : sent ? <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-800"><Check className="h-3.5 w-3.5" /> Request sent</span> : (
                      <button className={`${btn.secondary} shrink-0 border-teal-700 text-teal-800`} disabled={!!busy} onClick={() => send(r.org.id)}>
                        {busy === r.org.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send request
                      </button>
                    )}
                  </div>
                  <ul className="mt-2 flex flex-wrap gap-1.5">{r.reasons.map((x) => <li key={x} className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-700">{x}</li>)}</ul>
                </motion.li>
              );
            })}
          </ul>
          {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        </Card>
      )}

      <Card title={<span className="inline-flex items-center gap-1.5"><ShieldAlert className="h-4 w-4 text-orange-600" /> While you wait</span>} aside={<span className="text-[10px] text-stone-500">general safety, not vet advice</span>}>
        <ul className="list-disc space-y-1 pl-5 text-sm">{safetyTips(species).map((t) => <li key={t}>{t}</li>)}</ul>
      </Card>

      <AiCard analysis={inc.analysis} />

      <Card title="Share the rescue request" aside={<span className="text-[10px] text-stone-500">for WhatsApp or SMS</span>}>
        <RequestCard text={text} />
        <div className="mt-3 flex gap-2">
          <button className={btn.secondary} onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); toast.success("Copied. Paste it into any chat."); setTimeout(() => setCopied(false), 2000); }}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy"}
          </button>
          <a className={`${btn.secondary} border-[#25D366] text-[#128C7E]`} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>
        </div>
      </Card>

      <Card title="Updates"><Timeline events={inc.events} now={now} /></Card>
    </main>
  );
}

/** The plain-text request shown as a readable card (the copied text stays plain for chat apps). */
function RequestCard({ text }: { text: string }) {
  const [head, ...lines] = text.split("\n");
  return (
    <div className="overflow-hidden rounded-xl border border-stone-200">
      <p className="bg-stone-900 px-3 py-2 text-xs font-semibold tracking-wide text-white">{head}</p>
      <dl className="divide-y divide-stone-100 text-xs">
        {lines.map((l) => {
          const at = l.indexOf(": ");
          return (
            <div key={l} className="grid grid-cols-[7.5rem_1fr] gap-2 px-3 py-1.5">
              <dt className="font-medium text-stone-500">{at > 0 ? l.slice(0, at) : ""}</dt>
              <dd className="break-words text-stone-800">{at > 0 ? l.slice(at + 2) : l}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
