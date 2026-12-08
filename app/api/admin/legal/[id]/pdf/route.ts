import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage } from "pdf-lib";
import { getMe } from "@/lib/auth";
import { orgScore, TIER_LABEL } from "@/lib/scoring";
import { audit, readDb, updateDb } from "@/lib/store";

/** Builds the complaint file for a legal case as a PDF. Nothing is submitted anywhere: the admin downloads it. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const db = await readDb();
  const me = await getMe(db);
  if (me?.role !== "admin") return Response.json({ error: "Admins only" }, { status: 403 });
  const lc = db.legalCases.find((x) => x.id === id);
  if (!lc) return Response.json({ error: "Case not found" }, { status: 404 });
  const org = db.orgs.find((o) => o.id === lc.orgId);

  const pdf = await PDFDocument.create();
  pdf.setTitle(`${lc.ref} ${lc.title}`);
  pdf.setAuthor("PawSaathi admin");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 50;
  let page = pdf.addPage([W, H]);
  let y = H - M;

  // Standard PDF fonts only cover Latin-1; anything else (e.g. Devanagari) is replaced so the file always builds.
  const clean = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "?");
  const ensure = (h: number) => { if (y - h < M) { page = pdf.addPage([W, H]); y = H - M; } };
  const wrap = (text: string, f: PDFFont, size: number, width: number) => {
    const out: string[] = [];
    for (const para of clean(text).split("\n")) {
      let line = "";
      for (const word of para.split(/\s+/)) {
        const t = line ? `${line} ${word}` : word;
        if (f.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = word; } else line = t;
      }
      out.push(line);
    }
    return out;
  };
  const text = (s: string, o: { size?: number; f?: PDFFont; color?: [number, number, number]; indent?: number; gap?: number } = {}) => {
    const size = o.size ?? 10.5, f = o.f ?? font, x = M + (o.indent ?? 0);
    for (const line of wrap(s, f, size, W - M - x)) {
      ensure(size + 4);
      page.drawText(line, { x, y: y - size, size, font: f, color: rgb(...(o.color ?? [0.1, 0.12, 0.16])) });
      y -= size + 4;
    }
    y -= o.gap ?? 4;
  };
  const heading = (s: string) => { y -= 8; ensure(30); text(s.toUpperCase(), { f: bold, size: 11, color: [0.06, 0.46, 0.43], gap: 2 }); page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: rgb(0.8, 0.84, 0.88) }); y -= 8; };
  const field = (k: string, v: string) => text(`${k}: ${v || "-"}`);
  const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "-");

  // Cover
  text("COMPLAINT REGARDING ANIMAL RESCUE MISCONDUCT", { f: bold, size: 15 });
  text(`${lc.ref}  |  Status: ${lc.status.toUpperCase()}  |  Prepared ${fmt(new Date().toISOString())}`, { size: 9, color: [0.4, 0.45, 0.5], gap: 10 });
  text(lc.title, { f: bold, size: 13, gap: 8 });
  field("To", lc.authority || "The concerned authority (Animal Welfare Board of India / District SPCA / Police)");
  field("From (complainant)", lc.complainant || "PawSaathi administration");
  field("Against", `${lc.orgName}${org?.registrationNumber ? ` (Reg. no. ${org.registrationNumber})` : ""}`);
  if (org) {
    field("Address", org.address);
    field("Contact", `${org.phone}${org.ownerEmail ? `, ${org.ownerEmail}` : ""}`);
    field("Registered on platform", fmt(org.registeredAt));
    field("Current platform status", `${org.status ?? "active"}${org.statusReason ? ` (${org.statusReason})` : ""}`);
  }

  heading("Allegations");
  if (lc.allegations.length) lc.allegations.forEach((a) => text(`- ${a}`, { indent: 8, gap: 1 }));
  else text("None selected.");

  heading("Statement of facts");
  text(lc.summary || "(No statement written.)");

  if (org) {
    const sc = orgScore(org, db.incidents);
    heading("Platform performance record");
    text(`Rescue score ${sc.score}/100 (${TIER_LABEL[sc.tier]}). Requests received ${sc.stats.requests}, accepted ${sc.stats.accepted}, declined ${sc.stats.declined}, left unanswered ${sc.stats.ignored}, resolved ${sc.stats.resolved}, animal not found ${sc.stats.cannotLocate}.${sc.stats.avgStars !== null ? ` Average rating ${sc.stats.avgStars.toFixed(1)}/5 over ${sc.stats.rated} case(s).` : ""}`);
    for (const adj of org.scoreAdjustments ?? []) text(`- ${fmt(adj.at)}: admin adjustment ${adj.delta > 0 ? "+" : ""}${adj.delta} (${adj.reason})`, { indent: 8, size: 9.5, gap: 1 });
  }

  const cases = lc.incidentCodes.map((c) => db.incidents.find((i) => i.code === c)).filter((i) => !!i);
  if (cases.length) {
    heading("Related rescue cases");
    for (const inc of cases) {
      text(`${inc.code}  |  reported ${fmt(inc.createdAt)}  |  status ${inc.status}`, { f: bold, gap: 1 });
      text(`Report: ${inc.report.description || "(photo only)"}`, { indent: 8, gap: 1 });
      text(`Location: ${inc.report.locationText || (inc.report.lat ? `${inc.report.lat.toFixed(5)}, ${inc.report.lng?.toFixed(5)}` : "-")}`, { indent: 8, gap: 1 });
      if (inc.analysis?.status === "done") text(`AI reading (suggestion, not a diagnosis): ${inc.analysis.summary}`, { indent: 8, gap: 1 });
      for (const e of inc.events) text(`${fmt(e.at)}  ${e.actor}: ${e.note ?? e.type}`, { indent: 16, size: 9, gap: 0 });
      y -= 6;
    }
  }

  if (lc.evidence.length) {
    heading("Evidence");
    let n = 1;
    for (const ev of lc.evidence) {
      text(`Exhibit ${n++}: ${ev.caption || "(no caption)"}  (added ${fmt(ev.addedAt)})`, { f: bold, gap: 2 });
      if (ev.text) text(ev.text, { indent: 8 });
      if (ev.image) {
        try {
          const bytes = ev.image.startsWith("data:") ? Buffer.from(ev.image.split(",")[1], "base64") : new Uint8Array(await (await fetch(ev.image)).arrayBuffer());
          const img: PDFImage = /^data:image\/png|\.png$/i.test(ev.image) ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
          const scale = Math.min((W - 2 * M) / img.width, 300 / img.height, 1);
          ensure(img.height * scale + 10);
          page.drawImage(img, { x: M, y: y - img.height * scale, width: img.width * scale, height: img.height * scale });
          y -= img.height * scale + 10;
        } catch {
          text("(image could not be embedded)", { indent: 8, size: 9 });
        }
      }
    }
  }

  heading("Declaration");
  text("I state that the facts above are true to the best of my knowledge, based on the records of the PawSaathi rescue coordination platform. Platform records (timestamps, case history) are system-generated and available on request.");
  y -= 30;
  ensure(40);
  text("Signature: ____________________________          Date: ________________");
  text(`Name: ${lc.complainant || ""}`);

  const pages = pdf.getPages();
  pages.forEach((p, i) => p.drawText(clean(`${lc.ref}  -  page ${i + 1} of ${pages.length}  -  generated by PawSaathi`), { x: M, y: 25, size: 8, font, color: rgb(0.5, 0.55, 0.6) }));

  const bytes = await pdf.save();
  await updateDb((d) => audit(d, me.email, "legal_pdf_exported", lc.orgId, lc.ref));
  return new Response(Buffer.from(bytes), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${lc.ref}.pdf"` } });
}
