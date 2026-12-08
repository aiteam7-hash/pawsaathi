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

export type Usage = { provider: "claude" | "gemini"; model: string; inputTokens: number; outputTokens: number; ms: number; costUsd: number };
export type LlmResult<T> = { ok: true; data: T; provider: "claude" | "gemini"; usage: Usage } | { ok: false; error: string; noProvider: boolean };

/** images: data URLs or https URLs, sent in order before the text. only: force one provider (used by evals). */
type Opts<T> = { system: string; text: string; image?: string; images?: string[]; schema: z.ZodType<T>; maxTokens?: number; timeoutMs?: number; only?: "claude" | "gemini" };

// List prices per million tokens, for the cost-per-case estimate (override with env if prices change).
const CLAUDE_IN = Number(process.env.CLAUDE_PRICE_IN) || 3, CLAUDE_OUT = Number(process.env.CLAUDE_PRICE_OUT) || 15;
const GEMINI_IN = Number(process.env.GEMINI_PRICE_IN) || 0, GEMINI_OUT = Number(process.env.GEMINI_PRICE_OUT) || 0; // free tier
const imagesOf = (o: { image?: string; images?: string[] }) => [...(o.images ?? []), ...(o.image ? [o.image] : [])];

let client: Anthropic | null = null;

function parseImage(image?: string) {
  if (!image) return null;
  const m = image.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (m) return { kind: "base64" as const, mime: m[1], data: m[2] };
  if (/^https:\/\//.test(image)) return { kind: "url" as const, url: image };
  return null;
}

async function viaClaude<T>(o: Opts<T>): Promise<{ data: T; usage: Usage }> {
  client ??= new Anthropic({ timeout: o.timeoutMs ?? 45_000, maxRetries: 1 });
  const t0 = Date.now();
  const content: Anthropic.ContentBlockParam[] = [];
  for (const raw of imagesOf(o)) {
    const img = parseImage(raw);
    if (img?.kind === "base64") content.push({ type: "image", source: { type: "base64", media_type: img.mime as "image/jpeg", data: img.data } });
    if (img?.kind === "url") content.push({ type: "image", source: { type: "url", url: img.url } });
  }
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
  const i = res.usage?.input_tokens ?? 0, out = res.usage?.output_tokens ?? 0;
  return { data: res.parsed_output as T, usage: { provider: "claude", model: CLAUDE_MODEL, inputTokens: i, outputTokens: out, ms: Date.now() - t0, costUsd: (i * CLAUDE_IN + out * CLAUDE_OUT) / 1e6 } };
}

async function viaGemini<T>(o: Opts<T>): Promise<{ data: T; usage: Usage }> {
  const t0 = Date.now();
  const parts: object[] = [];
  for (const raw of imagesOf(o)) {
    const img = parseImage(raw);
    if (img?.kind === "base64") parts.push({ inline_data: { mime_type: img.mime, data: img.data } });
    if (img?.kind === "url") {
      const r = await fetch(img.url);
      if (r.ok) parts.push({ inline_data: { mime_type: r.headers.get("content-type") ?? "image/jpeg", data: Buffer.from(await r.arrayBuffer()).toString("base64") } });
    }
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
  const i = body?.usageMetadata?.promptTokenCount ?? 0, out = body?.usageMetadata?.candidatesTokenCount ?? 0;
  return { data: parsed.data, usage: { provider: "gemini", model: GEMINI_MODEL, inputTokens: i, outputTokens: out, ms: Date.now() - t0, costUsd: (i * GEMINI_IN + out * GEMINI_OUT) / 1e6 } };
}

export async function structured<T>(o: Opts<T>): Promise<LlmResult<T>> {
  const s = aiStatus();
  const errors: string[] = [];
  if (s.claude && o.only !== "gemini") {
    try {
      const r = await viaClaude(o);
      return { ok: true, data: r.data, provider: "claude", usage: r.usage };
    } catch (e) {
      errors.push(describe(e));
      console.error("[llm] Claude failed, trying Gemini:", describe(e));
    }
  }
  if (s.gemini && o.only !== "claude") {
    try {
      const r = await viaGemini(o);
      return { ok: true, data: r.data, provider: "gemini", usage: r.usage };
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
