"use client";
import { Bot, Check, Download, Loader2, MapPinned, Play, RefreshCw, ShieldAlert, Sparkles, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import type { Hotspot } from "@/lib/hotspots";
import type { AgentProposal, AppState } from "@/lib/schemas";
import { btn, timeAgo } from "../ui";

const HotspotMap = dynamic(() => import("../maps").then((m) => m.HotspotMap), { ssr: false, loading: () => <div className="h-80 animate-pulse rounded-xl bg-slate-200" /> });

type AgentState = Extract<AppState, { id: "agent" }>;
const STATUS: Record<AgentProposal["status"], { label: string; cls: string }> = {
  pending: { label: "Waiting for you", cls: "bg-amber-100 text-amber-900" },
  approved: { label: "Approved", cls: "bg-emerald-100 text-emerald-900" },
  auto_applied: { label: "Done by agent", cls: "bg-violet-100 text-violet-900" },
  rejected: { label: "Dismissed", cls: "bg-slate-100 text-slate-600" },
  failed: { label: "Failed", cls: "bg-red-100 text-red-800" },
};

/** The AI dispatcher: proposals with reasons, approve/dismiss, and an auto mode limited to low-risk actions. */
export function AgentTab() {
  const [state, setState] = useState<AgentState>();
  const [running, setRunning] = useState(false);
  const [busyId, setBusyId] = useState<string>();
  const load = useCallback(() => fetch("/api/admin/agent", { cache: "no-store" }).then((r) => r.json()).then(setState).catch(() => undefined), []);
  const post = async (body: object) => {
    const r = await fetch("/api/admin/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error ?? "That didn't work");
    return d;
  };
  const run = useCallback(async (quiet = false) => {
    setRunning(true);
    try {
      const d = await post({ type: "run" });
      if (!quiet) toast.success(`${d.added} new proposal(s)${d.applied ? `, ${d.applied} done automatically` : ""}`);
      await load();
    } catch (e) {
      if (!quiet) toast.error((e as Error).message);
    } finally {
      setRunning(false);
    }
  }, [load]);

  useEffect(() => { load(); }, [load]);
  // In auto mode the agent keeps working every minute while this page is open (plus a daily scheduled run).
  useEffect(() => {
    if (!state?.autoMode) return;
    const t = setInterval(() => run(true), 60_000);
    return () => clearInterval(t);
  }, [state?.autoMode, run]);

  if (!state) return <div className="h-64 animate-pulse rounded-xl bg-slate-200" />;
  const pending = state.proposals.filter((p) => p.status === "pending");
  const done = state.proposals.filter((p) => p.status !== "pending").slice(0, 25);

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-2xl bg-[#0b1220] p-5 text-white">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="flex items-center gap-2 text-sm font-medium text-teal-300"><Bot className="h-4 w-4" /> AI dispatcher agent</p>
            <p className="mt-2 text-lg leading-snug">{state.lastBriefing ?? "Run the agent to get a briefing on what needs attention."}</p>
            <p className="mt-2 text-xs text-slate-400">{state.lastRun ? `Last run ${timeAgo(state.lastRun)}` : "Never run"} · watches overdue requests, unassigned urgent cases, duplicates, team capacity, low scores and waiting registrations.</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <button type="button" onClick={() => run()} disabled={running} className="inline-flex items-center gap-2 rounded-xl bg-teal-500 px-4 py-2.5 text-sm font-semibold text-[#03201d] hover:bg-teal-400 disabled:opacity-60">
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Run now
            </button>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-200">
              <input type="checkbox" checked={state.autoMode} onChange={async (e) => { try { await post({ type: "auto", on: e.target.checked }); await load(); toast.success(e.target.checked ? "Auto mode on" : "Auto mode off"); } catch (err) { toast.error((err as Error).message); } }} className="h-4 w-4 accent-teal-500" />
              Auto mode (low-risk only)
            </label>
          </div>
        </div>
        <p className="mt-4 rounded-lg bg-white/5 px-3 py-2 text-xs text-slate-300"><ShieldAlert className="mr-1 inline h-3.5 w-3.5" />In auto mode the agent only sends rescue requests to the next-best team, and that team still has to accept. Linking reports, suspending teams and anything else always waits for your approval. Every decision is in the activity log.</p>
      </section>

      <section>
        <h3 className="text-sm font-semibold text-slate-900">Waiting for your decision ({pending.length})</h3>
        <ul className="mt-2 space-y-2">
          {pending.length === 0 && <li className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Nothing waiting. Run the agent to check again.</li>}
          {pending.map((p) => (
            <li key={p.id} className="flex flex-wrap items-start gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900">{p.title} <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] ${p.risk === "high" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{p.risk} risk</span></p>
                <p className="mt-0.5 text-sm text-slate-600">{p.reason}</p>
              </div>
              <div className="flex gap-2">
                {p.apply && <button type="button" disabled={busyId === p.id} className={btn.secondary} onClick={async () => { setBusyId(p.id); try { const d = await post({ type: "decide", id: p.id, approve: true }); toast[d.status === "failed" ? "error" : "success"](d.result ?? "Done"); await load(); } catch (e) { toast.error((e as Error).message); } finally { setBusyId(undefined); } }}><Check className="h-4 w-4" /> Approve</button>}
                <button type="button" disabled={busyId === p.id} className={btn.secondary} onClick={async () => { setBusyId(p.id); try { await post({ type: "decide", id: p.id, approve: false }); await load(); } catch (e) { toast.error((e as Error).message); } finally { setBusyId(undefined); } }}><X className="h-4 w-4" /> {p.apply ? "Dismiss" : "Done"}</button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {done.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold text-slate-900">Decision log</h3>
          <ul className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white text-sm">
            {done.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span>
                <span className="min-w-0 flex-1 text-slate-800">{p.title}{p.result && <span className="text-slate-500"> · {p.result}</span>}</span>
                <span className="text-xs text-slate-400">{p.decidedBy} · {p.decidedAt ? timeAgo(p.decidedAt) : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

type Insights = { hotspots: Hotspot[]; reading: Extract<AppState, { id: "insights" }> | null; orgs: { id: string; name: string; lat: number; lng: number }[] };

/** Hotspot prediction and the one-click impact report. */
export function InsightsTab() {
  const [data, setData] = useState<Insights>();
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => fetch("/api/admin/insights", { cache: "no-store" }).then((r) => r.json()).then(setData).catch(() => undefined), []);
  useEffect(() => { load(); }, [load]);
  const spots = useMemo(() => data?.hotspots.slice(0, 25) ?? [], [data]);

  if (!data) return <div className="h-64 animate-pulse rounded-xl bg-slate-200" />;
  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div>
          <p className="font-semibold text-slate-900">Impact report (PDF)</p>
          <p className="text-sm text-slate-600">Real numbers from case records plus an AI-written summary, wins, concerns and recommendations.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className={btn.secondary} href="/api/admin/impact-report?days=30&for=investors"><Download className="h-4 w-4" /> For investors (30 days)</a>
          <a className={btn.secondary} href="/api/admin/impact-report?days=30&for=government"><Download className="h-4 w-4" /> For government (30 days)</a>
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="mb-3 flex items-center gap-2 font-semibold text-slate-900"><MapPinned className="h-4 w-4 text-red-600" /> Where and when animals get hurt</p>
          <HotspotMap spots={spots} teams={data.orgs} />
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-semibold text-slate-900"><Sparkles className="h-4 w-4 text-violet-600" /> AI reading</p>
            <button type="button" disabled={busy} className="inline-flex items-center gap-1 text-sm text-violet-700 underline disabled:opacity-50" onClick={async () => {
              setBusy(true);
              try { const r = await fetch("/api/admin/insights", { method: "POST" }); const d = await r.json(); if (!r.ok) throw new Error(d.error); await load(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
            }}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} {data.reading ? "Refresh" : "Analyse"}</button>
          </div>
          {data.reading ? (
            <>
              <p className="mt-3 text-sm leading-relaxed text-slate-700">{data.reading.narrative}</p>
              <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Recommended</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">{data.reading.recommendations.map((r) => <li key={r}>{r}</li>)}</ul>
              <p className="mt-3 text-[11px] text-slate-400">{data.reading.provider} · {timeAgo(data.reading.at)}</p>
            </>
          ) : <p className="mt-3 text-sm text-slate-500">Click Analyse for the AI&apos;s reading and where to station teams.</p>}
        </div>
      </section>

      <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-3">Area</th><th className="p-3">Risk</th><th className="p-3">Reports</th><th className="p-3">Urgent</th><th className="p-3">Busiest</th><th className="p-3">Mostly</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {spots.slice(0, 12).map((h) => (
              <tr key={h.id}><td className="p-3 font-medium text-slate-900">{h.area}</td><td className="tabular p-3">{h.risk}</td><td className="tabular p-3">{h.count}</td><td className="tabular p-3">{h.urgent}</td><td className="p-3">{h.peakHours} · {h.peakDays}</td><td className="p-3 text-slate-600">{[...h.topSpecies, ...h.topTypes].join(", ")}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
