"use client";
import { AlertTriangle, ArrowLeft, Camera, Check, CircleHelp, Loader2, Mail, MailCheck, MapPin, Mic, Square, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMe } from "../account";
import { resizePhoto } from "../photo";
import { toast } from "sonner";
import type { LocationCheck } from "@/lib/schemas";
import type { IncidentView } from "@/lib/view";
import { addMine } from "../me/myReports";
import { LevelBadge, Logo, PhotoEvidence, SPECIES_ICON, SPECIES_LABEL } from "../ui";

// The map only loads once there is a point to show, so the screen stays light on mobile data.
const PinPicker = dynamic(() => import("../maps"), { ssr: false, loading: () => <div className="h-44 animate-pulse rounded-xl bg-slate-200" /> });

type Geo = { state: "locating" | "ok" | "denied"; lat?: number; lng?: number; accuracy?: number };
type Point = { lat: number; lng: number };
const PIN_RE = /^[1-9]\d{5}$/;

/** Downscale in the browser so uploads stay small on mobile data (max 1024 px, JPEG). */
type Recognition = { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void };
const getRecognition = (): (new () => Recognition) | undefined => {
  const w = window as unknown as Record<string, new () => Recognition>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export default function ReportPage() {
  const router = useRouter();
  const [photo, setPhoto] = useState<string>();
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [pincode, setPincode] = useState("");
  const [geo, setGeo] = useState<Geo>({ state: "locating" });
  const [pin, setPin] = useState<Point>();
  const [useGps, setUseGps] = useState(true); // false: "I'm reporting a different place"
  const [showMap, setShowMap] = useState(true);
  const [check, setCheck] = useState<LocationCheck>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<{ incident: IncidentView; dispatchedTo?: string }>();
  const [verified, setVerified] = useState<Verified>();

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

  // A pin the reporter dragged beats raw GPS: they may be reporting from across the road.
  const point: Point | undefined = useGps ? (pin ?? (geo.state === "ok" ? { lat: geo.lat!, lng: geo.lng! } : undefined)) : undefined;
  const pinValid = PIN_RE.test(pincode);

  // Live address / PIN check against the GPS, debounced. Never blocks sending.
  useEffect(() => {
    if (!point && !address.trim() && !pinValid) return;
    const q = new URLSearchParams();
    if (point) { q.set("lat", point.lat.toFixed(6)); q.set("lng", point.lng.toFixed(6)); }
    if (address.trim()) q.set("address", address.trim());
    if (pinValid) q.set("pincode", pincode);
    const t = setTimeout(() => {
      fetch(`/api/location/check?${q}`).then((r) => (r.ok ? r.json() : undefined)).then((d) => d?.check && setCheck(d.check), () => {});
    }, 800);
    return () => clearTimeout(t);
  }, [point?.lat, point?.lng, address, pincode, pinValid]); // eslint-disable-line react-hooks/exhaustive-deps -- point is rebuilt each render; its coordinates are the real dependency

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const res = await fetch("/api/incidents", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          photo, description, locationText: address, pincode: pinValid ? pincode : undefined,
          locationSource: point && !pin ? "gps" : "manual", ...(point ?? {}),
          ...(verified ? { reporterEmail: verified.email, emailToken: verified.token } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not send the report. Please try again.");
      addMine(data.incident.code);
      setResult(data); // the overlay becomes the AI reveal, then opens the case itself
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send the report.");
      setBusy(false);
    }
  };

  const hasLocation = !!point || !!address.trim() || pinValid;
  const ready = (photo || description.trim()) && hasLocation;

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-32 pt-4">
      <AnimatePresence>{busy && <Analysing photo={photo} result={result} onDone={(r) => router.push(`/track/${r.incident.code}${r.dispatchedTo ? "?sent=1" : ""}`)} />}</AnimatePresence>
      <div className="flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-1 rounded-md text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Back</Link>
        <Logo className="h-6 w-6" />
      </div>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">Report an animal</h1>
      <p className="mt-1 text-sm text-slate-600">A photo and one line is enough. Keep a safe distance.</p>
      <Link href="/voice" className="mt-3 flex items-center gap-3 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900 transition hover:bg-teal-100">
        <Mic className="h-5 w-5 shrink-0" /><span><b>Prefer to talk?</b> Speak in Hindi, Kannada, Tamil or 8 more languages. Our AI voice line files it for you.</span>
      </Link>

      {/* Photo */}
      <label className="group relative mt-5 flex aspect-[4/3] cursor-pointer items-center justify-center overflow-hidden rounded-3xl bg-slate-900 text-center focus-within:ring-4 focus-within:ring-teal-500/40">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="Your photo of the animal" className="h-full w-full object-cover" />
        ) : (
          <span className="flex flex-col items-center gap-3 text-white">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-teal-500 text-[#03201d] transition group-hover:scale-105"><Camera className="h-7 w-7" /></span>
            <span className="text-lg font-semibold">Take a photo</span>
            <span className="text-xs text-slate-400">or choose one from your gallery</span>
          </span>
        )}
        <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Photo of the animal"
          onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPhoto(await resizePhoto(f).catch(() => undefined)); }} />
      </label>
      {photo && <button type="button" className="mt-2 inline-flex min-h-11 items-center gap-1 px-1 text-sm text-slate-600 hover:text-slate-900" onClick={() => setPhoto(undefined)}><X className="h-4 w-4" /> Retake</button>}

      {/* One line */}
      <div className="mt-5">
        <label htmlFor="what" className="text-sm font-medium text-slate-900">What happened?</label>
        <div className="mt-1.5 flex gap-2">
          <input id="what" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} autoComplete="off"
            placeholder="Dog hit by a bike, bleeding, can't stand"
            className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20" />
          <VoiceButton onText={(t) => setDescription((d) => (d ? `${d} ${t}` : t))} />
        </div>
      </div>

      {/* Location */}
      <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4" aria-labelledby="where">
        <div className="flex items-center justify-between gap-2">
          <h2 id="where" className="text-sm font-medium text-slate-900">Where is it?</h2>
          {point && <button type="button" className="min-h-11 px-2 text-sm font-medium text-teal-700 hover:underline" onClick={() => setShowMap((s) => !s)}>{showMap ? "Hide map" : "Show map"}</button>}
        </div>
        <p className="mt-1 flex items-center gap-1.5 text-sm">
          {!useGps ? <span className="text-slate-600">Using the address and PIN you type below.</span>
            : pin ? <><MapPin className="h-4 w-4 text-teal-700" /><span className="text-teal-800">Pin moved on the map</span></>
            : geo.state === "locating" ? <><Loader2 className="h-4 w-4 animate-spin text-slate-500" /><span className="text-slate-600">Finding your location…</span></>
            : geo.state === "ok" ? <><MapPin className="h-4 w-4 text-teal-700" /><span className="text-teal-800">Location found (within {Math.round(geo.accuracy ?? 0)} m)</span></>
            : <span className="text-slate-600">Location is off. Type the address and PIN; we&apos;ll find it from those.</span>}
        </p>
        {point && showMap && (
          <div className="mt-3">
            <PinPicker value={point} onChange={setPin} />
            <p className="mt-1 text-xs text-slate-500">Drag the pin if the animal is somewhere else.</p>
          </div>
        )}
        <div className="mt-3 grid grid-cols-[1fr_7.5rem] gap-2">
          <div>
            <label htmlFor="addr" className="text-xs text-slate-600">Address or landmark</label>
            <input id="addr" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} autoComplete="street-address"
              placeholder="Opposite Sony signal, Koramangala"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20" />
          </div>
          <div>
            <label htmlFor="pin" className="text-xs text-slate-600">PIN code</label>
            <input id="pin" value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" pattern="[1-9][0-9]{5}" autoComplete="postal-code"
              placeholder="560095" aria-invalid={pincode.length === 6 && !pinValid} aria-describedby="pin-error"
              className="tabular mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20" />
              {pincode.length === 6 && !pinValid && <span id="pin-error" className="mt-1 block text-xs text-red-700">A PIN code is 6 digits and can&apos;t start with 0.</span>}
          </div>
        </div>
        {check && (address.trim() || pinValid || point) && <CheckLine check={check} onUseGps={() => setUseGps(true)} onDifferent={() => { setUseGps(false); setPin(undefined); setCheck(undefined); }} usingGps={useGps} />}
      </section>

      <EmailStep value={verified} onChange={setVerified} />

      {error && <p role="alert" className="mt-4 flex gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</p>}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto max-w-md">
          <button type="button" disabled={!ready || busy} onClick={submit}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-700 py-4 text-lg font-semibold text-white shadow-lg shadow-teal-900/20 transition hover:bg-teal-800 active:scale-[0.99] disabled:bg-slate-300 disabled:text-slate-600 disabled:shadow-none">
            {busy ? <><Loader2 className="h-5 w-5 animate-spin" /> Sending…</> : "Send for help"}
          </button>
          {!ready && <p className="mt-1.5 text-center text-xs text-slate-500">Add a photo or one line, and a location.</p>}
        </div>
      </div>
    </main>
  );
}

