import { getMe } from "@/lib/auth";
import { copilot, type CopilotResult } from "@/lib/copilot";
import { readDb } from "@/lib/store";

// Admin only. The dashboard polls; the copilot only re-thinks when asked (?refresh=1) or every 45 s, to keep AI cost down.
let last: { at: number; result: CopilotResult } | undefined;

export async function GET(req: Request) {
  const db = await readDb();
  if ((await getMe(db))?.role !== "admin") return Response.json({ error: "Admins only" }, { status: 403 });
  const refresh = new URL(req.url).searchParams.get("refresh") === "1";
  if (!refresh && last && Date.now() - last.at < 45_000) return Response.json(last.result);
  const result = await copilot(db);
  last = { at: Date.now(), result };
  return Response.json(result);
}
