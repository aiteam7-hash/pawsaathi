import { demoAnalyse } from "./ai";
import type { Answer, Incident, Org, SignalKey, Status } from "./schemas";

// Every org, phone number and case below is fictional demo data.
export const ORGS: Org[] = [
  { id: "o1", name: "Paws First Rescue (demo)", type: "ngo", species: ["dog", "cat"], capabilities: ["ambulance", "rescue_equipment"], lat: 12.934, lng: 77.62, area: "Koramangala", open24h: true, capacity: 4, phone: "+91 90000 00001" },
  { id: "o2", name: "CityVet 24x7 Animal Hospital (demo)", type: "vet", species: ["all"], capabilities: ["emergency_vet", "ambulance"], lat: 12.9719, lng: 77.6412, area: "Indiranagar", open24h: true, capacity: 6, phone: "+91 90000 00002" },
  { id: "o3", name: "Green Wings Bird Rescue (demo)", type: "ngo", species: ["bird"], capabilities: ["bird_care", "rescue_equipment"], lat: 13.0, lng: 77.57, area: "Malleshwaram", open24h: false, capacity: 3, phone: "+91 90000 00003" },
  { id: "o4", name: "Nandi Large Animal Rescue (demo)", type: "ngo", species: ["cattle"], capabilities: ["large_animal", "rescue_equipment", "ambulance"], lat: 13.095, lng: 77.59, area: "Yelahanka", open24h: false, capacity: 2, phone: "+91 90000 00004" },
  { id: "o5", name: "Urban Wildlife Rescue Cell (demo)", type: "wildlife", species: ["snake", "monkey", "other_wildlife", "bird"], capabilities: ["snake_handling", "wildlife", "rescue_equipment"], lat: 13.03, lng: 77.59, area: "Hebbal", open24h: true, capacity: 3, phone: "+91 90000 00005" },
  { id: "o6", name: "Southside Animal Shelter (demo)", type: "shelter", species: ["dog", "cat", "cattle"], capabilities: ["rescue_equipment"], lat: 12.928, lng: 77.585, area: "Jayanagar", open24h: false, capacity: 5, phone: "+91 90000 00006" },
  { id: "o7", name: "Whitefield Pet Clinic (demo)", type: "vet", species: ["dog", "cat", "bird"], capabilities: ["emergency_vet"], lat: 12.969, lng: 77.74, area: "Whitefield", open24h: false, capacity: 3, phone: "+91 90000 00007" },
  { id: "o8", name: "E-City Stray Care Collective (demo)", type: "ngo", species: ["dog", "cat"], capabilities: ["ambulance"], lat: 12.85, lng: 77.665, area: "Electronic City", open24h: false, capacity: 3, phone: "+91 90000 00008" },
  { id: "o9", name: "South Bengaluru Snake Rescuers (demo)", type: "ngo", species: ["snake"], capabilities: ["snake_handling"], lat: 12.92, lng: 77.55, area: "Banashankari", open24h: true, capacity: 2, phone: "+91 90000 00009" },
];

type SeedCase = {
  min: number; // minutes ago
  lat: number; lng: number; place: string; text: string;
  answers?: Partial<Record<SignalKey, Answer>>;
  status?: Status; sent?: { org: string; min: number }[]; accepted?: string;
};

