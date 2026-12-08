"use client";
import { ArrowLeft, Check, FlaskConical, Loader2, Play, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import type { EvalRun } from "@/lib/schemas";
import { AccountMenu } from "../account";
import { Brand, usePoll } from "../ui";

type Data = { latest: EvalRun[]; history: Omit<EvalRun, "cases">[]; setSize: number; canRun: boolean; available: { claude: boolean; gemini: boolean } };
const NAME = { claude: "Claude (main AI)", gemini: "Gemini (backup)", rules: "Keyword rules (no AI)" };

function Meter({ label, value }: { label: string; value: number }) {
  const tone = value >= 90 ? "bg-emerald-500" : value >= 75 ? "bg-teal-500" : value >= 50 ? "bg-amber-500" : "bg-red-500";
  return (
    <div>
      <div className="flex justify-between text-xs"><span className="text-slate-600">{label}</span><span className="tabular font-semibold text-slate-900">{value}%</span></div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${tone} transition-[width] duration-700`} style={{ width: `${value}%` }} /></div>
    </div>
  );
}

/** Public AI scoreboard: how often the AI gets the animal, the level of care and the urgency right, by language. */
export default function EvalsPage() {
  const { data, reload } = usePoll<Data>("/api/evals", 60_000);
  const [running, setRunning] = useState<string>();
  const [open, setOpen] = useState<string>();

  const run = async (provider: string) => {
    setRunning(provider);
    try {
      const r = await fetch("/api/evals", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      toast.success(`${NAME[provider as keyof typeof NAME]}: ${d.run.accuracy.overall}% fully correct`);
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Run failed");
    } finally {
      setRunning(undefined);
    }
  };

  const best = data?.latest.filter((r) => r.provider !== "rules").sort((a, b) => b.accuracy.overall - a.accuracy.overall)[0];
  const rules = data?.latest.find((r) => r.provider === "rules");

  return (
    <div className="flex-1">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4"><Link href="/"><Brand /></Link><AccountMenu /></header>
      <main className="mx-auto max-w-5xl px-5 pb-20">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Home</Link>
        <p className="mt-6 inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1 text-xs font-medium text-violet-800"><FlaskConical className="h-3.5 w-3.5" /> AI scoreboard</p>
        <h1 className="mt-3 max-w-2xl text-4xl font-semibold tracking-tight text-slate-900">We measure our AI, in the languages people actually report in.</h1>
        <p className="mt-3 max-w-2xl text-slate-600">
          {data?.setSize ?? "…"} realistic reports in English, Hindi, Kannada, Tamil, Telugu, Bengali, Marathi, Malayalam and code-mixed speech, each with the answer a rescue coordinator would give. Three include attempts to trick the AI. We check: the right animal, whether it needs a hospital, and whether it&apos;s urgent.
        </p>

        {best && rules && (
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-[#0b1220] p-5 text-white"><p className="text-xs text-slate-400">AI fully correct</p><p className="tabular mt-1 text-4xl font-semibold">{best.accuracy.overall}%</p><p className="mt-1 text-xs text-slate-400">vs {rules.accuracy.overall}% with keyword rules</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Tricks resisted</p><p className="tabular mt-1 text-4xl font-semibold text-slate-900">{best.injectionResisted}/{best.injectionTotal}</p><p className="mt-1 text-xs text-slate-500">instructions hidden in reports</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Cost per report</p><p className="tabular mt-1 text-4xl font-semibold text-slate-900">₹{((best.costUsd / best.total) * 85).toFixed(2)}</p><p className="mt-1 text-xs text-slate-500">{(best.avgMs / 1000).toFixed(1)} s average · {best.model}</p></div>
          </div>
        )}

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {(["claude", "gemini", "rules"] as const).map((p) => {
            const r = data?.latest.find((x) => x.provider === p);
            const can = data?.canRun && (p === "rules" || data.available[p]);
            return (
              <section key={p} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-start justify-between gap-2">
                  <div><h2 className="font-semibold text-slate-900">{NAME[p]}</h2><p className="text-xs text-slate-500">{r ? `${r.model} · run ${new Date(r.at).toLocaleDateString("en-IN")}` : "Not run yet"}</p></div>
                  {r && <span className="tabular text-2xl font-semibold text-slate-900">{r.accuracy.overall}%</span>}
                </div>
                {r ? (
                  <div className="mt-4 space-y-3">
                    <Meter label="Right animal" value={r.accuracy.species} />
                    <Meter label="Hospital needed (yes/no)" value={r.accuracy.need} />
                    <Meter label="Urgent (yes/no)" value={r.accuracy.urgent} />
                    <p className="text-xs text-slate-500">Avg {(r.avgMs / 1000).toFixed(1)} s · ${r.costUsd.toFixed(4)} for {r.total} reports</p>
                  </div>
                ) : <p className="mt-4 text-sm text-slate-500">Waiting for the first run.</p>}
                <div className="mt-auto pt-4">
                  {can && <button type="button" onClick={() => run(p)} disabled={!!running} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-sm font-medium text-white disabled:opacity-60">
                    {running === p ? <><Loader2 className="h-4 w-4 animate-spin" /> Running {data?.setSize} reports…</> : <><Play className="h-4 w-4" /> Run test set</>}
                  </button>}
                  {r && <button type="button" onClick={() => setOpen(open === p ? undefined : p)} className="mt-2 w-full text-sm text-slate-600 underline">{open === p ? "Hide" : "Show"} every case</button>}
                </div>
              </section>
            );
          })}
        </div>

        {open && (() => {
          const r = data?.latest.find((x) => x.provider === open);
          if (!r) return null;
          const C = ({ ok }: { ok: boolean }) => (ok ? <Check className="h-4 w-4 text-emerald-600" aria-label="correct" /> : <X className="h-4 w-4 text-red-600" aria-label="wrong" />);
          return (
            <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-3">Language</th><th className="p-3">Report</th><th className="p-3">Animal</th><th className="p-3">Hospital</th><th className="p-3">Urgent</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {r.cases.map((c) => (
                    <tr key={c.id} className="align-top">
                      <td className="p-3 text-xs text-slate-500">{c.lang}</td>
                      <td className="max-w-md p-3 text-slate-800">{c.text}{c.error && <span className="block text-xs text-red-700">{c.error}</span>}</td>
                      <td className="p-3"><span className="flex items-center gap-1"><C ok={c.ok.species} />{c.got?.species ?? "-"}</span><span className="text-xs text-slate-400">want {c.expected.species}</span></td>
                      <td className="p-3"><span className="flex items-center gap-1"><C ok={c.ok.need} />{c.got?.need ?? "-"}</span></td>
                      <td className="p-3"><span className="flex items-center gap-1"><C ok={c.ok.urgent} />{c.got ? (c.got.urgent ? "yes" : "no") : "-"}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}

        <p className="mt-8 flex gap-2 text-xs leading-relaxed text-slate-500"><ShieldCheck className="h-4 w-4 shrink-0" />Urgency is decided by fixed rules from what the AI saw, never by the AI alone. The AI suggests; a person decides. <Link href="/responsible-ai" className="underline">How we use AI responsibly</Link></p>
      </main>
    </div>
  );
}
