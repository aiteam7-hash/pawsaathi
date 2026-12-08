import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { getMe } from "@/lib/auth";
import { impactNarrative, impactStats } from "@/lib/impact";
import { audit, readDb, updateDb } from "@/lib/store";

export const maxDuration = 60;

/** One-click impact report (PDF) for government partners and investors: real numbers plus an AI-written reading. */
export async function GET(req: Request) {
  const db = await readDb();
  const me = await getMe(db);
  if (me?.role !== "admin") return Response.json({ error: "Admins only" }, { status: 403 });
  const url = new URL(req.url);
  const days = Math.min(365, Math.max(1, Number(url.searchParams.get("days")) || 30));
  const audience = url.searchParams.get("for") === "government" ? "a city government / Animal Husbandry department" : "investors and partners";
  const s = impactStats(db, days);
  const n = await impactNarrative(s, audience);

  const pdf = await PDFDocument.create();
  pdf.setTitle(`PawSaathi impact report, last ${days} days`);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 50;
  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;
  const clean = (t: string) => t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/₹/g, "Rs ").replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "?");
  const ensure = (h: number) => { if (y - h < M) { page = pdf.addPage([W, H]); y = H - M; } };
  const text = (t: string, o: { size?: number; f?: PDFFont; color?: [number, number, number]; x?: number; gap?: number } = {}) => {
    const size = o.size ?? 10.5, f = o.f ?? font, x = M + (o.x ?? 0), width = W - M - x;
    for (const para of clean(t).split("\n")) {
      let line = "";
      const flush = () => { ensure(size + 4); page.drawText(line, { x, y: y - size, size, font: f, color: rgb(...(o.color ?? [0.1, 0.12, 0.16])) }); y -= size + 4; line = ""; };
      for (const w of para.split(/\s+/)) { const tt = line ? `${line} ${w}` : w; if (f.widthOfTextAtSize(tt, size) > width && line) { flush(); line = w; } else line = tt; }
      flush();
    }
    y -= o.gap ?? 4;
  };
  const heading = (t: string) => { y -= 10; ensure(30); text(t.toUpperCase(), { f: bold, size: 11, color: [0.06, 0.46, 0.43], gap: 2 }); page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: rgb(0.8, 0.84, 0.88) }); y -= 8; };
  const bullets = (xs: string[]) => xs.forEach((x) => text(`- ${x}`, { x: 8, gap: 1 }));

  // Cover band
  page.drawRectangle({ x: 0, y: H - 130, width: W, height: 130, color: rgb(0.04, 0.07, 0.13) });
  page.drawText("PawSaathi", { x: M, y: H - 60, size: 22, font: bold, color: rgb(0.18, 0.83, 0.75) });
  page.drawText(clean(`Impact report: last ${days} days`), { x: M, y: H - 85, size: 13, font, color: rgb(1, 1, 1) });
  page.drawText(clean(`Prepared ${new Date().toLocaleDateString("en-IN", { dateStyle: "long" })} for ${audience}`), { x: M, y: H - 105, size: 9, font, color: rgb(0.7, 0.75, 0.8) });
  y = H - 160;
  if (n) text(n.headline, { f: bold, size: 14, gap: 8 });

  // KPI grid
  const kpis: [string, string][] = [
    ["Reports", String(s.reports)], ["Resolved", `${s.resolved} (${s.resolutionRate}%)`], ["Treated", String(s.treated)],
    ["Median time to alert a team", s.medianMinutesToRequest === null ? "-" : `${Math.round(s.medianMinutesToRequest)} min`],
    ["Median time to a team accepting", s.medianMinutesToAccept === null ? "-" : `${Math.round(s.medianMinutesToAccept)} min`],
    ["Active verified teams", String(s.activeTeams)], ["Animals recognised (PawPrint ID)", String(s.animalsRecognised)],
    ["AI cost per report", `Rs ${s.ai.costPerReportInr}`],
  ];
  const colW = (W - 2 * M) / 4;
  kpis.forEach(([k, v], i) => {
    if (i % 4 === 0) { ensure(58); if (i) y -= 58; }
    const x = M + (i % 4) * colW;
    page.drawRectangle({ x: x + 2, y: y - 52, width: colW - 4, height: 50, color: rgb(0.95, 0.97, 0.98) });
    page.drawText(clean(v), { x: x + 10, y: y - 24, size: 14, font: bold, color: rgb(0.06, 0.1, 0.16) });
    let label = clean(k); while (font.widthOfTextAtSize(label, 7.5) > colW - 18) label = label.slice(0, -2);
    page.drawText(label, { x: x + 10, y: y - 42, size: 7.5, font, color: rgb(0.4, 0.45, 0.5) });
  });
  y -= 70;

  if (n) {
    heading("Summary"); text(n.summary);
    heading("What went well"); bullets(n.wins);
    heading("Concerns"); bullets(n.concerns);
    heading("Recommendations"); bullets(n.recommendations);
  } else {
    heading("Summary"); text("The AI narrative was unavailable when this report was generated; the figures below come straight from the case records.");
  }
  heading("Hotspots");
  if (!s.hotspots.length) text("Not enough located reports yet.");
  for (const h of s.hotspots) text(`${h.area}: ${h.count} report(s), ${h.urgent} urgent, busiest ${h.peakHours}${h.topTypes.length ? `, mostly ${h.topTypes.join(" and ")}` : ""}`, { x: 8, gap: 1 });
  heading("Animals and languages");
  text(`By animal: ${Object.entries(s.bySpecies).map(([k, v]) => `${k} ${v}`).join(", ") || "-"}`);
  text(`Reported in: ${Object.entries(s.byLanguage).map(([k, v]) => `${k} ${v}`).join(", ") || "-"}`);
  heading("Top rescue teams");
  s.topTeams.forEach((t) => text(`${t.name}: score ${t.score} (${t.tier}), ${t.resolved} resolved`, { x: 8, gap: 1 }));
  if (s.atRiskTeams.length) text(`Teams at risk (low score): ${s.atRiskTeams.join(", ")}`, { color: [0.7, 0.1, 0.1] });
  heading("How the AI is used");
  text(`Claude reads every photo and description (Gemini as backup); fixed rules, not the AI, decide urgency; a person approves every high-risk action. ${s.ai.analysedByAi} report(s) analysed by AI this period for about USD ${s.ai.costUsd}. AI output is a suggestion, never a veterinary diagnosis.`);

  const pages = pdf.getPages();
  pages.forEach((p, i) => p.drawText(`PawSaathi impact report  -  page ${i + 1} of ${pages.length}${n ? `  -  narrative by ${n.provider}` : ""}`, { x: M, y: 25, size: 8, font, color: rgb(0.5, 0.55, 0.6) }));
  const bytes = await pdf.save();
  await updateDb((d) => audit(d, me.email, "impact_report_exported", undefined, `${days} days, for ${audience}`));
  return new Response(Buffer.from(bytes), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="pawsaathi-impact-${days}d.pdf"` } });
}
