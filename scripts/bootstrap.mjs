// Runtime bootstrap for the STANDALONE image — plain Node + @prisma/client only
// (no prisma CLI, no tsx). Creates the schema from prisma/init.sql if missing,
// ensures the config singleton + admin account, and imports the bundled server
// inventory on an empty DB. Non-destructive and idempotent.
import { PrismaClient } from "@prisma/client";
import { scryptSync, randomBytes } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const prisma = new PrismaClient();
const ROOT = process.cwd();

function hashPassword(pw) {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

const DEFAULT_CONFIG = {
  days: 30, early: 90,
  ldap: { enabled: false, url: "ldaps://ldap.example.internal:636", baseDN: "", bindDN: "", bindPassword: "", userFilter: "(sAMAccountName={username})", groupDN: "", tls: true, defaultRole: "Viewer" },
  smtp: { enabled: false, host: "smtp.example.internal", port: 587, security: "STARTTLS", sender: "", username: "", password: "", recipients: "" },
  s3: { enabled: false, endpoint: "", region: "ap-southeast-3", bucket: "", prefix: "di-inventory", kms: "", accessKey: "", secretKey: "", versioning: true },
};

async function ensureSchema() {
  const reg = await prisma.$queryRawUnsafe("SELECT to_regclass('public.users')::text AS t");
  if (reg?.[0]?.t) { console.log("▶ Schema already present."); return; }
  const sqlPath = join(ROOT, "prisma", "init.sql");
  if (!existsSync(sqlPath)) { throw new Error("prisma/init.sql missing — cannot create schema"); }
  const raw = readFileSync(sqlPath, "utf8");
  const clean = raw.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  const stmts = clean.split(";").map((s) => s.trim()).filter(Boolean);
  for (const st of stmts) await prisma.$executeRawUnsafe(st);
  console.log(`▶ Schema created (${stmts.length} statements).`);
}

async function ensureAdmin() {
  const cfg = await prisma.config.findUnique({ where: { id: "singleton" } });
  if (!cfg) await prisma.config.create({ data: { id: "singleton", data: DEFAULT_CONFIG } });
  if ((await prisma.user.count()) > 0) { console.log("▶ Admin: account(s) already present."); return; }
  const username = process.env.ADMIN_USERNAME || "admin";
  const password = process.env.ADMIN_PASSWORD || "admin123";
  const name = process.env.ADMIN_NAME || "Administrator";
  await prisma.user.create({
    data: { id: "admin", username, name, email: process.env.ADMIN_EMAIL || "", role: "Admin", status: "Active", source: "local", passwordHash: hashPassword(password) },
  });
  console.log(`▶ Admin: created "${username}".`);
}

async function importServers() {
  const file = join(ROOT, "prisma", "master-servers.json");
  if (!existsSync(file)) { console.log("▶ Import: no master-servers.json, skipping."); return; }
  if ((await prisma.server.count()) > 0) { console.log("▶ Import: servers already present, skipping."); return; }
  const rows = JSON.parse(readFileSync(file, "utf8"));
  const SOURCE = "Excel import (Master Inventory)";
  let n = 0;
  for (const r of rows) {
    await prisma.server.create({
      data: {
        id: r.id, app: r.app ?? null, host: r.host ?? null, env: r.env ?? null,
        platform: r.platform ?? null, status: r.status ?? null,
        project: r.project ?? "Unassigned", source: SOURCE, data: r,
      },
    });
    n++;
  }
  console.log(`▶ Import: added ${n} servers.`);
}

async function main() {
  // wait for DB
  for (let i = 1; i <= 30; i++) {
    try { await prisma.$queryRawUnsafe("SELECT 1"); break; }
    catch { if (i === 30) throw new Error("Database not reachable"); await new Promise((r) => setTimeout(r, 2000)); }
  }
  await ensureSchema();
  await ensureAdmin();
  await importServers();
}

main()
  .catch((e) => { console.error("bootstrap failed:", e); process.exit(1); })
  .finally(() => prisma.$disconnect());
