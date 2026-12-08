import type { PublicIncidentView } from "./view";
import { LEVEL_LABEL, QUESTIONS } from "./triage";

/** The structured rescue request a citizen can send or paste into WhatsApp. */
export function rescueRequestText(v: PublicIncidentView, origin: string) {
  const a = v.analysis?.status === "done" ? v.analysis : null;
  const signs = QUESTIONS.filter((q) => v.signals[q.key].value === "yes").map((q) => q.label);
  const { lat, lng, locationText } = v.report;
  return [
    `🐾 ANIMAL RESCUE REQUEST: ${v.code}`,
    `Urgency (AI-assisted, unconfirmed): ${LEVEL_LABEL[v.triage.level].toUpperCase()}`,
    a ? `Animal: ${a.species} (likely) · Situation: ${a.incidentType.replace("_", " ")}` : "Animal: not yet assessed",
    signs.length ? `Danger signs: ${signs.join("; ")}` : "Danger signs: none confirmed yet",
    a ? `Summary: ${a.summary}` : "",
    `Reporter's words: "${v.report.description}"`,
    `Location: ${locationText || "see map"}${lat !== undefined ? ` https://maps.google.com/?q=${lat},${lng}` : ""}`,
    v.canStay ? `Reporter can stay nearby: ${v.canStay}` : "",
    `Track / update: ${origin}/track/${v.code}`,
    `Note: AI assessment, not a veterinary diagnosis.`,
  ].filter(Boolean).join("\n");
}
