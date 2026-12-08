"use client";
import { Volume2 } from "lucide-react";
import { LANGUAGES } from "@/lib/languages";
import { speak } from "../../voice";
import { RequireRole } from "../../account";
import { AlertTriangle, Check, ClipboardCheck, ExternalLink, HeartPulse, Inbox, Loader2, MapPin, Phone, Siren, Truck, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { use, useState } from "react";
import { toast } from "sonner";
import { distanceKm } from "@/lib/matching";
import type { LocationCheck, Org, Status, TreatmentStage } from "@/lib/schemas";
import type { IncidentView } from "@/lib/view";
import { TIER_LABEL, type OrgScore } from "@/lib/scoring";
import { NEXT } from "@/lib/workflow";
import { activeFor, median, ORG_TYPE } from "../../partners/shared";
import { AppShell, btn, FindingList, fmtDuration, LevelBadge, OriginalAndTranslation, PhotoEvidence, postAction, ResponderBrief, SPECIES_ICON, SPECIES_LABEL, STATUS_TEXT, StatusBadge, timeAgo, TREATMENT_LABEL, TreatmentTrack, usePoll } from "../../ui";

const RouteMap = dynamic(() => import("../../maps").then((m) => m.RouteMap), { ssr: false, loading: () => <div className="h-48 animate-pulse rounded-xl bg-slate-200" /> });

type Data = { incidents: IncidentView[]; orgs: Org[]; now: number; scores?: Record<string, OrgScore>; viewer?: "admin" | "org" };
type Tab = "incoming" | "active" | "ward" | "history";

const DECLINE_REASONS = ["Ambulance out on another rescue", "No beds free", "Outside our area", "Can't handle this species"];
const MOVE_LABEL: Partial<Record<Status, string>> = { en_route: "On the way", on_site: "On site", in_treatment: "Admit for treatment", resolved: "Resolved", cannot_locate: "Couldn't find it" };
const STAGES: TreatmentStage[] = ["admitted", "diagnostics", "surgery", "recovering", "discharged"];
const CHECK_TONE: Record<LocationCheck["status"], { cls: string; label: string }> = {
  match: { cls: "bg-emerald-50 text-emerald-800 border-emerald-200", label: "Address matches GPS" },
  near: { cls: "bg-amber-50 text-amber-900 border-amber-200", label: "Address near GPS" },
  mismatch: { cls: "bg-red-50 text-red-800 border-red-200", label: "Address doesn't match GPS" },
  unverified: { cls: "bg-slate-50 text-slate-700 border-slate-200", label: "Address not verified" },
};

function PartnerPortalInner({ params }: PageProps<"/portal/[id]">) {
  const { id } = use(params);
  const { data, error, reload } = usePoll<Data>("/api/incidents", 6_000);
  const [tab, setTab] = useState<Tab>("incoming");
  const [busy, setBusy] = useState<string>();
  const [selectedId, setSelectedId] = useState<string>();
  const org = data?.orgs.find((o) => o.id === id);

  const act = async (key: string, incId: string, body: object, done: string) => {
    setBusy(key);
    try {
      await postAction(incId, body);
      await reload();
      toast.success(done);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That didn't go through. Try again.");
      return false;
    } finally {
      setBusy(undefined);
    }
  };

  if (data && !org) {
    return <AppShell active="/portal" title="Partner not found"><p className="text-sm text-slate-600">No partner with that link. <Link href="/portal" className="text-teal-700 underline">Choose your organisation</Link></p></AppShell>;
  }
  if (!data || !org) {
    return <AppShell active="/portal" title="Partner portal">{error ? <p role="alert" className="text-sm text-red-700">{error}</p> : <div className="h-64 animate-pulse rounded-xl bg-slate-200" />}</AppShell>;
  }

  const now = data.now;
  const incoming = data.incidents.filter((i) => i.requests.some((r) => r.orgId === id && r.status === "sent"));
  const mine = data.incidents.filter((i) => i.assignedOrgId === id);
  const active = mine.filter((i) => ["accepted", "en_route", "on_site"].includes(i.status));
  const ward = mine.filter((i) => i.status === "in_treatment");
  const history = mine.filter((i) => ["resolved", "cannot_locate", "closed"].includes(i.status));
  const responseTimes = data.incidents.flatMap((i) => i.requests.filter((r) => r.orgId === id && r.status === "accepted" && r.respondedAt).map((r) => Date.parse(r.respondedAt!) - Date.parse(r.sentAt)));
  const med = median(responseTimes);
  const load = activeFor(id, data.incidents).length;
  const selected = active.find((i) => i.id === selectedId) ?? active[0];

  const tabs: { id: Tab; label: string; count: number; icon: typeof Inbox }[] = [
    { id: "incoming", label: "Incoming requests", count: incoming.length, icon: Inbox },
    { id: "active", label: "Active rescues", count: active.length, icon: Truck },
    { id: "ward", label: "Treatment ward", count: ward.length, icon: HeartPulse },
    { id: "history", label: "History", count: history.length, icon: ClipboardCheck },
  ];

  return (
    <AppShell active="/portal" title={org.name} subtitle={`${ORG_TYPE[org.type]} in ${org.area}, ${org.hours.toLowerCase()}`}
      actions={<Link href={`/partners/${org.id}`} className={btn.secondary}><ExternalLink className="h-4 w-4" /> Public profile</Link>}>
      {error && <p role="alert" className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{error}</p>}
      {data.viewer === "admin" && <p className="mb-3 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">You are viewing this dashboard as an admin. Actions you take here are recorded under your name.</p>}
      {data.scores?.[id] && (() => {
        const sc = data.scores[id];
        return (
          <section className="mb-4 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white p-4" aria-label="Rescue score">
            <div className="tabular grid h-14 w-14 place-items-center rounded-full border-4 border-teal-600 text-lg font-semibold text-slate-900">{sc.score}</div>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-900">Rescue score: {TIER_LABEL[sc.tier]}</p>
              <p className="text-sm text-slate-600">Higher scores get more requests. Accept quickly, resolve cases and avoid leaving requests unanswered. Very low scores can lead to suspension.</p>
            </div>
            <p className="text-xs text-slate-500">{sc.stats.resolved} resolved · {sc.stats.declined} declined · {sc.stats.ignored} unanswered</p>
          </section>
        );
      })()}

      {/* KPI strip: every number is computed from live case data */}
      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 md:grid-cols-5" aria-label="Today at a glance">
        {[
          { label: "Waiting for your reply", value: incoming.length, tone: incoming.some((i) => i.requests.some((r) => r.orgId === id && r.overdue)) ? "text-amber-700" : "text-slate-900" },
          { label: "Active rescues", value: active.length, tone: "text-slate-900" },
          { label: "In treatment", value: ward.length, tone: "text-indigo-700" },
          { label: "Beds in use", value: `${ward.length} / ${org.beds}`, tone: "text-slate-900" },
          { label: "Median time to accept", value: med === undefined ? "No data" : fmtDuration(med), tone: "text-slate-900" },
        ].map((k) => (
          <div key={k.label} className="bg-white px-4 py-3">
            <p className={`tabular text-2xl font-semibold ${k.tone}`}>{k.value}</p>
            <p className="text-xs text-slate-500">{k.label}</p>
          </div>
        ))}
      </section>
      <p className="mt-2 text-xs text-slate-500">Load {load} of {org.capacity} rescue slots. {org.vetsOnDuty} vet{org.vetsOnDuty === 1 ? "" : "s"} on duty.</p>

      <div className="mt-5 flex gap-1 overflow-x-auto border-b border-slate-200" role="group" aria-label="Portal sections">
        {tabs.map((t) => (
          <button key={t.id} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}
            className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm transition ${tab === t.id ? "border-teal-700 font-medium text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            <t.icon className="h-4 w-4" /> {t.label}
            <span className={`tabular rounded-full px-1.5 text-[11px] ${t.id === "incoming" && t.count ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-600"}`}>{t.count}</span>
          </button>
        ))}
      </div>

      <div className="mt-4">
        {tab === "incoming" && (
          incoming.length === 0 ? <Empty text="No requests waiting. New cases sent to you appear here within a few seconds." /> : (
            <ul className="space-y-3">
              {incoming.map((i) => <IncomingRow key={i.id} inc={i} org={org} now={now} busy={busy} act={act} />)}
            </ul>
          )
        )}

        {tab === "active" && (
          active.length === 0 ? <Empty text="No active rescues. Cases you accept show here until the animal is admitted or the case is closed." /> : (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
                {active.map((i) => {
                  const a = i.analysis?.status === "done" ? i.analysis : null;
                  const on = selected?.id === i.id;
                  return (
                    <li key={i.id} className={on ? "bg-teal-50/40" : ""}>
                      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                        <button onClick={() => setSelectedId(i.id)} aria-pressed={on} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                          <span className="text-2xl" aria-hidden>{a ? SPECIES_ICON[a.species] : "❔"}</span>
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-2"><b className="text-slate-900">{i.code}</b><LevelBadge level={i.triage.level} /><StatusBadge status={i.status} /></span>
                            <span className="block truncate text-sm text-slate-600">{i.report.description || a?.summary}</span>
                            <span className="block text-xs text-slate-500">{i.report.locationText || "GPS location"}{i.report.pincode && `, PIN ${i.report.pincode}`}</span>
                          </span>
                        </button>
                        <div className="flex flex-wrap gap-1.5">
                          {(NEXT[i.status] ?? []).map((s) => (
                            <button key={s} disabled={!!busy} onClick={() => { if ((s === "resolved" || s === "cannot_locate") && !confirm(`${MOVE_LABEL[s]}: this closes ${i.code}. Continue?`)) return; act(`${i.id}-${s}`, i.id, { type: "set_status", orgId: id, status: s }, `${i.code}: ${STATUS_TEXT[s].short}`); }}
                              className={s === "cannot_locate" ? btn.danger : s === "in_treatment" ? `${btn.secondary} border-indigo-300 text-indigo-800` : btn.secondary}>
                              {busy === `${i.id}-${s}` && <Loader2 className="h-4 w-4 animate-spin" />}{MOVE_LABEL[s] ?? STATUS_TEXT[s].short}
                            </button>
                          ))}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {selected && <CaseSide inc={selected} org={org} now={now} />}
            </div>
          )
        )}

        {tab === "ward" && (
          ward.length === 0 ? <Empty text="No animals admitted. Use “Admit for treatment” on an active rescue when the animal arrives." /> : (
            <ul className="space-y-3">
              {ward.map((i) => <WardRow key={i.id} inc={i} orgId={id} now={now} busy={busy} act={act} />)}
            </ul>
          )
        )}

        {tab === "history" && (
          history.length === 0 ? <Empty text="No closed cases yet." /> : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr><th className="px-4 py-2 font-medium">Case</th><th className="px-4 py-2 font-medium">Animal</th><th className="px-4 py-2 font-medium">Outcome</th><th className="px-4 py-2 font-medium">Last treatment step</th><th className="px-4 py-2 font-medium">Total time</th><th className="px-4 py-2 font-medium">Reported</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((i) => {
                    const a = i.analysis?.status === "done" ? i.analysis : null;
                    const end = i.events.at(-1)?.at ?? i.createdAt;
                    const last = i.treatment?.at(-1);
                    return (
                      <tr key={i.id}>
                        <td className="px-4 py-2"><Link href={`/track/${i.code}`} className="font-medium text-teal-700 underline">{i.code}</Link></td>
                        <td className="px-4 py-2">{a ? `${SPECIES_ICON[a.species]} ${SPECIES_LABEL[a.species]}` : "Unclear"}</td>
                        <td className="px-4 py-2"><StatusBadge status={i.status} /></td>
                        <td className="px-4 py-2 text-slate-600">{last ? `${TREATMENT_LABEL[last.stage]}${last.note ? `: ${last.note}` : ""}` : "Not admitted"}</td>
                        <td className="tabular px-4 py-2">{fmtDuration(Date.parse(end) - Date.parse(i.createdAt))}</td>
                        <td className="px-4 py-2 text-slate-500">{timeAgo(i.createdAt, now)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </AppShell>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">{text}</p>;
}

type Act = (key: string, incId: string, body: object, done: string) => Promise<boolean>;

function CheckBadge({ check }: { check?: LocationCheck }) {
  if (!check) return null;
  const t = CHECK_TONE[check.status];
  return (
    <p className={`mt-2 rounded-lg border px-2.5 py-1.5 text-xs ${t.cls}`}>
      <b className="font-medium">{t.label}.</b> {check.detail}
    </p>
  );
}

function IncomingRow({ inc, org, now, busy, act }: { inc: IncidentView; org: Org; now: number; busy?: string; act: Act }) {
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const req = inc.requests.find((r) => r.orgId === org.id && r.status === "sent")!;
  const a = inc.analysis?.status === "done" ? inc.analysis : null;
  const r = inc.report;
  const km = r.lat !== undefined && r.lng !== undefined ? distanceKm({ lat: r.lat, lng: r.lng }, org) : undefined;
  const waited = now - Date.parse(req.sentAt);

  return (
    <li className={`rounded-xl border bg-white p-4 ${req.overdue ? "border-amber-300" : inc.triage.level === "critical" ? "border-red-200" : "border-slate-200"}`}>
      <div className="flex flex-wrap gap-4">
        {r.photo ? (
          <PhotoEvidence photo={r.photo} analysis={inc.analysis} className="aspect-[4/3] w-full shrink-0 sm:w-64" />
        ) : (
          <span className="grid h-24 w-24 shrink-0 place-items-center rounded-lg bg-slate-100 text-4xl" aria-hidden>{a ? SPECIES_ICON[a.species] : "❔"}</span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <b className="text-slate-900">{inc.code}</b>
            <LevelBadge level={inc.triage.level} />
            <span className="text-sm text-slate-600">{a ? SPECIES_LABEL[a.species] : "Animal unclear"}</span>
            <span className={`tabular ml-auto rounded-full px-2 py-0.5 text-xs ${req.overdue ? "bg-amber-100 font-medium text-amber-900" : "bg-slate-100 text-slate-600"}`}>
              {req.overdue && <AlertTriangle className="mr-1 inline h-3 w-3" />}Waiting {fmtDuration(waited)}{req.overdue && ", past the 10-minute reply target"}
            </span>
          </div>
          <div className="mt-2"><OriginalAndTranslation text={r.description || "Photo only"} analysis={inc.analysis} /></div>
          {a && <p className="mt-1 text-sm text-slate-600"><span className="text-slate-500">AI reading (unconfirmed): </span>{a.summary}</p>}
          <div className="mt-2"><FindingList analysis={inc.analysis} /></div>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
            <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-slate-400" />{r.locationText || "GPS location only"}{r.pincode && `, PIN ${r.pincode}`}</span>
            {km !== undefined && <span className="tabular">{km.toFixed(1)} km from you</span>}
            <span>Sent by {req.sentBy === "Auto-dispatch" ? "auto-dispatch (critical/high rule)" : req.sentBy.toLowerCase()}</span>
            {r.lat !== undefined && <a className="text-teal-700 underline" href={`https://maps.google.com/?q=${r.lat},${r.lng}`} target="_blank" rel="noreferrer">Open in Maps</a>}
          </div>
          <CheckBadge check={inc.locationCheck} />
          {inc.triage.reasons.length > 0 && <p className="mt-2 text-xs text-slate-500">Why {inc.triage.level.replace("_", " ")}: {inc.triage.reasons.join("; ")}</p>}
        </div>
      </div>
      {a && <div className="mt-3"><p className="mb-1 text-xs font-semibold text-slate-700">Bring</p><ResponderBrief analysis={inc.analysis} /></div>}

      {!declining ? (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          <button className={`${btn.primary} !py-2 text-sm`} disabled={!!busy} onClick={() => act(`${inc.id}-accept`, inc.id, { type: "respond_request", orgId: org.id, accept: true }, `${inc.code} accepted. The reporter can see you're responding.`)}>
            {busy === `${inc.id}-accept` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Accept case
          </button>
          <button className={btn.secondary} disabled={!!busy} onClick={() => setDeclining(true)}><X className="h-4 w-4" /> Decline</button>
          {inc.triage.level === "critical" && <span className="flex items-center gap-1 text-xs font-medium text-red-700"><Siren className="h-3.5 w-3.5" /> Critical: reply quickly so the coordinator can reroute if needed</span>}
        </div>
      ) : (
        <form className="mt-3 space-y-2 border-t border-slate-100 pt-3" onSubmit={async (e) => {
          e.preventDefault();
          if (await act(`${inc.id}-decline`, inc.id, { type: "respond_request", orgId: org.id, accept: false, reason: reason.trim() }, `${inc.code} declined. The coordinator has your reason.`)) setDeclining(false);
        }}>
          <p className="text-sm font-medium text-slate-900">Why can&apos;t you take it? The coordinator uses this to reroute.</p>
          <div className="flex flex-wrap gap-1.5">
            {DECLINE_REASONS.map((d) => (
              <button type="button" key={d} aria-pressed={reason === d} onClick={() => setReason(d)}
                className={`rounded-lg border px-2.5 py-1 text-xs ${reason === d ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700"}`}>{d}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Decline reason</span>
              <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Or type a reason"
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20" />
            </label>
            <button className={btn.danger} disabled={!!busy || reason.trim().length < 3}>{busy === `${inc.id}-decline` && <Loader2 className="h-4 w-4 animate-spin" />}Decline case</button>
            <button type="button" className={btn.secondary} onClick={() => setDeclining(false)}>Cancel</button>
          </div>
        </form>
      )}
    </li>
  );
}

function CaseSide({ inc, org, now }: { inc: IncidentView; org: Org; now: number }) {
  const r = inc.report;
  const a = inc.analysis?.status === "done" ? inc.analysis : null;
  return (
    <aside className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2"><b>{inc.code}</b><StatusBadge status={inc.status} /><span className="ml-auto text-xs text-slate-500">Reported {timeAgo(inc.createdAt, now)}</span></div>
      {inc.eta && <p className="tabular rounded-lg bg-sky-50 px-3 py-2 text-sm font-medium text-sky-900">{inc.eta.arrived ? "On site" : `ETA about ${inc.eta.minutes} min`}, {inc.eta.distanceKm.toFixed(1)} km by road <span className="font-normal text-sky-700">(estimate)</span></p>}
      {r.lat !== undefined && r.lng !== undefined ? <RouteMap animal={{ lat: r.lat, lng: r.lng }} org={org} orgName={org.name} progress={inc.status === "en_route" ? inc.eta?.progress : undefined} /> : <p className="text-sm text-slate-500">No map pin. Use the address below.</p>}
      <ResponderBrief analysis={inc.analysis} />
      <VoiceBrief inc={inc} />
      <dl className="space-y-1.5 text-sm">
        <div><dt className="inline text-slate-500">Address: </dt><dd className="inline">{r.locationText || "Not typed"}{r.pincode && `, PIN ${r.pincode}`}</dd></div>
        <div><dt className="inline text-slate-500">Animal: </dt><dd className="inline">{a ? `${SPECIES_LABEL[a.species]}, ${a.incidentType.replace("_", " ")}` : "Unclear"}</dd></div>
        <div className="flex items-center gap-1"><dt className="text-slate-500">Reporter: </dt>
          <dd>{r.reporterPhone ? <a href={`tel:${r.reporterPhone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 text-teal-700 underline"><Phone className="h-3.5 w-3.5" />{r.reporterName ?? "Call"} {r.reporterPhone}</a> : "No contact shared"}</dd></div>
        <div><dt className="inline text-slate-500">Can stay nearby: </dt><dd className="inline">{inc.canStay ?? "Not answered"}</dd></div>
      </dl>
      <CheckBadge check={inc.locationCheck} />
      <Link href={`/track/${inc.code}`} className="inline-flex items-center gap-1 text-sm text-teal-700 underline"><ExternalLink className="h-3.5 w-3.5" /> What the reporter sees</Link>
    </aside>
  );
}

function WardRow({ inc, orgId, now, busy, act }: { inc: IncidentView; orgId: string; now: number; busy?: string; act: Act }) {
  const [note, setNote] = useState("");
  const a = inc.analysis?.status === "done" ? inc.analysis : null;
  const updates = inc.treatment ?? [];
  const currentIdx = Math.max(...updates.map((u) => STAGES.indexOf(u.stage)), 0);
  const nextStages = STAGES.filter((_, i) => i > currentIdx);
  const admitted = updates[0]?.at;

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-2xl" aria-hidden>{a ? SPECIES_ICON[a.species] : "❔"}</span>
        <b className="text-slate-900">{inc.code}</b>
        <LevelBadge level={inc.triage.level} />
        <span className="text-sm text-slate-600">{a ? SPECIES_LABEL[a.species] : "Animal unclear"}</span>
        {admitted && <span className="tabular ml-auto text-xs text-slate-500">In care for {fmtDuration(now - Date.parse(admitted))}</span>}
      </div>
      <p className="mt-1 text-sm text-slate-600">{inc.report.description}</p>
      <div className="mt-3"><TreatmentTrack updates={updates} now={now} /></div>
      <form className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3" onSubmit={(e) => e.preventDefault()}>
        <label className="min-w-0 flex-1">
          <span className="sr-only">Treatment note for {inc.code}</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Note for this step (optional), e.g. X-ray shows fracture"
            className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
        </label>
        {nextStages.map((st) => (
          <button key={st} type="button" disabled={!!busy}
            onClick={async () => { if (st === "discharged" && !confirm(`Discharge ${inc.code}? This closes the case.`)) return; if (await act(`${inc.id}-${st}`, inc.id, { type: "treatment_update", orgId, stage: st, note: note.trim() || undefined }, st === "discharged" ? `${inc.code} discharged. Case closed.` : `${inc.code}: ${TREATMENT_LABEL[st]}`)) setNote(""); }}
            className={st === "discharged" ? `${btn.primary} !py-2 text-sm` : `${btn.secondary} border-indigo-200 text-indigo-800`}>
            {busy === `${inc.id}-${st}` && <Loader2 className="h-4 w-4 animate-spin" />}{st === "discharged" ? "Discharge" : TREATMENT_LABEL[st]}
          </button>
        ))}
      </form>
    </li>
  );
}

export default function PartnerPortal(props: Parameters<typeof PartnerPortalInner>[0]) {
  return <RequireRole roles={["admin", "org"]} as="org"><PartnerPortalInner {...props} /></RequireRole>;
}

/** The handoff brief read aloud in the team's language (Sarvam), so the driver can listen instead of reading. */
function VoiceBrief({ inc }: { inc: IncidentView }) {
  const [lang, setLang] = useState("hi-IN");
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState<string>();
  return (
    <div className="rounded-lg bg-violet-50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-violet-700 px-3 text-sm font-medium text-white hover:bg-violet-800 disabled:opacity-60" onClick={async () => {
          setBusy(true);
          try {
            const r = await fetch("/api/voice/brief", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ incidentId: inc.id, language: lang }) });
            const d = await r.json();
            if (!r.ok) throw new Error(d.error);
            setText(d.text);
            if (d.audio) {
              const audio = new Audio(`data:${d.mime};base64,${d.audio}`);
              await audio.play();
            } else await speak(d.text, lang);
          } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't play the brief"); } finally { setBusy(false); }
        }}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Volume2 className="h-4 w-4" />} Play voice brief</button>
        <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Brief language" className="min-h-10 rounded-lg border border-violet-200 bg-white px-2 text-sm">
          {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
        </select>
      </div>
      {text && <p className="mt-2 text-sm text-violet-950">{text}</p>}
    </div>
  );
}
