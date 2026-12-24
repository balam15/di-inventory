/**
 * Fresh start: wipes ALL inventory, diagrams, users and config, then creates a
 * single admin account so you can sign in. Inventory starts empty.
 *
 *   ADMIN_USERNAME=admin ADMIN_PASSWORD='secret' npm run db:fresh
 *
 * Defaults: username "admin", password "admin123" (change it after first login).
 */
import { PrismaClient } from "@prisma/client";
import { scryptSync, randomBytes } from "crypto";

const prisma = new PrismaClient();

// Same scrypt format as src/lib/crypto.ts (scrypt$<salt>$<hash>).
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
  const username = process.env.ADMIN_USERNAME || "admin";
  const password = process.env.ADMIN_PASSWORD || "admin123";
  const name = process.env.ADMIN_NAME || "Administrator";
  const email = process.env.ADMIN_EMAIL || "";

  console.log("Wiping all data…");
  await prisma.$transaction([
    prisma.server.deleteMany(),
    prisma.license.deleteMany(),
    prisma.ssl.deleteMany(),
    prisma.proxy.deleteMany(),
    prisma.diagram.deleteMany(),
    prisma.user.deleteMany(),
    prisma.config.deleteMany(),
  ]);

  await prisma.config.create({ data: { id: "singleton", data: DEFAULT_CONFIG } });

  await prisma.user.create({
    data: {
      id: "admin",
      username,
      name,
      email,
      role: "Admin",
      status: "Active",
      source: "local",
      passwordHash: hashPassword(password),
    },
  });

  console.log("Fresh database ready. Inventory is empty.");
  console.log(`  Admin login → username: ${username}  password: ${"*".repeat(password.length)}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
