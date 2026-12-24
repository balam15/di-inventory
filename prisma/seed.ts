/**
 * Seeds Postgres from a small FICTIONAL sample dataset (prisma/data.json) so the
 * app can be demoed without any real data. Also adds demo license records and
 * demo users. Load it with `npm run db:seed` (or ./services/app.sh ... --sample).
 */
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "fs";
import { join } from "path";

const prisma = new PrismaClient();

type Rec = Record<string, unknown> & { id?: string };

const raw = JSON.parse(
  readFileSync(join(__dirname, "data.json"), "utf8")
) as { server: Rec[]; license: Rec[]; ssl: Rec[]; proxy: Rec[] };

function futureDate(days: number): string {
  const t = new Date();
  t.setDate(t.getDate() + days);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(
    t.getDate()
  ).padStart(2, "0")}`;
}

// Demo license rows the original HTML injected on load (addExamples()).
const demoLicenses: Rec[] = ([
  ["demo-license-01", "Nexus Repository Pro", "Subscription", "DC", 180, "Digital Infrastructure", "", "Not required"],
  ["demo-license-02", "Red Hat OpenShift", "Subscription", "ALL", 120, "Platform Operations", "", "Not required"],
  ["demo-license-03", "Dynatrace Managed", "Annual subscription", "DC", 65, "Monitoring Team", "Demo PIC A", "In progress"],
  ["demo-license-04", "Confluent Platform", "Enterprise subscription", "DRC", 21, "Middleware Team", "Demo PIC B", "Renewal in progress"],
] as [string, string, string, string, number, string, string, string][]).map(([id, app, type, env, n, owner, pic, update]) => ({
  id,
  app,
  type,
  env,
  expiry: futureDate(n as number),
  owner,
  pic,
  update,
  source: "DEMO",
  note: "Illustrative sample only — not a verified contract.",
  project: id === "demo-license-04" ? "NGA" : id === "demo-license-02" ? "NGA" : "Unassigned",
}));

const demoUsers = [
  { id: "demo-admin", username: "demo.admin", name: "Demo Administrator", email: "admin@example.internal", role: "Admin", status: "Active" },
  { id: "demo-editor", username: "demo.editor", name: "Demo Inventory Editor", email: "editor@example.internal", role: "Editor", status: "Active" },
  { id: "demo-viewer", username: "demo.viewer", name: "Demo Read-only Viewer", email: "viewer@example.internal", role: "Viewer", status: "Active" },
];

const defaultConfig = {
  days: 30,
  early: 90,
  ldap: { enabled: false, url: "ldaps://ldap.example.internal:636", baseDN: "", bindDN: "", userFilter: "(sAMAccountName={username})", groupDN: "", tls: true },
  smtp: { enabled: false, host: "smtp.example.internal", port: 587, security: "STARTTLS", sender: "", username: "", recipients: "" },
  s3: { endpoint: "", region: "ap-southeast-3", bucket: "", prefix: "di-inventory", kms: "", api: "", versioning: true },
};

function str(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v);
  return s.length ? s : null;
}

async function main() {
  console.log("Clearing existing rows…");
  await Promise.all([
    prisma.server.deleteMany(),
    prisma.license.deleteMany(),
    prisma.ssl.deleteMany(),
    prisma.proxy.deleteMany(),
    prisma.user.deleteMany(),
    prisma.config.deleteMany(),
  ]);

  // Servers
  const servers = raw.server.map((r) => ({
    id: r.id as string,
    app: str(r.app),
    host: str(r.host),
    env: str(r.env),
    platform: str(r.platform),
    status: str(r.status),
    project: str(r.project) ?? "Unassigned",
    source: str(r.source),
    data: { project: "Unassigned", ...r },
  }));
  await prisma.server.createMany({ data: servers });
  console.log(`  servers: ${servers.length}`);

  // Licenses (original + demo)
  const licenses = [...demoLicenses, ...raw.license].map((r) => ({
    id: r.id as string,
    app: str(r.app),
    env: str(r.env),
    status: null,
    expiry: str(r.expiry),
    project: str(r.project) ?? "Unassigned",
    source: str(r.source),
    data: { project: "Unassigned", ...r },
  }));
  await prisma.license.createMany({ data: licenses });
  console.log(`  licenses: ${licenses.length}`);

  // SSL
  const ssl = raw.ssl.map((r) => ({
    id: r.id as string,
    app: str(r.app),
    env: str(r.env),
    enabled: str(r.enabled),
    expiry: str(r.expiry),
    project: str(r.project) ?? "Unassigned",
    data: { project: "Unassigned", ...r },
  }));
  await prisma.ssl.createMany({ data: ssl });
  console.log(`  ssl: ${ssl.length}`);

  // Proxy
  const proxy = raw.proxy.map((r) => ({
    id: r.id as string,
    name: str(r.name),
    env: str(r.env),
    app: str(r.app),
    status: str(r.status),
    project: str(r.project) ?? "Unassigned",
    data: { project: "Unassigned", app: "", ...r },
  }));
  await prisma.proxy.createMany({ data: proxy });
  console.log(`  proxy: ${proxy.length}`);

  // Users
  await prisma.user.createMany({ data: demoUsers });
  console.log(`  users: ${demoUsers.length}`);

  // Config
  await prisma.config.create({ data: { id: "singleton", data: defaultConfig } });
  console.log("  config: singleton");

  console.log("Seed complete.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
