import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guard } from "@/lib/auth";
import { hashPassword } from "@/lib/crypto";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const SELECT = { id: true, username: true, name: true, email: true, role: true, status: true, source: true, lastLogin: true } as const;

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard("Admin");
  if (!g.ok) return g.res;
  const { id } = await ctx.params;
  const b = await req.json();

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });

  // Guard against locking yourself out / demoting the last admin.
  if (id === g.user.id && (b.role !== "Admin" || b.status !== "Active")) {
    return NextResponse.json({ error: "You cannot change your own role or deactivate yourself." }, { status: 400 });
  }
  if (target.role === "Admin" && (b.role !== "Admin" || b.status !== "Active")) {
    const activeAdmins = await prisma.user.count({ where: { role: "Admin", status: "Active" } });
    if (activeAdmins <= 1) return NextResponse.json({ error: "At least one active Admin must remain." }, { status: 400 });
  }

  const data: Prisma.UserUpdateInput = {
    username: String(b.username ?? target.username),
    name: String(b.name ?? target.name),
    email: String(b.email ?? target.email),
    role: String(b.role ?? target.role),
    status: String(b.status ?? target.status),
  };
  if (b.password) data.passwordHash = hashPassword(String(b.password));

  const user = await prisma.user.update({ where: { id }, data, select: SELECT });
  return NextResponse.json(user);
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard("Admin");
  if (!g.ok) return g.res;
  const { id } = await ctx.params;

  if (id === g.user.id) return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 });

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });
  if (target.role === "Admin") {
    const activeAdmins = await prisma.user.count({ where: { role: "Admin", status: "Active" } });
    if (activeAdmins <= 1) return NextResponse.json({ error: "At least one active Admin must remain." }, { status: 400 });
  }

  await prisma.user.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
