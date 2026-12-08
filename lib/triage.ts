import { LEVELS, type Answer, type Incident, type Level, type SignalKey } from "./schemas";

// Fixed question bank, ordered by importance. The AI decides which are still unknown; the wording never changes.
export const QUESTIONS: { key: SignalKey; text: string; label: string }[] = [
  { key: "breathing_difficulty", text: "Is it struggling to breathe?", label: "Struggling to breathe" },
  { key: "bleeding", text: "Is it bleeding heavily?", label: "Bleeding heavily" },
  { key: "in_traffic", text: "Is it on or right next to a busy road?", label: "On or next to a busy road" },
  { key: "cannot_move", text: "Is it unable to stand or move?", label: "Unable to stand or move" },
  { key: "trapped", text: "Is it stuck (drain, well, wire, kite string, height)?", label: "Stuck or trapped" },
  { key: "human_risk", text: "Is anyone at risk from the animal (bite, venomous snake)?", label: "Risk to people nearby" },
  { key: "young_alone", text: "Is it a baby with no mother around?", label: "Baby without its mother" },
];
export const MAX_QUESTIONS = 3;

export type SignalState = { value: "yes" | "no" | "unknown"; source: "photo" | "text" | "answer" | null; evidence?: string };

const fromAnswer = (a: Answer): SignalState["value"] => (a === "unsure" ? "unknown" : a);

/** Citizen answer wins over the AI reading; otherwise the AI value, otherwise unknown. */
export function effectiveSignals(inc: Pick<Incident, "analysis" | "answers">): Record<SignalKey, SignalState> {
  const out = {} as Record<SignalKey, SignalState>;
  for (const { key } of QUESTIONS) {
    const ans = inc.answers[key];
    const ai = inc.analysis?.status === "done" ? inc.analysis.signals.find((s) => s.key === key) : undefined;
    if (ans && ans !== "unsure") out[key] = { value: fromAnswer(ans), source: "answer" };
    else if (ai && ai.value !== "unknown") out[key] = { value: ai.value, source: ai.source, evidence: ai.evidence };
    else out[key] = { value: "unknown", source: null };
  }
  return out;
}

/** Follow-up questions for signals the AI could not establish and the citizen hasn't answered. */
export function pickFollowUps(inc: Pick<Incident, "analysis" | "answers">) {
  const sig = effectiveSignals(inc);
  return QUESTIONS.filter((q) => sig[q.key].value === "unknown" && inc.answers[q.key] === undefined).slice(0, MAX_QUESTIONS);
}

export type Triage = { level: Level; score: number; reasons: string[]; overridden: boolean; aiLevel: Level };

const BASE: Record<Level, number> = { critical: 400, high: 300, needs_info: 250, medium: 200, low: 100 };
export const LEVEL_LABEL: Record<Level, string> = { critical: "Critical", high: "High", needs_info: "Needs info", medium: "Medium", low: "Low" };

const SOURCE_LABEL = { photo: "seen in photo", text: "from description", answer: "reporter's answer" } as const;

export function triage(inc: Incident, linked: Incident[] = [], now = Date.now()): Triage {
  const sig = effectiveSignals(inc);
  const yes = (k: SignalKey) => sig[k].value === "yes";
  const why = (k: SignalKey) => `${QUESTIONS.find((q) => q.key === k)!.label} (${SOURCE_LABEL[sig[k].source!]})`;
  const reasons: string[] = [];
  const a = inc.analysis;
  let level: Level;

  const critical = (["breathing_difficulty", "bleeding"] as const).filter(yes);
  const high = (["cannot_move", "trapped", "in_traffic", "human_risk"] as const).filter(yes);

  if (critical.length || (yes("cannot_move") && yes("in_traffic"))) {
    level = "critical";
    critical.forEach((k) => reasons.push(why(k)));
    if (yes("cannot_move") && yes("in_traffic")) reasons.push(`${why("cannot_move")} + ${why("in_traffic")}`);
  } else if (high.length || (a?.status === "done" && a.incidentType === "road_accident")) {
    level = "high";
    high.forEach((k) => reasons.push(why(k)));
    if (a?.status === "done" && a.incidentType === "road_accident") reasons.push("Looks like a road accident (AI reading)");
  } else if (!a || a.status === "failed") {
    level = "needs_info";
    reasons.push(a?.status === "failed" ? "AI analysis failed, so a person needs to review this" : "Not analysed yet");
  } else if (a.species === "unknown" && Object.values(sig).every((s) => s.value === "unknown")) {
    level = "needs_info";
    reasons.push("Animal and condition unclear. Missing information is not treated as safe.");
  } else if (["injured", "sick", "orphaned_young"].includes(a.incidentType) || yes("young_alone")) {
    level = "medium";
    if (yes("young_alone")) reasons.push(why("young_alone"));
    reasons.push(`Reported as ${a.incidentType.replace("_", " ")} (AI reading)`);
  } else {
    level = "low";
    reasons.push("No danger signs reported yet");
  }

  // A linked case is as urgent as its most urgent report: linking must never bury a critical report.
  for (const l of linked) {
    const lt = triage(l, [], now);
    if (LEVELS.indexOf(lt.level) < LEVELS.indexOf(level)) {
      level = lt.level;
      reasons.unshift(`Linked report ${l.code}: ${lt.reasons[0]}`);
    }
  }

  const aiLevel = level;
  const o = inc.priorityOverride;
  if (o) {
    level = o.level;
    reasons.unshift(`Priority set by ${o.by}: "${o.reason}"`);
  }

  const waitingMin = Math.max(0, (now - Date.parse(inc.createdAt)) / 60_000);
  const score = BASE[level] + Math.min(60, Math.floor(waitingMin / 5)) + 10 * linked.length;
  return { level, score, reasons, overridden: !!o, aiLevel };
}
