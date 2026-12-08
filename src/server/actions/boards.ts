"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import * as svc from "@/server/services/boards";
import * as taskSvc from "@/server/services/tasks";
import { after } from "next/server";
import { notifyStageChange, notifyTasksAssigned } from "@/server/notify";
import { run } from "./_helpers";
import { board, companySchema, id, optId, projectSchema, stageName, taskSchema } from "./schemas";

const refresh = () => revalidatePath("/boards", "layout");
type BoardIn = z.input<typeof board>;
const fields = (b: BoardIn, input: unknown) => (b === "COMPANIES" ? companySchema.parse(input) : projectSchema.parse(input));

export async function createCardAction(b: BoardIn, input: Record<string, unknown>) {
  return run(async () => {
    const u = await requireUser();
    const bd = board.parse(b);
    const tasks = z.array(taskSchema).max(50).parse(input.tasks ?? []);
    const cardId = await svc.createCard(u, bd, { ...fields(b, input), stageId: id.parse(input.stageId), pocId: optId.parse(input.pocId) });
    // Tasks typed while adding the card
    const taskIds: string[] = [];
    for (const t of tasks) taskIds.push(await taskSvc.addTask(u, bd, cardId, t));
    if (taskIds.length) after(() => notifyTasksAssigned(u, taskIds));
    refresh();
    return { id: cardId };
  });
}

export async function updateCardAction(b: BoardIn, cardId: string, input: Record<string, unknown>) {
  return run(async () => {
    const u = await requireUser();
    await svc.updateCard(u, board.parse(b), id.parse(cardId), fields(b, input));
    refresh();
    return undefined;
  });
}

export async function moveCardAction(b: BoardIn, cardId: string, stageId: string, beforeId: string | null) {
  return run(async () => {
    const u = await requireUser();
    const bd = board.parse(b);
    const m = await svc.moveCard(u, bd, id.parse(cardId), id.parse(stageId), optId.parse(beforeId));
    if (m.changed) after(() => notifyStageChange(u, bd, cardId, m.from, m.to));
    refresh();
    return undefined;
  });
}

export async function deleteCardAction(b: BoardIn, cardId: string) {
  return run(async () => {
    const u = await requireUser();
    await svc.deleteCard(u, board.parse(b), id.parse(cardId));
    refresh();
    return undefined;
  });
}

export async function setPocAction(b: BoardIn, cardId: string, pocId: string | null) {
  return run(async () => {
    const u = await requireUser();
    await svc.setPoc(u, board.parse(b), id.parse(cardId), optId.parse(pocId));
    refresh();
    return undefined;
  });
}

export async function setStagePocAction(projectId: string, stageId: string, userId: string | null) {
  return run(async () => {
    const u = await requireUser();
    await svc.setStagePoc(u, id.parse(projectId), id.parse(stageId), optId.parse(userId));
    refresh();
    return undefined;
  });
}

export async function addStageAction(b: BoardIn, name: string) {
  return run(async () => {
    const u = await requireUser();
    await svc.addStage(u, board.parse(b), stageName.parse(name));
    refresh();
    return undefined;
  });
}

export async function renameStageAction(stageId: string, name: string) {
  return run(async () => {
    const u = await requireUser();
    await svc.renameStage(u, id.parse(stageId), stageName.parse(name));
    refresh();
    return undefined;
  });
}

export async function reorderStagesAction(b: BoardIn, ids: string[]) {
  return run(async () => {
    const u = await requireUser();
    await svc.reorderStages(u, board.parse(b), z.array(id).max(50).parse(ids));
    refresh();
    return undefined;
  });
}

export async function deleteStageAction(stageId: string) {
  return run(async () => {
    const u = await requireUser();
    await svc.deleteStage(u, id.parse(stageId));
    refresh();
    return undefined;
  });
}
