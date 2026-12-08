import { cookies } from "next/headers";
import type { Org, OrgAccount } from "./schemas";
import { effectiveStatus } from "./scoring";
import { signToken, verifyToken } from "./security";
import type { DB } from "./store";

/**
 * Sessions. Google sign-in happens through Supabase Auth in the browser; the server checks the Supabase
 * access token once and then issues its own signed, httpOnly cookie. Roles:
 * - admin: email listed in ADMIN_EMAILS
 * - org:   email owns an org account; must also enter the org's access code once per device (and again after it is regenerated)
 * - user:  anyone else (citizens; signing in is optional for them)
 */
const SESSION = "ps_session";
const DEVICE = "ps_org_device";

type SessionPayload = { email: string; name?: string; picture?: string };
type DevicePayload = { email: string; cv: number };

export const adminEmails = () => (process.env.ADMIN_EMAILS ?? "").split(/[,;\s]+/).map((e) => e.trim().replace(/^["']|["']$/g, "").toLowerCase()).filter(Boolean);
export const isAdminEmail = (email: string) => adminEmails().includes(email.toLowerCase());

const cookieOpts = (maxAge?: number) => ({ httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", ...(maxAge ? { maxAge } : {}) });

/** remember: stay signed in for 30 days. Otherwise the cookie ends when the browser closes (and the token after 12 h). */
export async function setSession(p: SessionPayload, remember = true) {
  const ttl = remember ? 30 * 24 * 3600 : 12 * 3600;
  (await cookies()).set(SESSION, signToken({ ...p, email: p.email.toLowerCase() }, ttl), cookieOpts(remember ? ttl : undefined));
}
export async function clearSession() {
  (await cookies()).delete(SESSION);
}
export async function trustDevice(email: string, codeVersion: number) {
  const ttl = 180 * 24 * 3600;
  (await cookies()).set(DEVICE, signToken({ email, cv: codeVersion }, ttl), cookieOpts(ttl));
}

export async function getSession() {
  return verifyToken<SessionPayload>((await cookies()).get(SESSION)?.value);
}

export type Me = {
  email: string;
  name?: string;
  picture?: string;
  role: "admin" | "org" | "user";
  org?: { id: string; name: string; status: ReturnType<typeof effectiveStatus>; verified: boolean; statusReason?: string; suspendedUntil?: string; photo?: string };
};

export async function getMe(db: DB): Promise<Me | null> {
  const s = await getSession();
  if (!s) return null;
  const base = { email: s.email, name: s.name, picture: s.picture };
  if (isAdminEmail(s.email)) return { ...base, role: "admin" };
  const account = db.accounts.find((a) => a.email === s.email);
  const org = account && db.orgs.find((o) => o.id === account.orgId);
  if (!account || !org) return { ...base, role: "user" };
  const device = verifyToken<DevicePayload>((await cookies()).get(DEVICE)?.value);
  return { ...base, role: "org", org: orgSummary(org, account, !!device && device.email === s.email && device.cv === account.codeVersion) };
}

function orgSummary(org: Org, _account: OrgAccount, verified: boolean): NonNullable<Me["org"]> {
  return { id: org.id, name: org.name, status: effectiveStatus(org), verified, statusReason: org.statusReason, suspendedUntil: org.suspendedUntil, photo: org.photo };
}

/** Can this person act for this org (accept requests, update status)? Admins can act for any org. */
export function canActForOrg(me: Me | null, orgId: string) {
  if (!me) return false;
  if (me.role === "admin") return true;
  return me.role === "org" && me.org?.id === orgId && me.org.verified && me.org.status === "active";
}

export const deny = (msg = "Please sign in", status = 401) => Response.json({ error: msg }, { status });
