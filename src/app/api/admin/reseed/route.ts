import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guard } from "@/lib/auth";
import { readFileSync } from "fs";
import { join } from "path";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

type Rec = Record<string, unknown> & { id?: string };

function s(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const t = String(v);
  return t.length ? t : null;
}
function futureDate(days: number): string {
  const t = new Date();
  t.setDate(t.getDate() + days);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

// Restores the fictional sample dataset + demo rows (same as prisma/seed.ts).
export async function POST() {
  const g = await guard("Admin");
  if (!g.ok) return g.res;
  const raw = JSON.parse(readFileSync(join(process.cwd(), "prisma", "data.json"), "utf8")) as {
    server: Rec[]; license: Rec[]; ssl: Rec[]; proxy: Rec[];
  };

  const demoLicenses: Rec[] = ([
    ["demo-license-01", "Nexus Repository Pro", "Subscription", "DC", 180, "Digital Infrastructure", "", "Not required"],
    ["demo-license-02", "Red Hat OpenShift", "Subscription", "ALL", 120, "Platform Operations", "", "Not required"],
    ["demo-license-03", "Dynatrace Managed", "Annual subscription", "DC", 65, "Monitoring Team", "Demo PIC A", "In progress"],
    ["demo-license-04", "Confluent Platform", "Enterprise subscription", "DRC", 21, "Middleware Team", "Demo PIC B", "Renewal in progress"],
  ] as [string, string, string, string, number, string, string, string][]).map(([id, app, type, env, n, owner, pic, update]) => ({
    id, app, type, env, expiry: futureDate(n as number), owner, pic, update,
    source: "DEMO", note: "Illustrative sample only — not a verified contract.",
    project: id === "demo-license-04" || id === "demo-license-02" ? "NGA" : "Unassigned",
  }));

  await prisma.$transaction([
    prisma.server.deleteMany(),
    prisma.license.deleteMany(),
    prisma.ssl.deleteMany(),
    prisma.proxy.deleteMany(),
  ]);

  await prisma.server.createMany({
    data: raw.server.map((r) => ({ id: r.id as string, app: s(r.app), host: s(r.host), env: s(r.env), platform: s(r.platform), status: s(r.status), project: s(r.project) ?? "Unassigned", source: s(r.source), data: { project: "Unassigned", ...r } as Prisma.InputJsonValue })),
  });
  await prisma.license.createMany({
    data: [...demoLicenses, ...raw.license].map((r) => ({ id: r.id as string, app: s(r.app), env: s(r.env), status: null, expiry: s(r.expiry), project: s(r.project) ?? "Unassigned", source: s(r.source), data: { project: "Unassigned", ...r } as Prisma.InputJsonValue })),
  });
  await prisma.ssl.createMany({
    data: raw.ssl.map((r) => ({ id: r.id as string, app: s(r.app), env: s(r.env), enabled: s(r.enabled), expiry: s(r.expiry), project: s(r.project) ?? "Unassigned", data: { project: "Unassigned", ...r } as Prisma.InputJsonValue })),
  });
  await prisma.proxy.createMany({
    data: raw.proxy.map((r) => ({ id: r.id as string, name: s(r.name), env: s(r.env), app: s(r.app), status: s(r.status), project: s(r.project) ?? "Unassigned", data: { project: "Unassigned", app: "", ...r } as Prisma.InputJsonValue })),
  });

  return NextResponse.json({ ok: true });
}
