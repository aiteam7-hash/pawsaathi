import { z } from "zod";
import { getMe } from "@/lib/auth";
import { compareAnimalPhotos } from "@/lib/pawprint";
import { readDb } from "@/lib/store";

export const maxDuration = 60;

/** Coordinator tool: do these two reports show the same animal? Compares the photos with AI. A suggestion; a human links. */
export async function POST(req: Request) {
  const db = await readDb();
  const me = await getMe(db);
  if (me?.role !== "admin" && me?.role !== "org") return Response.json({ error: "Sign in first" }, { status: 401 });
  const p = z.object({ a: z.string(), b: z.string() }).safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Pick two reports" }, { status: 400 });
  const a = db.incidents.find((i) => i.id === p.data.a), b = db.incidents.find((i) => i.id === p.data.b);
  if (!a || !b) return Response.json({ error: "Report not found" }, { status: 404 });
  if (!a.report.photo || !b.report.photo) return Response.json({ verdict: "unsure", confidence: 0, reasons: ["One of the reports has no photo, so only place, time and wording can be compared."] });
  const out = await compareAnimalPhotos(a.report.photo, [b.report.photo]);
  const r = out?.results[0];
  if (!r) return Response.json({ error: "AI comparison is unavailable right now" }, { status: 502 });
  return Response.json({ verdict: r.verdict, confidence: r.confidence, reasons: r.reasons, provider: out!.provider });
}
