"use client";
import { AlertTriangle, ArrowLeft, ArrowRight, Camera, Check, Loader2, MapPin, Mic, Square, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Answer, Incident, SignalKey } from "@/lib/schemas";
import { QUESTIONS, triage } from "@/lib/triage";
import type { IncidentView } from "@/lib/view";
import { AiCard, btn, Card, LevelBadge, postAction, SourceTag } from "../ui";

// The map only loads if the reporter opens it, so the report screen stays light on mobile data.
const PinPicker = dynamic(() => import("../maps"), { ssr: false, loading: () => <div className="grid h-56 place-items-center rounded-xl bg-stone-100 text-sm text-stone-500">Loading map…</div> });

type Geo = { state: "locating" | "ok" | "denied"; lat?: number; lng?: number; accuracy?: number };

/** Downscale in the browser so uploads stay small on mobile data (max 1024 px, JPEG). */
async function resizePhoto(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

type Recognition = { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void };
const getRecognition = (): (new () => Recognition) | undefined => {
  const w = window as unknown as Record<string, new () => Recognition>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

/** 3-step progress bar shared by both report screens. */
function Progress({ step }: { step: 1 | 2 }) {
  const labels = ["Report", "Quick questions", "Rescue help"];
  return (
    <div className="mb-4">
      <div className="flex gap-1.5">
        {labels.map((l, i) => (
          <div key={l} className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-200">
            <motion.div className="h-full bg-teal-600" initial={{ width: 0 }} animate={{ width: i < step ? "100%" : "0%" }} transition={{ duration: 0.4, delay: i * 0.1 }} />
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-stone-500">Step {step} of 3 · {labels[step - 1]}</p>
    </div>
  );
}

export default function ReportPage() {
  const router = useRouter();
  const [photo, setPhoto] = useState<string>();
  const [description, setDescription] = useState("");
  const [landmark, setLandmark] = useState("");
  const [geo, setGeo] = useState<Geo>({ state: "locating" });
  const [pin, setPin] = useState<{ lat: number; lng: number }>();
  const [showMap, setShowMap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [incident, setIncident] = useState<IncidentView>();

  // setState only inside the geolocation callbacks, so this is safe to run from an effect.
  const requestPosition = () => {
    if (!navigator.geolocation) return queueMicrotask(() => setGeo({ state: "denied" }));
    navigator.geolocation.getCurrentPosition(
      (p) => setGeo({ state: "ok", lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => setGeo({ state: "denied" }),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };
  useEffect(requestPosition, []);
  const locate = () => {
    setGeo({ state: "locating" });
    requestPosition();
  };

  // A pin the reporter placed beats GPS: they may be reporting from across the road.
  const point = pin ?? (geo.state === "ok" ? { lat: geo.lat!, lng: geo.lng! } : undefined);

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const res = await fetch("/api/incidents", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ photo, description, locationText: landmark, locationSource: pin || geo.state !== "ok" ? "manual" : "gps", ...(point ?? {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not send the report. Please try again.");
      setIncident(data.incident);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send the report.");
    } finally {
      setBusy(false);
    }
  };

  if (incident) return <FollowUps incident={incident} onDone={() => router.push(`/track/${incident.code}`)} />;

  const ready = (photo || description.trim()) && (point || landmark.trim());
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-5 pb-28">
      <AnimatePresence>{busy && <Analysing photo={photo} />}</AnimatePresence>
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-stone-500"><ArrowLeft className="h-4 w-4" /> Back</Link>
      <h1 className="mt-2 text-3xl font-bold">Report an animal</h1>
      <p className="mb-4 text-sm text-stone-600">Stay safe. Keep your distance while you take the photo.</p>
      <Progress step={1} />

      <div className="space-y-4">
        <Card title="1 · Photo">
          <label className="group relative flex aspect-[4/3] cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 text-center transition hover:border-teal-500 hover:bg-teal-50/40">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="Your photo of the animal" className="h-full w-full object-cover" />
            ) : (
              <span className="flex flex-col items-center gap-2 text-stone-600">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-teal-700 text-white shadow-lg shadow-teal-900/20 transition group-hover:scale-105"><Camera className="h-6 w-6" /></span>
                Take or choose a photo
              </span>
            )}
            <input type="file" accept="image/*" capture="environment" className="sr-only"
              onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPhoto(await resizePhoto(f).catch(() => undefined)); }} />
          </label>
          {photo && <button className={`${btn.secondary} mt-2`} onClick={() => setPhoto(undefined)}><X className="h-4 w-4" /> Remove photo</button>}
        </Card>

        <Card title="2 · What's happening?">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={2000}
            placeholder="e.g. Dog hit by a bike, not getting up, bleeding from the leg"
            className="w-full rounded-xl border border-stone-300 p-3 text-base focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20" />
          <VoiceInput onText={(t) => setDescription((d) => (d ? `${d} ${t}` : t))} />
        </Card>

        <Card title="3 · Where is it?">
          <div className="flex items-center justify-between gap-2 text-sm">
            {pin ? <p className="flex items-center gap-1.5 text-teal-800"><MapPin className="h-4 w-4" /> Pin placed on the map</p>
              : geo.state === "locating" ? <p className="flex items-center gap-1.5 text-stone-600"><Loader2 className="h-4 w-4 animate-spin" /> Finding your location…</p>
              : geo.state === "ok" ? <p className="flex items-center gap-1.5 text-teal-800"><MapPin className="h-4 w-4" /> Location captured (±{Math.round(geo.accuracy ?? 0)} m)</p>
              : <p className="text-stone-700">Location is off. <button className="underline" onClick={locate}>Try again</button></p>}
            <button type="button" className="shrink-0 text-sm font-medium text-teal-800 underline" onClick={() => setShowMap((s) => !s)}>{showMap ? "Hide map" : pin || geo.state === "ok" ? "Adjust on map" : "Pick on map"}</button>
          </div>
          {showMap && <div className="mt-2"><PinPicker value={point} onChange={setPin} /><p className="mt-1 text-xs text-stone-500">Tap where the animal is. Drag the pin to adjust.</p></div>}
          <input value={landmark} onChange={(e) => setLandmark(e.target.value)} maxLength={300}
            placeholder="Landmark, e.g. opposite Sony signal, Koramangala"
            className="mt-2 w-full rounded-xl border border-stone-300 p-3 text-base focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20" />
        </Card>
      </div>

      {error && <p role="alert" className="mt-4 flex gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</p>}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 p-3 backdrop-blur">
        <div className="mx-auto max-w-md">
          <button className={`${btn.primary} w-full py-4 text-lg`} disabled={!ready || busy} onClick={submit}>
            {busy ? <><Loader2 className="h-5 w-5 animate-spin" /> Analysing…</> : <>Get help <ArrowRight className="h-5 w-5" /></>}
          </button>
          {!ready && <p className="mt-1 text-center text-xs text-stone-500">Add a photo or description, and a location.</p>}
        </div>
      </div>
    </main>
  );
}

/** What the reporter sees during the 5–10 s analysis: the AI visibly reading their photo. */
function Analysing({ photo }: { photo?: string }) {
  const steps = ["Saving your report", photo ? "Reading the photo" : "Reading your description", "Looking for danger signs", "Working out what to ask you"];
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => Math.min(n + 1, steps.length - 1)), 1400);
    return () => clearInterval(t);
  }, [steps.length]);
  return (
    <motion.div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#031417]/95 px-6 text-white backdrop-blur" role="status" aria-live="polite"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="relative aspect-[4/3] w-full max-w-xs overflow-hidden rounded-2xl border border-teal-400/30 bg-teal-950 shadow-2xl shadow-teal-500/10">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" className="h-full w-full object-cover opacity-80" />
        ) : (
          <div className="grid h-full place-items-center text-5xl">🐾</div>
        )}
        {/* scan line + corner brackets */}
        <div className="animate-scan absolute inset-x-0 top-0 h-full">
          <div className="h-1/3 bg-gradient-to-b from-transparent via-teal-300/30 to-teal-300/0" />
          <div className="h-0.5 bg-teal-300 shadow-[0_0_16px_4px_rgba(94,234,212,0.6)]" />
        </div>
        {["left-2 top-2 border-l-2 border-t-2", "right-2 top-2 border-r-2 border-t-2", "left-2 bottom-2 border-l-2 border-b-2", "right-2 bottom-2 border-r-2 border-b-2"].map((c) => (
          <span key={c} className={`absolute h-6 w-6 border-teal-300 ${c}`} />
        ))}
      </div>
      <ul className="mt-8 w-full max-w-xs space-y-2.5 text-sm">
        {steps.map((s, n) => (
          <motion.li key={s} className="flex items-center gap-2.5" initial={{ opacity: 0, x: -8 }} animate={{ opacity: n <= i ? 1 : 0.35, x: 0 }} transition={{ delay: n * 0.05 }}>
            {n < i ? <Check className="h-4 w-4 text-teal-300" /> : n === i ? <Loader2 className="h-4 w-4 animate-spin text-teal-300" /> : <span className="h-4 w-4 rounded-full border border-white/30" />}
            {s}
          </motion.li>
        ))}
      </ul>
      <p className="mt-8 max-w-xs text-center text-xs text-white/50">Your report is saved even if the AI is slow or unavailable.</p>
    </motion.div>
  );
}

