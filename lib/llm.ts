import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

/**
 * One structured-output call with a provider chain: Claude (main) → Gemini (backup).
 * Callers keep their own deterministic fallback for when both are unavailable.
 */
export const CLAUDE_MODEL = process.env.AI_MODEL || "claude-sonnet-5-5";
export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

export const aiStatus = () => ({
  claude: !!process.env.ANTHROPIC_API_KEY && process.env.AI_MODE !== "demo",
  gemini: !!process.env.GEMINI_API_KEY && process.env.AI_MODE !== "demo",
  claudeModel: CLAUDE_MODEL,
  geminiModel: GEMINI_MODEL,
});

export type LlmResult<T> = { ok: true; data: T; provider: "claude" | "gemini" } | { ok: false; error: string; noProvider: boolean };

type Opts<T> = { system: string; text: string; image?: string; schema: z.ZodType<T>; maxTokens?: number; timeoutMs?: number };

let client: Anthropic | null = null;

function parseImage(image?: string) {
  if (!image) return null;
  const m = image.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (m) return { kind: "base64" as const, mime: m[1], data: m[2] };
  if (/^https:\/\//.test(image)) return { kind: "url" as const, url: image };
  return null;
}

async function viaClaude<T>(o: Opts<T>): Promise<T> {
  client ??= new Anthropic({ timeout: o.timeoutMs ?? 45_000, maxRetries: 1 });
  const img = parseImage(o.image);
  const content: Anthropic.ContentBlockParam[] = [];
  if (img?.kind === "base64") content.push({ type: "image", source: { type: "base64", media_type: img.mime as "image/jpeg", data: img.data } });
  if (img?.kind === "url") content.push({ type: "image", source: { type: "url", url: img.url } });
  content.push({ type: "text", text: o.text });
  const res = await client.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: o.maxTokens ?? 4000,
    system: o.system,
    output_config: { effort: "low", format: zodOutputFormat(o.schema) },
    messages: [{ role: "user", content }],
  });
  if (res.stop_reason === "refusal") throw new Error("Claude declined");
  if (!res.parsed_output) throw new Error("Claude returned an invalid result");
  return res.parsed_output as T;
}

async function viaGemini<T>(o: Opts<T>): Promise<T> {
  const img = parseImage(o.image);
  const parts: object[] = [];
  if (img?.kind === "base64") parts.push({ inline_data: { mime_type: img.mime, data: img.data } });
  if (img?.kind === "url") {
    const r = await fetch(img.url);
    if (r.ok) parts.push({ inline_data: { mime_type: r.headers.get("content-type") ?? "image/jpeg", data: Buffer.from(await r.arrayBuffer()).toString("base64") } });
  }
  const schema = JSON.stringify(z.toJSONSchema(o.schema));
  parts.push({ text: `${o.text}\n\nReply with ONLY a JSON object matching this JSON Schema:\n${schema}` });
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: o.system }] },
      contents: [{ role: "user", parts }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(o.timeoutMs ?? 45_000),
  });
  if (!res.ok) throw new Error(`Gemini error ${res.status}`);
  const body = await res.json();
  const text: string = body?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  const parsed = o.schema.safeParse(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")));
  if (!parsed.success) throw new Error("Gemini returned an invalid result");
  return parsed.data;
}

export async function structured<T>(o: Opts<T>): Promise<LlmResult<T>> {
  const s = aiStatus();
  const errors: string[] = [];
  if (s.claude) {
    try {
      return { ok: true, data: await viaClaude(o), provider: "claude" };
    } catch (e) {
      errors.push(describe(e));
      console.error("[llm] Claude failed, trying Gemini:", describe(e));
    }
  }
  if (s.gemini) {
    try {
      return { ok: true, data: await viaGemini(o), provider: "gemini" };
    } catch (e) {
      errors.push(describe(e));
      console.error("[llm] Gemini failed:", describe(e));
    }
  }
  return { ok: false, error: errors[0] ?? "No AI provider configured", noProvider: !s.claude && !s.gemini };
}

function describe(e: unknown) {
  if (e instanceof Anthropic.AuthenticationError) return "AI key rejected";
  if (e instanceof Anthropic.RateLimitError) return "AI rate limit reached";
  if (e instanceof Anthropic.APIConnectionError) return "Could not reach the AI service";
  if (e instanceof Anthropic.APIError) return `AI service error (${e.status})`;
  return e instanceof Error ? e.message : "AI analysis is unavailable right now";
}
