import { demoAnalyse } from "./ai";
import type { Answer, Incident, IncidentEvent, Org, SignalKey, Status, TreatmentStage } from "./schemas";

// Every org, phone number, address and case below is fictional demo data.
const P = {
  rescue: ["Call answered and the case reviewed against the photo", "Nearest ambulance and two handlers dispatched", "Animal stabilised on site, bleeding controlled", "Transported to a partner hospital if it needs a vet", "Reporter updated at every step until the case is closed"],
  hospital: ["Triage on arrival: breathing, bleeding, consciousness", "Pain relief and stabilisation", "X-ray and blood work within the first hour", "Surgery or treatment plan approved by the duty vet", "Recovery ward, then release, foster or adoption"],
  wildlife: ["Species identified from the photo before leaving", "Trained handlers with hooks, tongs and bags dispatched", "Animal secured without harm to it or people", "Health check by a wildlife vet", "Released in a suitable habitat under Forest Department rules"],
};
const RAW_ORGS: Org[] = [
  { id: "o1", name: "Paws First Rescue (demo)", type: "ngo", species: ["dog", "cat"], capabilities: ["ambulance", "rescue_equipment"], lat: 12.934, lng: 77.62, area: "Koramangala", open24h: true, capacity: 4, phone: "+91 90000 00001",
    address: "14, 6th Cross, Koramangala 5th Block, Bengaluru 560095", about: "Street-animal rescue with two ambulances covering south-east Bengaluru.", hours: "24 hours, every day", services: ["Animal ambulance", "On-site first aid", "Rescue from drains and heights", "Transport to partner hospitals"], vetsOnDuty: 1, beds: 12, avgResponseMin: 18, process: P.rescue },
  { id: "o2", name: "CityVet 24x7 Animal Hospital (demo)", type: "vet", species: ["all"], capabilities: ["emergency_vet", "ambulance"], lat: 12.9719, lng: 77.6412, area: "Indiranagar", open24h: true, capacity: 6, phone: "+91 90000 00002",
    address: "220, 100 Feet Road, Indiranagar, Bengaluru 560038", about: "Multi-speciality emergency hospital with operating theatre, X-ray and ICU.", hours: "24 hours, every day", services: ["Emergency surgery", "X-ray and ultrasound", "ICU with oxygen", "Fracture fixing", "Ambulance pickup"], vetsOnDuty: 4, beds: 30, avgResponseMin: 22, process: P.hospital },
  { id: "o3", name: "Green Wings Bird Rescue (demo)", type: "ngo", species: ["bird"], capabilities: ["bird_care", "rescue_equipment"], lat: 13.0, lng: 77.57, area: "Malleshwaram", open24h: false, capacity: 3, phone: "+91 90000 00003",
    address: "3, 18th Cross, Malleshwaram, Bengaluru 560003", about: "Bird rescue and rehab, specialists in kite-string (manja) injuries.", hours: "6 am to 10 pm", services: ["Manja and wire rescue", "Wing and leg splinting", "Bird rehab aviary"], vetsOnDuty: 1, beds: 40, avgResponseMin: 30, process: P.rescue },
  { id: "o4", name: "Nandi Large Animal Rescue (demo)", type: "ngo", species: ["cattle"], capabilities: ["large_animal", "rescue_equipment", "ambulance"], lat: 13.095, lng: 77.59, area: "Yelahanka", open24h: false, capacity: 2, phone: "+91 90000 00004",
    address: "Survey 41, Doddaballapur Road, Yelahanka, Bengaluru 560064", about: "Cattle and large-animal rescue with a lifting crane and goshala care.", hours: "5 am to 11 pm", services: ["Large-animal ambulance with hoist", "Drain and well rescue", "Fracture care for cattle", "Long-term goshala care"], vetsOnDuty: 1, beds: 8, avgResponseMin: 35, process: P.rescue },
  { id: "o5", name: "Urban Wildlife Rescue Cell (demo)", type: "wildlife", species: ["snake", "monkey", "other_wildlife", "bird"], capabilities: ["snake_handling", "wildlife", "rescue_equipment"], lat: 13.03, lng: 77.59, area: "Hebbal", open24h: true, capacity: 3, phone: "+91 90000 00005",
    address: "Near Hebbal Lake gate, Bellary Road, Bengaluru 560024", about: "Licensed wildlife responders for snakes, monkeys and other wild animals.", hours: "24 hours, every day", services: ["Snake rescue", "Monkey and langur conflict response", "Wildlife vet checks", "Release under Forest Department rules"], vetsOnDuty: 1, beds: 10, avgResponseMin: 25, process: P.wildlife },
  { id: "o6", name: "Southside Animal Shelter (demo)", type: "shelter", species: ["dog", "cat", "cattle"], capabilities: ["rescue_equipment"], lat: 12.928, lng: 77.585, area: "Jayanagar", open24h: false, capacity: 5, phone: "+91 90000 00006",
    address: "9th Main, Jayanagar 4th Block, Bengaluru 560011", about: "Shelter and recovery home for dogs and cats after treatment.", hours: "8 am to 8 pm", services: ["Recovery kennels", "Foster and adoption", "Basic first aid"], vetsOnDuty: 0, beds: 45, avgResponseMin: 40, process: P.rescue },
  { id: "o7", name: "Whitefield Pet Clinic (demo)", type: "vet", species: ["dog", "cat", "bird"], capabilities: ["emergency_vet"], lat: 12.969, lng: 77.74, area: "Whitefield", open24h: false, capacity: 3, phone: "+91 90000 00007",
    address: "ITPL Main Road, Whitefield, Bengaluru 560066", about: "Neighbourhood clinic with a small surgery suite.", hours: "9 am to 9 pm", services: ["Consultation", "Minor surgery", "Vaccination", "Wound care"], vetsOnDuty: 2, beds: 6, avgResponseMin: 28, process: P.hospital },
  { id: "o8", name: "E-City Stray Care Collective (demo)", type: "ngo", species: ["dog", "cat"], capabilities: ["ambulance"], lat: 12.85, lng: 77.665, area: "Electronic City", open24h: false, capacity: 3, phone: "+91 90000 00008",
    address: "Phase 1, Electronic City, Bengaluru 560100", about: "Volunteer collective running feeding, sterilisation drives and an ambulance.", hours: "7 am to 10 pm", services: ["Animal ambulance", "Sterilisation drives", "Feeding network"], vetsOnDuty: 0, beds: 4, avgResponseMin: 32, process: P.rescue },
  { id: "o9", name: "South Bengaluru Snake Rescuers (demo)", type: "ngo", species: ["snake"], capabilities: ["snake_handling"], lat: 12.92, lng: 77.55, area: "Banashankari", open24h: true, capacity: 2, phone: "+91 90000 00009",
    address: "Banashankari 2nd Stage, Bengaluru 560070", about: "Volunteer snake rescuers trained in safe capture and release.", hours: "24 hours, every day", services: ["Snake rescue", "Snake identification", "Safe release"], vetsOnDuty: 0, beds: 0, avgResponseMin: 20, process: P.wildlife },
];
// Demo partners: active, with team sizes and treatment levels derived from their capabilities.
export const ORGS: Org[] = RAW_ORGS.map((o) => {
  const vet = o.capabilities.includes("emergency_vet");
  return {
    ...o,
    isDemo: true,
    status: "active",
    teams: { rescue: o.capabilities.some((c) => ["ambulance", "rescue_equipment", "snake_handling", "large_animal"].includes(c)) ? 3 : 1, operation: o.capabilities.includes("ambulance") ? 2 : 0, treatment: o.vetsOnDuty },
    treatmentLevels: vet ? (o.services.some((x) => /surgery/i.test(x)) ? ["first_aid", "minor", "major", "surgery"] : ["first_aid", "minor"]) : ["first_aid"],
  };
});

