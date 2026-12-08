import type { LocationCheck } from "./schemas";

/** Where the phone's GPS says the reporter is (from reverse geocoding). */
export type GpsPlace = { pincode?: string; areas: string[]; label: string };
/** What India Post says a PIN code covers. */
export type PinInfo = { valid: boolean; areas: string[]; district?: string };

// Words that appear in every Bengaluru address and say nothing about the area.
const NOISE = new Set("road rd main cross near opp opposite behind beside next layout block blk stage phase sector street st lane nagar extn extension bengaluru bangalore karnataka india city south north east west urban corporation the and post office bk ho so".split(" "));

export function areaTokens(...texts: (string | undefined)[]): string[] {
  return texts.join(" ").toLowerCase().replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter((w) => w.length >= 4 && !NOISE.has(w));
}

function editDistance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Loose match: same word, one a prefix of the other, or a small spelling slip (Kormangala ≈ Koramangala). */
export function sameArea(a: string, b: string) {
  if (a === b) return true;
  if (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a))) return true;
  return a.length >= 6 && b.length >= 6 && editDistance(a, b) <= 2;
}

export function overlap(a: string[], b: string[]) {
  return a.find((x) => b.some((y) => sameArea(x, y)));
}

/** Compares what the reporter typed with what their GPS says. Never blocks a report; it only tells rescuers how far to trust the address. */
export function checkLocation(typed: { address?: string; pincode?: string }, gps?: GpsPlace, pin?: PinInfo): LocationCheck {
  const addr = areaTokens(typed.address);
  const pinAreas = pin?.areas.flatMap((a) => areaTokens(a)) ?? [];
  if (typed.pincode && pin && !pin.valid) return { status: "mismatch", detail: `PIN ${typed.pincode} doesn't exist. Check the number.`, gpsArea: gps?.label, gpsPincode: gps?.pincode };
  if (!gps) {
    // No GPS: the best we can do is check the address and the PIN against each other.
    if (typed.pincode && pin?.valid && addr.length) {
      const where = `${pin.areas.slice(0, 2).join(", ")}${pin.district ? `, ${pin.district}` : ""}`;
      return overlap(addr, pinAreas)
        ? { status: "match", detail: `No GPS, but the address matches PIN ${typed.pincode} (${where}).` }
        : { status: "mismatch", detail: `PIN ${typed.pincode} covers ${where}, which doesn't look like the address. Check both.` };
    }
    if (typed.pincode && pin?.valid) return { status: "unverified", detail: `No GPS. Using PIN ${typed.pincode} (${pin.areas.slice(0, 2).join(", ")}${pin.district ? `, ${pin.district}` : ""}).` };
    return { status: "unverified", detail: "No GPS and no PIN code, so the address can't be checked." };
  }
  const base = { gpsArea: gps.label, gpsPincode: gps.pincode };
  const gpsAreas = gps.areas.flatMap((a) => areaTokens(a));
  if (!typed.pincode && !addr.length) return { status: "match", detail: `Using GPS: ${gps.label}`, ...base };

  if (typed.pincode && gps.pincode === typed.pincode) return { status: "match", detail: `PIN ${typed.pincode} matches the GPS location.`, ...base };
  const addrHit = overlap(addr, gpsAreas);
  const pinHit = overlap(pinAreas, gpsAreas); // against GPS only: address and PIN agreeing with each other proves nothing
  if (addrHit && (!typed.pincode || pinHit)) return { status: "match", detail: `Address matches the GPS area (${gps.label}).`, ...base };
  if (addrHit || pinHit) return { status: "near", detail: `Close to the GPS location (${gps.label}${gps.pincode ? `, PIN ${gps.pincode}` : ""}). Rescuers will use the GPS pin.`, ...base };
  if (typed.pincode && gps.pincode && typed.pincode.slice(0, 3) === gps.pincode.slice(0, 3) && !addr.length)
    return { status: "near", detail: `PIN ${typed.pincode} is in the same city zone as the GPS (${gps.pincode}).`, ...base };
  return { status: "mismatch", detail: `GPS places you in ${gps.label}${gps.pincode ? ` (PIN ${gps.pincode})` : ""}. Check the address, or confirm you're reporting from somewhere else.`, ...base };
}

