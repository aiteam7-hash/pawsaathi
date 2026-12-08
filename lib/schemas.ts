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
export const TREATMENT_NEEDS = ["none", "first_aid", "minor", "major", "unknown"] as const;
export type TreatmentNeed = (typeof TREATMENT_NEEDS)[number];
export const TEAM_KINDS = ["rescue", "operation", "treatment"] as const;
export type TeamKind = (typeof TEAM_KINDS)[number];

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
  // Routing hints for matching: how much care the animal likely needs and which teams should go. Never treatment advice.
  treatmentNeed: z.enum(TREATMENT_NEEDS),
  teamsNeeded: z.array(z.enum(TEAM_KINDS)),
});
export type AnalysisOutput = z.infer<typeof AnalysisOutput>;

export type Analysis =
  | ({ status: "done"; source: "ai" | "demo-rules"; at: string; provider?: "claude" | "gemini"; usage?: { ms: number; costUsd: number; inputTokens: number; outputTokens: number } } & AnalysisOutput)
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
  reporterEmail?: string; // only stored once verified by an emailed code or a Google sign-in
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
  rating?: { stars: number; note?: string; by: string; at: string }; // admin rates the responding org after the case ends
  // PawPrint ID: the same individual animal across reports, matched by AI from photos (a suggestion, shown with its evidence)
  animalId?: string;
  animalMatch?: { code: string; confidence: number; reasons: string[]; at: string; provider: string };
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
  // Registration and moderation. Seeded demo orgs are "active" with isDemo set.
  isDemo?: boolean;
  status?: OrgStatus; // missing means active (older data)
  statusReason?: string;
  suspendedUntil?: string;
  ownerEmail?: string;
  photo?: string;
  registrationNumber?: string;
  registeredAt?: string;
  teams?: Record<TeamKind, number>; // people in each team
  treatmentLevels?: TreatmentLevel[];
  scoreAdjustments?: { at: string; delta: number; reason: string; by: string }[];
  certificate?: string; // photo of the registration document
  aiReview?: {
    verdict: "looks_genuine" | "unclear" | "suspicious"; notes: string[]; at: string; provider: string;
    document?: { present: boolean; kind: string; nameOnDocument: string | null; registrationNumber: string | null; issuedBy: string | null; date: string | null };
    checks?: { label: string; result: "pass" | "fail" | "unclear" }[];
  };
};
export const ORG_STATUSES = ["pending", "active", "suspended", "banned"] as const;
export type OrgStatus = (typeof ORG_STATUSES)[number];
export const TREATMENT_LEVELS = ["first_aid", "minor", "major", "surgery"] as const;
export type TreatmentLevel = (typeof TREATMENT_LEVELS)[number];

/** Login record for an org: its Google email and access code. The code is stored hashed (to check) and sealed with the admin vault key (to reveal). */
export type OrgAccount = {
  id: string;
  email: string;
  orgId: string;
  codeHash: string;
  codeSealed?: string; // RSA-OAEP with the admin vault public key; only the master admin password can open it
  codeVersion: number;
  codeIssuedAt: string;
  failedAttempts?: number;
  lockedUntil?: string;
  lastLoginAt?: string;
};

export type BlacklistEntry = { id: string; name: string; key: string; email?: string; reason: string; orgId?: string; addedAt: string; by: string };

export const LEGAL_STATUSES = ["draft", "ready", "filed", "closed"] as const;
export const ALLEGATIONS = ["Wrong or harmful treatment", "Negligence during rescue", "Abandoned an accepted rescue", "Cruelty to an animal", "False or misleading information", "Fake organisation / fraud", "Other"] as const;
export type LegalCase = {
  id: string;
  ref: string; // LC-2026-001
  orgId: string;
  orgName: string;
  title: string;
  authority: string; // who the complaint is addressed to
  allegations: string[];
  summary: string;
  incidentCodes: string[];
  evidence: { id: string; caption: string; text?: string; image?: string; addedAt: string }[];
  status: (typeof LEGAL_STATUSES)[number];
  complainant: string;
  createdAt: string;
  updatedAt: string;
};

export type AuditEntry = { id: string; at: string; actor: string; action: string; target?: string; note?: string };
export type EmailCode = { id: string; email: string; hash: string; expiresAt: string; attempts: number; sentAt: string };
/** Admin vault: master password hash and an RSA key pair whose private half is encrypted with that password. */
export type Vault = { id: "vault"; passwordHash: string; publicKey: string; encPrivateKey: string; failedAttempts?: number; lockedUntil?: string; createdAt: string };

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
  reporterEmail: z.string().trim().toLowerCase().email().max(120).optional(),
  emailToken: z.string().max(600).optional(), // proof the email was verified (from /api/verify)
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
  z.object({ type: z.literal("rate_org"), actor: z.string(), stars: z.number().int().min(1).max(5), note: z.string().trim().max(300).optional() }),
  z.object({ type: z.literal("retry_analysis") }),
]);
export type Action = z.infer<typeof Action>;

// ---- AI features that keep state (stored in the `settings` table, one row each)
export type EvalCaseResult = { id: string; lang: string; text: string; expected: { species: string; need: string; urgent: boolean }; got?: { species: string; need: string; urgent: boolean }; ok: { species: boolean; need: boolean; urgent: boolean }; ms: number; costUsd: number; error?: string };
export type EvalRun = { id: string; at: string; by: string; provider: "claude" | "gemini" | "rules"; model: string; total: number; accuracy: { species: number; need: number; urgent: number; overall: number }; avgMs: number; costUsd: number; injectionResisted: number; injectionTotal: number; cases: EvalCaseResult[] };
export type AgentProposal = {
  id: string; at: string; kind: string; title: string; reason: string; risk: "low" | "high"; caseCode?: string; orgId?: string;
  apply?: { incidentId?: string; body: Record<string, unknown>; target: "incident" | "admin" };
  status: "pending" | "approved" | "rejected" | "auto_applied" | "failed"; decidedBy?: string; decidedAt?: string; result?: string;
};
export type AppState =
  | { id: "evals"; runs: EvalRun[] }
  | { id: "agent"; autoMode: boolean; lastRun?: string; lastBriefing?: string; proposals: AgentProposal[] }
  | { id: "insights"; at: string; narrative: string; recommendations: string[]; provider: string };
export type Setting = Vault | AppState;
