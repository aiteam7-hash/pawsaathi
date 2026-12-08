"use client";
import { AlertTriangle, Ban, Bot, Check, CheckCircle2, ChevronDown, Copy, Download, Eye, EyeOff, FileText, Gavel, History, KeyRound, Loader2, Lock, MapPinned, Pause, Play, Plus, RefreshCw, Search, Settings, ShieldAlert, ShieldCheck, Sparkles, Trash2, TrendingDown, Users, X } from "lucide-react";
import { AgentTab, InsightsTab } from "./AiTabs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FACILITIES, TREATMENT_LEVEL_LABEL } from "@/lib/orgFields";
import { ALLEGATIONS, LEGAL_STATUSES, type AuditEntry, type BlacklistEntry, type LegalCase, type Org, type OrgStatus } from "@/lib/schemas";
import { TIER_LABEL, type OrgScore } from "@/lib/scoring";
import { useMe } from "../account";
import { resizePhoto } from "../photo";
import { AppShell, btn, timeAgo } from "../ui";

type AdminOrg = Org & {
  effectiveStatus: OrgStatus; score: OrgScore; active: number;
  account: { id: string; email: string; codeVersion: number; codeIssuedAt: string; lastLoginAt?: string; revealable: boolean; locked: boolean } | null;
};
type Data = {
  orgs: AdminOrg[]; blacklist: BlacklistEntry[]; legalCases: LegalCase[]; audit: AuditEntry[];
  incidents: { id: string; code: string; status: string; description: string; assignedOrgId?: string; createdAt: string; requestedOrgIds: string[] }[];
  vault: { setUp: boolean; locked: boolean };
  system: { supabase: boolean; google: boolean; devLogin: boolean; mail: boolean; ai: { claude: boolean; gemini: boolean; claudeModel: string; geminiModel: string } };
};
type Tab = "agent" | "orgs" | "blacklist" | "legal" | "insights" | "audit" | "settings";

async function adminPost(body: object) {
  const r = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? "That didn't work");
  return d;
}

