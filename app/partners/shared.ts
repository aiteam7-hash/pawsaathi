import type { Org } from "@/lib/schemas";
import type { IncidentView } from "@/lib/view";

export const ORG_TYPE: Record<Org["type"], string> = { vet: "Hospital", ngo: "Rescue NGO", shelter: "Shelter", wildlife: "Wildlife" };

export const ACTIVE_STATUSES = ["accepted", "en_route", "on_site", "in_treatment"];

/** Cases this org is working on right now. */
export const activeFor = (orgId: string, incidents: IncidentView[]) =>
  incidents.filter((i) => i.assignedOrgId === orgId && ACTIVE_STATUSES.includes(i.status));

export const CAPABILITY_TEXT: Record<string, string> = {
  ambulance: "Runs an animal ambulance",
  emergency_vet: "Emergency vet on site",
  rescue_equipment: "Ropes, nets and ladders for difficult rescues",
  large_animal: "Can lift and move large animals",
  snake_handling: "Trained snake handlers",
  bird_care: "Specialist bird care",
  wildlife: "Licensed to handle wildlife",
};

export function median(xs: number[]) {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
