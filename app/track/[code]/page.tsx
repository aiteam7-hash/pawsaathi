"use client";
import { AlertTriangle, ArrowLeft, Check, CircleHelp, Copy, Lightbulb, Loader2, MapPin, Phone, Send, ShieldAlert, Star, Stethoscope, Volume2 } from "lucide-react";
import { LANGUAGES } from "@/lib/languages";
import { speak } from "../../voice";
import { motion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { rescueRequestText } from "@/lib/request-text";
import { safetyTips } from "@/lib/safety";
import type { Org, Status } from "@/lib/schemas";
import type { PublicIncidentView } from "@/lib/view";
import { addMine } from "../../me/myReports";
import { AiCard, btn, Card, FindingList, LevelBadge, LiveDot, Logo, OriginalAndTranslation, PhotoEvidence, postAction, ResponderBrief, SPECIES_ICON, STATUS_TEXT, StatusStepper, timeAgo, Timeline, TreatmentTrack, usePoll } from "../../ui";
import { QuickQuestions } from "./QuickQuestions";

const RouteMap = dynamic(() => import("../../maps").then((m) => m.RouteMap), { ssr: false, loading: () => <div className="h-48 animate-pulse rounded-xl bg-slate-100" /> });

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

  // First load: remember this case on the phone (for /me) and confirm an automatic alert if one went out.
  const announced = useRef(false);
  useEffect(() => {
    if (!inc || announced.current) return;
    announced.current = true;
    addMine(inc.code);
    if (new URLSearchParams(window.location.search).get("sent")) {
      const auto = inc.requests.find((r) => r.sentBy === "Auto-dispatch");
      if (auto) toast.success(`Alert sent to ${auto.orgName} automatically`, { description: "They'll confirm here. You don't need to call." });
      window.history.replaceState(null, "", window.location.pathname);
    }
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
  if (!inc) return <main className="mx-auto w-full max-w-md space-y-4 p-4" role="status"><span className="sr-only">Loading case…</span>{[0, 1, 2].map((i) => <div key={i} aria-hidden className="h-28 animate-pulse rounded-2xl bg-slate-200/70" />)}</main>;

  const text = rescueRequestText(inc, window.location.origin);
  const species = inc.analysis?.status === "done" ? inc.analysis.species : undefined;
  const pending = inc.requests.filter((r) => r.status === "sent");
  const open = !["resolved", "cannot_locate", "closed"].includes(inc.status);
  const routeOrg = inc.assignedOrg ?? data.orgs.find((o) => o.id === pending[0]?.orgId);
  const animal = inc.report.lat !== undefined ? { lat: inc.report.lat, lng: inc.report.lng! } : undefined;

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-5 pb-10 lg:max-w-5xl">
      <div className="flex items-center justify-between">
        <Link href="/" className="inline-flex min-h-11 items-center gap-1 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Home</Link>
        <span className="inline-flex items-center gap-2 text-sm text-slate-500"><Logo className="h-5 w-5" /> Case <b className="text-slate-900">{inc.code}</b></span>
      </div>

      <div className="mt-2 space-y-4 lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0">
        {/* Left: the animal, where things stand, and how far help is */}
        <div className="space-y-4">
          <motion.section layout className="overflow-hidden rounded-3xl bg-[#0b1220] text-white shadow-xl shadow-slate-900/10" aria-label="Case status">
            {inc.report.photo ? (
              <PhotoEvidence photo={inc.report.photo} analysis={inc.analysis} className="aspect-[4/3] w-full rounded-none" />
            ) : (
              <div className="grid aspect-[16/7] w-full place-items-center bg-gradient-to-br from-[#0f2a2e] to-[#0b1220] text-7xl" aria-hidden>{species ? SPECIES_ICON[species] : "🐾"}</div>
            )}
            <div className="p-5">
              <p className="flex items-center gap-2 text-xs text-slate-300">{open && <LiveDot color="bg-teal-400" />} Live status, reported {timeAgo(inc.createdAt, now)}</p>
              <motion.p key={inc.status} role="status" aria-live="polite" className="mt-1.5 text-xl font-semibold leading-snug" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>{STATUS_TEXT[inc.status].long}</motion.p>
              {inc.assignedOrg && (
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-200">
                  <span>Responding: <Link href={`/partners/${inc.assignedOrg.id}`} className="font-semibold text-teal-200 underline-offset-2 hover:underline">{inc.assignedOrg.name}</Link></span>
                  <a href={`tel:${inc.assignedOrg.phone.replace(/\s/g, "")}`} className="inline-flex min-h-11 items-center gap-1 text-teal-200 underline"><Phone className="h-3.5 w-3.5" />{inc.assignedOrg.phone}</a>
                </p>
              )}
              {inc.duplicateOfCode && <p className="mt-1 text-sm text-slate-200">Rescuers linked this report to case <Link className="text-teal-200 underline" href={`/track/${inc.duplicateOfCode}`}>{inc.duplicateOfCode}</Link> (same animal).</p>}
              {inc.animalMatch && (
                <p className="mt-2 rounded-xl bg-white/10 px-3 py-2 text-sm text-slate-100">
                  🐾 <b>PawPrint ID:</b> this looks like the same animal as case <Link className="text-teal-200 underline" href={`/track/${inc.animalMatch.code}`}>{inc.animalMatch.code}</Link> ({Math.round(inc.animalMatch.confidence * 100)}% match).{" "}
                  <Link className="text-teal-200 underline" href={`/animals/${inc.animalId}`}>See its history</Link>
                </p>
              )}
              {inc.status !== "closed" && inc.status !== "cannot_locate" && <div className="mt-4 rounded-2xl bg-white p-3 text-slate-900"><StatusStepper status={inc.status} /></div>}
              <ListenButton text={`Case ${inc.code}. ${STATUS_TEXT[inc.status].long}${inc.assignedOrg ? ` ${inc.assignedOrg.name} is responding.` : ""}${inc.eta && !inc.eta.arrived ? ` They should arrive in about ${inc.eta.minutes} minutes.` : ""}`}
                language={inc.analysis?.status === "done" ? inc.analysis.language : "en"} />
            </div>
          </motion.section>

          {inc.eta && inc.assignedOrg && <EtaBlock eta={inc.eta} orgName={inc.assignedOrg.name} />}

          {open && inc.followUps.length > 0 && Object.keys(inc.answers).length === 0 && <QuickQuestions inc={inc} onSaved={reload} />}

          {animal && (routeOrg || open) && (
            <Card title={routeOrg ? <>Route from {routeOrg.name}</> : "Where you reported it"}>
              <RouteMap animal={animal} org={routeOrg} orgName={routeOrg?.name} progress={inc.status === "en_route" ? inc.eta?.progress : undefined} />
            </Card>
          )}
        </div>

        {/* Right: treatment, what the team knows, what to do meanwhile */}
        <div className="space-y-4">
          {(inc.status === "in_treatment" || (inc.treatment?.length ?? 0) > 0) && inc.assignedOrg && (
            <Card title={<span className="inline-flex items-center gap-1.5"><Stethoscope className="h-4 w-4 text-indigo-600" /> Treatment at {inc.assignedOrg.name}</span>}
              aside={<Link href={`/partners/${inc.assignedOrg.id}`} className="text-xs font-medium text-teal-700 hover:underline">About this hospital</Link>}>
              <TreatmentTrack updates={inc.treatment ?? []} now={now} />
            </Card>
          )}

          {open && inc.analysis?.status === "done" && inc.analysis.responderBrief && (
            <Card title="What the rescue team is bringing">
              <ResponderBrief analysis={inc.analysis} />
            </Card>
          )}

          <Card title="What you told us">
            <OriginalAndTranslation text={inc.report.description} analysis={inc.analysis} />
          </Card>

          <LocationCard inc={inc} />

          <Card title="How urgent is it?" aside={<LevelBadge level={inc.triage.level} big />}>
            <ul className="list-disc space-y-1 pl-5 text-sm">{inc.triage.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
            <p className="mt-2 text-[11px] text-slate-500">Ranked by fixed rules from what was seen and answered. The rescue team can change it.</p>
          </Card>

          {open && pending.length > 0 && (
            <Card title={<span className="inline-flex items-center gap-1.5"><Send className="h-4 w-4 text-sky-700" /> Request sent: waiting for confirmation</span>}>
              <ul className="space-y-2 text-sm">
                {pending.map((r) => (
                  <li key={r.orgId} className="flex items-center gap-2 rounded-xl bg-sky-50 p-3">
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-700" />
                    <span><b>{r.orgName}</b>, sent {timeAgo(r.sentAt, now)}
                      {r.overdue && <span className="mt-1 block font-medium text-orange-700">No reply yet. Send it to another group below as well.</span>}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {inc.recommendations.length > 0 && (
            <Card title={<span className="inline-flex items-center gap-1.5"><Lightbulb className="h-4 w-4 text-amber-500" /> Recommended rescue support <span className="font-normal text-slate-500">(not contacted yet)</span></span>}>
              <ul className="space-y-3">
                {inc.recommendations.map((r, i) => {
                  const sent = inc.requests.some((q) => q.orgId === r.org.id && q.status === "sent");
                  const declined = inc.requests.some((q) => q.orgId === r.org.id && q.status === "declined");
                  return (
                    <motion.li key={r.org.id} className={`rounded-xl border p-3 ${i === 0 ? "border-teal-300 bg-teal-50/40" : "border-slate-200"}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="flex items-center gap-1 font-semibold">{i === 0 && <Star className="h-4 w-4 fill-amber-400 text-amber-400" />}{r.org.name}</p>
                          <p className="text-xs capitalize text-slate-500">{r.org.type}, {r.org.area}</p>
                        </div>
                        {declined ? <span className="text-xs text-slate-500">Declined</span> : sent ? <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-800"><Check className="h-3.5 w-3.5" /> Request sent</span> : (
                          <button className={`${btn.secondary} min-h-11 shrink-0 border-teal-700 text-teal-800`} disabled={!!busy} onClick={() => send(r.org.id)} aria-label={`Send request to ${r.org.name}`}>
                            {busy === r.org.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send request
                          </button>
                        )}
                      </div>
                      <ul className="mt-2 flex flex-wrap gap-1.5">{r.reasons.map((x) => <li key={x} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">{x}</li>)}</ul>
                    </motion.li>
                  );
                })}
              </ul>
              {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
            </Card>
          )}

          <Card title={<span className="inline-flex items-center gap-1.5"><ShieldAlert className="h-4 w-4 text-orange-600" /> While you wait</span>} aside={<span className="text-[10px] text-slate-500">general safety, not vet advice</span>}>
            <ul className="list-disc space-y-1 pl-5 text-sm">{safetyTips(species).map((t) => <li key={t}>{t}</li>)}</ul>
          </Card>

          <AiCard analysis={inc.analysis}>
            <div className="mt-3"><FindingList analysis={inc.analysis} /></div>
          </AiCard>

          <Card title="Share the rescue request" aside={<span className="text-[10px] text-slate-500">for WhatsApp or SMS</span>}>
            <RequestCard text={text} />
            <div className="mt-3 flex gap-2">
              <button className={`${btn.secondary} min-h-11`} onClick={async () => { try { await navigator.clipboard.writeText(text); setCopied(true); toast.success("Copied. Paste it into any chat."); setTimeout(() => setCopied(false), 2000); } catch { toast.error("Couldn't copy. Select the text and copy it manually."); } }}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy"}
              </button>
              <a className={`${btn.secondary} min-h-11 border-[#25D366] text-[#128C7E]`} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>
            </div>
          </Card>

          <Card title="Updates"><Timeline events={inc.events} now={now} /></Card>
        </div>
      </div>
    </main>
  );
}

/** How long until help arrives. The number is the point of this card; everything else supports it. */
function EtaBlock({ eta, orgName }: { eta: NonNullable<PublicIncidentView["eta"]>; orgName: string }) {
  if (eta.arrived) {
    return (
      <section className="flex items-center gap-3 rounded-2xl border border-teal-200 bg-teal-50 p-4" aria-label="Arrival">
        <Check className="h-6 w-6 text-teal-700" />
        <p className="text-lg font-semibold text-teal-900">Rescuers are with the animal</p>
      </section>
    );
  }
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="eta-label">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p id="eta-label" className="text-sm text-slate-600">Estimated arrival of {orgName}</p>
          <p className="tabular mt-1 text-5xl font-semibold tracking-tight text-slate-900">~{eta.minutes}<span className="ml-1 text-xl font-medium text-slate-500">min</span></p>
        </div>
        <p className="tabular pb-1.5 text-sm text-slate-500">{eta.distanceKm.toFixed(1)} km away</p>
      </div>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Journey progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(eta.progress * 100)}>
        <motion.div className="h-full rounded-full bg-teal-600" initial={false} animate={{ width: `${Math.max(3, eta.progress * 100)}%` }} transition={{ duration: 1, ease: "easeOut" }} />
      </div>
      <p className="mt-2 text-xs text-slate-500">Estimate from distance; updates live.</p>
    </section>
  );
}

/** The plain-text request shown as a readable card (the copied text stays plain for chat apps). */
function RequestCard({ text }: { text: string }) {
  const [head, ...lines] = text.split("\n");
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <p className="bg-slate-900 px-3 py-2 text-xs font-semibold tracking-wide text-white">{head}</p>
      <dl className="divide-y divide-slate-100 text-xs">
        {lines.map((l) => {
          const at = l.indexOf(": ");
          return (
            <div key={l} className="grid grid-cols-[7.5rem_1fr] gap-2 px-3 py-1.5">
              <dt className="font-medium text-slate-500">{at > 0 ? l.slice(0, at) : ""}</dt>
              <dd className="break-words text-slate-800">{at > 0 ? l.slice(at + 2) : l}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function LocationCard({ inc }: { inc: PublicIncidentView }) {
  const r = inc.report;
  const c = inc.locationCheck;
  if (!r.locationText && !r.pincode && !c) return null;
  const tone = c ? { match: "text-teal-800", near: "text-amber-800", mismatch: "text-red-700", unverified: "text-slate-600" }[c.status] : "";
  const Icon = c ? { match: Check, near: CircleHelp, mismatch: AlertTriangle, unverified: CircleHelp }[c.status] : MapPin;
  return (
    <Card title={<span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4 text-slate-500" /> Location</span>}>
      <p className="text-sm text-slate-900">{r.locationText || "No address typed"}{r.pincode && <span className="tabular ml-2 text-slate-500">PIN {r.pincode}</span>}</p>
      {r.locationSource === "geocoded" && <p className="mt-1 text-xs text-slate-500">Located from the address and PIN (no GPS).</p>}
      {c && <p className={`mt-2 flex gap-1.5 text-sm ${tone}`}><Icon className="mt-0.5 h-4 w-4 shrink-0" />{c.detail}</p>}
    </Card>
  );
}

/** Reads the status aloud in the reporter's language (Sarvam voices), with a language picker. */
function ListenButton({ text, language }: { text: string; language: string }) {
  const [lang, setLang] = useState<string>(() => LANGUAGES.find((l) => l.iso === language.split("-")[0])?.code ?? "en-IN");
  const [busy, setBusy] = useState(false);
  return (
    <div className="mt-3 flex items-center gap-2">
      <button type="button" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await speak(text, lang, { translate: lang !== "en-IN" }); } catch { toast.error("Couldn't play the voice update"); } finally { setBusy(false); }
      }} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium text-white transition hover:bg-white/20 disabled:opacity-60">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Volume2 className="h-4 w-4" />} {busy ? "Speaking…" : "Listen"}
      </button>
      <label className="sr-only" htmlFor="listen-lang">Language</label>
      <select id="listen-lang" value={lang} onChange={(e) => setLang(e.target.value)} className="min-h-10 rounded-full border border-white/15 bg-transparent px-3 text-sm text-white [&>option]:text-slate-900">
        {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
      </select>
    </div>
  );
}
