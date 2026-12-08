import { after } from "next/server";
import { analyseReport } from "@/lib/ai";
import { findSameAnimal } from "@/lib/pawprint";
import { canActForOrg, getMe, getSession } from "@/lib/auth";
import { verifyLocation } from "@/lib/location";
import { appUrl, sendLocalizedMail } from "@/lib/mail";
import { CreateIncidentInput } from "@/lib/schemas";
import { orgScore } from "@/lib/scoring";
import { verifyToken } from "@/lib/security";
import { readDb, updateDb } from "@/lib/store";
import { autoDispatch, incidentView, publicOrg, publicView } from "@/lib/view";
import { createIncident, setAnalysis } from "@/lib/workflow";

// ?view=public: anyone (no reporter contact details). Full view: admins see everything, a verified org sees the cases sent to it.
export async function GET(req: Request) {
  const db = await readDb();
  const now = Date.now();
  if (new URL(req.url).searchParams.get("view") === "public") {
    const incidents = db.incidents.map((i) => publicView(incidentView(i, db, now))).sort((a, b) => b.triage.score - a.triage.score);
    return Response.json({ incidents, orgs: db.orgs.filter((o) => (o.status ?? "active") === "active").map(publicOrg), now });
  }
  const me = await getMe(db);
  if (!me || me.role === "user") return Response.json({ error: "Sign in as an organisation or admin" }, { status: 401 });
  let list = db.incidents;
  if (me.role === "org") {
    if (!canActForOrg(me, me.org!.id)) return Response.json({ error: "Your organisation account isn't active" }, { status: 403 });
    list = list.filter((i) => i.assignedOrgId === me.org!.id || i.requests.some((r) => r.orgId === me.org!.id));
  }
  const incidents = list.map((i) => incidentView(i, db, now)).sort((a, b) => b.triage.score - a.triage.score);
  const orgs = me.role === "admin" ? db.orgs : db.orgs.filter((o) => o.id === me.org!.id);
  const scores = Object.fromEntries(orgs.map((o) => [o.id, orgScore(o, db.incidents, now)]));
  return Response.json({ incidents, orgs, scores, viewer: me.role, now });
}

export const maxDuration = 60;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = CreateIncidentInput.safeParse(body);
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid report" }, { status: 400 });
  const input = parsed.data;

  // An email is kept only if it was verified: by an emailed code, or because the reporter signed in with Google.
  if (input.reporterEmail) {
    const session = await getSession();
    const tok = verifyToken<{ email: string; purpose: string }>(input.emailToken);
    const ok = session?.email === input.reporterEmail || (tok?.purpose === "reporter-email" && tok.email === input.reporterEmail);
    if (!ok) return Response.json({ error: "Verify your email with the code we sent, or leave it empty" }, { status: 400 });
  }

  // 1. Save the original report first: it must survive any AI or lookup failure.
  const inc = await updateDb((db) => {
    const created = createIncident(input, new Set(db.incidents.map((i) => i.code)));
    db.incidents.push(created);
    return structuredClone(created);
  });

  // 2. AI reading and the address/PIN check run side by side; neither can lose the report.
  const r = inc.report;
  const [analysis, place] = await Promise.all([
    analyseReport(r),
    verifyLocation({ lat: r.lat, lng: r.lng, address: r.locationText, pincode: r.pincode }).catch(() => undefined),
  ]);

  const result = await updateDb((db) => {
    const stored = db.incidents.find((i) => i.id === inc.id)!;
    setAnalysis(stored, analysis);
    if (place) {
      stored.locationCheck = place.check;
      if (stored.report.lat === undefined && place.point) Object.assign(stored.report, { ...place.point, locationSource: "geocoded" });
    }
    const dispatchedTo = autoDispatch(stored, db);
    return { view: incidentView(stored, db), dispatchedTo };
  });

  // 3. Confirmation email with the case ID (never blocks or fails the report).
  if (inc.report.reporterEmail) {
    const a = analysis.status === "done" ? analysis : null;
    await sendLocalizedMail(inc.report.reporterEmail, `Your rescue report ${inc.code} was received`, [
      "Thank you for helping an animal in need.",
      `Your case ID is **${inc.code}**`,
      a ? `What we understood: ${a.summary}` : "",
      result.dispatchedTo ? `We have alerted ${result.dispatchedTo}. The tracking page shows when they confirm.` : "Our coordinators are finding the right rescue team now.",
      "Keep a safe distance from the animal and stay nearby if you can.",
    ], { label: "Track your case", url: `${appUrl(req)}/track/${inc.code}` }, a?.language).catch(() => undefined);
  }
  // 4. PawPrint ID after the response: is this an animal we've seen before? (photo comparison, never blocks the reporter)
  if (inc.report.photo && analysis.status === "done") {
    after(async () => {
      try {
        const db = await readDb();
        const me = db.incidents.find((i) => i.id === inc.id);
        if (!me) return;
        const m = await findSameAnimal(me, db.incidents);
        if (!m) return;
        await updateDb((d) => {
          const a = d.incidents.find((i) => i.id === inc.id), b = d.incidents.find((i) => i.id === m.matchId);
          if (!a || !b) return;
          b.animalId ??= b.id;
          a.animalId = m.animalId;
          a.animalMatch = m.info;
          a.events.push({ at: m.info.at, actor: "PawPrint AI", type: "animal_matched", note: `Looks like the same animal as ${m.info.code} (${Math.round(m.info.confidence * 100)}%): ${m.info.reasons.join("; ")}` });
        });
      } catch (e) {
        console.error("[pawprint]", e instanceof Error ? e.message : e);
      }
    });
  }
  return Response.json({ incident: publicView(result.view), dispatchedTo: result.dispatchedTo }, { status: 201 });
}