type Verified = { email: string; token?: string };

/** Optional: verify an email with a 6-digit code so the case ID and updates are emailed. Never blocks the report. */
function EmailStep({ value, onChange }: { value?: Verified; onChange: (v?: Verified) => void }) {
  const { me } = useMe();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: boolean; text: string }>();

  useEffect(() => {
    if (me?.role === "user" && !value) onChange({ email: me.email });
  }, [me, value, onChange]);

  const call = async (body: object) => {
    setBusy(true);
    setMsg(undefined);
    try {
      const r = await fetch("/api/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't work");
      return d;
    } catch (e) {
      setMsg({ error: true, text: e instanceof Error ? e.message : "That didn't work" });
    } finally {
      setBusy(false);
    }
  };

  if (value) {
    return (
      <p className="mt-4 flex items-center gap-2 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
        <MailCheck className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">Updates go to <strong>{value.email}</strong></span>
        {!me && <button type="button" className="text-xs underline" onClick={() => { onChange(undefined); setStage("email"); setCode(""); }}>Change</button>}
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-4 flex w-full items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-3 text-left text-sm text-slate-600 hover:border-teal-600">
        <Mail className="h-4 w-4 text-teal-700" /><span><span className="font-medium text-slate-900">Get the case ID by email</span> <span className="text-slate-500">(optional)</span></span>
      </button>
    );
  }
  return (
    <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4" aria-labelledby="email-h">
      <h2 id="email-h" className="text-sm font-medium text-slate-900">Your email <span className="font-normal text-slate-500">(optional)</span></h2>
      <p className="mt-0.5 text-xs text-slate-500">We send a 6-digit code to check it, then your case ID and updates.</p>
      {stage === "email" ? (
        <div className="mt-2 flex gap-2">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" inputMode="email"
            className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-base focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20" />
          <button type="button" disabled={busy || !/^\S+@\S+\.\S+$/.test(email)} className="rounded-xl bg-slate-900 px-4 text-sm font-medium text-white disabled:opacity-40"
            onClick={async () => { const d = await call({ email }); if (d) { setStage("code"); setMsg({ text: d.sent ? `Code sent to ${email}` : d.devCode ? `Email isn't set up yet. Dev code: ${d.devCode}` : d.error ?? "Couldn't send the email" }); } }}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send code"}
          </button>
        </div>
      ) : (
        <div className="mt-2 flex gap-2">
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" inputMode="numeric" autoComplete="one-time-code"
            className="tabular min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-base tracking-widest focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20" />
          <button type="button" disabled={busy || code.length !== 6} className="rounded-xl bg-teal-700 px-4 text-sm font-medium text-white disabled:opacity-40"
            onClick={async () => { const d = await call({ email, code }); if (d?.token) onChange({ email, token: d.token }); }}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify"}
          </button>
        </div>
      )}
      {msg && <p role={msg.error ? "alert" : "status"} className={`mt-2 text-xs ${msg.error ? "text-red-700" : "text-slate-600"}`}>{msg.text}</p>}
      {stage === "code" && <button type="button" className="mt-1 text-xs text-slate-500 underline" onClick={() => { setStage("email"); setCode(""); setMsg(undefined); }}>Use a different email</button>}
    </section>
  );
}

