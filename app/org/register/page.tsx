"use client";
import { AlertTriangle, Building2, Camera, Check, Loader2, LocateFixed, Mail, ShieldCheck } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { FACILITIES, TREATMENT_LEVEL_LABEL } from "@/lib/orgFields";
import { TREATMENT_LEVELS, type Species, type TreatmentLevel } from "@/lib/schemas";
import { AccountMenu, homeFor, useMe } from "../../account";
import { resizePhoto } from "../../photo";
import { Brand, SPECIES_ICON, SPECIES_LABEL } from "../../ui";

const PinPicker = dynamic(() => import("../../maps"), { ssr: false, loading: () => <div className="h-56 animate-pulse rounded-xl bg-slate-200" /> });

const TYPES = [
  { id: "ngo", label: "Rescue group / NGO" },
  { id: "shelter", label: "Shelter" },
  { id: "vet", label: "Animal hospital / clinic" },
  { id: "wildlife", label: "Wildlife responders" },
] as const;
const SPECIES_PICK: (Species | "all")[] = ["all", "dog", "cat", "cattle", "bird", "monkey", "snake", "other_wildlife"];
type Facility = keyof typeof FACILITIES;
const BLR = { lat: 12.9716, lng: 77.5946 };

const input = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[15px] focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20";

function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="tabular grid h-7 w-7 shrink-0 place-items-center rounded-full bg-teal-700 text-xs font-semibold text-white">{n}</span>
        <div><h2 className="font-semibold text-slate-900">{title}</h2>{hint && <p className="mt-0.5 text-sm text-slate-500">{hint}</p>}</div>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm transition ${on ? "border-teal-700 bg-teal-50 font-medium text-teal-900" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"}`}>
      {on && <Check className="h-3.5 w-3.5" />}{children}
    </button>
  );
}

