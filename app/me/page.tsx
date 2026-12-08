"use client";
import { Camera, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { PublicIncidentView } from "@/lib/view";
import { AppShell, LevelBadge, LiveDot, SPECIES_ICON, STATUS_TEXT, StatusStepper, timeAgo, TREATMENT_LABEL } from "../ui";
import { addMine, mineServerSnapshot, mineSnapshot, readMine, removeMine, subscribeMine } from "./myReports";

type Loaded = { code: string; inc?: PublicIncidentView; missing?: boolean };

export default function MyReports() {
  const raw = useSyncExternalStore(subscribeMine, mineSnapshot, mineServerSnapshot);
  const saved = useMemo(() => readMine(raw), [raw]);
  const [rows, setRows] = useState<Loaded[]>();
  const [now, setNow] = useState(0);
  const [code, setCode] = useState("");

  // Refresh every case on this phone; state is only set in the promise callback.
  useEffect(() => {
    let alive = true;
    const load = () =>
      Promise.all(saved.map((s) => fetch(`/api/incidents/${encodeURIComponent(s.code)}`).then(async (r) => (r.ok ? { code: s.code, inc: (await r.json()).incident } : { code: s.code, missing: true }), () => ({ code: s.code, missing: true }))))
        .then((list) => { if (alive) { setRows(list); setNow(Date.now()); } });
    load();
    const t = setInterval(load, 15_000);
    return () => { alive = false; clearInterval(t); };
  }, [saved]);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (/^PS-\d{4}$/.test(c)) { addMine(c); setCode(""); }
  };

  return (
    <AppShell active="/me" title="My reports" subtitle="Reports sent from this phone"
      actions={<Link href="/report" className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800"><Camera className="h-4 w-4" /> Report an animal</Link>}>
      <div className="mx-auto max-w-4xl">
        {saved.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
            <h2 className="text-lg font-semibold text-slate-900">No reports on this phone yet</h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">When you report an animal, it appears here so you can follow the rescue. Reported from another phone? Add the case code.</p>
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link href="/report" className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-3 font-semibold text-white hover:bg-teal-800"><Camera className="h-5 w-5" /> Report an animal</Link>
              <AddCode code={code} setCode={setCode} onSubmit={add} />
            </div>
          </div>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">{saved.length} {saved.length === 1 ? "report" : "reports"}. Updates every 15 seconds.</p>
              <AddCode code={code} setCode={setCode} onSubmit={add} />
            </div>
            <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {(rows ?? saved.map((s) => ({ code: s.code }) as Loaded)).map((row) => <Row key={row.code} row={row} now={now} />)}
            </ul>
          </>
        )}
      </div>
    </AppShell>
  );
}

function AddCode({ code, setCode, onSubmit }: { code: string; setCode: (v: string) => void; onSubmit: (e: React.FormEvent) => void }) {
  return (
    <form onSubmit={onSubmit} className="flex">
      <label htmlFor="add-code" className="sr-only">Track a case by code</label>
      <input id="add-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Track a case: PS-1001" pattern="[Pp][Ss]-\d{4}"
        className="w-48 rounded-l-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none" />
      <button className="rounded-r-xl border border-l-0 border-slate-300 bg-slate-50 px-3 text-sm font-medium hover:bg-slate-100">Add</button>
    </form>
  );
}

function Row({ row, now }: { row: Loaded; now: number }) {
  const inc = row.inc;
  const remove = (
    <button type="button" onClick={() => removeMine(row.code)} aria-label={`Remove ${row.code} from this list`} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
      <Trash2 className="h-4 w-4" />
    </button>
  );
  if (!inc) {
    return (
      <li className="flex items-center gap-4 px-5 py-4">
        <span className="flex-1 text-sm text-slate-500">{row.code}: {row.missing ? "not found (the demo data may have been reset)" : "loading…"}</span>
        {remove}
      </li>
    );
  }
  const a = inc.analysis?.status === "done" ? inc.analysis : null;
  const last = inc.events.at(-1);
  return (
    <li className="flex gap-4 px-5 py-4 transition hover:bg-slate-50">
      <Link href={`/track/${inc.code}`} className="flex min-w-0 flex-1 gap-4">
        {inc.report.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={inc.report.photo} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
        ) : (
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-slate-100 text-3xl" aria-hidden>{a ? SPECIES_ICON[a.species] : "❔"}</span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="tabular font-semibold text-slate-900">{inc.code}</span>
            <LevelBadge level={inc.triage.level} />
            <span className="text-sm text-slate-600">{STATUS_TEXT[inc.status].short}</span>
          </span>
          <span className="mt-0.5 block truncate text-sm text-slate-700">{inc.report.description || "Photo report"}</span>
          <span className="mt-0.5 block truncate text-xs text-slate-500">
            {inc.assignedOrg ? `Handled by ${inc.assignedOrg.name}` : inc.requests.some((r) => r.status === "sent") ? "Waiting for a team to confirm" : "No team yet"}
            {last && `, updated ${timeAgo(last.at, now || undefined)}`}
          </span>
          {inc.eta && !inc.eta.arrived && (
            <span className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-teal-800"><LiveDot color="bg-teal-500" /> Arriving in ~{inc.eta.minutes} min</span>
          )}
          {inc.status === "in_treatment" && inc.treatment?.length ? (
            <span className="mt-1 block text-sm font-medium text-indigo-800">In treatment: {TREATMENT_LABEL[inc.treatment.at(-1)!.stage]}</span>
          ) : null}
          {inc.status !== "closed" && inc.status !== "cannot_locate" && <span className="mt-3 block max-w-md"><StatusStepper status={inc.status} /></span>}
        </span>
      </Link>
      {remove}
    </li>
  );
}
