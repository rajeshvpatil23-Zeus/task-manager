import "server-only";
import { cache } from "react";
import type { AccessScope, Board, Prisma } from "@prisma/client";
import { db } from "@/server/db";
import type { SessionUser } from "./session";
import { forbidden } from "@/server/errors";
import { BOARDS } from "@/lib/constants";

/**
 * Access rules
 * - Super admins see and edit every board, and alone manage users, columns and POCs.
 * - Members see only boards an admin granted them; access to a board means full edit on it
 *   (add cards, drag between stages, edit details, delete).
 * - A member's access to a board is either ALL cards or OWN cards: only the cards where they're the POC,
 *   a stage POC (projects), or have a task assigned. Cards they add become theirs (they're the POC).
 */
// Cached per request (layout, page and services all ask)
const accessRows = cache(async (userId: string) => db.boardAccess.findMany({ where: { userId }, select: { board: true, scope: true } }));

export async function boardsFor(u: SessionUser): Promise<Board[]> {
  if (u.role === "ADMIN") return [...BOARDS];
  const rows = await accessRows(u.id);
  return BOARDS.filter((b) => rows.some((r) => r.board === b));
}

export async function assertBoard(u: SessionUser, board: Board) {
  if (!(await boardsFor(u)).includes(board)) throw forbidden("You don't have access to this board.");
}

export function assertAdmin(u: SessionUser) {
  if (u.role !== "ADMIN") throw forbidden("Only a super admin can do that.");
}

/** ALL or OWN for a board the user can open (admins: ALL). */
export async function scopeFor(u: SessionUser, board: Board): Promise<AccessScope> {
  if (u.role === "ADMIN") return "ALL";
  return (await accessRows(u.id)).find((r) => r.board === board)?.scope ?? "OWN";
}

const mineCompany = (userId: string): Prisma.CompanyWhereInput => ({
  OR: [{ pocId: userId }, { tasks: { some: { assigneeId: userId } } }],
});
const mineProject = (userId: string): Prisma.ProjectWhereInput => ({
  OR: [{ pocId: userId }, { stagePocs: { some: { userId } } }, { tasks: { some: { assigneeId: userId } } }],
});

/** Extra `where` for the companies this user may see ({} when they see all). */
export async function companyFilter(u: SessionUser): Promise<Prisma.CompanyWhereInput> {
  return (await scopeFor(u, "COMPANIES")) === "ALL" ? {} : mineCompany(u.id);
}

/** Extra `where` for the projects this user may see ({} when they see all). */
export async function projectFilter(u: SessionUser): Promise<Prisma.ProjectWhereInput> {
  return (await scopeFor(u, "PROJECTS")) === "ALL" ? {} : mineProject(u.id);
}
