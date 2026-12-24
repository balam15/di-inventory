/**
 * Non-destructive bootstrap used by the container entrypoint on every start:
 *   - make sure the config singleton exists,
 *   - create the admin account ONLY if there are no users yet.
 * It never deletes data (unlike fresh.ts). Credentials come from env:
 *   ADMIN_USERNAME [admin]  ADMIN_PASSWORD [admin123]  ADMIN_NAME [Administrator]
 */
import { PrismaClient } from "@prisma/client";
import { scryptSync, randomBytes } from "crypto";

const prisma = new PrismaClient();

function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

const DEFAULT_CONFIG = {
  days: 30,
  early: 90,
  ldap: { enabled: false, url: "ldaps://ldap.example.internal:636", baseDN: "", bindDN: "", bindPassword: "", userFilter: "(sAMAccountName={username})", groupDN: "", tls: true, defaultRole: "Viewer" },
  smtp: { enabled: false, host: "smtp.example.internal", port: 587, security: "STARTTLS", sender: "", username: "", password: "", recipients: "" },
  s3: { enabled: false, endpoint: "", region: "ap-southeast-3", bucket: "", prefix: "di-inventory", kms: "", accessKey: "", secretKey: "", versioning: true },
};

async function main() {
  const cfg = await prisma.config.findUnique({ where: { id: "singleton" } });
  if (!cfg) await prisma.config.create({ data: { id: "singleton", data: DEFAULT_CONFIG } });

  const count = await prisma.user.count();
  if (count > 0) {
    console.log(`ensure-admin: ${count} account(s) already present — nothing to do.`);
    return;
  }

  const username = process.env.ADMIN_USERNAME || "admin";
  const password = process.env.ADMIN_PASSWORD || "admin123";
  const name = process.env.ADMIN_NAME || "Administrator";
  const email = process.env.ADMIN_EMAIL || "";

  await prisma.user.create({
    data: { id: "admin", username, name, email, role: "Admin", status: "Active", source: "local", passwordHash: hashPassword(password) },
  });
  console.log(`ensure-admin: created admin "${username}".`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
