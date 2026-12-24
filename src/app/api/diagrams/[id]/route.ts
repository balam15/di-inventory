import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guard } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard("Editor");
  if (!g.ok) return g.res;
  const { id } = await ctx.params;
  const b = await req.json();
  // Only update fields that were provided (the editor sends just { xml } on save).
  const data: Record<string, string> = {};
  if (b.name !== undefined) data.name = String(b.name);
  if (b.app !== undefined) data.app = String(b.app || "Unassigned");
  if (b.project !== undefined) data.project = String(b.project || "Unassigned");
  if (b.platform !== undefined) data.platform = String(b.platform || "");
  if (b.env !== undefined) data.env = String(b.env || "ALL");
  if (b.xml !== undefined) data.xml = String(b.xml);
  const diagram = await prisma.diagram.update({ where: { id }, data });
  return NextResponse.json(diagram);
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard("Editor");
  if (!g.ok) return g.res;
  const { id } = await ctx.params;
  await prisma.diagram.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
