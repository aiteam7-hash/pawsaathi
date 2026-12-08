import { analyseReport } from "@/lib/ai";
import { CreateIncidentInput } from "@/lib/schemas";
import { readDb, updateDb } from "@/lib/store";
import { incidentView } from "@/lib/view";
import { createIncident, setAnalysis } from "@/lib/workflow";

export async function GET() {
  const db = readDb();
  const now = Date.now();
  const incidents = db.incidents.map((i) => incidentView(i, db, now)).sort((a, b) => b.triage.score - a.triage.score);
  return Response.json({ incidents, orgs: db.orgs, now });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = CreateIncidentInput.safeParse(body);
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid report" }, { status: 400 });

  // 1. Save the original report first: it must survive any AI failure.
  const inc = updateDb((db) => {
    const created = createIncident(parsed.data, new Set(db.incidents.map((i) => i.code)));
    db.incidents.push(created);
    return created;
  });

  // 2. Analyse, then store the derived result next to (not over) the original.
  const analysis = await analyseReport(inc.report);
  const view = updateDb((db) => {
    const stored = db.incidents.find((i) => i.id === inc.id)!;
    setAnalysis(stored, analysis);
    return incidentView(stored, db);
  });
  return Response.json({ incident: view }, { status: 201 });
}