// ---- Free lookups: OpenStreetMap Nominatim (1 request/second policy) and India Post PIN directory.
// shortcut: in-memory cache and no queue; fine for a demo, add a proper rate limiter before real traffic.
const UA = { "User-Agent": "PawSaathi-hackathon-prototype/0.1", "Accept-Language": "en" };
const cache = new Map<string, unknown>();
async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T | undefined> {
  if (cache.has(url)) return cache.get(url) as T;
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return undefined;
    const data = (await res.json()) as T;
    cache.set(url, data);
    return data;
  } catch {
    return undefined;
  }
}

type NominatimAddress = Record<string, string | undefined>;
export async function reverseGeocode(lat: number, lng: number): Promise<GpsPlace | undefined> {
  const r = await getJson<{ address?: NominatimAddress }>(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}`, UA);
  const a = r?.address;
  if (!a) return undefined;
  const areas = [a.neighbourhood, a.suburb, a.quarter, a.city_district, a.village, a.town, a.road].filter((x): x is string => !!x);
  return { pincode: a.postcode?.replace(/\s/g, ""), areas, label: [a.neighbourhood ?? a.suburb, a.city ?? a.town ?? a.county].filter(Boolean).join(", ") || areas[0] || "your location" };
}

export async function pinLookup(pin: string): Promise<PinInfo | undefined> {
  const r = await getJson<{ Status: string; PostOffice: { Name: string; District: string; Block: string }[] | null }[]>(`https://api.postalpincode.in/pincode/${pin}`);
  if (!r?.[0]) return undefined;
  const po = r[0].PostOffice ?? [];
  return { valid: r[0].Status === "Success" && po.length > 0, areas: po.map((p) => p.Name), district: po[0]?.District };
}

/** Address + PIN to coordinates, for reports made with location turned off. */
// Street-level text like "Near Sony signal, Koramangala" rarely geocodes, so fall back from precise to coarse:
// the full text, then the PIN code area, then the area names found in the address.
export async function forwardGeocode(address: string, pin?: string): Promise<{ lat: number; lng: number } | undefined> {
  const base = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in";
  const areas = areaTokens(address).slice(0, 2).join(" ");
  const attempts = [
    address && `${base}&q=${encodeURIComponent([address, pin, "India"].filter(Boolean).join(", "))}`,
    pin && `${base}&postalcode=${pin}`,
    areas && `${base}&q=${encodeURIComponent(`${areas}, Bengaluru`)}`,
  ].filter((u): u is string => !!u);
  for (const [i, url] of attempts.entries()) {
    if (i > 0 && !cache.has(url)) await new Promise((r) => setTimeout(r, 1100)); // Nominatim: max 1 request per second
    const r = await getJson<{ lat: string; lon: string }[]>(url, UA);
    if (r?.[0]) return { lat: Number(r[0].lat), lng: Number(r[0].lon) };
  }
  return undefined;
}

/** Everything the report form and the server need, in one call. */
export async function verifyLocation(input: { lat?: number; lng?: number; address?: string; pincode?: string }) {
  const [gps, pin] = await Promise.all([
    input.lat !== undefined && input.lng !== undefined ? reverseGeocode(input.lat, input.lng) : undefined,
    input.pincode ? pinLookup(input.pincode) : undefined,
  ]);
  const check = checkLocation({ address: input.address, pincode: input.pincode }, gps, pin);
  const point = input.lat === undefined && (input.address || input.pincode) ? await forwardGeocode(input.address ?? "", input.pincode) : undefined;
  return { check, point };
}
