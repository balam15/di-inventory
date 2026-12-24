import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/crypto";
import { setSessionCookie, type SafeUser } from "@/lib/auth";
import { loadConfig } from "@/lib/config";
import { ldapAuthenticate } from "@/lib/ldap";

export const dynamic = "force-dynamic";

function safe(u: { id: string; username: string; name: string; email: string; role: string; status: string; source: string }): SafeUser {
  return { id: u.id, username: u.username, name: u.name, email: u.email, role: u.role, status: u.status, source: u.source };
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const username = String(body.username || "").trim();
  const password = String(body.password || "");
  if (!username || !password) {
    return NextResponse.json({ error: "Username and password are required." }, { status: 400 });
  }

  // Look up a local account (case-insensitive).
  const existing = await prisma.user.findFirst({
    where: { username: { equals: username, mode: "insensitive" } },
  });

  // 1) Local password authentication.
  if (existing?.passwordHash && verifyPassword(password, existing.passwordHash)) {
    if (existing.status !== "Active") return NextResponse.json({ error: "Account is inactive." }, { status: 403 });
    await prisma.user.update({ where: { id: existing.id }, data: { lastLogin: new Date() } });
    const res = NextResponse.json({ user: safe(existing) });
    setSessionCookie(res, existing.id);
    return res;
  }

  // 2) LDAP / Active Directory authentication (if enabled).
  const cfg = await loadConfig();
  if (cfg.ldap.enabled) {
    const result = await ldapAuthenticate(cfg.ldap, username, password);
    if (result) {
      const attrs = result.attributes;
      const displayName = String(attrs.displayName || attrs.cn || username);
      const email = String(attrs.mail || existing?.email || "");
      const user = existing
        ? await prisma.user.update({
            where: { id: existing.id },
            data: { name: displayName || existing.name, email: email || existing.email, source: "ldap", lastLogin: new Date() },
          })
        : await prisma.user.create({
            data: {
              id: `ldap-${Date.now()}`,
              username,
              name: displayName,
              email,
              role: cfg.ldap.defaultRole || "Viewer",
              status: "Active",
              source: "ldap",
              lastLogin: new Date(),
            },
          });
      if (user.status !== "Active") return NextResponse.json({ error: "Account is inactive." }, { status: 403 });
      const res = NextResponse.json({ user: safe(user) });
      setSessionCookie(res, user.id);
      return res;
    }
  }

  return NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
}