function CheckLine({ check, onUseGps, onDifferent, usingGps }: { check: LocationCheck; onUseGps: () => void; onDifferent: () => void; usingGps: boolean }) {
  const tone = { match: "bg-teal-50 text-teal-900", near: "bg-amber-50 text-amber-900", mismatch: "bg-red-50 text-red-900", unverified: "bg-slate-100 text-slate-700" }[check.status];
  const Icon = { match: Check, near: CircleHelp, mismatch: AlertTriangle, unverified: CircleHelp }[check.status];
  return (
    <div className={`mt-3 rounded-xl px-3 py-2.5 text-sm ${tone}`} role="status" aria-live="polite">
      <p className="flex gap-2"><Icon className="mt-0.5 h-4 w-4 shrink-0" />{check.detail}</p>
      {check.status === "mismatch" && usingGps && (
        <div className="mt-2 flex flex-wrap gap-2 pl-6">
          <button type="button" onClick={onUseGps} className="min-h-11 rounded-lg border border-red-300 bg-white px-3 text-sm font-medium">Use GPS location</button>
          <button type="button" onClick={onDifferent} className="min-h-11 rounded-lg border border-red-300 bg-white px-3 text-sm font-medium">I&apos;m reporting a different place</button>
        </div>
      )}
    </div>
  );
}

