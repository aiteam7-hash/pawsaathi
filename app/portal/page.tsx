"use client";
import Link from "next/link";
import type { Org } from "@/lib/schemas";
import type { IncidentView } from "@/lib/view";
import { activeFor, ORG_TYPE } from "../partners/shared";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { RequireRole, useMe } from "../account";
import { AppShell, usePoll } from "../ui";

export default function PortalPicker() {
  return <RequireRole roles={["admin", "org"]} as="org"><Picker /></RequireRole>;
}

function Picker() {
  const { me } = useMe();
  const router = useRouter();
  useEffect(() => { if (me?.role === "org") router.replace(`/portal/${me.org!.id}`); }, [me, router]);
  const { data, error } = usePoll<{ incidents: IncidentView[]; orgs: Org[] }>("/api/incidents", 30_000);
  return (
    <AppShell active="/portal" title="Partner portal" subtitle="For hospitals, rescue groups, shelters and wildlife responders">
      <div className="mx-auto max-w-3xl">
        <h2 className="text-xl font-semibold text-slate-900">Open an organisation&apos;s dashboard</h2>
        <p className="mt-1 text-sm text-slate-600">As an admin you can open any partner&apos;s dashboard to see (and act on) its incoming requests, active rescues and treatment ward.</p>
        {error && !data && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
        <ul className="mt-5 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {!data ? [0, 1, 2].map((i) => <li key={i} className="h-16 animate-pulse bg-slate-100" />) : data.orgs.map((o) => {
            const waiting = data.incidents.filter((i) => i.requests.some((r) => r.orgId === o.id && r.status === "sent")).length;
            const active = activeFor(o.id, data.incidents).length;
            return (
              <li key={o.id}>
                <Link href={`/portal/${o.id}`} className="flex items-center gap-4 px-4 py-3 transition hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-900">{o.name}</span>
                    <span className="block text-xs text-slate-500">{ORG_TYPE[o.type]} in {o.area}</span>
                  </span>
                  {waiting > 0 && <span className="tabular rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">{waiting} waiting</span>}
                  <span className="tabular hidden text-xs text-slate-500 sm:inline">{active} active</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </AppShell>
  );
}
