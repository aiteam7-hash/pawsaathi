import { z } from "zod";
import { getMe } from "@/lib/auth";
import { EVAL_SET, runEvals } from "@/lib/evals";
import { aiStatus } from "@/lib/llm";
import { audit, putState, readDb, stateOf, updateDb } from "@/lib/store";

export const maxDuration = 60;

/** Public scoreboard: the latest run per provider (keeps the AI honest in front of judges). */
export async function GET() {
  const db = await readDb();
  const runs = stateOf(db, "evals")?.runs ?? [];
  const latest = (["claude", "gemini", "rules"] as const).map((p) => runs.find((r) => r.provider === p)).filter((r) => !!r);
  const me = await getMe(db).catch(() => null);
  return Response.json({ latest, history: runs.map(({ cases: _c, ...r }) => r).slice(0, 20), setSize: EVAL_SET.length, canRun: me?.role === "admin", available: aiStatus() });
}

/** Admin: run the test set against one provider and save the result. */
export async function POST(req: Request) {
  const db = await readDb();
  const me = await getMe(db);
  if (me?.role !== "admin") return Response.json({ error: "Admins only" }, { status: 403 });
  const p = z.object({ provider: z.enum(["claude", "gemini", "rules"]) }).safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Pick a provider" }, { status: 400 });
  const s = aiStatus();
  if ((p.data.provider === "claude" && !s.claude) || (p.data.provider === "gemini" && !s.gemini)) return Response.json({ error: `${p.data.provider} isn't configured` }, { status: 400 });
  const run = await runEvals(p.data.provider, me.email);
  await updateDb((d) => {
    const prev = stateOf(d, "evals")?.runs ?? [];
    putState(d, { id: "evals", runs: [run, ...prev].slice(0, 15) });
    audit(d, me.email, "ai_eval_run", undefined, `${run.provider}: ${run.accuracy.overall}% overall, $${run.costUsd}`);
  });
  return Response.json({ run });
}
