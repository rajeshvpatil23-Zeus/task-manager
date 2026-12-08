/*
 * Integration tests for board access, POC rules, drag-and-drop moves and column editing.
 * They build their own throwaway organization and delete it afterwards, so they never touch real data.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { db } from "@/server/db";
import type { SessionUser } from "@/server/auth/session";
import { boardsFor } from "@/server/auth/access";
import * as boards from "@/server/services/boards";
import * as users from "@/server/services/users";
import * as tasks from "@/server/services/tasks";
import { notifyStageChange, notifyTasksAssigned } from "@/server/notify";

describe("slack notifications", () => {
  test("DMs each assignee once (not the person who assigned) and posts stage moves to the channel", async () => {
    const sent: { method: string; body: Record<string, unknown> }[] = [];
    const realFetch = globalThis.fetch;
    const env = { ...process.env };
    process.env.SLACK_BOT_TOKEN = "xoxb-test";
    process.env.SLACK_DEFAULT_CHANNEL_ID = "C123";
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      const method = String(url).split("/api/")[1]!.split("?")[0]!;
      if (method === "users.lookupByEmail") {
        const email = decodeURIComponent(String(url).split("email=")[1]!);
        return Response.json(email.startsWith("proj.") ? { ok: true, user: { id: "UPROJ" } } : { ok: false, error: "users_not_found" });
      }
      sent.push({ method, body: JSON.parse(String(init!.body)) });
      return Response.json({ ok: true });
    }) as typeof fetch;
    try {
      const pr = await boards.createCard(both, "PROJECTS", { ...project("Slack project"), stageId: stage.PROJECTS[0]! });
      const ids = await tasks.bulkAddTasks(both, [
        { board: "PROJECTS", cardId: pr, title: "Prepare <dataset>", assigneeId: projectsOnly.id, dueDate: null },
        { board: "PROJECTS", cardId: pr, title: "QA batch 1", assigneeId: projectsOnly.id, dueDate: null },
        { board: "PROJECTS", cardId: pr, title: "My own task", assigneeId: both.id, dueDate: null },
      ]);
      await notifyTasksAssigned(both, ids);
      const dms = sent.filter((m) => m.body.channel === "UPROJ");
      assert.equal(dms.length, 1, "one DM for two tasks to the same person; none to the assigner");
      assert.match(String(dms[0]!.body.text), /Both assigned you 2 tasks/);
      assert.match(String(dms[0]!.body.text), /Prepare &lt;dataset&gt;/);

      const m = await boards.moveCard(both, "PROJECTS", pr, stage.PROJECTS[1]!, null);
      assert.deepEqual(m, { from: "One", to: "Two", changed: true });
      await notifyStageChange(both, "PROJECTS", pr, m.from, m.to);
      const post = sent.find((x) => x.body.channel === "C123");
      assert.match(String(post?.body.text), /Slack project.*moved \*One\* → \*Two\*/);

      // Slack errors never break the app
      globalThis.fetch = (async () => { throw new Error("network down"); }) as typeof fetch;
      await notifyStageChange(both, "PROJECTS", pr, "One", "Two");
    } finally {
      globalThis.fetch = realFetch;
      process.env = env;
    }
  });
});

const tag = `test-${Date.now()}`;
let orgId = "";
let admin: SessionUser, both: SessionUser, projectsOnly: SessionUser, none: SessionUser;
const stage: Record<"COMPANIES" | "PROJECTS", string[]> = { COMPANIES: [], PROJECTS: [] };

async function mkUser(name: string, role: "ADMIN" | "MEMBER", access: ("COMPANIES" | "PROJECTS")[] = []): Promise<SessionUser> {
  const u = await db.user.create({
    data: { orgId, name, email: `${name.toLowerCase()}.${tag}@example.test`, role, passwordHash: "x", boardAccess: { create: access.map((board) => ({ board })) } },
  });
  return { id: u.id, orgId, name: u.name, email: u.email, role };
}

const company = (name: string) => ({ name, contactName: null, contactEmail: null, website: null, notes: null });
const project = (name: string) => ({ name, companyName: "Acme", type: "EXTERNAL" as const, payoutDetails: "₹10/task", description: null });

