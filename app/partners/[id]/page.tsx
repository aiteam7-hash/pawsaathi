"use client";
import { ArrowLeft, BedDouble, Clock, MapPin, Phone, Stethoscope, Timer } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { use } from "react";
import type { Org } from "@/lib/schemas";
import type { IncidentView } from "@/lib/view";
import { AppShell, btn, SPECIES_ICON, SPECIES_LABEL, StatusBadge, timeAgo, TREATMENT_LABEL, usePoll } from "../../ui";
import { activeFor, CAPABILITY_TEXT, ORG_TYPE } from "../shared";

const PartnersMap = dynamic(() => import("../PartnersMap"), { ssr: false, loading: () => <div className="h-56 animate-pulse rounded-xl bg-slate-200" /> });

type Data = { incidents: IncidentView[]; orgs: Org[]; now: number };

export default function PartnerProfile({ params }: PageProps<"/partners/[id]">) {
  const { id } = use(params);
  const { data, error } = usePoll<Data>("/api/incidents?view=public", 30_000);
  const org = data?.orgs.find((o) => o.id === id);

  if (data && !org) {
    return (
      <AppShell active="/partners" title="Partner not found">
        <p className="text-sm text-slate-600">There is no partner with that link. <Link href="/partners" className="text-teal-700 underline">See all partners</Link></p>
      </AppShell>
    );
  }
  if (!data || !org) {
    return (
      <AppShell active="/partners" title="Partner">
        {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : <div className="h-64 animate-pulse rounded-xl bg-slate-200" />}
      </AppShell>
    );
  }

  const active = activeFor(org.id, data.incidents).length;
  // Anonymised: only the case code, animal and progress. Never the reporter's name or phone.
  const recent = data.incidents.filter((i) => i.assignedOrgId === org.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
  const species = org.species.includes("all") ? "All animals" : org.species.map((s) => SPECIES_LABEL[s as keyof typeof SPECIES_LABEL] ?? s).join(", ");

  return (
    <AppShell active="/partners" title={org.name} subtitle={`${ORG_TYPE[org.type]} in ${org.area}`}
      actions={<Link href={`/portal/${org.id}`} className={`${btn.primary} !py-2 text-sm`}><Stethoscope className="h-4 w-4" /> Open partner portal</Link>}>
      <Link href="/partners" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" /> All partners</Link>

      <header className="rounded-xl border border-slate-200 bg-white p-6">
        <p className="text-sm text-teal-700">{ORG_TYPE[org.type]}</p>
        <h2 className="font-display mt-1 text-4xl text-slate-900 sm:text-5xl">{org.name.replace(" (demo)", "")}</h2>
        <p className="mt-3 max-w-2xl text-slate-600">{org.about}</p>
        <dl className="mt-5 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-3">
          <div className="flex gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><div><dt className="text-slate-500">Address</dt><dd className="text-slate-900">{org.address}</dd></div></div>
          <div className="flex gap-2"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><div><dt className="text-slate-500">Hours</dt><dd className="text-slate-900">{org.hours}</dd></div></div>
          <div className="flex gap-2"><Phone className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><div><dt className="text-slate-500">Phone</dt><dd><a href={`tel:${org.phone.replace(/\s/g, "")}`} className="text-teal-700 underline">{org.phone}</a></dd></div></div>
        </dl>
      </header>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-semibold text-slate-900">How {org.name.replace(" (demo)", "")} handles a case</h3>
            <ol className="mt-4 space-y-0">
              {org.process.map((step, i) => (
                <li key={step} className="relative flex gap-4 pb-5 last:pb-0">
                  {i < org.process.length - 1 && <span className="absolute left-[13px] top-7 h-[calc(100%-1.5rem)] w-px bg-slate-200" aria-hidden />}
                  <span className="tabular grid h-7 w-7 shrink-0 place-items-center rounded-full bg-teal-700 text-xs font-semibold text-white">{i + 1}</span>
                  <p className="pt-1 text-sm text-slate-700">{step}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-semibold text-slate-900">Services</h3>
            <ul className="mt-3 grid gap-x-6 gap-y-2 text-sm text-slate-700 sm:grid-cols-2">
              {org.services.map((s) => <li key={s} className="border-l-2 border-teal-600 pl-3">{s}</li>)}
            </ul>
            <h4 className="mt-5 text-sm font-medium text-slate-900">Equipment and training</h4>
            <ul className="mt-2 space-y-1 text-sm text-slate-600">
              {org.capabilities.map((c) => <li key={c}>{CAPABILITY_TEXT[c] ?? c}</li>)}
            </ul>
            <p className="mt-4 text-sm text-slate-600"><span className="text-slate-500">Animals handled: </span>{species}</p>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <h3 className="border-b border-slate-100 px-5 py-3 font-semibold text-slate-900">Recent cases</h3>
            {recent.length === 0 ? (
              <p className="px-5 py-4 text-sm text-slate-500">No PawSaathi cases assigned yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recent.map((i) => {
                  const a = i.analysis?.status === "done" ? i.analysis : null;
                  const stage = i.treatment?.at(-1)?.stage;
                  return (
                    <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                      <span className="text-xl" aria-hidden>{a ? SPECIES_ICON[a.species] : "❔"}</span>
                      <Link href={`/track/${i.code}`} className="font-medium text-teal-700 underline">{i.code}</Link>
                      <span className="text-slate-600">{a ? SPECIES_LABEL[a.species] : "Animal unclear"}</span>
                      <StatusBadge status={i.status} />
                      {stage && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-800">{TREATMENT_LABEL[stage]}</span>}
                      <span className="ml-auto text-xs text-slate-500">{timeAgo(i.createdAt, data.now)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200">
            {[
              { icon: Stethoscope, label: "Vets on duty", value: org.vetsOnDuty },
              { icon: BedDouble, label: "Beds", value: org.beds },
              { icon: Timer, label: "Average response", value: `${org.avgResponseMin} min` },
              { icon: Clock, label: "Active cases now", value: `${active} of ${org.capacity}` },
            ].map((f) => (
              <div key={f.label} className="bg-white p-4">
                <f.icon className="h-4 w-4 text-slate-400" />
                <p className="tabular mt-2 text-xl font-semibold text-slate-900">{f.value}</p>
                <p className="text-xs text-slate-500">{f.label}</p>
              </div>
            ))}
          </section>
          <section>
            <h3 className="mb-2 text-sm font-semibold text-slate-900">Location</h3>
            <PartnersMap orgs={[org]} className="h-56" />
          </section>
          <p className="text-xs text-slate-500">All partner details on PawSaathi are simulated for the hackathon demo.</p>
        </aside>
      </div>
    </AppShell>
  );
}
