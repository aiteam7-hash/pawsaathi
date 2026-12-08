import { getMe } from "@/lib/auth";
import { buildSurgeIncident } from "@/lib/seed";
import { readDb, updateDb } from "@/lib/store";

// Admin only. Adds one simulated report per call; the dashboard calls it repeatedly to stage a surge.
export async function POST(req: Request) {
  if ((await getMe(await readDb()))?.role !== "admin") return Response.json({ error: "Admins only" }, { status: 403 });
  const n = Number(new URL(req.url).searchParams.get("n")) || 0;
  const inc = await updateDb((db) => {
    const created = buildSurgeIncident(n, new Set(db.incidents.map((i) => i.code)));
    db.incidents.push(created);
    return created;
  });
  return Response.json({ id: inc.id, code: inc.code }, { status: 201 });
}
