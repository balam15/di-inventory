// Types, constants and pure helpers — ported from DI-Inventory-v1.2.html.
// Frontend keeps dataset keys singular (server/license/ssl/proxy) exactly like
// the original; the API layer maps those to its plural routes.

export type Rec = Record<string, unknown> & { id?: string };
export type Kind = "server" | "license" | "ssl" | "proxy";

export interface UserRec {
  id: string;
  username: string;
  name: string;
  email: string;
  role: string;
  status: string;
  source?: string;
  lastLogin?: string | null;
  password?: string; // write-only (create/update); never returned by the API
}

export interface DiagramRec {
  id: string;
  name: string;
  filename: string;
  app: string;
  project: string;
  platform: string;
  env: string;
  xml: string;
  objectKey?: string | null;
}

export interface ToolRec {
  id: string;
  name: string;
  url: string;
  category: string;
  logo: string;
  sort: number;
}

export interface Config {
  days: number;
  early: number;
  ldap: { enabled: boolean; url: string; baseDN: string; bindDN: string; userFilter: string; groupDN: string; tls: boolean; defaultRole: string; hasBindPassword?: boolean };
  smtp: { enabled: boolean; host: string; port: number; security: string; sender: string; username: string; recipients: string; hasPassword?: boolean };
  s3: { enabled: boolean; endpoint: string; region: string; bucket: string; prefix: string; kms: string; accessKey: string; versioning: boolean; hasSecretKey?: boolean };
}

export interface DataSet {
  server: Rec[];
  license: Rec[];
  ssl: Rec[];
  proxy: Rec[];
}

export const KIND_LIST: Kind[] = ["server", "license", "ssl", "proxy"];

export const API_PATH: Record<Kind, string> = {
  server: "servers",
  license: "licenses",
  ssl: "ssl",
  proxy: "proxy",
};

export const titles: Record<string, string> = {
  dashboard: "Dashboard",
  license: "License",
  server: "Server Inventory",
  ssl: "SSL",
  diagram: "Inventory Diagram",
  proxy: "Proxy MBB",
  tools: "Tools Portal",
  report: "Report",
  users: "User Management",
  settings: "Settings",
};

// Order of the sidebar (matches the original render which lists titles keys).
export const NAV_ORDER = ["dashboard", "license", "server", "ssl", "diagram", "proxy", "tools", "report", "users", "settings"];

export const descr: Record<string, string> = {
  dashboard: "Digital infrastructure inventory and lifecycle overview",
  license: "Manage subscriptions, renewal dates, reminders and PIC updates.",
  server: "Consolidated on-premises and cloud resource inventory.",
  ssl: "Certificate lifecycle, ownership and secure storage references.",
  diagram: "View and organize local Draw.io architecture diagrams.",
  proxy: "Maintain MBB–MBI connectivity and proxy mapping records.",
  tools: "Quick-launch portal for internal tools and consoles.",
  report: "Inventory distribution, capacity and expiry reporting.",
  users: "Manage local and directory accounts and role assignments.",
  settings: "Configure reminders, LDAP, SMTP and S3 integrations.",
};

export const DEFAULT_CONFIG: Config = {
  days: 30,
  early: 90,
  ldap: { enabled: false, url: "ldaps://ldap.example.internal:636", baseDN: "", bindDN: "", userFilter: "(sAMAccountName={username})", groupDN: "", tls: true, defaultRole: "Viewer", hasBindPassword: false },
  smtp: { enabled: false, host: "smtp.example.internal", port: 587, security: "STARTTLS", sender: "", username: "", recipients: "", hasPassword: false },
  s3: { enabled: false, endpoint: "", region: "ap-southeast-3", bucket: "", prefix: "di-inventory", kms: "", accessKey: "", versioning: true, hasSecretKey: false },
};

export const approvalFields: [string, string][] = [
  ["apTech", "Technical assessment"],
  ["apBudget", "Budget confirmed"],
  ["apFPPB", "FPPB approved"],
  ["apManagement", "Management approval"],
  ["apProcurement", "Procurement approval"],
  ["apPO", "PO / contract issued"],
];

// ---- fieldsets (base, then v1.2 mutations applied once) --------------------
export type FieldType = "long" | "date" | string[] | undefined;
export type FieldDef = [string, string] | [string, string, FieldType];

