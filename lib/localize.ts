import { z } from "zod";
import { structured } from "./llm";
import { LANGUAGES, sarvamConfigured, toLangCode, translate, type LangCode } from "./sarvam";

/**
 * Puts short messages into the reporter's language. Sarvam first (native Indian-language translation),
 * then Claude/Gemini, then the English original. Never fails.
 * Text between ** ** (case codes, access codes) is kept exactly as written.
 */
export async function localizeLines(lines: string[], lang?: string | null): Promise<{ lines: string[]; language: LangCode }> {
  const target = toLangCode(lang);
  if (target === "en-IN") return { lines, language: target };
  const keep = (s: string) => s.replace(/\*\*(.+?)\*\*/g, "⟦$1⟧");
  const restore = (s: string) => s.replace(/⟦(.+?)⟧/g, "**$1**");
  if (sarvamConfigured()) {
    try {
      return { lines: await Promise.all(lines.map(async (l) => (l ? restore(await translate(keep(l), target, "en-IN")) : l))), language: target };
    } catch (e) {
      console.error("[localize] Sarvam failed, trying LLM:", e instanceof Error ? e.message : e);
    }
  }
  const name = LANGUAGES.find((l) => l.code === target)!.name;
  const res = await structured({
    system: `Translate each line into simple, warm ${name} for a member of the public in India. Keep anything inside ⟦ ⟧ exactly as written. Keep the same number of lines, in order. Never add medical advice.`,
    text: JSON.stringify(lines.map(keep)),
    schema: z.object({ lines: z.array(z.string()) }),
    maxTokens: 1500,
  });
  if (res.ok && res.data.lines.length === lines.length) return { lines: res.data.lines.map(restore), language: target };
  return { lines, language: "en-IN" };
}
