import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { isKind, update, remove } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function PUT(req: Request, ctx: { params: Promise<{ kind: string; id: string }> }) {
  const g = await guard("Editor");
  if (!g.ok) return g.res;
  const { kind, id } = await ctx.params;
  if (!isKind(kind)) return NextResponse.json({ error: "Unknown dataset" }, { status: 404 });
  const body = await req.json();
  const saved = await update(kind, id, body);
  return NextResponse.json(saved);
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ kind: string; id: string }> }) {
  const g = await guard("Editor");
  if (!g.ok) return g.res;
  const { kind, id } = await ctx.params;
  if (!isKind(kind)) return NextResponse.json({ error: "Unknown dataset" }, { status: 404 });
  await remove(kind, id);
  return NextResponse.json({ ok: true });
}
