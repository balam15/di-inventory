// Server-side config store. Config lives as a single JSONB row ("singleton").
// Secrets (LDAP bind password, SMTP password, S3 secret key) are encrypted at
// rest and never returned to the browser — the public view exposes only
// boolean "configured" flags. On save, a blank secret means "keep existing".
import { prisma } from "@/lib/prisma";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import type { Prisma } from "@prisma/client";

export interface LdapCfg {
  enabled: boolean; url: string; baseDN: string; bindDN: string;
  bindPassword: string; userFilter: string; groupDN: string; tls: boolean;
  defaultRole: string;
}
export interface SmtpCfg {
  enabled: boolean; host: string; port: number; security: string;
  sender: string; username: string; password: string; recipients: string;
}
export interface S3Cfg {
  enabled: boolean; endpoint: string; region: string; bucket: string;
  prefix: string; kms: string; accessKey: string; secretKey: string; versioning: boolean;
}
export interface FullConfig {
  days: number; early: number; ldap: LdapCfg; smtp: SmtpCfg; s3: S3Cfg;
}

export const DEFAULTS: FullConfig = {
  days: 30,
  early: 90,
  ldap: { enabled: false, url: "ldaps://ldap.example.internal:636", baseDN: "", bindDN: "", bindPassword: "", userFilter: "(sAMAccountName={username})", groupDN: "", tls: true, defaultRole: "Viewer" },
  smtp: { enabled: false, host: "smtp.example.internal", port: 587, security: "STARTTLS", sender: "", username: "", password: "", recipients: "" },
  s3: { enabled: false, endpoint: "", region: "ap-southeast-3", bucket: "", prefix: "di-inventory", kms: "", accessKey: "", secretKey: "", versioning: true },
};

// Secret fields, per section, that are encrypted at rest + masked for clients.
const SECRETS: Record<"ldap" | "smtp" | "s3", string[]> = {
  ldap: ["bindPassword"],
  smtp: ["password"],
  s3: ["secretKey"],
};

type AnyObj = Record<string, unknown>;

function deepMergeDefaults(): FullConfig {
  return JSON.parse(JSON.stringify(DEFAULTS));
}

/** Full config WITH decrypted secrets — server use only (LDAP/SMTP/S3 calls). */
export async function loadConfig(): Promise<FullConfig> {
  const row = await prisma.config.findUnique({ where: { id: "singleton" } });
  const base = deepMergeDefaults();
  if (!row?.data) return base;
  const stored = row.data as AnyObj;
  const cfg: FullConfig = {
    ...base,
    ...(stored as Partial<FullConfig>),
    ldap: { ...base.ldap, ...(stored.ldap as AnyObj) },
    smtp: { ...base.smtp, ...(stored.smtp as AnyObj) },
    s3: { ...base.s3, ...(stored.s3 as AnyObj) },
  };
  // Decrypt secrets for server-side use.
  (Object.keys(SECRETS) as (keyof typeof SECRETS)[]).forEach((section) => {
    SECRETS[section].forEach((f) => {
      const sec = cfg[section] as unknown as AnyObj;
      sec[f] = decryptSecret(sec[f] as string);
    });
  });
  return cfg;
}

/** Client-safe config: secrets removed, replaced by has<Field> booleans. */
export function toPublic(cfg: FullConfig): AnyObj {
  const pub = JSON.parse(JSON.stringify(cfg)) as AnyObj;
  (Object.keys(SECRETS) as (keyof typeof SECRETS)[]).forEach((section) => {
    SECRETS[section].forEach((f) => {
      const sec = pub[section] as AnyObj;
      const flag = "has" + f.charAt(0).toUpperCase() + f.slice(1);
      sec[flag] = Boolean(sec[f]);
      delete sec[f];
    });
  });
  return pub;
}

export async function publicConfig(): Promise<AnyObj> {
  return toPublic(await loadConfig());
}

/** Merge an incoming (client) config into stored config, encrypting secrets.
 *  A blank secret value keeps whatever is already stored. */
export async function saveConfig(incoming: AnyObj): Promise<AnyObj> {
  const current = await loadConfig(); // decrypted
  const merged: FullConfig = {
    ...current,
    days: Number(incoming.days ?? current.days),
    early: Number(incoming.early ?? current.early),
    ldap: { ...current.ldap, ...((incoming.ldap as AnyObj) || {}) } as LdapCfg,
    smtp: { ...current.smtp, ...((incoming.smtp as AnyObj) || {}) } as SmtpCfg,
    s3: { ...current.s3, ...((incoming.s3 as AnyObj) || {}) } as S3Cfg,
  };

  // Build the row to store: encrypt secrets, keep existing when blank.
  const toStore = JSON.parse(JSON.stringify(merged)) as AnyObj;
  (Object.keys(SECRETS) as (keyof typeof SECRETS)[]).forEach((section) => {
    SECRETS[section].forEach((f) => {
      const incSec = (incoming[section] as AnyObj) || {};
      const curSec = current[section] as unknown as AnyObj;
      const storeSec = toStore[section] as AnyObj;
      const incVal = typeof incSec[f] === "string" ? (incSec[f] as string) : "";
      // keep existing when client sent nothing new
      const plain = incVal ? incVal : (curSec[f] as string) || "";
      storeSec[f] = plain ? encryptSecret(plain) : "";
    });
  });

  await prisma.config.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", data: toStore as Prisma.InputJsonValue },
    update: { data: toStore as Prisma.InputJsonValue },
  });
  return toPublic(merged);
}
