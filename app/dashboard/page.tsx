"use client";
import { Command } from "cmdk";
import { Bell, BellOff, Check, Command as CmdIcon, Keyboard, Map as MapIcon, Moon, RotateCcw, Search, Send, Sun, X, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { LEVELS, type Level, type Org, type Status } from "@/lib/schemas";
import { LEVEL_LABEL, QUESTIONS } from "@/lib/triage";
import type { IncidentView } from "@/lib/view";
import { NEXT } from "@/lib/workflow";
import { AiCard, Brand, btn, Card, LevelBadge, LiveDot, NumberTicker, postAction, SourceTag, SPECIES_ICON, STATUS_TEXT, StatusBadge, timeAgo, Timeline, usePoll } from "../ui";

const MapView = dynamic(() => import("./MapView"), { ssr: false, loading: () => <div className="grid h-[600px] place-items-center rounded-2xl bg-stone-100 text-stone-500 dark:bg-white/5">Loading 3D map…</div> });

type Data = { incidents: IncidentView[]; orgs: Org[]; now: number };
const OPEN: Status[] = ["new", "request_sent", "accepted", "en_route", "on_site"];
const SURGE_SIZE = 10;

// Dashboard theme lives in localStorage; read through an external store so server and client agree.
const THEME_EVENT = "pawsaathi-theme";
const subscribeTheme = (cb: () => void) => { window.addEventListener(THEME_EVENT, cb); return () => window.removeEventListener(THEME_EVENT, cb); };
const setTheme = (dark: boolean) => { localStorage.setItem("dash-theme", dark ? "dark" : "light"); window.dispatchEvent(new Event(THEME_EVENT)); };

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

export default function Dashboard() {
  const { data, error: loadError, reload: load } = usePoll<Data>("/api/incidents", 6_000);
  const dark = useSyncExternalStore(subscribeTheme, () => localStorage.getItem("dash-theme") === "dark", () => false);
  const [viewAs, setViewAs] = useState(""); // "" = coordinator view across all orgs
  const [mineOnly, setMineOnly] = useState(true);
  const [selectedId, setSelectedId] = useState<string>();
  const [tab, setTab] = useState<"queue" | "map">("queue");
  const [levels, setLevels] = useState<Set<Level>>(new Set());
  const [statusFilter, setStatusFilter] = useState<"open" | "closed" | "all">("open");
  const [surging, setSurging] = useState(0);
  const [sound, setSound] = useState(false);
  const [palette, setPalette] = useState(false);

  const org = data?.orgs.find((o) => o.id === viewAs);
  const actor = org?.name ?? "Coordinator";

  const visible = useMemo(() => {
    if (!data) return [];
    return data.incidents
      .filter((i) => !i.duplicateOf)
      .filter((i) => (statusFilter === "all" ? true : statusFilter === "open" ? OPEN.includes(i.status) : !OPEN.includes(i.status)))
      .filter((i) => !levels.size || levels.has(i.triage.level))
      .filter((i) => !org || !mineOnly || i.assignedOrgId === org.id || i.requests.some((r) => r.orgId === org.id && r.status !== "declined"));
  }, [data, statusFilter, levels, org, mineOnly]);

  const selected = data?.incidents.find((i) => i.id === selectedId) ?? visible[0];
  const openCases = data?.incidents.filter((i) => !i.duplicateOf && OPEN.includes(i.status)) ?? [];
  const waiting = openCases.flatMap((i) => i.requests.filter((r) => r.status === "sent"));

  // Announce new critical cases (toast + optional beep). Runs on data refresh; first load is silent.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!data) return;
    const ids = new Set(data.incidents.map((i) => i.id));
    if (seen.current) {
      for (const i of data.incidents) {
        if (seen.current.has(i.id) || i.triage.level !== "critical") continue;
        toast.error(`New critical case ${i.code}`, { description: i.report.description.slice(0, 90), action: { label: "Open", onClick: () => setSelectedId(i.id) } });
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

  const acceptSelected = useCallback(async () => {
    const req = selected?.requests.find((r) => r.status === "sent" && (!viewAs || r.orgId === viewAs));
    if (!selected || !req) return toast("Nothing to accept on this case");
    try {
      await postAction(selected.id, { type: "respond_request", orgId: req.orgId, accept: true });
      await load();
      toast.success(`${req.orgName} accepted ${selected.code}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not accept");
    }
  }, [selected, viewAs, load]);

  // Keyboard: J/K move through the queue, A accepts, ⌘K or / opens the command palette.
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

  // keep the selected row in view when moving with the keyboard
  useEffect(() => {
    if (selected) document.getElementById(`row-${selected.id}`)?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  return (
    <div className={`flex flex-1 flex-col ${dark ? "dash-dark bg-[#061113] text-stone-100" : ""}`}>
      <header className="sticky top-0 z-[1000] border-b border-stone-200 bg-white/90 backdrop-blur dark:border-white/10 dark:bg-[#061113]/90">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-3 px-4 py-3">
          <Link href="/"><Brand dark={dark} /></Link>
          <span className="text-stone-400">/</span>
          <h1 className="text-base font-semibold">Rescue command centre</h1>
          {openCases.some((i) => i.triage.level === "critical") && <span className="hidden items-center gap-1.5 text-xs text-red-600 sm:inline-flex dark:text-red-400"><LiveDot /> live</span>}
          <div className="ml-auto flex flex-wrap items-center gap-2 text-sm">
            <button className={btn.secondary} onClick={() => setPalette(true)} title="Search and commands (⌘K)"><Search className="h-4 w-4" /><span className="hidden lg:inline">Search</span><kbd className="hidden rounded border border-stone-300 px-1 text-[10px] lg:inline dark:border-white/20">⌘K</kbd></button>
            <label className="flex items-center gap-1.5">
              <span className="text-stone-500">Viewing as</span>
              <select value={viewAs} onChange={(e) => { setViewAs(e.target.value); setSelectedId(undefined); }} className="max-w-52 rounded-lg border border-stone-300 bg-white px-2 py-1.5 dark:border-white/15 dark:bg-[#0c1a1d]">
                <option value="">Coordinator (all orgs)</option>
                {data?.orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
            {org && <label className="flex items-center gap-1"><input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} /> Only ours</label>}
            <button className={`${btn.secondary} border-amber-400 text-amber-800 dark:border-amber-500/50 dark:text-amber-300`} onClick={surge} disabled={!!surging} title="Stage 10 reports arriving over ~20 seconds">
              <Zap className="h-4 w-4" /> {surging ? `Incoming ${surging}/${SURGE_SIZE}…` : "Simulate surge"}
            </button>
            <button className={btn.secondary} onClick={() => setSound((s) => !s)} aria-pressed={sound} title="Beep on new critical cases">{sound ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}</button>
            <button className={btn.secondary} onClick={() => setTheme(!dark)} title="Light / dark command centre">{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</button>
            <button className={btn.secondary} onClick={reset} title="Reset demo data"><RotateCcw className="h-4 w-4" /></button>
          </div>
        </div>
        <p className="bg-amber-50 py-1 text-center text-[11px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">Simulated organisations and responses (demo login). AI assessments are suggestions, not diagnoses. Keys: J/K move · A accept · ⌘K search</p>
      </header>

      {loadError && <p role="alert" className="bg-red-50 p-2 text-center text-sm text-red-800">{loadError}</p>}

      <main className="mx-auto grid w-full max-w-[1400px] flex-1 gap-4 p-4 lg:grid-cols-12">
        <section className="space-y-3 lg:col-span-5">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {LEVELS.map((l) => {
              const n = openCases.filter((i) => i.triage.level === l).length;
              const on = levels.has(l);
              return (
                <button key={l} aria-pressed={on} aria-label={`${LEVEL_LABEL[l]}: ${n} open. Filter`} onClick={() => setLevels((s) => { const x = new Set(s); if (on) x.delete(l); else x.add(l); return x; })}
                  className={`rounded-xl border p-2 text-left transition hover:-translate-y-0.5 ${on ? "border-stone-900 bg-white ring-2 ring-stone-900 dark:border-white dark:bg-white/10 dark:ring-white" : "border-stone-200 bg-white dark:border-white/10 dark:bg-white/5"}`}>
                  <p className="font-display text-2xl font-bold"><NumberTicker value={n} /></p>
                  <p className="flex items-center gap-1 text-[11px] text-stone-600 dark:text-stone-400"><span className={`h-1.5 w-1.5 rounded-full`} style={{ background: { critical: "#dc2626", high: "#f97316", needs_info: "#7c3aed", medium: "#f59e0b", low: "#10b981" }[l] }} />{LEVEL_LABEL[l]}</p>
                </button>
              );
            })}
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-2 dark:border-sky-500/30 dark:bg-sky-500/10">
              <p className="font-display text-2xl font-bold"><NumberTicker value={waiting.length} /></p>
              <p className="text-[11px] text-sky-900 dark:text-sky-200">Awaiting reply{waiting.some((r) => r.overdue) && <b className="text-orange-700 dark:text-orange-300"> · {waiting.filter((r) => r.overdue).length} overdue</b>}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-xl border border-stone-300 bg-white p-0.5 text-sm dark:border-white/15 dark:bg-white/5">
              {(["queue", "map"] as const).map((t) => (
                <button key={t} onClick={() => setTab(t)} className={`flex items-center gap-1 rounded-lg px-3 py-1.5 capitalize ${tab === t ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : ""}`}>
                  {t === "map" && <MapIcon className="h-3.5 w-3.5" />}{t === "map" ? "3D map" : t}
                </button>
              ))}
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm dark:border-white/15 dark:bg-[#0c1a1d]" aria-label="Status filter">
              <option value="open">Open cases</option><option value="closed">Closed</option><option value="all">All</option>
            </select>
            <span className="ml-auto text-xs text-stone-500">{visible.length} shown · by priority</span>
          </div>

          {!data ? <div className="space-y-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-stone-200/70 dark:bg-white/5" />)}</div> : tab === "map" ? (
            <MapView incidents={visible} orgs={data.orgs} selected={selected?.id} onSelect={setSelectedId} dark={dark} />
          ) : visible.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-stone-300 p-6 text-center text-stone-500">No cases match these filters.</p>
          ) : (
            <motion.ol layout className="max-h-[calc(100vh-260px)] space-y-2 overflow-y-auto pr-1">
              <AnimatePresence initial={false}>
                {visible.map((i, idx) => <QueueRow key={i.id} rank={idx + 1} inc={i} now={data.now} active={i.id === selected?.id} onClick={() => setSelectedId(i.id)} />)}
              </AnimatePresence>
            </motion.ol>
          )}
        </section>

        <section className="lg:col-span-7">
          {selected && data ? <Detail key={selected.id} inc={selected} data={data} viewAs={viewAs} actor={actor} reload={load} onSelect={setSelectedId} /> : <p className="text-stone-500">Select a case.</p>}
        </section>
      </main>

      <Command.Dialog open={palette} onOpenChange={setPalette} label="Search cases and commands"
        overlayClassName="fixed inset-0 z-[2000] bg-black/40 backdrop-blur-sm"
        contentClassName={`fixed left-1/2 top-[15vh] z-[2001] w-[min(640px,92vw)] -translate-x-1/2 overflow-hidden rounded-2xl border shadow-2xl ${dark ? "border-white/10 bg-[#0c1a1d] text-stone-100" : "border-stone-200 bg-white"}`}>
        <div className={`flex items-center gap-2 border-b px-4 ${dark ? "border-white/10" : "border-stone-200"}`}><Search className="h-4 w-4 text-stone-400" />
          <Command.Input placeholder="Search by case code, place or words…" className="h-12 flex-1 bg-transparent outline-none" />
        </div>
        <Command.List className="max-h-[50vh] overflow-y-auto p-2">
          <Command.Empty className="p-4 text-sm text-stone-500">No match.</Command.Empty>
          <Command.Group heading="Commands" className="text-xs text-stone-500 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1">
            {[
              { label: "Simulate surge of 10 reports", icon: Zap, run: surge },
              { label: dark ? "Switch to light theme" : "Switch to dark command centre", icon: dark ? Sun : Moon, run: () => setTheme(!dark) },
              { label: "Show 3D map", icon: MapIcon, run: () => setTab("map") },
              { label: "Accept the selected case", icon: Check, run: acceptSelected },
              { label: "Keyboard shortcuts: J/K move, A accept, ⌘K search", icon: Keyboard, run: () => {} },
            ].map((c) => (
              <Command.Item key={c.label} onSelect={() => { setPalette(false); c.run(); }} className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm ${dark ? "text-stone-100 data-[selected=true]:bg-white/10" : "text-stone-800 data-[selected=true]:bg-teal-50"}`}>
                <c.icon className="h-4 w-4" /> {c.label}
              </Command.Item>
            ))}
          </Command.Group>
          <Command.Group heading="Cases" className="mt-1 text-xs text-stone-500 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1">
            {data?.incidents.map((i) => (
              <Command.Item key={i.id} value={`${i.code} ${i.report.locationText} ${i.report.description}`} onSelect={() => { setPalette(false); setTab("queue"); setStatusFilter("all"); setSelectedId(i.id); }}
                className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm ${dark ? "text-stone-100 data-[selected=true]:bg-white/10" : "text-stone-800 data-[selected=true]:bg-teal-50"}`}>
                <LevelBadge level={i.triage.level} /> <b className="whitespace-nowrap">{i.code}</b> <span className="truncate text-stone-500">{i.report.locationText} · {i.report.description}</span>
              </Command.Item>
            ))}
          </Command.Group>
        </Command.List>
        <p className={`flex items-center gap-1 border-t px-4 py-2 text-[11px] text-stone-500 ${dark ? "border-white/10" : "border-stone-200"}`}><CmdIcon className="h-3 w-3" />K to open · ↑↓ to move · Enter to choose · Esc to close</p>
      </Command.Dialog>
    </div>
  );
}

function QueueRow({ rank, inc, now, active, onClick }: { rank: number; inc: IncidentView; now: number; active: boolean; onClick: () => void }) {
  const a = inc.analysis?.status === "done" ? inc.analysis : null;
  const overdue = inc.requests.some((r) => r.overdue);
  const fresh = now - Date.parse(inc.createdAt) < 30_000; // just arrived: glow briefly
  return (
    <motion.li id={`row-${inc.id}`} layout initial={{ opacity: 0, x: -20, scale: 0.97 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ type: "spring", stiffness: 380, damping: 32 }}>
      <button onClick={onClick} className={`flex w-full gap-3 rounded-2xl border bg-white p-3 text-left transition hover:border-stone-400 dark:bg-white/5 dark:hover:border-white/30 ${active ? "border-stone-900 ring-1 ring-stone-900 dark:border-teal-400 dark:ring-teal-400" : fresh ? "border-amber-400 shadow-[0_0_0_3px_rgba(251,191,36,0.35)]" : "border-stone-200 dark:border-white/10"}`}>
        <span className="w-5 pt-0.5 text-right text-xs font-semibold text-stone-400">{rank}</span>
        {inc.report.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={inc.report.photo} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
        ) : (
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-stone-100 text-2xl dark:bg-white/10" aria-hidden>{a ? SPECIES_ICON[a.species] : "❔"}</span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <LevelBadge level={inc.triage.level} />
            <StatusBadge status={inc.status} />
            {fresh && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-semibold text-amber-950">NEW</span>}
            {inc.linkedReports.length > 0 && <span className="rounded-full bg-stone-900 px-2 py-0.5 text-[11px] text-white dark:bg-white dark:text-stone-900">{inc.linkedReports.length + 1} reports</span>}
            {inc.duplicates.length > 0 && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] text-violet-900">possible duplicate</span>}
            {overdue && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-medium text-orange-800">no reply</span>}
            {inc.triage.overridden && <span className="text-[11px] text-stone-500">✎ set by a person</span>}
          </span>
          <span className="mt-1 block truncate text-sm font-medium">{inc.report.description || a?.summary || "Photo only"}</span>
          <span className="block truncate text-xs text-stone-500">{inc.code} · {inc.report.locationText || "GPS only"} · {timeAgo(inc.createdAt, now)}</span>
        </span>
      </button>
    </motion.li>
  );
}

type DetailTab = "overview" | "requests" | "same" | "history";

function Detail({ inc, data, viewAs, actor, reload, onSelect }: { inc: IncidentView; data: Data; viewAs: string; actor: string; reload: () => Promise<unknown>; onSelect: (id: string) => void }) {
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
  const open = OPEN.includes(inc.status);
  const canUpdate = !!inc.assignedOrgId && (!viewAs || viewAs === inc.assignedOrgId);
  const nextStatuses = (NEXT[inc.status] ?? []) as ("en_route" | "on_site" | "resolved" | "cannot_locate")[];
  const pendingForMe = inc.requests.find((q) => q.status === "sent" && (!viewAs || q.orgId === viewAs));
  const top = inc.recommendations.find((rec) => !inc.requests.some((q) => q.orgId === rec.org.id && q.status !== "declined"));
  const sameCount = inc.duplicates.length + inc.linkedReports.length + (inc.duplicateOfCode ? 1 : 0);
  const tabs: [DetailTab, string, number?][] = [["overview", "Overview"], ["requests", "Rescue", inc.requests.length], ["same", "Same animal?", sameCount], ["history", "History", inc.events.length]];

  return (
    <div className="space-y-4">
      {/* Sticky action bar: the next sensible action is always one click away. */}
      <div className="sticky top-[78px] z-20 rounded-2xl border border-stone-200 bg-white/95 p-3 shadow-sm backdrop-blur dark:border-white/10 dark:bg-[#0c1a1d]/95">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-xl font-bold">{inc.code}</h2>
          <LevelBadge level={inc.triage.level} big />
          <StatusBadge status={inc.status} />
          {inc.isDemo && <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500 dark:bg-white/10">DEMO DATA</span>}
          <span className="ml-auto text-xs text-stone-500">Reported {timeAgo(inc.createdAt, data.now)}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {pendingForMe ? (
            <>
              <span className="text-xs text-stone-500">{viewAs ? "Request to you:" : `Simulate reply from ${pendingForMe.orgName}:`}</span>
              <button className={`${btn.primary} !py-1.5 text-sm`} disabled={busy} onClick={() => act(inc.id, { type: "respond_request", orgId: pendingForMe.orgId, accept: true }, `${pendingForMe.orgName} accepted ${inc.code}`)}><Check className="h-4 w-4" /> Accept case <kbd className="rounded bg-white/20 px-1 text-[10px]">A</kbd></button>
              <button className={btn.secondary} disabled={busy} onClick={() => act(inc.id, { type: "respond_request", orgId: pendingForMe.orgId, accept: false })}><X className="h-4 w-4" /> Can&apos;t take it</button>
            </>
          ) : canUpdate && nextStatuses.length > 0 ? (
            <>
              <span className="text-xs text-stone-500">Update as {inc.assignedOrg?.name}:</span>
              {nextStatuses.map((s, n) => (
                <button key={s} className={s === "cannot_locate" ? btn.danger : n === 0 ? `${btn.primary} !py-1.5 text-sm` : btn.secondary} disabled={busy} onClick={() => act(inc.id, { type: "set_status", orgId: inc.assignedOrgId, status: s }, STATUS_TEXT[s].long)}>→ {STATUS_TEXT[s].short}</button>
              ))}
            </>
          ) : open && !inc.assignedOrgId && top ? (
            <button className={`${btn.primary} !py-1.5 text-sm`} disabled={busy} onClick={() => act(inc.id, { type: "send_request", orgId: top.org.id, actor }, `Request sent to ${top.org.name}`)}><Send className="h-4 w-4" /> Send to best match: {top.org.name}</button>
          ) : (
            <span className="text-xs text-stone-500">{STATUS_TEXT[inc.status].long}{inc.assignedOrg && ` Responding: ${inc.assignedOrg.name}.`}</span>
          )}
        </div>
        <div className="mt-3 flex gap-1 border-t border-stone-100 pt-2 dark:border-white/10" role="tablist">
          {tabs.map(([id, label, count]) => (
            <button key={id} role="tab" aria-selected={tab === id} aria-label={count ? `${label} (${count})` : label} onClick={() => setTab(id)} className={`relative rounded-lg px-3 py-1.5 text-sm ${tab === id ? "font-semibold" : "text-stone-500"}`}>
              {tab === id && <motion.span layoutId="detail-tab" className="absolute inset-0 rounded-lg bg-stone-100 dark:bg-white/10" transition={{ type: "spring", stiffness: 500, damping: 35 }} />}
              <span className="relative">{label}{count ? <span className="ml-1 rounded-full bg-stone-200 px-1.5 text-[10px] dark:bg-white/15">{count}</span> : null}</span>
            </button>
          ))}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={tab} className="space-y-4" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>
          {tab === "overview" && (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <Card title="Original report" aside={<span className="text-[10px] text-stone-500">unedited</span>}>
                  {r.photo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.photo} alt="Reporter's photo" className="mb-3 max-h-64 w-full rounded-xl object-cover" />
                  )}
                  <blockquote className="border-l-4 border-stone-300 pl-3 text-sm italic dark:border-white/20">“{r.description || "(no description)"}”</blockquote>
                  <dl className="mt-3 space-y-1 text-sm">
                    <div><dt className="inline text-stone-500">Location: </dt><dd className="inline">{r.locationText || "—"}{r.lat !== undefined && <> · <a className="text-teal-700 underline dark:text-teal-300" href={`https://maps.google.com/?q=${r.lat},${r.lng}`} target="_blank" rel="noreferrer">open in Maps</a> <span className="text-stone-400">({r.locationSource})</span></>}</dd></div>
                    <div><dt className="inline text-stone-500">Reporter: </dt><dd className="inline">{r.reporterName || r.reporterPhone ? `${r.reporterName ?? ""} ${r.reporterPhone ?? ""}` : "contact not shared"}</dd></div>
                    <div><dt className="inline text-stone-500">Can stay nearby: </dt><dd className="inline">{inc.canStay ?? "not answered"}</dd></div>
                  </dl>
                </Card>

                <Card title="Why this priority">
                  <ul className="list-disc space-y-1 pl-5 text-sm">{inc.triage.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
                  <p className="mt-2 text-xs text-stone-500">Score {inc.triage.score} = level + waiting time{inc.linkedReports.length > 0 && " + linked reports"}.{inc.triage.overridden && ` Rules alone said: ${LEVEL_LABEL[inc.triage.aiLevel]}.`}</p>
                  <form className="mt-3 flex flex-wrap gap-2 border-t border-stone-100 pt-3 dark:border-white/10" onSubmit={async (e) => { e.preventDefault(); if (await act(inc.id, { type: "override_priority", actor, level: overrideLevel, reason: overrideReason }, "Priority changed")) setOverrideReason(""); }}>
                    <select value={overrideLevel} onChange={(e) => setOverrideLevel(e.target.value as Level)} className="rounded-lg border border-stone-300 px-2 py-1.5 text-sm dark:border-white/15 dark:bg-[#0c1a1d]" aria-label="New priority">
                      {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
                    </select>
                    <input value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} placeholder="Reason (required)" className="min-w-0 flex-1 rounded-lg border border-stone-300 px-2 py-1.5 text-sm dark:border-white/15 dark:bg-transparent" />
                    <button className={btn.secondary} disabled={busy || overrideReason.trim().length < 3}>Change priority</button>
                  </form>
                </Card>
              </div>

              <AiCard analysis={inc.analysis}>
                <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
                  {QUESTIONS.map((q) => {
                    const s = inc.signals[q.key];
                    return (
                      <li key={q.key} className="flex flex-wrap items-center gap-1.5">
                        <span className={s.value === "yes" ? "font-semibold text-red-600 dark:text-red-400" : s.value === "no" ? "text-stone-500" : "text-stone-400"}>{s.value === "yes" ? "●" : s.value === "no" ? "○" : "?"} {q.label}</span>
                        {s.source && <SourceTag source={s.source} />}
                      </li>
                    );
                  })}
                </ul>
                {inc.analysis?.status === "failed" && <button className={`${btn.secondary} mt-3`} disabled={busy} onClick={() => act(inc.id, { type: "retry_analysis" }, "Analysis re-run")}>Retry AI analysis</button>}
              </AiCard>
            </>
          )}

          {tab === "requests" && (
            <Card title="Rescue requests">
              {inc.requests.length === 0 ? <p className="text-sm text-stone-500">No request sent yet.</p> : (
                <ul className="space-y-2">
                  {inc.requests.map((q) => (
                    <li key={q.orgId + q.sentAt} className={`rounded-xl border p-3 text-sm ${q.overdue ? "border-orange-300 bg-orange-50 dark:border-orange-500/40 dark:bg-orange-500/10" : "border-stone-200 dark:border-white/10"}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <b>{q.orgName}</b>
                        <span className="text-stone-500">sent {timeAgo(q.sentAt, data.now)}</span>
                        <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium ${q.status === "accepted" ? "bg-teal-100 text-teal-900" : q.status === "declined" ? "bg-stone-100 text-stone-600" : "bg-sky-100 text-sky-900"}`}>
                          {q.status === "sent" ? (q.overdue ? "No reply: escalate" : "Awaiting reply") : q.status === "accepted" ? "Confirmed" : "Declined"}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {inc.recommendations.length > 0 && (
                <div className="mt-3 border-t border-stone-100 pt-3 dark:border-white/10">
                  <p className="mb-2 text-xs font-medium text-stone-600 dark:text-stone-400">Recommended orgs (not contacted unless sent):</p>
                  <ul className="space-y-2">
                    {inc.recommendations.map((rec) => {
                      const pending = inc.requests.some((q) => q.orgId === rec.org.id && q.status === "sent");
                      return (
                        <li key={rec.org.id} className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-medium">{rec.org.name}</span>
                          <span className="text-xs text-stone-500">{rec.reasons.join(" · ")}</span>
                          {!pending && <button className={`${btn.secondary} ml-auto !py-1`} disabled={busy} onClick={() => act(inc.id, { type: "send_request", orgId: rec.org.id, actor }, `Request sent to ${rec.org.name}`)}><Send className="h-3.5 w-3.5" /> Send request</button>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </Card>
          )}

          {tab === "same" && (
            <Card title="Same animal?">
              {sameCount === 0 && <p className="text-sm text-stone-500">No nearby reports of a similar animal.</p>}
              {inc.duplicateOfCode && (
                <p className="text-sm">Linked as another report of <button className="font-semibold underline" onClick={() => onSelect(inc.duplicateOf!)}>{inc.duplicateOfCode}</button>.{" "}
                  <button className={btn.secondary} disabled={busy} onClick={() => act(inc.id, { type: "unlink_duplicate", actor }, "Unlinked")}>Unlink</button></p>
              )}
              {inc.linkedReports.length > 0 && (
                <ul className="space-y-2 text-sm">
                  {inc.linkedReports.map((l) => (
                    <li key={l.id} className="rounded-xl bg-stone-50 p-2 dark:bg-white/5"><b>{l.code}</b> · {timeAgo(l.createdAt, data.now)}: “{l.description}”{" "}
                      <button className="text-xs underline" disabled={busy} onClick={() => act(l.id, { type: "unlink_duplicate", actor }, "Unlinked")}>unlink</button></li>
                  ))}
                </ul>
              )}
              {inc.duplicates.map((d) => {
                const other = data.incidents.find((i) => i.id === d.id);
                // The older report becomes the main case; the newer one is linked to it.
                const [child, parent] = other && Date.parse(other.createdAt) > Date.parse(inc.createdAt) ? [d.id, inc.id] : [inc.id, d.id];
                return (
                  <div key={d.id} className="mt-2 rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm dark:border-violet-500/30 dark:bg-violet-500/10">
                    <p>Possible duplicate: <button className="font-semibold underline" onClick={() => onSelect(d.id)}>{d.code}</button>. {other?.report.description && <span className="italic">“{other.report.description}”</span>}</p>
                    <p className="mt-1 text-xs text-violet-900 dark:text-violet-200">{d.reasons.join(" · ")}</p>
                    <button className={`${btn.secondary} mt-2`} disabled={busy} onClick={() => act(child, { type: "link_duplicate", actor, canonicalId: parent }, "Reports linked as the same animal")}>Yes, same animal: link reports</button>
                  </div>
                );
              })}
              <p className="mt-2 text-[11px] text-stone-500">Suggested from distance, time and species. Nothing is merged unless a person confirms, and it can be undone.</p>
            </Card>
          )}

          {tab === "history" && (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <Card title="Add a note">
                  <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await act(inc.id, { type: "note", actor, text: note }, "Note added")) setNote(""); }}>
                    <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Called reporter, animal moved to shade" className="min-w-0 flex-1 rounded-lg border border-stone-300 px-2 py-1.5 text-sm dark:border-white/15 dark:bg-transparent" />
                    <button className={btn.secondary} disabled={busy || !note.trim()}>Add</button>
                  </form>
                </Card>
                {open && (
                  <Card title="Close case">
                    <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await act(inc.id, { type: "close", actor, reason: closeReason }, "Case closed")) setCloseReason(""); }}>
                      <input value={closeReason} onChange={(e) => setCloseReason(e.target.value)} placeholder="Reason, e.g. false report" className="min-w-0 flex-1 rounded-lg border border-stone-300 px-2 py-1.5 text-sm dark:border-white/15 dark:bg-transparent" />
                      <button className={btn.danger} disabled={busy || closeReason.trim().length < 3}>Close</button>
                    </form>
                  </Card>
                )}
              </div>
              <Card title="History"><Timeline events={inc.events} now={data.now} /></Card>
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
