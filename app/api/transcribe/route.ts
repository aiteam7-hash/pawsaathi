import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { sarvamConfigured, speechToText } from "@/lib/sarvam";

// Voice → text. Sarvam (22 Indian languages, auto-detected, code-mixed) first, then ElevenLabs Scribe.
// Without either key the form falls back to the browser's own speech recognition.
const MAX_BYTES = 5 * 1024 * 1024;

/** Lets the form decide between server transcription and the browser fallback. */
export function GET() {
  return Response.json({ available: sarvamConfigured() || !!process.env.ELEVENLABS_API_KEY, engine: sarvamConfigured() ? "sarvam" : process.env.ELEVENLABS_API_KEY ? "elevenlabs" : null });
}

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size < 1000) return Response.json({ error: "No audio received. Hold the button a little longer." }, { status: 400 });
  if (audio.size > MAX_BYTES) return Response.json({ error: "Recording too long. Keep it to a sentence or two." }, { status: 413 });
  const lang = String(form?.get("language") ?? "") || undefined;

  if (sarvamConfigured()) {
    try {
      const r = await speechToText(audio, { language: lang && lang !== "auto" ? lang : undefined });
      if (r.text) return Response.json({ text: r.text, language: r.language, engine: "sarvam" });
    } catch (e) {
      console.error("[transcribe] Sarvam failed:", e instanceof Error ? e.message : e);
    }
  }
  if (process.env.ELEVENLABS_API_KEY) {
    try {
      const client = new ElevenLabsClient();
      const result = await client.speechToText.convert({ file: audio, modelId: "scribe_v3" });
      const text = "text" in result ? result.text : "";
      return Response.json({ text: text.trim(), engine: "elevenlabs" });
    } catch (e) {
      console.error("[transcribe] ElevenLabs failed:", e instanceof Error ? e.message : e);
    }
  }
  return Response.json({ error: "Couldn't transcribe that. Please type it instead." }, { status: 502 });
}
