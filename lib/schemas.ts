import { z } from "zod";

export const SPECIES = ["dog", "cat", "cattle", "bird", "monkey", "snake", "other_wildlife", "other", "unknown"] as const;
export const INCIDENT_TYPES = ["injured", "sick", "trapped", "road_accident", "orphaned_young", "conflict", "other", "unclear"] as const;
export const SIGNAL_KEYS = ["cannot_move", "bleeding", "breathing_difficulty", "in_traffic", "trapped", "human_risk", "young_alone"] as const;
export const LEVELS = ["critical", "high", "needs_info", "medium", "low"] as const;
export const STATUSES = ["new", "request_sent", "accepted", "en_route", "on_site", "in_treatment", "resolved", "cannot_locate", "closed"] as const;
// Hospital-side stages while a case is in_treatment.
export const TREATMENT_STAGES = ["admitted", "diagnostics", "surgery", "recovering", "discharged"] as const;

export type Species = (typeof SPECIES)[number];
export type SignalKey = (typeof SIGNAL_KEYS)[number];
export type Level = (typeof LEVELS)[number];
export type Status = (typeof STATUSES)[number];
export type TreatmentStage = (typeof TREATMENT_STAGES)[number];
export type Answer = "yes" | "no" | "unsure";
export const EQUIPMENT = ["stretcher", "muzzle", "blanket", "gloves", "catch_pole", "net", "carrier_box", "snake_hook", "snake_bag", "rope", "ladder", "crane_or_hoist", "scissors", "first_aid_kit", "torch"] as const;
export type Equipment = (typeof EQUIPMENT)[number];

// What the model must return. Kept flat and enum-heavy so structured output stays strict.
export const AnalysisOutput = z.object({
  species: z.enum(SPECIES),
  incidentType: z.enum(INCIDENT_TYPES),
  signals: z.array(
    z.object({
      key: z.enum(SIGNAL_KEYS),
      value: z.enum(["yes", "no", "unknown"]),
      source: z.enum(["photo", "text"]),
      evidence: z.string(),
    }),
  ),
  summary: z.string(),
  missingInformation: z.array(z.string()),
  confidence: z.enum(["low", "medium", "high"]),
  // What the model can point at in the photo. Boxes are approximate, normalised 0..1 (x, y = top-left).
  findings: z.array(
    z.object({
      label: z.string(),
      kind: z.enum(["animal", "injury", "hazard", "other"]),
      box: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).nullable(),
    }),
  ),
  // The reporter's language and an English version for rescuers (null when already English).
  language: z.string(),
  translation: z.string().nullable(),
  // Logistics for the rescue team: what to bring and how to approach safely. Never treatment advice.
  responderBrief: z.object({
    equipment: z.array(z.enum(EQUIPMENT)),
    teamSize: z.number(),
    approach: z.array(z.string()),
  }),
});
export type AnalysisOutput = z.infer<typeof AnalysisOutput>;

export type Analysis =
  | ({ status: "done"; source: "ai" | "demo-rules"; at: string } & AnalysisOutput)
  | { status: "failed"; source: "ai"; at: string; error: string };

export type Report = {
  description: string;
  photo?: string; // data URL, client-resized
  lat?: number;
  lng?: number;
  locationText: string; // the address the reporter typed
  pincode?: string;
  locationSource: "gps" | "manual" | "geocoded"; // geocoded: no GPS, coordinates looked up from address + PIN
  reporterName?: string;
  reporterPhone?: string;
};

export type RescueRequest = {
  orgId: string;
  sentAt: string;
  sentBy: string; // "Reporter", "Coordinator", an org, or "Auto-dispatch"
  status: "sent" | "accepted" | "declined";
  respondedAt?: string;
  declineReason?: string;
};

/** Does the typed address / PIN agree with where the phone says it is? Checked on the server. */
export type LocationCheck = { status: "match" | "near" | "mismatch" | "unverified"; detail: string; gpsArea?: string; gpsPincode?: string };

