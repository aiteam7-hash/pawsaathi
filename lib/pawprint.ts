import { z } from "zod";
import { structured } from "./llm";
import { distanceKm } from "./matching";
import type { Incident } from "./schemas";

/**
 * PawPrint ID: recognises the same individual animal across reports from their photos (coat colour and pattern,
 * ear notches or tags, scars, collar, body shape) plus place. Suggestions with evidence; a human can always unlink.
 */
export const PAWPRINT_RADIUS_KM = 2;
export const PAWPRINT_DAYS = 120;
const MIN_CONFIDENCE = 0.75;

const Compare = z.object({
  results: z.array(z.object({
    index: z.number().int(),
    verdict: z.enum(["same", "different", "unsure"]),
    confidence: z.number(),
    reasons: z.array(z.string()),
  })),
});

const SYSTEM = `You compare photos of animals reported to an animal-rescue service in India. Image 1 is the NEW report. Images 2..N are earlier reports of the same species nearby.
For each earlier image decide whether it shows the SAME INDIVIDUAL animal as image 1 (not just the same species or colour).
Use stable identity cues: coat colour and pattern, patches, ear shape/notches or ear-tip clips (sterilised street dogs), collars, scars, missing limbs, eye colour, horns or tags for cattle.
Street dogs often look alike: say "same" only with distinctive matching cues, "unsure" when the photo can't tell. confidence is 0..1.
reasons: 1-3 short concrete observations ("Same white patch over left eye", "Left ear notched in both").
Return one result per earlier image, index = its position starting at 2.`;

export async function compareAnimalPhotos(newPhoto: string, earlier: string[]) {
  const res = await structured({ system: SYSTEM, images: [newPhoto, ...earlier], text: `There are ${earlier.length + 1} images. Compare image 1 with images 2..${earlier.length + 1}.`, schema: Compare, maxTokens: 1500 });
  if (!res.ok) return null;
  return { provider: res.provider, results: res.data.results.filter((r) => r.index >= 2 && r.index <= earlier.length + 1) };
}

const speciesOf = (i: Incident) => (i.analysis?.status === "done" ? i.analysis.species : "unknown");

/** Earlier reports that could be the same animal: same known species, a photo, nearby, recent. Nearest first, max 3. */
export function pawprintCandidates(inc: Incident, all: Incident[]) {
  const sp = speciesOf(inc);
  if (!inc.report.photo || inc.report.lat === undefined || sp === "unknown" || sp === "other") return [];
  const here = { lat: inc.report.lat, lng: inc.report.lng! };
  return all
    .filter((o) => o.id !== inc.id && o.report.photo && o.report.lat !== undefined && speciesOf(o) === sp && Date.parse(inc.createdAt) - Date.parse(o.createdAt) < PAWPRINT_DAYS * 86_400_000)
    .map((o) => ({ o, d: distanceKm(here, { lat: o.report.lat!, lng: o.report.lng! }) }))
    .filter((x) => x.d <= PAWPRINT_RADIUS_KM)
    .sort((a, b) => a.d - b.d)
    .slice(0, 3)
    .map((x) => x.o);
}

/** Runs the match and returns what to store on the new incident (or null). */
export async function findSameAnimal(inc: Incident, all: Incident[]) {
  const cands = pawprintCandidates(inc, all);
  if (!cands.length) return null;
  const out = await compareAnimalPhotos(inc.report.photo!, cands.map((c) => c.report.photo!));
  const best = out?.results.filter((r) => r.verdict === "same" && r.confidence >= MIN_CONFIDENCE).sort((a, b) => b.confidence - a.confidence)[0];
  if (!out || !best) return null;
  const match = cands[best.index - 2];
  return { matchId: match.id, animalId: match.animalId ?? match.id, info: { code: match.code, confidence: Math.round(best.confidence * 100) / 100, reasons: best.reasons.slice(0, 3), at: new Date().toISOString(), provider: out.provider } };
}

/** Everything known about one animal: every report linked to it, oldest first. */
export function animalHistory(animalId: string, all: Incident[]) {
  return all.filter((i) => i.animalId === animalId || i.id === animalId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
