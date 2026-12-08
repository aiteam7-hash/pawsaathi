"use client";
import { Clock, Search } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Org } from "@/lib/schemas";
import type { IncidentView } from "@/lib/view";
import { AppShell, usePoll } from "../ui";
import { activeFor, ORG_TYPE } from "./shared";

const PartnersMap = dynamic(() => import("./PartnersMap"), { ssr: false, loading: () => <div className="h-80 animate-pulse rounded-xl bg-slate-200" /> });

type Data = { incidents: IncidentView[]; orgs: Org[] };
const TYPES = Object.keys(ORG_TYPE) as Org["type"][];

export default function PartnersPage() {
  const { data, error } = usePoll<Data>("/api/incidents?view=public", 30_000);
  const [type, setType] = useState<Org["type"] | "all">("all");
  const [q, setQ] = useState("");

  const orgs = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.orgs ?? []).filter((o) => (type === "all" || o.type === type) && (!needle || `${o.name} ${o.area} ${o.services.join(" ")}`.toLowerCase().includes(needle)));
  }, [data, type, q]);

  return (
    <AppShell active="/partners" title="Partners" subtitle="Hospitals, rescue groups, shelters and wildlife responders who receive PawSaathi cases">
      {error && !data && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
        <section className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by type">
              {(["all", ...TYPES] as const).map((t) => (
                <button key={t} aria-pressed={type === t} onClick={() => setType(t)}
                  className={`rounded-lg border px-3 py-1.5 text-sm transition ${type === t ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"}`}>
                  {t === "all" ? "All partners" : ORG_TYPE[t]}
                </button>
              ))}
            </div>
            <label className="relative ml-auto w-full sm:w-64">
              <span className="sr-only">Search partners</span>
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, area or service"
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20" />
            </label>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="hidden grid-cols-[minmax(0,2.2fr)_1fr_1.1fr_0.9fr_0.8fr_0.8fr] gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-500 md:grid">
              <span>Partner</span><span>Type</span><span>Hours</span><span>Live load</span><span>Vets on duty</span><span>Avg response</span>
            </div>
            {!data ? (
              <div className="space-y-px">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse bg-slate-100" />)}</div>
            ) : orgs.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">No partner matches “{q}”. Clear the search or pick another type.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {orgs.map((o) => {
                  const active = activeFor(o.id, data.incidents).length;
                  const busy = active >= o.capacity;
                  return (
                    <li key={o.id}>
                      <Link href={`/partners/${o.id}`} className="grid gap-1 px-4 py-3 transition hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none md:grid-cols-[minmax(0,2.2fr)_1fr_1.1fr_0.9fr_0.8fr_0.8fr] md:items-center md:gap-3">
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-slate-900">{o.name}</span>
                          <span className="block truncate text-xs text-slate-500">{o.area}. {o.services.slice(0, 3).join(", ")}</span>
                        </span>
                        <span className="text-sm text-slate-700"><span className="text-slate-400 md:hidden">Type: </span>{ORG_TYPE[o.type]}</span>
                        <span className="flex items-center gap-1 text-sm text-slate-700"><Clock className="h-3.5 w-3.5 text-slate-400" />{o.hours}</span>
                        <span className={`tabular text-sm ${busy ? "font-medium text-amber-700" : "text-slate-700"}`}>{active} of {o.capacity} active{busy && " (full)"}</span>
                        <span className="tabular text-sm text-slate-700"><span className="text-slate-400 md:hidden">Vets on duty: </span>{o.vetsOnDuty}</span>
                        <span className="tabular text-sm text-slate-700"><span className="text-slate-400 md:hidden">Avg response: </span>{o.avgResponseMin} min</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <p className="text-xs text-slate-500">Partner details, capacity and response times are simulated for the hackathon demo.</p>
        </section>

        <aside className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-900">Where they are</h2>
          {data ? <PartnersMap orgs={orgs} className="h-80 xl:h-[520px]" /> : <div className="h-80 animate-pulse rounded-xl bg-slate-200" />}
        </aside>
      </div>
    </AppShell>
  );
}
