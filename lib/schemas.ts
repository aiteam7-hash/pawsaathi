import { z } from "zod";

export const SPECIES = ["dog", "cat", "cattle", "bird", "monkey", "snake", "other_wildlife", "other", "unknown"] as const;
export const INCIDENT_TYPES = ["injured", "sick", "trapped", "road_accident", "orphaned_young", "conflict", "other", "unclear"] as const;
export const SIGNAL_KEYS = ["cannot_move", "bleeding", "breathing_difficulty", "in_traffic", "trapped", "human_risk", "young_alone"] as const;
export const LEVELS = ["critical", "high", "needs_info", "medium", "low"] as const;
export const STATUSES = ["new", "request_sent", "accepted", "en_route", "on_site", "resolved", "cannot_locate", "closed"] as const;

export type Species = (typeof SPECIES)[number];
export type SignalKey = (typeof SIGNAL_KEYS)[number];
export type Level = (typeof LEVELS)[number];
export type Status = (typeof STATUSES)[number];
export type Answer = "yes" | "no" | "unsure";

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
  locationText: string;
  locationSource: "gps" | "manual";
  reporterName?: string;
  reporterPhone?: string;
};

export type RescueRequest = {
  orgId: string;
  sentAt: string;
  status: "sent" | "accepted" | "declined";
  respondedAt?: string;
};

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
  locationSource: z.enum(["gps", "manual"]).default("manual"),
  reporterName: z.string().trim().max(80).optional(),
  reporterPhone: z.string().trim().max(20).optional(),
}).refine((v) => v.description.length > 0 || v.photo, { message: "Add a photo or a description" })
  .refine((v) => (v.lat !== undefined && v.lng !== undefined) || v.locationText.length > 0, { message: "Add a location" });
export type CreateIncidentInput = z.infer<typeof CreateIncidentInput>;

const answer = z.enum(["yes", "no", "unsure"]);
export const Action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("answer"), answers: z.partialRecord(z.enum(SIGNAL_KEYS), answer), canStay: answer.optional(), reporterName: z.string().trim().max(80).optional(), reporterPhone: z.string().trim().max(20).optional() }),
  z.object({ type: z.literal("send_request"), orgId: z.string(), actor: z.string().max(80).optional() }),
  z.object({ type: z.literal("respond_request"), orgId: z.string(), accept: z.boolean() }),
  z.object({ type: z.literal("set_status"), orgId: z.string(), status: z.enum(["en_route", "on_site", "resolved", "cannot_locate"]), note: z.string().max(500).optional() }),
  z.object({ type: z.literal("override_priority"), actor: z.string(), level: z.enum(LEVELS), reason: z.string().trim().min(3).max(300) }),
  z.object({ type: z.literal("link_duplicate"), actor: z.string(), canonicalId: z.string() }),
  z.object({ type: z.literal("unlink_duplicate"), actor: z.string() }),
  z.object({ type: z.literal("close"), actor: z.string(), reason: z.string().trim().min(3).max(300) }),
  z.object({ type: z.literal("note"), actor: z.string(), text: z.string().trim().min(1).max(500) }),
  z.object({ type: z.literal("retry_analysis") }),
]);
export type Action = z.infer<typeof Action>;