export type TreatmentUpdate = { stage: TreatmentStage; at: string; by: string; note?: string };

export type IncidentEvent = { at: string; actor: string; type: string; note?: string };

export type Incident = {
  id: string;
  code: string;
  createdAt: string;
  isDemo: boolean;
  report: Report; // original submission, never edited
  analysis: Analysis | null;
  answers: Partial<Record<SignalKey, Answer>>;
  canStay?: Answer;
  priorityOverride?: { level: Level; reason: string; by: string; at: string };
  status: Status;
  requests: RescueRequest[];
  assignedOrgId?: string;
  treatment?: TreatmentUpdate[];
  locationCheck?: LocationCheck;
  duplicateOf?: string;
  events: IncidentEvent[];
};

export type Org = {
  id: string;
  name: string;
  type: "ngo" | "shelter" | "vet" | "wildlife";
  species: (Species | "all")[];
  capabilities: string[];
  lat: number;
  lng: number;
  area: string;
  open24h: boolean;
  capacity: number;
  phone: string;
  // Partner profile, shown on /partners and in their portal (all simulated).
  address: string;
  about: string;
  hours: string;
  services: string[];
  vetsOnDuty: number;
  beds: number;
  avgResponseMin: number;
  process: string[]; // how they handle a case, in order
};

// Input validation at the API boundary.
const MAX_PHOTO_CHARS = 2_000_000; // ~1.5 MB of JPEG as base64
export const CreateIncidentInput = z.object({
  description: z.string().trim().max(2000).default(""),
  photo: z
    .string()
    .max(MAX_PHOTO_CHARS)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, "Photo must be a JPEG, PNG or WebP image")
    .optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  locationText: z.string().trim().max(300).default(""),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, "PIN code must be 6 digits").optional().or(z.literal("").transform(() => undefined)),
  locationSource: z.enum(["gps", "manual"]).default("manual"),
  reporterName: z.string().trim().max(80).optional(),
  reporterPhone: z.string().trim().max(20).optional(),
}).refine((v) => v.description.length > 0 || v.photo, { message: "Add a photo or a description" })
  .refine((v) => (v.lat !== undefined && v.lng !== undefined) || v.locationText.length > 0 || !!v.pincode, { message: "Add a location: allow GPS, or type the address or PIN code" });
export type CreateIncidentInput = z.infer<typeof CreateIncidentInput>;

const answer = z.enum(["yes", "no", "unsure"]);
export const Action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("answer"), answers: z.partialRecord(z.enum(SIGNAL_KEYS), answer), canStay: answer.optional(), reporterName: z.string().trim().max(80).optional(), reporterPhone: z.string().trim().max(20).optional() }),
  z.object({ type: z.literal("send_request"), orgId: z.string(), actor: z.string().max(80).optional() }),
  z.object({ type: z.literal("respond_request"), orgId: z.string(), accept: z.boolean(), reason: z.string().trim().max(200).optional() }),
  z.object({ type: z.literal("set_status"), orgId: z.string(), status: z.enum(["en_route", "on_site", "in_treatment", "resolved", "cannot_locate"]), note: z.string().max(500).optional() }),
  z.object({ type: z.literal("treatment_update"), orgId: z.string(), stage: z.enum(TREATMENT_STAGES), note: z.string().trim().max(500).optional() }),
  z.object({ type: z.literal("override_priority"), actor: z.string(), level: z.enum(LEVELS), reason: z.string().trim().min(3).max(300) }),
  z.object({ type: z.literal("link_duplicate"), actor: z.string(), canonicalId: z.string() }),
  z.object({ type: z.literal("unlink_duplicate"), actor: z.string() }),
  z.object({ type: z.literal("close"), actor: z.string(), reason: z.string().trim().min(3).max(300) }),
  z.object({ type: z.literal("note"), actor: z.string(), text: z.string().trim().min(1).max(500) }),
  z.object({ type: z.literal("retry_analysis") }),
]);
export type Action = z.infer<typeof Action>;
