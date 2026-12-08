import { proposeActions, recordRun } from "@/lib/agent";
import { readDb, updateDb } from "@/lib/store";

export const maxDuration = 60;

/** Scheduled run of the dispatcher agent (Vercel Cron). Protected by CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const run = await proposeActions(await readDb());
  const r = await updateDb((db) => recordRun(db, run, "Scheduled run"));
  return Response.json(r);
}
