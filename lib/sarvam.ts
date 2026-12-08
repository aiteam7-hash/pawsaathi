/**
 * Sarvam AI: Indian-language speech and translation (https://docs.sarvam.ai).
 * - speechToText: saaras:v4, auto-detects 22 Indian languages + English, code-mixed speech too
 * - textToSpeech: bulbul:v3 voices in 11 languages
 * - translate: mayura:v1 / sarvam-translate:v1
 * Server-only. Set SARVAM_API_KEY. Every function throws on failure so callers can fall back.
 */
import { LANGUAGES } from "./languages";

export { LANGUAGES };
const BASE = "https://api.sarvam.ai";
export const sarvamConfigured = () => !!process.env.SARVAM_API_KEY;
const headers = () => ({ "api-subscription-key": process.env.SARVAM_API_KEY! });
export type LangCode = (typeof LANGUAGES)[number]["code"];

/** "hi", "hi-IN", "mixed" or anything else → a Sarvam language code (English when unknown). */
export function toLangCode(lang?: string | null): LangCode {
  if (!lang) return "en-IN";
  const l = lang.toLowerCase();
  const hit = LANGUAGES.find((x) => x.code.toLowerCase() === l || x.iso === l || x.iso === l.split("-")[0]);
  return hit?.code ?? "en-IN";
}

async function fail(r: Response, what: string): Promise<never> {
  const body = await r.json().catch(() => ({}));
  throw new Error(`Sarvam ${what} failed (${r.status}): ${body?.error?.message ?? r.statusText}`);
}

export async function speechToText(audio: Blob, opts: { translate?: boolean; language?: string } = {}) {
  const fd = new FormData();
  fd.append("file", audio, "speech.webm");
  fd.append("model", "saaras:v4");
  fd.append("mode", opts.translate ? "translate" : "transcribe");
  fd.append("language_code", opts.language ?? "unknown");
  fd.append("keyterms", JSON.stringify(["dog", "cow", "snake", "cobra", "monkey", "puppy", "kitten", "bleeding", "accident", "drain", "PIN code"]));
  const r = await fetch(`${BASE}/speech-to-text`, { method: "POST", headers: headers(), body: fd, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) await fail(r, "speech-to-text");
  const d = await r.json();
  return { text: String(d.transcript ?? "").trim(), language: (d.language_code as string | null) ?? null };
}

const VOICE: Partial<Record<LangCode, string>> = {}; // per-language overrides; default below
export async function textToSpeech(text: string, language: LangCode, pace = 1) {
  const r = await fetch(`${BASE}/text-to-speech`, {
    method: "POST",
    headers: { ...headers(), "content-type": "application/json" },
    body: JSON.stringify({ text: text.slice(0, 2400), language_code: language, model: "bulbul:v3", speaker: VOICE[language] ?? process.env.SARVAM_SPEAKER ?? "priya", pace, speech_sample_rate: 22050 }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) await fail(r, "text-to-speech");
  const d = await r.json();
  return { audio: (d.audios as string[]).join(""), mime: "audio/wav" };
}

export async function translate(text: string, target: LangCode, source: LangCode | "auto" = "auto") {
  if (source === target || !text.trim()) return text;
  const r = await fetch(`${BASE}/translate`, {
    method: "POST",
    headers: { ...headers(), "content-type": "application/json" },
    body: JSON.stringify({ input: text.slice(0, 1000), source_language_code: source, target_language_code: target, model: "mayura:v1", mode: "modern-colloquial" }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) await fail(r, "translate");
  return String((await r.json()).translated_text ?? text);
}
