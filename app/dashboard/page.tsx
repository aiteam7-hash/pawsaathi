"use client";
import { RequireRole } from "../account";
import { Command } from "cmdk";
import { Bell, BellOff, Check, Command as CmdIcon, ExternalLink, Keyboard, Map as MapIcon, RotateCcw, Search, Send, X, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { LEVELS, type Level, type Org } from "@/lib/schemas";
import { LEVEL_LABEL, QUESTIONS } from "@/lib/triage";
import type { IncidentView } from "@/lib/view";
import { OPEN } from "@/lib/workflow";
import { AiCard, AppShell, btn, FindingList, fmtDuration, LevelBadge, LiveDot, NumberTicker, OriginalAndTranslation, PhotoEvidence, postAction, ResponderBrief, SourceTag, SPECIES_ICON, STATUS_TEXT, StatusBadge, timeAgo, Timeline, TREATMENT_LABEL, TreatmentTrack, usePoll } from "../ui";
import { ActivityFeed, CopilotPanel } from "./Copilot";

const MapView = dynamic(() => import("./MapView"), { ssr: false, loading: () => <div className="grid h-[640px] place-items-center rounded-xl bg-slate-100 text-slate-500">Loading satellite map…</div> });

type Data = { incidents: IncidentView[]; orgs: Org[]; now: number };
type View = "queue" | "map" | "dispatch" | "partners";
const SURGE_SIZE = 10;
const COORDINATOR = "Coordinator";

function beep() {
  const ctx = new AudioContext();
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = 880;
  g.gain.setValueAtTime(0.15, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
  o.connect(g).connect(ctx.destination);
  o.start();
  o.stop(ctx.currentTime + 0.25);
}

const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** Every request ever sent, flattened across cases: the coordinator's dispatch log. */
function dispatchRows(incidents: IncidentView[], now: number) {
  return incidents.flatMap((inc) =>
    inc.requests.map((r) => ({
      inc, r,
      waitedMs: (r.respondedAt ? Date.parse(r.respondedAt) : now) - Date.parse(r.sentAt),
    })),
  ).sort((a, b) => b.r.sentAt.localeCompare(a.r.sentAt));
}

function DashboardInner() {
  const { data, error: loadError, reload: load } = usePoll<Data>("/api/incidents", 6_000);
  const [selectedId, setSelectedId] = useState<string>();
  const [view, setView] = useState<View>("queue");
  const [levels, setLevels] = useState<Set<Level>>(new Set());
  const [statusFilter, setStatusFilter] = useState<"open" | "closed" | "all">("open");
  const [surging, setSurging] = useState(0);
  const [sound, setSound] = useState(false);
  const [palette, setPalette] = useState(false);

  const visible = useMemo(() => {
    if (!data) return [];
    return data.incidents
      .filter((i) => !i.duplicateOf)
      .filter((i) => (statusFilter === "all" ? true : statusFilter === "open" ? OPEN.includes(i.status) : !OPEN.includes(i.status)))
      .filter((i) => !levels.size || levels.has(i.triage.level));
  }, [data, statusFilter, levels]);

  const selected = data?.incidents.find((i) => i.id === selectedId) ?? visible[0];
  const openCases = useMemo(() => data?.incidents.filter((i) => !i.duplicateOf && OPEN.includes(i.status)) ?? [], [data]);
  const rows = useMemo(() => (data ? dispatchRows(data.incidents, data.now) : []), [data]);
  const kpi = useMemo(() => {
    const waiting = rows.filter((x) => x.r.status === "sent" && OPEN.includes(x.inc.status));
    return {
      open: openCases.length,
      critical: openCases.filter((i) => i.triage.level === "critical").length,
      waiting: waiting.length,
      overdue: waiting.filter((x) => x.r.overdue).length,
      treatment: openCases.filter((i) => i.status === "in_treatment").length,
      medianResponse: median(rows.filter((x) => x.r.status === "accepted").map((x) => x.waitedMs)),
      declined: rows.filter((x) => x.r.status === "declined").length,
    };
  }, [rows, openCases]);

  // Announce new critical cases (toast + optional beep). First load is silent.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!data) return;
    const ids = new Set(data.incidents.map((i) => i.id));
    if (seen.current) {
      for (const i of data.incidents) {
        if (seen.current.has(i.id) || i.triage.level !== "critical") continue;
        const auto = i.requests.find((r) => r.sentBy === "Auto-dispatch");
        toast.error(`New critical case ${i.code}`, { description: auto ? `Auto-dispatched to ${auto.orgName}` : i.report.description.slice(0, 90), action: { label: "Open", onClick: () => { setView("queue"); setSelectedId(i.id); } } });
        if (sound) beep();
      }
    }
    seen.current = ids;
  }, [data, sound]);

  const surge = async () => {
    for (let n = 0; n < SURGE_SIZE; n++) {
      setSurging(n + 1);
      await fetch(`/api/demo/surge?n=${n}`, { method: "POST" });
      await load();
      await new Promise((r) => setTimeout(r, 1600));
    }
    setSurging(0);
    toast.success(`${SURGE_SIZE} reports arrived. The queue re-ranked itself.`);
  };

  const reset = async () => {
    if (!confirm("Reset all demo data? Reports you created will be removed.")) return;
    await fetch("/api/demo/reset", { method: "POST" });
    seen.current = null;
    setSelectedId(undefined);
    load();
  };

  const open = useCallback((id: string) => { setView("queue"); setStatusFilter("all"); setSelectedId(id); }, []);

  const acceptSelected = useCallback(async () => {
    const req = selected?.requests.find((r) => r.status === "sent");
    if (!selected || !req) return toast("Nothing waiting on this case");
    try {
      await postAction(selected.id, { type: "respond_request", orgId: req.orgId, accept: true });
      await load();
      toast.success(`${req.orgName} accepted ${selected.code} (simulated)`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not accept");
    }
  }, [selected, load]);

  // Keyboard: J/K move through the queue, A simulates the partner accepting, ⌘K or / opens search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); return; }
      const el = e.target as HTMLElement;
      if (palette || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      const idx = visible.findIndex((i) => i.id === selected?.id);
      if (e.key === "j" || e.key === "ArrowDown") { e.preventDefault(); const n = visible[Math.min(idx + 1, visible.length - 1)]; if (n) setSelectedId(n.id); }
      else if (e.key === "k" || e.key === "ArrowUp") { e.preventDefault(); const n = visible[Math.max(idx - 1, 0)]; if (n) setSelectedId(n.id); }
      else if (e.key === "a") acceptSelected();
      else if (e.key === "/") { e.preventDefault(); setPalette(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, selected, palette, acceptSelected]);

  useEffect(() => {
    if (selected) document.getElementById(`row-${selected.id}`)?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  return (
    <AppShell
      active="/dashboard"
      title={<span className="inline-flex items-center gap-2">Command centre {kpi.critical > 0 && <span className="inline-flex items-center gap-1.5 text-xs font-normal text-red-600"><LiveDot /> {kpi.critical} critical</span>}</span>}
      subtitle="Coordinator view across every partner, Bengaluru pilot"
      actions={
        <>
          <button className={btn.secondary} onClick={() => setPalette(true)} title="Search cases and commands (⌘K)"><Search className="h-4 w-4" /><span className="hidden xl:inline">Search</span><kbd className="hidden rounded border border-slate-300 px-1 text-[10px] xl:inline">⌘K</kbd></button>
          <button className={`${btn.secondary} border-amber-400 text-amber-800`} onClick={surge} disabled={!!surging} title="Stage 10 reports arriving over about 20 seconds">
            <Zap className="h-4 w-4" /> {surging ? `Incoming ${surging} of ${SURGE_SIZE}` : "Simulate surge"}
          </button>
          <button className={btn.secondary} onClick={() => setSound((s) => !s)} aria-pressed={sound} aria-label={sound ? "Mute critical alerts" : "Beep on critical cases"}>{sound ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}</button>
          <button className={btn.secondary} onClick={reset} aria-label="Reset demo data"><RotateCcw className="h-4 w-4" /></button>
        </>
      }
    >
      {loadError && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-2 text-center text-sm text-red-800">{loadError}</p>}

      {/* KPI strip: every number is computed from stored data */}
      <dl className="grid grid-cols-2 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-3 xl:grid-cols-6">
        {[
          { label: "Open cases", value: kpi.open },
          { label: "Critical now", value: kpi.critical, tone: kpi.critical ? "text-red-600" : "" },
          { label: "Waiting on a partner", value: kpi.waiting, hint: kpi.overdue ? `${kpi.overdue} past ${10} min` : "none overdue", tone: kpi.overdue ? "text-amber-600" : "" },
          { label: "In treatment", value: kpi.treatment, tone: "text-indigo-600" },
          { label: "Median partner response", text: kpi.medianResponse === undefined ? "–" : fmtDuration(kpi.medianResponse) },
          { label: "Requests declined", value: kpi.declined },
        ].map((k, i) => (
          <div key={k.label} className={`p-4 ${i ? "border-l border-slate-100" : ""} border-b border-slate-100 xl:border-b-0`}>
            <dt className="text-xs text-slate-500">{k.label}</dt>
            <dd className={`tabular mt-1 text-2xl font-semibold ${k.tone ?? "text-slate-900"}`}>{k.text ?? <NumberTicker value={k.value ?? 0} />}</dd>
            {k.hint && <p className="text-[11px] text-slate-500">{k.hint}</p>}
          </div>
        ))}
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm" role="group" aria-label="Command centre views">
          {([["queue", "Live queue"], ["map", "Satellite map"], ["dispatch", "Dispatch log"], ["partners", "Partner performance"]] as [View, string][]).map(([v, label]) => (
            <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={`rounded-md px-3 py-1.5 ${view === v ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"}`}>
              {v === "map" && <MapIcon className="mr-1 inline h-3.5 w-3.5" />}{label}
            </button>
          ))}
        </div>
        {(view === "queue" || view === "map") && (
          <>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by urgency">
              {LEVELS.map((l) => {
                const n = openCases.filter((i) => i.triage.level === l).length;
                const on = levels.has(l);
                return (
                  <button key={l} aria-pressed={on} onClick={() => setLevels((s) => { const x = new Set(s); if (on) x.delete(l); else x.add(l); return x; })}
                    className={`tabular rounded-md border px-2 py-1 text-xs ${on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600"}`}>
                    {LEVEL_LABEL[l]} {n}
                  </button>
                );
              })}
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className="ml-auto rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm" aria-label="Status filter">
              <option value="open">Open cases</option><option value="closed">Closed</option><option value="all">All cases</option>
            </select>
          </>
        )}
      </div>

      <div className="mt-4">
        {!data ? (
          <div className="space-y-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-200/70" />)}</div>
        ) : view === "map" ? (
          <MapView incidents={visible} orgs={data.orgs} selected={selected?.id} onSelect={open} />
        ) : view === "dispatch" ? (
          <DispatchLog rows={rows} now={data.now} onOpen={open} />
        ) : view === "partners" ? (
          <PartnerPerformance orgs={data.orgs} incidents={data.incidents} rows={rows} />
        ) : (
          <div className="grid gap-4 lg:grid-cols-12">
            <section className="lg:col-span-5 xl:col-span-4" aria-label="Case queue">
              {visible.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-slate-500">No cases match these filters.</p>
              ) : (
                <motion.ol layout className="max-h-[calc(100vh-270px)] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                  <AnimatePresence initial={false}>
                    {visible.map((i, idx) => <QueueRow key={i.id} rank={idx + 1} inc={i} now={data.now} active={i.id === selected?.id} onClick={() => setSelectedId(i.id)} />)}
                  </AnimatePresence>
                </motion.ol>
              )}
            </section>
            <section className="lg:col-span-7 xl:col-span-5">
              {selected ? <Detail key={selected.id} inc={selected} data={data} reload={load} onSelect={setSelectedId} /> : <p className="text-slate-500">Select a case.</p>}
            </section>
            <aside className="grid content-start gap-4 lg:col-span-12 lg:grid-cols-2 xl:col-span-3 xl:grid-cols-1" aria-label="Copilot and activity">
              <CopilotPanel incidents={data.incidents} openCount={openCases.length} now={data.now} onOpen={open} reload={load} />
              <ActivityFeed incidents={data.incidents} now={data.now} onOpen={open} />
            </aside>
          </div>
        )}
      </div>

      <Command.Dialog open={palette} onOpenChange={setPalette} label="Search cases and commands"
        overlayClassName="fixed inset-0 z-[2000] bg-slate-900/40 backdrop-blur-sm"
        contentClassName="fixed left-1/2 top-[15vh] z-[2001] w-[min(640px,92vw)] -translate-x-1/2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4"><Search className="h-4 w-4 text-slate-400" />
          <Command.Input placeholder="Search by case code, place or words" className="h-12 flex-1 bg-transparent outline-none" />
        </div>
        <Command.List className="max-h-[50vh] overflow-y-auto p-2">
          <Command.Empty className="p-4 text-sm text-slate-500">No match.</Command.Empty>
          <Command.Group heading="Commands" className="text-xs text-slate-500 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1">
            {[
              { label: "Simulate a surge of 10 reports", icon: Zap, run: surge },
              { label: "Open the satellite map", icon: MapIcon, run: () => setView("map") },
              { label: "Open the dispatch log", icon: Send, run: () => setView("dispatch") },
              { label: "Simulate the partner accepting the selected case", icon: Check, run: acceptSelected },
              { label: "Shortcuts: J and K move, A accepts, ⌘K searches", icon: Keyboard, run: () => {} },
            ].map((c) => (
              <Command.Item key={c.label} onSelect={() => { setPalette(false); c.run(); }} className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-800 data-[selected=true]:bg-slate-100">
                <c.icon className="h-4 w-4" /> {c.label}
              </Command.Item>
            ))}
          </Command.Group>
          <Command.Group heading="Cases" className="mt-1 text-xs text-slate-500 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1">
            {data?.incidents.map((i) => (
              <Command.Item key={i.id} value={`${i.code} ${i.report.locationText} ${i.report.description}`} onSelect={() => { setPalette(false); open(i.id); }}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-800 data-[selected=true]:bg-slate-100">
                <LevelBadge level={i.triage.level} /> <b className="whitespace-nowrap">{i.code}</b> <span className="truncate text-slate-500">{i.report.locationText}: {i.report.description}</span>
              </Command.Item>
            ))}
          </Command.Group>
        </Command.List>
        <p className="flex items-center gap-1 border-t border-slate-200 px-4 py-2 text-[11px] text-slate-500"><CmdIcon className="h-3 w-3" />K opens search. Arrow keys move, Enter opens, Esc closes.</p>
      </Command.Dialog>
    </AppShell>
  );
}

function QueueRow({ rank, inc, now, active, onClick }: { rank: number; inc: IncidentView; now: number; active: boolean; onClick: () => void }) {
  const a = inc.analysis?.status === "done" ? inc.analysis : null;
  const overdue = inc.requests.some((r) => r.overdue);
  const fresh = now - Date.parse(inc.createdAt) < 30_000;
  const pending = inc.requests.find((r) => r.status === "sent");
  return (
    <motion.li id={`row-${inc.id}`} layout initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 32 }}>
      <button onClick={onClick} aria-current={active ? "true" : undefined}
        className={`flex w-full gap-3 px-3 py-3 text-left transition ${active ? "bg-slate-50 shadow-[inset_3px_0_0_#0f172a]" : fresh ? "bg-amber-50" : "hover:bg-slate-50"}`}>
        <span className="tabular w-5 pt-1 text-right text-xs text-slate-400">{rank}</span>
        {inc.report.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={inc.report.photo} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
        ) : (
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-slate-100 text-xl" aria-hidden>{a ? SPECIES_ICON[a.species] : "❔"}</span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <LevelBadge level={inc.triage.level} />
            <StatusBadge status={inc.status} />
            {fresh && <span className="rounded bg-amber-400 px-1.5 text-[10px] font-semibold text-amber-950">New</span>}
            {inc.linkedReports.length > 0 && <span className="rounded bg-slate-900 px-1.5 text-[10px] text-white">{inc.linkedReports.length + 1} reports</span>}
            {inc.duplicates.length > 0 && <span className="rounded bg-violet-100 px-1.5 text-[10px] text-violet-900">Possible duplicate</span>}
            {overdue && <span className="rounded bg-orange-100 px-1.5 text-[10px] font-medium text-orange-800">No reply</span>}
          </span>
          <span className="mt-1 block truncate text-sm font-medium text-slate-900">{inc.report.description || a?.summary || "Photo only"}</span>
          <span className="mt-0.5 flex gap-3 truncate text-xs text-slate-500">
            <span className="font-medium text-slate-700">{inc.code}</span>
            <span className="truncate">{inc.report.locationText || "GPS only"}</span>
            <span className="ml-auto shrink-0 tabular">{timeAgo(inc.createdAt, now)}</span>
          </span>
          {(inc.assignedOrg || pending) && <span className="mt-0.5 block truncate text-xs text-slate-500">{inc.assignedOrg ? `With ${inc.assignedOrg.name}` : `Waiting on ${pending!.orgName}`}</span>}
        </span>
      </button>
    </motion.li>
  );
}

const SENT_BY_STYLE: Record<string, string> = { "Auto-dispatch": "bg-teal-50 text-teal-800", Coordinator: "bg-slate-100 text-slate-700", Reporter: "bg-sky-50 text-sky-800" };

function ResponseCell({ r, waitedMs }: { r: IncidentView["requests"][number]; waitedMs: number }) {
  if (r.status === "accepted") return <span className="text-teal-700"><Check className="mr-1 inline h-3.5 w-3.5" />Accepted in {fmtDuration(waitedMs)}</span>;
  if (r.status === "declined") return <span className="text-slate-700"><X className="mr-1 inline h-3.5 w-3.5" />Declined after {fmtDuration(waitedMs)}</span>;
  return <span className={r.overdue ? "font-medium text-orange-700" : "text-sky-700"}>Waiting {fmtDuration(waitedMs)}{r.overdue ? ", overdue" : ""}</span>;
}

function DispatchLog({ rows, now, onOpen }: { rows: ReturnType<typeof dispatchRows>; now: number; onOpen: (id: string) => void }) {
  const [f, setF] = useState<"all" | "waiting" | "overdue" | "declined" | "accepted">("all");
  const shown = rows.filter(({ r }) => f === "all" || (f === "waiting" ? r.status === "sent" : f === "overdue" ? r.overdue : r.status === f));
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
        <p className="text-sm font-semibold">Every rescue request, newest first</p>
        <div className="ml-auto flex gap-1 text-xs" role="group" aria-label="Filter requests">
          {(["all", "waiting", "overdue", "declined", "accepted"] as const).map((x) => (
            <button key={x} aria-pressed={f === x} onClick={() => setF(x)} className={`rounded-md px-2 py-1 capitalize ${f === x ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>{x}</button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>{["Sent", "Case", "Partner", "Sent by", "Response", "Reason or note", "Case now"].map((h) => <th key={h} scope="col" className="px-4 py-2 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map(({ inc, r, waitedMs }) => (
              <tr key={inc.id + r.orgId + r.sentAt} className="hover:bg-slate-50">
                <td className="tabular whitespace-nowrap px-4 py-2.5 text-slate-600">{new Date(r.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}<span className="block text-[11px] text-slate-400">{timeAgo(r.sentAt, now)}</span></td>
                <td className="px-4 py-2.5"><button onClick={() => onOpen(inc.id)} className="flex items-center gap-2 whitespace-nowrap hover:underline" aria-label={`Open case ${inc.code}`}><b>{inc.code}</b><LevelBadge level={inc.triage.level} /></button></td>
                <td className="px-4 py-2.5"><Link href={`/partners/${r.orgId}`} className="hover:underline">{r.orgName}</Link></td>
                <td className="px-4 py-2.5"><span className={`rounded px-1.5 py-0.5 text-xs ${SENT_BY_STYLE[r.sentBy] ?? "bg-slate-100 text-slate-700"}`}>{r.sentBy}</span></td>
                <td className="whitespace-nowrap px-4 py-2.5"><ResponseCell r={r} waitedMs={waitedMs} /></td>
                <td className="px-4 py-2.5 text-slate-600">{r.declineReason ?? "–"}</td>
                <td className="px-4 py-2.5"><StatusBadge status={inc.status} /></td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No requests in this view.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PartnerPerformance({ orgs, incidents, rows }: { orgs: Org[]; incidents: IncidentView[]; rows: ReturnType<typeof dispatchRows> }) {
  const stats = orgs.map((o) => {
    const mine = rows.filter((x) => x.r.orgId === o.id);
    const answered = mine.filter((x) => x.r.status !== "sent");
    const accepted = mine.filter((x) => x.r.status === "accepted");
    const active = incidents.filter((i) => i.assignedOrgId === o.id && ["accepted", "en_route", "on_site", "in_treatment"].includes(i.status));
    return {
      o, received: mine.length, accepted: accepted.length, declined: mine.filter((x) => x.r.status === "declined").length,
      waiting: mine.filter((x) => x.r.status === "sent").length,
      rate: answered.length ? Math.round((accepted.length / answered.length) * 100) : undefined,
      median: median(accepted.map((x) => x.waitedMs)),
      active: active.length, treating: active.filter((i) => i.status === "in_treatment").length,
    };
  }).sort((a, b) => b.received - a.received);
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <p className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">How each partner is responding</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>{["Partner", "Requests", "Accepted", "Declined", "Waiting", "Acceptance", "Median response", "Active load", "In treatment", ""].map((h) => <th key={h} scope="col" className="px-4 py-2 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody className="tabular divide-y divide-slate-100">
            {stats.map((s) => (
              <tr key={s.o.id}>
                <td className="px-4 py-2.5"><p className="font-medium">{s.o.name}</p><p className="text-xs capitalize text-slate-500">{s.o.type}, {s.o.area}, {s.o.hours}</p></td>
                <td className="px-4 py-2.5">{s.received}</td>
                <td className="px-4 py-2.5 text-teal-700">{s.accepted}</td>
                <td className="px-4 py-2.5">{s.declined}</td>
                <td className={`px-4 py-2.5 ${s.waiting ? "font-medium text-orange-700" : ""}`}>{s.waiting}</td>
                <td className="px-4 py-2.5">{s.rate === undefined ? "–" : `${s.rate}%`}</td>
                <td className="px-4 py-2.5">{s.median === undefined ? "–" : fmtDuration(s.median)}</td>
                <td className="px-4 py-2.5">
                  <span className={s.active >= s.o.capacity ? "font-medium text-red-600" : ""}>{s.active} of {s.o.capacity}</span>
                  <span className="mt-1 block h-1 w-20 overflow-hidden rounded bg-slate-100"><span className="block h-full bg-slate-700" style={{ width: `${Math.min(100, (s.active / s.o.capacity) * 100)}%` }} /></span>
                </td>
                <td className="px-4 py-2.5 text-indigo-700">{s.treating}</td>
                <td className="whitespace-nowrap px-4 py-2.5 text-xs">
                  <Link href={`/partners/${s.o.id}`} className="text-slate-600 hover:underline">Profile</Link>
                  <Link href={`/portal/${s.o.id}`} className="ml-3 text-slate-600 hover:underline">Portal</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

type DetailTab = "overview" | "history" | "same" | "notes";

function Detail({ inc, data, reload, onSelect }: { inc: IncidentView; data: Data; reload: () => Promise<unknown>; onSelect: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<DetailTab>("overview");
  const [overrideLevel, setOverrideLevel] = useState<Level>(inc.triage.level);
  const [overrideReason, setOverrideReason] = useState("");
  const [closeReason, setCloseReason] = useState("");
  const [note, setNote] = useState("");

  const act = async (id: string, body: object, done?: string) => {
    setBusy(true);
    try {
      await postAction(id, body);
      await reload();
      if (done) toast.success(done);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const r = inc.report;
  const isOpen = OPEN.includes(inc.status);
  const pending = inc.requests.find((q) => q.status === "sent");
  const top = inc.recommendations.find((rec) => !inc.requests.some((q) => q.orgId === rec.org.id));
  const sameCount = inc.duplicates.length + inc.linkedReports.length + (inc.duplicateOfCode ? 1 : 0);
  const tabs: [DetailTab, string, number?][] = [["overview", "Overview"], ["history", "Case history", inc.events.length], ["same", "Same animal?", sameCount], ["notes", "Notes and closing"]];
  const lc = inc.locationCheck;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      {/* Header + the next sensible coordinator action */}
      <div className="border-b border-slate-100 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">{inc.code}</h2>
          <LevelBadge level={inc.triage.level} big />
          <StatusBadge status={inc.status} />
          {inc.isDemo && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">Demo data</span>}
          <span className="tabular ml-auto text-xs text-slate-500">Reported {timeAgo(inc.createdAt, data.now)}</span>
        </div>
        <p className="mt-1 text-sm text-slate-600">{STATUS_TEXT[inc.status].long}{inc.assignedOrg && <> Handled by <Link className="font-medium text-slate-900 hover:underline" href={`/partners/${inc.assignedOrg.id}`}>{inc.assignedOrg.name}</Link>.</>}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {pending ? (
            <>
              <span className="text-xs text-slate-500">Waiting on {pending.orgName} for {fmtDuration(data.now - Date.parse(pending.sentAt))}.</span>
              {top && <button className={`${btn.primary} !py-1.5 text-sm`} disabled={busy} onClick={() => act(inc.id, { type: "send_request", orgId: top.org.id, actor: COORDINATOR }, `Also sent to ${top.org.name}`)}><Send className="h-4 w-4" /> Also send to {top.org.name}</button>}
              <button className={btn.secondary} disabled={busy} onClick={() => act(inc.id, { type: "respond_request", orgId: pending.orgId, accept: true }, `${pending.orgName} accepted (simulated)`)}>Simulate accept</button>
            </>
          ) : isOpen && !inc.assignedOrgId && top ? (
            <button className={`${btn.primary} !py-1.5 text-sm`} disabled={busy} onClick={() => act(inc.id, { type: "send_request", orgId: top.org.id, actor: COORDINATOR }, `Request sent to ${top.org.name}`)}><Send className="h-4 w-4" /> Send to best match, {top.org.name}</button>
          ) : inc.assignedOrgId ? (
            <Link href={`/portal/${inc.assignedOrgId}`} className={btn.secondary}><ExternalLink className="h-4 w-4" /> Open in {inc.assignedOrg?.name}&apos;s portal</Link>
          ) : null}
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-100 px-3 pt-2" role="group" aria-label="Case sections">
        {tabs.map(([id, label, count]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)} className={`relative px-3 pb-2 pt-1 text-sm ${tab === id ? "font-semibold text-slate-900" : "text-slate-500"}`}>
            {label}{count ? <span className="tabular ml-1 rounded bg-slate-100 px-1 text-[10px]">{count}</span> : null}
            {tab === id && <motion.span layoutId="case-tab" className="absolute inset-x-2 -bottom-px h-0.5 bg-slate-900" />}
          </button>
        ))}
      </div>

      <div className="p-4">
        {tab === "overview" && (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                {r.photo && <PhotoEvidence photo={r.photo} analysis={inc.analysis} className="mb-3 aspect-[4/3] w-full" />}
                <p className="text-xs text-slate-500">Reporter&apos;s words, unedited</p>
                <div className="mt-1"><OriginalAndTranslation text={r.description} analysis={inc.analysis} /></div>
                <div className="mt-2"><FindingList analysis={inc.analysis} /></div>
                {inc.eta && <p className="tabular mt-2 text-sm font-medium text-sky-800">{inc.eta.arrived ? "Team on site" : `ETA about ${inc.eta.minutes} min`}, {inc.eta.distanceKm.toFixed(1)} km by road <span className="font-normal text-slate-500">(estimate)</span></p>}
                <dl className="mt-3 grid grid-cols-[6.5rem_1fr] gap-y-1 text-sm">
                  <dt className="text-slate-500">Address</dt><dd>{r.locationText || "–"}</dd>
                  <dt className="text-slate-500">PIN code</dt><dd>{r.pincode ?? "–"}</dd>
                  <dt className="text-slate-500">Location</dt>
                  <dd>{lc ? <span className={lc.status === "match" ? "text-teal-700" : lc.status === "near" ? "text-amber-700" : lc.status === "mismatch" ? "text-red-700" : "text-slate-600"}>{lc.detail}</span> : "Not checked"}
                    {r.lat !== undefined && <a className="ml-1 text-slate-500 underline" href={`https://maps.google.com/?q=${r.lat},${r.lng}`} target="_blank" rel="noreferrer">Maps</a>}</dd>
                  <dt className="text-slate-500">Reporter</dt><dd>{r.reporterName || r.reporterPhone ? `${r.reporterName ?? ""} ${r.reporterPhone ?? ""}` : "Contact not shared"}</dd>
                  <dt className="text-slate-500">Can stay</dt><dd>{inc.canStay ?? "Not answered"}</dd>
                </dl>
              </div>
              <div>
                <p className="text-sm font-semibold">Why this priority</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{inc.triage.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
                <p className="tabular mt-2 text-xs text-slate-500">Score {inc.triage.score}: level, plus waiting time{inc.linkedReports.length > 0 && ", plus linked reports"}.{inc.triage.overridden && ` Rules alone said ${LEVEL_LABEL[inc.triage.aiLevel]}.`}</p>
                <form className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3" onSubmit={async (e) => { e.preventDefault(); if (await act(inc.id, { type: "override_priority", actor: COORDINATOR, level: overrideLevel, reason: overrideReason }, "Priority changed")) setOverrideReason(""); }}>
                  <select value={overrideLevel} onChange={(e) => setOverrideLevel(e.target.value as Level)} className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm" aria-label="New priority">
                    {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
                  </select>
                  <input value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} placeholder="Reason (required)" aria-label="Reason for changing priority" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
                  <button className={btn.secondary} disabled={busy || overrideReason.trim().length < 3}>Change priority</button>
                </form>
              </div>
            </div>
            <AiCard analysis={inc.analysis}>
              <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
                {QUESTIONS.map((q) => {
                  const s = inc.signals[q.key];
                  return (
                    <li key={q.key} className="flex flex-wrap items-center gap-1.5">
                      <span className={s.value === "yes" ? "font-semibold text-red-600" : s.value === "no" ? "text-slate-500" : "text-slate-400"}>{s.value === "yes" ? "Yes" : s.value === "no" ? "No" : "Unknown"}: {q.label}</span>
                      {s.source && <SourceTag source={s.source} />}
                    </li>
                  );
                })}
              </ul>
              {inc.analysis?.status === "failed" && <button className={`${btn.secondary} mt-3`} disabled={busy} onClick={() => act(inc.id, { type: "retry_analysis" }, "Analysis re-run")}>Retry AI analysis</button>}
            </AiCard>
            <ResponderBrief analysis={inc.analysis} />
          </div>
        )}

        {tab === "history" && <CaseHistory inc={inc} now={data.now} busy={busy} act={act} />}

        {tab === "same" && (
          <div className="space-y-2">
            {sameCount === 0 && <p className="text-sm text-slate-500">No nearby reports of a similar animal.</p>}
            {inc.duplicateOfCode && (
              <p className="text-sm">Linked as another report of <button className="font-semibold underline" onClick={() => onSelect(inc.duplicateOf!)}>{inc.duplicateOfCode}</button>.{" "}
                <button className={btn.secondary} disabled={busy} onClick={() => act(inc.id, { type: "unlink_duplicate", actor: COORDINATOR }, "Unlinked")}>Unlink</button></p>
            )}
            {inc.linkedReports.map((l) => (
              <p key={l.id} className="rounded-lg bg-slate-50 p-2 text-sm"><b>{l.code}</b>, {timeAgo(l.createdAt, data.now)}: {l.description}{" "}
                <button className="text-xs underline" disabled={busy} onClick={() => act(l.id, { type: "unlink_duplicate", actor: COORDINATOR }, "Unlinked")}>Unlink</button></p>
            ))}
            {inc.duplicates.map((d) => {
              const other = data.incidents.find((i) => i.id === d.id);
              const [child, parent] = other && Date.parse(other.createdAt) > Date.parse(inc.createdAt) ? [d.id, inc.id] : [inc.id, d.id];
              return (
                <div key={d.id} className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm">
                  <p>Possible duplicate: <button className="font-semibold underline" onClick={() => onSelect(d.id)}>{d.code}</button>. {other?.report.description}</p>
                  <ul className="mt-1 flex flex-wrap gap-1.5">{d.reasons.map((x) => <li key={x} className="rounded bg-white px-1.5 text-xs text-violet-900">{x}</li>)}</ul>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button className={btn.secondary} disabled={busy} onClick={() => act(child, { type: "link_duplicate", actor: COORDINATOR, canonicalId: parent }, "Reports linked as the same animal")}>Yes, same animal: link the reports</button>
                    <AiPhotoCompare a={inc.id} b={d.id} />
                  </div>
                </div>
              );
            })}
            <p className="text-[11px] text-slate-500">Suggested from distance, time and species. Nothing is linked unless a person confirms, and it can be undone.</p>
          </div>
        )}

        {tab === "notes" && (
          <div className="grid gap-4 md:grid-cols-2">
            <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await act(inc.id, { type: "note", actor: COORDINATOR, text: note }, "Note added")) setNote(""); }}>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note, e.g. called the reporter" aria-label="Note" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
              <button className={btn.secondary} disabled={busy || !note.trim()}>Add note</button>
            </form>
            {isOpen && (
              <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await act(inc.id, { type: "close", actor: COORDINATOR, reason: closeReason }, "Case closed")) setCloseReason(""); }}>
                <input value={closeReason} onChange={(e) => setCloseReason(e.target.value)} placeholder="Reason, e.g. false report" aria-label="Reason for closing" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
                <button className={btn.danger} disabled={busy || closeReason.trim().length < 3}>Close case</button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Everything the coordinator needs to know about one case: who was asked, when, how they answered, and what happened after. */
function CaseHistory({ inc, now, busy, act }: { inc: IncidentView; now: number; busy: boolean; act: (id: string, body: object, done?: string) => Promise<boolean> }) {
  const fieldTypes = new Set(["accepted", "en_route", "on_site", "in_treatment", "resolved", "cannot_locate", "closed"]);
  const field = inc.events.filter((e) => fieldTypes.has(e.type));
  const firstResponse = inc.requests.find((r) => r.status === "accepted");
  return (
    <div className="space-y-5">
      <dl className="tabular grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-slate-500">Reported</dt><dd>{new Date(inc.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</dd></div>
        <div><dt className="text-xs text-slate-500">Partners asked</dt><dd>{inc.requests.length}</dd></div>
        <div><dt className="text-xs text-slate-500">Report to confirmation</dt><dd>{firstResponse?.respondedAt ? fmtDuration(Date.parse(firstResponse.respondedAt) - Date.parse(inc.createdAt)) : "Not yet"}</dd></div>
        <div><dt className="text-xs text-slate-500">Open for</dt><dd>{fmtDuration(now - Date.parse(inc.createdAt))}</dd></div>
      </dl>

      <section>
        <h3 className="text-sm font-semibold">Dispatch attempts</h3>
        {inc.requests.length === 0 ? <p className="mt-1 text-sm text-slate-500">No partner has been asked yet.</p> : (
          <ol className="mt-2 space-y-2">
            {inc.requests.map((q, i) => {
              const waited = (q.respondedAt ? Date.parse(q.respondedAt) : now) - Date.parse(q.sentAt);
              return (
                <li key={q.orgId + q.sentAt} className={`rounded-lg border p-3 text-sm ${q.overdue ? "border-orange-300 bg-orange-50" : "border-slate-200"}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="tabular text-xs text-slate-400">#{i + 1}</span>
                    <Link href={`/partners/${q.orgId}`} className="font-medium hover:underline">{q.orgName}</Link>
                    <span className={`rounded px-1.5 py-0.5 text-[11px] ${SENT_BY_STYLE[q.sentBy] ?? "bg-slate-100"}`}>{q.sentBy}</span>
                    <span className="tabular ml-auto text-xs text-slate-500">Sent {new Date(q.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                  <p className="mt-1"><ResponseCell r={q} waitedMs={waited} />{q.respondedAt && <span className="tabular text-xs text-slate-500"> at {new Date(q.respondedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>}</p>
                  {q.declineReason && <p className="mt-0.5 text-slate-600">Reason given: {q.declineReason}</p>}
                </li>
              );
            })}
          </ol>
        )}
        {OPEN.includes(inc.status) && !inc.assignedOrgId && inc.recommendations.length > 0 && (
          <div className="mt-3">
            <p className="text-xs text-slate-500">Recommended next (not contacted unless sent):</p>
            <ul className="mt-1 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {inc.recommendations.map((rec) => {
                const asked = inc.requests.some((q) => q.orgId === rec.org.id);
                return (
                  <li key={rec.org.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                    <span className="font-medium">{rec.org.name}</span>
                    <span className="text-xs text-slate-500">{rec.reasons.join(", ")}</span>
                    {!asked && <button className={`${btn.secondary} ml-auto !py-1`} disabled={busy} onClick={() => act(inc.id, { type: "send_request", orgId: rec.org.id, actor: COORDINATOR }, `Request sent to ${rec.org.name}`)} aria-label={`Send request to ${rec.org.name}`}><Send className="h-3.5 w-3.5" /> Send</button>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      <section>
        <h3 className="text-sm font-semibold">Field updates</h3>
        {field.length === 0 ? <p className="mt-1 text-sm text-slate-500">No updates from a partner yet.</p> : (
          <ol className="mt-2 space-y-1 text-sm">
            {field.map((e, i) => (
              <li key={i} className="flex gap-3"><span className="tabular w-14 shrink-0 text-xs text-slate-500">{new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span><span><b>{e.actor}</b>: {e.note ?? STATUS_TEXT[e.type as keyof typeof STATUS_TEXT]?.short ?? e.type}</span></li>
            ))}
          </ol>
        )}
      </section>

      {inc.treatment && inc.treatment.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold">Treatment at {inc.assignedOrg?.name}</h3>
          <div className="mt-2"><TreatmentTrack updates={inc.treatment} now={now} /></div>
          <p className="mt-2 text-xs text-slate-500">Latest: {TREATMENT_LABEL[inc.treatment.at(-1)!.stage]}{inc.treatment.at(-1)!.note ? `, ${inc.treatment.at(-1)!.note}` : ""}</p>
        </section>
      )}

      <section>
        <h3 className="text-sm font-semibold">Full audit trail</h3>
        <div className="mt-2"><Timeline events={inc.events} now={now} /></div>
      </section>
    </div>
  );
}

export default function Dashboard() {
  return <RequireRole roles={["admin"]} as="user"><DashboardInner /></RequireRole>;
}

/** Asks the AI whether two reports' photos show the same individual animal. Advisory only. */
function AiPhotoCompare({ a, b }: { a: string; b: string }) {
  const [state, setState] = useState<{ busy?: boolean; verdict?: string; confidence?: number; reasons?: string[]; error?: string }>({});
  if (state.verdict) {
    const tone = state.verdict === "same" ? "bg-emerald-100 text-emerald-900" : state.verdict === "different" ? "bg-slate-200 text-slate-800" : "bg-amber-100 text-amber-900";
    return (
      <div className={`w-full rounded-lg px-3 py-2 text-xs ${tone}`}>
        <p className="font-semibold">AI photo check: {state.verdict === "same" ? "looks like the same animal" : state.verdict === "different" ? "looks like a different animal" : "can't tell from the photos"}{state.confidence ? ` (${Math.round(state.confidence * 100)}%)` : ""}</p>
        <ul className="mt-0.5 list-disc pl-4">{state.reasons?.map((r) => <li key={r}>{r}</li>)}</ul>
      </div>
    );
  }
  return (
    <button className={btn.secondary} disabled={state.busy} onClick={async () => {
      setState({ busy: true });
      const r = await fetch("/api/ai/compare", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ a, b }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(d.error ?? "Comparison failed"); setState({}); return; }
      setState(d);
    }}>{state.busy ? "Comparing photos…" : "✨ Compare photos with AI"}</button>
  );
}
