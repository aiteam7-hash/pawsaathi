"use client";
import "lenis/dist/lenis.css";
import Lenis from "lenis";
import { Camera, Mic } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Org } from "@/lib/schemas";
import type { IncidentView } from "@/lib/view";
import { OPEN } from "@/lib/workflow";
import { AccountMenu } from "./account";
import { GalaxyHero } from "./hero/galaxy/GalaxyHero";
import { Brand, LevelBadge, SPECIES_ICON, STATUS_TEXT, timeAgo, usePoll } from "./ui";

const TYPE_LABEL: Record<Org["type"], string> = { ngo: "Rescue group", shelter: "Shelter", vet: "Animal hospital", wildlife: "Wildlife responders" };

const NAV = [
  { href: "/partners", label: "Partners" },
  { href: "/me", label: "My reports" },
  { href: "/signin?as=org", label: "For rescue teams" },
];

// One orchestrated load sequence for the hero text; nothing else on the page animates on load.
const rise = (i: number) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.25 + i * 0.12, duration: 0.7, ease: [0.22, 1, 0.36, 1] as const } });

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const reduce = useReducedMotion();
  const { data, at: now } = usePoll<{ incidents: IncidentView[]; orgs: Org[] }>("/api/incidents?view=public", 30_000);

  // smooth scrolling on the landing page only (the app screens keep native scroll)
  useEffect(() => {
    if (reduce) return;
    const lenis = new Lenis({ autoRaf: true });
    return () => lenis.destroy();
  }, [reduce]);

  const urgent = useMemo(() => (data?.incidents ?? []).filter((i) => !i.duplicateOf && OPEN.includes(i.status)).slice(0, 5), [data]);

  return (
    <div className="flex-1 bg-[#f3f5f8]">
      <section className="relative isolate flex min-h-[100svh] flex-col overflow-hidden bg-[#060a12] text-white">
        <GalaxyHero />
        <nav className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-5" aria-label="Main">
          <Brand dark />
          <div className="flex items-center gap-6">
            <div className="hidden items-center gap-6 text-sm text-slate-300 md:flex">
              {NAV.map((n) => <Link key={n.href} href={n.href} className="transition hover:text-white">{n.label}</Link>)}
            </div>
            <AccountMenu dark />
          </div>
        </nav>

        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 pb-20">
          <div className="max-w-xl">
            <motion.h1 {...rise(0)} className="font-display text-6xl leading-[0.95] sm:text-8xl">Found an animal that needs help?</motion.h1>
            <motion.p {...rise(1)} className="mt-6 max-w-md text-lg leading-relaxed text-slate-300">
              Take one photo and say what happened. The nearest team that can handle it gets the case in seconds, and you can follow every step until the animal is safe.
            </motion.p>
            <motion.div {...rise(2)} className="mt-9 flex flex-col gap-4">
              <div className="flex flex-col gap-3 sm:flex-row">
                <Link href="/report" className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-teal-500 px-7 py-4 text-lg font-semibold text-[#03201d] transition hover:bg-teal-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-300">
                  <Camera className="h-5 w-5" /> Report an animal
                </Link>
                <Link href="/voice" className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-white/5 px-6 py-4 text-lg font-semibold text-white backdrop-blur transition hover:bg-white/15">
                  <Mic className="h-5 w-5" /> Speak in your language
                </Link>
              </div>
              <form className="flex" onSubmit={(e) => { e.preventDefault(); if (code.trim()) router.push(`/track/${encodeURIComponent(code.trim().toUpperCase())}`); }}>
                <label htmlFor="track-code" className="sr-only">Case code</label>
                <input id="track-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Case code, e.g. PS-1001"
                  className="w-44 rounded-l-full border border-white/15 bg-white/5 px-4 py-3 text-sm text-white placeholder:text-slate-400 backdrop-blur focus:border-teal-300 focus:outline-none" autoComplete="off" spellCheck={false} autoCapitalize="characters" />
                <button className="whitespace-nowrap rounded-r-full border border-l-0 border-white/15 bg-white/10 px-4 text-sm font-medium backdrop-blur transition hover:bg-white/20">Track a report</button>
              </form>
            </motion.div>
            <motion.p {...rise(3)} className="mt-6 text-sm text-slate-400">No sign-up needed in an emergency. Speak or type in 11 Indian languages.</motion.p>
          </div>
        </div>
        <p className="pb-4 text-center text-[11px] text-slate-400">Star field rendered live on your GPU with vgpu. Move your pointer over it.</p>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20" aria-labelledby="now">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="now" className="text-2xl font-semibold tracking-tight text-slate-900">Right now in Bengaluru</h2>
          <Link href="/dashboard" className="text-sm font-medium text-teal-700 hover:underline">Open the command centre</Link>
        </div>
        <ul className="mt-6 divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {!data && [0, 1, 2].map((i) => <li key={i} className="h-16 animate-pulse bg-slate-50" />)}
          {data && urgent.length === 0 && <li className="p-5 text-sm text-slate-500">No open cases. Every reported animal has been helped.</li>}
          {urgent.map((i) => {
            const a = i.analysis?.status === "done" ? i.analysis : null;
            return (
              <li key={i.id}>
                <Link href={`/track/${i.code}`} className="flex items-center gap-4 px-5 py-4 transition hover:bg-slate-50">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-xl" aria-hidden>{a ? SPECIES_ICON[a.species] : "❔"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-slate-900">{i.report.description || "Photo report"}</span>
                    <span className="block truncate text-sm text-slate-500">{i.report.locationText || "Located by GPS"}</span>
                  </span>
                  <span className="hidden text-sm text-slate-600 sm:block">{STATUS_TEXT[i.status].short}</span>
                  <LevelBadge level={i.triage.level} />
                  <span className="tabular hidden w-24 text-right text-xs text-slate-500 md:block">{timeAgo(i.createdAt, now || undefined)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="border-y border-slate-200 bg-white" aria-labelledby="after">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 md:grid-cols-[1fr_1.4fr]">
          <div>
            <h2 id="after" className="font-display text-5xl leading-tight text-slate-900">What happens after you report</h2>
            <p className="mt-4 max-w-sm text-slate-600">Most reports reach a rescue team within a minute. You don&apos;t need to call anyone or know who to call.</p>
          </div>
          <ol className="space-y-7">
            {[
              ["You send one photo and one line", "Your location is taken from the phone. Add an address or PIN code and we check that it matches."],
              ["AI reads the photo", "It spots the animal and visible danger signs like bleeding or a busy road, and says where it saw each one. It never diagnoses."],
              ["The right team is alerted", "Critical cases go straight to the nearest team that can handle that animal: snake handlers for snakes, a large-animal crew for cattle, an ambulance for a road accident."],
              ["The team confirms", "Nobody is told help is coming until a team actually accepts. If they can't, the coordinator sends it to the next team."],
              ["Treatment updates reach you", "Admitted, X-ray, surgery, recovering, discharged: each step appears on your tracking page as it happens."],
            ].map(([t, d], i) => (
              <li key={t} className="grid grid-cols-[2.25rem_1fr] gap-4">
                <span className="tabular grid h-9 w-9 place-items-center rounded-full border border-slate-300 text-sm font-semibold text-slate-700">{i + 1}</span>
                <div>
                  <h3 className="font-semibold text-slate-900">{t}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">{d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20" aria-labelledby="partners">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="partners" className="text-2xl font-semibold tracking-tight text-slate-900">Who answers the call</h2>
          <Link href="/partners" className="text-sm font-medium text-teal-700 hover:underline">See all partners</Link>
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          {(data?.orgs ?? []).map((o) => (
            <Link key={o.id} href={`/partners/${o.id}`} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm transition hover:border-teal-600">
              <span className="font-medium text-slate-900">{o.name.replace(" (demo)", "")}</span>
              <span className="ml-2 text-slate-500">{TYPE_LABEL[o.type]}, {o.area}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-20" aria-labelledby="join">
        <div className="relative overflow-hidden rounded-3xl bg-[#0b1220] p-8 text-white sm:p-12">
          <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-teal-500/25 blur-3xl" />
          <div className="relative grid gap-8 md:grid-cols-[1.3fr_1fr] md:items-end">
            <div>
              <p className="text-sm font-medium text-teal-300">For NGOs, shelters, vets and wildlife teams</p>
              <h2 id="join" className="font-display mt-2 text-4xl leading-tight sm:text-5xl">Get the cases your team is built for.</h2>
              <p className="mt-4 max-w-lg text-slate-300">Register once with Google, tell us your teams, facilities and the treatment you can give. Our AI reads every report and routes it by species, injury and distance. Good work raises your rescue score, and a higher score brings more requests.</p>
            </div>
            <div className="space-y-3">
              <Link href="/signin?as=org" className="flex items-center justify-center gap-2 rounded-full bg-teal-500 px-6 py-3.5 font-semibold text-[#03201d] transition hover:bg-teal-400">Register your organisation</Link>
              <p className="text-center text-xs text-slate-400">Every organisation is verified before it receives requests.</p>
            </div>
          </div>
        </div>
      </section>

      <footer className="bg-[#060a12] text-slate-400">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-12 md:flex-row md:items-start md:justify-between">
          <div className="max-w-sm">
            <Brand dark />
            <p className="mt-3 text-xs leading-relaxed">Partners marked (demo) are simulated. AI readings are suggestions, never veterinary diagnoses.</p>
          </div>
          <nav className="grid grid-cols-2 gap-x-10 gap-y-2 text-sm" aria-label="Footer">
            {[{ href: "/report", label: "Report an animal" }, { href: "/voice", label: "Voice rescue line" }, ...NAV, { href: "/evals", label: "AI scoreboard" }, { href: "/responsible-ai", label: "Responsible AI" }].map((n) => <Link key={n.href} href={n.href} className="hover:text-white">{n.label}</Link>)}
          </nav>
        </div>
      </footer>
    </div>
  );
}
