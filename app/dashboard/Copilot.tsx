"use client";
import { ArrowRightLeft, Check, Gauge, Link2, Loader2, PhoneCall, RefreshCw, Send, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import type { CopilotResult } from "@/lib/copilot";
import type { IncidentView } from "@/lib/view";
import { btn, postAction, timeAgo } from "../ui";

type Action = CopilotResult["actions"][number];
const KIND_ICON: Record<Action["kind"], typeof Send> = { reroute: ArrowRightLeft, dispatch: Send, link_duplicate: Link2, ask_reporter: PhoneCall, capacity: Gauge };

/** Case codes inside the briefing become buttons that open the case. */
function BriefingText({ text, incidents, onOpen }: { text: string; incidents: IncidentView[]; onOpen: (id: string) => void }) {
  const parts = text.split(/(PS-\d{4})/g);
  return (
    <p className="text-sm leading-relaxed text-slate-800">
      {parts.map((p, i) => {
        const inc = /^PS-\d{4}$/.test(p) ? incidents.find((x) => x.code === p) : undefined;
        return inc ? <button key={i} onClick={() => onOpen(inc.id)} className="rounded bg-slate-100 px-1 font-semibold text-slate-900 hover:bg-slate-200" aria-label={`Open case ${p}`}>{p}</button> : <Fragment key={i}>{p}</Fragment>;
      })}
    </p>
  );
}

/** Suggestions only: nothing here runs until the coordinator presses Apply. */
export function CopilotPanel({ incidents, openCount, now, onOpen, reload }: { incidents: IncidentView[]; openCount: number; now: number; onOpen: (id: string) => void; reload: () => Promise<unknown> }) {
  const [result, setResult] = useState<CopilotResult>();
  const [thinking, setThinking] = useState(true);
  const [error, setError] = useState<string>();
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState<string>();

  const fetchCopilot = useCallback((refresh: boolean) => {
    setThinking(true);
    return fetch(`/api/copilot${refresh ? "?refresh=1" : ""}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Copilot is unavailable"))))
      .then((d: CopilotResult) => { setResult(d); setError(undefined); }, (e: Error) => setError(e.message))
      .finally(() => setThinking(false));
  }, []);

  useEffect(() => {
    fetch("/api/copilot", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Copilot is unavailable"))))
      .then((d: CopilotResult) => setResult(d), (e: Error) => setError(e.message))
      .finally(() => setThinking(false));
  }, []);

  const apply = async (a: Action) => {
    if (!a.apply) return;
    setApplying(a.id);
    try {
      await postAction(a.apply.incidentId, a.apply.body);
      toast.success(`Applied: ${a.title}`);
      setDismissed((s) => new Set(s).add(a.id));
      await reload();
      await fetchCopilot(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't apply that");
    } finally {
      setApplying(undefined);
    }
  };

  const actions = (result?.actions ?? []).filter((a) => !dismissed.has(a.id));
  return (
    <section aria-label="Copilot" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
        <Sparkles className="h-4 w-4 text-teal-600" />
        <h2 className="text-sm font-semibold">Copilot</h2>
        {result && <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${result.source === "ai" ? "bg-teal-50 text-teal-800" : "bg-slate-100 text-slate-600"}`}>{result.source === "ai" ? "AI" : "Rules"}</span>}
        {result && <span className="tabular text-[11px] text-slate-500">updated {timeAgo(result.at, now)}</span>}
        <button className={`${btn.secondary} ml-auto !px-2 !py-1`} onClick={() => fetchCopilot(true)} disabled={thinking} aria-label="Refresh copilot briefing">
          <RefreshCw className={`h-3.5 w-3.5 ${thinking ? "animate-spin" : ""}`} />
        </button>
      </header>

      <div className="px-4 py-3">
        {thinking && !result ? (
          <div role="status" className="space-y-2">
            <p className="text-sm text-slate-500">Reading {openCount} open cases…</p>
            {[0, 1, 2].map((i) => <div key={i} className="h-3 animate-pulse rounded bg-slate-100" style={{ width: `${90 - i * 18}%` }} />)}
          </div>
        ) : error && !result ? (
          <p className="text-sm text-red-700">{error}. <button className="underline" onClick={() => fetchCopilot(true)}>Try again</button></p>
        ) : result ? (
          <div className={thinking ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={thinking}>
            <BriefingText text={result.briefing} incidents={incidents} onOpen={onOpen} />
            {thinking && <p className="mt-1 text-[11px] text-slate-500">Re-reading {openCount} open cases…</p>}
          </div>
        ) : null}
      </div>

      {actions.length > 0 && (
        <ol className="divide-y divide-slate-100 border-t border-slate-100">
          <AnimatePresence initial={false}>
            {actions.map((a) => {
              const Icon = KIND_ICON[a.kind];
              return (
                <motion.li key={a.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24, height: 0 }} className="px-4 py-3">
                  <div className="flex gap-2.5">
                    <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md bg-slate-100 text-slate-700"><Icon className="h-3.5 w-3.5" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900">{a.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{a.why ?? a.reason}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {a.apply && (
                          <button className={`${btn.primary} !px-2.5 !py-1 text-xs`} disabled={!!applying} onClick={() => apply(a)} aria-label={`Apply: ${a.title}`}>
                            {applying === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Apply
                          </button>
                        )}
                        <button className={`${btn.secondary} !px-2.5 !py-1 text-xs`} onClick={() => onOpen(a.caseId)} aria-label={`Open case ${a.caseCode}`}>Open {a.caseCode}</button>
                        <button className="ml-auto rounded-md px-1.5 text-xs text-slate-500 hover:text-slate-800" onClick={() => setDismissed((s) => new Set(s).add(a.id))} aria-label={`Dismiss: ${a.title}`}><X className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ol>
      )}
      {result && actions.length === 0 && !thinking && <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">No suggestions right now.</p>}
      <p className="border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">Suggestions come from fixed rules; AI ranks and explains them. Nothing happens until you apply it.</p>
    </section>
  );
}

/** Latest events across every case, newest first. */
export function ActivityFeed({ incidents, now, onOpen }: { incidents: IncidentView[]; now: number; onOpen: (id: string) => void }) {
  const items = useMemo(
    () => incidents.flatMap((i) => i.events.map((e, n) => ({ ...e, key: `${i.id}-${n}`, caseId: i.id, code: i.code })))
      .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 25),
    [incidents],
  );
  return (
    <section aria-label="Live activity" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">Live activity</h2>
      <ol className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto" aria-live="polite">
        <AnimatePresence initial={false}>
          {items.map((e) => (
            <motion.li key={e.key} layout initial={{ opacity: 0, backgroundColor: "#fffbeb" }} animate={{ opacity: 1, backgroundColor: "#ffffff" }} transition={{ duration: 1.2 }} className="flex gap-3 px-4 py-2 text-xs">
              <span className="tabular w-12 shrink-0 text-slate-500">{new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
              <span className="min-w-0">
                <button onClick={() => onOpen(e.caseId)} className="font-semibold text-slate-900 hover:underline" aria-label={`Open case ${e.code}`}>{e.code}</button>{" "}
                <span className="text-slate-700"><b className="font-medium">{e.actor}</b>{e.note ? `: ${e.note}` : ` ${e.type}`}</span>
                <span className="block text-slate-400">{timeAgo(e.at, now)}</span>
              </span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
    </section>
  );
}