/**
 * Mic next to the one-line input. With ElevenLabs set up on the server it records and transcribes
 * (any mix of English, Hindi, Kannada); otherwise it falls back to the browser's speech recognition.
 */
function VoiceButton({ onText }: { onText: (t: string) => void }) {
  const [mode, setMode] = useState<"server" | "browser" | "none">();
  const [lang, setLang] = useState("en-IN");
  const [recording, setRecording] = useState(false);
  const [working, setWorking] = useState(false);
  const [secs, setSecs] = useState(0);
  const rec = useRef<{ stop: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(() => {
    fetch("/api/transcribe").then((r) => r.json()).then(
      (d) => setMode(d.available && "MediaRecorder" in window ? "server" : getRecognition() ? "browser" : "none"),
      () => setMode(getRecognition() ? "browser" : "none"),
    );
    return () => clearInterval(timer.current);
  }, []);

  if (!mode || mode === "none") return null;

  const stopTimer = () => { clearInterval(timer.current); setRecording(false); };

  const start = async () => {
    if (mode === "browser") {
      const r = new (getRecognition()!)();
      r.lang = lang;
      r.interimResults = false;
      r.onresult = (e) => onText(Array.from(e.results).map((x) => x[0].transcript).join(" "));
      r.onend = stopTimer;
      r.onerror = stopTimer;
      rec.current = r;
      r.start();
    } else {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        return toast.error("Microphone is blocked. Allow it in your browser, or type instead.");
      }
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => chunks.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        stopTimer();
        setWorking(true);
        try {
          const fd = new FormData();
          fd.append("audio", new Blob(chunks, { type: mr.mimeType || "audio/webm" }), "report.webm");
          const res = await fetch("/api/transcribe", { method: "POST", body: fd });
          const d = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(d.error ?? "Couldn't understand that. Please type it.");
          if (d.text) onText(d.text);
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Couldn't understand that. Please type it.");
        } finally {
          setWorking(false);
        }
      };
      rec.current = mr;
      mr.start();
    }
    setSecs(0);
    setRecording(true);
    timer.current = setInterval(() => setSecs((s) => s + 1), 1000);
  };

  return (
    <div className="flex items-center gap-1.5">
      {mode === "browser" && !recording && (
        <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Voice language" className="rounded-xl border border-slate-300 bg-white px-1.5 py-3 text-sm">
          <option value="en-IN">English</option><option value="hi-IN" lang="hi">हिन्दी</option><option value="kn-IN" lang="kn">ಕನ್ನಡ</option>
        </select>
      )}
      <button type="button" onClick={() => (recording ? rec.current?.stop() : start())} disabled={working} aria-pressed={recording}
        aria-label={recording ? "Stop recording" : "Speak instead of typing"}
        className={`flex h-[50px] items-center gap-1.5 rounded-xl px-3.5 font-medium transition ${recording ? "bg-red-600 text-white" : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"}`}>
        {working ? <Loader2 className="h-5 w-5 animate-spin" /> : recording ? (
          <>
            <Square className="h-4 w-4 fill-current" />
            <span className="tabular text-sm">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</span>
            <span className="flex h-5 items-center gap-0.5" aria-hidden>
              {[0, 1, 2].map((b) => <motion.span key={b} className="w-0.5 rounded-full bg-white" animate={{ height: [4, 16, 6, 12, 4] }} transition={{ duration: 0.8, repeat: Infinity, delay: b * 0.12 }} />)}
            </span>
          </>
        ) : <Mic className="h-5 w-5" />}
      </button>
    </div>
  );
}

