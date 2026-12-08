import { buildSurgeIncident } from "@/lib/seed";
import { updateDb } from "@/lib/store";

// Adds one simulated report per call; the dashboard calls it repeatedly to stage a surge.
export async function POST(req: Request) {
  const n = Number(new URL(req.url).searchParams.get("n")) || 0;
  const inc = updateDb((db) => {
    const created = buildSurgeIncident(n, new Set(db.incidents.map((i) => i.code)));
    db.incidents.push(created);
    return created;
  });
  return Response.json({ id: inc.id, code: inc.code }, { status: 201 });
}