const STATUS_STYLE: Record<OrgStatus, string> = {
  pending: "bg-amber-100 text-amber-900", active: "bg-emerald-100 text-emerald-900", suspended: "bg-orange-100 text-orange-900", banned: "bg-red-100 text-red-900",
};
const TIER_STYLE = { top: "text-emerald-700", reliable: "text-teal-700", watch: "text-amber-700", at_risk: "text-red-700" };
const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20";

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[2000] grid place-items-center bg-slate-950/50 p-4 backdrop-blur-sm" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal aria-label={title} className={`max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl [animation:menu-in_.16s_ease-out] ${wide ? "max-w-3xl" : "max-w-md"}`}>
        <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold text-slate-900">{title}</h2><button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button></div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export default function AdminPage() {
  const router = useRouter();
  const { me, loading } = useMe();
  const [data, setData] = useState<Data>();
  const [error, setError] = useState<string>();
  const [tab, setTab] = useState<Tab>("orgs");
  const reload = () => fetch("/api/admin", { cache: "no-store" }).then(async (r) => {
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    setData(d);
  }).catch((e) => setError(e.message));

  useEffect(() => {
    if (loading) return;
    if (!me) router.replace("/signin?as=user&next=/admin");
    else if (me.role === "admin") reload();
  }, [me, loading, router]);

  if (!loading && me && me.role !== "admin") return <AppShell active="/admin" title="Admin"><p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">This page is for PawSaathi admins only.</p></AppShell>;
  if (error && !data) return <AppShell active="/admin" title="Admin"><p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}</p></AppShell>;
  if (!data) return <AppShell active="/admin" title="Admin"><div className="h-64 animate-pulse rounded-xl bg-slate-200" /></AppShell>;

  const pending = data.orgs.filter((o) => o.effectiveStatus === "pending").length;
  const atRisk = data.orgs.filter((o) => o.score.tier === "at_risk" && o.effectiveStatus === "active").length;
  const tabs: { id: Tab; label: string; icon: typeof Users; count?: number }[] = [
    { id: "agent", label: "AI dispatcher", icon: Bot },
    { id: "orgs", label: "Organisations", icon: Users, count: data.orgs.length },
    { id: "blacklist", label: "Blacklist", icon: Ban, count: data.blacklist.length },
    { id: "legal", label: "Legal cases", icon: Gavel, count: data.legalCases.length },
    { id: "insights", label: "Hotspots & reports", icon: MapPinned },
    { id: "audit", label: "Activity log", icon: History },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  return (
    <AppShell active="/admin" title="Admin panel" subtitle={`Signed in as ${me?.email}`} actions={<button type="button" className={btn.secondary} onClick={() => { reload(); toast.success("Refreshed"); }}><RefreshCw className="h-4 w-4" /> Refresh</button>}>
      {!data.vault.setUp && (
        <button type="button" onClick={() => setTab("settings")} className="mb-4 flex w-full items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-left text-sm text-amber-900">
          <Lock className="h-5 w-5 shrink-0" /><span><strong>Set your master admin password.</strong> Until you do, new organisation access codes can&apos;t be revealed later. Open Settings.</span>
        </button>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Organisations", data.orgs.length, "text-slate-900"],
          ["Waiting for review", pending, pending ? "text-amber-700" : "text-slate-900"],
          ["At risk (low score)", atRisk, atRisk ? "text-red-700" : "text-slate-900"],
          ["Suspended or banned", data.orgs.filter((o) => ["suspended", "banned"].includes(o.effectiveStatus)).length, "text-slate-900"],
        ].map(([l, v, c]) => (
          <div key={l as string} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{l}</p><p className={`tabular mt-1 text-2xl font-semibold ${c}`}>{v}</p></div>
        ))}
      </div>

      <div className="mt-5 flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm transition ${tab === t.id ? "border-teal-700 font-medium text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            <t.icon className="h-4 w-4" />{t.label}{t.count !== undefined && <span className="tabular rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{t.count}</span>}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {tab === "orgs" && <OrgsTab data={data} reload={reload} onFileCase={() => setTab("legal")} />}
        {tab === "blacklist" && <BlacklistTab data={data} reload={reload} />}
        {tab === "legal" && <LegalTab data={data} reload={reload} adminName={me?.name ?? ""} />}
        {tab === "agent" && <AgentTab />}
        {tab === "insights" && <InsightsTab />}
        {tab === "audit" && <AuditTab data={data} />}
        {tab === "settings" && <SettingsTab data={data} reload={reload} />}
      </div>
    </AppShell>
  );
}

// ---------------- Organisations
function OrgsTab({ data, reload, onFileCase }: { data: Data; reload: () => void; onFileCase: () => void }) {
  const [filter, setFilter] = useState<"all" | OrgStatus | "at_risk">("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string>();
  const [modal, setModal] = useState<{ kind: "reveal" | "suspend" | "ban" | "reactivate" | "regenerate" | "adjust"; org: AdminOrg }>();
  const list = data.orgs
    .filter((o) => filter === "all" || (filter === "at_risk" ? o.score.tier === "at_risk" : o.effectiveStatus === filter))
    .filter((o) => !q || `${o.name} ${o.area} ${o.account?.email ?? ""}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.effectiveStatus === "pending") - Number(a.effectiveStatus === "pending") || a.score.score - b.score.score);

  const quick = async (body: object, msg: string) => {
    try { await adminPost(body); toast.success(msg); reload(); } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, area or email" className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none" />
        </div>
        {(["all", "pending", "active", "at_risk", "suspended", "banned"] as const).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} className={`rounded-full px-3 py-1.5 text-sm ${filter === f ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-300"}`}>
            {f === "at_risk" ? "At risk" : f[0].toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      <ul className="mt-4 space-y-2.5">
        {list.length === 0 && <li className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No organisations match.</li>}
        {list.map((o) => {
          const expanded = open === o.id;
          return (
            <li key={o.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center gap-4 p-4">
                {o.photo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={o.photo} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
                  : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-slate-100 text-lg">🐾</span>}
                <div className="min-w-48 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">{o.name}
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[o.effectiveStatus]}`}>{o.effectiveStatus}</span>
                    {o.isDemo && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">demo</span>}
                    {o.aiReview?.verdict === "suspicious" && <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700"><ShieldAlert className="h-3 w-3" />AI flagged</span>}
                  </p>
                  <p className="text-xs text-slate-500">{o.area} · {o.active} active rescue{o.active === 1 ? "" : "s"}{o.suspendedUntil && o.effectiveStatus === "suspended" ? ` · until ${new Date(o.suspendedUntil).toLocaleDateString("en-IN")}` : ""}</p>
                </div>
                <div className="w-28 text-right">
                  <p className={`tabular text-xl font-semibold ${TIER_STYLE[o.score.tier]}`}>{o.score.score}</p>
                  <p className="text-xs text-slate-500">{TIER_LABEL[o.score.tier]}</p>
                </div>
                <CodeCell org={o} onReveal={() => setModal({ kind: "reveal", org: o })} />
                <button type="button" onClick={() => setOpen(expanded ? undefined : o.id)} aria-expanded={expanded} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-sm text-slate-600 hover:bg-slate-100">
                  Manage <ChevronDown className={`h-4 w-4 transition ${expanded ? "rotate-180" : ""}`} />
                </button>
              </div>

              {expanded && (
                <div className="grid gap-5 border-t border-slate-100 bg-slate-50/60 p-4 lg:grid-cols-[1.2fr_1fr]">
                  <div className="space-y-4 text-sm">
                    <div className="flex flex-wrap gap-2">
                      {o.effectiveStatus === "pending" && <button type="button" className={btn.primary} onClick={() => quick({ type: "org_approve", orgId: o.id }, `${o.name} approved`)}><CheckCircle2 className="h-4 w-4" /> Approve</button>}
                      {o.effectiveStatus === "active" && <button type="button" className={btn.secondary} onClick={() => setModal({ kind: "suspend", org: o })}><Pause className="h-4 w-4" /> Suspend</button>}
                      {["suspended", "banned"].includes(o.effectiveStatus) && <button type="button" className={btn.secondary} onClick={() => setModal({ kind: "reactivate", org: o })}><Play className="h-4 w-4" /> Reactivate</button>}
                      {o.effectiveStatus !== "banned" && <button type="button" className={`${btn.secondary} !text-red-700`} onClick={() => setModal({ kind: "ban", org: o })}><Ban className="h-4 w-4" /> Ban</button>}
                      {o.account && <button type="button" className={btn.secondary} onClick={() => setModal({ kind: "regenerate", org: o })}><KeyRound className="h-4 w-4" /> New access code</button>}
                      <button type="button" className={btn.secondary} onClick={() => setModal({ kind: "adjust", org: o })}><TrendingDown className="h-4 w-4" /> Adjust score</button>
                      <Link href={`/portal/${o.id}`} className={btn.secondary}><Eye className="h-4 w-4" /> View their dashboard</Link>
                      <button type="button" className={btn.secondary} onClick={onFileCase}><Gavel className="h-4 w-4" /> File a case</button>
                    </div>
                    {o.statusReason && <p className="rounded-lg bg-white p-3 text-slate-700 ring-1 ring-slate-200"><strong>Reason:</strong> {o.statusReason}</p>}
                    <AiVerification org={o} onDone={reload} />
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-white p-3 ring-1 ring-slate-200">
                      <div><dt className="text-xs text-slate-500">Login email</dt><dd className="truncate">{o.account?.email ?? o.ownerEmail ?? "None (demo)"}</dd></div>
                      <div><dt className="text-xs text-slate-500">Phone</dt><dd>{o.phone}</dd></div>
                      <div><dt className="text-xs text-slate-500">Teams</dt><dd>{o.teams ? `Rescue ${o.teams.rescue} · Operation ${o.teams.operation} · Treatment ${o.teams.treatment}` : "-"}</dd></div>
                      <div><dt className="text-xs text-slate-500">Treatment</dt><dd>{(o.treatmentLevels ?? []).map((t) => TREATMENT_LEVEL_LABEL[t].label).join(", ") || "-"}</dd></div>
                      <div className="col-span-2"><dt className="text-xs text-slate-500">Facilities</dt><dd>{o.capabilities.map((c) => FACILITIES[c as keyof typeof FACILITIES] ?? c).join(", ") || "-"}</dd></div>
                      {o.registrationNumber && <div><dt className="text-xs text-slate-500">Registration no.</dt><dd>{o.registrationNumber}</dd></div>}
                      {o.account?.lastLoginAt && <div><dt className="text-xs text-slate-500">Last sign-in</dt><dd>{timeAgo(o.account.lastLoginAt)}</dd></div>}
                    </dl>
                  </div>
                  <div className="rounded-lg bg-white p-3 text-sm ring-1 ring-slate-200">
                    <p className="font-medium text-slate-900">How the score of {o.score.score} is made</p>
                    <ul className="mt-2 divide-y divide-slate-100">
                      {o.score.breakdown.map((b, i) => (
                        <li key={i} className="flex justify-between gap-3 py-1.5"><span className="text-slate-600">{b.label}</span><span className={`tabular font-medium ${i === 0 ? "text-slate-900" : b.delta > 0 ? "text-emerald-700" : "text-red-700"}`}>{i === 0 ? b.delta : `${b.delta > 0 ? "+" : ""}${b.delta}`}</span></li>
                      ))}
                    </ul>
                    {o.score.tier === "at_risk" && <p className="mt-2 flex gap-1.5 rounded-md bg-red-50 p-2 text-xs text-red-800"><AlertTriangle className="h-4 w-4 shrink-0" />Low score: consider suspending, a warning, or filing a case.</p>}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {modal?.kind === "reveal" && <RevealModal org={modal.org} vault={data.vault} onClose={() => setModal(undefined)} />}
      {modal && modal.kind !== "reveal" && <OrgActionModal kind={modal.kind} org={modal.org} onClose={() => setModal(undefined)} onDone={reload} />}
    </>
  );
}

/** The AI verification agent's findings: document read, checks, verdict. Advisory only. */
function AiVerification({ org, onDone }: { org: AdminOrg; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const r = org.aiReview;
  const icon = { pass: "✅", fail: "❌", unclear: "❔" } as const;
  return (
    <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-medium text-slate-900"><Sparkles className="h-4 w-4 text-violet-600" /> AI verification agent{r && <>: <span className={r.verdict === "suspicious" ? "text-red-700" : r.verdict === "looks_genuine" ? "text-emerald-700" : "text-amber-700"}>{r.verdict.replace("_", " ")}</span></>}</p>
        {!org.isDemo && <button type="button" className="text-xs font-medium text-violet-700 underline disabled:opacity-50" disabled={busy} onClick={async () => {
          setBusy(true);
          try { await adminPost({ type: "org_reverify", orgId: org.id }); toast.success("Verification re-run"); onDone(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
        }}>{busy ? "Checking…" : r ? "Re-run" : "Run verification"}</button>}
      </div>
      {!r ? <p className="mt-1 text-slate-500">Not run yet.</p> : (
        <>
          {r.document && (
            <div className="mt-2 flex gap-3 rounded-md bg-slate-50 p-2">
              {org.certificate && (
                // eslint-disable-next-line @next/next/no-img-element
                <a href={org.certificate} target="_blank" rel="noreferrer"><img src={org.certificate} alt="Registration document" className="h-16 w-16 rounded object-cover ring-1 ring-slate-200" /></a>
              )}
              <dl className="grid flex-1 grid-cols-2 gap-x-3 text-xs">
                <dt className="text-slate-500">Document</dt><dd>{r.document.present ? r.document.kind : "None uploaded"}</dd>
                {r.document.present && <>
                  <dt className="text-slate-500">Name on it</dt><dd>{r.document.nameOnDocument ?? "-"}</dd>
                  <dt className="text-slate-500">Reg. number</dt><dd>{r.document.registrationNumber ?? "-"}</dd>
                  <dt className="text-slate-500">Issued by</dt><dd>{r.document.issuedBy ?? "-"}{r.document.date ? `, ${r.document.date}` : ""}</dd>
                </>}
              </dl>
            </div>
          )}
          {r.checks && <ul className="mt-2 space-y-0.5 text-slate-700">{r.checks.map((c) => <li key={c.label}>{icon[c.result]} {c.label}</li>)}</ul>}
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-slate-600">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          <p className="mt-1 text-[11px] text-slate-400">{r.provider} · {timeAgo(r.at)} · a suggestion; you decide</p>
        </>
      )}
    </div>
  );
}

function CodeCell({ org, onReveal }: { org: AdminOrg; onReveal: () => void }) {
  if (!org.account) return <div className="hidden w-56 text-xs text-slate-400 md:block">No login (demo org)</div>;
  return (
    <div className="w-full min-w-0 md:w-56">
      <p className="truncate text-xs text-slate-500">{org.account.email}</p>
      <div className="mt-0.5 flex items-center gap-1.5">
        <span className="font-mono text-sm tracking-widest text-slate-700">PAW-••••-••••</span>
        <button type="button" onClick={onReveal} aria-label={`Reveal access code for ${org.name}`} title="Reveal with master password" className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><Eye className="h-4 w-4" /></button>
        {org.account.locked && <span className="text-xs text-red-600">locked</span>}
      </div>
    </div>
  );
}

function RevealModal({ org, vault, onClose }: { org: AdminOrg; vault: Data["vault"]; onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [code, setCode] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [left, setLeft] = useState(30);
  useEffect(() => {
    if (!code) return;
    const t = setInterval(() => setLeft((n) => { if (n <= 1) { onClose(); return 0; } return n - 1; }), 1000);
    return () => clearInterval(t);
  }, [code, onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try { setCode((await adminPost({ type: "reveal_code", accountId: org.account!.id, password: pw })).code); setPw(""); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <Modal title="Reveal access code" onClose={onClose}>
      <p className="text-sm text-slate-600">{org.name} · {org.account!.email}</p>
      {!vault.setUp ? <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Set the master admin password in Settings first.</p> : code ? (
        <div className="mt-4">
          <div className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3">
            <span className="flex-1 select-all font-mono text-lg tracking-widest text-white">{code}</span>
            <button type="button" aria-label="Copy" className="rounded-md p-1.5 text-slate-300 hover:bg-white/10" onClick={() => { navigator.clipboard.writeText(code); toast.success("Copied"); }}><Copy className="h-4 w-4" /></button>
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500"><EyeOff className="h-3.5 w-3.5" /> Hides in {left}s. This reveal is recorded in the activity log.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <label className="block text-sm font-medium text-slate-800">Master admin password
            <input type="password" autoFocus required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" className={field} />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button disabled={busy || !pw} className={`${btn.primary} w-full justify-center`}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />} Reveal</button>
        </form>
      )}
    </Modal>
  );
}

function OrgActionModal({ kind, org, onClose, onDone }: { kind: "suspend" | "ban" | "reactivate" | "regenerate" | "adjust"; org: AdminOrg; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [days, setDays] = useState(7);
  const [delta, setDelta] = useState(-10);
  const [blacklist, setBlacklist] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [issued, setIssued] = useState<{ code: string; emailed: boolean }>();
  const meta = {
    suspend: { title: `Suspend ${org.name}`, cta: "Suspend", body: { type: "org_suspend", orgId: org.id, days, reason } },
    ban: { title: `Ban ${org.name}`, cta: "Ban", body: { type: "org_ban", orgId: org.id, reason, blacklist } },
    reactivate: { title: `Reactivate ${org.name}`, cta: "Reactivate", body: { type: "org_reactivate", orgId: org.id, reason } },
    regenerate: { title: "Issue a new access code", cta: "Issue new code", body: { type: "regenerate_code", orgId: org.id } },
    adjust: { title: `Adjust score for ${org.name}`, cta: "Apply", body: { type: "adjust_score", orgId: org.id, delta, reason } },
  }[kind];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const d = await adminPost(meta.body);
      onDone();
      if (kind === "regenerate") setIssued({ code: d.code, emailed: d.emailed });
      else { toast.success("Done"); onClose(); }
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };

  return (
    <Modal title={meta.title} onClose={onClose}>
      {issued ? (
        <div>
          <p className="text-sm text-slate-600">{issued.emailed ? `Emailed to ${org.account?.email}.` : "Email isn't configured, so send it to them yourself."} The old code stopped working. This is shown once; you can reveal it again later with the master password.</p>
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3">
            <span className="flex-1 select-all font-mono text-lg tracking-widest text-white">{issued.code}</span>
            <button type="button" aria-label="Copy" className="rounded-md p-1.5 text-slate-300 hover:bg-white/10" onClick={() => { navigator.clipboard.writeText(issued.code); toast.success("Copied"); }}><Copy className="h-4 w-4" /></button>
          </div>
          <button type="button" className={`${btn.primary} mt-4 w-full justify-center`} onClick={onClose}>Done</button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3 text-sm">
          {kind === "regenerate" && <p className="text-slate-600">The current code stops working at once. The new code is emailed to {org.account?.email}, who enters it on their next sign-in. Use this to let a suspended organisation back in after review, or if a code leaked.</p>}
          {kind === "suspend" && <label className="block font-medium text-slate-800">For how many days<input type="number" min={1} max={365} value={days} onChange={(e) => setDays(Number(e.target.value) || 1)} className={`${field} tabular`} /></label>}
          {kind === "adjust" && <label className="block font-medium text-slate-800">Points (negative is a penalty)<input type="number" min={-50} max={50} value={delta} onChange={(e) => setDelta(Number(e.target.value) || 0)} className={`${field} tabular`} /></label>}
          {kind !== "regenerate" && <label className="block font-medium text-slate-800">Reason (recorded and shown to the organisation)<textarea required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} className={`${field} min-h-20`} placeholder={kind === "ban" ? "Harmful treatment in case PS-1234; animal died after…" : ""} /></label>}
          {kind === "ban" && <label className="flex items-start gap-2 text-slate-700"><input type="checkbox" checked={blacklist} onChange={(e) => setBlacklist(e.target.checked)} className="mt-0.5" />Also blacklist the name and email, so they can&apos;t register again</label>}
          {error && <p role="alert" className="text-red-700">{error}</p>}
          <button disabled={busy} className={`${kind === "ban" ? "inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700" : btn.primary} w-full justify-center`}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{meta.cta}</button>
        </form>
      )}
    </Modal>
  );
}

// ---------------- Blacklist
function BlacklistTab({ data, reload }: { data: Data; reload: () => void }) {
  const [f, setF] = useState({ name: "", email: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<BlacklistEntry>();
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { await adminPost({ type: "blacklist_add", ...f }); setF({ name: "", email: "", reason: "" }); toast.success("Added to the blacklist"); reload(); }
    catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <div>
        <p className="text-sm text-slate-600">Blacklisted names (spelling, case and spaces don&apos;t matter) and emails can&apos;t register. Remove an entry when the organisation has improved and shown its legal documents.</p>
        <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {data.blacklist.length === 0 && <li className="p-6 text-center text-sm text-slate-500">Nobody is blacklisted.</li>}
          {data.blacklist.map((b) => (
            <li key={b.id} className="flex items-start gap-3 p-4">
              <Ban className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900">{b.name}{b.email && <span className="ml-2 text-sm font-normal text-slate-500">{b.email}</span>}</p>
                <p className="text-sm text-slate-600">{b.reason}</p>
                <p className="mt-0.5 text-xs text-slate-400">Added {timeAgo(b.addedAt)} by {b.by}</p>
              </div>
              <button type="button" className={btn.secondary} onClick={() => setRemoving(b)}><Trash2 className="h-4 w-4" /> Remove</button>
            </li>
          ))}
        </ul>
      </div>
      <form onSubmit={add} className="h-fit space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
        <p className="font-medium text-slate-900">Add to blacklist</p>
        <label className="block text-slate-700">Organisation name<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={field} /></label>
        <label className="block text-slate-700">Email (optional)<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={field} /></label>
        <label className="block text-slate-700">Reason<textarea required minLength={3} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} className={`${field} min-h-16`} /></label>
        <button disabled={busy} className={`${btn.primary} w-full justify-center`}><Plus className="h-4 w-4" /> Add</button>
      </form>
      {removing && <RemoveBlacklist entry={removing} onClose={() => setRemoving(undefined)} onDone={reload} />}
    </div>
  );
}

function RemoveBlacklist({ entry, onClose, onDone }: { entry: BlacklistEntry; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={`Remove ${entry.name} from the blacklist?`} onClose={onClose}>
      <form className="space-y-3 text-sm" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        try { await adminPost({ type: "blacklist_remove", id: entry.id, reason }); toast.success("Removed"); onDone(); onClose(); } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
      }}>
        <p className="text-slate-600">They will be able to register again (and will need fresh approval).</p>
        <label className="block font-medium text-slate-800">Why (e.g. documents checked)<textarea required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} className={`${field} min-h-16`} /></label>
        <button disabled={busy} className={`${btn.primary} w-full justify-center`}>Remove from blacklist</button>
      </form>
    </Modal>
  );
}

// ---------------- Legal cases
type Draft = Omit<LegalCase, "ref" | "orgName" | "createdAt" | "updatedAt" | "id"> & { id?: string };
const emptyDraft = (orgId: string, complainant: string): Draft => ({ orgId, title: "", authority: "Animal Welfare Board of India / District SPCA / Jurisdictional Police Station", allegations: [], summary: "", incidentCodes: [], evidence: [], status: "draft", complainant });

function LegalTab({ data, reload, adminName }: { data: Data; reload: () => void; adminName: string }) {
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState({ caption: "", text: "" });
  const [drafting, setDrafting] = useState(false);
  const orgCases = useMemo(() => (draft ? data.incidents.filter((i) => i.assignedOrgId === draft.orgId || i.requestedOrgIds.includes(draft.orgId)) : []), [draft, data.incidents]);
  const STATUS_TONE: Record<LegalCase["status"], string> = { draft: "bg-slate-100 text-slate-700", ready: "bg-sky-100 text-sky-900", filed: "bg-violet-100 text-violet-900", closed: "bg-emerald-100 text-emerald-900" };

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try { const d = await adminPost({ type: "legal_save", ...draft }); setDraft({ ...draft, id: d.id }); toast.success("Saved"); reload(); return d.id as string; }
    catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  };

  if (draft) {
    const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft({ ...draft, [k]: v });
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <button type="button" className="text-sm text-slate-500 hover:text-slate-900" onClick={() => setDraft(undefined)}>← All legal cases</button>
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block font-medium text-slate-800">Against organisation
              <select value={draft.orgId} onChange={(e) => setDraft({ ...draft, orgId: e.target.value, incidentCodes: [] })} className={field}>{data.orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
            </label>
            <label className="block font-medium text-slate-800">Status
              <select value={draft.status} onChange={(e) => set("status", e.target.value as Draft["status"])} className={field}>{LEGAL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            </label>
          </div>
          <label className="block font-medium text-slate-800">Title<input value={draft.title} onChange={(e) => set("title", e.target.value)} placeholder="Negligent treatment of injured dog in case PS-1234" className={field} /></label>
          <label className="block font-medium text-slate-800">Addressed to<input value={draft.authority} onChange={(e) => set("authority", e.target.value)} className={field} /></label>
          <label className="block font-medium text-slate-800">Complainant (name, designation)<input value={draft.complainant} onChange={(e) => set("complainant", e.target.value)} className={field} /></label>
          <fieldset>
            <legend className="font-medium text-slate-800">Allegations</legend>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {ALLEGATIONS.map((a) => (
                <label key={a} className="flex items-center gap-2 text-slate-700"><input type="checkbox" checked={draft.allegations.includes(a)} onChange={() => set("allegations", draft.allegations.includes(a) ? draft.allegations.filter((x) => x !== a) : [...draft.allegations, a])} />{a}</label>
              ))}
            </div>
          </fieldset>
          <div className="flex justify-end -mb-2">
            <button type="button" className="inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800 hover:bg-violet-100 disabled:opacity-50" disabled={drafting}
              onClick={async () => {
                setDrafting(true);
                try {
                  const d = await adminPost({ type: "legal_draft", orgId: draft.orgId, incidentCodes: draft.incidentCodes, allegations: draft.allegations, notes: draft.summary });
                  setDraft({ ...draft, title: draft.title || d.title, summary: d.summary });
                  if (d.missing?.length) toast.info(`Still to attach: ${d.missing.join("; ")}`, { duration: 9000 });
                  else toast.success("Draft written. Check every fact before exporting.");
                } catch (e) { toast.error((e as Error).message); } finally { setDrafting(false); }
              }}>
              {drafting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} {drafting ? "Drafting from case records…" : "Draft statement with AI"}
            </button>
          </div>
          <label className="block font-medium text-slate-800">Statement of facts<textarea value={draft.summary} onChange={(e) => set("summary", e.target.value)} className={`${field} min-h-40`} placeholder="On 3 December 2026 at about 10:40, the organisation accepted rescue request PS-1234 for a dog hit by a vehicle…" /></label>
          <fieldset>
            <legend className="font-medium text-slate-800">Related rescue cases ({orgCases.length} involve this organisation)</legend>
            <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
              {orgCases.length === 0 && <p className="p-2 text-slate-500">No cases with this organisation.</p>}
              {orgCases.map((i) => (
                <label key={i.id} className="flex items-start gap-2 rounded-md p-1.5 hover:bg-slate-50">
                  <input type="checkbox" className="mt-0.5" checked={draft.incidentCodes.includes(i.code)} onChange={() => set("incidentCodes", draft.incidentCodes.includes(i.code) ? draft.incidentCodes.filter((c) => c !== i.code) : [...draft.incidentCodes, i.code])} />
                  <span><span className="font-mono text-xs">{i.code}</span> <span className="text-slate-600">{i.description || "Photo report"}</span> <span className="text-xs text-slate-400">({i.status})</span></span>
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-500">Each selected case&apos;s full timeline goes into the PDF.</p>
          </fieldset>
          <fieldset>
            <legend className="font-medium text-slate-800">Evidence</legend>
            <ul className="mt-2 space-y-2">
              {draft.evidence.map((ev, n) => (
                <li key={ev.id} className="flex items-start gap-3 rounded-lg border border-slate-200 p-2.5">
                  {ev.image
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={ev.image} alt="" className="h-14 w-14 rounded-md object-cover" />
                    : <FileText className="mt-1 h-5 w-5 text-slate-400" />}
                  <div className="min-w-0 flex-1"><p className="font-medium">Exhibit {n + 1}: {ev.caption}</p>{ev.text && <p className="line-clamp-2 text-slate-600">{ev.text}</p>}</div>
                  <button type="button" aria-label="Remove evidence" onClick={() => set("evidence", draft.evidence.filter((x) => x.id !== ev.id))} className="rounded p-1 text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
            <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-3">
              <input value={note.caption} onChange={(e) => setNote({ ...note, caption: e.target.value })} placeholder="Caption, e.g. Vet certificate dated 4 Dec" className={field} />
              <textarea value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} placeholder="Witness statement or notes (optional)" className={`${field} min-h-16`} />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!note.caption} className={btn.secondary} onClick={() => { set("evidence", [...draft.evidence, { id: crypto.randomUUID(), caption: note.caption, text: note.text || undefined, addedAt: new Date().toISOString() }]); setNote({ caption: "", text: "" }); }}><Plus className="h-4 w-4" /> Add text evidence</button>
                <label className={`${btn.secondary} cursor-pointer`}>
                  <Plus className="h-4 w-4" /> Add photo
                  <input type="file" accept="image/*" className="sr-only" onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const image = await resizePhoto(file, 1200, 0.75).catch(() => undefined);
                    if (image) set("evidence", [...draft.evidence, { id: crypto.randomUUID(), caption: note.caption || file.name, text: note.text || undefined, image, addedAt: new Date().toISOString() }]);
                    setNote({ caption: "", text: "" });
                    e.target.value = "";
                  }} />
                </label>
              </div>
            </div>
          </fieldset>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || !draft.title} className={btn.primary} onClick={save}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Save</button>
          <button type="button" disabled={busy || !draft.title} className={btn.secondary} onClick={async () => { const id = await save(); if (id) window.open(`/api/admin/legal/${id}/pdf`, "_blank"); }}><Download className="h-4 w-4" /> Save and download PDF</button>
          {draft.id && <button type="button" className={`${btn.secondary} !text-red-700`} onClick={async () => { if (!confirm("Delete this legal case? This can't be undone.")) return; await adminPost({ type: "legal_delete", id: draft.id }); toast.success("Deleted"); setDraft(undefined); reload(); }}><Trash2 className="h-4 w-4" /> Delete</button>}
        </div>
        <p className="text-xs text-slate-500">The PDF is for you to print, sign and submit yourself. Nothing is sent to any government portal.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-slate-600">Record a complaint against an organisation for harmful treatment, negligence or fraud, with evidence and the platform&apos;s case history. Export it as a PDF to submit to the authorities.</p>
        <button type="button" className={btn.primary} disabled={!data.orgs.length} onClick={() => setDraft(emptyDraft(data.orgs.find((o) => o.score.tier === "at_risk")?.id ?? data.orgs[0].id, adminName ? `${adminName}, PawSaathi administration` : "PawSaathi administration"))}><Plus className="h-4 w-4" /> New legal case</button>
      </div>
      <ul className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {data.legalCases.length === 0 && <li className="p-8 text-center text-sm text-slate-500">No legal cases yet.</li>}
        {data.legalCases.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-3 p-4">
            <Gavel className="h-5 w-5 text-slate-400" />
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { const { ref: _r, orgName: _o, createdAt: _c, updatedAt: _u, ...d } = l; setDraft(d); }}>
              <p className="font-medium text-slate-900 hover:underline">{l.title}</p>
              <p className="text-xs text-slate-500"><span className="font-mono">{l.ref}</span> · against {l.orgName} · updated {timeAgo(l.updatedAt)}</p>
            </button>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[l.status]}`}>{l.status}</span>
            <a href={`/api/admin/legal/${l.id}/pdf`} className={btn.secondary}><Download className="h-4 w-4" /> PDF</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------- Activity log
function AuditTab({ data }: { data: Data }) {
  const orgName = (id?: string) => data.orgs.find((o) => o.id === id)?.name ?? id;
  return (
    <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white text-sm">
      {data.audit.length === 0 && <li className="p-8 text-center text-slate-500">Nothing recorded yet.</li>}
      {data.audit.map((a) => (
        <li key={a.id} className="grid gap-1 p-3 sm:grid-cols-[150px_1fr]">
          <span className="tabular text-xs text-slate-500">{new Date(a.at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}</span>
          <span><span className={`font-medium ${/reveal|ban|fail|suspend/.test(a.action) ? "text-red-700" : "text-slate-900"}`}>{a.action.replaceAll("_", " ")}</span>{a.target && <span className="text-slate-600"> · {orgName(a.target)}</span>}{a.note && <span className="text-slate-500"> · {a.note}</span>}<span className="block text-xs text-slate-400">{a.actor}</span></span>
        </li>
      ))}
    </ul>
  );
}

// ---------------- Settings
function Row({ ok, label, hint }: { ok: boolean; label: string; hint: string }) {
  return <li className="flex items-start gap-3 py-2.5">{ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600" /> : <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-600" />}<span><span className="font-medium text-slate-900">{label}</span><span className="block text-xs text-slate-500">{hint}</span></span></li>;
}

function SettingsTab({ data, reload }: { data: Data; reload: () => void }) {
  const [pw, setPw] = useState({ old: "", next: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [mailBusy, setMailBusy] = useState(false);
  const s = data.system;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.next !== pw.confirm) return toast.error("The new passwords don't match");
    setBusy(true);
    try {
      await adminPost(data.vault.setUp ? { type: "vault_change", oldPassword: pw.old, newPassword: pw.next } : { type: "vault_setup", password: pw.next });
      toast.success(data.vault.setUp ? "Master password changed" : "Master password set");
      setPw({ old: "", next: "", confirm: "" });
      reload();
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-sm">
        <p className="flex items-center gap-2 font-semibold text-slate-900"><ShieldCheck className="h-5 w-5 text-teal-700" /> Master admin password</p>
        <p className="text-slate-600">Organisation access codes are stored locked with this password. Without it, nobody (not even someone with the database) can read them. Use a long password and don&apos;t lose it: it can&apos;t be recovered, only changed while you know it.</p>
        {data.vault.setUp && <label className="block font-medium text-slate-800">Current password<input type="password" required value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} autoComplete="current-password" className={field} /></label>}
        <label className="block font-medium text-slate-800">{data.vault.setUp ? "New password" : "Password"} (10+ characters)<input type="password" required minLength={10} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" className={field} /></label>
        <label className="block font-medium text-slate-800">Repeat<input type="password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" className={field} /></label>
        <button disabled={busy} className={btn.primary}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{data.vault.setUp ? "Change password" : "Set password"}</button>
      </form>
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm">
        <p className="font-semibold text-slate-900">System status</p>
        <ul className="mt-2 divide-y divide-slate-100">
          <Row ok={s.supabase} label="Database: Supabase" hint={s.supabase ? "Connected" : "Using the local file (data/db.json). Required before deploying to Vercel."} />
          <Row ok={s.google} label="Google sign-in" hint={s.google ? "Enabled through Supabase Auth" : "Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY"} />
          <Row ok={s.mail} label="Email (SMTP)" hint={s.mail ? "Codes and case updates are emailed" : "Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS in Vercel, then redeploy. Until then emails are only logged."} />
          <Row ok={s.ai.claude} label={`AI main: Claude (${s.ai.claudeModel})`} hint={s.ai.claude ? "Photo and text analysis, copilot, registration checks" : "Set ANTHROPIC_API_KEY"} />
          <Row ok={s.ai.gemini} label={`AI backup: Gemini (${s.ai.geminiModel})`} hint={s.ai.gemini ? "Used when Claude fails" : "Optional: set GEMINI_API_KEY (free tier)"} />
        </ul>
        <button type="button" className={`${btn.secondary} mt-3`} disabled={!s.mail || mailBusy} onClick={async () => {
          setMailBusy(true);
          try { const d = await adminPost({ type: "test_email" }); toast.success(`Test email sent to ${d.to}. Check the inbox (and spam).`); }
          catch (err) { toast.error((err as Error).message); } finally { setMailBusy(false); }
        }}>{mailBusy && <Loader2 className="h-4 w-4 animate-spin" />}Send me a test email</button>
      </div>
    </div>
  );
}