export default function RegisterOrg() {
  const router = useRouter();
  const { me, loading } = useMe();
  const [f, setF] = useState({
    name: "", type: "ngo" as (typeof TYPES)[number]["id"], registrationNumber: "", phone: "", address: "", area: "", about: "", hours: "9 am to 9 pm", open24h: false,
    species: [] as (Species | "all")[], facilities: [] as Facility[], treatmentLevels: ["first_aid"] as TreatmentLevel[],
    teams: { rescue: 2, operation: 0, treatment: 0 }, beds: 0, vetsOnDuty: 0, capacity: 3,
  });
  const [photo, setPhoto] = useState<string>();
  const [certificate, setCertificate] = useState<string>();
  const [point, setPoint] = useState<{ lat: number; lng: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<{ emailed: boolean; code?: string }>();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  useEffect(() => {
    if (loading) return;
    if (!me) router.replace("/signin?as=org");
    else if (me.role !== "user") router.replace(homeFor(me));
  }, [me, loading, router]);

  const locate = () => navigator.geolocation?.getCurrentPosition((p) => setPoint({ lat: p.coords.latitude, lng: p.coords.longitude }), () => setPoint(BLR), { enableHighAccuracy: true, timeout: 8000 });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    if (!photo) return setError("Add a photo of your organisation: your centre, ambulance or team.");
    if (!point) return setError("Mark your location on the map.");
    if (!f.species.length) return setError("Pick the animals you handle.");
    setBusy(true);
    try {
      const r = await fetch("/api/org/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...f, photo, certificate, ...point, registrationNumber: f.registrationNumber || undefined }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Registration failed");
      setDone({ emailed: d.emailed, code: d.code });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <main className="mx-auto grid w-full max-w-lg flex-1 place-items-center px-5 py-16">
        <div className="w-full rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-teal-50 text-teal-700"><Mail className="h-7 w-7" /></span>
          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-900">Check your email</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {done.emailed ? <>We sent your secret access code to <strong>{me?.email}</strong>. Enter it on the next screen to finish signing in.</> : "Email isn't set up on this server yet, so here is your access code. Copy it somewhere safe: it is shown only once."}
          </p>
          {done.code && <p className="tabular mt-4 rounded-xl bg-slate-900 px-4 py-3 font-mono text-xl tracking-widest text-white select-all">{done.code}</p>}
          <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-left text-sm text-amber-900">Your organisation is <strong>waiting for review</strong>. The PawSaathi team checks every organisation before it can receive rescue requests.</p>
          <Link href="/org/verify" className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-teal-700 py-3 font-semibold text-white hover:bg-teal-800">Enter access code</Link>
        </div>
      </main>
    );
  }

  return (
    <div className="flex-1">
      <header className="sticky top-0 z-[900] border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-3"><Link href="/"><Brand /></Link><AccountMenu /></div>
      </header>
      <form onSubmit={submit} className="mx-auto max-w-3xl space-y-4 px-5 py-8 pb-32">
        <div>
          <p className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800"><ShieldCheck className="h-3.5 w-3.5" /> Verified partners only</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">Register your rescue organisation</h1>
          <p className="mt-2 max-w-xl text-slate-600">Tell us what your team can do. Our AI uses this to send you the cases you&apos;re best at: the right animals, the right injuries, the right distance. Every registration is reviewed by our team.</p>
        </div>

        <Section n={1} title="Who you are" hint="A real photo of your centre, ambulance or team helps us verify you.">
          <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
            <label className="group relative flex aspect-square cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 text-center hover:border-teal-600 focus-within:ring-4 focus-within:ring-teal-500/30">
              {photo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={photo} alt="Organisation" className="h-full w-full object-cover" />
                : <span className="flex flex-col items-center gap-2 px-3 text-sm text-slate-500"><Camera className="h-7 w-7 text-teal-700" />Organisation photo</span>}
              <input type="file" accept="image/*" className="sr-only" aria-label="Organisation photo" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setPhoto(await resizePhoto(file, 900, 0.8).catch(() => undefined)); }} />
            </label>
            <div className="space-y-3">
              <label className="block text-sm font-medium text-slate-800">Organisation name<input required className={input} value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={100} placeholder="e.g. Hope Paws Rescue Trust" /></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-800">Type
                  <select className={input} value={f.type} onChange={(e) => set("type", e.target.value as typeof f.type)}>{TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
                </label>
                <label className="block text-sm font-medium text-slate-800">Registration no. <span className="font-normal text-slate-500">(optional)</span><input className={input} value={f.registrationNumber} onChange={(e) => set("registrationNumber", e.target.value)} maxLength={60} placeholder="Trust / AWBI / clinic licence" /></label>
              </div>
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-sm hover:border-teal-600">
                {certificate
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={certificate} alt="Registration document" className="h-12 w-12 rounded-lg object-cover" />
                  : <span className="grid h-12 w-12 place-items-center rounded-lg bg-white text-teal-700 ring-1 ring-slate-200"><ShieldCheck className="h-5 w-5" /></span>}
                <span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{certificate ? "Registration document added" : "Photo of your registration document"} <span className="font-normal text-slate-500">(recommended)</span></span>
                  <span className="block text-xs text-slate-500">Trust deed, NGO / society certificate, AWBI letter or clinic licence. Our AI verification agent reads it, so you&apos;re approved faster.</span></span>
                <input type="file" accept="image/*" className="sr-only" aria-label="Registration document photo" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setCertificate(await resizePhoto(file, 1400, 0.8).catch(() => undefined)); }} />
              </label>
              <label className="block text-sm font-medium text-slate-800">What you do<textarea required className={`${input} min-h-20`} value={f.about} onChange={(e) => set("about", e.target.value)} maxLength={600} placeholder="Street-animal rescue with one ambulance covering east Bengaluru since 2018…" /></label>
            </div>
          </div>
        </Section>

        <Section n={2} title="Where and when" hint="Requests are matched by distance from this point.">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-800">Phone for rescue calls<input required className={input} value={f.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" maxLength={20} placeholder="+91 98xxx xxxxx" /></label>
            <label className="block text-sm font-medium text-slate-800">Area / locality<input required className={input} value={f.area} onChange={(e) => set("area", e.target.value)} maxLength={60} placeholder="Indiranagar" /></label>
          </div>
          <label className="mt-3 block text-sm font-medium text-slate-800">Full address<input required className={input} value={f.address} onChange={(e) => set("address", e.target.value)} maxLength={200} /></label>
          <div className="mt-4">
            {point ? <PinPicker value={point} onChange={setPoint} /> : (
              <button type="button" onClick={locate} className="flex h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-600 hover:border-teal-600">
                <LocateFixed className="h-6 w-6 text-teal-700" /> Use my location, then drag the pin to your centre
              </button>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Chip on={f.open24h} onClick={() => set("open24h", !f.open24h)}>Open 24 hours</Chip>
            {!f.open24h && <label className="text-sm text-slate-700">Hours <input className="ml-1 rounded-lg border border-slate-300 px-2.5 py-1.5" value={f.hours} onChange={(e) => set("hours", e.target.value)} maxLength={60} /></label>}
          </div>
        </Section>

        <Section n={3} title="Animals you handle">
          <div className="flex flex-wrap gap-2">
            {SPECIES_PICK.map((s) => (
              <Chip key={s} on={f.species.includes(s)} onClick={() => set("species", s === "all" ? (f.species.includes("all") ? [] : ["all"]) : toggle(f.species.filter((x) => x !== "all"), s))}>
                {s === "all" ? "🐾 All animals" : `${SPECIES_ICON[s]} ${SPECIES_LABEL[s]}`}
              </Chip>
            ))}
          </div>
        </Section>

        <Section n={4} title="Your teams" hint="How many people are in each team. Zero is fine: we only send what you can handle.">
          <div className="grid gap-3 sm:grid-cols-3">
            {([["rescue", "Rescue team", "Catch and transport"], ["operation", "Operation team", "Drains, wells, heights, traffic"], ["treatment", "Treatment team", "Vets, nurses, paravets"]] as const).map(([k, label, hint]) => (
              <label key={k} className="rounded-xl border border-slate-200 p-3.5">
                <span className="block text-sm font-medium text-slate-900">{label}</span>
                <span className="block text-xs text-slate-500">{hint}</span>
                <input type="number" min={0} max={500} className={`${input} tabular`} value={f.teams[k]} onChange={(e) => set("teams", { ...f.teams, [k]: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
            ))}
          </div>
        </Section>

        <Section n={5} title="Facilities and treatment" hint="Pick everything you can do today, not plans.">
          <p className="text-sm font-medium text-slate-800">Facilities</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(Object.keys(FACILITIES) as Facility[]).map((k) => <Chip key={k} on={f.facilities.includes(k)} onClick={() => set("facilities", toggle(f.facilities, k))}>{FACILITIES[k]}</Chip>)}
          </div>
          <p className="mt-5 text-sm font-medium text-slate-800">Treatment you can give</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {TREATMENT_LEVELS.map((t) => {
              const on = f.treatmentLevels.includes(t);
              return (
                <button key={t} type="button" aria-pressed={on} onClick={() => set("treatmentLevels", toggle(f.treatmentLevels, t))}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${on ? "border-teal-700 bg-teal-50" : "border-slate-200 hover:border-slate-300"}`}>
                  <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border ${on ? "border-teal-700 bg-teal-700 text-white" : "border-slate-300"}`}>{on && <Check className="h-3.5 w-3.5" />}</span>
                  <span><span className="block text-sm font-medium text-slate-900">{TREATMENT_LEVEL_LABEL[t].label}</span><span className="block text-xs text-slate-500">{TREATMENT_LEVEL_LABEL[t].hint}</span></span>
                </button>
              );
            })}
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <label className="block text-sm font-medium text-slate-800">Vets on duty<input type="number" min={0} className={`${input} tabular`} value={f.vetsOnDuty} onChange={(e) => set("vetsOnDuty", Math.max(0, Number(e.target.value) || 0))} /></label>
            <label className="block text-sm font-medium text-slate-800">Beds / kennels<input type="number" min={0} className={`${input} tabular`} value={f.beds} onChange={(e) => set("beds", Math.max(0, Number(e.target.value) || 0))} /></label>
            <label className="block text-sm font-medium text-slate-800">Rescues at once<input type="number" min={1} max={100} className={`${input} tabular`} value={f.capacity} onChange={(e) => set("capacity", Math.max(1, Number(e.target.value) || 1))} /></label>
          </div>
        </Section>

        <p className="flex gap-2 rounded-xl bg-slate-100 px-4 py-3 text-xs leading-relaxed text-slate-600"><Building2 className="h-4 w-4 shrink-0" />By registering you confirm these details are true. False registrations, harmful treatment or abandoned rescues lead to suspension, a permanent ban and may be reported to the authorities.</p>

        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          <div className="mx-auto flex max-w-3xl flex-col gap-2 sm:flex-row sm:items-center">
            {error ? <p role="alert" className="flex flex-1 gap-2 text-sm text-red-700"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</p> : <p className="flex-1 text-xs text-slate-500">Signed in as {me?.email}</p>}
            <button disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 py-3 font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60">
              {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Checking with AI…</> : "Submit for review"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
