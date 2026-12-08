import { analyseReport } from "@/lib/ai";
import { Action } from "@/lib/schemas";
import { readDb, updateDb } from "@/lib/store";
import { autoDispatch, incidentView, publicView } from "@/lib/view";
import { applyAction, setAnalysis, WorkflowError } from "@/lib/workflow";

export async function POST(req: Request, ctx: RouteContext<"/api/incidents/[id]/actions">) {
  const { id } = await ctx.params;
  const parsed = Action.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid action" }, { status: 400 });
  const action = parsed.data;
  if (!readDb().incidents.some((i) => i.id === id)) return Response.json({ error: "Case not found" }, { status: 404 });

  if (action.type === "retry_analysis") {
    const report = readDb().incidents.find((i) => i.id === id)!.report;
    const analysis = await analyseReport(report);
    const view = updateDb((db) => {
      const inc = db.incidents.find((i) => i.id === id)!;
      setAnalysis(inc, analysis);
      return incidentView(inc, db);
    });
    return Response.json({ incident: publicView(view) });
  }

  try {
    const view = updateDb((db) => {
      const inc = db.incidents.find((i) => i.id === id)!;
      applyAction(inc, action, db.orgs, db.incidents);
      if (action.type === "answer") autoDispatch(inc, db); // answers can raise a case to critical
      return incidentView(inc, db);
    });
    return Response.json({ incident: publicView(view) });
  } catch (e) {
    if (e instanceof WorkflowError) return Response.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
