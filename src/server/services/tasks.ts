import "server-only";
import type { Board, Prisma } from "@prisma/client";
import { db } from "@/server/db";
import type { SessionUser } from "@/server/auth/session";
import { assertBoard, boardsFor, companyFilter, projectFilter } from "@/server/auth/access";
import { invalid, notFound } from "@/server/errors";

/**
 * Tasks are small to-dos on a company or project card ("Send NDA", "Share payout sheet"),
 * each assigned to one person. Anyone who can open the card's board can add, assign, edit and tick them off.
 */

export const taskSelect = {
  id: true,
  title: true,
  done: true,
  dueDate: true,
  assignee: { select: { id: true, name: true } },
} as const;

const boardOf = (t: { companyId: string | null }): Board => (t.companyId ? "COMPANIES" : "PROJECTS");

async function cardFor(u: SessionUser, board: Board, cardId: string) {
  await assertBoard(u, board);
  const card =
    board === "COMPANIES"
      ? await db.company.findFirst({ where: { id: cardId, orgId: u.orgId, ...(await companyFilter(u)) }, select: { id: true, name: true } })
      : await db.project.findFirst({ where: { id: cardId, orgId: u.orgId, ...(await projectFilter(u)) }, select: { id: true, name: true } });
  if (!card) throw notFound("Card");
  return card;
}

async function assignee(u: SessionUser, id: string | null) {
  if (!id) return null;
  const x = await db.user.findFirst({ where: { id, orgId: u.orgId, isActive: true }, select: { id: true, name: true } });
  if (!x) throw invalid("Pick an active person to assign the task to.");
  return x;
}

async function loadTask(u: SessionUser, taskId: string) {
  const t = await db.cardTask.findFirst({ where: { id: taskId, orgId: u.orgId }, include: { assignee: { select: { name: true } } } });
  if (!t) throw notFound("Task");
  await assertBoard(u, boardOf(t));
  // Members who see only their own cards can only touch tasks on those cards (skipped when they see all)
  const only = t.companyId ? await companyFilter(u) : await projectFilter(u);
  if (Object.keys(only).length) {
    const seen = t.companyId
      ? await db.company.count({ where: { id: t.companyId, ...(only as Prisma.CompanyWhereInput) } })
      : await db.project.count({ where: { id: t.projectId!, ...(only as Prisma.ProjectWhereInput) } });
    if (!seen) throw notFound("Task");
  }
  return t;
}

const log = (u: SessionUser, t: { companyId: string | null; projectId: string | null }, message: string) =>
  db.activity.create({ data: { orgId: u.orgId, actorId: u.id, companyId: t.companyId, projectId: t.projectId, message } });

export type TaskInput = { title: string; assigneeId: string | null; dueDate: Date | null };

export async function addTask(u: SessionUser, board: Board, cardId: string, input: TaskInput) {
  // Independent lookups and writes run side by side: each database trip is slow from far away
  const [card, who] = await Promise.all([cardFor(u, board, cardId), assignee(u, input.assigneeId)]);
  const ref = board === "COMPANIES" ? { companyId: card.id, projectId: null } : { companyId: null, projectId: card.id };
  const [t] = await Promise.all([
    db.cardTask.create({
      data: { orgId: u.orgId, ...ref, title: input.title, assigneeId: who?.id ?? null, dueDate: input.dueDate, createdById: u.id },
    }),
    log(u, ref, who ? `assigned "${input.title}" to ${who.name}` : `added the task "${input.title}"`),
  ]);
  return t.id;
}

export async function updateTask(u: SessionUser, taskId: string, patch: Partial<TaskInput> & { done?: boolean }) {
  const t = await loadTask(u, taskId);
  const data: Record<string, unknown> = {};
  const notes: string[] = [];
  if (patch.title !== undefined && patch.title !== t.title) data.title = patch.title;
  if (patch.dueDate !== undefined && patch.dueDate?.getTime() !== t.dueDate?.getTime()) data.dueDate = patch.dueDate;
  if (patch.assigneeId !== undefined && patch.assigneeId !== t.assigneeId) {
    const who = await assignee(u, patch.assigneeId);
    data.assigneeId = who?.id ?? null;
    notes.push(who ? `assigned "${t.title}" to ${who.name}` : `unassigned "${t.title}"`);
  }
  if (patch.done !== undefined && patch.done !== t.done) {
    data.done = patch.done;
    data.doneAt = patch.done ? new Date() : null;
    notes.push(patch.done ? `completed "${t.title}"` : `reopened "${t.title}"`);
  }
  if (!Object.keys(data).length) return { reassigned: false };
  await Promise.all([db.cardTask.update({ where: { id: t.id }, data }), ...notes.map((n) => log(u, t, n))]);
  return { reassigned: "assigneeId" in data && !!data.assigneeId };
}

