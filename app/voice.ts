"use client";
/** Speaks text through the server (Sarvam voices in Indian languages); falls back to the browser's own voice. */
let current: HTMLAudioElement | null = null;

export function stopSpeaking() {
  current?.pause();
  current = null;
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

/** onText: called as soon as the final (translated) text is known, before the audio finishes. */
export async function speak(text: string, language = "en-IN", opts: { translate?: boolean; onText?: (t: string) => void } = {}): Promise<{ text: string; engine: "sarvam" | "browser" }> {
  stopSpeaking();
  try {
    const r = await fetch("/api/voice/speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, language, translate: !!opts.translate }) });
    if (r.ok) {
      const d = await r.json();
      opts.onText?.(d.text ?? text);
      if (d.audio) {
        const audio = new Audio(`data:${d.mime};base64,${d.audio}`);
        current = audio;
        const ended = new Promise<void>((res) => { audio.addEventListener("ended", () => res(), { once: true }); audio.addEventListener("pause", () => res(), { once: true }); });
        await audio.play();
        await ended;
        return { text: d.text, engine: "sarvam" };
      }
      text = d.text ?? text; // translated by the server, spoken by the browser below
    }
  } catch {
    /* fall through to the browser voice */
  }
  if (typeof speechSynthesis === "undefined") throw new Error("This browser can't speak");
  await new Promise<void>((res) => {
    const u = new SpeechSynthesisUtterance(text.replace(/\*\*/g, ""));
    u.lang = language;
    u.onend = () => res();
    u.onerror = () => res();
    // Some browsers never fire onend (e.g. no voice for the language): don't let the conversation hang.
    setTimeout(res, Math.min(20_000, 2_000 + text.length * 90));
    speechSynthesis.speak(u);
  });
  return { text, engine: "browser" };
}