const CASES: SeedCase[] = [
  { min: 15, lat: 12.9352, lng: 77.6245, place: "Near Sony signal, Koramangala 5th Block", text: "Dog hit by a bike near the signal, not getting up, bleeding from the leg" },
  { min: 40, lat: 12.9362, lng: 77.625, place: "Koramangala 5th Block main road", text: "Injured dog lying on the road near the signal, people just passing by" },
  { min: 8, lat: 12.9784, lng: 77.6408, place: "12th Main, Indiranagar", text: "Cobra inside the house in the kitchen corner, kids at home" },
  { min: 25, lat: 12.9116, lng: 77.6474, place: "Near HSR Layout Sector 2 park", text: "Calf stuck in an open drain near the park, crying loudly", sent: [{ org: "o4", min: 22 }] },
  { min: 50, lat: 13.0035, lng: 77.5643, place: "18th Cross, Malleshwaram", text: "Pigeon tangled in manja on a tree branch, hanging upside down", status: "en_route", sent: [{ org: "o3", min: 45 }], accepted: "o3" },
  { min: 120, lat: 12.9308, lng: 77.5838, place: "Jayanagar 4th Block bus stop", text: "Three puppies alone near the bus stop, no mother around for two days" },
  { min: 180, lat: 12.9698, lng: 77.75, place: "ITPL main road, Whitefield", text: "Cat looks very weak and sick, discharge from eyes, sitting under a parked car" },
  { min: 60, lat: 13.0358, lng: 77.597, place: "Apartment complex, Hebbal", text: "Monkey with a wound on its arm sitting on the compound wall, people throwing stones" },
  { min: 30, lat: 12.9166, lng: 77.6101, place: "BTM 2nd Stage", text: "Animal near my gate, please help" },
  { min: 300, lat: 12.8452, lng: 77.6602, place: "Near Infosys gate, Electronic City", text: "Dog with bad skin disease (mange) roaming near the tech park, still eating" },
  { min: 12, lat: 13.1007, lng: 77.5963, place: "Yelahanka main road, near the flyover", text: "Cow lying on the main road after an accident, cannot stand up", sent: [{ org: "o4", min: 3 }] },
  { min: 360, lat: 12.9255, lng: 77.5468, place: "Outside the temple, Banashankari", text: "Stray dog sleeping outside the temple, looks thin, wants food" },
  { min: 35, lat: 12.9756, lng: 77.6066, place: "Footpath, MG Road", text: "Black kite bird fell down, can't move one wing, sitting on the footpath" },
  { min: 5, lat: 12.925, lng: 77.59, place: "Jayanagar 9th Block", text: "Sadak pe kutta ghayal pada hai, khoon nikal raha hai, koi madad nahi kar raha" },
  { min: 400, lat: 12.979, lng: 77.639, place: "Indiranagar 100 ft road", text: "Kitten stuck inside a drain pipe, meowing", status: "resolved", sent: [{ org: "o1", min: 390 }], accepted: "o1" },
];

export function buildSeed(now = Date.now()) {
  const ago = (m: number) => new Date(now - m * 60_000).toISOString();
  const incidents: Incident[] = CASES.map((c, i) => {
    const createdAt = ago(c.min);
    const a = demoAnalyse(c.text, true);
    const orgName = (id: string) => ORGS.find((o) => o.id === id)!.name;
    const inc: Incident = {
      id: `demo-${i + 1}`,
      code: `PS-${1001 + i}`,
      createdAt,
      isDemo: true,
      report: { description: c.text, lat: c.lat, lng: c.lng, locationText: c.place, locationSource: "gps", reporterName: "Demo reporter", reporterPhone: `+91 98000 000${String(i + 10)}` },
      analysis: { ...a, status: "done", source: "demo-rules", at: createdAt },
      answers: c.answers ?? {},
      status: c.status ?? (c.accepted ? "accepted" : c.sent ? "request_sent" : "new"),
      requests: (c.sent ?? []).map((s) => ({ orgId: s.org, sentAt: ago(s.min), status: s.org === c.accepted ? "accepted" : "sent", respondedAt: s.org === c.accepted ? ago(s.min - 2) : undefined })),
      assignedOrgId: c.accepted,
      events: [
        { at: createdAt, actor: "Reporter", type: "reported", note: "Report saved" },
        { at: createdAt, actor: "System", type: "analysed", note: `Demo analyser: ${a.summary}` },
        ...(c.sent ?? []).map((s) => ({ at: ago(s.min), actor: "Reporter", type: "request_sent", note: `Rescue request sent to ${orgName(s.org)}` })),
        ...(c.accepted ? [{ at: ago(c.sent![0].min - 2), actor: orgName(c.accepted), type: "accepted", note: `${orgName(c.accepted)} confirmed it will respond` }] : []),
      ],
    };
    return inc;
  });
  return { orgs: ORGS, incidents };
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