type Result = { incident: IncidentView; dispatchedTo?: string };

/**
 * One continuous moment: while the server works the AI visibly scans the photo; when the answer lands
 * the scan stops, the findings trace onto the photo, the verdict rises in, and the alert goes out.
 */
function Analysing({ photo, result, onDone }: { photo?: string; result?: Result; onDone: (r: Result) => void }) {
  const steps = ["Saving your report", photo ? "Reading the photo" : "Reading what you wrote", "Checking the location", "Alerting the nearest team"];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (result) return;
    const t = setInterval(() => setI((n) => Math.min(n + 1, steps.length - 1)), 1400);
    return () => clearInterval(t);
  }, [steps.length, result]);
  return (
    <motion.div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-y-auto bg-[#031417]/95 px-6 py-8 text-white backdrop-blur" role="status" aria-live="polite"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      {result ? <Reveal photo={photo} result={result} onDone={onDone} /> : (
        <>
          <div className="relative aspect-[4/3] w-full max-w-xs overflow-hidden rounded-2xl border border-teal-400/30 bg-teal-950 shadow-2xl shadow-teal-500/10">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="" className="h-full w-full object-cover opacity-80" />
            ) : (
              <div className="grid h-full place-items-center"><Logo className="h-16 w-16 opacity-60" /></div>
            )}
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
              <motion.li key={s} className="flex items-center gap-2.5" initial={{ opacity: 0, x: -8 }} animate={{ opacity: n <= i ? 1 : 0.4, x: 0 }} transition={{ delay: n * 0.05 }}>
                {n < i ? <Check className="h-4 w-4 text-teal-300" /> : n === i ? <Loader2 className="h-4 w-4 animate-spin text-teal-300" /> : <span className="h-4 w-4 rounded-full border border-white/40" />}
                {s}
              </motion.li>
            ))}
          </ul>
          <p className="mt-8 max-w-xs text-center text-xs text-white/70">Your report is saved even if the AI is slow or unavailable.</p>
        </>
      )}
    </motion.div>
  );
}

const REVEAL_MS = 3800;

