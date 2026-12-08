import { z } from "zod";
import { applyProposal, proposeActions, recordRun } from "@/lib/agent";
import { getMe } from "@/lib/auth";
import { audit, putState, readDb, stateOf, updateDb } from "@/lib/store";
import { WorkflowError } from "@/lib/workflow";

export const maxDuration = 60;

export async function GET() {
  const db = await readDb();
  if ((await getMe(db))?.role !== "admin") return Response.json({ error: "Admins only" }, { status: 403 });
  return Response.json(stateOf(db, "agent") ?? { id: "agent", autoMode: false, proposals: [] });
}

const Body = z.discriminatedUnion("type", [
  z.object({ type: z.literal("run") }),
  z.object({ type: z.literal("auto"), on: z.boolean() }),
  z.object({ type: z.literal("decide"), id: z.string(), approve: z.boolean() }),
]);

export async function POST(req: Request) {
  const db0 = await readDb();
  const me = await getMe(db0);
  if (me?.role !== "admin") return Response.json({ error: "Admins only" }, { status: 403 });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const a = p.data;

  if (a.type === "run") {
    const run = await proposeActions(db0);
    const r = await updateDb((db) => recordRun(db, run, me.email));
    return Response.json({ ...r, briefing: run.briefing, source: run.source });
  }
  try {
    const r = await updateDb((db) => {
      const state = stateOf(db, "agent") ?? { id: "agent" as const, autoMode: false, proposals: [] };
      if (a.type === "auto") {
        state.autoMode = a.on;
        putState(db, state);
        audit(db, me.email, a.on ? "ai_agent_auto_on" : "ai_agent_auto_off");
        return { ok: true };
      }
      const prop = state.proposals.find((x) => x.id === a.id);
      if (!prop || prop.status !== "pending") throw new WorkflowError("This proposal was already decided");
      prop.decidedBy = me.email;
      prop.decidedAt = new Date().toISOString();
      if (a.approve) {
        try {
          prop.result = applyProposal(db, prop, me.email);
          prop.status = "approved";
        } catch (e) {
          prop.status = "failed";
          prop.result = e instanceof Error ? e.message : "Failed";
        }
      } else prop.status = "rejected";
      putState(db, state);
      audit(db, me.email, a.approve ? "ai_proposal_approved" : "ai_proposal_rejected", prop.orgId, prop.title);
      return { status: prop.status, result: prop.result };
    });
    return Response.json(r);
  } catch (e) {
    if (e instanceof WorkflowError) return Response.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