before(async () => {
  orgId = (await db.organization.create({ data: { name: tag } })).id;
  admin = await mkUser("Admin", "ADMIN");
  both = await mkUser("Both", "MEMBER", ["COMPANIES", "PROJECTS"]);
  projectsOnly = await mkUser("Proj", "MEMBER", ["PROJECTS"]);
  none = await mkUser("None", "MEMBER");
  for (const board of ["COMPANIES", "PROJECTS"] as const)
    for (const [i, name] of ["One", "Two", "Three"].entries())
      stage[board].push((await db.stage.create({ data: { orgId, board, name, position: i + 1 } })).id);
});

after(async () => {
  const where = { orgId };
  await db.cardTask.deleteMany({ where });
  await db.activity.deleteMany({ where });
  await db.projectStagePoc.deleteMany({ where: { project: where } });
  await db.project.deleteMany({ where });
  await db.company.deleteMany({ where });
  await db.stage.deleteMany({ where });
  await db.user.deleteMany({ where });
  await db.organization.delete({ where: { id: orgId } });
  await db.$disconnect();
});

describe("board access", () => {
  test("admins see every board; members only what they were given", async () => {
    assert.deepEqual(await boardsFor(admin), ["COMPANIES", "PROJECTS"]);
    assert.deepEqual(await boardsFor(projectsOnly), ["PROJECTS"]);
    assert.deepEqual(await boardsFor(none), []);
  });

  test("a member without access can't read or change a board", async () => {
    await assert.rejects(boards.getBoard(projectsOnly, "COMPANIES"), /access/);
    await assert.rejects(boards.createCard(none, "PROJECTS", { ...project("X"), stageId: stage.PROJECTS[0]! }), /access/);
  });

  test("granting and removing access works, and only admins can do it", async () => {
    await users.setBoardAccess(admin, none.id, "COMPANIES", "ALL");
    assert.deepEqual(await boardsFor(none), ["COMPANIES"]);
    await users.setBoardAccess(admin, none.id, "COMPANIES", "NONE");
    assert.deepEqual(await boardsFor(none), []);
    await assert.rejects(users.setBoardAccess(both, none.id, "COMPANIES", "ALL"), /super admin/);
  });

  test("'their cards' members see and change only cards they're POC of, stage POC of, or have a task on", async () => {
    const own = await mkUser("Own", "MEMBER");
    await users.setBoardAccess(admin, own.id, "COMPANIES", "OWN");
    await users.setBoardAccess(admin, own.id, "PROJECTS", "OWN");
    const theirs = await boards.createCard(admin, "COMPANIES", { ...company("Own Co"), stageId: stage.COMPANIES[0]!, pocId: own.id });
    const other = await boards.createCard(admin, "COMPANIES", { ...company("Other Co"), stageId: stage.COMPANIES[0]! });
    const viaTask = await boards.createCard(admin, "COMPANIES", { ...company("Task-only Co"), stageId: stage.COMPANIES[0]! });
    await tasks.addTask(admin, "COMPANIES", viaTask, { title: "Help out", assigneeId: own.id, dueDate: null });
    const pr = await boards.createCard(admin, "PROJECTS", { ...project("Staged"), stageId: stage.PROJECTS[0]!, companyId: theirs });
    const hidden = await boards.createCard(admin, "PROJECTS", { ...project("Hidden"), stageId: stage.PROJECTS[0]!, companyId: theirs });
    await boards.setStagePoc(admin, pr, stage.PROJECTS[1]!, own.id);

    const names = (await boards.getBoard(own, "COMPANIES")).companies.map((c) => c.name).sort();
    assert.deepEqual(names, ["Own Co", "Task-only Co"]);
    const pb = await boards.getBoard(own, "PROJECTS");
    assert.deepEqual(pb.projects.map((p) => p.name), ["Staged"]);
    assert.deepEqual(pb.companyOptions.map((c) => c.name).sort(), ["Own Co", "Task-only Co"]);
    // The company card lists only projects they can see
    assert.deepEqual((await boards.getBoard(own, "COMPANIES")).companies.find((c) => c.id === theirs)!.projects.map((p) => p.name), ["Staged"]);

    // Other cards are invisible and locked
    await assert.rejects(boards.updateCard(own, "COMPANIES", other, company("Hacked")), /not found/i);
    await assert.rejects(boards.moveCard(own, "PROJECTS", hidden, stage.PROJECTS[1]!, null), /not found/i);
    await assert.rejects(tasks.addTask(own, "COMPANIES", other, { title: "x", assigneeId: null, dueDate: null }), /not found/i);
    const otherTask = await tasks.addTask(admin, "COMPANIES", other, { title: "Not yours", assigneeId: null, dueDate: null });
    await assert.rejects(tasks.updateTask(own, otherTask, { done: true }), /not found/i);
    assert.deepEqual(await boards.getActivity(own, "COMPANIES", other), [], "no history for cards they can't see");
    assert.ok((await boards.getActivity(own, "COMPANIES", theirs)).length > 0);
    await assert.rejects(tasks.bulkAddTasks(own, [{ board: "COMPANIES", cardId: other, title: "x", assigneeId: null, dueDate: null }]), /no longer exists/);
    assert.deepEqual((await tasks.taskTargets(own)).companies.map((c) => c.name).sort(), ["Own Co", "Task-only Co"]);

    // What they add is theirs; switching them to "all cards" shows everything
    const mine = await boards.createCard(own, "COMPANIES", { ...company("Added by Own"), stageId: stage.COMPANIES[0]! });
    assert.ok((await boards.getBoard(own, "COMPANIES")).companies.some((c) => c.id === mine));
    await users.setBoardAccess(admin, own.id, "COMPANIES", "ALL");
    assert.ok((await boards.getBoard(own, "COMPANIES")).companies.some((c) => c.id === other));
  });
});

