import { readDb } from "@/lib/store";
import { incidentView, publicOrg, publicView } from "@/lib/view";

// Citizen tracking: look up by id or case code, never return reporter contact details.
export async function GET(_req: Request, ctx: RouteContext<"/api/incidents/[id]">) {
  const { id } = await ctx.params;
  const db = await readDb();
  const key = decodeURIComponent(id).toUpperCase();
  const inc = db.incidents.find((i) => i.id === id || i.code === key);
  if (!inc) return Response.json({ error: "No case with that code" }, { status: 404 });
  return Response.json({ incident: publicView(incidentView(inc, db)), orgs: db.orgs.map(publicOrg) });
}
