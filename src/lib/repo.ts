import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

export type Rec = Record<string, unknown> & { id?: string };
export type Kind = "servers" | "licenses" | "ssl" | "proxy";

export const KINDS: Kind[] = ["servers", "licenses", "ssl", "proxy"];

function s(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const t = String(v);
  return t.length ? t : null;
}

/** Columns we promote out of the JSON blob for each kind (for indexing/clarity). */
function promoted(kind: Kind, r: Rec): Record<string, string | null> {
  switch (kind) {
    case "servers":
      return { app: s(r.app), host: s(r.host), env: s(r.env), platform: s(r.platform), status: s(r.status), project: s(r.project) ?? "Unassigned", source: s(r.source) };
    case "licenses":
      return { app: s(r.app), env: s(r.env), status: null, expiry: s(r.expiry), project: s(r.project) ?? "Unassigned", source: s(r.source) };
    case "ssl":
      return { app: s(r.app), env: s(r.env), enabled: s(r.enabled), expiry: s(r.expiry), project: s(r.project) ?? "Unassigned" };
    case "proxy":
      return { name: s(r.name), env: s(r.env), app: s(r.app), status: s(r.status), project: s(r.project) ?? "Unassigned" };
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function delegate(kind: Kind): any {
  return { servers: prisma.server, licenses: prisma.license, ssl: prisma.ssl, proxy: prisma.proxy }[kind];
}

export function isKind(x: string): x is Kind {
  return (KINDS as string[]).includes(x);
}

export async function list(kind: Kind): Promise<Rec[]> {
  const rows = await delegate(kind).findMany({ orderBy: { id: "asc" } });
  return rows.map((row: { data: Rec }) => row.data);
}

export async function create(kind: Kind, rec: Rec): Promise<Rec> {
  const prefix = kind === "ssl" ? "ssl" : kind === "servers" ? "server" : kind === "licenses" ? "license" : "proxy";
  const id = rec.id && String(rec.id).length ? String(rec.id) : `${prefix}-${Date.now()}`;
  const data = { ...rec, id } as Rec;
  await delegate(kind).create({ data: { id, ...promoted(kind, data), data: data as Prisma.InputJsonValue } });
  return data;
}

export async function update(kind: Kind, id: string, rec: Rec): Promise<Rec> {
  const data = { ...rec, id } as Rec;
  await delegate(kind).update({ where: { id }, data: { ...promoted(kind, data), data: data as Prisma.InputJsonValue } });
  return data;
}

export async function remove(kind: Kind, id: string): Promise<void> {
  await delegate(kind).delete({ where: { id } });
}
