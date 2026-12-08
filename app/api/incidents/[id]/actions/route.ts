import { analyseReport } from "@/lib/ai";
import { canActForOrg, getMe } from "@/lib/auth";
import { appUrl, sendLocalizedMail } from "@/lib/mail";
import { Action } from "@/lib/schemas";
import { readDb, updateDb } from "@/lib/store";
import { autoDispatch, incidentView, publicView } from "@/lib/view";
import { applyAction, setAnalysis, WorkflowError } from "@/lib/workflow";

// Who may do what: reporters (anyone with the case) answer questions and send requests; the org a request
// is for responds and updates; coordinator actions (priority, duplicates, close, notes, rating) are admin-only.
const ORG_ACTIONS = new Set(["respond_request", "set_status", "treatment_update"]);
const ADMIN_ACTIONS = new Set(["override_priority", "link_duplicate", "unlink_duplicate", "close", "note", "rate_org"]);

export async function POST(req: Request, ctx: RouteContext<"/api/incidents/[id]/actions">) {
  const { id } = await ctx.params;
  const parsed = Action.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid action" }, { status: 400 });
  const action = parsed.data;
  const db0 = await readDb();
  const existing = db0.incidents.find((i) => i.id === id);
  if (!existing) return Response.json({ error: "Case not found" }, { status: 404 });
  const me = await getMe(db0);
  const isAdmin = me?.role === "admin";

  if (ORG_ACTIONS.has(action.type) && !canActForOrg(me, (action as { orgId: string }).orgId)) return Response.json({ error: "Only that organisation (signed in and verified) can do this" }, { status: 403 });
  if (ADMIN_ACTIONS.has(action.type) && !isAdmin) return Response.json({ error: "Only an admin can do this" }, { status: 403 });
  if (action.type === "send_request") action.actor = isAdmin ? action.actor || "Coordinator" : "Reporter";
  else if ("actor" in action && isAdmin) action.actor = me!.name || "Admin";

  if (action.type === "retry_analysis") {
    if (!isAdmin && existing.analysis?.status !== "failed") return Response.json({ error: "The analysis already succeeded" }, { status: 409 });
    const analysis = await analyseReport(existing.report);
    const view = await updateDb((db) => {
      const inc = db.incidents.find((i) => i.id === id)!;
      setAnalysis(inc, analysis);
      return incidentView(inc, db);
    });
    return Response.json({ incident: publicView(view) });
  }

  try {
    const before = existing.status;
    const view = await updateDb((db) => {
      const inc = db.incidents.find((i) => i.id === id)!;
      applyAction(inc, action, db.orgs, db.incidents);
      if (action.type === "answer") autoDispatch(inc, db); // answers can raise a case to critical
      return incidentView(inc, db);
    });
    // Tell a verified reporter when a team confirms and when the case ends.
    const to = existing.report.reporterEmail;
    if (to && view.status !== before && ["accepted", "resolved"].includes(view.status)) {
      const team = view.assignedOrg?.name ?? "A rescue team";
      const lang = existing.analysis?.status === "done" ? existing.analysis.language : undefined;
      await sendLocalizedMail(to, `Update on ${view.code}: ${view.status === "accepted" ? "help is confirmed" : "case resolved"}`, [
        view.status === "accepted" ? `${team} has confirmed it will respond to case **${view.code}**.` : `Case **${view.code}** is resolved. Thank you for reporting it.`,
      ], { label: "Open the case", url: `${appUrl(req)}/track/${view.code}` }, lang).catch(() => undefined);
    }
    return Response.json({ incident: isAdmin || me?.role === "org" ? view : publicView(view) });
  } catch (e) {
    if (e instanceof WorkflowError) return Response.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