function Reveal({ photo, result, onDone }: { photo?: string; result: Result; onDone: (r: Result) => void }) {
  const reduce = useReducedMotion();
  const [sent, setSent] = useState(false);
  const inc = result.incident;
  const a = inc.analysis?.status === "done" ? inc.analysis : null;
  const doneRef = useRef(onDone);
  useEffect(() => { doneRef.current = onDone; });
  useEffect(() => {
    const go = setTimeout(() => doneRef.current(result), reduce ? 1200 : REVEAL_MS);
    const tick = setTimeout(() => setSent(true), reduce ? 0 : 2600);
    return () => { clearTimeout(go); clearTimeout(tick); };
  }, [result, reduce]);
  // One orchestrated sequence: photo, then verdict, then findings, then translation, then the alert.
  const d = (n: number) => (reduce ? 0 : n);
  const chips = [
    a && { key: "sp", node: <><span aria-hidden className="text-lg">{SPECIES_ICON[a.species]}</span>{SPECIES_LABEL[a.species]}</> },
    a && { key: "sit", node: <span className="capitalize">{a.incidentType.replace("_", " ")}</span> },
    ...(a?.findings ?? []).slice(0, 3).map((f, n) => ({ key: `f${n}`, node: <>{f.label}</> })),
  ].filter(Boolean) as { key: string; node: ReactNode }[];

  return (
    <div className="flex w-full max-w-sm flex-col items-center">
      <motion.div className="w-full" initial={{ scale: 0.96, opacity: 0.6 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: d(0.4) }}>
        {photo ? (
          <PhotoEvidence photo={photo} analysis={inc.analysis} className="aspect-[4/3] w-full border border-teal-400/30 shadow-2xl shadow-teal-500/10" delay={d(0.3)} />
        ) : (
          <div className="grid aspect-[4/3] w-full place-items-center rounded-xl border border-teal-400/30 bg-teal-950 text-7xl" aria-hidden>{a ? SPECIES_ICON[a.species] : "🐾"}</div>
        )}
      </motion.div>

      <motion.div className="mt-6 flex items-center gap-3" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: d(0.9) }}>
        <span className="text-sm text-white/80">Urgency</span>
        <motion.span initial={{ scale: 0.5 }} animate={{ scale: [0.5, 1.15, 1] }} transition={{ delay: d(1.0), duration: d(0.45) }}><LevelBadge level={inc.triage.level} big /></motion.span>
      </motion.div>

      <ul className="mt-4 flex flex-wrap justify-center gap-2" aria-label="What the AI found">
        {chips.map((c, n) => (
          <motion.li key={c.key} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-sm text-white"
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: d(1.25 + n * 0.18) }}>{c.node}</motion.li>
        ))}
      </ul>

      {a?.translation && (
        <motion.p className="mt-4 text-center text-sm text-white/85" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: d(1.9) }}>
          Translated from {a.language}: <span className="text-white">“{a.translation}”</span>
        </motion.p>
      )}

      {result.dispatchedTo && (
        <motion.p className="mt-5 flex items-center gap-2 rounded-full bg-teal-500/15 px-4 py-2 text-sm text-teal-100" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: d(2.1) }}>
          {sent ? <Check className="h-4 w-4 text-teal-300" /> : <span className="relative flex h-2.5 w-2.5"><span className="animate-ping-soft absolute inset-0 rounded-full bg-teal-300" /><span className="relative h-2.5 w-2.5 rounded-full bg-teal-300" /></span>}
          {sent ? <>Alert sent to {result.dispatchedTo}</> : <>Alerting {result.dispatchedTo}…</>}
        </motion.p>
      )}

      <button type="button" onClick={() => onDone(result)} className="mt-7 min-h-11 rounded-xl border border-white/25 px-5 text-sm font-medium text-white hover:bg-white/10">Open my case now</button>
      <p className="mt-2 text-xs text-white/70">Case {inc.code}. AI suggestion, not a diagnosis.</p>
    </div>
  );
}
