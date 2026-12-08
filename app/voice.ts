"use client";
/** Speaks text through the server (Sarvam voices in Indian languages); falls back to the browser's own voice. */
let current: HTMLAudioElement | null = null;

export function stopSpeaking() {
  current?.pause();
  current = null;
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

export async function speak(text: string, language = "en-IN", opts: { translate?: boolean } = {}): Promise<{ text: string; engine: "sarvam" | "browser" }> {
  stopSpeaking();
  try {
    const r = await fetch("/api/voice/speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, language, translate: !!opts.translate }) });
    if (r.ok) {
      const d = await r.json();
      current = new Audio(`data:${d.mime};base64,${d.audio}`);
      await current.play();
      await new Promise<void>((res) => current!.addEventListener("ended", () => res(), { once: true }));
      return { text: d.text, engine: "sarvam" };
    }
  } catch {
    /* fall through to the browser voice */
  }
  if (typeof speechSynthesis === "undefined") throw new Error("This browser can't speak");
  await new Promise<void>((res) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = language;
    u.onend = () => res();
    u.onerror = () => res();
    speechSynthesis.speak(u);
  });
  return { text, engine: "browser" };
}
