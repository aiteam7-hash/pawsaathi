"use client";
import "lenis/dist/lenis.css";
import Lenis from "lenis";
import { ArrowRight, AudioLines, BellRing, Camera, Copy, Gauge, HandHeart, Languages, Radar, ScanEye, ShieldCheck, Siren } from "lucide-react";
import { motion, useReducedMotion, useScroll, useSpring } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Org } from "@/lib/schemas";
import type { IncidentView } from "@/lib/view";
import { CityHero } from "./hero/CityHero";
import { BlurText, Brand, btn, LiveDot, NumberTicker, usePoll } from "./ui";

const OPEN = ["new", "request_sent", "accepted", "en_route", "on_site"];

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const reduce = useReducedMotion();
  const { data } = usePoll<{ incidents: IncidentView[]; orgs: Org[] }>("/api/incidents", 30_000);

  // smooth scrolling on the landing page only (the app screens keep native scroll)
  useEffect(() => {
    if (reduce) return;
    const lenis = new Lenis({ autoRaf: true });
    return () => lenis.destroy();
  }, [reduce]);

  const stats = useMemo(() => {
    const open = data?.incidents.filter((i) => !i.duplicateOf && OPEN.includes(i.status)) ?? [];
    return { open: open.length, critical: open.filter((i) => i.triage.level === "critical").length, orgs: data?.orgs.length ?? 0 };
  }, [data]);

  return (
    <div className="flex-1">
      {/* HERO: live vgpu city */}
      <section className="relative isolate flex min-h-[100svh] flex-col overflow-hidden bg-[#020c0e] text-white">
        <CityHero />
        <nav className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
          <Brand dark />
          <div className="flex items-center gap-2 text-sm">
            <Link href="/dashboard" className="rounded-full border border-white/20 bg-white/5 px-4 py-2 backdrop-blur transition hover:bg-white/15">For rescue teams</Link>
          </div>
        </nav>

        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 pb-16">
          <p className="mb-5 inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-teal-100 backdrop-blur">
            <LiveDot /> {stats.critical > 0 ? `${stats.critical} critical cases need help right now` : "Live rescue network · Bengaluru pilot"}
          </p>
          <h1 className="max-w-3xl text-5xl font-extrabold leading-[1.02] sm:text-7xl">
            <BlurText text="Found an animal that needs help?" />
          </h1>
          <motion.p className="mt-5 max-w-xl text-lg text-teal-50/80" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7 }}>
            Snap a photo and say what you see. AI reads the scene, clear rules rank the urgency, and the rescue team best placed to help gets the case. It takes about a minute, with no sign-up.
          </motion.p>
          <motion.div className="mt-8 flex flex-col gap-3 sm:flex-row" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.85 }}>
            <Link href="/report" className={`${btn.primary} bg-teal-500 px-7 py-4 text-lg text-[#02201f] hover:bg-teal-400`}>
              <Camera className="h-5 w-5" /> Report an animal
            </Link>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) router.push(`/track/${encodeURIComponent(code.trim().toUpperCase())}`); }}>
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Track a case: PS-1001" aria-label="Case code"
                className="min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-white placeholder:text-white/50 backdrop-blur focus:border-teal-300 focus:outline-none sm:w-56" />
              <button className="rounded-xl border border-white/20 bg-white/10 px-4 font-medium backdrop-blur transition hover:bg-white/20">Track</button>
            </form>
          </motion.div>

          <motion.dl className="mt-14 grid max-w-2xl grid-cols-3 gap-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1 }}>
            {[
              { n: stats.open, label: "open cases" },
              { n: stats.critical, label: "critical right now" },
              { n: stats.orgs, label: "rescue groups (simulated)" },
            ].map((s) => (
              <div key={s.label} className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-md">
                <dd className="font-display text-3xl font-bold sm:text-4xl"><NumberTicker value={s.n} /></dd>
                <dt className="mt-1 text-xs text-teal-50/70">{s.label}</dt>
              </div>
            ))}
          </motion.dl>
        </div>
        <p className="pb-4 text-center text-[11px] text-white/40">Live WebGPU scene rendered with vgpu</p>
      </section>

      <HowItWorks />
      <Features />

      <section className="mx-auto max-w-6xl px-5 py-20 text-center">
        <h2 className="font-display text-4xl font-bold">Every minute matters.</h2>
        <p className="mx-auto mt-3 max-w-lg text-stone-600">Report in a minute. Rescuers see it ranked, explained and ready to accept.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/report" className={`${btn.primary} px-7 py-4 text-lg`}><Camera className="h-5 w-5" /> Report an animal</Link>
          <Link href="/dashboard" className={`${btn.secondary} px-6 py-4 text-base`}>Open rescue dashboard <ArrowRight className="h-4 w-4" /></Link>
        </div>
        <p className="mx-auto mt-12 max-w-xl text-[11px] leading-relaxed text-stone-500">
          Hackathon prototype. The rescue organisations and their responses are simulated. AI assessments are suggestions, not veterinary diagnoses.
        </p>
      </section>
    </div>
  );
}

