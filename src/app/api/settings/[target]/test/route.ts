import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { loadConfig, type LdapCfg, type SmtpCfg, type S3Cfg } from "@/lib/config";
import { ldapTest } from "@/lib/ldap";
import { smtpVerify, sendMail } from "@/lib/mailer";
import { s3Test } from "@/lib/s3";

export const dynamic = "force-dynamic";

type AnyObj = Record<string, unknown>;

// Overlay the form values onto stored config; blank secrets keep stored values.
function merge<T>(stored: T, incoming: AnyObj, secretKeys: string[]): T {
  const out = { ...(stored as AnyObj) };
  for (const [k, v] of Object.entries(incoming || {})) {
    if (secretKeys.includes(k) && (v === "" || v == null)) continue; // keep stored secret
    out[k] = v;
  }
  return out as T;
}

export async function POST(req: Request, ctx: { params: Promise<{ target: string }> }) {
  const g = await guard("Admin");
  if (!g.ok) return g.res;

  const { target } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as AnyObj;
  const cfg = await loadConfig();

  if (target === "ldap") {
    const ldap = merge<LdapCfg>(cfg.ldap, (body.ldap as AnyObj) || body, ["bindPassword"]);
    return NextResponse.json(await ldapTest(ldap));
  }

  if (target === "smtp") {
    const smtp = merge<SmtpCfg>(cfg.smtp, (body.smtp as AnyObj) || body, ["password"]);
    if (typeof smtp.port === "string") smtp.port = Number(smtp.port);
    if (body.action === "send") {
      const to = String(body.to || smtp.recipients || "").trim();
      if (!to) return NextResponse.json({ ok: false, message: "No recipient — set default recipients first." });
      return NextResponse.json(await sendMail(smtp, {
        to,
        subject: "DI Inventory — SMTP test email",
        html: "<p>This is a test email from <b>DI Inventory</b>. If you received it, SMTP delivery is working.</p>",
      }));
    }
    return NextResponse.json(await smtpVerify(smtp));
  }

  if (target === "s3") {
    const s3 = merge<S3Cfg>(cfg.s3, (body.s3 as AnyObj) || body, ["secretKey"]);
    return NextResponse.json(await s3Test(s3));
  }

  return NextResponse.json({ ok: false, message: "Unknown test target." }, { status: 404 });
}
