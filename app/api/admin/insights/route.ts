import { getMe } from "@/lib/auth";
import { computeHotspots, hotspotReading } from "@/lib/hotspots";
import { putState, readDb, stateOf, updateDb } from "@/lib/store";

export const maxDuration = 60;

/** Hotspots (computed live) and the AI's reading of them (cached until refreshed). */
export async function GET() {
  const db = await readDb();
  if ((await getMe(db))?.role !== "admin") return Response.json({ error: "Admins only" }, { status: 403 });
  return Response.json({ hotspots: computeHotspots(db.incidents), reading: stateOf(db, "insights") ?? null, orgs: db.orgs.filter((o) => (o.status ?? "active") === "active").map((o) => ({ id: o.id, name: o.name, lat: o.lat, lng: o.lng })) });
}

export async function POST() {
  const db = await readDb();
  if ((await getMe(db))?.role !== "admin") return Response.json({ error: "Admins only" }, { status: 403 });
  const r = await hotspotReading(computeHotspots(db.incidents), db.orgs, db.incidents);
  if (!r) return Response.json({ error: "The AI couldn't read the hotspots right now" }, { status: 502 });
  const reading = { id: "insights" as const, at: new Date().toISOString(), narrative: r.narrative, recommendations: r.recommendations, provider: r.provider };
  await updateDb((d) => putState(d, reading));
  return Response.json({ reading });
}
