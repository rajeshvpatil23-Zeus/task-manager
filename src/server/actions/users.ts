"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import * as svc from "@/server/services/users";
import { run } from "./_helpers";
import { board, id, userSchema } from "./schemas";

const refresh = () => revalidatePath("/", "layout");

export async function createUserAction(input: z.input<typeof userSchema>) {
  return run(async () => {
    const u = await requireUser();
    const created = await svc.createUser(u, userSchema.parse(input));
    refresh();
    return { id: created };
  });
}

export async function updateUserAction(userId: string, input: z.input<typeof userSchema>) {
  return run(async () => {
    const u = await requireUser();
    await svc.updateUser(u, id.parse(userId), userSchema.parse(input));
    refresh();
    return undefined;
  });
}

export async function setBoardAccessAction(userId: string, b: z.input<typeof board>, level: "NONE" | "OWN" | "ALL") {
  return run(async () => {
    const u = await requireUser();
    await svc.setBoardAccess(u, id.parse(userId), board.parse(b), z.enum(["NONE", "OWN", "ALL"]).parse(level));
    refresh();
    return undefined;
  });
}

export async function setUserActiveAction(userId: string, active: boolean) {
  return run(async () => {
    const u = await requireUser();
    await svc.setUserActive(u, id.parse(userId), z.boolean().parse(active));
    refresh();
    return undefined;
  });
}

export async function resetPasswordAction(userId: string, password: string, currentPassword?: string) {
  return run(async () => {
    const u = await requireUser();
    await svc.resetPassword(u, id.parse(userId), z.string().max(200).parse(password), currentPassword ? z.string().max(200).parse(currentPassword) : undefined);
    return undefined;
  });
}
