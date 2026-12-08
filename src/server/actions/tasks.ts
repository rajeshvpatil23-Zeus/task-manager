"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import * as svc from "@/server/services/tasks";
import { after } from "next/server";
import { notifyTasksAssigned } from "@/server/notify";
import { run } from "./_helpers";
import { board, dayOrNull, id, optId, taskSchema } from "./schemas";

const refresh = () => revalidatePath("/", "layout");

export async function addTaskAction(b: z.input<typeof board>, cardId: string, input: z.input<typeof taskSchema>) {
  return run(async () => {
    const u = await requireUser();
    const taskId = await svc.addTask(u, board.parse(b), id.parse(cardId), taskSchema.parse(input));
    after(() => notifyTasksAssigned(u, [taskId]));
    refresh();
    return { id: taskId };
  });
}

const patchSchema = z.object({
  title: z.string().trim().min(1, "Write what needs to be done.").max(200).optional(),
  assigneeId: optId.optional(),
  dueDate: dayOrNull.optional(),
  done: z.boolean().optional(),
});

export async function updateTaskAction(taskId: string, patch: z.input<typeof patchSchema>) {
  return run(async () => {
    const u = await requireUser();
    const p = patchSchema.parse(patch);
    // keep "not sent" distinct from "cleared"
    const r = await svc.updateTask(u, id.parse(taskId), {
      ...(p.title !== undefined && { title: p.title }),
      ...("assigneeId" in patch && { assigneeId: p.assigneeId ?? null }),
      ...("dueDate" in patch && { dueDate: p.dueDate ?? null }),
      ...(p.done !== undefined && { done: p.done }),
    });
    if (r.reassigned) after(() => notifyTasksAssigned(u, [id.parse(taskId)]));
    refresh();
    return undefined;
  });
}

export async function deleteTaskAction(taskId: string) {
  return run(async () => {
    const u = await requireUser();
    await svc.deleteTask(u, id.parse(taskId));
    refresh();
    return undefined;
  });
}

export async function taskTargetsAction() {
  return run(async () => svc.taskTargets(await requireUser()));
}

const bulkSchema = z
  .array(taskSchema.extend({ board, cardId: id }))
  .min(1, "Add at least one task.")
  .max(100, "Add up to 100 tasks at a time.");

export async function bulkAddTasksAction(rows: z.input<typeof bulkSchema>) {
  return run(async () => {
    const u = await requireUser();
    const ids = await svc.bulkAddTasks(u, bulkSchema.parse(rows));
    after(() => notifyTasksAssigned(u, ids));
    refresh();
    return { count: ids.length };
  });
}