const STEPS = [
  { icon: Camera, title: "Snap & say", text: "Photo, a few words or voice in English, हिन्दी or ಕನ್ನಡ, plus your location. Saved instantly." },
  { icon: ScanEye, title: "AI reads the scene", text: "Species, injuries, danger signs, each with its evidence. Then up to 3 one-tap questions for what it can't see." },
  { icon: Gauge, title: "Rules rank urgency", text: "Fixed, explainable rules set the priority, not the AI. Missing information never counts as safe." },
  { icon: HandHeart, title: "Rescuers confirm", text: "The best-matched team gets a structured request, accepts it, and you follow every step live." },
];

function HowItWorks() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 80%", "end 60%"] });
  const line = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  return (
    <section className="mx-auto max-w-6xl px-5 py-24">
      <p className="text-sm font-semibold uppercase tracking-widest text-teal-700">How it works</p>
      <h2 className="mt-2 max-w-2xl font-display text-4xl font-bold sm:text-5xl">From a panicked photo to a confirmed rescue.</h2>
      <div ref={ref} className="relative mt-14 grid gap-8 md:grid-cols-4">
        <div className="absolute left-0 right-0 top-7 hidden h-0.5 bg-stone-200 md:block">
          <motion.div className="h-full origin-left bg-teal-600" style={{ scaleX: line }} />
        </div>
        {STEPS.map((s, i) => (
          <motion.div key={s.title} className="relative" initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }} transition={{ delay: i * 0.12, duration: 0.5 }}>
            <span className="relative z-10 grid h-14 w-14 place-items-center rounded-2xl bg-teal-700 text-white shadow-lg shadow-teal-900/20"><s.icon className="h-6 w-6" /></span>
            <p className="mt-4 text-xs font-semibold text-teal-700">Step {i + 1}</p>
            <h3 className="mt-1 text-lg font-semibold">{s.title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-stone-600">{s.text}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

const FEATURES = [
  { icon: ScanEye, title: "Reads the photo", text: "Claude vision spots the animal and visible danger signs, and tags each with where it saw it.", span: "md:col-span-2", tone: "bg-[#05272a] text-white" },
  { icon: AudioLines, title: "Speak instead of type", text: "Voice reporting in English, Hindi and Kannada.", span: "", tone: "bg-white" },
  { icon: Copy, title: "Spots duplicates", text: "Five people reporting the same dog becomes one case with 5 reports. A human confirms the link.", span: "", tone: "bg-white" },
  { icon: Siren, title: "Never buries a critical case", text: "Unclear reports rank above medium. Linked cases keep their most urgent level.", span: "", tone: "bg-white" },
  { icon: BellRing, title: "Escalates silence", text: "If a rescue group doesn't answer in 10 minutes, the case is flagged for the next one.", span: "", tone: "bg-white" },
  { icon: Radar, title: "Matches the right team", text: "Snake handlers for snakes, large-animal teams for cattle, ambulances for critical cases, weighted by distance and current load.", span: "md:col-span-2", tone: "bg-teal-700 text-white" },
  { icon: Languages, title: "Built for the street", text: "No sign-up, big tap targets, works on a cheap phone and spotty data.", span: "md:col-span-2", tone: "bg-white" },
  { icon: ShieldCheck, title: "Humans decide", text: "AI suggests. People confirm, override with a reason, and every step is logged.", span: "md:col-span-2", tone: "bg-white" },
];

function Features() {
  return (
    <section className="bg-[#efe9df] py-24">
      <div className="mx-auto max-w-6xl px-5">
        <p className="text-sm font-semibold uppercase tracking-widest text-teal-700">Why it works</p>
        <h2 className="mt-2 max-w-2xl font-display text-4xl font-bold sm:text-5xl">Built for the overloaded rescuer, too.</h2>
        <div className="mt-12 grid gap-4 md:grid-cols-4">
          {FEATURES.map((f, i) => (
            <motion.article key={f.title} className={`group rounded-3xl border border-black/5 p-6 shadow-sm ${f.span} ${f.tone}`}
              initial={{ opacity: 0, y: 20, scale: 0.98 }} whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ once: true, margin: "-60px" }}
              transition={{ delay: (i % 4) * 0.08, duration: 0.5 }} whileHover={{ y: -4 }}>
              <f.icon className="h-7 w-7 opacity-90 transition group-hover:scale-110" />
              <h3 className="mt-6 text-lg font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm leading-relaxed opacity-75">{f.text}</p>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}
