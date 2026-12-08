import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";

// Voice report -> text with ElevenLabs Scribe (auto-detects English, Hindi, Kannada and mixes).
// Without ELEVENLABS_API_KEY the form falls back to the browser's own speech recognition.
const MAX_BYTES = 5 * 1024 * 1024;

/** Lets the form decide between server transcription and the browser fallback. */
export function GET() {
  return Response.json({ available: !!process.env.ELEVENLABS_API_KEY });
}

export async function POST(req: Request) {
  if (!process.env.ELEVENLABS_API_KEY) return Response.json({ error: "Voice transcription isn't set up" }, { status: 501 });
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size < 1000) return Response.json({ error: "No audio received. Hold the button a little longer." }, { status: 400 });
  if (audio.size > MAX_BYTES) return Response.json({ error: "Recording too long. Keep it to a sentence or two." }, { status: 413 });
  try {
    const client = new ElevenLabsClient();
    const result = await client.speechToText.convert({ file: audio, modelId: "scribe_v3" });
    const text = "text" in result ? result.text : "";
    return Response.json({ text: text.trim() });
  } catch (e) {
    console.error("[transcribe] failed:", e instanceof Error ? e.message : e);
    return Response.json({ error: "Couldn't transcribe that. Please type it instead." }, { status: 502 });
  }
}
