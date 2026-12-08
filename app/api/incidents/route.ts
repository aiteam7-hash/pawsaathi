import { analyseReport } from "@/lib/ai";
import { verifyLocation } from "@/lib/location";
import { CreateIncidentInput } from "@/lib/schemas";
import { readDb, updateDb } from "@/lib/store";
import { autoDispatch, incidentView, publicView } from "@/lib/view";
import { createIncident, setAnalysis } from "@/lib/workflow";

// ?view=public strips reporter contact details for public pages (landing, partner directory).
// shortcut: the full list has no auth because logins are simulated; add real auth before any real deployment.
export async function GET(req: Request) {
  const db = readDb();
  const now = Date.now();
  const pub = new URL(req.url).searchParams.get("view") === "public";
  const incidents = db.incidents.map((i) => incidentView(i, db, now)).sort((a, b) => b.triage.score - a.triage.score);
  return Response.json({ incidents: pub ? incidents.map(publicView) : incidents, orgs: db.orgs, now });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = CreateIncidentInput.safeParse(body);
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid report" }, { status: 400 });

  // 1. Save the original report first: it must survive any AI or lookup failure.
  const inc = updateDb((db) => {
    const created = createIncident(parsed.data, new Set(db.incidents.map((i) => i.code)));
    db.incidents.push(created);
    return created;
  });

  // 2. AI reading and the address/PIN check run side by side; neither can lose the report.
  const r = inc.report;
  const [analysis, place] = await Promise.all([
    analyseReport(r),
    verifyLocation({ lat: r.lat, lng: r.lng, address: r.locationText, pincode: r.pincode }).catch(() => undefined),
  ]);

  const result = updateDb((db) => {
    const stored = db.incidents.find((i) => i.id === inc.id)!;
    setAnalysis(stored, analysis);
    if (place) {
      stored.locationCheck = place.check;
      if (stored.report.lat === undefined && place.point) Object.assign(stored.report, { ...place.point, locationSource: "geocoded" });
    }
    const dispatchedTo = autoDispatch(stored, db);
    return { view: incidentView(stored, db), dispatchedTo };
  });
  return Response.json({ incident: result.view, dispatchedTo: result.dispatchedTo }, { status: 201 });
}
