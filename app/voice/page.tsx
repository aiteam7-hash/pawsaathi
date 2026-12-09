"use client";
import { ArrowLeft, Keyboard, Loader2, MapPin, Mic, PhoneOff, Send, Square } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { LANGUAGES } from "@/lib/languages";
import { addMine } from "../me/myReports";
import { Brand } from "../ui";
import { speak, stopSpeaking } from "../voice";

type Turn = { role: "caller" | "agent"; text: string };
type Phase = "idle" | "listening" | "thinking" | "speaking" | "sending" | "done";

const GREETING: Record<string, string> = {
  "en-IN": "Hello, this is PawSaathi. Tell me what happened to the animal.",
  "hi-IN": "नमस्ते, मैं पॉसाथी से बोल रही हूँ। बताइए, जानवर के साथ क्या हुआ?",
  "kn-IN": "ನಮಸ್ಕಾರ, ಇದು ಪಾವ್‌ಸಾಥಿ. ಪ್ರಾಣಿಗೆ ಏನಾಗಿದೆ ಹೇಳಿ.",
  "ta-IN": "வணக்கம், இது பாவ்சாத்தி. விலங்குக்கு என்ன ஆனது என்று சொல்லுங்கள்.",
  "te-IN": "నమస్కారం, ఇది పావ్‌సాథి. జంతువుకు ఏమైందో చెప్పండి.",
  "ml-IN": "നമസ്കാരം, ഇത് പോസാഥി. മൃഗത്തിന് എന്ത് സംഭവിച്ചു എന്ന് പറയൂ.",
  "mr-IN": "नमस्कार, मी पॉसाथी. प्राण्याला काय झाले ते सांगा.",
  "bn-IN": "নমস্কার, আমি পসাথি। প্রাণীটির কী হয়েছে বলুন।",
  "gu-IN": "નમસ્તે, આ પૉસાથી છે. પ્રાણીને શું થયું તે કહો.",
  "pa-IN": "ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਇਹ ਪਾਅਸਾਥੀ ਹੈ। ਦੱਸੋ ਜਾਨਵਰ ਨਾਲ ਕੀ ਹੋਇਆ?",
  "od-IN": "ନମସ୍କାର, ଏହା ପାଉସାଥୀ। ପଶୁଟିର କ'ଣ ହୋଇଛି କୁହନ୍ତୁ।",
};