type SeedCase = {
  min: number; // minutes ago
  lat: number; lng: number; place: string; pin: string; text: string;
  answers?: Partial<Record<SignalKey, Answer>>;
  status?: Status;
  sent?: { org: string; min: number; by?: string; declined?: { min: number; reason: string } }[];
  accepted?: { org: string; min: number };
  treatment?: { stage: TreatmentStage; min: number; note?: string }[];
};

const AUTO = "Auto-dispatch";
const CASES: SeedCase[] = [
  { min: 15, lat: 12.9352, lng: 77.6245, place: "Near Sony signal, Koramangala 5th Block", pin: "560095", text: "Dog hit by a bike near the signal, not getting up, bleeding from the leg",
    sent: [{ org: "o1", min: 14, by: AUTO, declined: { min: 12, reason: "Both ambulances out on rescues" } }, { org: "o2", min: 11, by: "Coordinator" }] },
  { min: 40, lat: 12.9362, lng: 77.625, place: "Koramangala 5th Block main road", pin: "560095", text: "Injured dog lying on the road near the signal, people just passing by" },
  { min: 8, lat: 12.9784, lng: 77.6408, place: "12th Main, Indiranagar", pin: "560038", text: "Cobra inside the house in the kitchen corner, kids at home", sent: [{ org: "o5", min: 7, by: AUTO }] },
  { min: 25, lat: 12.9116, lng: 77.6474, place: "Near HSR Layout Sector 2 park", pin: "560102", text: "Calf stuck in an open drain near the park, crying loudly", sent: [{ org: "o4", min: 22, by: AUTO }] },
  { min: 50, lat: 13.0035, lng: 77.5643, place: "18th Cross, Malleshwaram", pin: "560003", text: "Pigeon tangled in manja on a tree branch, hanging upside down", status: "en_route", sent: [{ org: "o3", min: 45, by: AUTO }], accepted: { org: "o3", min: 43 } },
  { min: 120, lat: 12.9308, lng: 77.5838, place: "Jayanagar 4th Block bus stop", pin: "560011", text: "Three puppies alone near the bus stop, no mother around for two days" },
  { min: 180, lat: 12.9698, lng: 77.75, place: "ITPL main road, Whitefield", pin: "560066", text: "Cat looks very weak and sick, discharge from eyes, sitting under a parked car" },
  { min: 60, lat: 13.0358, lng: 77.597, place: "Apartment complex, Hebbal", pin: "560024", text: "Monkey with a wound on its arm sitting on the compound wall, people throwing stones" },
  { min: 30, lat: 12.9166, lng: 77.6101, place: "BTM 2nd Stage", pin: "560076", text: "Animal near my gate, please help" },
  { min: 300, lat: 12.8452, lng: 77.6602, place: "Near Infosys gate, Electronic City", pin: "560100", text: "Dog with bad skin disease (mange) roaming near the tech park, still eating" },
  { min: 12, lat: 13.1007, lng: 77.5963, place: "Yelahanka main road, near the flyover", pin: "560064", text: "Cow lying on the main road after an accident, cannot stand up", sent: [{ org: "o4", min: 3, by: AUTO }] },
  { min: 360, lat: 12.9255, lng: 77.5468, place: "Outside the temple, Banashankari", pin: "560050", text: "Stray dog sleeping outside the temple, looks thin, wants food" },
  { min: 35, lat: 12.9756, lng: 77.6066, place: "Footpath, MG Road", pin: "560001", text: "Black kite bird fell down, can't move one wing, sitting on the footpath" },
  { min: 5, lat: 12.925, lng: 77.59, place: "Jayanagar 9th Block", pin: "560069", text: "Sadak pe kutta ghayal pada hai, khoon nikal raha hai, koi madad nahi kar raha" },
  { min: 400, lat: 12.979, lng: 77.639, place: "Indiranagar 100 ft road", pin: "560038", text: "Kitten stuck inside a drain pipe, meowing", status: "resolved",
    sent: [{ org: "o1", min: 390, by: "Reporter" }], accepted: { org: "o1", min: 388 },
    treatment: [{ stage: "admitted", min: 340, note: "Dehydrated, small cut on the paw" }, { stage: "recovering", min: 300 }, { stage: "discharged", min: 240, note: "Moved to foster care" }] },
  { min: 110, lat: 12.9645, lng: 77.6411, place: "Old Airport Road, near HAL", pin: "560017", text: "Dog hit by a bus, back leg looks broken, crying in pain, cannot walk",
    status: "in_treatment", sent: [{ org: "o2", min: 108, by: AUTO }], accepted: { org: "o2", min: 105 },
    treatment: [{ stage: "admitted", min: 80, note: "Brought in by CityVet ambulance" }, { stage: "diagnostics", min: 70, note: "X-ray: fractured left femur" }, { stage: "surgery", min: 40, note: "Pinning in progress" }] },
];

