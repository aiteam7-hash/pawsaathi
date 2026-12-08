import { z } from "zod";
import { localizeLines } from "@/lib/localize";
import { sarvamConfigured, textToSpeech, toLangCode } from "@/lib/sarvam";

/** Text → speech in an Indian language with Sarvam. translate: the text is English and should be spoken in `language`. */
const Body = z.object({ text: z.string().trim().min(1).max(800), language: z.string().max(10).default("en-IN"), translate: z.boolean().default(false), pace: z.number().min(0.6).max(1.5).default(1) });

export async function POST(req: Request) {
  if (!sarvamConfigured()) return Response.json({ error: "Voice isn't set up on this server (add SARVAM_API_KEY)" }, { status: 501 });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Nothing to say" }, { status: 400 });
  const lang = toLangCode(p.data.language);
  try {
    const text = p.data.translate ? (await localizeLines([p.data.text], lang)).lines[0] : p.data.text;
    const { audio, mime } = await textToSpeech(text, lang, p.data.pace);
    return Response.json({ audio, mime, text, language: lang });
  } catch (e) {
    console.error("[speak]", e instanceof Error ? e.message : e);
    return Response.json({ error: "Couldn't create the voice right now" }, { status: 502 });
  }
}
