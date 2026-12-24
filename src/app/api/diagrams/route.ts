import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guard } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await guard();
  if (!g.ok) return g.res;
  const diagrams = await prisma.diagram.findMany({ orderBy: { createdAt: "asc" } });
  return NextResponse.json(diagrams);
}

export async function POST(req: Request) {
  const g = await guard("Editor");
  if (!g.ok) return g.res;
  const b = await req.json();
  const id = b.id && String(b.id).length ? String(b.id) : `diagram-${Date.now()}`;
  const diagram = await prisma.diagram.create({
    data: {
      id,
      name: String(b.name || "Untitled"),
      filename: String(b.filename || "diagram.drawio"),
      app: String(b.app || "Unassigned"),
      project: String(b.project || "Unassigned"),
      platform: String(b.platform || ""),
      env: String(b.env || "ALL"),
      objectKey: b.objectKey ? String(b.objectKey) : null,
      xml: String(b.xml || ""),
    },
  });
  return NextResponse.json(diagram, { status: 201 });
}
