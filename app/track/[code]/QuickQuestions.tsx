"use client";
import { Loader2 } from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import type { Answer, Incident, SignalKey } from "@/lib/schemas";
import { triage } from "@/lib/triage";
import type { PublicIncidentView } from "@/lib/view";
import { LevelBadge, postAction } from "../../ui";

/** Optional taps that sharpen the urgency; recomputed live with the same rules the server runs. */
export function QuickQuestions({ inc, onSaved }: { inc: PublicIncidentView; onSaved: () => Promise<unknown> }) {
  const [answers, setAnswers] = useState<Partial<Record<SignalKey, Answer>>>({});
  const [canStay, setCanStay] = useState<Answer>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const live = useMemo(() => triage({ ...(inc as unknown as Incident), answers: { ...inc.answers, ...answers } }, [], Date.parse(inc.createdAt)), [inc, answers]);

  const save = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await postAction(inc.id, { type: "answer", answers, canStay });
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-labelledby="qq">
      <div className="flex items-center justify-between gap-2">
        <h2 id="qq" className="text-sm font-semibold text-slate-900">Help the rescuers: 3 quick taps</h2>
        <span aria-live="polite"><LevelBadge level={live.level} /></span>
      </div>
      <p className="mt-0.5 text-xs text-slate-500">Optional. Your answers can move the case up the queue.</p>
      <div className="mt-4 space-y-4">
        {inc.followUps.map((q) => <Choice key={q.key} label={q.text} value={answers[q.key]} onChange={(v) => setAnswers((a) => ({ ...a, [q.key]: v }))} />)}
        <Choice label="Can you stay nearby until help arrives?" value={canStay} onChange={setCanStay} />
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <button type="button" onClick={save} disabled={busy || (!Object.keys(answers).length && !canStay)}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3 font-semibold text-white transition hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-500">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Send answers
      </button>
    </section>
  );
}

function Choice({ label, value, onChange }: { label: string; value?: Answer; onChange: (v: Answer) => void }) {
  const opts: [Answer, string][] = [["yes", "Yes"], ["no", "No"], ["unsure", "Not sure"]];
  return (
    <fieldset>
      <legend className="mb-1.5 text-[15px] font-medium text-slate-900">{label}</legend>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={label}>
        {opts.map(([v, t]) => (
          <motion.button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} whileTap={{ scale: 0.95 }}
            className={`rounded-xl border py-2.5 font-medium transition-colors ${value === v ? "border-teal-700 bg-teal-700 text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"}`}>{t}</motion.button>
        ))}
      </div>
    </fieldset>
  );
}
