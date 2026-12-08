import { z } from "zod";
import { canActForOrg, getMe } from "@/lib/auth";
import { localizeLines } from "@/lib/localize";
import { sarvamConfigured, textToSpeech, toLangCode } from "@/lib/sarvam";
import { readDb } from "@/lib/store";
import { effectiveSignals } from "@/lib/triage";
import { EQUIPMENT_WORDS } from "@/lib/languages";

export const maxDuration = 60;

/** Spoken handoff brief for the responding team: what, where, what to bring, how to approach. Logistics only. */
export async function POST(req: Request) {
  const p = z.object({ incidentId: z.string(), language: z.string().max(10).default("en-IN") }).safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const db = await readDb();
  const me = await getMe(db);
  const inc = db.incidents.find((i) => i.id === p.data.incidentId);
  if (!inc) return Response.json({ error: "Case not found" }, { status: 404 });
  const orgId = inc.assignedOrgId ?? inc.requests.find((r) => r.status === "sent")?.orgId;
  if (!me || !(me.role === "admin" || (orgId && canActForOrg(me, orgId)))) return Response.json({ error: "Only the responding team can play this" }, { status: 403 });

  const a = inc.analysis?.status === "done" ? inc.analysis : null;
  const sig = effectiveSignals(inc);
  const signs = (Object.entries(sig) as [string, { value: string }][]).filter(([, v]) => v.value === "yes").map(([k]) => k.replaceAll("_", " "));
  const lines = [
    `Case ${inc.code}.`,
    a ? `A ${a.species === "unknown" ? "animal" : a.species.replace("_", " ")}, ${a.incidentType.replace("_", " ")}.` : "The animal is not clear from the report.",
    signs.length ? `Reported signs: ${signs.join(", ")}.` : "",
    `Location: ${inc.report.locationText || "use the map pin"}${inc.report.pincode ? `, PIN ${inc.report.pincode}` : ""}.`,
    a ? `Bring: ${a.responderBrief.equipment.map((e) => EQUIPMENT_WORDS[e] ?? e).join(", ")}. Team of ${a.responderBrief.teamSize}.` : "",
    ...(a?.responderBrief.approach ?? []).map((x) => `${x}.`),
    inc.canStay === "yes" ? "The reporter can stay with the animal." : "",
  ].filter(Boolean);
  const text = (await localizeLines([lines.join(" ")], p.data.language)).lines[0];
  if (!sarvamConfigured()) return Response.json({ text });
  try {
    const { audio, mime } = await textToSpeech(text, toLangCode(p.data.language), 0.95);
    return Response.json({ text, audio, mime });
  } catch (e) {
    console.error("[brief]", e instanceof Error ? e.message : e);
    return Response.json({ text });
  }
}