export async function deleteTask(u: SessionUser, taskId: string) {
  const t = await loadTask(u, taskId);
  await Promise.all([db.cardTask.delete({ where: { id: t.id } }), log(u, t, `removed the task "${t.title}"`)]);
}

/** Open tasks assigned to me, on boards I can still open. */
export async function myTasks(u: SessionUser, opts: { includeDone?: boolean } = {}) {
  const boards = await boardsFor(u);
  const where = {
    orgId: u.orgId,
    assigneeId: u.id,
    ...(opts.includeDone ? {} : { done: false }),
    OR: [
      ...(boards.includes("COMPANIES") ? [{ companyId: { not: null } }] : []),
      ...(boards.includes("PROJECTS") ? [{ projectId: { not: null } }] : []),
    ],
  };
  if (!where.OR.length) return [];
  return db.cardTask.findMany({
    where,
    orderBy: [{ done: "asc" }, { dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    select: {
      ...taskSelect,
      doneAt: true,
      company: { select: { id: true, name: true, stage: { select: { name: true } } } },
      project: { select: { id: true, name: true, companyName: true, stage: { select: { name: true } } } },
    },
    take: 300,
  });
}

export async function myOpenTaskCount(u: SessionUser) {
  const boards = await boardsFor(u);
  const OR = [
    ...(boards.includes("COMPANIES") ? [{ companyId: { not: null } }] : []),
    ...(boards.includes("PROJECTS") ? [{ projectId: { not: null } }] : []),
  ];
  if (!OR.length) return 0;
  return db.cardTask.count({ where: { orgId: u.orgId, assigneeId: u.id, done: false, OR } });
}

/** Cards a task can be added to (for bulk add): companies and projects on boards I can open. */
export async function taskTargets(u: SessionUser) {
  const boards = await boardsFor(u);
  const [companies, projects] = await Promise.all([
    boards.includes("COMPANIES")
      ? db.company.findMany({ where: { orgId: u.orgId, ...(await companyFilter(u)) }, orderBy: { name: "asc" }, select: { id: true, name: true, poc: { select: { id: true } } } })
      : [],
    boards.includes("PROJECTS")
      ? db.project.findMany({ where: { orgId: u.orgId, ...(await projectFilter(u)) }, orderBy: { name: "asc" }, select: { id: true, name: true, companyName: true, poc: { select: { id: true } } } })
      : [],
  ]);
  return {
    companies: companies.map((c) => ({ id: c.id, name: c.name, pocId: c.poc?.id ?? null })),
    projects: projects.map((p) => ({ id: p.id, name: p.name, companyName: p.companyName, pocId: p.poc?.id ?? null })),
  };
}

export type BulkTaskInput = TaskInput & { board: Board; cardId: string };

/** Add many tasks at once (e.g. after a stand-up). Everything is checked first, so it's all or nothing. */
export async function bulkAddTasks(u: SessionUser, rows: BulkTaskInput[]) {
  if (!rows.length) throw invalid("Add at least one task.");
  for (const b of new Set(rows.map((r) => r.board))) await assertBoard(u, b);

  const companyIds = [...new Set(rows.filter((r) => r.board === "COMPANIES").map((r) => r.cardId))];
  const projectIds = [...new Set(rows.filter((r) => r.board === "PROJECTS").map((r) => r.cardId))];
  const assigneeIds = [...new Set(rows.map((r) => r.assigneeId).filter((x): x is string => !!x))];
  const [cos, prs, people] = await Promise.all([
    db.company.findMany({ where: { orgId: u.orgId, id: { in: companyIds }, ...(await companyFilter(u)) }, select: { id: true } }),
    db.project.findMany({ where: { orgId: u.orgId, id: { in: projectIds }, ...(await projectFilter(u)) }, select: { id: true } }),
    db.user.findMany({ where: { orgId: u.orgId, isActive: true, id: { in: assigneeIds } }, select: { id: true, name: true } }),
  ]);
  if (cos.length !== companyIds.length || prs.length !== projectIds.length) throw invalid("One of the cards no longer exists. Reload and try again.");
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  if (assigneeIds.some((id) => !nameOf.has(id))) throw invalid("Pick an active person for every task.");

  const made = await db.$transaction(
    rows.flatMap((r) => {
      const ref = r.board === "COMPANIES" ? { companyId: r.cardId, projectId: null } : { companyId: null, projectId: r.cardId };
      const who = r.assigneeId ? nameOf.get(r.assigneeId) : null;
      return [
        db.cardTask.create({ data: { orgId: u.orgId, ...ref, title: r.title, assigneeId: r.assigneeId, dueDate: r.dueDate, createdById: u.id } }),
        db.activity.create({ data: { orgId: u.orgId, actorId: u.id, ...ref, message: who ? `assigned "${r.title}" to ${who}` : `added the task "${r.title}"` } }),
      ];
    }),
  );
  // Every other result is a task (the rest are history rows)
  return made.filter((_, i) => i % 2 === 0).map((t) => t.id);
}
