import "server-only";
import type { Board, Role } from "@prisma/client";
import { db } from "@/server/db";
import type { SessionUser } from "@/server/auth/session";
import { forgetUser } from "@/server/auth/user-cache";
import { assertAdmin } from "@/server/auth/access";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { invalid, notFound } from "@/server/errors";

/** Everyone in the organization, for the Users page (super admin). */
export async function listUsers(u: SessionUser) {
  assertAdmin(u);
  return db.user.findMany({
    where: { orgId: u.orgId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      lastLoginAt: true,
      boardAccess: { select: { board: true, scope: true } },
      _count: { select: { companiesPoc: true, projectsPoc: true } },
    },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  });
}

/** Active people, for POC pickers. */
export function userOptions(u: SessionUser) {
  return db.user.findMany({ where: { orgId: u.orgId, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

export type UserInput = { name: string; email: string; role: Role; password?: string | null; boards?: Board[]; ownOnly?: boolean };
export type AccessLevel = "NONE" | "OWN" | "ALL";

export async function createUser(u: SessionUser, input: UserInput) {
  assertAdmin(u);
  const email = input.email.trim().toLowerCase();
  if (await db.user.findUnique({ where: { email } })) throw invalid("A user with this email already exists.");
  if (!input.password || input.password.length < 8) throw invalid("Set a starting password of at least 8 characters.");
  const user = await db.user.create({
    data: {
      orgId: u.orgId,
      name: input.name.trim(),
      email,
      role: input.role,
      passwordHash: await hashPassword(input.password),
      boardAccess:
        input.role === "MEMBER" && input.boards?.length
          ? { create: input.boards.map((board) => ({ board, scope: input.ownOnly ? ("OWN" as const) : ("ALL" as const) })) }
          : undefined,
    },
  });
  return user.id;
}

export async function updateUser(u: SessionUser, id: string, input: Omit<UserInput, "password" | "boards">) {
  assertAdmin(u);
  const target = await db.user.findFirst({ where: { id, orgId: u.orgId } });
  if (!target) throw notFound("User");
  const email = input.email.trim().toLowerCase();
  if (email !== target.email && (await db.user.findUnique({ where: { email } }))) throw invalid("Email is already in use.");
  if (u.id === id && input.role !== "ADMIN") throw invalid("You can't remove your own super admin role.");
  await db.user.update({ where: { id }, data: { name: input.name.trim(), email, role: input.role } });
  forgetUser(id);
}

/** NONE: can't open the board. OWN: sees only cards they're POC of / have tasks on. ALL: sees every card. */
export async function setBoardAccess(u: SessionUser, id: string, board: Board, level: AccessLevel) {
  assertAdmin(u);
  const target = await db.user.findFirst({ where: { id, orgId: u.orgId } });
  if (!target) throw notFound("User");
  if (level === "NONE") await db.boardAccess.deleteMany({ where: { userId: id, board } });
  else await db.boardAccess.upsert({ where: { userId_board: { userId: id, board } }, create: { userId: id, board, scope: level }, update: { scope: level } });
}

export async function setUserActive(u: SessionUser, id: string, isActive: boolean) {
  assertAdmin(u);
  if (u.id === id) throw invalid("You can't deactivate yourself.");
  const target = await db.user.findFirst({ where: { id, orgId: u.orgId } });
  if (!target) throw notFound("User");
  await db.user.update({ where: { id }, data: { isActive } });
  forgetUser(id);
}

/** Admins can set anyone's password; everyone can change their own with the current one. */
export async function resetPassword(u: SessionUser, id: string, password: string, currentPassword?: string) {
  if (u.id !== id) assertAdmin(u);
  else {
    const me = await db.user.findUniqueOrThrow({ where: { id } });
    if (!currentPassword || !(await verifyPassword(currentPassword, me.passwordHash))) throw invalid("Current password is incorrect.");
  }
  if (password.length < 8) throw invalid("Password must be at least 8 characters.");
  const target = await db.user.findFirst({ where: { id, orgId: u.orgId } });
  if (!target) throw notFound("User");
  await db.user.update({ where: { id }, data: { passwordHash: await hashPassword(password) } });
}