function VoiceInput({ onText }: { onText: (t: string) => void }) {
  const [lang, setLang] = useState("en-IN");
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const supported = useSyncExternalStore(() => () => {}, () => !!getRecognition(), () => false);
  if (!supported) return null;
  const toggle = () => {
    if (listening) return rec.current?.stop();
    const R = getRecognition()!;
    const r = new R();
    r.lang = lang;
    r.interimResults = false;
    r.onresult = (e) => onText(Array.from(e.results).map((x) => x[0].transcript).join(" "));
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    r.start();
    setListening(true);
  };
  return (
    <div className="mt-2 flex items-center gap-2">
      <button type="button" onClick={toggle} className={`${btn.secondary} ${listening ? "border-red-300 bg-red-50 text-red-700" : ""}`} aria-pressed={listening}>
        {listening ? <><Square className="h-4 w-4 fill-current" /> Stop</> : <><Mic className="h-4 w-4" /> Speak</>}
      </button>
      <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Voice language" className="rounded-lg border border-stone-300 bg-white px-2 py-2 text-sm">
        <option value="en-IN">English</option>
        <option value="hi-IN">हिन्दी</option>
        <option value="kn-IN">ಕನ್ನಡ</option>
      </select>
      {listening && (
        <span className="flex h-6 items-center gap-0.5" aria-label="Listening">
          {[0, 1, 2, 3, 4].map((b) => (
            <motion.span key={b} className="w-1 rounded-full bg-red-500" animate={{ height: [6, 22, 8, 18, 6] }} transition={{ duration: 0.9, repeat: Infinity, delay: b * 0.12 }} />
          ))}
        </span>
      )}
    </div>
  );
}

