import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/server/db";
import { USER_TTL_MS, recentUsers } from "./user-cache";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession, verifySession } from "./jwt";

export type SessionUser = {
  id: string;
  orgId: string;
  name: string;
  email: string;
  role: "ADMIN" | "MEMBER";
};

export async function createSession(userId: string) {
  const token = await signSession(userId);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Current user (deduplicated per request). Returns null if not signed in or deactivated. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const userId = await verifySession(token);
  if (!userId) return null;
  const hit = recentUsers.get(userId);
  if (hit && Date.now() - hit.at < USER_TTL_MS) return hit.user;
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, orgId: true, name: true, email: true, role: true, isActive: true },
  });
  const me = user?.isActive ? { id: user.id, orgId: user.orgId, name: user.name, email: user.email, role: user.role } : null;
  recentUsers.set(userId, { user: me, at: Date.now() });
  return me;
});

/** For pages / actions: redirect to login when unauthenticated. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