describe("cards and POCs", () => {
  test("whoever adds a card becomes its POC, even if a member asks for someone else", async () => {
    const id = await boards.createCard(both, "COMPANIES", { ...company("Zen"), stageId: stage.COMPANIES[0]!, pocId: admin.id });
    assert.equal((await db.company.findUniqueOrThrow({ where: { id } })).pocId, both.id);
  });

  test("an admin can add a card with a different POC and change POCs later; members can't", async () => {
    const id = await boards.createCard(admin, "PROJECTS", { ...project("Speech"), stageId: stage.PROJECTS[0]!, pocId: projectsOnly.id });
    assert.equal((await db.project.findUniqueOrThrow({ where: { id } })).pocId, projectsOnly.id);
    await boards.setPoc(admin, "PROJECTS", id, both.id);
    assert.equal((await db.project.findUniqueOrThrow({ where: { id } })).pocId, both.id);
    await assert.rejects(boards.setPoc(both, "PROJECTS", id, both.id), /super admin/);
  });

  test("each project stage can have its own POC", async () => {
    const id = await boards.createCard(admin, "PROJECTS", { ...project("Staged"), stageId: stage.PROJECTS[0]! });
    await boards.setStagePoc(admin, id, stage.PROJECTS[1]!, projectsOnly.id);
    await boards.setStagePoc(admin, id, stage.PROJECTS[2]!, both.id);
    const pocs = await db.projectStagePoc.findMany({ where: { projectId: id } });
    assert.equal(pocs.length, 2);
    await boards.setStagePoc(admin, id, stage.PROJECTS[2]!, null);
    assert.equal(await db.projectStagePoc.count({ where: { projectId: id } }), 1);
    await assert.rejects(boards.setStagePoc(projectsOnly, id, stage.PROJECTS[1]!, both.id), /super admin/);
  });

  test("members with access can edit and delete cards", async () => {
    const id = await boards.createCard(projectsOnly, "PROJECTS", { ...project("Editable"), stageId: stage.PROJECTS[0]! });
    await boards.updateCard(both, "PROJECTS", id, { ...project("Edited"), type: "INTERNAL" });
    const p = await db.project.findUniqueOrThrow({ where: { id } });
    assert.equal(p.name, "Edited");
    assert.equal(p.type, "INTERNAL");
    await boards.deleteCard(both, "PROJECTS", id);
    assert.equal(await db.project.count({ where: { id } }), 0);
  });
});