/** Voice rescue line: speak in any of 11 Indian languages, the AI asks only what rescuers need, then files the case. */
export default function VoicePage() {
  const router = useRouter();
  const [lang, setLang] = useState("hi-IN");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [typed, setTyped] = useState("");
  const [showType, setShowType] = useState(false);
  const [point, setPoint] = useState<{ lat: number; lng: number }>();
  const [caseCode, setCaseCode] = useState<string>();
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns, phase]);
  useEffect(() => () => stopSpeaking(), []);

  const say = async (text: string, language: string) => {
    setPhase("speaking");
    try { await speak(text, language); } catch { /* text is on screen anyway */ }
  };

  const start = async () => {
    navigator.geolocation?.getCurrentPosition((p) => setPoint({ lat: p.coords.latitude, lng: p.coords.longitude }), () => undefined, { enableHighAccuracy: true, timeout: 10_000 });
    const g = GREETING[lang] ?? GREETING["en-IN"];
    setTurns([{ role: "agent", text: g }]);
    await say(g, lang);
    setPhase("idle");
  };

  const fileReport = async (all: Turn[], reportText: string, place: string | null) => {
    setPhase("sending");
    // The rescue team gets the AI's English summary plus the caller's own words (original language).
    const said = all.filter((t) => t.role === "caller").map((t) => `"${t.text}"`).join(" ");
    const r = await fetch("/api/incidents", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ description: `${reportText}\nCaller said (voice line): ${said}`.slice(0, 2000), locationText: place ?? "", locationSource: point ? "gps" : "manual", ...(point ?? {}) }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(d.error ?? "Couldn't file the report"); setPhase("idle"); return; }
    const code = d.incident.code as string;
    addMine(code);
    setCaseCode(code);
    const team = d.dispatchedTo ? `We have alerted ${String(d.dispatchedTo).replace(" (demo)", "")}.` : "We are finding the nearest rescue team.";
    const msg = `Your case ID is ${code}. ${team} Please keep a safe distance.`;
    setTurns((t) => [...t, { role: "agent", text: msg }]);
    setPhase("speaking");
    try {
      // Spoken and shown in the caller's language; ** keeps the case ID unchanged through translation.
      await speak(msg.replace(code, `**${code}**`), lang, {
        translate: lang !== "en-IN",
        onText: (shown) => setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, text: shown.replace(/\*\*/g, "") } : x))),
      });
    } catch { /* the English text is already on screen */ }
    setPhase("done");
  };

  const send = async (text: string) => {
    if (!text.trim()) return;
    const next: Turn[] = [...turns, { role: "caller", text: text.trim() }];
    setTurns(next);
    setPhase("thinking");
    const r = await fetch("/api/voice/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ turns: next, language: lang }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(d.error ?? "The agent didn't answer"); setPhase("idle"); return; }
    const withReply: Turn[] = [...next, { role: "agent", text: d.reply }];
    setTurns(withReply);
    const spokenLang = LANGUAGES.find((l) => l.iso === String(d.language).split("-")[0])?.code ?? lang;
    await say(d.reply, spokenLang);
    if (d.ready || next.filter((t) => t.role === "caller").length >= 5) await fileReport(withReply, d.reportText, d.slots?.place ?? null);
    else setPhase("idle");
  };

  const toggleMic = async () => {
    if (phase === "listening") { rec.current?.stop(); return; }
    stopSpeaking();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunks.current = [];
      mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setPhase("thinking");
        const fd = new FormData();
        fd.append("audio", new Blob(chunks.current, { type: mr.mimeType || "audio/webm" }), "speech.webm");
        fd.append("language", lang);
        const r = await fetch("/api/transcribe", { method: "POST", body: fd });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.text) { toast.error(d.error ?? "Didn't catch that. Try again or type."); setPhase("idle"); return; }
        await send(d.text);
      };
      rec.current = mr;
      mr.start();
      setPhase("listening");
    } catch {
      toast.error("Microphone blocked. Allow it, or type instead.");
      setShowType(true);
    }
  };

  const started = turns.length > 0;
  const label: Record<Phase, string> = { idle: "Tap and speak", listening: "Listening… tap to stop", thinking: "Understanding…", speaking: "Speaking…", sending: "Filing your report…", done: "Report filed" };

  return (
    <main className="flex min-h-screen flex-1 flex-col bg-[#060a12] text-white">
      <header className="flex items-center justify-between px-5 py-4">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> Home</Link>
        <Brand dark />
      </header>

      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 pb-8">
        {!started ? (
          <div className="my-auto text-center">
            <p className="text-sm font-medium text-teal-300">Voice rescue line</p>
            <h1 className="font-display mt-2 text-5xl leading-tight">Just tell us what happened.</h1>
            <p className="mt-4 text-slate-300">Speak in your language. Our AI asks only what the rescue team needs, then files the report and finds help.</p>
            <label htmlFor="v-lang" className="mt-8 block text-xs text-slate-400">Language</label>
            <select id="v-lang" value={lang} onChange={(e) => setLang(e.target.value)} className="mx-auto mt-1 block rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-base [&>option]:text-slate-900">
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}{l.native !== l.name ? ` · ${l.name}` : ""}</option>)}
            </select>
            <button type="button" onClick={start} className="mx-auto mt-8 grid h-28 w-28 place-items-center rounded-full bg-teal-500 text-[#03201d] shadow-[0_0_0_12px_rgba(45,212,191,0.12),0_0_60px_rgba(45,212,191,0.35)] transition hover:scale-105 active:scale-95" aria-label="Start the voice report">
              <Mic className="h-10 w-10" />
            </button>
            <p className="mt-6 text-xs text-slate-500">Uses your microphone and location. Prefer typing? <Link href="/report" className="underline">Use the report form</Link></p>
          </div>
        ) : (
          <>
            <ol className="flex-1 space-y-3 overflow-y-auto py-4" aria-live="polite">
              {turns.map((t, i) => (
                <li key={i} className={`flex ${t.role === "caller" ? "justify-end" : "justify-start"}`}>
                  <p className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed ${t.role === "caller" ? "rounded-br-md bg-teal-600 text-white" : "rounded-bl-md bg-white/10 text-slate-100"}`}>{t.text}</p>
                </li>
              ))}
              {(phase === "thinking" || phase === "sending") && <li className="flex"><p className="inline-flex items-center gap-2 rounded-2xl bg-white/5 px-4 py-2.5 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> {label[phase]}</p></li>}
              <div ref={endRef} />
            </ol>

            {caseCode ? (
              <div className="rounded-2xl bg-white p-5 text-center text-slate-900">
                <p className="text-sm text-slate-500">Your case ID</p>
                <p className="tabular mt-1 text-3xl font-semibold">{caseCode}</p>
                <button type="button" onClick={() => router.push(`/track/${caseCode}`)} className="mt-4 w-full rounded-xl bg-teal-700 py-3 font-semibold text-white">Track the rescue</button>
              </div>
            ) : (
              <div className="pt-2 text-center">
                <p className="mb-3 flex items-center justify-center gap-1.5 text-xs text-slate-400"><MapPin className="h-3.5 w-3.5" />{point ? "Location found" : "Location: tell us the area and a landmark"}</p>
                <button type="button" onClick={toggleMic} disabled={phase === "thinking" || phase === "sending"}
                  className={`mx-auto grid h-24 w-24 place-items-center rounded-full transition active:scale-95 disabled:opacity-50 ${phase === "listening" ? "animate-pulse bg-red-500 text-white shadow-[0_0_0_14px_rgba(239,68,68,0.15)]" : "bg-teal-500 text-[#03201d] shadow-[0_0_0_12px_rgba(45,212,191,0.12)]"}`}
                  aria-label={phase === "listening" ? "Stop recording" : "Speak"}>
                  {phase === "listening" ? <Square className="h-8 w-8" /> : <Mic className="h-9 w-9" />}
                </button>
                <p className="mt-3 text-sm text-slate-300">{label[phase]}</p>
                <div className="mt-4 flex items-center justify-center gap-4 text-sm">
                  <button type="button" onClick={() => setShowType((s) => !s)} className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white"><Keyboard className="h-4 w-4" /> Type instead</button>
                  <button type="button" onClick={() => { stopSpeaking(); rec.current?.stop(); setTurns([]); setPhase("idle"); }} className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white"><PhoneOff className="h-4 w-4" /> End</button>
                </div>
                {showType && (
                  <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); const t = typed; setTyped(""); send(t); }}>
                    <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type your answer" aria-label="Your answer" className="min-w-0 flex-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-white placeholder:text-slate-500" />
                    <button className="rounded-xl bg-teal-500 px-3 text-[#03201d]" aria-label="Send"><Send className="h-4 w-4" /></button>
                  </form>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
