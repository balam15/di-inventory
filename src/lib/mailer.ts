// Real SMTP email sending (nodemailer). Used for expiry notifications and the
// Settings "Send test email" button.
import nodemailer from "nodemailer";
import type { SmtpCfg } from "@/lib/config";

function transport(cfg: SmtpCfg) {
  const secure = cfg.security === "TLS"; // implicit TLS (e.g. port 465)
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure,
    requireTLS: cfg.security === "STARTTLS",
    auth: cfg.username ? { user: cfg.username, pass: cfg.password } : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
  });
}

export interface Mail { to: string; subject: string; html: string; text?: string }

export async function sendMail(cfg: SmtpCfg, mail: Mail): Promise<{ ok: boolean; message: string }> {
  if (!cfg.host) return { ok: false, message: "SMTP host is required." };
  if (!cfg.sender) return { ok: false, message: "A 'From' address is required." };
  try {
    const info = await transport(cfg).sendMail({
      from: cfg.sender,
      to: mail.to,
      subject: mail.subject,
      text: mail.text || mail.html.replace(/<[^>]+>/g, " "),
      html: mail.html,
    });
    return { ok: true, message: `Sent (${info.messageId || "ok"}).` };
  } catch (e) {
    return { ok: false, message: smtpErr(e) };
  }
}

export async function smtpVerify(cfg: SmtpCfg): Promise<{ ok: boolean; message: string }> {
  if (!cfg.host) return { ok: false, message: "SMTP host is required." };
  try {
    await transport(cfg).verify();
    return { ok: true, message: `Connected to ${cfg.host}:${cfg.port}.` };
  } catch (e) {
    return { ok: false, message: smtpErr(e) };
  }
}

function smtpErr(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|timeout/i.test(m)) return `Cannot reach SMTP server: ${m}`;
  if (/auth|535|credentials/i.test(m)) return "Authentication failed — check SMTP username/password.";
  return m;
}
