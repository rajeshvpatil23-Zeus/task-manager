"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { BOARD_META } from "@/lib/constants";
import { db } from "@/server/db";
import { verifyPassword } from "@/server/auth/password";
import { createSession, destroySession } from "@/server/auth/session";
import { logger } from "@/lib/logger";

const schema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(200) });

// naive in-memory rate limit per email (per process) to slow brute force
const attempts = new Map<string, { n: number; until: number }>();

export async function loginAction(_: unknown, form: FormData): Promise<{ error?: string; redirectTo?: string } | null> {
  const parsed = schema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Enter a valid email and password." };
  const { email, password } = parsed.data;

  const a = attempts.get(email);
  if (a && a.n >= 5 && a.until > Date.now()) return { error: "Too many attempts. Try again in a minute." };

  const user = await db.user.findUnique({ where: { email } });
  const ok = user ? await verifyPassword(password, user.passwordHash) : false;
  if (!user || !ok) {
    attempts.set(email, { n: (a?.n ?? 0) + 1, until: Date.now() + 60_000 });
    logger.warn("auth.login_failed", { email });
    return { error: "Incorrect email or password." };
  }
  if (!user.isActive) return { error: "Your account has been deactivated. Contact an admin." };
  attempts.delete(email);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await createSession(user.id);
  const next = String(form.get("next") ?? "");
  // The browser navigates itself (see login-form.tsx). A server-action redirect to a page that
  // redirects again ("/" → "/boards" → a board) breaks on Netlify ("unexpected response").
  if (next.startsWith("/") && !next.startsWith("//") && next !== "/") return { redirectTo: next };
  const first = user.role === "ADMIN" ? "COMPANIES" : (await db.boardAccess.findFirst({ where: { userId: user.id }, orderBy: { board: "asc" }, select: { board: true } }))?.board;
  return { redirectTo: first ? `/boards/${BOARD_META[first].slug}` : "/boards" };
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