const baseFieldsets: Record<Kind, FieldDef[]> = {
  license: [
    ["app", "Application"],
    ["env", "Environment"],
    ["type", "License type", "long"],
    ["quantity", "Quantity"],
    ["expiry", "Expiry date", "date"],
    ["service", "Original service period"],
    ["contract", "SPK / Contract"],
    ["po", "PO number"],
    ["vendor", "Vendor"],
    ["owner", "Application / license owner"],
    ["pic", "PIC renewal (person handling renewal)"],
    ["update", "Renewal status", ["Not required", "Not reviewed", "Pending", "In progress", "Renewal in progress", "Waiting approval", "PO / procurement", "Renewed", "Updated"]],
    ["updated", "Last renewal update"],
    ["note", "Renewal progress / notes", "long"],
  ],
  server: [
    ["app", "Application"],
    ["host", "Hostname / Resource"],
    ["env", "Environment"],
    ["location", "Location"],
    ["ip", "IP address"],
    ["platform", "Runtime platform"],
    ["cpu", "vCPU"],
    ["memory", "Memory GB / GiB"],
    ["disk", "Disk"],
    ["os", "Operating system"],
    ["owner", "Application owner"],
    ["function", "Function"],
    ["role", "DI role"],
    ["severity", "Severity"],
    ["appPlatform", "Application platform"],
    ["database", "Database"],
    ["dr", "DR configuration"],
    ["az", "AWS availability zone"],
    ["instance", "AWS instance ID"],
    ["docker0", "Docker bridge"],
    ["docker_gwbridge", "Docker gateway bridge"],
    ["docker_swarm", "Docker swarm"],
    ["docker_ingress", "Docker ingress"],
    ["status", "Inventory status", ["Unverified", "Running", "Inactive", "Down"]],
  ],
  ssl: [
    ["app", "Application"],
    ["env", "Environment"],
    ["enabled", "SSL enabled", ["Yes", "No", "Unknown"]],
    ["dns", "DNS / Endpoint", "long"],
    ["cn", "Common name"],
    ["type", "SSL type"],
    ["expiry", "Expiry date", "date"],
    ["pic", "SSL owner"],
    ["contract", "Contract"],
    ["cert", "Store SSL", ["Unverified", "Stored", "Not stored"]],
    ["key", "Store key", ["Unverified", "Stored", "Not stored"]],
    ["csr", "Store CSR", ["Unverified", "Stored", "Not stored"]],
    ["vault", "Approved vault reference (metadata only)"],
    ["note", "Notes (no private keys or secrets)", "long"],
  ],
  proxy: [
    ["name", "Connection name"],
    ["env", "Environment"],
    ["source", "Source hostname", "long"],
    ["sourceIP", "Source IP", "long"],
    ["sourceNAT", "NAT source IP"],
    ["dest", "Destination hostname", "long"],
    ["destIP", "Destination IP", "long"],
    ["destNAT", "NAT destination IP"],
    ["protocol", "Protocol"],
    ["port", "Port"],
    ["type", "Connection type"],
    ["period", "Period"],
    ["remark", "Remark", "long"],
    ["status", "Status", ["Unverified", "Verified", "Inactive", "Down"]],
  ],
};

function buildFieldsets(): Record<Kind, FieldDef[]> {
  const fs: Record<Kind, FieldDef[]> = {
    license: [...baseFieldsets.license],
    server: [...baseFieldsets.server],
    ssl: [...baseFieldsets.ssl],
    proxy: [...baseFieldsets.proxy],
  };
  (Object.keys(fs) as Kind[]).forEach((k) => {
    fs[k].unshift(["project", "Project"]);
    if (k === "proxy") fs[k].splice(1, 0, ["app", "Application"]);
    if (!fs[k].some((x) => x[0] === "platform")) fs[k].push(["platform", "Platform"]);
  });
  fs.license.splice(7, 0, ["fppb", "FPPB number"]);
  fs.license.push(["approvalNote", "Approval notes / evidence reference", "long"]);
  return fs;
}

export const fieldsets = buildFieldsets();

