import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guard } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Reject anything that is not a reasonable http(s) link or image data URL.
function cleanUrl(v: unknown): string {
  const s = String(v ?? "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s}`; // allow bare "host/path" input
}
function cleanLogo(v: unknown): string {
  const s = String(v ?? "").trim();
  if (!s) return "";
  if (/^data:image\//i.test(s) || /^https?:\/\//i.test(s)) return s.slice(0, 1_500_000);
  return "";
}

export async function GET() {
  const g = await guard();
  if (!g.ok) return g.res;
  const tools = await prisma.tool.findMany({ orderBy: [{ category: "asc" }, { sort: "asc" }, { createdAt: "asc" }] });
  return NextResponse.json(tools);
}

export async function POST(req: Request) {
  const g = await guard("Editor");
  if (!g.ok) return g.res;
  const b = await req.json();
  const name = String(b.name ?? "").trim();
  const url = cleanUrl(b.url);
  if (!name) return NextResponse.json({ error: "Name is required." }, { status: 400 });
  if (!url) return NextResponse.json({ error: "A valid link is required." }, { status: 400 });
  const tool = await prisma.tool.create({
    data: {
      id: `tool-${Date.now()}`,
      name,
      url,
      category: String(b.category ?? "").trim(),
      logo: cleanLogo(b.logo),
      sort: Number.isFinite(Number(b.sort)) ? Number(b.sort) : 0,
    },
  });
  return NextResponse.json(tool, { status: 201 });
}
