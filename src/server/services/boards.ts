import "server-only";
import type { Board, Prisma, ProjectType } from "@prisma/client";
import { db } from "@/server/db";
import type { SessionUser } from "@/server/auth/session";
import { assertAdmin, assertBoard, boardsFor, companyFilter, projectFilter } from "@/server/auth/access";
import { invalid, notFound } from "@/server/errors";
import { BOARD_META } from "@/lib/constants";
import { taskSelect } from "./tasks";

const userSel = { select: { id: true, name: true } } as const;

// ───────────────────────────── Reading a board ─────────────────────────────

export async function getBoard(u: SessionUser, board: Board) {
  await assertBoard(u, board);
  const [stages, visible, onlyCompanies, onlyProjects] = await Promise.all([
    db.stage.findMany({ where: { orgId: u.orgId, board }, orderBy: { position: "asc" }, select: { id: true, name: true } }),
    boardsFor(u),
    companyFilter(u),
    projectFilter(u),
  ]);
  if (board === "COMPANIES") {
    const [cards, shownProjects] = await Promise.all([
      db.company.findMany({ where: { orgId: u.orgId, ...onlyCompanies }, orderBy: { position: "asc" }, include: companyInclude }),
      // People who see only their own projects get only those listed on a company
      visible.includes("PROJECTS") && Object.keys(onlyProjects).length
        ? db.project.findMany({ where: { orgId: u.orgId, ...onlyProjects }, select: { id: true } }).then((r) => new Set(r.map((p) => p.id)))
        : null,
    ]);
    // A company's projects are only listed for people who can also open the projects board
    const companies = !visible.includes("PROJECTS")
      ? cards.map((c) => ({ ...c, projects: [] }))
      : shownProjects
        ? cards.map((c) => ({ ...c, projects: c.projects.filter((p) => shownProjects.has(p.id)) }))
        : cards;
    return { board, stages, companies, projects: [] as ProjectCard[], companyOptions: [] as { id: string; name: string }[] };
  }
  const [cards, companyOptions] = await Promise.all([
    db.project.findMany({ where: { orgId: u.orgId, ...onlyProjects }, orderBy: { position: "asc" }, include: projectInclude }),
    // Pipeline companies to link a project to, only for people who can see the pipeline (and only ones they see)
    visible.includes("COMPANIES")
      ? db.company.findMany({ where: { orgId: u.orgId, ...onlyCompanies }, select: { id: true, name: true }, orderBy: { name: "asc" } })
      : Promise.resolve([] as { id: string; name: string }[]),
  ]);
  return { board, stages, companies: [] as CompanyCard[], projects: cards, companyOptions };
}