// ---- columns ---------------------------------------------------------------
const baseCols: Record<Kind, [string, string][]> = {
  license: [
    ["app", "Application"], ["type", "License type"], ["env", "Env."], ["expiry", "Expiry date"],
    ["reminder", "Notification"], ["state", "Status"], ["owner", "Owner"], ["pic", "PIC renewal"], ["update", "Renewal status"],
  ],
  server: [
    ["app", "Application"], ["host", "Hostname / Resource"], ["env", "Env."], ["platform", "Platform"],
    ["ip", "IP address"], ["cpu", "vCPU"], ["memory", "Memory GB"], ["status", "Status"],
  ],
  ssl: [
    ["app", "Application"], ["env", "Env."], ["dns", "DNS / Endpoint"], ["type", "SSL type"], ["expiry", "Expiry date"],
    ["state", "Status"], ["cert", "Store SSL"], ["key", "Store key"], ["csr", "Store CSR"],
  ],
  proxy: [
    ["name", "Connection"], ["env", "Environment"], ["source", "Source hostname"], ["sourceIP", "Source IP"],
    ["dest", "Destination hostname"], ["destIP", "Destination IP"], ["port", "Port"], ["protocol", "Protocol"], ["status", "Status"],
  ],
};

const previewKeys: Record<Kind, string[]> = {
  license: ["app", "expiry", "state", "pic", "update"],
  server: ["host", "env", "platform", "cpu", "memory"],
  ssl: ["app", "state", "cert", "key", "csr"],
  proxy: ["name", "source", "dest", "port", "status"],
};

export function cols(k: Kind, preview = false): [string, string][] {
  let c: [string, string][];
  if (preview) {
    c = baseCols[k].filter((x) => previewKeys[k].includes(x[0]));
    if (k === "server") return [["project", "Project"], ["app", "Application"], ...c];
    if (k === "proxy") return [["project", "Project"], ...c];
    return c;
  }
  c = [...baseCols[k]];
  c.unshift(["project", "Project"]);
  if (k === "proxy") c.splice(1, 0, ["app", "Application"]);
  if (!c.some((x) => x[0] === "platform")) c.splice(c.findIndex((x) => x[0] === "env") + 1, 0, ["platform", "Platform"]);
  if (k === "license") {
    c.splice(c.findIndex((x) => x[0] === "expiry"), 0, ["fppb", "FPPB"]);
    c.push(["approval", "Approval"]);
  }
  return c;
}

// ---- pure helpers ----------------------------------------------------------
export const norm = (x: unknown) => String(x ?? "").trim().toUpperCase();
export const fmt = (n: unknown) => Number(n).toLocaleString("en-US");
export const val = (x: unknown) => (x !== undefined && x !== null && String(x).length ? String(x) : "—");

export function daysLeft(d: unknown): number | null {
  if (!d) return null;
  const a = new Date(String(d) + "T00:00:00");
  const b = new Date();
  b.setHours(0, 0, 0, 0);
  return Number.isNaN(+a) ? null : Math.round((+a - +b) / 86400000);
}

export function stateOf(k: Kind, r: Rec, config: Config): string {
  if (k === "license" || k === "ssl") {
    if (k === "ssl" && norm(r.enabled) === "NO") return "No SSL";
    const d = daysLeft(r.expiry);
    return d === null ? "Unknown" : d < 0 ? "Expired" : d <= config.days ? "Expiring soon" : "Active";
  }
  return (r.status as string) || "Unverified";
}

export function reminder(r: Rec, config: Config): string {
  const d = daysLeft(r.expiry);
  return d === null
    ? "Not scheduled"
    : d < 0
    ? `${Math.abs(d)}d overdue`
    : d <= config.days
    ? `${d}d · Due soon`
    : d <= config.early
    ? `${d}d · Upcoming`
    : `${d} days`;
}

export function pillClass(s: unknown): string {
  const x = String(s || "Unknown");
  if (/^(active|valid|updated|stored|running|verified|complete)$/i.test(x)) return "good";
  if (/^(expired|missing|inactive|down)$/i.test(x)) return "bad";
  if (/^(expiring soon|in progress|pending|not stored|renewal in progress|upcoming|missing expiry|waiting approval)$/i.test(x)) return "warn";
  if (/^(self-signed|dc|drc|dev|uat|production|sit)$/i.test(x)) return "blue";
  return "";
}

export function matchesEnv(r: Rec, env: string): boolean {
  if (!env) return true;
  const n = norm(r.env);
  return n === env || n.split("/").includes(env) || n === "ALL";
}

export function futureDate(d: number): string {
  const t = new Date();
  t.setDate(t.getDate() + d);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

export function group(rows: Rec[], key: string): [string, number][] {
  const m: Record<string, number> = {};
  rows.forEach((r) => {
    const v = (r[key] as string) || "Unknown";
    m[v] = (m[v] || 0) + 1;
  });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}
