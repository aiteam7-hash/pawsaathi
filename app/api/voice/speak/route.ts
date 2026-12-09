import { z } from "zod";
import { localizeLines } from "@/lib/localize";
import { sarvamConfigured, textToSpeech, toLangCode } from "@/lib/sarvam";

/**
 * Text → speech in an Indian language with Sarvam. translate: the text is English and should be spoken in `language`.
 * Without Sarvam it still translates and returns the text (no audio), and the browser speaks it.
 */
const Body = z.object({ text: z.string().trim().min(1).max(800), language: z.string().max(10).default("en-IN"), translate: z.boolean().default(false), pace: z.number().min(0.6).max(1.5).default(1) });

export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Nothing to say" }, { status: 400 });
  const lang = toLangCode(p.data.language);
  const text = p.data.translate ? (await localizeLines([p.data.text], lang).catch(() => ({ lines: [p.data.text] }))).lines[0] : p.data.text;
  if (!sarvamConfigured()) return Response.json({ text, language: lang, audio: null });
  try {
    // Codes like PS-1234 are read out character by character.
    const sayable = text.replace(/\*\*(.+?)\*\*/g, (_m, c: string) => c.split("").join(" "));
    const { audio, mime } = await textToSpeech(sayable, lang, p.data.pace);
    return Response.json({ audio, mime, text, language: lang });
  } catch (e) {
    console.error("[speak]", e instanceof Error ? e.message : e);
    return Response.json({ text, language: lang, audio: null });
  }
}