export function buildSeed(now = Date.now()) {
  const ago = (m: number) => new Date(now - m * 60_000).toISOString();
  const orgName = (id: string) => ORGS.find((o) => o.id === id)!.name;
  const incidents: Incident[] = CASES.map((c, i) => {
    const createdAt = ago(c.min);
    const a = demoAnalyse(c.text, true);
    const events: IncidentEvent[] = [
      { at: createdAt, actor: "Reporter", type: "reported", note: "Report saved" },
      { at: createdAt, actor: "System", type: "analysed", note: `Demo analyser: ${a.summary}` },
    ];
    for (const s of c.sent ?? []) {
      events.push({ at: ago(s.min), actor: s.by ?? "Reporter", type: "request_sent", note: `Rescue request sent to ${orgName(s.org)}` });
      if (s.declined) events.push({ at: ago(s.declined.min), actor: orgName(s.org), type: "declined", note: `${orgName(s.org)} can't take this case: ${s.declined.reason}` });
    }
    if (c.accepted) events.push({ at: ago(c.accepted.min), actor: orgName(c.accepted.org), type: "accepted", note: `${orgName(c.accepted.org)} confirmed it will respond` });
    for (const t of c.treatment ?? []) events.push({ at: ago(t.min), actor: orgName(c.accepted!.org), type: "treatment", note: `Treatment: ${t.stage}${t.note ? `: ${t.note}` : ""}` });
    events.sort((x, y) => x.at.localeCompare(y.at));
    return {
      id: `demo-${i + 1}`,
      code: `PS-${1001 + i}`,
      createdAt,
      isDemo: true,
      report: { description: c.text, lat: c.lat, lng: c.lng, locationText: c.place, pincode: c.pin, locationSource: "gps", reporterName: "Demo reporter", reporterPhone: `+91 98000 000${String(i + 10)}` },
      analysis: { ...a, status: "done", source: "demo-rules", at: createdAt },
      locationCheck: { status: "match", detail: `Address and PIN ${c.pin} match the GPS location`, gpsPincode: c.pin },
      answers: c.answers ?? {},
      status: c.status ?? (c.accepted ? "accepted" : c.sent?.some((s) => !s.declined) ? "request_sent" : "new"),
      requests: (c.sent ?? []).map((s) => ({
        orgId: s.org, sentAt: ago(s.min), sentBy: s.by ?? "Reporter",
        status: s.declined ? "declined" : c.accepted?.org === s.org ? "accepted" : "sent",
        respondedAt: s.declined ? ago(s.declined.min) : c.accepted?.org === s.org ? ago(c.accepted.min) : undefined,
        declineReason: s.declined?.reason,
      })),
      assignedOrgId: c.accepted?.org,
      treatment: c.treatment?.map((t) => ({ stage: t.stage, at: ago(t.min), by: orgName(c.accepted!.org), note: t.note })),
      events,
    } satisfies Incident;
  });
  return { orgs: structuredClone(ORGS), incidents };
}

