// Session/authorization helpers for Server Components and Route Handlers.
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifySession, signSession } from "@/lib/crypto";

export const SESSION_COOKIE = "di_session";
export const SESSION_TTL = 60 * 60 * 12; // 12h

export interface SafeUser {
  id: string; username: string; name: string; email: string;
  role: string; status: string; source: string;
}

const RANK: Record<string, number> = { Viewer: 1, Editor: 2, Admin: 3 };
export function atLeast(role: string, min: string): boolean {
  return (RANK[role] ?? 0) >= (RANK[min] ?? 99);
}

function toSafe(u: {
  id: string; username: string; name: string; email: string;
  role: string; status: string; source: string;
}): SafeUser {
  return { id: u.id, username: u.username, name: u.name, email: u.email, role: u.role, status: u.status, source: u.source };
}

/** The signed-in, active user for the current request, or null. */
export async function getSessionUser(): Promise<SafeUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const payload = verifySession(token);
  if (!payload) return null;
  const user = await prisma.user.findUnique({ where: { id: payload.uid } });
  if (!user || user.status !== "Active") return null;
  return toSafe(user);
}

/**
 * Whether to set the `Secure` flag on the session cookie.
 * Default (unchanged): on when NODE_ENV=production. Override with the
 * COOKIE_SECURE env var — "true"/"1" forces it on, "false"/"0" forces it off
 * (e.g. COOKIE_SECURE=false to allow login over plain HTTP while testing).
 */
function cookieSecure(): boolean {
  const v = process.env.COOKIE_SECURE?.toLowerCase();
  if (v === "true" || v === "1") return true;
  if (v === "false" || v === "0") return false;
  return process.env.NODE_ENV === "production";
}

/** Issue a session cookie on the given response. */
export function setSessionCookie(res: NextResponse, uid: string): void {
  res.cookies.set(SESSION_COOKIE, signSession(uid, SESSION_TTL), {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/",
    maxAge: SESSION_TTL,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
}

type Guard = { ok: true; user: SafeUser } | { ok: false; res: NextResponse };

/** Guard a Route Handler: requires an active session, optionally a min role. */
export async function guard(min?: string): Promise<Guard> {
  const user = await getSessionUser();
  if (!user) return { ok: false, res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (min && !atLeast(user.role, min)) {
    return { ok: false, res: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { ok: true, user };
}
