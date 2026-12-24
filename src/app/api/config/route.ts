import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { publicConfig, saveConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await guard();
  if (!g.ok) return g.res;
  return NextResponse.json(await publicConfig());
}

export async function PUT(req: Request) {
  const g = await guard("Admin");
  if (!g.ok) return g.res;
  const body = (await req.json()) as Record<string, unknown>;
  return NextResponse.json(await saveConfig(body));
}