// "Simulate surge" for the multi-incident demo: realistic reports arriving one by one.
const SURGE: { text: string; place: string; lat: number; lng: number }[] = [
  { text: "Dog hit by a car near the metro pillar, bleeding and not moving", place: "Near Indiranagar metro", lat: 12.9784, lng: 77.6386 },
  { text: "Cow stuck in an open drain after the rain, cannot get out", place: "Marathahalli bridge", lat: 12.9569, lng: 77.7011 },
  { text: "Snake inside the school compound near the classrooms, kids around", place: "HSR Layout sector 6", lat: 12.9081, lng: 77.6476 },
  { text: "Pigeon tangled in manja on the electric wire", place: "Shivajinagar market", lat: 12.9857, lng: 77.6057 },
  { text: "Puppies alone in the rain under a parked truck, no mother around", place: "KR Puram", lat: 13.0072, lng: 77.6959 },
  { text: "Injured dog lying near the bus stop, limping badly", place: "Opposite Forum Mall, Koramangala", lat: 12.9346, lng: 77.6113 },
  { text: "Monkey bit a person and is still aggressive near the temple", place: "Basavanagudi", lat: 12.9416, lng: 77.5737 },
  { text: "Cat is very sick and weak, vomiting, sitting near the gate", place: "Rajajinagar", lat: 12.9911, lng: 77.5546 },
  { text: "Dog hit by a bike on the highway service road, struggling to breathe", place: "Hebbal flyover", lat: 13.0412, lng: 77.5917 },
  { text: "Kite bird fell from the tree, can't move one wing", place: "Cubbon Park", lat: 12.9763, lng: 77.5929 },
  { text: "Calf lying on the main road after an accident, cannot stand", place: "Bannerghatta Road", lat: 12.8933, lng: 77.5974 },
  { text: "Something injured near the garbage dump, please check", place: "Bellandur", lat: 12.9257, lng: 77.6766 },
];

export function buildSurgeIncident(n: number, existingCodes: Set<string>, now = Date.now()): Incident {
  const c = SURGE[n % SURGE.length];
  const at = new Date(now).toISOString();
  const a = demoAnalyse(c.text, true);
  let code: string;
  do code = `PS-${Math.floor(3000 + Math.random() * 6000)}`;
  while (existingCodes.has(code));
  // small jitter so repeated surges don't stack exactly on top of each other
  const j = () => (Math.random() - 0.5) * 0.004;
  return {
    id: crypto.randomUUID(),
    code,
    createdAt: at,
    isDemo: true,
    report: { description: c.text, lat: c.lat + j(), lng: c.lng + j(), locationText: c.place, locationSource: "gps" },
    analysis: { ...a, status: "done", source: "demo-rules", at },
    answers: {},
    status: "new",
    requests: [],
    events: [
      { at, actor: "Reporter", type: "reported", note: "Report saved (simulated surge)" },
      { at, actor: "System", type: "analysed", note: `Demo analyser: ${a.summary}` },
    ],
  };
}