const companyInclude = {
  poc: userSel,
  createdBy: userSel,
  projects: { select: { id: true, name: true, stage: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
  tasks: { select: taskSelect, orderBy: { createdAt: "asc" } },
} as const;
const projectInclude = {
  poc: userSel,
  createdBy: userSel,
  stagePocs: { select: { stageId: true, user: userSel } },
  tasks: { select: taskSelect, orderBy: { createdAt: "asc" } },
} as const;

export type BoardData = Awaited<ReturnType<typeof getBoard>>;
export type CompanyCard = Prisma.CompanyGetPayload<{ include: typeof companyInclude }>;
export type ProjectCard = Prisma.ProjectGetPayload<{ include: typeof projectInclude }>;

export async function getActivity(u: SessionUser, board: Board, cardId: string) {
  await assertBoard(u, board);
  // Only for cards this person can see ("their cards" members can't read other cards' history)
  const card =
    board === "COMPANIES"
      ? { companyId: cardId, company: { is: { orgId: u.orgId, ...(await companyFilter(u)) } } }
      : { projectId: cardId, project: { is: { orgId: u.orgId, ...(await projectFilter(u)) } } };
  return db.activity.findMany({
    where: { orgId: u.orgId, ...card },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, message: true, createdAt: true, actor: userSel },
  });
}

// ───────────────────────────── Helpers ─────────────────────────────

async function stageOf(u: SessionUser, board: Board, stageId: string) {
  const s = await db.stage.findFirst({ where: { id: stageId, orgId: u.orgId, board } });
  if (!s) throw invalid("That column doesn't exist on this board.");
  return s;
}

async function activeUser(u: SessionUser, id: string) {
  const x = await db.user.findFirst({ where: { id, orgId: u.orgId, isActive: true }, select: { id: true, name: true } });
  if (!x) throw invalid("Pick an active user as POC.");
  return x;
}

/** Position that places a card before `beforeId` in a column (or at the end when null). */
async function positionIn(board: Board, stageId: string, beforeId: string | null, movingId?: string) {
  const where = { stageId, ...(movingId ? { id: { not: movingId } } : {}) };
  const list =
    board === "COMPANIES"
      ? await db.company.findMany({ where, orderBy: { position: "asc" }, select: { id: true, position: true } })
      : await db.project.findMany({ where, orderBy: { position: "asc" }, select: { id: true, position: true } });
  const i = beforeId ? list.findIndex((c) => c.id === beforeId) : -1;
  if (i === -1) return list.length ? list[list.length - 1]!.position + 1 : 1;
  const prev = i > 0 ? list[i - 1]!.position : list[i]!.position - 2;
  return (prev + list[i]!.position) / 2;
}

function log(u: SessionUser, card: { companyId?: string; projectId?: string }, message: string) {
  return db.activity.create({ data: { orgId: u.orgId, actorId: u.id, message, ...card } });
}

const ref = (board: Board, id: string) => (board === "COMPANIES" ? { companyId: id } : { projectId: id });

async function loadCard(u: SessionUser, board: Board, id: string) {
  await assertBoard(u, board);
  const card =
    board === "COMPANIES"
      ? await db.company.findFirst({ where: { id, orgId: u.orgId, ...(await companyFilter(u)) }, include: { stage: true, poc: userSel } })
      : await db.project.findFirst({ where: { id, orgId: u.orgId, ...(await projectFilter(u)) }, include: { stage: true, poc: userSel } });
  if (!card) throw notFound(BOARD_META[board].card === "company" ? "Company" : "Project");
  return card;
}

// ───────────────────────────── Cards ─────────────────────────────

export type CompanyInput = { name: string; contactName: string | null; contactEmail: string | null; website: string | null; notes: string | null };
export type ProjectInput = {
  name: string;
  /** Pipeline company to link: an id, null to unlink, undefined to leave the link as it is. */
  companyId?: string | null;
  companyName: string | null;
  type: ProjectType;
  payoutDetails: string | null;
  description: string | null;
};

/** Linking a project to a pipeline company needs access to the pipeline; the name then follows the company. */
async function companyLink(u: SessionUser, input: ProjectInput) {
  if (input.companyId === undefined) return { companyName: input.companyName };
  if (input.companyId === null) return { companyId: null, companyName: input.companyName };
  await assertBoard(u, "COMPANIES");
  const c = await db.company.findFirst({ where: { id: input.companyId, orgId: u.orgId, ...(await companyFilter(u)) }, select: { id: true, name: true } });
  if (!c) throw invalid("That company isn't in the pipeline any more.");
  return { companyId: c.id, companyName: c.name };
}

/** Whoever adds a card becomes its POC; a super admin may pick someone else. */
export async function createCard(
  u: SessionUser,
  board: Board,
  input: (CompanyInput | ProjectInput) & { stageId: string; pocId?: string | null },
) {
  await assertBoard(u, board);
  const stage = await stageOf(u, board, input.stageId);
  const pocId = u.role === "ADMIN" && input.pocId ? (await activeUser(u, input.pocId)).id : u.id;
  const position = await positionIn(board, stage.id, null);
  const base = { orgId: u.orgId, stageId: stage.id, position, pocId, createdById: u.id };
  if (board === "COMPANIES") {
    const { name, contactName, contactEmail, website, notes } = input as CompanyInput;
    const c = await db.company.create({ data: { ...base, name, contactName, contactEmail, website, notes } });
    await log(u, { companyId: c.id }, `added this company in ${stage.name}`);
    return c.id;
  }
  const { name, type, payoutDetails, description } = input as ProjectInput;
  const link = await companyLink(u, input as ProjectInput);
  const p = await db.project.create({ data: { ...base, name, type, payoutDetails, description, ...link } });
  await log(u, { projectId: p.id }, `added this project in ${stage.name}`);
  return p.id;
}

export async function updateCard(u: SessionUser, board: Board, id: string, input: CompanyInput | ProjectInput) {
  const before = await loadCard(u, board, id);
  if (board === "COMPANIES") {
    const { name, contactName, contactEmail, website, notes } = input as CompanyInput;
    await db.company.update({ where: { id }, data: { name, contactName, contactEmail, website, notes } });
    if (name !== (before as { name: string }).name) await db.project.updateMany({ where: { companyId: id }, data: { companyName: name } });
  } else {
    const { name, type, payoutDetails, description } = input as ProjectInput;
    const link = await companyLink(u, input as ProjectInput);
    input = { ...input, ...link };
    await db.project.update({ where: { id }, data: { name, type, payoutDetails, description, ...link } });
  }
  const changed = new Set(
    Object.entries(input)
      .filter(([k, v]) => v !== undefined && (before as Record<string, unknown>)[k] !== v)
      .map(([k]) => FIELD_LABEL[k] ?? k),
  );
  if (changed.size) await log(u, ref(board, id), `edited ${[...changed].join(", ")}`);
}

const FIELD_LABEL: Record<string, string> = {
  name: "name",
  contactName: "contact",
  contactEmail: "contact email",
  website: "website",
  notes: "notes",
  companyName: "company",
  companyId: "company",
  type: "internal/external",
  payoutDetails: "payout details",
  description: "description",
};

/** Drag and drop: put the card in `stageId`, before `beforeId` (null = bottom of the column). */
export async function moveCard(u: SessionUser, board: Board, id: string, stageId: string, beforeId: string | null) {
  const [card, stage] = await Promise.all([loadCard(u, board, id), stageOf(u, board, stageId)]);
  const position = await positionIn(board, stage.id, beforeId, id);
  await Promise.all([
    board === "COMPANIES"
      ? db.company.update({ where: { id }, data: { stageId: stage.id, position } })
      : db.project.update({ where: { id }, data: { stageId: stage.id, position } }),
    card.stageId !== stage.id ? log(u, ref(board, id), `moved this from ${card.stage.name} to ${stage.name}`) : null,
  ]);
  return { from: card.stage.name, to: stage.name, changed: card.stageId !== stage.id };
}

export async function deleteCard(u: SessionUser, board: Board, id: string) {
  await loadCard(u, board, id);
  if (board === "COMPANIES") await db.company.delete({ where: { id } });
  else await db.project.delete({ where: { id } });
}

// ───────────────────────────── POCs (super admin) ─────────────────────────────

export async function setPoc(u: SessionUser, board: Board, id: string, pocId: string | null) {
  assertAdmin(u);
  await loadCard(u, board, id);
  const poc = pocId ? await activeUser(u, pocId) : null;
  if (board === "COMPANIES") await db.company.update({ where: { id }, data: { pocId: poc?.id ?? null } });
  else await db.project.update({ where: { id }, data: { pocId: poc?.id ?? null } });
  await log(u, ref(board, id), poc ? `made ${poc.name} the POC` : "removed the POC");
}

/** A different POC for one stage of a project, e.g. sourcing handled by one person, payouts by another. */
export async function setStagePoc(u: SessionUser, projectId: string, stageId: string, userId: string | null) {
  assertAdmin(u);
  await loadCard(u, "PROJECTS", projectId);
  const stage = await stageOf(u, "PROJECTS", stageId);
  if (!userId) {
    await db.projectStagePoc.deleteMany({ where: { projectId, stageId } });
    await log(u, { projectId }, `removed the ${stage.name} POC`);
    return;
  }
  const poc = await activeUser(u, userId);
  await db.projectStagePoc.upsert({
    where: { projectId_stageId: { projectId, stageId } },
    create: { projectId, stageId, userId: poc.id },
    update: { userId: poc.id },
  });
  await log(u, { projectId }, `made ${poc.name} the POC for ${stage.name}`);
}

// ───────────────────────────── Columns (super admin) ─────────────────────────────

export async function addStage(u: SessionUser, board: Board, name: string) {
  assertAdmin(u);
  const last = await db.stage.findFirst({ where: { orgId: u.orgId, board }, orderBy: { position: "desc" } });
  await db.stage.create({ data: { orgId: u.orgId, board, name, position: (last?.position ?? 0) + 1 } });
}

export async function renameStage(u: SessionUser, stageId: string, name: string) {
  assertAdmin(u);
  const s = await db.stage.findFirst({ where: { id: stageId, orgId: u.orgId } });
  if (!s) throw notFound("Column");
  await db.stage.update({ where: { id: stageId }, data: { name } });
}

/** Save a new left-to-right order. `ids` must be exactly the board's columns. */
export async function reorderStages(u: SessionUser, board: Board, ids: string[]) {
  assertAdmin(u);
  const stages = await db.stage.findMany({ where: { orgId: u.orgId, board }, select: { id: true } });
  if (stages.length !== ids.length || !stages.every((s) => ids.includes(s.id))) throw invalid("Column list is out of date. Refresh and try again.");
  await db.$transaction(ids.map((id, i) => db.stage.update({ where: { id }, data: { position: i + 1 } })));
}

export async function deleteStage(u: SessionUser, stageId: string) {
  assertAdmin(u);
  const s = await db.stage.findFirst({
    where: { id: stageId, orgId: u.orgId },
    include: { _count: { select: { companies: true, projects: true } } },
  });
  if (!s) throw notFound("Column");
  if (s._count.companies + s._count.projects > 0) throw invalid(`Move the cards out of "${s.name}" before deleting it.`);
  const count = await db.stage.count({ where: { orgId: u.orgId, board: s.board } });
  if (count <= 1) throw invalid("A board needs at least one column.");
  await db.stage.delete({ where: { id: stageId } });
}
