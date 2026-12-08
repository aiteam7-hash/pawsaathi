"use client";
import { AlertTriangle, Camera, Check, MessageCircle, Sparkles, Type } from "lucide-react";
import { motion, useInView, useSpring, useTransform } from "motion/react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Analysis, IncidentEvent, Level, Species, Status } from "@/lib/schemas";
import { LEVEL_LABEL } from "@/lib/triage";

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
    <span className={`inline-flex items-center gap-2 font-display text-lg font-bold ${dark ? "text-white" : "text-stone-900"}`}>
      <Logo /> PawSaathi
    </span>
  );
}

const LEVEL_STYLE: Record<Level, string> = {
  critical: "bg-red-600 text-white",
  high: "bg-orange-500 text-white",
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
  new: { short: "Reported", long: "Report received. No rescue requested yet.", tone: "bg-stone-100 text-stone-800 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-600" },
  request_sent: { short: "Request sent", long: "Request sent. Waiting for an organisation to confirm.", tone: "bg-sky-50 text-sky-900 border-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:border-sky-700" },
  accepted: { short: "Confirmed", long: "Confirmed: a rescue organisation is responding.", tone: "bg-teal-50 text-teal-900 border-teal-400 dark:bg-teal-950 dark:text-teal-200 dark:border-teal-700" },
  en_route: { short: "On the way", long: "Confirmed: rescuers are on the way.", tone: "bg-teal-50 text-teal-900 border-teal-400 dark:bg-teal-950 dark:text-teal-200 dark:border-teal-700" },
  on_site: { short: "On site", long: "Rescuers have reached the animal.", tone: "bg-teal-50 text-teal-900 border-teal-400 dark:bg-teal-950 dark:text-teal-200 dark:border-teal-700" },
  resolved: { short: "Resolved", long: "Rescue completed.", tone: "bg-emerald-50 text-emerald-900 border-emerald-400 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-700" },
  cannot_locate: { short: "Not found", long: "Rescuers could not find the animal.", tone: "bg-stone-100 text-stone-800 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-600" },
  closed: { short: "Closed", long: "This case was closed.", tone: "bg-stone-100 text-stone-800 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-600" },
};

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_TEXT[status].tone}`}>{STATUS_TEXT[status].short}</span>;
}

/** The rescue journey as a stepper; the current step pulses. */
const STEPS: { label: string; reached: Status[] }[] = [
  { label: "Reported", reached: ["new", "request_sent", "accepted", "en_route", "on_site", "resolved"] },
  { label: "Request sent", reached: ["request_sent", "accepted", "en_route", "on_site", "resolved"] },
  { label: "Confirmed", reached: ["accepted", "en_route", "on_site", "resolved"] },
  { label: "On the way", reached: ["en_route", "on_site", "resolved"] },
  { label: "On site", reached: ["on_site", "resolved"] },
  { label: "Resolved", reached: ["resolved"] },
];
export function StatusStepper({ status }: { status: Status }) {
  const current = STEPS.findLastIndex((s) => s.reached.includes(status));
  return (
    <ol className="flex items-start" aria-label="Rescue progress">
      {STEPS.map((s, i) => {
        const done = i <= current;
        return (
          <li key={s.label} className="relative flex flex-1 flex-col items-center text-center" aria-current={i === current ? "step" : undefined}>
            {i > 0 && (
              <span className="absolute right-1/2 top-3 h-0.5 w-full -translate-y-1/2 bg-stone-200">
                <motion.span className="block h-full origin-left bg-teal-600" initial={{ scaleX: 0 }} animate={{ scaleX: done ? 1 : 0 }} transition={{ duration: 0.5, delay: i * 0.08 }} />
              </span>
            )}
            <span className={`relative z-10 grid h-6 w-6 place-items-center rounded-full border-2 ${done ? "border-teal-600 bg-teal-600 text-white" : "border-stone-300 bg-white"}`}>
              {i === current && current < STEPS.length - 1 && <span className="animate-ping-soft absolute inset-0 rounded-full bg-teal-500" />}
              {done && <Check className="relative h-3.5 w-3.5" strokeWidth={3} />}
            </span>
            <span className={`mt-1.5 text-[10px] leading-tight ${done ? "font-semibold text-stone-900" : "text-stone-400"}`}>{s.label}</span>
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
    <section className={`rounded-2xl border border-stone-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0c1a1d] ${className}`}>
      {(title || aside) && (
        <div className="mb-3 flex items-start justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">{title}</h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export const btn = {
  primary: "inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 font-semibold text-white shadow-sm shadow-teal-900/20 transition active:scale-[0.98] hover:bg-teal-800 disabled:bg-stone-300 disabled:text-stone-600 disabled:shadow-none disabled:pointer-events-none",
  secondary: "inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 transition active:scale-[0.98] hover:bg-stone-50 disabled:opacity-50 disabled:pointer-events-none dark:border-white/15 dark:bg-white/5 dark:text-stone-100 dark:hover:bg-white/10",
  danger: "inline-flex items-center justify-center gap-2 rounded-xl border border-red-300 bg-white px-3 py-2 text-sm font-medium text-red-700 transition active:scale-[0.98] hover:bg-red-50 disabled:opacity-50 disabled:pointer-events-none dark:border-red-800 dark:bg-transparent dark:text-red-300",
};

const SOURCE_TAG = { photo: [Camera, "photo"], text: [Type, "description"], answer: [MessageCircle, "reporter"] } as const;
export function SourceTag({ source }: { source: keyof typeof SOURCE_TAG }) {
  const [Icon, label] = SOURCE_TAG[source];
  return <span className="inline-flex items-center gap-1 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-600 dark:bg-white/10 dark:text-stone-300"><Icon className="h-3 w-3" />{label}</span>;
}

/** The AI reading, always labelled as a suggestion. */
export function AiCard({ analysis, children }: { analysis: Analysis | null; children?: ReactNode }) {
  if (!analysis) return <Card title="AI assessment"><p className="text-sm text-stone-600">Not analysed yet.</p></Card>;
  if (analysis.status === "failed")
    return (
      <Card title="AI assessment">
        <p className="flex gap-2 text-sm text-stone-700 dark:text-stone-300"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" /> {analysis.error}. The report is saved and has gone to <b>manual review</b>.</p>
        {children}
      </Card>
    );
  return (
    <Card
      title={<span className="inline-flex items-center gap-1.5"><Sparkles className="h-4 w-4 text-teal-600" /> AI assessment <span className="font-normal text-stone-500">· suggestion, not confirmed</span></span>}
      aside={analysis.source === "demo-rules" ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">DEMO MODE: keyword rules</span> : <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-200">AI · {analysis.confidence} confidence</span>}
    >
      <div className="flex items-center gap-3">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-stone-100 text-3xl dark:bg-white/10" aria-hidden>{SPECIES_ICON[analysis.species]}</span>
        <div>
          <p className="font-semibold">Likely: {SPECIES_LABEL[analysis.species]}</p>
          <p className="text-sm capitalize text-stone-600 dark:text-stone-400">Situation: {analysis.incidentType.replace("_", " ")}</p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-stone-800 dark:text-stone-200">{analysis.summary}</p>
      {analysis.missingInformation.length > 0 && (
        <p className="mt-2 text-xs text-stone-600 dark:text-stone-400"><b>Still unknown:</b> {analysis.missingInformation.join(" · ")}</p>
      )}
      {children}
      <p className="mt-3 text-[11px] text-stone-500">AI suggestion based on the photo and description. Not a confirmed fact or a veterinary diagnosis.</p>
    </Card>
  );
}

export function Timeline({ events, now }: { events: IncidentEvent[]; now?: number }) {
  return (
    <ol className="space-y-3 border-l-2 border-stone-200 pl-4 dark:border-white/10">
      {[...events].reverse().map((e, i) => (
        <motion.li key={e.at + e.type + i} className="relative text-sm" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 6) * 0.03 }}>
          <span className="absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full bg-teal-600 ring-4 ring-white dark:ring-[#0c1a1d]" />
          <p className="text-stone-900 dark:text-stone-100"><b>{e.actor}</b>{e.note ? `: ${e.note}` : ` · ${e.type}`}</p>
          <p className="text-xs text-stone-500">{timeAgo(e.at, now)}</p>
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
