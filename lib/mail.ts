import nodemailer from "nodemailer";

/**
 * Email over SMTP (free: a Gmail account with an App Password sends ~500 mails/day to anyone).
 * Without SMTP settings, emails are printed to the server log and the caller is told they weren't sent.
 */
export const APP_NAME = "PawSaathi";
export const mailConfigured = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const clean = (v?: string) => (v ?? "").trim().replace(/^["']|["']$/g, "").trim();

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;

export async function sendMail(to: string, subject: string, lines: string[], cta?: { label: string; url: string }): Promise<{ sent: boolean; error?: string }> {
  const text = [...lines, ...(cta ? ["", `${cta.label}: ${cta.url}`] : []), "", `— ${APP_NAME} animal rescue`].join("\n");
  if (!mailConfigured()) {
    console.log(`[mail] (SMTP not configured, not sent) to=${to} subject="${subject}"\n${text}`);
    return { sent: false, error: "Email is not configured on the server" };
  }
  transport ??= nodemailer.createTransport({
    host: clean(process.env.SMTP_HOST),
    port: Number(process.env.SMTP_PORT) || 465,
    secure: (Number(process.env.SMTP_PORT) || 465) === 465,
    // Gmail shows app passwords as "abcd efgh ijkl mnop"; spaces or quotes pasted into Vercel break the login.
    auth: { user: clean(process.env.SMTP_USER), pass: clean(process.env.SMTP_PASS).replace(/\s+/g, "") },
  });
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const html = `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;padding:24px;color:#0f172a">
<p style="font-size:18px;font-weight:600;color:#0f766e;margin:0 0 16px">🐾 ${APP_NAME}</p>
${lines.map((l) => (l ? `<p style="margin:0 0 10px;line-height:1.5">${esc(l).replace(/\*\*(.+?)\*\*/g, '<strong style="font-size:20px;letter-spacing:1px">$1</strong>')}</p>` : "")).join("")}
${cta ? `<p style="margin:20px 0"><a href="${esc(cta.url)}" style="background:#0f766e;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:600">${esc(cta.label)}</a></p>` : ""}
<p style="margin-top:24px;font-size:12px;color:#64748b">${APP_NAME}: AI-assisted animal rescue coordination.</p></div>`;
  try {
    await transport.sendMail({ from: clean(process.env.MAIL_FROM) || `${APP_NAME} <${clean(process.env.SMTP_USER)}>`, to, subject, text: text.replace(/\*\*/g, ""), html });
    return { sent: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[mail] send failed:", msg);
    transport = null; // rebuild next time, in case settings changed
    return { sent: false, error: /Invalid login|BadCredentials|535/i.test(msg) ? "Gmail rejected the login: use a 16-character App Password, not your normal password" : `The email could not be sent (${msg.slice(0, 120)})` };
  }
}

/** Absolute app URL for links in emails. */
export const appUrl = (req?: Request) => process.env.APP_URL?.replace(/\/$/, "") || (req ? new URL(req.url).origin : "http://localhost:3000");

/**
 * Same as sendMail, but in the reporter's language (Sarvam / AI translation), with the English original underneath.
 * lang: an ISO or Sarvam code from the AI analysis ("hi", "kn-IN"...). English or unknown sends English only.
 */
export async function sendLocalizedMail(to: string, subject: string, lines: string[], cta: { label: string; url: string } | undefined, lang?: string | null) {
  const { localizeLines } = await import("./localize");
  const loc = await localizeLines([subject, ...lines], lang).catch(() => null);
  if (!loc || loc.language === "en-IN") return sendMail(to, subject, lines, cta);
  const [locSubject, ...locLines] = loc.lines;
  return sendMail(to, `${locSubject} / ${subject}`, [...locLines, "", "— English —", ...lines], cta);
}
