"use client";
import { AlertTriangle, Building2, Camera, Check, ClipboardList, LayoutDashboard, MessageCircle, PlusCircle, ShieldCheck, Sparkles, Stethoscope, Type, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { motion, useInView, useSpring, useTransform } from "motion/react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Analysis, IncidentEvent, Level, Species, Status, TreatmentStage, TreatmentUpdate } from "@/lib/schemas";
import { LEVEL_LABEL } from "@/lib/triage";
import { AccountMenu, useMe } from "./account";

export const SPECIES_ICON: Record<Species, string> = { dog: "🐕", cat: "🐈", cattle: "🐄", bird: "🐦", monkey: "🐒", snake: "🐍", other_wildlife: "🦔", other: "🐾", unknown: "❔" };
export const SPECIES_LABEL: Record<Species, string> = { dog: "Dog", cat: "Cat", cattle: "Cow / cattle", bird: "Bird", monkey: "Monkey", snake: "Snake", other_wildlife: "Wild animal", other: "Other animal", unknown: "Unclear" };

/** Brand mark: a map pin holding a paw. */
export function Logo({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path d="M16 2C9.4 2 4.5 7 4.5 13.3 4.5 21.6 16 30 16 30s11.5-8.4 11.5-16.7C27.5 7 22.6 2 16 2z" fill="#0f766e" />
      <g fill="#fff">
        <ellipse cx="16" cy="16.6" rx="4.2" ry="3.4" />
        <circle cx="10.9" cy="12.2" r="1.7" /><circle cx="14" cy="9.4" r="1.8" />
        <circle cx="18" cy="9.4" r="1.8" /><circle cx="21.1" cy="12.2" r="1.7" />
      </g>
    </svg>
  );
}

export function Brand({ dark }: { dark?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 text-[17px] font-semibold tracking-tight ${dark ? "text-white" : "text-slate-900"}`}>
      <Logo /> PawSaathi
    </span>
  );
}

const LEVEL_STYLE: Record<Level, string> = {
  critical: "bg-red-600 text-white",
  high: "bg-orange-700 text-white", // orange-500 with white text fails AA contrast
  needs_info: "bg-violet-600 text-white",
  medium: "bg-amber-300 text-amber-950",
  low: "bg-emerald-100 text-emerald-900",
};
export const LEVEL_DOT: Record<Level, string> = { critical: "#dc2626", high: "#f97316", needs_info: "#7c3aed", medium: "#f59e0b", low: "#10b981" };
export const LEVEL_RGB: Record<Level, [number, number, number]> = { critical: [220, 38, 38], high: [249, 115, 22], needs_info: [124, 58, 237], medium: [245, 158, 11], low: [16, 185, 129] };

/** Re-animates (a small pop) whenever the level changes, so a change is noticed. */
export function LevelBadge({ level, big }: { level: Level; big?: boolean }) {
  return (
    <motion.span
      key={level}
      initial={{ scale: 0.7, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 500, damping: 18 }}
      className={`inline-flex items-center rounded-full font-semibold uppercase tracking-wide ${big ? "px-3 py-1 text-sm" : "px-2 py-0.5 text-[11px]"} ${LEVEL_STYLE[level]}`}
    >
      {LEVEL_LABEL[level]}
    </motion.span>
  );
}

// Three states kept distinct, as the brief asks: recommended ≠ request sent ≠ confirmed.
export const STATUS_TEXT: Record<Status, { short: string; long: string; tone: string }> = {
  new: { short: "Reported", long: "Report received. No rescue requested yet.", tone: "bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600" },
  request_sent: { short: "Request sent", long: "Request sent. Waiting for an organisation to confirm.", tone: "bg-sky-50 text-sky-900 border-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:border-sky-700" },
  accepted: { short: "Confirmed", long: "Confirmed: a rescue organisation is responding.", tone: "bg-teal-50 text-teal-900 border-teal-400 dark:bg-teal-950 dark:text-teal-200 dark:border-teal-700" },
  en_route: { short: "On the way", long: "Confirmed: rescuers are on the way.", tone: "bg-teal-50 text-teal-900 border-teal-400 dark:bg-teal-950 dark:text-teal-200 dark:border-teal-700" },
  on_site: { short: "On site", long: "Rescuers have reached the animal.", tone: "bg-teal-50 text-teal-900 border-teal-400 dark:bg-teal-950 dark:text-teal-200 dark:border-teal-700" },
  in_treatment: { short: "In treatment", long: "Admitted for treatment at the hospital.", tone: "bg-indigo-50 text-indigo-900 border-indigo-300 dark:bg-indigo-950 dark:text-indigo-200 dark:border-indigo-700" },
  resolved: { short: "Resolved", long: "Rescue completed.", tone: "bg-emerald-50 text-emerald-900 border-emerald-400 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-700" },
  cannot_locate: { short: "Not found", long: "Rescuers could not find the animal.", tone: "bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600" },
  closed: { short: "Closed", long: "This case was closed.", tone: "bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600" },
};

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_TEXT[status].tone}`}>{STATUS_TEXT[status].short}</span>;
}

/** The rescue journey as a stepper; the current step pulses. */
const STEPS: { label: string; reached: Status[] }[] = [
  { label: "Reported", reached: ["new", "request_sent", "accepted", "en_route", "on_site", "in_treatment", "resolved"] },
  { label: "Request sent", reached: ["request_sent", "accepted", "en_route", "on_site", "in_treatment", "resolved"] },
  { label: "Confirmed", reached: ["accepted", "en_route", "on_site", "in_treatment", "resolved"] },
  { label: "Rescue", reached: ["en_route", "on_site", "in_treatment", "resolved"] },
  { label: "Treatment", reached: ["in_treatment", "resolved"] },
  { label: "Resolved", reached: ["resolved"] },
];

export const TREATMENT_LABEL: Record<TreatmentStage, string> = { admitted: "Admitted", diagnostics: "Diagnostics", surgery: "Surgery", recovering: "Recovering", discharged: "Discharged" };
const STAGE_ORDER: TreatmentStage[] = ["admitted", "diagnostics", "surgery", "recovering", "discharged"];

/** Hospital stages as a horizontal track; each reached stage shows when and the note. */
export function TreatmentTrack({ updates, now }: { updates: TreatmentUpdate[]; now?: number }) {
  const latest = new Map(updates.map((u) => [u.stage, u]));
  const reachedIdx = Math.max(...updates.map((u) => STAGE_ORDER.indexOf(u.stage)), -1);
  return (
    <ol className="grid grid-cols-5 gap-1.5" aria-label="Treatment progress">
      {STAGE_ORDER.map((st, i) => {
        const u = latest.get(st);
        const done = i <= reachedIdx;
        return (
          <li key={st} className="min-w-0">
            <div className={`h-1.5 rounded-full ${done ? (i === reachedIdx && st !== "discharged" ? "bg-indigo-500" : "bg-indigo-300") : "bg-slate-200"}`} />
            <p className={`mt-1.5 text-[11px] font-medium ${done ? "text-slate-900" : "text-slate-500"}`}>{TREATMENT_LABEL[st]}</p>
            {u && <p className="tabular text-[10px] text-slate-500">{timeAgo(u.at, now)}</p>}
            {u?.note && <p className="mt-0.5 line-clamp-2 text-[10px] text-slate-600">{u.note}</p>}
          </li>
        );
      })}
    </ol>
  );
}

/** "4 min", "1 h 12 min": for response times. */
export function fmtDuration(ms: number) {
  const m = Math.max(0, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

type Role = "admin" | "org" | "user" | "guest";
const NAV: { href: string; label: string; icon: LucideIcon; roles: Role[] }[] = [
  { href: "/admin", label: "Admin panel", icon: ShieldCheck, roles: ["admin"] },
  { href: "/dashboard", label: "Command centre", icon: LayoutDashboard, roles: ["admin"] },
  { href: "/portal", label: "Partner portal", icon: Stethoscope, roles: ["admin", "org"] },
  { href: "/partners", label: "Partners", icon: Building2, roles: ["admin", "org", "user", "guest"] },
  { href: "/me", label: "My reports", icon: ClipboardList, roles: ["user", "guest"] },
  { href: "/report", label: "Report an animal", icon: PlusCircle, roles: ["admin", "org", "user", "guest"] },
];

/** Shared frame for every signed-in style screen: a quiet sidebar, a title bar, then the work. */
export function AppShell({ active, title, subtitle, actions, children }: { active: string; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const { me } = useMe();
  const role: Role = me?.role ?? "guest";
  const nav = NAV.filter((n) => n.roles.includes(role)).map((n) => (n.href === "/portal" && me?.role === "org" ? { ...n, href: `/portal/${me.org!.id}`, label: "My organisation" } : n));
  return (
    <div className="flex min-h-screen flex-1">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-white/5 bg-[#0b1220] px-3 py-5 text-slate-300 lg:flex">
        <Link href="/" className="px-2"><Brand dark /></Link>
        <nav className="mt-8 space-y-0.5" aria-label="Main">
          {nav.map((n) => {
            const on = active === n.href || (n.href.startsWith("/portal") && active === "/portal");
            return (
              <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined}
                className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition ${on ? "bg-white/10 font-medium text-white" : "hover:bg-white/5 hover:text-white"}`}>
                <n.icon className="h-4 w-4" /> {n.label}
              </Link>
            );
          })}
        </nav>
        <p className="mt-auto px-2 text-[11px] leading-relaxed text-slate-500">Demo partners are marked (demo). AI readings are suggestions, never diagnoses.</p>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-[900] border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="flex flex-wrap items-center gap-3 px-5 py-3">
            <Link href="/" className="lg:hidden" aria-label="PawSaathi home"><Logo /></Link>
            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-semibold text-slate-900">{title}</h1>
              {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">{actions}<AccountMenu /></div>
          </div>
          <nav className="flex gap-1 overflow-x-auto border-t border-slate-100 px-3 py-1.5 lg:hidden" aria-label="Main">
            {nav.map((n) => <Link key={n.href} href={n.href} aria-current={active === n.href ? "page" : undefined} className={`inline-flex min-h-10 shrink-0 items-center rounded-md px-3 text-sm ${active === n.href ? "bg-slate-900 text-white" : "text-slate-600"}`}>{n.label}</Link>)}
          </nav>
        </header>
        <main className="flex-1 p-5">{children}</main>
      </div>
    </div>
  );
}
export function StatusStepper({ status }: { status: Status }) {
  const current = STEPS.findLastIndex((s) => s.reached.includes(status));
  return (
    <ol className="flex items-start" aria-label="Rescue progress">
      {STEPS.map((s, i) => {
        const done = i <= current;
        return (
          <li key={s.label} className="relative flex min-w-0 flex-1 flex-col items-center px-0.5 text-center" aria-current={i === current ? "step" : undefined}>
            {i > 0 && (
              <span className="absolute right-1/2 top-3 h-0.5 w-full -translate-y-1/2 bg-slate-200">
                <motion.span className="block h-full origin-left bg-teal-600" initial={{ scaleX: 0 }} animate={{ scaleX: done ? 1 : 0 }} transition={{ duration: 0.5, delay: i * 0.08 }} />
              </span>
            )}
            <span className={`relative z-10 grid h-6 w-6 place-items-center rounded-full border-2 ${done ? "border-teal-600 bg-teal-600 text-white" : "border-slate-300 bg-white"}`}>
              {i === current && current < STEPS.length - 1 && <span className="animate-ping-soft absolute inset-0 rounded-full bg-teal-500" />}
              {done && <Check className="relative h-3.5 w-3.5" strokeWidth={3} />}
            </span>
            {/* on phones only the current step is named, so labels never collide */}
            <span className={`mt-1.5 text-[11px] leading-tight ${i === current ? "block" : "hidden sm:block"} ${done ? "font-semibold text-slate-900" : "text-slate-500"}`}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function LiveDot({ color = "bg-red-500" }: { color?: string }) {
  return (
    <span className="relative inline-flex h-2.5 w-2.5">
      <span className={`animate-ping-soft absolute inset-0 rounded-full ${color}`} />
      <span className={`relative h-2.5 w-2.5 rounded-full ${color}`} />
    </span>
  );
}

/** Counts up to `value` when it scrolls into view, and springs to new values. */
export function NumberTicker({ value, className = "" }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const spring = useSpring(0, { stiffness: 80, damping: 20 });
  const text = useTransform(spring, (v) => Math.round(v).toString());
  useEffect(() => {
    if (inView) spring.set(value);
  }, [inView, value, spring]);
  return <motion.span ref={ref} className={`tabular-nums ${className}`}>{text}</motion.span>;
}

/** Headline that blurs in word by word. */
export function BlurText({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span className={className} aria-label={text}>
      {text.split(" ").map((w, i) => (
        <motion.span key={i} aria-hidden className="inline-block whitespace-pre"
          initial={{ opacity: 0, filter: "blur(10px)", y: 12 }} animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
          transition={{ duration: 0.6, delay: 0.15 + i * 0.08, ease: [0.22, 1, 0.36, 1] }}>
          {w}{" "}
        </motion.span>
      ))}
    </span>
  );
}

export function timeAgo(iso: string, now = Date.now()) {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ${m % 60} min ago` : `${Math.floor(h / 24)} d ago`;
}

export function Card({ title, aside, children, className = "" }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0c1a1d] ${className}`}>
      {(title || aside) && (
        <div className="mb-3 flex items-start justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export const btn = {
  primary: "inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 font-semibold text-white shadow-sm shadow-teal-900/20 transition active:scale-[0.98] hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-600 disabled:shadow-none disabled:pointer-events-none",
  secondary: "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 transition active:scale-[0.98] hover:bg-slate-50 disabled:opacity-50 disabled:pointer-events-none dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:hover:bg-white/10",
  danger: "inline-flex items-center justify-center gap-2 rounded-xl border border-red-300 bg-white px-3 py-2 text-sm font-medium text-red-700 transition active:scale-[0.98] hover:bg-red-50 disabled:opacity-50 disabled:pointer-events-none dark:border-red-800 dark:bg-transparent dark:text-red-300",
};

const SOURCE_TAG = { photo: [Camera, "photo"], text: [Type, "description"], answer: [MessageCircle, "reporter"] } as const;
export function SourceTag({ source }: { source: keyof typeof SOURCE_TAG }) {
  const [Icon, label] = SOURCE_TAG[source];
  return <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300"><Icon className="h-3 w-3" />{label}</span>;
}

/** The AI reading, always labelled as a suggestion. */
export function AiCard({ analysis, children }: { analysis: Analysis | null; children?: ReactNode }) {
  if (!analysis) return <Card title="AI assessment"><p className="text-sm text-slate-600">Not analysed yet.</p></Card>;
  if (analysis.status === "failed")
    return (
      <Card title="AI assessment">
        <p className="flex gap-2 text-sm text-slate-700 dark:text-slate-300"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" /> {analysis.error}. The report is saved and has gone to <b>manual review</b>.</p>
        {children}
      </Card>
    );
  return (
    <Card
      title={<span className="inline-flex items-center gap-1.5"><Sparkles className="h-4 w-4 text-teal-600" /> AI assessment <span className="font-normal text-slate-500">· suggestion, not confirmed</span></span>}
      aside={analysis.source === "demo-rules" ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">DEMO MODE: keyword rules</span> : <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-200">AI · {analysis.confidence} confidence</span>}
    >
      <div className="flex items-center gap-3">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-slate-100 text-3xl dark:bg-white/10" aria-hidden>{SPECIES_ICON[analysis.species]}</span>
        <div>
          <p className="font-semibold">Likely: {SPECIES_LABEL[analysis.species]}</p>
          <p className="text-sm capitalize text-slate-600 dark:text-slate-400">Situation: {analysis.incidentType.replace("_", " ")}</p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-slate-800 dark:text-slate-200">{analysis.summary}</p>
      {analysis.missingInformation.length > 0 && (
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-400"><b>Still unknown:</b> {analysis.missingInformation.join(" · ")}</p>
      )}
      {children}
      <p className="mt-3 text-[11px] text-slate-500">AI suggestion based on the photo and description. Not a confirmed fact or a veterinary diagnosis.</p>
    </Card>
  );
}

export function Timeline({ events, now }: { events: IncidentEvent[]; now?: number }) {
  return (
    <ol className="space-y-3 border-l-2 border-slate-200 pl-4 dark:border-white/10">
      {[...events].reverse().map((e, i) => (
        <motion.li key={e.at + e.type + i} className="relative text-sm" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 6) * 0.03 }}>
          <span className="absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full bg-teal-600 ring-4 ring-white dark:ring-[#0c1a1d]" />
          <p className="text-slate-900 dark:text-slate-100"><b>{e.actor}</b>{e.note ? `: ${e.note}` : ` · ${e.type}`}</p>
          <p className="text-xs text-slate-500">{timeAgo(e.at, now)}</p>
        </motion.li>
      ))}
    </ol>
  );
}

/** Fetch JSON now and every `ms`; org updates are simulated elsewhere, so screens poll to show them. */
export function usePoll<T>(url: string, ms = 10_000) {
  const [state, setState] = useState<{ data?: T; error?: string; at: number }>({ at: 0 });
  const reload = useCallback(
    () =>
      fetch(url, { cache: "no-store" })
        .then(async (r) => {
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error ?? "Could not load");
          return d as T;
        })
        .then(
          (data) => setState({ data, at: Date.now() }),
          (e: Error) => setState((s) => ({ ...s, error: e.message === "Failed to fetch" ? "Can't reach the server. Retrying…" : e.message })),
        ),
    [url],
  );
  useEffect(() => {
    reload();
    const t = setInterval(reload, ms);
    return () => clearInterval(t);
  }, [reload, ms]);
  return { ...state, reload };
}

export async function postAction(id: string, body: object) {
  const res = await fetch(`/api/incidents/${id}/actions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}

// ---- AI evidence: the photo with what the model pointed at, drawn in.
type Finding = Extract<Analysis, { status: "done" }>["findings"][number];
const FINDING_TONE: Record<Finding["kind"], { ring: string; chip: string }> = {
  animal: { ring: "border-teal-300 shadow-[0_0_0_1px_rgba(20,184,166,0.5),0_0_24px_rgba(45,212,191,0.35)]", chip: "bg-teal-500 text-teal-950" },
  injury: { ring: "border-red-400 shadow-[0_0_0_1px_rgba(239,68,68,0.5),0_0_24px_rgba(239,68,68,0.4)]", chip: "bg-red-600 text-white" },
  hazard: { ring: "border-amber-300 shadow-[0_0_0_1px_rgba(245,158,11,0.5),0_0_24px_rgba(245,158,11,0.35)]", chip: "bg-amber-400 text-amber-950" },
  other: { ring: "border-white/80", chip: "bg-white text-slate-900" },
};

/** The reporter's photo with the AI's findings drawn on top: boxes trace in one after another. */
export function PhotoEvidence({ photo, analysis, className = "", delay = 0.2 }: { photo: string; analysis: Analysis | null; className?: string; delay?: number }) {
  const findings = analysis?.status === "done" ? (analysis.findings ?? []) : [];
  const boxed = findings.filter((f) => f.box);
  return (
    <figure className={`relative overflow-hidden rounded-xl bg-slate-900 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo} alt="Reporter's photo of the animal" className="block h-full w-full object-cover" />
      {boxed.map((f, i) => (
        <motion.div key={f.label + i} className={`absolute rounded-md border-2 ${FINDING_TONE[f.kind].ring}`}
          style={{ left: `${f.box!.x * 100}%`, top: `${f.box!.y * 100}%`, width: `${f.box!.w * 100}%`, height: `${f.box!.h * 100}%` }}
          initial={{ opacity: 0, scale: 1.15 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: delay + i * 0.35, type: "spring", stiffness: 260, damping: 22 }}>
          <span className={`absolute left-0 max-w-[14rem] truncate rounded px-1.5 py-0.5 text-[11px] font-semibold ${f.box!.y < 0.08 ? "top-1" : "-top-6"} ${FINDING_TONE[f.kind].chip}`}>{f.label}</span>
        </motion.div>
      ))}
      {findings.length > 0 && <figcaption className="sr-only">AI findings: {findings.map((f) => f.label).join("; ")}</figcaption>}
      {boxed.length > 0 && <span className="absolute bottom-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white/80">AI markings, approximate</span>}
    </figure>
  );
}

/** Findings as a compact list (for cases without a photo, or beside it). */
export function FindingList({ analysis }: { analysis: Analysis | null }) {
  const findings = analysis?.status === "done" ? (analysis.findings ?? []) : [];
  if (!findings.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="What the AI noticed">
      {findings.map((f, i) => <li key={i} className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${FINDING_TONE[f.kind].chip}`}>{f.label}</li>)}
    </ul>
  );
}

export const EQUIPMENT_LABEL: Record<string, string> = {
  stretcher: "Stretcher", muzzle: "Muzzle", blanket: "Blanket", gloves: "Thick gloves", catch_pole: "Catch pole", net: "Net",
  carrier_box: "Carrier box", snake_hook: "Snake hook", snake_bag: "Snake bag", rope: "Rope", ladder: "Ladder",
  crane_or_hoist: "Crane or hoist", scissors: "Scissors (for string)", first_aid_kit: "First-aid kit", torch: "Torch",
};

/** What the rescue team should bring and how to approach: logistics, never treatment. */
export function ResponderBrief({ analysis }: { analysis: Analysis | null }) {
  const b = analysis?.status === "done" ? analysis.responderBrief : undefined;
  if (!b) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-semibold text-slate-700">Team brief <span className="font-normal text-slate-500">(AI suggestion: {b.teamSize} {b.teamSize === 1 ? "person" : "people"})</span></p>
      <ul className="mt-1.5 flex flex-wrap gap-1.5">{b.equipment.map((e) => <li key={e} className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-800">{EQUIPMENT_LABEL[e] ?? e}</li>)}</ul>
      {b.approach.length > 0 && <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-slate-700">{b.approach.map((a) => <li key={a}>{a}</li>)}</ul>}
    </div>
  );
}

/** The reporter's words in their language, with the AI's English version for rescuers. */
export function OriginalAndTranslation({ text, analysis }: { text: string; analysis: Analysis | null }) {
  const t = analysis?.status === "done" ? analysis.translation : null;
  const lang = analysis?.status === "done" ? analysis.language : undefined;
  return (
    <div className="space-y-1">
      <blockquote className="border-l-2 border-slate-300 pl-3 text-sm" lang={lang && lang !== "mixed" ? lang : undefined}>{text || "(no description)"}</blockquote>
      {t && <p className="pl-3 text-sm text-slate-600"><span className="mr-1 rounded bg-slate-100 px-1 text-[10px] font-medium text-slate-500">Translated by AI from {lang}</span>{t}</p>}
    </div>
  );
}