describe("projects linked to pipeline companies", () => {
  test("a project can be linked to a company; renaming the company renames it on the project", async () => {
    const companyId = await boards.createCard(both, "COMPANIES", { ...company("Linked Co"), stageId: stage.COMPANIES[0]! });
    const id = await boards.createCard(both, "PROJECTS", { ...project("Linked project"), companyId, companyName: null, stageId: stage.PROJECTS[0]! });
    let p = await db.project.findUniqueOrThrow({ where: { id } });
    assert.equal(p.companyId, companyId);
    assert.equal(p.companyName, "Linked Co");
    await boards.updateCard(both, "COMPANIES", companyId, company("Linked Co Pvt Ltd"));
    p = await db.project.findUniqueOrThrow({ where: { id } });
    assert.equal(p.companyName, "Linked Co Pvt Ltd");
    const board = await boards.getBoard(both, "COMPANIES");
    assert.deepEqual(board.companies.find((c) => c.id === companyId)!.projects.map((x) => x.name), ["Linked project"]);
  });

  test("someone without the pipeline can't link to it, and their edits keep an existing link", async () => {
    const companyId = await boards.createCard(admin, "COMPANIES", { ...company("Secret Co"), stageId: stage.COMPANIES[0]! });
    await assert.rejects(boards.createCard(projectsOnly, "PROJECTS", { ...project("Sneaky"), companyId, stageId: stage.PROJECTS[0]! }), /access/);
    const id = await boards.createCard(admin, "PROJECTS", { ...project("Kept"), companyId, stageId: stage.PROJECTS[0]! });
    await boards.updateCard(projectsOnly, "PROJECTS", id, { ...project("Kept renamed"), companyName: "Secret Co" });
    assert.equal((await db.project.findUniqueOrThrow({ where: { id } })).companyId, companyId);
    assert.deepEqual((await boards.getBoard(projectsOnly, "PROJECTS")).companyOptions, []);
  });
});

describe("tasks on cards", () => {
  test("anyone on the board can assign a task; it shows in the assignee's My tasks until done", async () => {
    const cardId = await boards.createCard(both, "COMPANIES", { ...company("Task Co"), stageId: stage.COMPANIES[0]! });
    const taskId = await tasks.addTask(both, "COMPANIES", cardId, { title: "Send NDA", assigneeId: admin.id, dueDate: new Date("2026-01-10T00:00:00Z") });
    assert.deepEqual((await tasks.myTasks(admin)).map((t) => t.title), ["Send NDA"]);
    assert.match((await boards.getActivity(both, "COMPANIES", cardId))[0]!.message, /assigned "Send NDA" to Admin/);
    await tasks.updateTask(admin, taskId, { done: true });
    assert.equal((await tasks.myTasks(admin)).length, 0);
    assert.equal((await tasks.myTasks(admin, { includeDone: true })).length, 1);
    await tasks.updateTask(both, taskId, { assigneeId: projectsOnly.id, done: false });
    assert.equal((await db.cardTask.findUniqueOrThrow({ where: { id: taskId } })).assigneeId, projectsOnly.id);
  });

  test("tasks on a board you can't open are hidden and locked", async () => {
    const cardId = await boards.createCard(admin, "COMPANIES", { ...company("Locked Co"), stageId: stage.COMPANIES[0]! });
    const taskId = await tasks.addTask(admin, "COMPANIES", cardId, { title: "Call CFO", assigneeId: projectsOnly.id, dueDate: null });
    // projectsOnly can't open the pipeline: the task doesn't show for them and they can't change it
    assert.ok(!(await tasks.myTasks(projectsOnly)).some((t) => t.id === taskId));
    await assert.rejects(tasks.updateTask(projectsOnly, taskId, { done: true }), /access/);
    await assert.rejects(tasks.addTask(none, "PROJECTS", cardId, { title: "x", assigneeId: null, dueDate: null }), /access/);
    await tasks.deleteTask(admin, taskId);
    assert.equal(await db.cardTask.count({ where: { id: taskId } }), 0);
  });

  test("tasks come with the board and are deleted with their card", async () => {
    const cardId = await boards.createCard(both, "PROJECTS", { ...project("With tasks"), stageId: stage.PROJECTS[0]! });
    await tasks.addTask(both, "PROJECTS", cardId, { title: "Share payout sheet", assigneeId: both.id, dueDate: null });
    const card = (await boards.getBoard(both, "PROJECTS")).projects.find((p) => p.id === cardId)!;
    assert.deepEqual(card.tasks.map((t) => t.title), ["Share payout sheet"]);
    await boards.deleteCard(both, "PROJECTS", cardId);
    assert.equal(await db.cardTask.count({ where: { projectId: cardId } }), 0);
  });
  test("bulk add saves tasks across both boards in one go, or none of them", async () => {
    const co = await boards.createCard(both, "COMPANIES", { ...company("Bulk Co"), stageId: stage.COMPANIES[0]! });
    const pr = await boards.createCard(both, "PROJECTS", { ...project("Bulk project"), stageId: stage.PROJECTS[0]! });
    const t = await tasks.taskTargets(both);
    assert.ok(t.companies.some((c) => c.id === co) && t.projects.some((p) => p.id === pr));
    assert.deepEqual((await tasks.taskTargets(projectsOnly)).companies, []);

    const row = (board: "COMPANIES" | "PROJECTS", cardId: string, title: string, assigneeId: string | null) => ({ board, cardId, title, assigneeId, dueDate: null });
    assert.equal((await tasks.bulkAddTasks(both, [row("COMPANIES", co, "Send deck", admin.id), row("PROJECTS", pr, "Source 20 people", projectsOnly.id)])).length, 2);
    assert.equal(await db.cardTask.count({ where: { OR: [{ companyId: co }, { projectId: pr }] } }), 2);
    assert.match((await boards.getActivity(both, "PROJECTS", pr))[0]!.message, /assigned "Source 20 people" to Proj/);

    // One bad row (inactive person) and nothing is saved
    const gone = await mkUser("Gone", "MEMBER");
    await db.user.update({ where: { id: gone.id }, data: { isActive: false } });
    await assert.rejects(tasks.bulkAddTasks(both, [row("COMPANIES", co, "Should not save", admin.id), row("COMPANIES", co, "Bad", gone.id)]), /active person/);
    assert.equal(await db.cardTask.count({ where: { title: "Should not save" } }), 0);
    // Can't sneak a task onto a board you can't open
    await assert.rejects(tasks.bulkAddTasks(projectsOnly, [row("COMPANIES", co, "x", null)]), /access/);
  });
});