/** Animated tick that draws itself. */
function SavedTick() {
  return (
    <svg viewBox="0 0 52 52" className="h-11 w-11 shrink-0" aria-hidden>
      <motion.circle cx="26" cy="26" r="24" fill="none" stroke="#5eead4" strokeWidth="3" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5 }} />
      <motion.path d="M15 27 l7 7 l15 -16" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.35, delay: 0.45 }} />
    </svg>
  );
}

function FollowUps({ incident, onDone }: { incident: IncidentView; onDone: () => void }) {
  const [answers, setAnswers] = useState<Partial<Record<SignalKey, Answer>>>({});
  const [canStay, setCanStay] = useState<Answer>();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const observed = Object.entries(incident.signals).filter(([, s]) => s.value === "yes");

  // Same rules the server runs, recomputed on every tap so the urgency changes live.
  const live = useMemo(() => triage({ ...(incident as Incident), answers: { ...incident.answers, ...answers } }, [], Date.parse(incident.createdAt)), [incident, answers]);

  const save = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await postAction(incident.id, { type: "answer", answers, canStay, reporterName: name || undefined, reporterPhone: phone || undefined });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 py-5 pb-28">
      <Progress step={2} />
      <motion.div className="flex items-center gap-3 rounded-2xl bg-teal-700 p-4 text-white" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <SavedTick />
        <div>
          <p className="text-sm opacity-90">Report saved · case <b>{incident.code}</b></p>
          <p className="text-lg font-semibold leading-snug">A few quick taps help rescuers decide how fast to come.</p>
        </div>
      </motion.div>

      <AiCard analysis={incident.analysis}>
        {observed.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {observed.map(([k, s]) => (
              <li key={k} className="flex flex-wrap items-center gap-1.5"><AlertTriangle className="h-4 w-4 text-orange-600" /> {QUESTIONS.find((q) => q.key === k)?.label} {s.source && <SourceTag source={s.source} />} {s.evidence && <span className="text-stone-500">{s.evidence}</span>}</li>
            ))}
          </ul>
        )}
      </AiCard>

      <Card title="Quick questions">
        <div className={`sticky top-2 z-10 -mx-1 mb-4 flex items-center justify-between rounded-xl px-3 py-2 transition-colors ${live.level === "critical" ? "bg-red-50" : "bg-stone-50"}`}>
          <span className="text-sm text-stone-600">Urgency right now</span>
          <span aria-live="polite"><LevelBadge level={live.level} big /></span>
        </div>
        <div className="space-y-4">
          {incident.followUps.map((q) => (
            <Choice key={q.key} label={q.text} value={answers[q.key]} onChange={(v) => setAnswers((a) => ({ ...a, [q.key]: v }))} />
          ))}
          <Choice label="Can you stay nearby until help arrives?" value={canStay} onChange={setCanStay} />
        </div>
      </Card>

      <Card title={<>Your contact <span className="font-normal text-stone-500">(optional, shared only with the rescue team)</span></>}>
        <div className="grid grid-cols-2 gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" maxLength={80} className="rounded-xl border border-stone-300 p-3" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" maxLength={20} className="rounded-xl border border-stone-300 p-3" />
        </div>
      </Card>

      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-md gap-2">
          <button className={btn.secondary} onClick={onDone} disabled={busy}>Skip</button>
          <button className={`${btn.primary} flex-1 py-4 text-lg`} onClick={save} disabled={busy}>{busy ? <><Loader2 className="h-5 w-5 animate-spin" /> Saving…</> : <>Find rescue help <ArrowRight className="h-5 w-5" /></>}</button>
        </div>
      </div>
    </main>
  );
}

function Choice({ label, value, onChange }: { label: string; value?: Answer; onChange: (v: Answer) => void }) {
  const opts: [Answer, string][] = [["yes", "Yes"], ["no", "No"], ["unsure", "Not sure"]];
  return (
    <fieldset>
      <legend className="mb-1.5 text-[15px] font-medium">{label}</legend>
      <div className="grid grid-cols-3 gap-2">
        {opts.map(([v, t]) => (
          <motion.button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} whileTap={{ scale: 0.95 }}
            className={`rounded-xl border py-3 font-medium transition-colors ${value === v ? "border-teal-700 bg-teal-700 text-white" : "border-stone-300 bg-white hover:bg-stone-50"}`}>{t}</motion.button>
        ))}
      </div>
    </fieldset>
  );
}
