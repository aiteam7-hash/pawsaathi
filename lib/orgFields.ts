import type { TREATMENT_LEVELS } from "./schemas";

/** Facilities an org can tick at registration. They map straight onto matching capabilities. */
export const FACILITIES = {
  ambulance: "Animal ambulance",
  rescue_equipment: "Rescue equipment (ropes, nets, ladders)",
  emergency_vet: "Vet available for emergencies",
  large_animal: "Large-animal handling (cattle, horses)",
  snake_handling: "Trained snake handlers",
  bird_care: "Bird care and rehab",
  wildlife: "Licensed for wildlife (Forest Dept.)",
} as const;

export const TREATMENT_LEVEL_LABEL: Record<(typeof TREATMENT_LEVELS)[number], { label: string; hint: string }> = {
  first_aid: { label: "First aid", hint: "Clean wounds, stop bleeding, stabilise for transport" },
  minor: { label: "Minor treatment", hint: "Wound care, infections, skin disease, small fractures" },
  major: { label: "Major treatment", hint: "Road accidents, heavy bleeding, fractures, ICU care" },
  surgery: { label: "Surgery", hint: "Operating theatre with anaesthesia" },
};