describe("drag and drop", () => {
  test("dropping a card in another column changes its stage and records it", async () => {
    const id = await boards.createCard(both, "COMPANIES", { ...company("Mover"), stageId: stage.COMPANIES[0]! });
    await boards.moveCard(both, "COMPANIES", id, stage.COMPANIES[2]!, null);
    assert.equal((await db.company.findUniqueOrThrow({ where: { id } })).stageId, stage.COMPANIES[2]);
    const log = await boards.getActivity(both, "COMPANIES", id);
    assert.match(log[0]!.message, /moved this from One to Three/);
  });

  test("dropping before another card puts it right above that card", async () => {
    const col = stage.PROJECTS[1]!;
    const a = await boards.createCard(admin, "PROJECTS", { ...project("A"), stageId: col });
    const b = await boards.createCard(admin, "PROJECTS", { ...project("B"), stageId: col });
    const c = await boards.createCard(admin, "PROJECTS", { ...project("C"), stageId: stage.PROJECTS[0]! });
    await boards.moveCard(admin, "PROJECTS", c, col, b); // between A and B
    const order = (await db.project.findMany({ where: { stageId: col }, orderBy: { position: "asc" } })).map((p) => p.name);
    assert.deepEqual(order.filter((n) => ["A", "B", "C"].includes(n)), ["A", "C", "B"]);
    await boards.moveCard(admin, "PROJECTS", b, col, a); // B to the top
    const order2 = (await db.project.findMany({ where: { stageId: col }, orderBy: { position: "asc" } })).map((p) => p.name);
    assert.deepEqual(order2.filter((n) => ["A", "B", "C"].includes(n)), ["B", "A", "C"]);
  });

  test("a card can't be moved into a column from the other board", async () => {
    const id = await boards.createCard(both, "COMPANIES", { ...company("Wrong"), stageId: stage.COMPANIES[0]! });
    await assert.rejects(boards.moveCard(both, "COMPANIES", id, stage.PROJECTS[0]!, null), /column/);
  });
});

describe("columns", () => {
  test("admins can add, rename, reorder and delete empty columns", async () => {
    await boards.addStage(admin, "COMPANIES", "Lost");
    const lost = await db.stage.findFirstOrThrow({ where: { orgId, board: "COMPANIES", name: "Lost" } });
    await boards.renameStage(admin, lost.id, "Lost deal");
    const ids = [lost.id, ...stage.COMPANIES];
    await boards.reorderStages(admin, "COMPANIES", ids);
    const first = await db.stage.findFirstOrThrow({ where: { orgId, board: "COMPANIES" }, orderBy: { position: "asc" } });
    assert.equal(first.name, "Lost deal");
    await boards.deleteStage(admin, lost.id);
    assert.equal(await db.stage.count({ where: { id: lost.id } }), 0);
  });

  test("a column with cards can't be deleted, and members can't edit columns", async () => {
    await assert.rejects(boards.deleteStage(admin, stage.COMPANIES[0]!), /Move the cards out/);
    await assert.rejects(boards.addStage(both, "COMPANIES", "Nope"), /super admin/);
  });
});
