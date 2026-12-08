import { animalHistory } from "@/lib/pawprint";
import { readDb } from "@/lib/store";

/** Public PawPrint profile: every report of one animal (no reporter contact details). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const db = await readDb();
  const list = animalHistory(id, db.incidents);
  if (!list.length) return Response.json({ error: "No animal with that ID" }, { status: 404 });
  const orgName = (oid?: string) => db.orgs.find((o) => o.id === oid)?.name;
  return Response.json({
    id,
    reports: list.map((i) => ({
      code: i.code, createdAt: i.createdAt, status: i.status, photo: i.report.photo, description: i.report.description, place: i.report.locationText,
      species: i.analysis?.status === "done" ? i.analysis.species : "unknown",
      summary: i.analysis?.status === "done" ? i.analysis.summary : undefined,
      treatedBy: orgName(i.assignedOrgId), treatment: i.treatment ?? [], match: i.animalMatch,
    })),
  });
}
