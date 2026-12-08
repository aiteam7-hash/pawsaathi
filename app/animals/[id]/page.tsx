"use client";
import { ArrowLeft, Fingerprint } from "lucide-react";
import Link from "next/link";
import { use } from "react";
import type { Species, Status, TreatmentUpdate } from "@/lib/schemas";
import { Brand, SPECIES_ICON, SPECIES_LABEL, STATUS_TEXT, timeAgo, TREATMENT_LABEL, usePoll } from "../../ui";

type Report = { code: string; createdAt: string; status: Status; photo?: string; description: string; place: string; species: Species; summary?: string; treatedBy?: string; treatment: TreatmentUpdate[]; match?: { code: string; confidence: number; reasons: string[] } };

/** PawPrint ID profile: one street animal's life across every report about it. */
export default function AnimalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error } = usePoll<{ id: string; reports: Report[] }>(`/api/animals/${encodeURIComponent(id)}`, 60_000);
  const first = data?.reports[0];
  const species = data?.reports.find((r) => r.species !== "unknown")?.species ?? "unknown";
  const treated = data?.reports.filter((r) => r.treatment.length).length ?? 0;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-6">
      <div className="flex items-center justify-between"><Link href="/" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Home</Link><Brand /></div>
      {error && !data && <p role="alert" className="mt-8 text-red-700">{error}</p>}
      {!data && !error && <div className="mt-8 h-64 animate-pulse rounded-3xl bg-slate-200" />}
      {data && first && (
        <>
          <section className="mt-6 overflow-hidden rounded-3xl bg-[#0b1220] text-white">
            <div className="grid gap-0 sm:grid-cols-[220px_1fr]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {first.photo ? <img src={data.reports.at(-1)!.photo ?? first.photo} alt="The animal" className="h-full max-h-64 w-full object-cover" /> : <div className="grid h-48 place-items-center text-6xl">{SPECIES_ICON[species]}</div>}
              <div className="p-6">
                <p className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/20 px-3 py-1 text-xs font-medium text-teal-200"><Fingerprint className="h-3.5 w-3.5" /> PawPrint ID</p>
                <h1 className="mt-3 text-2xl font-semibold">{SPECIES_LABEL[species]} near {first.place || "the reported spot"}</h1>
                <p className="mt-1 text-sm text-slate-300">First reported {timeAgo(first.createdAt)} · {data.reports.length} report{data.reports.length === 1 ? "" : "s"} · treated {treated} time{treated === 1 ? "" : "s"}</p>
                <p className="mt-4 text-xs leading-relaxed text-slate-400">Reports are linked when AI finds the same distinctive markings (patches, ear notches, scars, collars) in the photos. It&apos;s a suggestion: rescuers can unlink a wrong match.</p>
              </div>
            </div>
          </section>

          <ol className="relative mt-8 space-y-5 border-l-2 border-slate-200 pl-6">
            {data.reports.map((r) => (
              <li key={r.code} className="relative">
                <span className="absolute -left-[33px] top-1 grid h-4 w-4 place-items-center rounded-full border-2 border-white bg-teal-600 ring-2 ring-teal-100" aria-hidden />
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link href={`/track/${r.code}`} className="font-semibold text-slate-900 hover:underline">{r.code}</Link>
                    <span className="text-xs text-slate-500">{new Date(r.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {STATUS_TEXT[r.status].short}</span>
                  </div>
                  <div className="mt-3 flex gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {r.photo && <img src={r.photo} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover" />}
                    <div className="min-w-0 text-sm">
                      <p className="text-slate-800">{r.description || "Photo report"}</p>
                      {r.summary && <p className="mt-1 text-slate-500">AI: {r.summary}</p>}
                      {r.treatedBy && <p className="mt-1 text-slate-600">Handled by {r.treatedBy}{r.treatment.length ? `: ${r.treatment.map((t) => TREATMENT_LABEL[t.stage]).join(" → ")}` : ""}</p>}
                      {r.match && <p className="mt-1.5 rounded-lg bg-teal-50 px-2 py-1 text-xs text-teal-900">Matched to {r.match.code} ({Math.round(r.match.confidence * 100)}%): {r.match.reasons.join("; ")}</p>}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </main>
  );
}
